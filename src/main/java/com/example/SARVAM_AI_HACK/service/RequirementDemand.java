package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.requirement.RequirementResponse;
import com.example.SARVAM_AI_HACK.entity.BuyerRequirement;
import com.example.SARVAM_AI_HACK.entity.DealStatus;
import com.example.SARVAM_AI_HACK.entity.OfferStatus;
import com.example.SARVAM_AI_HACK.entity.RequirementStatus;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import com.example.SARVAM_AI_HACK.exception.ConflictException;
import com.example.SARVAM_AI_HACK.repository.RequirementRepository;
import com.example.SARVAM_AI_HACK.repository.RequirementRepository.Link;

import java.math.BigDecimal;
import java.util.*;
import java.util.stream.Collectors;

record RequirementDemand(BigDecimal confirmed, BigDecimal completed, BigDecimal outstanding,
                         boolean review, boolean locked, Map<UUID, UUID> pending, Set<UUID> accepted) {

    static RequirementDemand load(RequirementRepository repository, BuyerRequirement r) {
        return calculate(r, repository.links(List.of(r.getId())));
    }

    static List<RequirementResponse> responses(java.time.LocalDate today, RequirementRepository repository, List<BuyerRequirement> rows) {
        if (rows.isEmpty()) return List.of();
        var links = repository.links(rows.stream().map(BuyerRequirement::getId).toList()).stream()
                .collect(Collectors.groupingBy(Link::getRequirementId));
        return rows.stream().map(r -> calculate(r, links.getOrDefault(r.getId(), List.of())).response(today, r)).toList();
    }

    RequirementResponse response(java.time.LocalDate today, BuyerRequirement r) {
        return RequirementResponse.from(today, r, outstanding, confirmed, completed, review, locked,
                List.copyOf(pending.values()));
    }

    static RequirementDemand calculate(BuyerRequirement r, List<Link> links) {
        BigDecimal confirmed = BigDecimal.ZERO;
        BigDecimal completed = BigDecimal.ZERO;
        boolean invalid = false;
        Map<UUID, UUID> pending = new LinkedHashMap<>();
        Set<UUID> accepted = new HashSet<>();
        for (Link link : links) {
            if (link.getOfferStatus() == OfferStatus.PENDING) {
                pending.putIfAbsent(link.getListingId(), link.getOfferId());
            }
            // Only a deal contributes coverage. Superseded revisions never contribute.
            if (link.getDealStatus() != DealStatus.CONFIRMED && link.getDealStatus() != DealStatus.COMPLETED) continue;
            accepted.add(link.getListingId());
            if (!MatchingService.areUnitsCompatible(link.getUnit(), r.getUnit())) {
                invalid = true;
                continue;
            }
            BigDecimal amount = MatchingService.convertQuantity(link.getQuantity(), link.getUnit(), r.getUnit());
            if (link.getDealStatus() == DealStatus.CONFIRMED) confirmed = confirmed.add(amount);
            else completed = completed.add(amount);
        }
        BigDecimal balance = r.getQuantity().subtract(confirmed).subtract(completed);
        return new RequirementDemand(confirmed, completed, balance.max(BigDecimal.ZERO),
                invalid || balance.signum() < 0, !links.isEmpty(), pending, accepted);
    }

    boolean eligible(BuyerRequirement r, WasteListing listing) {
        return r.getStatus() == RequirementStatus.ACTIVE && !review && outstanding.signum() > 0
                && !accepted.contains(listing.getId()) && r.getCategory() == listing.getCategory()
                && MatchingService.normalizeMaterial(r.getMaterial()).equals(MatchingService.normalizeMaterial(listing.getMaterial()))
                && MatchingService.areUnitsCompatible(listing.getUnit(), r.getUnit())
                && listing.getQuality().meetsMinimum(r.getMinimumQuality());
    }

    void checkTerms(BuyerRequirement r, WasteListing listing, BigDecimal quantity, UUID currentOffer) {
        if (!eligible(r, listing) || MatchingService.convertQuantity(quantity, listing.getUnit(), r.getUnit())
                .compareTo(outstanding) > 0) {
            throw new ConflictException("Review the active requirement, compatible supply and outstanding quantity.");
        }
        if (!Objects.equals(pending.get(listing.getId()), currentOffer)) {
            throw new ConflictException("Review the current negotiation for this requirement and listing.");
        }
    }
}
