package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import java.util.regex.Pattern;

/** A guard for obvious unsupported requests, not certification of a waste stream. */
final class MaterialPolicy {
    private static final Pattern RESTRICTED = Pattern.compile(
        "(?iuU)\\b(asbestos|mercury|radioactive|bio[ -]?medical|infectious|toxic|batter(?:y|ies)|" +
        "lead[ -]?acid|pesticides?|medical waste|(?<!non[ -])hazardous)\\b");

    static void check(String material, String notes) {
        if (RESTRICTED.matcher(material).find() || (notes != null && RESTRICTED.matcher(notes).find()))
            throw new BadRequestException("Potentially regulated material. Trade only permitted, non-hazardous materials.");
    }
}
