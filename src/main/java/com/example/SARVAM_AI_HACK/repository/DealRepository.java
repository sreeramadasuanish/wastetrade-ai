package com.example.SARVAM_AI_HACK.repository;

import com.example.SARVAM_AI_HACK.entity.Deal;
import com.example.SARVAM_AI_HACK.entity.DealStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DealRepository extends JpaRepository<Deal, UUID>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<Deal> {
    boolean existsByOfferId(UUID offerId);

    Optional<Deal> findByOfferId(UUID offerId);

    @Query("select new com.example.SARVAM_AI_HACK.repository.TradeRef(d.offer.listing.id, d.offer.requirement.id) "
            + "from Deal d where d.id = :id")
    Optional<TradeRef> findTradeRef(@Param("id") UUID id);

    @EntityGraph(attributePaths = {
            "offer",
            "offer.listing",
            "offer.listing.business",
            "offer.buyerBusiness",
            "offer.createdBy",
            "offer.createdBy.business"
    })
    @Query("SELECT d FROM Deal d WHERE d.id = :id")
    Optional<Deal> findDetailedById(@Param("id") UUID id);

    @EntityGraph(attributePaths = {
            "offer",
            "offer.listing",
            "offer.listing.business",
            "offer.buyerBusiness",
            "offer.createdBy",
            "offer.createdBy.business"
    })
    @Override
    Page<Deal> findAll(org.springframework.data.jpa.domain.Specification<Deal> spec, Pageable pageable);

    @Query("""
            SELECT COUNT(d) FROM Deal d
            WHERE d.offer.listing.business.id = :businessId
              AND d.status = :status
            """)
    long countForSupplierByStatus(@Param("businessId") UUID businessId, @Param("status") DealStatus status);

    @Query("""
            SELECT COUNT(d) FROM Deal d
            WHERE d.offer.buyerBusiness.id = :businessId
              AND d.status = :status
            """)
    long countForBuyerByStatus(@Param("businessId") UUID businessId, @Param("status") DealStatus status);

    interface UnitReservation {
        com.example.SARVAM_AI_HACK.entity.MaterialUnit getUnit();
        BigDecimal getAmount();
    }

    @Query("""
            SELECT d.offer.listing.unit AS unit, SUM(d.offer.quantity) AS amount
            FROM Deal d WHERE d.offer.listing.business.id = :businessId AND d.status = :status
            GROUP BY d.offer.listing.unit
            """)
    List<UnitReservation> reservedByUnit(@Param("businessId") UUID businessId, @Param("status") DealStatus status);

    long countByStatus(DealStatus status);

    @EntityGraph(attributePaths = {
            "offer",
            "offer.listing",
            "offer.listing.business",
            "offer.buyerBusiness",
            "offer.createdBy",
            "offer.createdBy.business"
    })
    @Query("""
            SELECT d FROM Deal d
            WHERE d.offer.listing.business.id = :businessId
              AND d.status = com.example.SARVAM_AI_HACK.entity.DealStatus.CONFIRMED
            ORDER BY d.createdAt DESC, d.id ASC
            """)
    List<Deal> findRecentConfirmedForSupplier(@Param("businessId") UUID businessId, Pageable pageable);

    @EntityGraph(attributePaths = {
            "offer",
            "offer.listing",
            "offer.listing.business",
            "offer.buyerBusiness",
            "offer.createdBy",
            "offer.createdBy.business"
    })
    @Query("""
            SELECT d FROM Deal d
            WHERE d.offer.buyerBusiness.id = :businessId
              AND d.status = com.example.SARVAM_AI_HACK.entity.DealStatus.CONFIRMED
            ORDER BY d.createdAt DESC, d.id ASC
            """)
    List<Deal> findRecentConfirmedForBuyer(@Param("businessId") UUID businessId, Pageable pageable);

    @Query("""
            SELECT COALESCE(SUM(d.offer.quantity), 0)
            FROM Deal d
            WHERE d.offer.listing.id = :listingId
              AND d.status = com.example.SARVAM_AI_HACK.entity.DealStatus.CONFIRMED
            """)
    BigDecimal sumConfirmedQuantityByListingId(@Param("listingId") UUID listingId);

    @Query("""
            SELECT d.offer.listing.id AS listingId, COALESCE(SUM(d.offer.quantity), 0) AS reservedQuantity
            FROM Deal d
            WHERE d.offer.listing.id IN :listingIds
              AND d.status = com.example.SARVAM_AI_HACK.entity.DealStatus.CONFIRMED
            GROUP BY d.offer.listing.id
            """)
    List<ListingReservation> sumConfirmedQuantitiesByListingIds(@Param("listingIds") Collection<UUID> listingIds);

    interface ListingReservation {
        UUID getListingId();
        BigDecimal getReservedQuantity();
    }
}
