package com.unibank.repository;

import com.unibank.model.Account;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.Optional;

@Repository
public class AccountRepository {

    private final JdbcTemplate jdbc;

    private final RowMapper<Account> mapper = (rs, i) -> {
        Account a = new Account();
        a.setAccountId(rs.getString("ACCT_ID"));
        a.setCustomerId(rs.getString("CUST_ID"));
        a.setProductCode(rs.getString("PRODUCT_CD"));
        a.setBalance(rs.getBigDecimal("BALANCE"));
        a.setHoldAmount(rs.getBigDecimal("HOLD_AMT"));
        a.setStatus(rs.getString("STATUS"));
        return a;
    };

    public AccountRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Account> findById(String accountId) {
        return jdbc.query("SELECT ACCT_ID, CUST_ID, PRODUCT_CD, BALANCE, HOLD_AMT, STATUS "
                + "FROM ACCOUNTS WHERE ACCT_ID = ?", mapper, accountId)
                .stream().findFirst();
    }

    public Optional<Account> findByIdForUpdate(String accountId) {
        return jdbc.query("SELECT ACCT_ID, CUST_ID, PRODUCT_CD, BALANCE, HOLD_AMT, STATUS "
                + "FROM ACCOUNTS WHERE ACCT_ID = ? FOR UPDATE", mapper, accountId)
                .stream().findFirst();
    }

    public void updateBalance(String accountId, BigDecimal newBalance) {
        jdbc.update("UPDATE ACCOUNTS SET BALANCE = ?, LAST_UPD_TS = CURRENT TIMESTAMP WHERE ACCT_ID = ?",
                newBalance, accountId);
    }

    public void updateStatus(String accountId, String status) {
        jdbc.update("UPDATE ACCOUNTS SET STATUS = ? WHERE ACCT_ID = ?", status, accountId);
    }

    public void insertTransaction(String accountId, String type, BigDecimal amount, String ref) {
        jdbc.update("INSERT INTO TRANSACTIONS (ACCT_ID, TXN_TYPE, AMOUNT, CHANNEL, REF, POSTED_TS) "
                + "VALUES (?, ?, ?, 'ONLINE', ?, CURRENT TIMESTAMP)", accountId, type, amount, ref);
    }
}
