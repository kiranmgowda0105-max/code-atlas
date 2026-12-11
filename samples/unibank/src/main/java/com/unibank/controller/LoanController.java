package com.unibank.controller;

import com.unibank.model.Loan;
import com.unibank.repository.LoanRepository;
import com.unibank.service.LoanService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;

@RestController
@RequestMapping("/api/loans")
public class LoanController {

    private final LoanService loanService;
    private final LoanRepository loanRepository;

    public LoanController(LoanService loanService, LoanRepository loanRepository) {
        this.loanService = loanService;
        this.loanRepository = loanRepository;
    }

    @PostMapping
    public ResponseEntity<Loan> apply(@RequestBody Loan application) {
        return ResponseEntity.ok(loanService.applyForLoan(application));
    }

    @PostMapping("/{loanId}/approve")
    public ResponseEntity<Loan> approve(@PathVariable String loanId, @RequestHeader("X-Officer") String officer) {
        return ResponseEntity.ok(loanService.approveLoan(loanId, officer));
    }

    @GetMapping("/{loanId}/emi")
    public ResponseEntity<Map<String, Object>> emi(@PathVariable String loanId) {
        Loan loan = loanRepository.findById(loanId).orElseThrow();
        BigDecimal emi = loanService.calcEMI(loan);
        return ResponseEntity.ok(Map.of("loanId", loanId, "emi", emi));
    }

    @GetMapping("/{loanId}/interest")
    public ResponseEntity<Map<String, Object>> interest(@PathVariable String loanId) {
        BigDecimal accrued = loanService.accruedInterest(loanId, LocalDate.now());
        return ResponseEntity.ok(Map.of("loanId", loanId, "accrued", accrued));
    }
}
