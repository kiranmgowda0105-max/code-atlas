package com.unibank.repository;

import com.unibank.model.Loan;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public class LoanRepository {

    private final JdbcTemplate jdbc;

    private final RowMapper<Loan> mapper = (rs, i) -> {
        Loan l = new Loan();
        l.setLoanId(rs.getString("LOAN_ID"));
        l.setAccountId(rs.getString("ACCT_ID"));
        l.setProductCode(rs.getString("PRODUCT_CD"));
        l.setPrincipal(rs.getBigDecimal("PRINCIPAL"));
        l.setOutstanding(rs.getBigDecimal("OUTSTANDING"));
        l.setAccruedInterest(rs.getBigDecimal("ACCRUED_INT"));
        l.setTenureMonths(rs.getInt("TENURE_MM"));
        l.setStatus(rs.getString("STATUS"));
        return l;
    };

    public LoanRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Loan> findById(String loanId) {
        return jdbc.query("SELECT * FROM LOANS WHERE LOAN_ID = ?", mapper, loanId)
                .stream().findFirst();
    }

    public void save(Loan loan) {
        jdbc.update("INSERT INTO LOANS (LOAN_ID, ACCT_ID, PRODUCT_CD, PRINCIPAL, OUTSTANDING, "
                + "ACCRUED_INT, TENURE_MM, STATUS) VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
                loan.getLoanId(), loan.getAccountId(), loan.getProductCode(), loan.getPrincipal(),
                loan.getPrincipal(), loan.getTenureMonths(), loan.getStatus());
    }

    public void updateStatus(String loanId, String status) {
        jdbc.update("UPDATE LOANS SET STATUS = ? WHERE LOAN_ID = ?", status, loanId);
    }
}
