package com.example.SARVAM_AI_HACK.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.net.URI;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.io.ByteArrayOutputStream;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import static com.example.SARVAM_AI_HACK.ai.VoiceTools.JSON;

/** Voice Agents SDK 0.0.42 wire contract. A connection belongs to exactly one explicit microphone session. */
@Component
public class VoiceAgent {
    private static final String RUNTIME="https://apps.sarvam.ai/api/app-runtime";
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    @Value("${sarvam.voice.org}") private String org;
    @Value("${sarvam.voice.workspace}") private String workspace;
    @Value("${sarvam.voice.agent}") private String app;
    @Value("${sarvam.voice.key}") private String key;
    @Value("${sarvam.voice.runtime:https://apps.sarvam.ai/api/app-runtime}") private String runtime;
    @Value("${ai.voice.enabled:false}") private boolean enabled;
    @Value("${ai.voice.max-seconds:180}") int seconds;
    private boolean local() { return runtime.matches("http://127[.]0[.]0[.]1:[0-9]{1,5}/api/app-runtime"); }

    boolean configured() {
        return enabled && seconds>=15 && seconds<=600 && !key.isBlank() && !key.startsWith("placeholder")
                && List.of(org,workspace,app).stream().allMatch(x->x.matches("[a-zA-Z0-9_-]{1,100}"))
                && (runtime.equals(RUNTIME)||local());
    }

