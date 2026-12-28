package com.example.SARVAM_AI_HACK.config;

import com.example.SARVAM_AI_HACK.ai.VoiceGateway;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.*;

@Configuration
@EnableWebSocket
@RequiredArgsConstructor
public class VoiceWebSocket implements WebSocketConfigurer {
    private final VoiceGateway voice;
    @Override public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(voice,"/api/v1/ai/voice/stream").addInterceptors(voice).setAllowedOrigins(voice.origins());
    }
}
