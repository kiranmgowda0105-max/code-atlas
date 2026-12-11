package com.unibank.model;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Customer deposit account.
 * Mirrors the ACCOUNTS table and the ACCTREC copybook used by the COBOL batch.
 */
@Data
public class Account {

    private String accountId;
    private String customerId;
    private String productCode;     // SAV, CUR, FD
    private BigDecimal balance;
    private BigDecimal holdAmount;
    private String status;          // A = active, F = frozen, C = closed
    private LocalDate openedOn;

    public boolean isFrozen() {
        return "F".equals(status);
    }

    public BigDecimal availableBalance() {
        BigDecimal hold = holdAmount == null ? BigDecimal.ZERO : holdAmount;
        return balance.subtract(hold);
    }
}
