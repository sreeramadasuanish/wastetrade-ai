package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.PageResponse;
import com.example.SARVAM_AI_HACK.dto.deal.DealResponse;
import com.example.SARVAM_AI_HACK.dto.offer.CounterRequest;
import com.example.SARVAM_AI_HACK.dto.offer.OfferHistoryResponse;
import com.example.SARVAM_AI_HACK.dto.offer.OfferRequest;
import com.example.SARVAM_AI_HACK.dto.offer.OfferResponse;
import com.example.SARVAM_AI_HACK.entity.BuyerRequirement;
import com.example.SARVAM_AI_HACK.entity.Deal;
import com.example.SARVAM_AI_HACK.entity.DealStatus;
import com.example.SARVAM_AI_HACK.entity.ListingStatus;
import com.example.SARVAM_AI_HACK.entity.Offer;
import com.example.SARVAM_AI_HACK.entity.OfferStatus;
import com.example.SARVAM_AI_HACK.entity.User;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.exception.ConflictException;
import com.example.SARVAM_AI_HACK.exception.ForbiddenException;
import com.example.SARVAM_AI_HACK.exception.ResourceNotFoundException;
import com.example.SARVAM_AI_HACK.repository.DealRepository;
import com.example.SARVAM_AI_HACK.repository.ListingRepository;
import com.example.SARVAM_AI_HACK.repository.OfferRepository;
import com.example.SARVAM_AI_HACK.repository.RequirementRepository;
import com.example.SARVAM_AI_HACK.repository.UserRepository;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.transaction.annotation.Isolation;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OfferService {
    private final MarketCalendar calendar;

    public static final int DEFAULT_PAGE_SIZE = 12;
    public static final int MAX_PAGE_SIZE = 50;

    private final OfferRepository offerRepository;
    private final ListingRepository listingRepository;
    private final RequirementRepository requirementRepository;
    private final UserRepository userRepository;
    private final DealRepository dealRepository;
    private final LiveUpdates live;

    @Transactional
    public OfferResponse createOffer(AuthenticatedUser principal, OfferRequest request) {
        WasteListing listing = listingRepository.findByIdForUpdate(request.listingId())
                .orElseThrow(() -> new ResourceNotFoundException("Listing not found."));

        if (listing.getStatus() != ListingStatus.ACTIVE) {
            throw new ConflictException("Offers can only be submitted on active listings.");
        }
        if (listing.getBusiness().getId().equals(principal.businessId())) {
            throw new ForbiddenException("You cannot submit an offer on your own business listing.");
        }

        User user = userRepository.findById(principal.id())
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));

        BuyerRequirement requirement = null;
        if (request.requirementId() != null) {
            requirement = requirementRepository.findForUpdate(request.requirementId())
                    .orElseThrow(() -> new ResourceNotFoundException("Requirement not found."));
            if (!requirement.getBusiness().getId().equals(principal.businessId())) {
                throw new ForbiddenException("You can only link your own business requirements.");
            }
            RequirementDemand.load(requirementRepository, requirement)
                    .checkTerms(requirement, listing, request.quantity(), null);
        }

        checkWindows(listing, requirement);
        BigDecimal available = computeAvailable(listing);
        if (request.quantity().compareTo(available) > 0) {
            throw new ConflictException("Requested quantity exceeds available stock.");
        }

        Offer offer = new Offer();
        offer.setListing(listing);
        offer.setRequirement(requirement);
        offer.setBuyerBusiness(user.getBusiness());
        offer.setCreatedBy(user);
        offer.setPreviousOffer(null);
        offer.setQuantity(request.quantity());
        offer.setPricePerUnit(request.pricePerUnit());
        offer.setStatus(OfferStatus.PENDING);

        offer = offerRepository.save(offer);
        live.trade(offer, null);
        return toResponse(offer, principal.businessId());
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<OfferResponse> listOffers(
            AuthenticatedUser principal,
            String direction,
            int page,
            int size, boolean actionable, String role, UUID listingId, OfferStatus status, Map<String,String> filters
    ) {
        String key = direction == null || direction.isBlank() ? "all" : direction.trim().toLowerCase(Locale.ROOT);
        if (!Set.of("all", "sent", "received").contains(key) || !Set.of("all", "supplier", "buyer").contains(role)) {
            throw new BadRequestException("Invalid offer direction or role.");
        }
        var query = TradeQuery.parse(filters,false);
        Pageable pageable = PageRequest.of(Math.max(0, page), clampSize(size), query.order());
        UUID viewer = principal.businessId();
        if (actionable) return actionable(viewer, key, role, listingId, pageable, query, status);
        var rows = offerRepository.findAll(query.offers(viewer, role, key, listingId, false, status), pageable);
        return PageResponse.from(rows, o -> toResponse(o, viewer));
    }

    PageResponse<OfferResponse> actionable(UUID viewer, String direction, String role, UUID listingId, Pageable page) {
        return actionable(viewer,direction,role,listingId,page,TradeQuery.parse(Map.of(),false),null);
    }

    private PageResponse<OfferResponse> actionable(UUID viewer, String direction, String role, UUID listingId,
                                                    Pageable page, TradeQuery query, OfferStatus status) {
        var filter = query.offers(viewer,role,direction,listingId,true,status);
        // Filter before user pagination. Batch reservations and linked coverage in one consistent snapshot.
        List<OfferResponse> items = new ArrayList<>();
        long total = 0;
        Pageable batch = PageRequest.of(0, 100, query.order());
        while (true) {
            var candidates = offerRepository.findAll(filter, batch);
            var rows = candidates.getContent();
            var reservations = ListingAvailability.reservations(dealRepository,
                    rows.stream().map(Offer::getListing).distinct().toList());
            var ids = rows.stream().filter(o -> o.getRequirement() != null)
                    .map(o -> o.getRequirement().getId()).distinct().toList();
            Map<UUID, List<RequirementRepository.Link>> links = ids.isEmpty() ? Map.of()
                    : requirementRepository.links(ids).stream().collect(Collectors.groupingBy(RequirementRepository.Link::getRequirementId));
            for (var o : rows) {
                var r = o.getRequirement();
                var demand = r == null ? null : RequirementDemand.calculate(r, links.getOrDefault(r.getId(), List.of()));
                var available = o.getListing().availableQuantity(reservations.getOrDefault(o.getListing().getId(), BigDecimal.ZERO));
                var limit = limit(o, available, demand);
                if (limit.maximum().signum() <= 0) continue;
                if (total >= page.getOffset() && items.size() < page.getPageSize()) {
                    items.add(response(o, viewer, available, limit));
                }
                total++;
            }
            if (!candidates.hasNext()) break;
            batch = batch.next();
        }
        return new PageResponse<>(items, page.getPageNumber(), page.getPageSize(), total);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public OfferHistoryResponse getOfferHistory(UUID offerId, AuthenticatedUser principal) {
        Offer current = offerRepository.findDetailedById(offerId)
                .orElseThrow(() -> new ResourceNotFoundException("Offer not found."));
        requireParticipant(current, principal);

        // Walk backward to the root offer
        Offer root = current;
        Set<UUID> visited = new HashSet<>();
        visited.add(root.getId());
        while (root.getPreviousOffer() != null) {
            UUID prevId = root.getPreviousOffer().getId();
            if (!visited.add(prevId)) {
                break;
            }
            root = offerRepository.findDetailedById(prevId)
                    .orElseThrow(() -> new ResourceNotFoundException("Previous offer revision not found."));
        }

        // Walk forward chronologically from root
        List<OfferResponse> revisions = new ArrayList<>();
        Offer cursor = root;
        Set<UUID> forwardVisited = new HashSet<>();
        while (cursor != null && forwardVisited.add(cursor.getId())) {
            revisions.add(toResponse(cursor, principal.businessId()));
            Optional<Offer> next = offerRepository.findByPreviousOfferId(cursor.getId());
            cursor = next.orElse(null);
        }

        Offer latest = revisions.isEmpty() ? current : offerRepository.findDetailedById(
                revisions.get(revisions.size() - 1).id()
        ).orElse(current);

        return new OfferHistoryResponse(
                latest.getId(),
                latest.getListing().getId(),
                latest.getListing().getMaterial(),
                latest.getListing().getUnit(),
                latest.getListing().getStatus(),
                latest.getListing().getBusiness().getId(),
                latest.getListing().getBusiness().getName(),
                latest.getBuyerBusiness().getId(),
                latest.getBuyerBusiness().getName(),
                latest.getRequirement() == null ? null : latest.getRequirement().getId(),
                latest.getStatus() == OfferStatus.ACCEPTED
                        ? dealRepository.findByOfferId(latest.getId()).map(Deal::getStatus).orElse(null) : null,
                latest.getListing().getRevision(),
                latest.getRequirement() != null && principal.businessId().equals(latest.getBuyerBusiness().getId())
                        ? latest.getRequirement().getUpdatedAt() : null,
                revisions
        );
    }

    @Transactional
    public OfferResponse counterOffer(UUID offerId, AuthenticatedUser principal, CounterRequest request) {
        WasteListing listing = lockListingForOffer(offerId);
        Offer current = findDetailedOrThrow(offerId);
        requireParticipant(current, principal);
        requireOppositeParty(current, principal, "counter");
        requireLatestPending(current);

        if (listing.getStatus() != ListingStatus.ACTIVE) {
            throw new ConflictException("Cannot counter an offer on an inactive listing.");
        }

        BigDecimal available = computeAvailable(listing);
        if (request.quantity().compareTo(available) > 0) {
            throw new ConflictException("Proposed quantity exceeds available stock.");
        }

        User user = userRepository.findById(principal.id())
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));

        checkReview(current, request.reviewToken());
        validateLinkedDemand(current, listing, request.quantity());
        current.setStatus(OfferStatus.SUPERSEDED);
        offerRepository.save(current);

        Offer counter = new Offer();
        counter.setListing(listing);
        counter.setRequirement(current.getRequirement());
        counter.setBuyerBusiness(current.getBuyerBusiness());
        counter.setCreatedBy(user);
        counter.setPreviousOffer(current);
        counter.setQuantity(request.quantity());
        counter.setPricePerUnit(request.pricePerUnit());
        counter.setStatus(OfferStatus.PENDING);

        counter = offerRepository.save(counter);
        live.trade(counter, null);
        return toResponse(counter, principal.businessId());
    }

    @Transactional
    public DealResponse acceptOffer(UUID offerId, AuthenticatedUser principal, String reviewToken) {
        WasteListing listing = lockListingForOffer(offerId);
        Offer current = findDetailedOrThrow(offerId);
        requireParticipant(current, principal);
        requireOppositeParty(current, principal, "accept");
        requireLatestPending(current);

        if (listing.getStatus() != ListingStatus.ACTIVE) {
            throw new ConflictException("Cannot accept an offer on an inactive listing.");
        }
        if (dealRepository.existsByOfferId(current.getId())) {
            throw new ConflictException("A deal already exists for this offer.");
        }

        BigDecimal reservedBefore = sumReserved(listing.getId());
        BigDecimal available = listing.availableQuantity(reservedBefore);
        if (current.getQuantity().compareTo(available) > 0) {
            throw new ConflictException("Insufficient available stock to accept this offer.");
        }

        checkReview(current, reviewToken);
        validateLinkedDemand(current, listing, current.getQuantity());
        current.setStatus(OfferStatus.ACCEPTED);
        offerRepository.save(current);

        Deal deal = new Deal();
        deal.setOffer(current);
        deal.setStatus(DealStatus.CONFIRMED);
        deal = dealRepository.save(deal);
        live.trade(current, deal);

        BigDecimal reservedAfter = reservedBefore.add(current.getQuantity());
        return DealResponse.from(calendar.day(), deal, reservedAfter);
    }

    @Transactional
    public OfferResponse rejectOffer(UUID offerId, AuthenticatedUser principal) {
        lockListingForOffer(offerId);
        Offer current = findDetailedOrThrow(offerId);
        requireParticipant(current, principal);
        requireOppositeParty(current, principal, "reject");
        requireLatestPending(current);

        current.setStatus(OfferStatus.REJECTED);
        current = offerRepository.save(current);
        live.trade(current, null);
        return toResponse(current, principal.businessId());
    }

    @Transactional
    public OfferResponse withdrawOffer(UUID offerId, AuthenticatedUser principal) {
        lockListingForOffer(offerId);
        Offer current = findDetailedOrThrow(offerId);
        requireParticipant(current, principal);
        if (!current.getCreatedBy().getBusiness().getId().equals(principal.businessId())) {
            throw new ForbiddenException("Only the business that proposed this offer can withdraw it.");
        }
        requireLatestPending(current);

        current.setStatus(OfferStatus.WITHDRAWN);
        current = offerRepository.save(current);
        live.trade(current, null);
        return toResponse(current, principal.businessId());
    }

    private void checkReview(Offer offer, String token) {
        if (calendar.enabled() && !OfferResponse.token(offer).equals(token))
            throw new ConflictException("Terms changed or missing. Review the current dates and try again.");
        checkWindows(offer.getListing(), offer.getRequirement());
    }

    private void checkWindows(WasteListing listing, BuyerRequirement requirement) {
        var day = calendar.day();
        if (day == null) return;
        new BusinessDates(listing.getAvailableFrom(), listing.getAvailableUntil()).requireCurrent(day, "Listing");
        if (requirement != null)
            new BusinessDates(requirement.getRequiredFrom(), requirement.getRequiredBy()).requireCurrent(day, "Requirement");
    }

    private void validateLinkedDemand(Offer offer, WasteListing listing, BigDecimal quantity) {
        BuyerRequirement requirement = offer.getRequirement();
        if (requirement == null) return;
        if (!requirement.getBusiness().getId().equals(offer.getBuyerBusiness().getId())) {
            throw new ConflictException("Requirement no longer belongs to the buyer.");
        }
        RequirementDemand.load(requirementRepository, requirement)
                .checkTerms(requirement, listing, quantity, offer.getId());
    }

    private WasteListing lockListingForOffer(UUID offerId) {
        var ref = offerRepository.findTradeRef(offerId)
                .orElseThrow(() -> new ResourceNotFoundException("Offer not found."));
        WasteListing listing = listingRepository.findByIdForUpdate(ref.listingId())
                .orElseThrow(() -> new ResourceNotFoundException("Listing not found."));
        if (ref.requirementId() != null) {
            requirementRepository.findForUpdate(ref.requirementId())
                    .orElseThrow(() -> new ResourceNotFoundException("Requirement not found."));
        }
        return listing;
    }

    private Offer findDetailedOrThrow(UUID offerId) {
        return offerRepository.findDetailedById(offerId)
                .orElseThrow(() -> new ResourceNotFoundException("Offer not found."));
    }

    void requireParticipant(Offer offer, AuthenticatedUser principal) {
        UUID myBiz = principal.businessId();
        boolean isSupplier = offer.getListing().getBusiness().getId().equals(myBiz);
        boolean isBuyer = offer.getBuyerBusiness().getId().equals(myBiz);
        if (!isSupplier && !isBuyer) {
            throw new ForbiddenException("You do not have permission to access this offer.");
        }
    }

    private void requireOppositeParty(Offer offer, AuthenticatedUser principal, String action) {
        if (offer.getCreatedBy().getBusiness().getId().equals(principal.businessId())) {
            throw new ForbiddenException("You cannot " + action + " your own offer revision.");
        }
    }

    private void requireLatestPending(Offer offer) {
        if (offer.getStatus() != OfferStatus.PENDING) {
            throw new ConflictException("Only pending offers can be updated. Current status: " + offer.getStatus() + ".");
        }
        if (offerRepository.existsByPreviousOfferId(offer.getId())) {
            throw new ConflictException("A newer revision exists. Please act on the latest pending offer.");
        }
    }

    private BigDecimal sumReserved(UUID listingId) {
        BigDecimal reserved = dealRepository.sumConfirmedQuantityByListingId(listingId);
        return reserved == null ? BigDecimal.ZERO : reserved;
    }

    private BigDecimal computeAvailable(WasteListing listing) {
        return listing.availableQuantity(sumReserved(listing.getId()));
    }

    OfferLimit limit(Offer offer, BigDecimal available, RequirementDemand demand) {
        var r = offer.getRequirement();
        if (offer.getStatus() != OfferStatus.PENDING) return OfferLimit.blocked(null);
        if (r != null && !r.getBusiness().getId().equals(offer.getBuyerBusiness().getId())) {
            return OfferLimit.blocked("Requirement is unavailable.");
        }
        return OfferLimit.calculate(calendar.day(), offer.getListing(), available, r, demand, offer.getId());
    }

    private OfferResponse toResponse(Offer offer, UUID viewer) {
        var available = computeAvailable(offer.getListing());
        var r = offer.getRequirement();
        var demand = r == null || offer.getStatus() != OfferStatus.PENDING ? null
                : RequirementDemand.load(requirementRepository, r);
        return response(offer, viewer, available, limit(offer, available, demand));
    }

    private OfferResponse response(Offer offer, UUID viewer, BigDecimal available, OfferLimit limit) {
        UUID dealId = offer.getStatus() == OfferStatus.ACCEPTED
                ? dealRepository.findByOfferId(offer.getId()).map(Deal::getId).orElse(null)
                : null;
        String reason = limit.reason();
        if (limit.maximum().signum() > 0 && offer.getQuantity().compareTo(limit.maximum()) > 0) {
            reason = "Quantity exceeds current stock or demand. A smaller counter is possible.";
        }
        return OfferResponse.from(calendar.day(), offer, dealId, viewer, available, limit.maximum(), reason);
    }

    private int clampSize(int size) {
        if (size <= 0) {
            return DEFAULT_PAGE_SIZE;
        }
        return Math.min(size, MAX_PAGE_SIZE);
    }
}
