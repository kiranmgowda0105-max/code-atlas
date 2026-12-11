# UniBank Core (sample)

A small but realistic mixed-language core-banking system used to demo CodeAtlas.

| Layer | Tech | Path |
|---|---|---|
| Online services | Java 17 / Spring Boot | `src/main/java/com/unibank` |
| Nightly batch (job UBNITE01) | IBM Enterprise COBOL + DB2 | `cobol/` |
| Reconciliation & analytics | Python 3 | `python/` |
| Shared schema | DB2 SQL | `sql/schema.sql` |

Known issues (deliberate, for the demo):
- `AccountService` <-> `FraudCheckService` circular dependency.
- `scripts.reconcile` <-> `analytics.risk_score` circular import.
- `LegacyReportUtil.exportFixedWidth` is dead code.
- `LOANS.ACCRUED_INT` is written by both `LoanService.calcInterest` (Java) and `INTCALC` (COBOL).
- `RateTable` (Java) duplicates the RATES table read by `RATELKP` (COBOL).
