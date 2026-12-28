package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.PageResponse;
import com.example.SARVAM_AI_HACK.dto.marketplace.ListingSummary;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import com.example.SARVAM_AI_HACK.repository.DealRepository;
import com.example.SARVAM_AI_HACK.repository.ListingRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MarketplaceService {
    private final MarketCalendar calendar;

    public static final int DEFAULT_PAGE_SIZE = 12;
    public static final int MAX_PAGE_SIZE = 50;

    private final ListingRepository listingRepository;
    private final DealRepository dealRepository;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<ListingSummary> searchActiveListings(
            UUID businessId, Map<String,String> filters, int page,
            int size
    ) {
        var filter = new InventoryQuery(filters, InventoryQuery.Kind.MARKET, calendar);
        Pageable pageable = PageRequest.of(Math.max(0,page), clampSize(size), filter.order());
        Page<WasteListing> result = listingRepository.findAll(filter.filter(businessId), pageable);
        Map<UUID, BigDecimal> reservedByListing = ListingAvailability.reservations(dealRepository, result.getContent());

        return PageResponse.from(
                result,
                listing -> ListingSummary.from(calendar.day(),
                        listing,
                        reservedByListing.getOrDefault(listing.getId(), BigDecimal.ZERO)
                )
        );
    }

    private int clampSize(int size) {
        if (size <= 0) {
            return DEFAULT_PAGE_SIZE;
        }
        return Math.min(size, MAX_PAGE_SIZE);
    }

}
