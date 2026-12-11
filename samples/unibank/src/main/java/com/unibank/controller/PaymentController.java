package com.unibank.controller;

import com.unibank.model.Transaction;
import com.unibank.repository.TransactionRepository;
import com.unibank.service.AccountService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    private final AccountService accountService;
    private final TransactionRepository transactionRepository;

    public PaymentController(AccountService accountService, TransactionRepository transactionRepository) {
        this.accountService = accountService;
        this.transactionRepository = transactionRepository;
    }

    @PostMapping("/transfer")
    public ResponseEntity<Map<String, Object>> transfer(@RequestBody TransferRequest req) {
        accountService.transfer(req.from(), req.to(), req.amount(), req.reference());
        return ResponseEntity.ok(Map.of("status", "POSTED", "reference", req.reference()));
    }

    @GetMapping("/accounts/{accountId}/balance")
    public ResponseEntity<Map<String, Object>> balance(@PathVariable String accountId) {
        BigDecimal available = accountService.getBalance(accountId);
        return ResponseEntity.ok(Map.of("accountId", accountId, "available", available));
    }

    @GetMapping("/accounts/{accountId}/transactions")
    public ResponseEntity<List<Transaction>> transactions(@PathVariable String accountId,
                                                          @RequestParam(defaultValue = "30") int days) {
        return ResponseEntity.ok(transactionRepository.findRecent(accountId, LocalDate.now().minusDays(days)));
    }

    public record TransferRequest(String from, String to, BigDecimal amount, String reference) {
    }
}
