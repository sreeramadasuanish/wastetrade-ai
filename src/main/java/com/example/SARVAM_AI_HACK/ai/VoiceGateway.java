package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.ai.ReadingService.Session;
import com.example.SARVAM_AI_HACK.exception.*;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.http.server.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import static com.example.SARVAM_AI_HACK.ai.VoiceTools.JSON;

@Component
@RequiredArgsConstructor
public class VoiceGateway extends AbstractWebSocketHandler implements HandshakeInterceptor,SubProtocolCapable {
    private final VoiceAgent agent;
    private final VoiceTools tools;
    private final SarvamProperties sarvam;
    @Value("${security.cors.allowed-origins}") private String allowed;
    private final Map<UUID,Call> calls=new ConcurrentHashMap<>();
    private final Map<UUID,Deque<Long>> usage=new ConcurrentHashMap<>();
    private final Semaphore workers=new Semaphore(6);
    public record Ticket(UUID id,String ticket,Instant expires) {}

    public String[] origins(){return Arrays.stream(allowed.split(",")).map(String::trim)
            .filter(x->x.startsWith("https://") || x.matches("http://(localhost|127[.]0[.]0[.]1)(:[0-9]+)?"))
            .filter(x->!x.contains("*")).toArray(String[]::new);}
    @Value("${ai.chat.enabled:${ai.voice.enabled:false}}") private boolean chat;
    public boolean enabled(){
        return (chat || agent.configured()) && agent.seconds>=15 && agent.seconds<=600 &&
                sarvam.isConfigured() && origins().length>0;
    }
    public boolean microphoneEnabled(){return enabled() && agent.configured();}
    @Override public List<String> getSubProtocols(){return List.of("wt.voice");}

    public synchronized Ticket create(Session session,String origin,String language){
        EditorSettings.require(enabled());
        if(!Arrays.asList(origins()).contains(origin)) throw new ForbiddenException("Origin is not allowed.");
        if(!"en-IN".equals(language) && !"hi-IN".equals(language)) throw new BadRequestException("Choose English or Hindi.");
        tools.authorize(session);
        var starts=usage.computeIfAbsent(session.user().businessId(),ignored->new ArrayDeque<>());
        long now=System.currentTimeMillis();
        starts.removeIf(t->t<now-60000);
        if(starts.size()>=6 || calls.size()>=32)
            throw new DomainException(HttpStatus.TOO_MANY_REQUESTS,"VOICE_LIMIT","Voice capacity reached. Try again later.");
        if(calls.values().stream().anyMatch(c->c.owner.user().id().equals(session.user().id())))
            throw new ConflictException("End your existing assistant session first.");
        starts.add(now);
        var call=new Call(session,origin,language);
        calls.put(call.id,call);
        return new Ticket(call.id,call.ticket,call.expires);
    }

    public void end(AuthenticatedUser user,UUID id){
        var call=calls.get(id);
        if(call==null || !call.owner.user().equals(user)) throw new ResourceNotFoundException("Session not found.");
        call.stop();
    }

    @Scheduled(fixedDelay=1000)
    void cleanup(){
        synchronized(this){
            usage.values().removeIf(q->q.isEmpty() || q.getLast()<System.currentTimeMillis()-60000);
        }
        calls.values().forEach(Call::check);
    }

