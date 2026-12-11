from decimal import Decimal

from analytics.risk_score import classify, score_account
from scripts.reconcile import Break


def test_break_delta():
    b = Break("A1", Decimal("10.00"), Decimal("7.50"))
    assert b.delta == Decimal("2.50")


def test_classify_thresholds():
    assert classify(score_account("A1", Decimal("5000"))) in {"HIGH", "MEDIUM"}
    assert classify(10) == "LOW"
