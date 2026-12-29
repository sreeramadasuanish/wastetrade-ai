package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.entity.MaterialCategory;
import com.example.SARVAM_AI_HACK.exception.DomainException;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.*;

class ConsistencyServiceTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String METAL = """
        {"type":"choice","choice":"METAL","confidence":0.875,
         "probabilities":{"METAL":0.9,"PLASTIC":0.04,"TEXTILE":0.02,"PAPER":0.02,"GLASS":0,"RUBBER":0,"WOOD":0,"E_WASTE":0,
          "ORGANIC_WASTE":0,"CONSTRUCTION_WASTE":0,"OTHER":0,"INSUFFICIENT":0.02}}
        """;

    @Test void correctionOnlyForDifferentConfidentCategory() {
        var answer=JSON.readTree(METAL);
        var correction=ConsistencyService.finding("category",answer,MaterialCategory.PLASTIC);
        assertThat(correction.code()).isEqualTo("INCONSISTENT");
        assertThat(correction.suggestedCategory()).isEqualTo(MaterialCategory.METAL);
        var match=ConsistencyService.finding("category",answer,MaterialCategory.METAL);
        assertThat(match.code()).isEqualTo("CONSISTENT");
        assertThat(match.suggestedCategory()).isNull();
        var ambiguous=JSON.readTree(METAL.replace("0.9","0.5").replace("0.04","0.44").replace("0.875","0.375"));
        assertThat(ConsistencyService.finding("category",ambiguous,MaterialCategory.PLASTIC).code()).isEqualTo("INSUFFICIENT");
    }

    @Test void rejectsInvalidResponses() {
        for (var input : new String[]{METAL.replace("METAL","INVALID"), METAL.replace("0.9","0.8"),
                METAL.replace("0.875","2"), METAL.replace("0.9","0.04").replace("PLASTIC\":0.04","PLASTIC\":0.9")}) {
            assertThatThrownBy(()->ConsistencyService.finding("category",JSON.readTree(input),MaterialCategory.PAPER))
                    .isInstanceOf(DomainException.class);
        }
    }
}
