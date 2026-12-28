package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.entity.*;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import jakarta.persistence.criteria.*;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;

final class InventoryQuery {
    enum Kind { LISTING, REQUIREMENT, MARKET }
    private final Kind kind;
    private final boolean demand;
    private final Map<String,String> params;
    private final LocalDate day;
    private final String view, scope, sort;
    private final LocalDate createdFrom, createdTo, from, to, deadline;
    private final BigDecimal minPrice, maxPrice, minQty, maxQty;
    private final MaterialUnit unit;
    private final MaterialCategory category;
    private final QualityGrade grade, minimum;
    private final Object status;

    InventoryQuery(Map<String,String> params, Kind kind, MarketCalendar calendar) {
        this.params = params;
        this.kind = kind;
        demand = kind == Kind.REQUIREMENT;
        day = calendar.day();
        scope = params.getOrDefault("scope","all");
        view = params.getOrDefault("view",kind == Kind.MARKET ? "active" : "all");
        sort = params.getOrDefault("sort","newest").trim().toLowerCase(Locale.ROOT);
        if (!(switch(kind) {
            case MARKET -> view.equals("active");
            case LISTING -> Set.of("active","drafts","paused","upcoming","history","all").contains(view);
            case REQUIREMENT -> Set.of("active","drafts","upcoming","expired","fulfilled","awaiting","completed","closed","all").contains(view);
        })) throw new BadRequestException("Invalid inventory view.");
        if (!scope.equals("all") && (kind != Kind.LISTING || !Set.of("published","available").contains(scope)))
            throw new BadRequestException("Invalid inventory scope.");
        try {
            unit = choice("unit", MaterialUnit.class);
            category = choice("category", MaterialCategory.class);
            grade = choice("quality", QualityGrade.class);
            minimum = choice("minQuality", QualityGrade.class);
            status = demand ? choice("status",RequirementStatus.class) : choice("status",ListingStatus.class);
            createdFrom = date("createdFrom");
            createdTo = date("createdTo");
            from = date("windowFrom");
            to = date("windowTo");
            String horizon = value("endsWithinDays");
            int days = horizon == null ? 0 : Integer.parseInt(horizon);
            if (days < 0 || days > 36500) throw new IllegalArgumentException();
            deadline = horizon == null ? null : BusinessDates.today(calendar.clock()).plusDays(days);
            minPrice = number("minPrice");
            maxPrice = number("maxPrice");
            minQty = number("minQuantity");
            maxQty = number("maxQuantity");
        } catch (IllegalArgumentException | java.time.DateTimeException ex) {
            throw new BadRequestException("Check dates, grades, units, status and nonnegative numeric filters.");
        }
        if (kind == Kind.MARKET && status != null && status != ListingStatus.ACTIVE)
            throw new BadRequestException("Marketplace only supports active listings.");
        if (reversed(createdFrom,createdTo) || reversed(from,to) || reversed(minPrice,maxPrice) || reversed(minQty,maxQty))
            throw new BadRequestException("Lower bounds cannot exceed upper bounds.");
        if (unit == null && (minPrice != null || maxPrice != null || minQty != null || maxQty != null
                || sort.startsWith("price_") || sort.startsWith("quantity_")))
            throw new BadRequestException("Choose a unit for quantity or price comparisons.");
        if (day == null && (from != null || to != null || deadline != null || sort.equals("start")
                || sort.equals("deadline") || view.equals("upcoming") || view.equals("expired")))
            throw new BadRequestException("Calendar filters are disabled outside evaluation.");
    }

    private String value(String key) {
        String v = params.get(key);
        return v == null || v.isBlank() ? null : v.trim();
    }

    private <T extends Enum<T>> T choice(String key, Class<T> type) {
        return value(key) == null ? null : Enum.valueOf(type,value(key));
    }

    private LocalDate date(String key) {
        if (value(key) == null) return null;
        LocalDate d = LocalDate.parse(value(key));
        if (d.getYear() < 1 || d.getYear() > 9999) throw new IllegalArgumentException();
        return d;
    }