    Link connect(String language,Runnable ready,Runnable speaking,Consumer<String> transcript,Runnable lost) throws Exception {
        var uri=URI.create(runtime+"/orgs/"+org+"/workspaces/"+workspace+"/apps/"+app+"/url?interaction_type=call");
        var request=HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(6)).header("X-API-Key",key).GET().build();
        var response=http.send(request,HttpResponse.BodyHandlers.ofInputStream());
        String signed;
        try(var stream=response.body()){
            // The request timeout covers headers. Bound stalled or trickling response bodies as well.
            var reader=new FutureTask<>(()->stream.readNBytes(8193));
            Thread.startVirtualThread(reader);
            byte[] bytes;
            try { bytes=reader.get(5,TimeUnit.SECONDS); }
            finally { reader.cancel(true); }
            if(response.statusCode()!=200 || bytes.length>8192) throw new IllegalStateException();
            var data=JSON.readTree(bytes);
            if(data.path("reference_id").asString("").isBlank()) throw new IllegalStateException();
            signed=data.path("url").asString("");
        }
        var target=URI.create(signed);
        if(target.getUserInfo()!=null || target.getFragment()!=null || target.getHost()==null ||
                !(local()?signed.startsWith(runtime.substring(0,runtime.indexOf("/api")).replace("http:","ws:")+"/")
                    : "wss".equals(target.getScheme()) && target.getHost().endsWith(".sarvam.ai") &&
                    (target.getPort()==-1 || target.getPort()==443))) throw new IllegalStateException();
        var url=URI.create(signed+(signed.contains("?")?"&":"?")+"user_identifier="+UUID.randomUUID()
                +"&user_identifier_type=custom&input_sample_rate=16000&output_sample_rate=16000&interaction_type=call");
        if(Thread.currentThread().isInterrupted()) throw new InterruptedException();
        var link=new Link(language,ready,speaking,transcript,lost);
        try {
            http.newWebSocketBuilder().connectTimeout(Duration.ofSeconds(5)).buildAsync(url,link).get(7,TimeUnit.SECONDS);
            return link;
        } catch(Exception failure){link.close();throw failure;}
    }

    static class Link implements WebSocket.Listener {
        private static final System.Logger LOG=System.getLogger(VoiceAgent.class.getName());
        // At 30 ms per microphone frame, cap queued latency at about 1.5 seconds.
        private final BlockingQueue<String> outbound=new ArrayBlockingQueue<>(50);
        private volatile Thread writer;
        private final ByteArrayOutputStream binary=new ByteArrayOutputStream();
        private final String language;
        private final Runnable ready,speaking,lost;
        private final Consumer<String> transcript;
        private final StringBuilder buffer=new StringBuilder();
        private volatile WebSocket socket;
        private volatile boolean closed;
        private String previous;
        private long previousAt;
        Link(String language,Runnable ready,Runnable speaking,Consumer<String> transcript,Runnable lost){
            this.language=language;this.ready=ready;this.speaking=speaking;this.transcript=transcript;this.lost=lost;
        }
        private void send(String type,Map<String,Object> fields) {
            if(closed) return;
            var message=new HashMap<>(fields);
            message.put("type",type);
            message.put("origin","client");
            message.put("timestamp",System.currentTimeMillis()/1000.0);
            if(!outbound.offer(JSON.writeValueAsString(message)))throw new IllegalStateException("Voice stream stalled");
        }
        @Override public void onOpen(WebSocket ws){
            socket=ws;
            if(closed){ws.abort();return;}
            send("client.action.interaction_start",Map.of("initial_language_name",language.equals("hi-IN")?"Hindi":"English"));
            // Never wait for a network write on a WebSocket callback or under the call lock.
            writer=Thread.ofVirtual().unstarted(()->writeLoop(ws));
            writer.start();
        }
        private void writeLoop(WebSocket ws){
            int sent=0;
            try{
                while(!closed){
                    String message=outbound.take();
                    if(closed)return;
                    ws.sendText(message,true).get(2,TimeUnit.SECONDS);
                    if(++sent==1 && !closed){
                        // The browser SDK sends audio before an optional connected event.
                        ready.run();
                        if(!closed)ws.request(1);
                    }
                }
            }catch(Exception failed){
                if(!closed)lost.run();
            }finally{
                LOG.log(System.Logger.Level.DEBUG,"Voice socket writes completed: {0}",sent);
            }
        }
        void audio(byte[] bytes){
            send("client.media.audio_chunk",Map.of("format","audio/wav","sample_rate",16000,
                    "audio_base64",Base64.getEncoder().encodeToString(bytes)));
        }
        @Override public CompletionStage<?> onText(WebSocket ws,CharSequence part,boolean last){
            if(buffer.length()+part.length()>131072){close();lost.run();return null;}
            buffer.append(part);
            if(last && !closed){
                var message=buffer.toString();
                buffer.setLength(0);
                receive(JSON.readTree(message));
            }
            if(!closed)ws.request(1);
            return null;
        }
        @Override public CompletionStage<?> onBinary(WebSocket ws,ByteBuffer part,boolean last){
            // Some SDK transports carry UTF-8 event envelopes in binary frames.
            if(binary.size()+part.remaining()>131072){close();lost.run();return null;}
            byte[] bytes=new byte[part.remaining()];
            part.get(bytes);
            binary.writeBytes(bytes);
            if(last && !closed){
                byte[] message=binary.toByteArray();
                binary.reset();
                if(message.length>0 && message[0]=='{')receive(JSON.readTree(message));
            }
            if(!closed)ws.request(1);
            return null;
        }
        private void receive(tools.jackson.databind.JsonNode data){
            switch(data.path("type").asString("")){
                case "server.system.ping" -> send("client.system.pong",Map.of("event_id",data.path("event_id").asString()));
                case "server.event.user_speech_start", "server.event.user_interrupt" -> speaking.run();
                case "server.event.transcription" -> {
                    if("user".equals(data.path("role").asString("")) && data.path("content").isString()){
                        String text=data.path("content").asString().strip();
                        long now=System.nanoTime();
                        if(!text.isEmpty() && (!text.equals(previous) || now-previousAt>2_000_000_000L)){
                            previous=text;
                            previousAt=now;
                            transcript.accept(text);
                        }
                    }
                }
                case "server.action.interaction_end" -> lost.run();
                // Never relay bot text, audio or provider-initiated tools to the application.
            }
        }
        @Override public CompletionStage<?> onClose(WebSocket ws,int code,String reason){if(!closed)lost.run();return null;}
        @Override public void onError(WebSocket ws,Throwable error){if(!closed)lost.run();}
        void close(){
            closed=true;
            outbound.clear();
            if(writer!=null && writer!=Thread.currentThread())writer.interrupt();
            if(socket!=null)socket.abort();
        }
    }
}
