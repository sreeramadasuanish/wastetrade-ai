package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.PageResponse;
import com.example.SARVAM_AI_HACK.dto.listing.ImageResponse;
import com.example.SARVAM_AI_HACK.dto.listing.ListingRequest;
import com.example.SARVAM_AI_HACK.dto.listing.ListingResponse;
import com.example.SARVAM_AI_HACK.entity.Business;
import com.example.SARVAM_AI_HACK.entity.ListingStatus;
import com.example.SARVAM_AI_HACK.entity.User;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import com.example.SARVAM_AI_HACK.exception.ConflictException;
import com.example.SARVAM_AI_HACK.exception.ForbiddenException;
import com.example.SARVAM_AI_HACK.exception.ResourceNotFoundException;
import com.example.SARVAM_AI_HACK.repository.BusinessRepository;
import com.example.SARVAM_AI_HACK.repository.DealRepository;
import com.example.SARVAM_AI_HACK.repository.ListingRepository;
import com.example.SARVAM_AI_HACK.repository.OfferRepository;
import com.example.SARVAM_AI_HACK.repository.UserRepository;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.validation.CoordinateValidator;
import com.example.SARVAM_AI_HACK.repository.RequirementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.example.SARVAM_AI_HACK.dto.common.Eligibility;
import java.math.BigDecimal;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ListingService {

    private static final int MAX_PAGE_SIZE = 50;

    private final ListingRepository listingRepository;
    private final BusinessRepository businessRepository;
    private final UserRepository userRepository;
    private final OfferRepository offerRepository;
    private final DealRepository dealRepository;
    private final ImageService imageService;
    private final RequirementRepository requirementRepository;
    private final LiveUpdates live;
    private final ImageCleanupService imageCleanupService;
    private final MarketCalendar calendar;

    @Transactional
    public ListingResponse createDraft(AuthenticatedUser principal, ListingRequest request) {
        CoordinateValidator.validatePair(request.latitude(), request.longitude());

        Business business = businessRepository.findById(principal.businessId())
                .orElseThrow(() -> new ResourceNotFoundException("Business not found."));
        User user = userRepository.findById(principal.id())
                .orElseThrow(() -> new ResourceNotFoundException("User not found."));

        WasteListing listing = new WasteListing();
        var dates = BusinessDates.create(calendar.clock(), request.availableFrom(), request.availableUntil());
        listing.setAvailableFrom(dates.start());
        listing.setAvailableUntil(dates.end());
        listing.setBusiness(business);
        listing.setCreatedBy(user);
        MaterialPolicy.check(request.material(), request.description());
        listing.setCategory(request.category());
        listing.setMaterial(request.material().trim());
        listing.setUnit(request.unit());
        listing.setRemainingQuantity(request.quantity());
        listing.setPricePerUnit(request.pricePerUnit());
        listing.setQuality(request.quality());
        listing.setDescription(request.description().trim());
        listing.setLocation(request.location().trim());
        listing.setLatitude(request.latitude());
        listing.setLongitude(request.longitude());
        listing.setStatus(ListingStatus.DRAFT);

        listing = listingRepository.save(listing);
        listingRepository.flush();
        live.listing(listing, listing.getStatus() == ListingStatus.DRAFT);
        return ListingResponse.from(calendar.day(), listing, BigDecimal.ZERO);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<ListingResponse> getMyListings(AuthenticatedUser principal, int page, int size, java.util.Map<String,String> filters) {
        var filter = new InventoryQuery(filters, InventoryQuery.Kind.LISTING, calendar);
        Pageable pageable = PageRequest.of(Math.max(0,page), clampSize(size), filter.order());
        var result = listingRepository.findAll(filter.filter(principal.businessId()), pageable);
        var reserved = ListingAvailability.reservations(dealRepository, result.getContent());
        return PageResponse.from(result, row ->
                ListingResponse.from(calendar.day(), row, reserved.getOrDefault(row.getId(), BigDecimal.ZERO)));
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ListingResponse getListing(UUID listingId, AuthenticatedUser principal, UUID requirementId) {
        WasteListing listing = findByIdOrThrow(listingId);
        boolean isOwner = listing.getBusiness().getId().equals(principal.businessId());
        var reserved = dealRepository.sumConfirmedQuantityByListingId(listingId);
        if (!isOwner && !Eligibility.supply(listing, listing.availableQuantity(reserved), calendar.day()).eligible()) {
            throw new ForbiddenException("This listing is not publicly available.");
        }
        var available = listing.availableQuantity(reserved);
        OfferLimit limit;
        String linkedVersion = null;
        if (isOwner) {
            limit = OfferLimit.blocked("Your business owns this listing.");
        } else if (requirementId != null) {
            var requirement = requirementRepository.findById(requirementId)
                    .orElseThrow(() -> new ResourceNotFoundException("Requirement not found."));
            if (!requirement.getBusiness().getId().equals(principal.businessId())) {
                throw new ForbiddenException("Only your own requirements can be linked.");
            }
            var demand = RequirementDemand.load(requirementRepository, requirement);
            linkedVersion = requirement.getUpdatedAt() + "|" + demand.outstanding().toPlainString();
            limit = OfferLimit.calculate(calendar.day(), listing, available, requirement, demand, null);
        } else {
            limit = OfferLimit.calculate(calendar.day(), listing, available, null, null, null);
        }
        return ListingResponse.from(calendar.day(), listing, reserved, limit.maximum(), limit.reason(), linkedVersion);
    }

    @Transactional
    public ListingResponse updateListing(
            UUID listingId,
            AuthenticatedUser principal,
            ListingRequest request
    ) {
        WasteListing listing = findOwnedListingForUpdate(listingId, principal);
        if (listing.getStatus() == ListingStatus.CLOSED || listing.getStatus() == ListingStatus.REMOVED) {
            throw new ConflictException("Closed or removed listings cannot be edited.");
        }

        CoordinateValidator.validatePair(request.latitude(), request.longitude());

        if (request.revision() == null || request.revision() != listing.getRevision()) {
            throw new ConflictException("Listing revision missing or out of date. Review current stock before saving.");
        }
        var dates = new BusinessDates(listing.getAvailableFrom(), listing.getAvailableUntil()).edit(request.availableFrom(), request.availableUntil());
        listing.setAvailableFrom(dates.start());
        listing.setAvailableUntil(dates.end());
        String trimmedMaterial = request.material().trim();
        boolean offersExist = offerRepository.existsByListingId(listing.getId());
        if (offersExist && (!listing.getMaterial().equalsIgnoreCase(trimmedMaterial)
                || listing.getUnit() != request.unit())) {
            throw new ConflictException("Material and unit cannot be changed once offers exist.");
        }

        BigDecimal reserved = dealRepository.sumConfirmedQuantityByListingId(listing.getId());
        if (request.quantity().compareTo(reserved) < 0) {
            throw new ConflictException("Quantity cannot be reduced below confirmed reservations.");
        }

        if (request.status() != null && request.status() != listing.getStatus()) {
            throw new ConflictException("Use the dedicated pause or resume action to change status.");
        }

        MaterialPolicy.check(request.material(), request.description());
        listing.setCategory(request.category());
        listing.setMaterial(trimmedMaterial);
        listing.setUnit(request.unit());
        listing.setRemainingQuantity(request.quantity());
        listing.setPricePerUnit(request.pricePerUnit());
        listing.setQuality(request.quality());
        listing.setDescription(request.description().trim());
        listing.setLocation(request.location().trim());
        listing.setLatitude(request.latitude());
        listing.setLongitude(request.longitude());

        listing = listingRepository.save(listing);
        listingRepository.flush();
        live.listing(listing, listing.getStatus() == ListingStatus.DRAFT);
        return ListingResponse.from(calendar.day(), listing, reserved);
    }

    @Transactional
    public ListingResponse setPaused(UUID listingId, AuthenticatedUser principal, boolean paused) {
        WasteListing listing = findOwnedListingForUpdate(listingId, principal);
        ListingStatus expected = paused ? ListingStatus.ACTIVE : ListingStatus.PAUSED;
        if (listing.getStatus() != expected) {
            throw new ConflictException("Listing status changed. Refresh and review the listing.");
        }
        if (!paused) MaterialPolicy.check(listing.getMaterial(), listing.getDescription());
        listing.setStatus(paused ? ListingStatus.PAUSED : ListingStatus.ACTIVE);
        listingRepository.flush();
        live.listing(listing, listing.getStatus() == ListingStatus.DRAFT);
        return toResponse(listing);
    }

    @Transactional
    public ListingResponse publishListing(UUID listingId, AuthenticatedUser principal) {
        WasteListing listing = findOwnedListingForUpdate(listingId, principal);
        if (listing.getStatus() != ListingStatus.DRAFT) {
            throw new ConflictException("Only draft listings can be published.");
        }
        if (listing.getRemainingQuantity().signum() <= 0) {
            throw new ConflictException("Add a positive quantity before publishing.");
        }
        new BusinessDates(listing.getAvailableFrom(), listing.getAvailableUntil()).checkPublish(calendar.clock());
        MaterialPolicy.check(listing.getMaterial(), listing.getDescription());
        listing.setStatus(ListingStatus.ACTIVE);
        listing = listingRepository.save(listing);
        listingRepository.flush();
        live.listing(listing, listing.getStatus() == ListingStatus.DRAFT);
        return toResponse(listing);
    }

    @Transactional
    public ListingResponse closeListing(UUID listingId, AuthenticatedUser principal) {
        WasteListing listing = findOwnedListingForUpdate(listingId, principal);
        if (listing.getStatus() == ListingStatus.CLOSED || listing.getStatus() == ListingStatus.REMOVED) {
            throw new ConflictException("This listing is already closed or removed.");
        }
        boolean draft = listing.getStatus() == ListingStatus.DRAFT;
        listing.setStatus(ListingStatus.CLOSED);
        listing = listingRepository.save(listing);
        listingRepository.flush();
        live.listing(listing, draft);
        return toResponse(listing);
    }

    @Transactional
    public void deleteDraft(UUID listingId, AuthenticatedUser principal) {
        WasteListing listing = findOwnedListingForUpdate(listingId, principal);
        if (listing.getStatus() != ListingStatus.DRAFT) {
            throw new ConflictException("Only draft listings can be deleted. Close published listings instead.");
        }
        if (offerRepository.existsByListingId(listing.getId())) {
            throw new ConflictException("Listings referenced by offers cannot be deleted.");
        }
        String oldImageKey = listing.getImageKey();
        listingRepository.delete(listing);
        live.listing(listing, true);
        afterCompletion(() -> imageCleanupService.deleteWhenUnreferenced(oldImageKey), () -> {}, () -> {});
    }

    @Transactional
    public ImageResponse uploadImage(UUID listingId, AuthenticatedUser principal, MultipartFile file) {
        WasteListing listing = findOwnedListingForUpdate(listingId, principal);
        if (listing.getStatus() == ListingStatus.CLOSED || listing.getStatus() == ListingStatus.REMOVED) {
            throw new ConflictException("Images cannot be changed on closed or removed listings.");
        }

        String previousKey = listing.getImageKey();
        ImageService.StoredImage stored = imageService.storeListingImage(file);
        afterCompletion(
                () -> {
                    imageService.finishUpload(stored.imageKey());
                    imageCleanupService.deleteWhenUnreferenced(previousKey);
                },
                () -> imageCleanupService.deleteWhenUnreferenced(stored.imageKey()),
                () -> imageService.finishUpload(stored.imageKey())
        );
        listing.setImageKey(stored.imageKey());
        listingRepository.save(listing);
        listingRepository.flush();
        live.listing(listing, listing.getStatus() == ListingStatus.DRAFT);

        return new ImageResponse(
                listing.getId(),
                "/api/v1/listings/" + listing.getId() + "/image",
                stored.contentType(),
                stored.sizeBytes()
        );
    }

    private void afterCompletion(Runnable committed, Runnable rolledBack, Runnable unknown) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            throw new IllegalStateException("Image cleanup requires an active database transaction.");
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status == STATUS_COMMITTED) committed.run();
                else if (status == STATUS_ROLLED_BACK) rolledBack.run();
                else unknown.run(); // Keep candidates until orphan reconciliation resolves references.
            }
        });
    }

    @Transactional
    public ImageService.LoadedImage loadListingImage(UUID listingId, AuthenticatedUser principal) {
        WasteListing listing = listingRepository.findByIdForImageRead(listingId)
                .orElseThrow(() -> new ResourceNotFoundException("Listing not found."));
        boolean isOwner = listing.getBusiness().getId().equals(principal.businessId());
        if (!isOwner && !Eligibility.supply(listing, listing.availableQuantity(
                dealRepository.sumConfirmedQuantityByListingId(listingId)), calendar.day()).eligible()) {
            throw new ForbiddenException("This listing image is not available.");
        }
        return imageService.loadImage(listing.getImageKey());
    }

    private ListingResponse toResponse(WasteListing listing) {
        BigDecimal reserved = dealRepository.sumConfirmedQuantityByListingId(listing.getId());
        return ListingResponse.from(calendar.day(), listing, reserved);
    }

    private WasteListing findByIdOrThrow(UUID id) {
        return listingRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Listing not found."));
    }

    private WasteListing findOwnedListingForUpdate(UUID id, AuthenticatedUser principal) {
        WasteListing listing = listingRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Listing not found."));
        if (!listing.getBusiness().getId().equals(principal.businessId())) {
            throw new ForbiddenException("You do not have permission to manage this listing.");
        }
        return listing;
    }

    private int clampSize(int size) {
        if (size <= 0) return 12;
        return Math.min(size, MAX_PAGE_SIZE);
    }
}
