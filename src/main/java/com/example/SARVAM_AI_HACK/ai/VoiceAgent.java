package com.example.SARVAM_AI_HACK.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import static com.example.SARVAM_AI_HACK.ai.VoiceTools.JSON;

/** Voice Agents SDK 0.0.42 wire contract. A connection belongs to exactly one explicit microphone turn. */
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

    Link connect(String language,Runnable ready,Consumer<String> transcript,Runnable lost) throws Exception {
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
        var link=new Link(language,ready,transcript,lost);
        try {
            http.newWebSocketBuilder().connectTimeout(Duration.ofSeconds(5)).buildAsync(url,link).get(7,TimeUnit.SECONDS);
            return link;
        } catch(Exception failure){link.close();throw failure;}
    }

    static class Link implements WebSocket.Listener {
        private final String language;
        private final Runnable ready,lost;
        private final Consumer<String> transcript;
        private final StringBuilder buffer=new StringBuilder();
        private volatile WebSocket socket;
        private volatile boolean closed;
        private boolean received;
        Link(String language,Runnable ready,Consumer<String> transcript,Runnable lost){
            this.language=language;this.ready=ready;this.transcript=transcript;this.lost=lost;
        }
        private synchronized void send(String type,Map<String,Object> fields) {
            if(closed) return;
            var message=new HashMap<>(fields);
            message.put("type",type);
            message.put("origin","client");
            message.put("timestamp",System.currentTimeMillis()/1000.0);
            socket.sendText(JSON.writeValueAsString(message),true).orTimeout(2,TimeUnit.SECONDS).join();
        }
        @Override public void onOpen(WebSocket ws){
            socket=ws;
            if(closed){ws.abort();return;}
            send("client.action.interaction_start",Map.of("initial_language_name",language.equals("hi-IN")?"Hindi":"English"));
            ws.request(1);
        }
        void audio(byte[] bytes){
            send("client.media.audio_chunk",Map.of("format","audio/wav","sample_rate",16000,
                    "audio_base64",Base64.getEncoder().encodeToString(bytes)));
        }
        @Override public CompletionStage<?> onText(WebSocket ws,CharSequence part,boolean last){
            if(buffer.length()+part.length()>131072){close();lost.run();return null;}
            buffer.append(part);
            if(last && !closed){
                var data=JSON.readTree(buffer.toString());
                buffer.setLength(0);
                switch(data.path("type").asString("")){
                    case "server.system.ping" -> send("client.system.pong",Map.of("event_id",data.path("event_id").asString()));
                    case "server.action.interaction_connected" -> ready.run();
                    case "server.event.transcription" -> {
                        if(!received && "user".equals(data.path("role").asString("")) && data.path("content").isString()){
                            received=true;
                            transcript.accept(data.path("content").asString());
                        }
                    }
                    case "server.action.interaction_end" -> lost.run();
                    // Never relay bot text, audio or provider-initiated tools to the application.
                }
            }
            if(!closed) ws.request(1);
            return null;
        }
        @Override public CompletionStage<?> onClose(WebSocket ws,int code,String reason){if(!closed)lost.run();return null;}
        @Override public void onError(WebSocket ws,Throwable error){if(!closed)lost.run();}
        void close(){closed=true;if(socket!=null)socket.abort();}
    }
}
