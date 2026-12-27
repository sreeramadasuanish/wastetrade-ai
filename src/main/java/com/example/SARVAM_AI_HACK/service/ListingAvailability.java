package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.entity.Deal;
import com.example.SARVAM_AI_HACK.entity.DealStatus;
import com.example.SARVAM_AI_HACK.entity.Offer;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Subquery;
import com.example.SARVAM_AI_HACK.repository.DealRepository;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

final class ListingAvailability {
    private ListingAvailability() {}

    static Map<UUID, BigDecimal> reservations(DealRepository dealRepository, List<WasteListing> listings) {
        if (listings.isEmpty()) {
            return Map.of();
        }
        List<UUID> ids = listings.stream().map(WasteListing::getId).toList();
        List<DealRepository.ListingReservation> rows = dealRepository.sumConfirmedQuantitiesByListingIds(ids);
        Map<UUID, BigDecimal> reservedMap = new HashMap<>(rows.size());
        for (DealRepository.ListingReservation row : rows) {
            reservedMap.put(row.getListingId(), row.getReservedQuantity());
        }
        return reservedMap;
    }

    static Expression<BigDecimal> available(jakarta.persistence.criteria.Root<?> root,
                                            jakarta.persistence.criteria.CriteriaQuery<?> criteriaQuery,
                                            jakarta.persistence.criteria.CriteriaBuilder cb) {
        Subquery<BigDecimal> reservedSubquery = criteriaQuery.subquery(BigDecimal.class);
        var dealRoot = reservedSubquery.from(Deal.class);
        Join<Deal, Offer> offerJoin = dealRoot.join("offer");
        reservedSubquery.select(cb.coalesce(cb.sum(offerJoin.get("quantity")), BigDecimal.ZERO));
        reservedSubquery.where(
                cb.equal(offerJoin.get("listing").get("id"), root.get("id")),
                cb.equal(dealRoot.get("status"), DealStatus.CONFIRMED)
        );
        return cb.diff(root.<BigDecimal>get("remainingQuantity"), reservedSubquery);
    }
}
