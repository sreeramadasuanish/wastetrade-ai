package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.PageResponse;
import com.example.SARVAM_AI_HACK.dto.marketplace.ListingSummary;
import com.example.SARVAM_AI_HACK.entity.Business;
import com.example.SARVAM_AI_HACK.entity.ListingStatus;
import com.example.SARVAM_AI_HACK.entity.MaterialCategory;
import com.example.SARVAM_AI_HACK.entity.MaterialUnit;
import com.example.SARVAM_AI_HACK.entity.QualityGrade;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.repository.DealRepository;
import com.example.SARVAM_AI_HACK.repository.ListingRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.ArgumentMatchers;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class MarketplaceServiceTest {

    private ListingRepository listingRepository;
    private DealRepository dealRepository;
    private MarketplaceService marketplaceService;

    @BeforeEach
    void setUp() {
        listingRepository = mock(ListingRepository.class);
        dealRepository = mock(DealRepository.class);
        marketplaceService = new MarketplaceService(new MarketCalendar(java.time.Clock.systemUTC(), true), listingRepository, dealRepository);
    }

    @Test
    void searchComputesAvailableQuantityFromBatchReservations() {
        Business business = new Business();
        business.setId(UUID.randomUUID());
        business.setName("EcoMetals Pvt Ltd");

        WasteListing listing = new WasteListing();
        listing.setId(UUID.randomUUID());
        listing.setBusiness(business);
        listing.setCategory(MaterialCategory.METAL);
        listing.setMaterial("Aluminium Scrap");
        listing.setUnit(MaterialUnit.KG);
        listing.setRemainingQuantity(new BigDecimal("1000.000"));
        listing.setPricePerUnit(new BigDecimal("185.50"));
        listing.setQuality(QualityGrade.A);
        listing.setLocation("Pune, Maharashtra");
        listing.setStatus(ListingStatus.ACTIVE);
        listing.setCreatedAt(Instant.now());
        listing.setUpdatedAt(Instant.now());

        Page<WasteListing> page = new PageImpl<>(List.of(listing));
        when(listingRepository.findAll(ArgumentMatchers.<Specification<WasteListing>>any(), any(Pageable.class)))
                .thenReturn(page);

        DealRepository.ListingReservation reservation = new DealRepository.ListingReservation() {
            @Override
            public UUID getListingId() {
                return listing.getId();
            }

            @Override
            public BigDecimal getReservedQuantity() {
                return new BigDecimal("250.500");
            }
        };
        when(dealRepository.sumConfirmedQuantitiesByListingIds(List.of(listing.getId())))
                .thenReturn(List.of(reservation));

        PageResponse<ListingSummary> response = marketplaceService.searchActiveListings(UUID.randomUUID(), java.util.Map.of("unit", "KG", "q", "alum", "category", "METAL", "minPrice", "100", "maxPrice", "200", "minQuantity", "500", "minQuality", "B", "city", "Pune", "sort", "price_asc"), 0, 100);

        assertEquals(1, response.items().size());
        ListingSummary summary = response.items().get(0);
        assertEquals("749.500", summary.availableQuantity());
        assertEquals("185.50", summary.pricePerUnit());
        assertEquals("EcoMetals Pvt Ltd", summary.businessName());

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(listingRepository).findAll(ArgumentMatchers.<Specification<WasteListing>>any(), pageableCaptor.capture());
        Pageable captured = pageableCaptor.getValue();
        assertEquals(MarketplaceService.MAX_PAGE_SIZE, captured.getPageSize());
        assertEquals(Sort.Direction.ASC, captured.getSort().getOrderFor("pricePerUnit").getDirection());
    }

    @Test
    void rejectsInvalidPriceRangeQuantityAndSortOption() {
        assertThrows(
                BadRequestException.class,
                () -> marketplaceService.searchActiveListings(UUID.randomUUID(), java.util.Map.of("unit", "KG", "minPrice", "300", "maxPrice", "100", "sort", "newest"), 0, 12)
        );
        assertThrows(
                BadRequestException.class,
                () -> marketplaceService.searchActiveListings(UUID.randomUUID(), java.util.Map.of("unit", "KG", "minPrice", "-1", "sort", "newest"), 0, 12)
        );
        assertThrows(
                BadRequestException.class,
                () -> marketplaceService.searchActiveListings(UUID.randomUUID(), java.util.Map.of("unit", "KG", "minQuantity", "-10", "sort", "newest"), 0, 12)
        );
        assertThrows(
                BadRequestException.class,
                () -> marketplaceService.searchActiveListings(UUID.randomUUID(), java.util.Map.of("unit", "KG", "sort", "invalid_sort"), 0, 12)
        );
    }

    @Test
    void clampsNegativePageAndDefaultSize() {
        when(listingRepository.findAll(ArgumentMatchers.<Specification<WasteListing>>any(), any(Pageable.class)))
                .thenReturn(Page.empty());

        PageResponse<ListingSummary> response = marketplaceService.searchActiveListings(UUID.randomUUID(), java.util.Map.of("unit", "KG", "sort", "quantity_desc"), -3, 0);

        assertEquals(0, response.items().size());
        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(listingRepository).findAll(ArgumentMatchers.<Specification<WasteListing>>any(), pageableCaptor.capture());
        Pageable captured = pageableCaptor.getValue();
        assertEquals(0, captured.getPageNumber());
        assertEquals(MarketplaceService.DEFAULT_PAGE_SIZE, captured.getPageSize());
        assertTrue(captured.getSort().isUnsorted()); // Criteria orders by derived stock.
    }
}
