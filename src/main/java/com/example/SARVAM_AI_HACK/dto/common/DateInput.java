package com.example.SARVAM_AI_HACK.dto.common;

import java.time.LocalDate;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;

// An absent property leaves the stored date intact. JSON null explicitly clears a bound.
@JsonDeserialize(using = DateInput.Reader.class)
public record DateInput(LocalDate value) {
    public static class Reader extends ValueDeserializer<DateInput> {
        @Override public DateInput getAbsentValue(DeserializationContext context) { return null; }
        @Override public DateInput getNullValue(DeserializationContext context) { return new DateInput(null); }

        @Override
        public DateInput deserialize(JsonParser parser, DeserializationContext context) {
            if (parser.hasToken(JsonToken.VALUE_STRING)) {
                String raw = parser.getString();
                if (raw.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") && !raw.startsWith("0000")) {
                    try { return new DateInput(LocalDate.parse(raw)); }
                    catch (java.time.DateTimeException ignored) { /* report below */ }
                }
            }
            return context.reportInputMismatch(DateInput.class, "Enter a valid date in YYYY-MM-DD format.");
        }
    }
}
