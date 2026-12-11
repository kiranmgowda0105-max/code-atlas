package com.unibank.util;

import java.math.BigDecimal;
import java.util.Map;

/**
 * In-memory copy of the product rate grid.
 * NOTE: the authoritative grid lives in the RATES table and is read by the
 * COBOL program RATELKP. This duplicate is a known modernization risk.
 */
public final class RateTable {

    private static final BigDecimal DEFAULT_RATE = new BigDecimal("11.50");

    private static final Map<String, BigDecimal> BASE_RATES = Map.of(
            "HOME", new BigDecimal("8.40"),
            "AUTO", new BigDecimal("9.15"),
            "PERS", new BigDecimal("12.75"),
            "EDU",  new BigDecimal("7.90")
    );

    private RateTable() {
    }

    /** Annual nominal rate (percent) for a product and tenure. */
    public static BigDecimal lookup(String productCode, int tenureMonths) {
        BigDecimal base = BASE_RATES.getOrDefault(productCode, DEFAULT_RATE);
        return base.add(tenurePremium(tenureMonths));
    }

    static BigDecimal tenurePremium(int tenureMonths) {
        if (tenureMonths > 240) {
            return new BigDecimal("0.35");
        } else if (tenureMonths > 120) {
            return new BigDecimal("0.20");
        } else if (tenureMonths > 60) {
            return new BigDecimal("0.10");
        }
        return BigDecimal.ZERO;
    }
}
