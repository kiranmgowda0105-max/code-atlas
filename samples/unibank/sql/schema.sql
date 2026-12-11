-- =====================================================================
-- UniBank Core - DB2 schema (shared by Java online services, COBOL
-- nightly batch and Python reconciliation scripts)
-- =====================================================================

CREATE TABLE ACCOUNTS (
    ACCT_ID         CHAR(12)        NOT NULL PRIMARY KEY,
    CUST_ID         CHAR(10)        NOT NULL,
    PRODUCT_CD      CHAR(4)         NOT NULL,
    BALANCE         DECIMAL(15,2)   NOT NULL DEFAULT 0,
    HOLD_AMT        DECIMAL(15,2)   NOT NULL DEFAULT 0,
    STATUS          CHAR(1)         NOT NULL DEFAULT 'A',
    OPENED_DT       DATE            NOT NULL,
    LAST_UPD_TS     TIMESTAMP
);

CREATE TABLE LOANS (
    LOAN_ID         CHAR(12)        NOT NULL PRIMARY KEY,
    ACCT_ID         CHAR(12)        NOT NULL REFERENCES ACCOUNTS (ACCT_ID),
    PRODUCT_CD      CHAR(4)         NOT NULL,
    PRINCIPAL       DECIMAL(15,2)   NOT NULL,
    OUTSTANDING     DECIMAL(15,2)   NOT NULL,
    ACCRUED_INT     DECIMAL(15,2)   NOT NULL DEFAULT 0,   -- written by Java AND COBOL
    TENURE_MM       SMALLINT        NOT NULL,
    STATUS          CHAR(1)         NOT NULL DEFAULT 'P',
    DISBURSED_DT    DATE,
    LAST_ACCRUAL_DT DATE
);

CREATE TABLE TRANSACTIONS (
    TXN_ID          BIGINT          NOT NULL GENERATED ALWAYS AS IDENTITY,
    ACCT_ID         CHAR(12)        NOT NULL REFERENCES ACCOUNTS (ACCT_ID),
    TXN_TYPE        CHAR(3)         NOT NULL,             -- DR, CR, INT, FEE
    AMOUNT          DECIMAL(15,2)   NOT NULL,
    CHANNEL         VARCHAR(10)     NOT NULL,
    REF             VARCHAR(20),
    POSTED_TS       TIMESTAMP       NOT NULL,
    PRIMARY KEY (TXN_ID)
);

CREATE TABLE RATES (
    PRODUCT_CD      CHAR(4)         NOT NULL,
    TENURE_BAND     CHAR(2)         NOT NULL,
    ANNUAL_RATE     DECIMAL(7,4)    NOT NULL,
    EFFECTIVE_DT    DATE            NOT NULL,
    PRIMARY KEY (PRODUCT_CD, TENURE_BAND, EFFECTIVE_DT)
);

CREATE INDEX IX_TXN_ACCT_TS ON TRANSACTIONS (ACCT_ID, POSTED_TS);
CREATE INDEX IX_LOANS_STATUS ON LOANS (STATUS, ACCT_ID);
