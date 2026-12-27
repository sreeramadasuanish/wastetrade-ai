package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.entity.*;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import jakarta.persistence.criteria.*;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import java.time.*;
import java.util.*;

record TradeQuery(String material, String counterparty, Instant from, Instant until, MaterialUnit unit, Sort order) {
    static TradeQuery parse(Map<String,String> params, boolean deals) {
        try {
            var start = date(params.get("createdFrom"));
            var end = date(params.get("createdTo"));
            if (start != null && end != null && start.isAfter(end))
                throw new BadRequestException("Start date must not follow the end date.");
            var unit = params.containsKey("unit") ? MaterialUnit.valueOf(params.get("unit")) : null;
            String sort = params.getOrDefault("sort","newest");
            String prefix = deals ? "offer." : "";
            String field = switch (sort) {
                case "oldest", "newest" -> "createdAt";
                case "quantity_asc", "quantity_desc" -> prefix + "quantity";
                case "price_asc", "price_desc" -> prefix + "pricePerUnit";
                default -> throw new BadRequestException("Unsupported trade sort.");
            };
            if (!field.equals("createdAt") && unit == null)
                throw new BadRequestException("Choose a unit to compare quantities or prices.");
            var primary = sort.equals("newest") || sort.endsWith("_desc") ? Sort.Order.desc(field) : Sort.Order.asc(field);
            return new TradeQuery(params.get("material"),params.get("counterparty"),
                    start == null ? null : start.atStartOfDay(BusinessDates.ZONE).toInstant(),
                    end == null ? null : end.plusDays(1).atStartOfDay(BusinessDates.ZONE).toInstant(),
                    unit, Sort.by(primary,Sort.Order.asc("id")));
        } catch (DateTimeException | IllegalArgumentException e) {
            throw new BadRequestException("Check trade dates and unit.");
        }
    }

    private static LocalDate date(String text) {
        if (text == null || text.isBlank()) return null;
        var date = LocalDate.parse(text);
        if (date.getYear() < 1 || date.getYear() > 9999) throw new DateTimeException("Invalid year");
        return date;
    }

    Specification<Offer> offers(UUID viewer, String role, String direction, UUID listing, boolean active, OfferStatus status) {
        return (root,query,cb) -> {
            var p = participantFilters(root, root, cb, viewer, role);
            if (active) {
                // Look for successors across the full thread, regardless of date, status or direction filters.
                var next = query.subquery(Integer.class);
                var revision = next.from(Offer.class);
                next.select(cb.literal(1)).where(cb.equal(revision.get("previousOffer"),root));
                p.add(cb.not(cb.exists(next)));
                p.add(cb.equal(root.get("status"),OfferStatus.PENDING));
            }
            if (status != null) p.add(cb.equal(root.get("status"),status));
            if (listing != null) p.add(cb.equal(root.get("listing").get("id"),listing));
            if (!direction.equals("all")) {
                var sent = cb.equal(root.get("createdBy").get("business").get("id"),viewer);
                p.add(direction.equals("sent") ? sent : sent.not());
            }
            return cb.and(p.toArray(Predicate[]::new));
        };
    }

    Specification<Deal> deals(UUID viewer, String role, DealStatus status) {
        return (root,query,cb) -> {
            var p = participantFilters(root, root.get("offer"), cb, viewer, role);
            if (status != null) p.add(cb.equal(root.get("status"),status));
            return cb.and(p.toArray(Predicate[]::new));
        };
    }

    private List<Predicate> participantFilters(Root<?> root, Path<Offer> offer, CriteriaBuilder cb, UUID viewer, String role) {
        List<Predicate> p = new ArrayList<>();
        var listing = offer.get("listing");
        var supplier = listing.get("business");
        var buyer = offer.get("buyerBusiness");
        var buying = cb.equal(buyer.get("id"),viewer);
        var selling = cb.equal(supplier.get("id"),viewer);
        p.add(switch(role) {
            case "buyer" -> buying;
            case "supplier" -> selling;
            case "all" -> cb.or(buying,selling);
            default -> throw new BadRequestException("Invalid trade role.");
        });
        if (counterparty != null && !counterparty.isBlank())
            p.add(cb.or(cb.and(buying,contains(cb,supplier.get("name"),counterparty)),
                    cb.and(selling,contains(cb,buyer.get("name"),counterparty))));
        if (material != null && !material.isBlank()) p.add(contains(cb,listing.get("material"),material));
        if (unit != null) p.add(cb.equal(listing.get("unit"),unit));
        if (from != null) p.add(cb.greaterThanOrEqualTo(root.get("createdAt"),from));
        if (until != null) p.add(cb.lessThan(root.get("createdAt"),until));
        return p;
    }

    private Predicate contains(CriteriaBuilder cb, Path<String> path, String text) {
        String literal = text.trim().toLowerCase(Locale.ROOT).replace("!","!!").replace("%","!%").replace("_","!_");
        return cb.like(cb.lower(path),"%"+literal+"%",'!');
    }
}
