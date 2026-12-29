package com.example.SARVAM_AI_HACK.ai;

import org.junit.jupiter.api.Test;

import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class VoiceAgentTest {
    @Test void delayedWriteDoesNotBlockReceivingOrReorderPcm() throws Exception {
        var socket=mock(WebSocket.class);
        var ready=new CountDownLatch(1);
        var received=new LinkedBlockingQueue<String>();
        var writes=new LinkedBlockingQueue<String>();
        var gate=new CompletableFuture<WebSocket>();
        when(socket.sendText(anyString(),eq(true))).thenAnswer(i->{
            String raw=i.getArgument(0);
            writes.add(raw);
            return raw.contains("audio_chunk") ? gate : CompletableFuture.completedFuture(socket);
        });
        var link=new VoiceAgent.Link("en-IN",ready::countDown,()->received.add("speech"),received::add,()->received.add("lost"));
        try {
            link.onOpen(socket);
            assertThat(ready.await(2,TimeUnit.SECONDS)).isTrue();
            assertThat(writes.remove()).contains("interaction_start");
            byte[] first=new byte[960], second=new byte[960];
            first[0]=42;
            second[959]=13;
            link.audio(first);
            assertThat(writes.poll(1,TimeUnit.SECONDS)).contains(Base64.getEncoder().encodeToString(first));
            link.audio(second);
            link.onText(socket,"{\"type\":\"server.event.user_speech_start\"}",true);
            byte[] utterance="{\"type\":\"server.event.transcription\",\"role\":\"user\",\"content\":\"मेरा स्टॉक\"}".getBytes(StandardCharsets.UTF_8);
            int split=utterance.length-4;
            link.onBinary(socket,ByteBuffer.wrap(utterance,0,split),false);
            link.onBinary(socket,ByteBuffer.wrap(utterance,split,4),true);
            assertThat(received).containsExactly("speech","मेरा स्टॉक");
            assertThat(writes).isEmpty();
            gate.complete(socket);
            assertThat(writes.poll(1,TimeUnit.SECONDS)).contains(Base64.getEncoder().encodeToString(second));
        } finally {link.close();}
    }

    @Test void stalledWriteFailsAndNeverStartsCapture() throws Exception {
        var socket=mock(WebSocket.class);
        var events=new LinkedBlockingQueue<String>();
        when(socket.sendText(anyString(),eq(true))).thenReturn(new CompletableFuture<>());
        var link=new VoiceAgent.Link("en-IN",()->events.add("ready"),()->{},events::add,()->events.add("lost"));
        try {
            link.onOpen(socket);
            assertThat(events.poll(4,TimeUnit.SECONDS)).isEqualTo("lost");
        } finally {link.close();}
    }
}
