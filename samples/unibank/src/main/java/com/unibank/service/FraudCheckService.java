package com.unibank.service;

import com.unibank.repository.TransactionRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Real-time velocity and balance-ratio fraud rules.
 * Calls back into AccountService -> circular dependency (see AccountService).
 */
@Service
public class FraudCheckService {

    private static final BigDecimal RATIO_LIMIT = new BigDecimal("0.90");
    private static final int VELOCITY_LIMIT = 25;

    private final AccountService accountService;
    private final TransactionRepository transactionRepository;

    public FraudCheckService(AccountService accountService, TransactionRepository transactionRepository) {
        this.accountService = accountService;
        this.transactionRepository = transactionRepository;
    }

    public void screen(String accountId, BigDecimal amount) {
        int score = riskScore(accountId, amount);
        if (score >= 80) {
            accountService.freeze(accountId, "Fraud score " + score + " on debit of " + amount);
            throw new SecurityException("Transaction blocked by fraud rules");
        }
    }

    int riskScore(String accountId, BigDecimal amount) {
        int score = 0;
        BigDecimal balance = accountService.getBalance(accountId);
        if (balance.signum() > 0 && amount.divide(balance, 4, java.math.RoundingMode.HALF_UP).compareTo(RATIO_LIMIT) > 0) {
            score += 50;
        }
        int recent = transactionRepository.countSince(accountId, LocalDate.now());
        if (recent > VELOCITY_LIMIT) {
            score += 40;
        }
        if (amount.compareTo(new BigDecimal("200000")) > 0) {
            score += 20;
        }
        return Math.min(score, 100);
    }
}
