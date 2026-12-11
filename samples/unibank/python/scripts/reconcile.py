"""
Daily reconciliation between the online ledger (TRANSACTIONS) and the
loan book (LOANS). Runs after the COBOL nightly batch (UBNITE01) completes.

Flags accounts whose interest postings don't match the accrued interest
written by LoanService.calcInterest / INTCALC, and ranks them by risk.
"""
from __future__ import annotations

import csv
import logging
import sys
from dataclasses import dataclass
from decimal import Decimal

from analytics.risk_score import score_account, classify

log = logging.getLogger("reconcile")
TOLERANCE = Decimal("0.05")


@dataclass
class Break:
    account_id: str
    expected: Decimal
    posted: Decimal

    @property
    def delta(self) -> Decimal:
        return self.expected - self.posted


def load_ledger(conn, run_date: str) -> dict[str, Decimal]:
    """Interest actually posted to TRANSACTIONS by INTCALC for run_date."""
    cur = conn.cursor()
    cur.execute(
        "SELECT ACCT_ID, SUM(AMOUNT) FROM TRANSACTIONS "
        "WHERE TXN_TYPE = 'INT' AND DATE(POSTED_TS) = ? GROUP BY ACCT_ID",
        (run_date,),
    )
    return {row[0]: Decimal(str(row[1])) for row in cur.fetchall()}


def load_accruals(conn) -> dict[str, Decimal]:
    """Accrued interest per account from the loan book."""
    cur = conn.cursor()
    cur.execute("SELECT ACCT_ID, SUM(ACCRUED_INT) FROM LOANS WHERE STATUS = 'A' GROUP BY ACCT_ID")
    return {row[0]: Decimal(str(row[1])) for row in cur.fetchall()}


def reconcile_accounts(conn, run_date: str) -> list[Break]:
    posted = load_ledger(conn, run_date)
    expected = load_accruals(conn)
    breaks = []
    for account_id, exp in expected.items():
        got = posted.get(account_id, Decimal("0"))
        if abs(exp - got) > TOLERANCE:
            breaks.append(Break(account_id, exp, got))
    breaks.sort(key=lambda b: score_account(b.account_id, b.delta), reverse=True)
    return breaks


def write_report(breaks: list[Break], path: str) -> None:
    with open(path, "w", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(["account_id", "expected", "posted", "delta", "risk"])
        for b in breaks:
            writer.writerow([b.account_id, b.expected, b.posted, b.delta, classify(score_account(b.account_id, b.delta))])


def main(argv: list[str]) -> int:
    import sqlite3

    run_date = argv[1] if len(argv) > 1 else "2026-12-01"
    conn = sqlite3.connect("unibank.db")
    breaks = reconcile_accounts(conn, run_date)
    write_report(breaks, f"recon_{run_date}.csv")
    log.info("reconciliation finished: %d breaks", len(breaks))
    return 1 if breaks else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
