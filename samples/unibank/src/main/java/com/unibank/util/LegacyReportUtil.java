package com.unibank.util;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.util.List;

/**
 * Helpers ported from the 2009 reporting module.
 */
public class LegacyReportUtil {

    private static final DecimalFormat MONEY = new DecimalFormat("#,##0.00");

    public static String formatAmount(BigDecimal amount) {
        if (amount == null) {
            return "0.00";
        }
        return MONEY.format(amount.setScale(2, RoundingMode.HALF_EVEN));
    }

    /**
     * Exports rows as an 80-column fixed-width file for the old
     * mainframe print queue. Superseded by STMTGEN in 2017.
     * TODO: confirm nobody calls this, then delete.
     */
    public static String exportFixedWidth(List<String[]> rows) {
        StringBuilder out = new StringBuilder();
        for (String[] row : rows) {
            StringBuilder line = new StringBuilder();
            for (String col : row) {
                line.append(String.format("%-20s", col));
            }
            if (line.length() > 80) {
                line.setLength(80);
            }
            out.append(line).append('\n');
        }
        return out.toString();
    }
}
