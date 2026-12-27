package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.Eligibility;
import com.example.SARVAM_AI_HACK.entity.*;
import com.example.SARVAM_AI_HACK.repository.*;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CalendarActivity {
    private final MarketCalendar calendar;
    private final ListingRepository listings;
    private final RequirementRepository requirements;
    private final DealRepository deals;
    private final MatchingService matching;

    public record Window(UUID id, boolean demand, LocalDate start, LocalDate end,
                         boolean eligible, boolean outOfStock) {}
    public record Snapshot(LocalDate day, LocalDate warningThrough, List<Window> owned, Set<UUID> matches) {}
    public record WithActivity(Object result, Snapshot activity) {}

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Object attach(Object result, boolean requested, AuthenticatedUser user) {
        return requested && calendar.enabled() ? new WithActivity(result, snapshot(user)) : result;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Snapshot snapshot(AuthenticatedUser user) {
        var day = calendar.day();
        if (day == null) return new Snapshot(null,null,List.of(),Set.of());
        UUID owner = user.businessId();
        var supply = listings.findByBusinessIdAndStatusIn(owner,List.of(ListingStatus.ACTIVE));
        var reserved = ListingAvailability.reservations(deals,supply);
        var rows = new ArrayList<Window>();
        for (var l : supply) {
            var available = l.availableQuantity(reserved.getOrDefault(l.getId(),BigDecimal.ZERO));
            var state = Eligibility.supply(l,available,day);
            rows.add(new Window(l.getId(),false,l.getAvailableFrom(),l.getAvailableUntil(),
                    state.eligible(),available.signum()==0 && "CURRENT".equals(state.window())));
        }
        var needs = requirements.findByBusinessIdAndStatus(owner,RequirementStatus.ACTIVE);
        if (needs.isEmpty()) return new Snapshot(day,day.plusDays(3),rows,Set.of());
        var links = requirements.links(needs.stream().map(BuyerRequirement::getId).toList()).stream()
                .collect(Collectors.groupingBy(RequirementRepository.Link::getRequirementId));
        for (var r : needs) {
            var demand = RequirementDemand.calculate(r,links.getOrDefault(r.getId(),List.of()));
            if (demand.review() || demand.outstanding().signum() == 0) continue;
            var state = Eligibility.demand(r,demand.outstanding(),false,day);
            rows.add(new Window(r.getId(),true,r.getRequiredFrom(),r.getRequiredBy(),state.eligible(),false));
        }
        return new Snapshot(day,day.plusDays(3),rows,matching.eligibleListingIds(owner,needs,links));
    }
}