    private BigDecimal number(String key) {
        if (value(key) == null) return null;
        if (!value(key).matches("[0-9]{1,18}([.][0-9]{1,9})?")) throw new IllegalArgumentException();
        return new BigDecimal(value(key));
    }

    private static <T extends Comparable<? super T>> boolean reversed(T a,T b) {
        return a != null && b != null && a.compareTo(b) > 0;
    }

    Sort order() {
        String price = demand ? "maxPrice" : "pricePerUnit";
        Sort.Order first = switch(sort) {
            case "newest" -> Sort.Order.desc("createdAt");
            case "oldest" -> Sort.Order.asc("createdAt");
            case "price_asc" -> Sort.Order.asc(price);
            case "price_desc" -> Sort.Order.desc(price);
            case "quantity_asc","quantity_desc","start","deadline" -> null;
            default -> throw new BadRequestException("Unsupported sort option.");
        };
        return first == null ? Sort.unsorted() : Sort.by(first,Sort.Order.asc("id"));
    }

    <T> Specification<T> filter(UUID owner) {
        return (root, query, cb) -> {
            List<Predicate> p = new ArrayList<>();
            var business = root.get("business").get("id");
            Objects.requireNonNull(owner);
            p.add(kind == Kind.MARKET ? cb.notEqual(business, owner) : cb.equal(business, owner));
            if (status != null) p.add(cb.equal(root.get("status"),status));
            if (unit != null) p.add(cb.equal(root.get("unit"),unit));
            if (category != null) p.add(cb.equal(root.get("category"),category));
            Path<QualityGrade> quality = root.get(demand ? "minimumQuality" : "quality");
            if (grade != null) p.add(cb.equal(quality,grade));
            if (minimum != null) p.add(quality.in(Arrays.stream(QualityGrade.values()).filter(g -> g.meetsMinimum(minimum)).toList()));
            if (value("q") != null) p.add(cb.or(contains(cb,root.get("material"),value("q")),
                    contains(cb,root.get("description"),value("q"))));
            if (value("city") != null) p.add(cb.or(contains(cb,root.get("location"),value("city")),
                    contains(cb,root.get("business").get("city"),value("city"))));
            if (minPrice != null) p.add(cb.ge(root.get(demand ? "maxPrice" : "pricePerUnit"),minPrice));
            if (maxPrice != null) p.add(cb.le(root.get(demand ? "minPrice" : "pricePerUnit"),maxPrice));
            if (createdFrom != null) p.add(cb.greaterThanOrEqualTo(root.get("createdAt"),createdFrom.atStartOfDay(BusinessDates.ZONE).toInstant()));
            if (createdTo != null) p.add(cb.lessThan(root.get("createdAt"),createdTo.plusDays(1).atStartOfDay(BusinessDates.ZONE).toInstant()));
            Path<LocalDate> start = root.get(demand ? "requiredFrom" : "availableFrom");
            Path<LocalDate> end = root.get(demand ? "requiredBy" : "availableUntil");
            if (from != null) p.add(cb.or(end.isNull(),cb.greaterThanOrEqualTo(end,from)));
            if (to != null) p.add(cb.or(start.isNull(),cb.lessThanOrEqualTo(start,to)));
            if (deadline != null) p.add(cb.between(end,day,deadline));
            Expression<BigDecimal> amount = demand ? outstanding(root,query,cb) : ListingAvailability.available(root,query,cb);
            if (minQty != null) p.add(cb.ge(amount,minQty));
            if (maxQty != null) p.add(cb.le(amount,maxQty));
            Predicate future = day == null ? cb.disjunction() : cb.and(start.isNotNull(),cb.greaterThan(start,day));
            Predicate expired = day == null ? cb.disjunction() : cb.and(end.isNotNull(),cb.lessThan(end,day));
            if (kind == Kind.MARKET || !scope.equals("all")) {
                p.add(cb.equal(root.get("status"),ListingStatus.ACTIVE));
                if (!scope.equals("published")) p.add(cb.and(cb.gt(amount,0),future.not(),expired.not()));
            }
            if (kind != Kind.MARKET && !view.equals("all")) {
                var state = root.get("status");
                if (demand) {
                    var active = cb.equal(state,RequirementStatus.ACTIVE);
                    var open = cb.and(active,cb.gt(amount,0));
                    p.add(switch(view) {
                        case "closed" -> cb.equal(state,RequirementStatus.CLOSED);
                        case "drafts" -> cb.equal(state,RequirementStatus.DRAFT);
                        case "fulfilled" -> cb.and(active,cb.equal(amount,0));
                        case "awaiting","completed" -> {
                            var sub = query.subquery(Integer.class);
                            var d = sub.from(Deal.class);
                            sub.select(cb.literal(1)).where(cb.equal(d.get("offer").get("requirement").get("id"),root.get("id")),
                                    cb.equal(d.get("status"),DealStatus.CONFIRMED));
                            yield cb.and(active,cb.equal(amount,0),view.equals("awaiting") ? cb.exists(sub) : cb.not(cb.exists(sub)));
                        }
                        case "expired" -> cb.and(open,expired);
                        case "upcoming" -> cb.and(open,future);
                        default -> cb.and(open,expired.not(),future.not());
                    });
                } else {
                    var live = cb.and(cb.gt(root.get("remainingQuantity"),0),expired.not());
                    var active = cb.and(live,cb.equal(state,ListingStatus.ACTIVE));
                    p.add(switch(view) {
                        case "history" -> cb.or(state.in(ListingStatus.CLOSED,ListingStatus.REMOVED),
                                cb.and(state.in(ListingStatus.ACTIVE,ListingStatus.PAUSED),live.not()));
                        case "drafts" -> cb.equal(state,ListingStatus.DRAFT);
                        case "paused" -> cb.and(live,cb.equal(state,ListingStatus.PAUSED));
                        case "upcoming" -> cb.and(active,future);
                        default -> cb.and(active,future.not());
                    });
                }
            }
            if (query.getResultType() != Long.class && order().isUnsorted()) {
                Expression<?> field = sort.equals("start") ? start : sort.equals("deadline") ? end : amount;
                query.orderBy(sort.endsWith("desc") ? cb.desc(field) : cb.asc(field),cb.asc(root.get("id")));
            }
            return cb.and(p.toArray(Predicate[]::new));
        };
    }