    @Override public boolean beforeHandshake(ServerHttpRequest req,ServerHttpResponse res,WebSocketHandler handler,Map<String,Object> attrs){
        String origin=req.getHeaders().getOrigin();
        String header=req.getHeaders().getFirst("Sec-WebSocket-Protocol");
        if(enabled() && header!=null && header.length()<120 && req.getURI().getQuery()==null){
            var parts=header.split(",\\s*");
            if(parts.length==2 && "wt.voice".equals(parts[0])){
                for(var c:calls.values()){
                    if(c.claim(origin,parts[1])){attrs.put("call",c);return true;}
                }
            }
        }
        res.setStatusCode(HttpStatus.FORBIDDEN);
        return false;
    }
    @Override public void afterHandshake(ServerHttpRequest r,ServerHttpResponse s,WebSocketHandler h,Exception e){}
    private Call call(WebSocketSession ws){return (Call)ws.getAttributes().get("call");}
    @Override public void afterConnectionEstablished(WebSocketSession ws){
        ws.setTextMessageSizeLimit(4096);
        ws.setBinaryMessageSizeLimit(4096);
        call(ws).bind(ws);
    }
    @Override protected void handleTextMessage(WebSocketSession ws,TextMessage msg){
        try{call(ws).command(msg.getPayload());}catch(RuntimeException bad){call(ws).stop();}
    }
    @Override protected void handleBinaryMessage(WebSocketSession ws,BinaryMessage msg){
        var bytes=new byte[msg.getPayloadLength()];
        msg.getPayload().get(bytes);
        call(ws).feed(bytes);
    }
    @Override public void afterConnectionClosed(WebSocketSession ws,CloseStatus status){call(ws).stop();}
    @Override public void handleTransportError(WebSocketSession ws,Throwable error){call(ws).stop();}

    private final class Call {
        final UUID id=UUID.randomUUID();
        final String origin,language;
        final Session owner;
        final Instant expires;
        final long handshake=System.currentTimeMillis()+8000;
        String ticket="t."+UUID.randomUUID();
        WebSocketSession ws;
        VoiceAgent.Link link;
        VoiceTools.Intent previous;
        long last=System.currentTimeMillis(),checked=last,started;
        int turn,active,bytes,mics,questions;
        boolean continuous;
        boolean listening,closed,connected,speak;
        Thread work;

