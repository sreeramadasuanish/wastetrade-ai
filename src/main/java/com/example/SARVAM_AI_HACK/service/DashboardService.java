package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.dashboard.DashboardResponse;
import com.example.SARVAM_AI_HACK.dto.dashboard.DashboardResponse.BuyerSummary;
import com.example.SARVAM_AI_HACK.dto.dashboard.DashboardResponse.SupplierSummary;
import com.example.SARVAM_AI_HACK.dto.dashboard.DashboardResponse.UnitQuantity;
import com.example.SARVAM_AI_HACK.dto.deal.DealResponse;
import com.example.SARVAM_AI_HACK.dto.marketplace.ListingSummary;
import com.example.SARVAM_AI_HACK.dto.offer.OfferResponse;
import com.example.SARVAM_AI_HACK.dto.requirement.RequirementResponse;
import com.example.SARVAM_AI_HACK.entity.BuyerRequirement;
import com.example.SARVAM_AI_HACK.entity.Deal;
import com.example.SARVAM_AI_HACK.entity.DealStatus;
import com.example.SARVAM_AI_HACK.entity.ListingStatus;
import com.example.SARVAM_AI_HACK.entity.MaterialUnit;
import com.example.SARVAM_AI_HACK.entity.RequirementStatus;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import com.example.SARVAM_AI_HACK.repository.DealRepository;
import com.example.SARVAM_AI_HACK.repository.ListingRepository;
import com.example.SARVAM_AI_HACK.repository.RequirementRepository;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DashboardService {
    private final MarketCalendar calendar;
    @org.springframework.beans.factory.annotation.Value("${ai.insights.enabled:false}")
    private boolean insightsEnabled;

    private static final int RECENT_LIMIT = 5;

    private final ListingRepository listingRepository;
    private final RequirementRepository requirementRepository;
    private final OfferService offerService;
    private final DealRepository dealRepository;
    private final MatchingService matchingService;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public DashboardResponse getDashboard(AuthenticatedUser principal) {
        UUID businessId = principal.businessId();
        Pageable recentPage = PageRequest.of(0, RECENT_LIMIT, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.asc("id")));
        Pageable recentUnorderedPage = PageRequest.of(0, RECENT_LIMIT);

        SupplierSummary supplier = buildSupplierSummary(businessId, recentPage, recentUnorderedPage);
        BuyerSummary buyer = buildBuyerSummary(principal, businessId, recentPage, recentUnorderedPage);

        return new DashboardResponse(supplier, buyer, insightsEnabled ? Map.of(
                "supplier", supplierFacts(businessId, supplier).version(),
                "buyer", buyerFacts(businessId, buyer).version()) : Map.of());
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public DashboardFacts snapshot(AuthenticatedUser principal, String perspective) {
        UUID id = principal.businessId();
        var recent = PageRequest.of(0, RECENT_LIMIT, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.asc("id")));
        var page = PageRequest.of(0, RECENT_LIMIT);
        return perspective.equals("supplier")
                ? supplierFacts(id, buildSupplierSummary(id, recent, page))
                : buyerFacts(id, buildBuyerSummary(principal, id, recent, page));
    }

    private DashboardFacts supplierFacts(UUID id, SupplierSummary summary) {
        var facts = new DashboardFacts.Builder("supplier", calendar.day());
        facts.add("LISTINGS", summary.totalListings(), "owned listings", "Review listings", "/listings?view=all");
        facts.add("PUBLISHED", summary.activeListings(), "published listings including zero availability",
                "Review published listings", "/listings?view=all&status=ACTIVE");
        facts.add("ACTIVE", summary.ownerActiveListings(), "active listings including reserved stock",
                "Check active listings", "/listings?view=active");
        // Supplier visibility starts with a participant offer, never a buyer's private recommendations.
        facts.add("LINKED", summary.recentPendingOffers().stream().filter(o->o.requirementId()!=null).count(),
                "of your latest incoming offers linked to buyer requirements", "Review matched offers",
                "/offers?view=active&direction=received&role=supplier");
        for (var value : summary.availableQuantityByUnit())
            facts.amount("AVAILABLE", value.unit(), new BigDecimal(value.availableQuantity()), "available now",
                    "View stock", "/listings?scope=available&unit=" + value.unit());
        for (var value : dealRepository.reservedByUnit(id, DealStatus.CONFIRMED))
            facts.amount("RESERVED", value.getUnit(), value.getAmount(), "reserved for confirmed deals",
                    "Review commitments", "/deals?status=CONFIRMED&role=supplier&unit=" + value.getUnit());
        if (calendar.day() != null) {
            facts.calendar("/listings", filters -> listingRepository.count(
                    new InventoryQuery(filters, InventoryQuery.Kind.LISTING, calendar).filter(id)));
        }
        return facts.finish(summary.receivedPendingOffers(), summary.confirmedDeals(),
                summary.completedDeals(), summary.cancelledDeals());
    }

    private DashboardFacts buyerFacts(UUID id, BuyerSummary summary) {
        var facts = new DashboardFacts.Builder("buyer", calendar.day());
        facts.add("ACTIVE", summary.activeRequirements(), "active requirements",
                "Review requirements", "/requirements?view=active");
        facts.add("MATCHES", summary.distinctEligibleMatches(), "distinct eligible listings across active requirements",
                "Compare matches", "/matches?scope=all");
        facts.add("SENT", offerService.actionable(id,"sent","buyer",null,PageRequest.of(0,1)).totalElements(),
                "active offers awaiting a supplier response", "Track sent offers", "/offers?view=active&direction=sent&role=buyer");
        var rows = requirementRepository.findByBusinessIdAndStatus(id, RequirementStatus.ACTIVE);
        var outstanding = new EnumMap<MaterialUnit, BigDecimal>(MaterialUnit.class);
        for (var row : RequirementDemand.responses(calendar.day(), requirementRepository, rows)) {
            if (row.eligibility().eligible())
                outstanding.merge(row.unit(), new BigDecimal(row.outstandingQuantity()), BigDecimal::add);
        }
        outstanding.forEach((unit, amount) -> facts.amount("DEMAND", unit, amount, "still needed for active requirements",
                "Check outstanding demand", "/requirements?view=active&unit=" + unit));
        if (calendar.day() != null) {
            facts.calendar("/requirements", filters -> requirementRepository.count(
                    new InventoryQuery(filters, InventoryQuery.Kind.REQUIREMENT, calendar).filter(id)));
        }
        return facts.finish(summary.receivedPendingOffers(), summary.confirmedDeals(),
                summary.completedDeals(), summary.cancelledDeals());
    }

    private SupplierSummary buildSupplierSummary(UUID businessId, Pageable recentPage, Pageable recentOfferDealPage) {
        long totalListings = listingRepository.countByBusinessId(businessId);
        long activeListings = listingRepository.countByBusinessIdAndStatus(businessId, ListingStatus.ACTIVE);

        List<WasteListing> activeListingRows = listingRepository.findByBusinessIdAndStatusIn(
                businessId,
                List.of(ListingStatus.ACTIVE)
        );
        Map<UUID, BigDecimal> activeReserved = loadReservedQuantities(activeListingRows);

        Map<MaterialUnit, BigDecimal> totalsByUnit = new EnumMap<>(MaterialUnit.class);
        for (WasteListing listing : activeListingRows) {
            BigDecimal reserved = activeReserved.getOrDefault(listing.getId(), BigDecimal.ZERO);
            BigDecimal available = listing.availableQuantity(reserved);
            if (com.example.SARVAM_AI_HACK.dto.common.Eligibility.supply(listing, available, calendar.day()).eligible())
                totalsByUnit.merge(listing.getUnit(), available, BigDecimal::add);
        }

        List<UnitQuantity> availableByUnit = new ArrayList<>();
        for (MaterialUnit unit : MaterialUnit.values()) {
            BigDecimal total = totalsByUnit.get(unit);
            if (total != null && total.compareTo(BigDecimal.ZERO) > 0) {
                availableByUnit.add(new UnitQuantity(unit, total.setScale(3, RoundingMode.HALF_UP).toPlainString()));
            }
        }

        var pending = offerService.actionable(businessId, "received", "supplier", null, recentOfferDealPage);
        long receivedPendingOffers = pending.totalElements();
        long confirmedDeals = dealRepository.countForSupplierByStatus(businessId, DealStatus.CONFIRMED);
        long completedDeals = dealRepository.countForSupplierByStatus(businessId, DealStatus.COMPLETED);

        List<WasteListing> recentListingRows = listingRepository.findByBusinessId(businessId, recentPage).getContent();
        Map<UUID, BigDecimal> recentReserved = loadReservedQuantities(recentListingRows);
        List<ListingSummary> recentListings = recentListingRows.stream()
                .map(l -> ListingSummary.from(calendar.day(), l, recentReserved.getOrDefault(l.getId(), BigDecimal.ZERO)))
                .toList();

        List<OfferResponse> recentPendingOffers = pending.items();

        List<Deal> recentDealRows = dealRepository.findRecentConfirmedForSupplier(businessId, recentOfferDealPage);
        Map<UUID, BigDecimal> dealListingReserved = loadReservedQuantitiesForDeals(recentDealRows);
        List<DealResponse> recentActiveDeals = recentDealRows.stream()
                .map(d -> DealResponse.from(calendar.day(),
                        d,
                        dealListingReserved.getOrDefault(d.getOffer().getListing().getId(), BigDecimal.ZERO)
                ))
                .toList();

        return new SupplierSummary(
                totalListings,
                activeListings,
                listingRepository.count(new InventoryQuery(Map.of("view","active"), InventoryQuery.Kind.LISTING, calendar).filter(businessId)),
                availableByUnit,
                receivedPendingOffers,
                confirmedDeals,
                completedDeals,
                dealRepository.countForSupplierByStatus(businessId, DealStatus.CANCELLED),
                recentListings,
                recentPendingOffers,
                recentActiveDeals
        );
    }

    private BuyerSummary buildBuyerSummary(
            AuthenticatedUser principal,
            UUID businessId,
            Pageable recentPage,
            Pageable recentOfferDealPage
    ) {
        long activeRequirementsCount = requirementRepository.count(
                new InventoryQuery(Map.of("view","active"), InventoryQuery.Kind.REQUIREMENT, calendar).filter(businessId));

        List<BuyerRequirement> activeRequirements = requirementRepository.findByBusinessIdAndStatus(
                businessId,
                RequirementStatus.ACTIVE
        );
        long distinctEligibleMatches = matchingService.countDistinctEligibleListings(businessId, activeRequirements);

        var pending = offerService.actionable(businessId, "received", "buyer", null, recentOfferDealPage);
        long receivedPendingOffers = pending.totalElements();
        long confirmedDeals = dealRepository.countForBuyerByStatus(businessId, DealStatus.CONFIRMED);
        long completedDeals = dealRepository.countForBuyerByStatus(businessId, DealStatus.COMPLETED);

        List<RequirementResponse> recentRequirements = RequirementDemand.responses(calendar.day(), requirementRepository,
                requirementRepository.findByBusinessId(businessId, recentPage).getContent());

        List<OfferResponse> recentPendingOffers = pending.items();

        List<Deal> recentDealRows = dealRepository.findRecentConfirmedForBuyer(businessId, recentOfferDealPage);
        Map<UUID, BigDecimal> dealListingReserved = loadReservedQuantitiesForDeals(recentDealRows);
        List<DealResponse> recentActiveDeals = recentDealRows.stream()
                .map(d -> DealResponse.from(calendar.day(),
                        d,
                        dealListingReserved.getOrDefault(d.getOffer().getListing().getId(), BigDecimal.ZERO)
                ))
                .toList();

        return new BuyerSummary(
                activeRequirementsCount,
                distinctEligibleMatches,
                receivedPendingOffers,
                confirmedDeals,
                completedDeals,
                dealRepository.countForBuyerByStatus(businessId, DealStatus.CANCELLED),
                recentRequirements,
                recentPendingOffers,
                recentActiveDeals
        );
    }

    private Map<UUID, BigDecimal> loadReservedQuantities(List<WasteListing> listings) {
        if (listings.isEmpty()) {
            return Map.of();
        }
        List<UUID> ids = listings.stream().map(WasteListing::getId).distinct().toList();
        return queryReservations(ids);
    }

    private Map<UUID, BigDecimal> loadReservedQuantitiesForDeals(List<Deal> deals) {
        if (deals.isEmpty()) {
            return Map.of();
        }
        List<UUID> ids = deals.stream().map(d -> d.getOffer().getListing().getId()).distinct().toList();
        return queryReservations(ids);
    }

    private Map<UUID, BigDecimal> queryReservations(List<UUID> listingIds) {
        List<DealRepository.ListingReservation> rows = dealRepository.sumConfirmedQuantitiesByListingIds(listingIds);
        Map<UUID, BigDecimal> map = new HashMap<>(rows.size());
        for (DealRepository.ListingReservation row : rows) {
            map.put(row.getListingId(), row.getReservedQuantity());
        }
        return map;
    }
}
