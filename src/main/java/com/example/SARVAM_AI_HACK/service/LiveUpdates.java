package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.entity.*;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.repository.OfferRepository;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Predicate;

/** Single-instance D8 evaluation. Queue only immutable identifiers, never managed entities. */
@Service
public class LiveUpdates {
    private final Set<Client> clients = ConcurrentHashMap.newKeySet();
    private final boolean enabled;
    private final OfferRepository offers;
    private record Client(AuthenticatedUser user, Instant expires, SseEmitter stream,
                          BlockingQueue<Object> queue) {}
    public record Hint(int version, String type, Instant occurredAt, Map<String, UUID> ids) {}

    public LiveUpdates(@Value("${live.evaluation:false}") boolean enabled, OfferRepository offers) {
        this.offers = offers;
        this.enabled = enabled;
    }

    public SseEmitter open(AuthenticatedUser user, Instant expires) {
        // End at JWT expiry ourselves. The servlet timeout is only a cleanup backstop.
        var stream = new SseEmitter(Math.max(1, expires.toEpochMilli() - System.currentTimeMillis()) + 5000);
        var client = new Client(user, expires, stream, new ArrayBlockingQueue<>(128));
        Runnable remove = () -> clients.remove(client);
        stream.onCompletion(remove);
        stream.onTimeout(remove);
        stream.onError(error -> remove.run());
        clients.add(client);
        Thread.startVirtualThread(() -> {
            try {
                stream.send(SseEmitter.event().name("ready").data("1"));
                while (clients.contains(client)) {
                    long remaining = expires.toEpochMilli() - System.currentTimeMillis();
                    if (remaining <= 0) break;
                    Object hint = client.queue.poll(Math.min(remaining, 10000), TimeUnit.MILLISECONDS);
                    if (!clients.contains(client) || !Instant.now().isBefore(expires)) break;
                    stream.send(hint == null ? SseEmitter.event().comment("heartbeat")
                            : SseEmitter.event().data(hint));
                }
            } catch (IOException | IllegalStateException disconnected) {
                // The servlet container owns completion after a failed write.
                clients.remove(client);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } finally {
                finish(client);
            }
        });
        return stream;
    }

    private void finish(Client client) {
        if (!clients.remove(client)) return;
        try {
            client.stream.complete();
        } catch (IllegalStateException alreadyClosed) {
            // Tomcat can finish onError between removal and completion.
        }
    }

    @PreDestroy
    void close() {
        clients.forEach(this::finish);
    }

    private void publish(String type, Map<String, UUID> ids, Predicate<AuthenticatedUser> scope) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() {
                var hint = new Hint(1, type, Instant.now(), ids);
                for (var client : clients) {
                    if (scope.test(client.user) && !client.queue.offer(hint)) {
                        // A slow observer must reconnect and reconcile rather than miss a change.
                        finish(client);
                    }
                }
            }
        });
    }

    public void listing(WasteListing listing, boolean draft) {
        if (!enabled) return;
        UUID owner = listing.getBusiness().getId();
        // A closed listing with negotiations was previously public. Removing it also
        // changes status on the buyer side of those offers and deals.
        boolean ownerOnly = draft && !(listing.getStatus() == ListingStatus.CLOSED
                && offers.existsByListingId(listing.getId()));
        if (!ownerOnly) {
            for (var party : offers.pendingOnListing(listing.getId())) {
                publishEligibility(party);
            }
        }
        publish(ownerOnly ? "DRAFT_CHANGED" : "LISTING_CHANGED", Map.of("listingId", listing.getId(),
                "businessId", owner), u -> !ownerOnly || owner.equals(u.businessId()) || u.role() == UserRole.ADMIN);
    }

    public void requirement(BuyerRequirement req) {
        if (!enabled) return;
        UUID owner = req.getBusiness().getId();
        publish("REQUIREMENT_CHANGED", Map.of("requirementId", req.getId()), u -> owner.equals(u.businessId()));
        // A change in linked demand can invalidate other suppliers' pending confirmations.
        for (var party : offers.pendingParties(req.getId())) {
            publishEligibility(party);
        }
        publish("STATS_CHANGED", Map.of(), u -> u.role() == UserRole.ADMIN);
    }

    private void publishEligibility(OfferRepository.PendingParty party) {
        UUID supplier = party.getSupplierId(), buyer = party.getBuyerId();
        publish("ELIGIBILITY_CHANGED", Map.of("listingId", party.getListingId(), "offerId", party.getOfferId()),
                u -> supplier.equals(u.businessId()) || buyer.equals(u.businessId()));
    }

    public void trade(Offer offer, Deal deal) {
        if (!enabled) return;
        var listing = offer.getListing();
        UUID supplier = listing.getBusiness().getId(), buyer = offer.getBuyerBusiness().getId();
        var ids = new HashMap<>(Map.of("listingId", listing.getId(), "offerId", offer.getId()));
        String type = "OFFER_CHANGED";
        if (deal != null) {
            ids.put("dealId", deal.getId());
            type = deal.getStatus() == DealStatus.CONFIRMED ? "OFFER_ACCEPTED" : "DEAL_CHANGED";
            listing(listing, false);
        }
        publish(type, Map.copyOf(ids), u -> supplier.equals(u.businessId()) || buyer.equals(u.businessId()));
        if (offer.getRequirement() != null) requirement(offer.getRequirement());
    }

    public void business(Business business) {
        if (enabled) publish("BUSINESS_CHANGED", Map.of("businessId", business.getId()), u -> true);
    }

    public void user(User user) {
        if (!enabled) return;
        UUID id = user.getId();
        publish("USER_CHANGED", Map.of("userId", id), u -> id.equals(u.id()) || u.role() == UserRole.ADMIN);
        if (user.getStatus() == UserStatus.DISABLED) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() {
                    clients.stream().filter(c -> id.equals(c.user.id())).forEach(LiveUpdates.this::finish);
                }
            });
        }
    }
}
