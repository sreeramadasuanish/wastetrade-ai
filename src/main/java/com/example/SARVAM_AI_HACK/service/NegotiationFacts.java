package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.ai.Negotiation.*;
import com.example.SARVAM_AI_HACK.entity.*;
import com.example.SARVAM_AI_HACK.exception.*;
import com.example.SARVAM_AI_HACK.repository.*;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;

@Service
@RequiredArgsConstructor
public class NegotiationFacts {
    private final MarketCalendar calendar;
    private final ListingService listings;
    private final OfferService offers;
    private final OfferRepository revisions;
    private final RequirementRepository requirements;
    private final DealRepository deals;

    // This record stays on the server. Only anonymous, explicitly selected facts go to the model.
    public record Snapshot(LocalDate day, long listingRevision, String requirementVersion, String viewer, String unit,
                           BigDecimal price, BigDecimal available, BigDecimal maximum, List<Revision> history,
                           boolean earlier, String next, String constraint, BigDecimal floor, BigDecimal ceiling) {}

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Snapshot read(AuthenticatedUser user, Request request, boolean summary, int historyLimit) {
        var business=user.businessId();
        boolean budget=Boolean.TRUE.equals(request.respectBudget());
        if (request.offerId()==null) {
            if (summary || request.listingId()==null) throw new BadRequestException("Choose a listing or negotiation.");
            var row=listings.getListing(request.listingId(),user,request.requirementId());
            if (business.equals(row.businessId())) throw new ForbiddenException("You cannot offer on your own listing.");
            if (row.offerRestriction()!=null) throw new ConflictException(row.offerRestriction());
            var need=request.requirementId()==null ? null : requirements.findById(request.requirementId()).orElseThrow();
            return snapshot(row.revision(),row.unit(),new BigDecimal(row.pricePerUnit()),new BigDecimal(row.availableQuantity()),
                    new BigDecimal(row.maxOfferQuantity()),need,row.linkedVersion(),true,budget,List.of(),false,"Review an initial offer.",null);
        }
        if (request.listingId()!=null || request.requirementId()!=null || (summary && (budget || request.draft()!=null)))
            throw new BadRequestException("Use a single negotiation reference.");
        var current=revisions.findDetailedById(request.offerId())
                .orElseThrow(()->new ResourceNotFoundException("Offer not found."));
        offers.requireParticipant(current,user);
        var seen=new HashSet<UUID>();
        while (true) {
            if (!seen.add(current.getId())) throw new ConflictException("Check the negotiation history.");
            var next=revisions.findByPreviousOfferId(current.getId());
            if (next.isEmpty()) break;
            if (!summary) throw new ConflictException("Review the latest revision before countering.");
            current=next.get();
            offers.requireParticipant(current,user);
        }

        var listing=current.getListing();
        var buyer=current.getBuyerBusiness().getId();
        boolean isBuyer=business.equals(buyer);
        boolean mine=business.equals(current.getCreatedBy().getBusiness().getId());
        var need=current.getRequirement();
        var reserved=ListingAvailability.reservations(deals,List.of(listing)).getOrDefault(listing.getId(),BigDecimal.ZERO);
        var available=listing.availableQuantity(reserved);
        var demand=need!=null && current.getStatus()==OfferStatus.PENDING ? RequirementDemand.load(requirements,need) : null;
        var limit=offers.limit(current,available,demand);
        boolean pending=current.getStatus()==OfferStatus.PENDING;
        boolean smaller=pending && limit.maximum().signum()>0 && current.getQuantity().compareTo(limit.maximum())>0;
        if (!summary) {
            if (!pending) throw new ConflictException("This negotiation has ended.");
            if (mine) throw new ForbiddenException("Wait for the other party to respond.");
            if (limit.maximum().signum()<=0) throw new ConflictException(limit.reason());
        }
        String constraint=smaller ? "Only a smaller counter fits current stock and demand." : limit.reason();
        String action;
        if (!pending) {
            action="No pending offer. Status is "+current.getStatus().name().toLowerCase(Locale.ROOT)+".";
            if (current.getStatus()==OfferStatus.ACCEPTED)
                action=deals.findByOfferId(current.getId()).map(d->"Deal is "+d.getStatus().name().toLowerCase(Locale.ROOT)+".").orElse(action);
        } else if (mine) action="Awaiting the other party. You may withdraw.";
        else if (limit.maximum().signum()<=0) action="You may reject. Acceptance and counters are unavailable.";
        else action=smaller?"You may counter with less or reject.":"You may accept, counter or reject.";

        var history=new LinkedList<Revision>();
        var cursor=current;
        while (cursor!=null && history.size()<historyLimit) {
            offers.requireParticipant(cursor,user);
            if (!cursor.getBuyerBusiness().getId().equals(buyer) || !cursor.getListing().getId().equals(listing.getId()))
                throw new ConflictException("Inconsistent negotiation history.");
            history.addFirst(new Revision(cursor.getId(),cursor.getCreatedBy().getBusiness().getId().equals(buyer)?"Buyer":"Supplier",
                    cursor.getQuantity().toPlainString(),cursor.getPricePerUnit().toPlainString(),cursor.getStatus().name()));
            cursor=cursor.getPreviousOffer();
        }
        return snapshot(listing.getRevision(),listing.getUnit(),listing.getPricePerUnit(),available,limit.maximum(),
                need,need==null?null:need.getUpdatedAt()+"|"+(demand==null?"":demand.outstanding()),
                isBuyer,budget,List.copyOf(history),cursor!=null,action,constraint);
    }

    private Snapshot snapshot(long revision, MaterialUnit unit, BigDecimal price, BigDecimal available, BigDecimal maximum,
                              BuyerRequirement need, String requirementVersion, boolean buyer, boolean budget, List<Revision> history, boolean earlier,
                              String action, String constraint) {
        if (budget && (!buyer || need==null)) throw new ForbiddenException("Only a buyer with a linked requirement can check its budget.");
        if (history.isEmpty() && maximum.signum()<=0) throw new ConflictException("No quantity is currently available.");
        return new Snapshot(calendar.day(),revision,requirementVersion,buyer?"Buyer":"Supplier",
                unit.name(),price,available,maximum,history,earlier,action,constraint,
                budget?MatchingService.convertUnitPrice(need.getMinPrice(),need.getUnit(),unit):null,
                budget?MatchingService.convertUnitPrice(need.getMaxPrice(),need.getUnit(),unit):null);
    }
}
