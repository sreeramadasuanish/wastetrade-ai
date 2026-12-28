package com.example.SARVAM_AI_HACK.dto.ai;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;

public final class Negotiation {
    private Negotiation() {}

    public record Draft(
            @Pattern(regexp="[0-9]{1,15}([.][0-9]{1,3})?") String quantity,
            @Pattern(regexp="[0-9]{1,16}([.][0-9]{1,2})?") String pricePerUnit) {}

    public record Request(UUID listingId, UUID requirementId, UUID offerId, @NotBlank @Size(max=12) String locale,
                          @Valid Draft draft, Boolean respectBudget) {}

    public record Revision(UUID id, String party, String quantity, String pricePerUnit, String status) {}
    public record Terms(String quantity, String pricePerUnit, String total, String priceSource, String sizeSource) {}
    public record Preview(String snapshot, String unit, String available, String maximum, String listingPrice,
                          List<Revision> revisions, boolean earlierRevisions, String nextAction,
                          String reason, String explanation, Terms terms) {}
}
