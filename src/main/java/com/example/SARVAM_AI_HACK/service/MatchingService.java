package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.PageResponse;
import com.example.SARVAM_AI_HACK.dto.marketplace.ListingSummary;
import com.example.SARVAM_AI_HACK.dto.match.MatchResponse;
import com.example.SARVAM_AI_HACK.dto.match.MatchResponse.ScoreFactor;
import com.example.SARVAM_AI_HACK.dto.match.DistinctMatchResponse;
import com.example.SARVAM_AI_HACK.entity.Business;
import com.example.SARVAM_AI_HACK.entity.BuyerRequirement;
import com.example.SARVAM_AI_HACK.entity.ListingStatus;
import com.example.SARVAM_AI_HACK.entity.MaterialUnit;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import com.example.SARVAM_AI_HACK.exception.ForbiddenException;
import com.example.SARVAM_AI_HACK.exception.ResourceNotFoundException;
import com.example.SARVAM_AI_HACK.repository.DealRepository;
import com.example.SARVAM_AI_HACK.repository.ListingRepository;
import com.example.SARVAM_AI_HACK.repository.RequirementRepository;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.example.SARVAM_AI_HACK.dto.common.Eligibility;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import com.example.SARVAM_AI_HACK.entity.RequirementStatus;
import com.example.SARVAM_AI_HACK.exception.ConflictException;
import org.springframework.transaction.annotation.Isolation;
import java.util.List;
import java.util.Locale;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MatchingService {
    private final MarketCalendar calendar;

    public static final int DEFAULT_PAGE_SIZE = 12;
    public static final int MAX_PAGE_SIZE = 50;

    static final int MATERIAL_MAX = 30;
    static final int CATEGORY_MAX = 15;
    static final int QUANTITY_MAX = 20;
    static final int QUALITY_MAX = 15;
    static final int QUALITY_EQUAL = 10;
    static final int PRICE_MAX = 15;
    static final int PRICE_BELOW_MIN = 8;
    static final int PRICE_ABOVE_MAX = 0;
    static final int DISTANCE_MAX = 5;
    static final int DISTANCE_NEAR = 5;
    static final int DISTANCE_MEDIUM = 3;
    static final int DISTANCE_FAR = 1;

    private static final BigDecimal KG_PER_TONNE = new BigDecimal("1000");
    private static final double EARTH_RADIUS_KM = 6371.0;

    private final RequirementRepository requirementRepository;
    private final ListingRepository listingRepository;
    private final DealRepository dealRepository;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<MatchResponse> findMatches(
            UUID requirementId,
            AuthenticatedUser principal,
            int page,
            int size
    ) {
        return findMatches(requirementId, principal, page, size, Map.of());
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<MatchResponse> findMatches(UUID requirementId, AuthenticatedUser principal,
                                                   int page, int size, Map<String,String> filters) {
        BuyerRequirement requirement = activeRequirement(requirementId, principal);
        var demand = RequirementDemand.load(requirementRepository, requirement);
        int safePage = Math.max(0, page);
        int safeSize = clampSize(size);
        if (demand.review() || demand.outstanding().signum() == 0) {
            return new PageResponse<>(List.of(), safePage, safeSize, 0);
        }

        var search = new MatchSearch(filters);
        List<WasteListing> candidates = search.active() ? search.listings(principal.businessId(), requirement) :
                listingRepository.findByStatusAndCategoryAndBusinessIdNot(
                ListingStatus.ACTIVE,
                requirement.getCategory(),
                requirement.getBusiness().getId()
        );

        var reservations = ListingAvailability.reservations(dealRepository, candidates);
        List<ScoredMatch> scored = new ArrayList<>();
        for (WasteListing listing : candidates) {
            var match = evaluate(requirement, demand, listing, reservations.getOrDefault(listing.getId(), BigDecimal.ZERO));
            if (match != null) scored.add(match);
        }

        if (!search.explicitOrder()) scored.sort(
                Comparator.comparingInt((ScoredMatch m) -> m.response().score()).reversed()
                        .thenComparing(ScoredMatch::comparableUnitPrice)
                        .thenComparing(ScoredMatch::listingId)
        );

        int total = scored.size();
        int fromIndex = (int) Math.min((long) safePage * safeSize, total);
        int toIndex = Math.min(fromIndex + safeSize, total);

        List<MatchResponse> items = scored.subList(fromIndex, toIndex).stream()
                .map(ScoredMatch::response)
                .toList();

        return new PageResponse<>(items, safePage, safeSize, total);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public long countDistinctEligibleListings(UUID businessId, List<BuyerRequirement> requirements) {
        return eligibleListingIds(businessId, requirements).size();
    }

    Set<UUID> eligibleListingIds(UUID businessId, List<BuyerRequirement> requirements) {
        if (requirements.isEmpty()) return Set.of();
        var links = requirementRepository.links(requirements.stream().map(BuyerRequirement::getId).toList());
        Map<UUID, List<RequirementRepository.Link>> linksByRequirement = links.stream()
                .collect(java.util.stream.Collectors.groupingBy(RequirementRepository.Link::getRequirementId));
        return eligibleListingIds(businessId, requirements, linksByRequirement);
    }

    Set<UUID> eligibleListingIds(UUID businessId, List<BuyerRequirement> requirements,
                                  Map<UUID, List<RequirementRepository.Link>> linksByRequirement) {
        List<WasteListing> candidates = listingRepository.findByStatusAndBusinessIdNot(ListingStatus.ACTIVE, businessId);
        if (candidates.isEmpty()) return Set.of();
        var reservations = ListingAvailability.reservations(dealRepository, candidates);
        Set<UUID> eligibleIds = new HashSet<>();
        for (BuyerRequirement requirement : requirements) {
            var demand = RequirementDemand.calculate(requirement,
                    linksByRequirement.getOrDefault(requirement.getId(), List.of()));
            for (WasteListing listing : candidates) {
                if (isEligible(requirement, demand, listing,
                        reservations.getOrDefault(listing.getId(), BigDecimal.ZERO))) {
                    eligibleIds.add(listing.getId());
                }
            }
        }
        return eligibleIds;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<DistinctMatchResponse> findDistinctMatches(AuthenticatedUser principal, int page, int size) {
        return findDistinctMatches(principal, page, size, Map.of());
    }

    // Use the same available stock, date, owner exclusion and unit rules as discovery.
    private final class MatchSearch {
        final Map<String,String> params;
        MatchSearch(Map<String,String> input) {
            params = new HashMap<>(input);
            for (var k : List.of("page","size","scope","requirementId","view")) params.remove(k);
        }
        boolean explicitOrder() { return params.containsKey("sort"); }
        boolean active() { return !params.isEmpty(); }
        List<WasteListing> listings(UUID owner, BuyerRequirement requirement) {
            var query = new InventoryQuery(params, InventoryQuery.Kind.MARKET, calendar);
            var spec = query.<WasteListing>filter(owner);
            if (requirement != null) spec = spec.and((root,q,cb) -> cb.equal(root.get("category"), requirement.getCategory()));
            return listingRepository.findAll(spec, query.order());
        }
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<DistinctMatchResponse> findDistinctMatches(AuthenticatedUser principal, int page, int size,
                                                                  Map<String,String> filters) {
        var search = new MatchSearch(filters);
        int safePage = Math.max(0, page);
        int safeSize = clampSize(size);
        List<BuyerRequirement> requirements = requirementRepository.findByBusinessIdAndStatus(
                principal.businessId(), RequirementStatus.ACTIVE);
        if (requirements.isEmpty()) return new PageResponse<>(List.of(), safePage, safeSize, 0);

        var links = requirementRepository.links(requirements.stream().map(BuyerRequirement::getId).toList());
        Map<UUID, List<RequirementRepository.Link>> linksByRequirement = links.stream()
                .collect(java.util.stream.Collectors.groupingBy(RequirementRepository.Link::getRequirementId));
        List<WasteListing> candidates = search.active() ? search.listings(principal.businessId(), null) :
                listingRepository.findByStatusAndBusinessIdNot(ListingStatus.ACTIVE, principal.businessId());
        if (candidates.isEmpty()) return new PageResponse<>(List.of(), safePage, safeSize, 0);
        var reservations = ListingAvailability.reservations(dealRepository, candidates);
        Map<UUID, DistinctScoredMatch> bestByListing = new HashMap<>();
        for (BuyerRequirement requirement : requirements) {
            var demand = RequirementDemand.calculate(requirement,
                    linksByRequirement.getOrDefault(requirement.getId(), List.of()));
            for (WasteListing listing : candidates) {
                ScoredMatch scored = evaluate(requirement, demand, listing,
                        reservations.getOrDefault(listing.getId(), BigDecimal.ZERO));
                if (scored == null) continue;
                var candidate = new DistinctScoredMatch(requirement.getId(), requirement.getMaterial(), scored);
                bestByListing.merge(listing.getId(), candidate,
                        (left, right) -> DISTINCT_ORDER.compare(left, right) <= 0 ? left : right);
            }
        }
        List<DistinctScoredMatch> ranked = search.explicitOrder()
                ? candidates.stream().map(l -> bestByListing.get(l.getId())).filter(java.util.Objects::nonNull).toList()
                : bestByListing.values().stream().sorted(DISTINCT_ORDER).toList();
        int fromIndex = (int) Math.min((long) safePage * safeSize, ranked.size());
        int toIndex = Math.min(fromIndex + safeSize, ranked.size());
        List<DistinctMatchResponse> items = ranked.subList(fromIndex, toIndex).stream()
                .map(row -> new DistinctMatchResponse(row.requirementId(), row.requirementMaterial(),
                        row.scored().response())).toList();
        return new PageResponse<>(items, safePage, safeSize, ranked.size());
    }

    private static final Comparator<DistinctScoredMatch> DISTINCT_ORDER =
            Comparator.comparingInt((DistinctScoredMatch row) -> row.scored().response().score()).reversed()
                    .thenComparing(row -> row.scored().comparableUnitPrice())
                    .thenComparing(row -> row.scored().listingId())
                    .thenComparing(DistinctScoredMatch::requirementId);

    private BuyerRequirement activeRequirement(UUID id, AuthenticatedUser principal) {
        var r = requirementRepository.findWithBusinessById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Requirement not found."));
        if (!r.getBusiness().getId().equals(principal.businessId())) {
            throw new ForbiddenException("You do not have permission to view matches for this requirement.");
        }
        if (r.getStatus() != RequirementStatus.ACTIVE) {
            throw new ConflictException("Only active requirements can receive matches.");
        }
        return r;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public MatchResponse findPair(UUID requirementId, UUID listingId, AuthenticatedUser principal) {
        var r = activeRequirement(requirementId, principal);
        var listing = listingRepository.findById(listingId)
                .orElseThrow(() -> new ResourceNotFoundException("Listing not found."));
        var match = evaluate(r, RequirementDemand.load(requirementRepository, r), listing,
                dealRepository.sumConfirmedQuantityByListingId(listingId));
        if (match == null) throw new ResourceNotFoundException("Eligible match not found for this requirement and listing.");
        return match.response();
    }

    private ScoredMatch evaluate(BuyerRequirement r, RequirementDemand demand, WasteListing listing, BigDecimal reserved) {
        if (!isEligible(r, demand, listing, reserved)) return null;
        BigDecimal price = convertUnitPrice(listing.getPricePerUnit(), listing.getUnit(), r.getUnit());
        MatchResponse response = scoreListing(listing, reserved, r, price,
                resolveCoords(r.getLatitude(), r.getLongitude(), r.getBusiness()),
                resolveCoords(listing.getLatitude(), listing.getLongitude(), listing.getBusiness()));
        return new ScoredMatch(response, price, listing.getId());
    }

    private boolean isEligible(BuyerRequirement requirement, RequirementDemand demand,
                               WasteListing listing, BigDecimal reserved) {
        // A shared current day proves inclusive overlap.
        var today = calendar.day();
        if (!Eligibility.supply(listing, listing.availableQuantity(reserved), today).eligible()
                || !Eligibility.demand(requirement, demand.outstanding(), demand.review(), today).eligible()
                || listing.getBusiness().getId().equals(requirement.getBusiness().getId())
                || demand.pending().containsKey(listing.getId()) || !demand.eligible(requirement, listing)) return false;
        BigDecimal stock = convertQuantity(listing.availableQuantity(reserved), listing.getUnit(), requirement.getUnit());
        return stock.compareTo(demand.outstanding()) >= 0;
    }

    private MatchResponse scoreListing(
            WasteListing listing,
            BigDecimal reserved,
            BuyerRequirement requirement,
            BigDecimal comparableUnitPrice,
            Coords reqCoords,
            Coords listingCoords
    ) {
        List<ScoreFactor> factors = new ArrayList<>(6);

        factors.add(new ScoreFactor(
                "material",
                "Material",
                MATERIAL_MAX,
                MATERIAL_MAX,
                true,
                "Matches " + requirement.getMaterial()
        ));
        factors.add(new ScoreFactor(
                "category",
                "Category",
                CATEGORY_MAX,
                CATEGORY_MAX,
                true,
                "Matches " + requirement.getCategory()
        ));
        factors.add(new ScoreFactor(
                "quantity",
                "Quantity",
                QUANTITY_MAX,
                QUANTITY_MAX,
                true,
                "Sufficient available supply"
        ));

        boolean qualityAbove = listing.getQuality().getRank() > requirement.getMinimumQuality().getRank();
        int qualityPoints = qualityAbove ? QUALITY_MAX : QUALITY_EQUAL;
        factors.add(new ScoreFactor(
                "quality",
                "Quality",
                qualityPoints,
                QUALITY_MAX,
                true,
                qualityAbove
                        ? "Grade " + listing.getQuality() + " exceeds minimum Grade " + requirement.getMinimumQuality()
                        : "Grade " + listing.getQuality() + " meets minimum requirement"
        ));

        int pricePoints;
        String priceDetail;
        if (comparableUnitPrice.compareTo(requirement.getMinPrice()) < 0) {
            pricePoints = PRICE_BELOW_MIN;
            priceDetail = "Below requested minimum price";
        } else if (comparableUnitPrice.compareTo(requirement.getMaxPrice()) <= 0) {
            pricePoints = PRICE_MAX;
            priceDetail = "Within your budget range";
        } else {
            pricePoints = PRICE_ABOVE_MAX;
            priceDetail = "Outside budget";
        }
        factors.add(new ScoreFactor(
                "price",
                "Price",
                pricePoints,
                PRICE_MAX,
                true,
                priceDetail
        ));

        int rawScore = MATERIAL_MAX + CATEGORY_MAX + QUANTITY_MAX + qualityPoints + pricePoints;
        int denominator = MATERIAL_MAX + CATEGORY_MAX + QUANTITY_MAX + QUALITY_MAX + PRICE_MAX;
        boolean distanceKnown = reqCoords != null && listingCoords != null;
        String distanceKmStr = null;

        if (distanceKnown) {
            double km = haversineKm(reqCoords.lat(), reqCoords.lon(), listingCoords.lat(), listingCoords.lon());
            distanceKmStr = BigDecimal.valueOf(km).setScale(1, RoundingMode.HALF_UP).toPlainString();
            int distancePoints;
            String distanceDetail;
            if (km <= 50.0) {
                distancePoints = DISTANCE_NEAR;
                distanceDetail = distanceKmStr + " km away (within 50 km)";
            } else if (km <= 200.0) {
                distancePoints = DISTANCE_MEDIUM;
                distanceDetail = distanceKmStr + " km away (within 200 km)";
            } else {
                distancePoints = DISTANCE_FAR;
                distanceDetail = distanceKmStr + " km away (beyond 200 km)";
            }
            rawScore += distancePoints;
            denominator += DISTANCE_MAX;
            factors.add(new ScoreFactor(
                    "distance",
                    "Distance",
                    distancePoints,
                    DISTANCE_MAX,
                    true,
                    distanceDetail
            ));
        } else {
            factors.add(new ScoreFactor(
                    "distance",
                    "Distance",
                    0,
                    DISTANCE_MAX,
                    false,
                    "Distance unknown"
            ));
        }

        int normalizedScore = BigDecimal.valueOf(rawScore)
                .multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(denominator), 0, RoundingMode.HALF_UP)
                .intValue();

        ListingSummary summary = ListingSummary.from(calendar.day(), listing, reserved);
        return new MatchResponse(summary, normalizedScore, distanceKmStr, distanceKnown, factors,
                calendar.enabled() ? "Supply and demand both include " + calendar.day() + " (Asia/Kolkata)." : null,
                requirement.getRequiredFrom(), requirement.getRequiredBy(), requirement.getUpdatedAt());
    }

    static String normalizeMaterial(String material) {
        if (material == null) {
            return "";
        }
        return material.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }

    static boolean areUnitsCompatible(MaterialUnit listingUnit, MaterialUnit reqUnit) {
        if (listingUnit == reqUnit) {
            return true;
        }
        return isMassUnit(listingUnit) && isMassUnit(reqUnit);
    }

    private static boolean isMassUnit(MaterialUnit unit) {
        return unit == MaterialUnit.KG || unit == MaterialUnit.TONNE;
    }

    static BigDecimal convertQuantity(BigDecimal qty, MaterialUnit from, MaterialUnit to) {
        if (from == to) {
            return qty;
        }
        if (from == MaterialUnit.TONNE && to == MaterialUnit.KG) {
            return qty.multiply(KG_PER_TONNE);
        }
        if (from == MaterialUnit.KG && to == MaterialUnit.TONNE) {
            return qty.movePointLeft(3);
        }
        throw new IllegalArgumentException("Incompatible units: " + from + " to " + to);
    }

    static BigDecimal convertUnitPrice(BigDecimal price, MaterialUnit from, MaterialUnit to) {
        if (from == to) {
            return price;
        }
        if (from == MaterialUnit.TONNE && to == MaterialUnit.KG) {
            return price.divide(KG_PER_TONNE, 6, RoundingMode.HALF_UP);
        }
        if (from == MaterialUnit.KG && to == MaterialUnit.TONNE) {
            return price.multiply(KG_PER_TONNE);
        }
        throw new IllegalArgumentException("Incompatible units: " + from + " to " + to);
    }

    static double haversineKm(double lat1, double lon1, double lat2, double lon2) {
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double rLat1 = Math.toRadians(lat1);
        double rLat2 = Math.toRadians(lat2);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        double c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return EARTH_RADIUS_KM * c;
    }

    private Coords resolveCoords(BigDecimal lat, BigDecimal lon, Business business) {
        if (lat != null && lon != null) {
            return new Coords(lat.doubleValue(), lon.doubleValue());
        }
        if (business != null && business.getLatitude() != null && business.getLongitude() != null) {
            return new Coords(business.getLatitude().doubleValue(), business.getLongitude().doubleValue());
        }
        return null;
    }

    private int clampSize(int size) {
        if (size <= 0) {
            return DEFAULT_PAGE_SIZE;
        }
        return Math.min(size, MAX_PAGE_SIZE);
    }

    private record Coords(double lat, double lon) {
    }

    private record ScoredMatch(MatchResponse response, BigDecimal comparableUnitPrice, UUID listingId) {
    }

    private record DistinctScoredMatch(UUID requirementId, String requirementMaterial, ScoredMatch scored) {
    }
}