        Call(Session session,String origin,String language){
            this.owner=session;this.origin=origin;this.language=language;
            var end=Instant.now().plusSeconds(agent.seconds);
            expires=end.isBefore(session.expires())?end:session.expires();
        }
        boolean valid(){return !closed && enabled() && Instant.now().isBefore(expires);}
        synchronized boolean claim(String source,String token){
            if(!valid() || !token.equals(ticket) || !origin.equals(source) || System.currentTimeMillis()>handshake) return false;
            ticket=null;
            tools.authorize(owner);
            return true;
        }
        synchronized void bind(WebSocketSession socket){
            ws=socket;
            if(!valid()){closeSocket();return;}
            send(Map.of("type","ready"));
        }
        synchronized void check(){
            long now=System.currentTimeMillis();
            if(!valid() || (ws==null && now>handshake) || now-last>60000){stop();return;}
            if(listening && (connected ? work==null && now-last>25000 : now-started>12000)) fail(active);
            if(now-checked>=5000){
                checked=now;
                try{tools.authorize(owner);}catch(RuntimeException e){stop();}
            }
        }
        synchronized void stop(){
            if(closed)return;
            closed=true;
            cancel();
            calls.remove(id,this);
            closeSocket();
        }
        void closeSocket(){try{if(ws!=null && ws.isOpen())ws.close();}catch(Exception ignored){}}
        void cancel(){
            active=0;listening=false;connected=false;continuous=false;
            if(link!=null){link.close();link=null;}
            // A worker reporting its own failure must still be able to send the error frame.
            if(work!=null && work!=Thread.currentThread())work.interrupt();
            work=null;
        }
        void send(Object data){
            if(!valid()){stop();return;}
            try{ws.sendMessage(data instanceof byte[] bytes?new BinaryMessage(bytes):new TextMessage(JSON.writeValueAsString(data)));}
            catch(Exception e){stop();}
        }
        synchronized void fail(int n){
            fail(n,"AI_INVALID_RESULT");
        }
        synchronized void fail(int n,String code){
            if(n==0 || active!=n)return;
            cancel();
            send(Map.of("type","error","id",n,"code",code));
        }
        synchronized void command(String raw){
            if(!valid()){stop();return;}
            var node=JSON.readTree(raw);
            String action=node.path("type").asString("");
            if(!node.path("id").isInt()){stop();return;}
            int n=node.path("id").asInt();
            if(action.equals("cancel")){if(active==n)cancel();return;}
            if(n<=turn)return;
            if(active!=0 || n!=turn+1 || n>20 || !node.path("speak").isBoolean()){stop();return;}
            turn=active=n;
            last=System.currentTimeMillis();
            speak=node.path("speak").asBoolean();
            if(action.equals("ask") && node.size()==4 && node.path("text").isString()){
                ask(n,node.path("text").asString());
            } else if((action.equals("listen") || action.equals("conversation")) && node.size()==3){
                continuous=action.equals("conversation");
                if(!microphoneEnabled() || ++mics>6){fail(n);return;}
                started=last;listening=true;bytes=0;
                run(n,()->{
                    tools.authorize(owner);
                    synchronized(this){if(active!=n || !valid())return;}
                    var upstream=agent.connect(language,()->ready(n),()->speech(n),text->heard(n,text),()->lost(n));
                    synchronized(this){
                        if(active!=n || !listening || !valid())upstream.close();
                        else {link=upstream;work=null;if(connected)send(Map.of("type","listen","id",n));}
                    }
                });
            } else stop();
        }
        synchronized void ready(int n){
            if(active!=n || !listening || connected)return;
            connected=true;
            if(link!=null)send(Map.of("type","listen","id",n));
        }
        synchronized void lost(int n){if(listening)fail(n);}
        synchronized void speech(int n){
            if(active==n && continuous && connected && bytes>0)
                send(Map.of("type","interrupt","id",n));
        }
        synchronized void heard(int n,String text){
            if(active!=n || !listening || !connected || bytes==0)return;
            if(continuous){
                if(work!=null)work.interrupt();
                last=System.currentTimeMillis();
            }else{
                listening=false;connected=false;
                if(link!=null){link.close();link=null;}
            }
            ask(n,text);
        }
        synchronized void feed(byte[] data){
            if(!listening || !connected || link==null)return;
            bytes+=data.length;
            if(!valid() || data.length<2 || data.length%2!=0 || bytes>32000*(2+(System.currentTimeMillis()-started)/1000)){
                stop();return;
            }
            try{link.audio(data);}catch(Exception error){fail(active);}
        }
        void ask(int n,String text){
            if(++questions>20 || text.isBlank() || text.length()>600 || text.chars().anyMatch(Character::isISOControl)){fail(n);return;}
            send(Map.of("type","processing","text",text,"id",n));
            var prior=previous;
            boolean withAudio=speak;
            run(n,()->{
                var locale=text.codePoints().anyMatch(c->Character.UnicodeScript.of(c)==Character.UnicodeScript.DEVANAGARI)
                        ? "hi-IN" : language;
                var result=tools.ask(owner,locale,text,prior,withAudio,()->{
                    synchronized(this){
                        if(!valid() || active!=n || work!=Thread.currentThread() || Thread.currentThread().isInterrupted())throw new CancellationException();
                    }
                });
                synchronized(this){
                    if(active!=n || !valid() || work!=Thread.currentThread())return;
                    previous=result.intent();
                    last=System.currentTimeMillis();
                    if(!continuous)active=0;
                    work=null;
                    boolean audio=result.audio()!=null && result.audio().length<=2000000;
                    send(Map.of("type","answer","id",n,"answer",result.answer(),"audio",audio,"at",Instant.now()));
                    if(audio)send(result.audio());
                }
            });
        }
        void run(int n,CallableTask fn){
            if(!valid() || !workers.tryAcquire()){fail(n);return;}
            work=Thread.startVirtualThread(()->{
                try{fn.execute();}
                catch(Exception e){
                    synchronized(this){
                        if(work==Thread.currentThread())fail(n,e instanceof DomainException d ? d.getCode() : "AI_INVALID_RESULT");
                    }
                }
                finally{workers.release();}
            });
        }
    }
    @FunctionalInterface interface CallableTask {void execute() throws Exception;}
}
