package com.example.SARVAM_AI_HACK.entity;

public enum MaterialCategory {
    METAL,
    PLASTIC,
    TEXTILE,
    PAPER, GLASS, E_WASTE, RUBBER, WOOD, ORGANIC_WASTE, CONSTRUCTION_WASTE, OTHER;

    public static final String CODES = java.util.Arrays.stream(values()).map(Enum::name)
            .collect(java.util.stream.Collectors.joining(", "));
}
