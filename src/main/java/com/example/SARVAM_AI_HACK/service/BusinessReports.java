package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.Eligibility;
import com.example.SARVAM_AI_HACK.entity.*;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.repository.*;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;

/** Read-only source for review. No provider calls, saved exports or counterparty identifiers. */
@Service
@RequiredArgsConstructor
public class BusinessReports {
    private final ListingRepository listings;
    private final RequirementRepository requirements;
    private final DealRepository deals;
    private final MarketCalendar calendar;
    private final JdbcTemplate jdbc;

    public enum Kind { INVENTORY, SALES, PURCHASES, NEGOTIATIONS, MONTHLY }
    public enum Role { SUPPLIER, BUYER }
    public record Table(String title,List<String> columns,List<List<String>> rows) {}
    public record Snapshot(Role role, Kind kind, Instant asOf, LocalDate from, LocalDate to, List<Table> tables) {}

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ,timeout=15)
    public Snapshot preview(AuthenticatedUser user, Role role, Kind kind, LocalDate from, LocalDate to) {
        UUID owner=user.businessId();
        boolean supply=role==Role.SUPPLIER;
        if ((kind==Kind.PURCHASES && supply) || (kind==Kind.SALES && !supply))
            throw new BadRequestException("Choose a report for this dashboard.");
        if (kind==Kind.INVENTORY) {
            from=null;
            to=null;
        } else if (from==null || to==null || to.isBefore(from) || to.isAfter(from.plusYears(1).minusDays(1))
                || (kind==Kind.MONTHLY && (!YearMonth.from(from).equals(YearMonth.from(to))
                || from.getDayOfMonth()!=1 || to.getDayOfMonth()!=to.lengthOfMonth()))) {
            throw new BadRequestException("Choose a valid range of up to one year or one complete calendar month.");
        }
        Instant now=calendar.clock().instant();
        var tables=new ArrayList<Table>();
        if (kind==Kind.INVENTORY || kind==Kind.MONTHLY)
            tables.add(supply ? stock(owner) : demand(owner));
        if (kind!=Kind.INVENTORY) {
            var start=from.atStartOfDay(BusinessDates.ZONE).toOffsetDateTime();
            var end=to.plusDays(1).atStartOfDay(BusinessDates.ZONE).toOffsetDateTime();
            String participant=supply ? "l.business_id" : "o.buyer_business_id";
            if (kind==Kind.MONTHLY || kind==Kind.NEGOTIATIONS) {
                var pending=jdbc.query("""
                    select l.category, count(*) from offers o join listings l on l.id=o.listing_id
                    where %s=? and o.status='PENDING' and o.created_at>=? and o.created_at<?
                    group by l.category order by l.category
                    """.formatted(participant),(rs,i)->List.of(rs.getString(1),rs.getString(2)),owner,start,end);
                tables.add(new Table("Still pending by latest offer date (including unavailable)",
                        List.of("Category","Threads"),pending));
            }
            if (kind!=Kind.NEGOTIATIONS) {
                var trades=jdbc.query("""
                    select d.status, (d.updated_at at time zone 'Asia/Kolkata')::date, l.material, l.unit,
                           o.quantity, o.price_per_unit, round(o.quantity*o.price_per_unit,2)
                    from deals d join offers o on o.id=d.offer_id join listings l on l.id=o.listing_id
                    where %s=? and d.updated_at>=? and d.updated_at<?
                    order by d.updated_at desc, d.id limit 2001
                    """.formatted(participant),(rs,i)->List.of(rs.getString(1),rs.getString(2),rs.getString(3),
                        rs.getString(4),rs.getString(5),rs.getString(6),rs.getString(7)),owner,start,end);
                if(trades.size()>2000)throw new BadRequestException("More than 2,000 deals. Choose a shorter date range.");
                tables.add(new Table("Deals by current status date (IST)",List.of("Status","Date","Listing material",
                        "Unit","Quantity","INR per unit","Agreed INR"),trades));
                var totals=trades.stream().collect(Collectors.groupingBy(r->r.get(0),TreeMap::new,Collectors.toList()));
                tables.add(new Table("Agreed values by status (not payment or profit)",List.of("Status","Deals","INR"),
                        totals.entrySet().stream().map(e->List.of(e.getKey(),Integer.toString(e.getValue().size()),
                                e.getValue().stream().map(r->new BigDecimal(r.get(6)))
                                        .reduce(BigDecimal.ZERO,BigDecimal::add).toPlainString())).toList()));
            }
        }
        return new Snapshot(role,kind,now,from,to,tables);
    }

    private Table stock(UUID owner) {
        var supply=listings.findByBusinessIdAndStatusIn(owner,List.of(ListingStatus.ACTIVE,ListingStatus.PAUSED));
        var held=new HashMap<UUID,BigDecimal>();
        if(!supply.isEmpty()) for(var r:deals.sumConfirmedQuantitiesByListingIds(supply.stream().map(WasteListing::getId).toList()))
            held.put(r.getListingId(),r.getReservedQuantity());
        var today=calendar.day();
        return new Table("Current supply",List.of("Material","Status","Unit","Remaining","Reserved","Available now","From","Until","Window"),
                supply.stream().map(l->{
                    var reserved=held.getOrDefault(l.getId(),BigDecimal.ZERO);
                    var available=l.availableQuantity(reserved);
                    var state=Eligibility.supply(l,available,today);
                    return List.of(l.getMaterial(),l.getStatus().name(),l.getUnit().name(),l.getRemainingQuantity().toPlainString(),
                            reserved.toPlainString(),state.eligible()?available.toPlainString():"0",
                            Objects.toString(l.getAvailableFrom(),""),Objects.toString(l.getAvailableUntil(),""),state.window());
                }).toList());
    }

    private Table demand(UUID owner) {
        var rows=requirements.findByBusinessIdAndStatus(owner,RequirementStatus.ACTIVE);
        return new Table("Current published requirements",List.of("Material","Unit","Requested","Confirmed","Completed",
                "Outstanding","From","Deadline","Window","Eligible now"),
                RequirementDemand.responses(calendar.day(),requirements,rows).stream().map(r->List.of(r.material(),r.unit().name(),
                        r.quantity(),r.confirmedQuantity(),r.completedQuantity(),r.reviewRequired()?"Review required":r.outstandingQuantity(),
                        Objects.toString(r.requiredFrom(),""),Objects.toString(r.requiredBy(),""),r.eligibility().window(),
                        r.eligibility().eligible()?"Yes":"No")).toList());
    }
}
