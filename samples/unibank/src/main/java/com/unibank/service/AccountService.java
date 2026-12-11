package com.unibank.service;

import com.unibank.model.Account;
import com.unibank.repository.AccountRepository;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;

/**
 * Core ledger operations on deposit accounts.
 * Depends on FraudCheckService, which in turn depends back on this class
 * (circular dependency, papered over with @Lazy).
 */
@Service
public class AccountService {

    private final AccountRepository accountRepository;
    private final FraudCheckService fraudCheckService;
    private final NotificationService notificationService;

    public AccountService(AccountRepository accountRepository,
                          @Lazy FraudCheckService fraudCheckService,
                          NotificationService notificationService) {
        this.accountRepository = accountRepository;
        this.fraudCheckService = fraudCheckService;
        this.notificationService = notificationService;
    }

    public BigDecimal getBalance(String accountId) {
        Account account = accountRepository.findById(accountId)
                .orElseThrow(() -> new IllegalArgumentException("Unknown account " + accountId));
        return account.availableBalance();
    }

    @Transactional
    public void debit(String accountId, BigDecimal amount, String reference) {
        Account account = accountRepository.findByIdForUpdate(accountId)
                .orElseThrow(() -> new IllegalArgumentException("Unknown account " + accountId));
        if (account.isFrozen()) {
            throw new IllegalStateException("Account " + accountId + " is frozen");
        }
        fraudCheckService.screen(accountId, amount);
        if (account.availableBalance().compareTo(amount) < 0) {
            throw new IllegalStateException("Insufficient funds in " + accountId);
        }
        accountRepository.updateBalance(accountId, account.getBalance().subtract(amount));
        accountRepository.insertTransaction(accountId, "DR", amount, reference);
        notificationService.notifyDebit(accountId, amount);
    }

    @Transactional
    public void credit(String accountId, BigDecimal amount, String reference) {
        Account account = accountRepository.findByIdForUpdate(accountId)
                .orElseThrow(() -> new IllegalArgumentException("Unknown account " + accountId));
        accountRepository.updateBalance(accountId, account.getBalance().add(amount));
        accountRepository.insertTransaction(accountId, "CR", amount, reference);
    }

    @Transactional
    public void transfer(String fromAccount, String toAccount, BigDecimal amount, String reference) {
        if (fromAccount.equals(toAccount)) {
            throw new IllegalArgumentException("Cannot transfer to the same account");
        }
        debit(fromAccount, amount, reference);
        credit(toAccount, amount, reference);
    }

    public void freeze(String accountId, String reason) {
        accountRepository.updateStatus(accountId, "F");
        notificationService.alertFraud(accountId, reason);
    }
}
