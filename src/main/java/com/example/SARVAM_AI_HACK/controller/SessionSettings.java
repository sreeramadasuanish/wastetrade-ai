package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.service.MarketCalendar;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

@Component
record SessionSettings(@Value("${live.evaluation:false}") boolean live, MarketCalendar calendar) {
    // Advertise server capabilities only on successful session reads.
    <T> ResponseEntity<T> response(T body) {
        return ResponseEntity.ok().header("X-Market-Evaluation",
                "live=" + live + ",calendar=" + calendar.enabled()).body(body);
    }
}
