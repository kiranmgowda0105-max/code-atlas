package com.unibank.service;

import com.unibank.model.Loan;
import com.unibank.repository.LoanRepository;
import com.unibank.util.RateTable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * Loan lifecycle: pricing, EMI quotes, approval and daily interest accrual.
 *
 * IMPORTANT: calcInterest() writes LOANS.ACCRUED_INT. The nightly COBOL batch
 * INTCALC reads the same column to post interest to TRANSACTIONS, which
 * STMTGEN then prints on customer statements.
 */
@Service
public class LoanService {

    private static final Logger log = LoggerFactory.getLogger(LoanService.class);
    private static final BigDecimal DAYS_IN_YEAR = new BigDecimal("365");
    private static final BigDecimal MAX_EXPOSURE = new BigDecimal("5000000");

    private final LoanRepository loanRepository;
    private final AccountService accountService;
    private final NotificationService notificationService;
    private final JdbcTemplate jdbc;

    public LoanService(LoanRepository loanRepository, AccountService accountService,
                       NotificationService notificationService, JdbcTemplate jdbc) {
        this.loanRepository = loanRepository;
        this.accountService = accountService;
        this.notificationService = notificationService;
        this.jdbc = jdbc;
    }

    /**
     * Accrues simple daily interest since the last accrual date and persists it.
     * Formula: outstanding * (annualRate / 100) * days / 365, rounded HALF_EVEN.
     */
    @Transactional
    public BigDecimal calcInterest(Loan loan, LocalDate asOf) {
        if (!loan.isActive()) {
            return BigDecimal.ZERO;
        }
        LocalDate from = loan.getLastAccrualDate() == null ? loan.getDisbursedOn() : loan.getLastAccrualDate();
        long days = ChronoUnit.DAYS.between(from, asOf);
        if (days <= 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal annualRate = RateTable.lookup(loan.getProductCode(), loan.getTenureMonths());
        BigDecimal interest = loan.getOutstanding()
                .multiply(annualRate.divide(new BigDecimal("100"), MathContext.DECIMAL64))
                .multiply(BigDecimal.valueOf(days))
                .divide(DAYS_IN_YEAR, 2, RoundingMode.HALF_EVEN);

        jdbc.update("UPDATE LOANS SET ACCRUED_INT = ACCRUED_INT + ?, LAST_ACCRUAL_DT = ? WHERE LOAN_ID = ?",
                interest, asOf, loan.getLoanId());
        log.debug("Accrued {} on loan {} for {} days", interest, loan.getLoanId(), days);
        return interest;
    }

    /** Equated monthly instalment: P * r * (1+r)^n / ((1+r)^n - 1). */
    public BigDecimal calcEMI(Loan loan) {
        BigDecimal annualRate = RateTable.lookup(loan.getProductCode(), loan.getTenureMonths());
        BigDecimal r = annualRate.divide(new BigDecimal("1200"), MathContext.DECIMAL64);
        int n = loan.getTenureMonths();
        if (r.signum() == 0) {
            return loan.getPrincipal().divide(BigDecimal.valueOf(n), 2, RoundingMode.HALF_EVEN);
        }
        BigDecimal pow = BigDecimal.ONE.add(r).pow(n, MathContext.DECIMAL64);
        return loan.getPrincipal().multiply(r).multiply(pow)
                .divide(pow.subtract(BigDecimal.ONE), 2, RoundingMode.HALF_EVEN);
    }

    /** Approves a pending loan, disburses funds and notifies the customer. */
    @Transactional
    public Loan approveLoan(String loanId, String officerId) {
        Loan loan = loanRepository.findById(loanId)
                .orElseThrow(() -> new IllegalArgumentException("Unknown loan " + loanId));
        if (!"P".equals(loan.getStatus())) {
            throw new IllegalStateException("Loan " + loanId + " is not pending");
        }
        if (loan.getPrincipal().compareTo(MAX_EXPOSURE) > 0) {
            loanRepository.updateStatus(loanId, "R");
            throw new IllegalStateException("Exposure limit exceeded for " + loanId);
        }
        BigDecimal emi = calcEMI(loan);
        loanRepository.updateStatus(loanId, "A");
        loan.setStatus("A");
        loan.setDisbursedOn(LocalDate.now());
        accountService.credit(loan.getAccountId(), loan.getPrincipal(), "DISB-" + loanId);
        calcInterest(loan, LocalDate.now());
        notificationService.notifyLoanApproved(loan, emi);
        log.info("Loan {} approved by {}", loanId, officerId);
        return loan;
    }

    /** Opens a new loan application in pending state. */
    public Loan applyForLoan(Loan application) {
        application.setStatus("P");
        loanRepository.save(application);
        return application;
    }

    public BigDecimal accruedInterest(String loanId, LocalDate asOf) {
        Loan loan = loanRepository.findById(loanId)
                .orElseThrow(() -> new IllegalArgumentException("Unknown loan " + loanId));
        return calcInterest(loan, asOf);
    }
}
