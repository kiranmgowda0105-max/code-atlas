"""
Account risk scoring used by reconciliation and the fraud review queue.
"""
from __future__ import annotations

from decimal import Decimal

HIGH, MEDIUM, LOW = "HIGH", "MEDIUM", "LOW"

WEIGHTS = {
    "delta": Decimal("0.6"),
    "history": Decimal("0.4"),
}

_RULES = ("rule_large_delta", "rule_repeat_offender")


def rule_large_delta(account_id: str, delta: Decimal) -> int:
    return 60 if abs(delta) > Decimal("1000") else 10


def rule_repeat_offender(account_id: str, delta: Decimal) -> int:
    # Look back at previous reconciliation breaks for this account.
    from scripts.reconcile import load_ledger  # circular import (scripts <-> analytics)

    history = _history_cache.get(account_id)
    if history is None:
        history = 0
    return min(40, history * 10)


_history_cache: dict[str, int] = {}


def score_account(account_id: str, delta: Decimal) -> int:
    total = 0
    for name in _RULES:
        rule = globals().get(name)  # rules are looked up dynamically
        total += rule(account_id, delta)
    return min(100, total)


def classify(score: int) -> str:
    if score >= 70:
        return HIGH
    if score >= 40:
        return MEDIUM
    return LOW


def score_portfolio(conn) -> dict[str, int]:
    cur = conn.cursor()
    cur.execute("SELECT L.ACCT_ID, L.OUTSTANDING - A.BALANCE FROM LOANS L JOIN ACCOUNTS A ON A.ACCT_ID = L.ACCT_ID")
    return {acct: score_account(acct, Decimal(str(gap))) for acct, gap in cur.fetchall()}


if __name__ == "__main__":
    import sqlite3

    print(score_portfolio(sqlite3.connect("unibank.db")))
