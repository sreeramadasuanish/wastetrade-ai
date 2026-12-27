package com.example.SARVAM_AI_HACK.repository;

import com.example.SARVAM_AI_HACK.entity.BuyerRequirement;
import com.example.SARVAM_AI_HACK.entity.RequirementStatus;
import com.example.SARVAM_AI_HACK.entity.DealStatus;
import com.example.SARVAM_AI_HACK.entity.MaterialUnit;
import com.example.SARVAM_AI_HACK.entity.OfferStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RequirementRepository extends JpaRepository<BuyerRequirement, UUID>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<BuyerRequirement> {
    Page<BuyerRequirement> findByBusinessId(UUID businessId, Pageable pageable);

    @EntityGraph(attributePaths = "business")
    Optional<BuyerRequirement> findWithBusinessById(UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from BuyerRequirement r where r.id = :id")
    Optional<BuyerRequirement> findForUpdate(@Param("id") UUID id);

    Page<BuyerRequirement> findByBusinessIdAndStatus(UUID businessId, RequirementStatus status, Pageable pageable);

    interface Link {
        UUID getRequirementId();
        UUID getListingId();
        UUID getOfferId();
        OfferStatus getOfferStatus();
        DealStatus getDealStatus();
        BigDecimal getQuantity();
        MaterialUnit getUnit();
    }

    @Query("""
            select o.requirement.id as requirementId, o.listing.id as listingId,
                   o.id as offerId, o.status as offerStatus, d.status as dealStatus,
                   o.quantity as quantity, o.listing.unit as unit
            from Offer o left join Deal d on d.offer = o
            where o.requirement.id in :ids
            order by o.createdAt desc, o.id
            """)
    List<Link> links(@Param("ids") List<UUID> ids);

    long countByBusinessIdAndStatus(UUID businessId, RequirementStatus status);

    long countByStatus(RequirementStatus status);

    @EntityGraph(attributePaths = "business")
    List<BuyerRequirement> findByBusinessIdAndStatus(UUID businessId, RequirementStatus status);
}
