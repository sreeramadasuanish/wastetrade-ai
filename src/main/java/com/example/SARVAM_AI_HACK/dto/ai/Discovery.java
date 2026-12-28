package com.example.SARVAM_AI_HACK.dto.ai;

import com.example.SARVAM_AI_HACK.service.DashboardFacts.Fact;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class Discovery {
    private Discovery() {}

    public record SearchRequest(@NotBlank @Size(max=600) String query,
                                @NotBlank @Size(max=12) String locale,
                                @NotNull @Size(max=17) Map<String,String> filters) {}
    public record Proposal(Map<String,String> changes, List<String> recognized,
                           List<String> unsupported, List<String> clarifications) {}

    public record InsightRequest(@NotNull @Pattern(regexp="supplier|buyer") String perspective,
                                 @NotBlank @Size(max=12) String locale) {}
    public record Insights(String perspective, Instant asOf, String version, List<Fact> items) {}
}