    private Predicate contains(CriteriaBuilder cb, Path<String> path, String value) {
        String escaped = value.toLowerCase(Locale.ROOT).replace("!","!!").replace("%","!%").replace("_","!_");
        return cb.like(cb.lower(path),"%"+escaped+"%",'!');
    }

    private Expression<BigDecimal> outstanding(Root<?> root, CriteriaQuery<?> query, CriteriaBuilder cb) {
        var sub = query.subquery(BigDecimal.class);
        var deal = sub.from(Deal.class);
        var offer = deal.join("offer");
        var source = offer.get("listing").get("unit");
        var target = root.get("unit");
        var qty = offer.<BigDecimal>get("quantity");
        var converted = cb.<BigDecimal>selectCase().when(cb.equal(source,target),qty)
                .when(cb.and(cb.equal(source,MaterialUnit.KG),cb.equal(target,MaterialUnit.TONNE)),cb.prod(qty,new BigDecimal("0.001")))
                .when(cb.and(cb.equal(source,MaterialUnit.TONNE),cb.equal(target,MaterialUnit.KG)),cb.prod(qty,new BigDecimal("1000")))
                .otherwise(BigDecimal.ZERO);
        sub.select(cb.coalesce(cb.sum(converted),BigDecimal.ZERO))
                .where(cb.equal(offer.get("requirement").get("id"),root.get("id")),
                        deal.get("status").in(DealStatus.CONFIRMED,DealStatus.COMPLETED));
        var balance = cb.diff(root.<BigDecimal>get("quantity"),sub);
        return cb.<BigDecimal>selectCase().when(cb.lt(balance,0),BigDecimal.ZERO).otherwise(balance);
    }
}
