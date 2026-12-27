package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.PageResponse;
import com.example.SARVAM_AI_HACK.dto.deal.DealResponse;
import com.example.SARVAM_AI_HACK.entity.Deal;
import com.example.SARVAM_AI_HACK.entity.DealStatus;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import com.example.SARVAM_AI_HACK.exception.ConflictException;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.exception.ForbiddenException;
import com.example.SARVAM_AI_HACK.exception.ResourceNotFoundException;
import com.example.SARVAM_AI_HACK.repository.DealRepository;
import com.example.SARVAM_AI_HACK.repository.ListingRepository;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.repository.RequirementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DealService {

    public static final int DEFAULT_PAGE_SIZE = 12;
    public static final int MAX_PAGE_SIZE = 50;

    private final DealRepository dealRepository;
    private final ListingRepository listingRepository;
    private final RequirementRepository requirementRepository;
    private final LiveUpdates live;
    private final MarketCalendar calendar;

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public PageResponse<DealResponse> listDeals(AuthenticatedUser principal, int page, int size,
                                                DealStatus status, String role, java.util.Map<String,String> filters) {
        var query = TradeQuery.parse(filters,true);
        Pageable pageable = PageRequest.of(Math.max(0,page),clampSize(size),query.order());
        String scope = role == null ? "all" : role.toLowerCase(java.util.Locale.ROOT);
        Page<Deal> result = dealRepository.findAll(query.deals(principal.businessId(),scope,status),pageable);
        var reserved = ListingAvailability.reservations(dealRepository,
                result.stream().map(d -> d.getOffer().getListing()).distinct().toList());
        return PageResponse.from(result, d -> DealResponse.from(calendar.day(),d,
                reserved.getOrDefault(d.getOffer().getListing().getId(),BigDecimal.ZERO)));
    }

    @Transactional(readOnly = true)
    public DealResponse getDeal(UUID dealId, AuthenticatedUser principal) {
        Deal deal = findDetailedOrThrow(dealId);
        requireParticipant(deal, principal);
        return toResponse(deal);
    }

    @Transactional
    public DealResponse completeDeal(UUID dealId, AuthenticatedUser principal) {
        WasteListing listing = lockListingForDeal(dealId);
        Deal deal = findDetailedOrThrow(dealId);
        requireParticipant(deal, principal);

        if (deal.getStatus() != DealStatus.CONFIRMED) {
            throw new ConflictException("Only confirmed deals can be completed. Current status: " + deal.getStatus() + ".");
        }

        BigDecimal agreedQty = deal.getOffer().getQuantity();
        BigDecimal nextRemaining = listing.getRemainingQuantity().subtract(agreedQty);
        if (nextRemaining.compareTo(BigDecimal.ZERO) < 0) {
            throw new ConflictException("Remaining stock is insufficient to complete this deal.");
        }

        listing.setRemainingQuantity(nextRemaining);
        listingRepository.save(listing);

        deal.setStatus(DealStatus.COMPLETED);
        deal = dealRepository.save(deal);
        live.trade(deal.getOffer(), deal);

        return DealResponse.from(calendar.day(),deal, sumReserved(listing.getId()));
    }

    @Transactional
    public DealResponse cancelDeal(UUID dealId, AuthenticatedUser principal) {
        WasteListing listing = lockListingForDeal(dealId);
        Deal deal = findDetailedOrThrow(dealId);
        requireParticipant(deal, principal);

        if (deal.getStatus() != DealStatus.CONFIRMED) {
            throw new ConflictException("Only confirmed deals can be cancelled. Current status: " + deal.getStatus() + ".");
        }

        deal.setStatus(DealStatus.CANCELLED);
        deal = dealRepository.save(deal);
        live.trade(deal.getOffer(), deal);

        return DealResponse.from(calendar.day(),deal, sumReserved(listing.getId()));
    }

    private WasteListing lockListingForDeal(UUID dealId) {
        var ref = dealRepository.findTradeRef(dealId)
                .orElseThrow(() -> new ResourceNotFoundException("Deal not found."));
        WasteListing listing = listingRepository.findByIdForUpdate(ref.listingId())
                .orElseThrow(() -> new ResourceNotFoundException("Listing not found."));
        if (ref.requirementId() != null) {
            requirementRepository.findForUpdate(ref.requirementId())
                    .orElseThrow(() -> new ResourceNotFoundException("Requirement not found."));
        }
        return listing;
    }

    private Deal findDetailedOrThrow(UUID dealId) {
        return dealRepository.findDetailedById(dealId)
                .orElseThrow(() -> new ResourceNotFoundException("Deal not found."));
    }

    private void requireParticipant(Deal deal, AuthenticatedUser principal) {
        UUID myBiz = principal.businessId();
        boolean isSupplier = deal.getOffer().getListing().getBusiness().getId().equals(myBiz);
        boolean isBuyer = deal.getOffer().getBuyerBusiness().getId().equals(myBiz);
        if (!isSupplier && !isBuyer) {
            throw new ForbiddenException("You do not have permission to access this deal.");
        }
    }

    private BigDecimal sumReserved(UUID listingId) {
        BigDecimal reserved = dealRepository.sumConfirmedQuantityByListingId(listingId);
        return reserved == null ? BigDecimal.ZERO : reserved;
    }

    private DealResponse toResponse(Deal deal) {
        UUID listingId = deal.getOffer().getListing().getId();
        return DealResponse.from(calendar.day(),deal, sumReserved(listingId));
    }

    private int clampSize(int size) {
        if (size <= 0) {
            return DEFAULT_PAGE_SIZE;
        }
        return Math.min(size, MAX_PAGE_SIZE);
    }
}
