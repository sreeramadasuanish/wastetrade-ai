package com.example.SARVAM_AI_HACK.repository;

import com.example.SARVAM_AI_HACK.entity.Offer;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface OfferRepository extends JpaRepository<Offer, UUID>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<Offer> {
    interface PendingParty {
        UUID getSupplierId();
        UUID getBuyerId();
        UUID getListingId();
        UUID getOfferId();
    }

    @Query("select o.listing.business.id as supplierId, o.buyerBusiness.id as buyerId, o.listing.id as listingId, o.id as offerId "
            + "from Offer o where o.requirement.id = :id and o.status = com.example.SARVAM_AI_HACK.entity.OfferStatus.PENDING")
    java.util.List<PendingParty> pendingParties(@Param("id") UUID id);

    @Query("select o.listing.business.id as supplierId, o.buyerBusiness.id as buyerId, o.listing.id as listingId, o.id as offerId "
            + "from Offer o where o.listing.id = :id and o.status = com.example.SARVAM_AI_HACK.entity.OfferStatus.PENDING")
    java.util.List<PendingParty> pendingOnListing(@Param("id") UUID id);

    boolean existsByListingId(UUID listingId);

    boolean existsByPreviousOfferId(UUID previousOfferId);

    @Query("select new com.example.SARVAM_AI_HACK.repository.TradeRef(o.listing.id, o.requirement.id) "
            + "from Offer o where o.id = :id")
    Optional<TradeRef> findTradeRef(@Param("id") UUID id);

    @EntityGraph(attributePaths = {
            "listing",
            "listing.business",
            "buyerBusiness",
            "createdBy",
            "createdBy.business",
            "requirement",
            "previousOffer"
    })
    @Query("SELECT o FROM Offer o WHERE o.id = :id")
    Optional<Offer> findDetailedById(@Param("id") UUID id);

    @EntityGraph(attributePaths = {
            "listing",
            "listing.business",
            "buyerBusiness",
            "createdBy",
            "createdBy.business",
            "requirement",
            "previousOffer"
    })
    Optional<Offer> findByPreviousOfferId(UUID previousOfferId);

    @EntityGraph(attributePaths = {"listing", "listing.business", "buyerBusiness",
            "createdBy", "createdBy.business", "requirement", "previousOffer"})
    @Override
    Page<Offer> findAll(org.springframework.data.jpa.domain.Specification<Offer> spec, Pageable pageable);
}
