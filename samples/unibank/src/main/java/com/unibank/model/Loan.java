package com.unibank.model;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Retail loan. Mirrors the LOANS table and the LOANREC copybook.
 * ACCRUED_INTEREST is written by BOTH the online service (LoanService)
 * and the nightly COBOL batch (INTCALC) - keep the two in sync!
 */
@Data
public class Loan {

    private String loanId;
    private String accountId;
    private String productCode;     // HOME, AUTO, PERS
    private BigDecimal principal;
    private BigDecimal outstanding;
    private BigDecimal accruedInterest;
    private int tenureMonths;
    private String status;          // P = pending, A = approved, R = rejected, C = closed
    private LocalDate disbursedOn;
    private LocalDate lastAccrualDate;

    public boolean isActive() {
        return "A".equals(status);
    }
}
