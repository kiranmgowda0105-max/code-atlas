package com.unibank.model;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Ledger entry. Mirrors the TRANSACTIONS table read by STMTGEN. */
@Data
public class Transaction {

    private long txnId;
    private String accountId;
    private String txnType;         // DR, CR, INT, FEE
    private BigDecimal amount;
    private String channel;         // ONLINE, BATCH, BRANCH
    private String reference;
    private LocalDateTime postedAt;
}
