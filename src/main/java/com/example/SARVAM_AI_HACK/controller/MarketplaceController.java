package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.dto.common.PageResponse;
import com.example.SARVAM_AI_HACK.dto.marketplace.ListingSummary;
import com.example.SARVAM_AI_HACK.service.MarketplaceService;
import lombok.RequiredArgsConstructor;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;


@RestController
@RequestMapping("/api/v1/marketplace")
@RequiredArgsConstructor
public class MarketplaceController {

    private final MarketplaceService marketplaceService;

    @GetMapping
    public ResponseEntity<PageResponse<ListingSummary>> search(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam java.util.Map<String,String> filters,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "12") int size
    ) {
        return ResponseEntity.ok(marketplaceService.searchActiveListings(
                user.businessId(), filters, page, size
        ));
    }
}
