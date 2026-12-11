package com.unibank.service;

import com.unibank.model.Loan;
import com.unibank.util.LegacyReportUtil;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;

/** Customer notifications (SMS / e-mail gateway). */
@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    public void notifyLoanApproved(Loan loan, BigDecimal emi) {
        send(loan.getAccountId(), "Your loan " + loan.getLoanId() + " is approved. EMI: INR "
                + LegacyReportUtil.formatAmount(emi));
    }

    public void notifyDebit(String accountId, BigDecimal amount) {
        send(accountId, "INR " + LegacyReportUtil.formatAmount(amount) + " debited from your account.");
    }

    public void alertFraud(String accountId, String reason) {
        send(accountId, "Your account has been temporarily frozen. Call 1800-UNIBANK.");
        log.warn("FRAUD ALERT account={} reason={}", accountId, reason);
    }

    private void send(String accountId, String message) {
        log.info("notify account={} msg={}", accountId, message);
    }
}
