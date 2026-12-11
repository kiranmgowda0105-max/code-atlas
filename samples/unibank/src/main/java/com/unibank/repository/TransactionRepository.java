package com.unibank.repository;

import com.unibank.model.Transaction;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;

@Repository
public class TransactionRepository {

    private final JdbcTemplate jdbc;

    public TransactionRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Transaction> findRecent(String accountId, LocalDate since) {
        return jdbc.query("SELECT TXN_ID, ACCT_ID, TXN_TYPE, AMOUNT, CHANNEL, REF, POSTED_TS "
                        + "FROM TRANSACTIONS WHERE ACCT_ID = ? AND POSTED_TS >= ? ORDER BY POSTED_TS DESC",
                (rs, i) -> {
                    Transaction t = new Transaction();
                    t.setTxnId(rs.getLong("TXN_ID"));
                    t.setAccountId(rs.getString("ACCT_ID"));
                    t.setTxnType(rs.getString("TXN_TYPE"));
                    t.setAmount(rs.getBigDecimal("AMOUNT"));
                    return t;
                }, accountId, since);
    }

    public int countSince(String accountId, LocalDate since) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM TRANSACTIONS WHERE ACCT_ID = ? AND POSTED_TS >= ?",
                Integer.class, accountId, since);
        return n == null ? 0 : n;
    }
}
