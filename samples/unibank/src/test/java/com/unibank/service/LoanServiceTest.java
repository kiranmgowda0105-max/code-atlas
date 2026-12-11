package com.unibank.service;

import com.unibank.model.Loan;
import com.unibank.repository.LoanRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;

class LoanServiceTest {

    private LoanService loanService;

    @BeforeEach
    void setUp() {
        loanService = new LoanService(mock(LoanRepository.class), mock(AccountService.class),
                mock(NotificationService.class), mock(JdbcTemplate.class));
    }

    @Test
    void calcInterestAccruesThirtyDays() {
        Loan loan = new Loan();
        loan.setStatus("A");
        loan.setProductCode("HOME");
        loan.setTenureMonths(240);
        loan.setOutstanding(new BigDecimal("1000000"));
        loan.setDisbursedOn(LocalDate.of(2026, 1, 1));
        BigDecimal interest = loanService.calcInterest(loan, LocalDate.of(2026, 1, 31));
        assertEquals(new BigDecimal("7068.49"), interest);
    }

    @Test
    void calcEmiMatchesBankGrid() {
        Loan loan = new Loan();
        loan.setProductCode("AUTO");
        loan.setTenureMonths(60);
        loan.setPrincipal(new BigDecimal("800000"));
        assertEquals(new BigDecimal("16670.87"), loanService.calcEMI(loan));
    }
}
