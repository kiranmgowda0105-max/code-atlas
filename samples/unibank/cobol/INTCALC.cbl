      *================================================================*
      * PROGRAM   : INTCALC                                            *
      * SYSTEM    : UNIBANK CORE - NIGHTLY BATCH (JOB UBNITE01 STEP 3) *
      * PURPOSE   : ACCRUE DAILY INTEREST ON ALL ACTIVE LOANS, POST    *
      *             INTEREST TRANSACTIONS AND UPDATE ACCOUNT BALANCES. *
      * NOTE      : LOANS.ACCRUED_INT IS ALSO WRITTEN ONLINE BY        *
      *             LoanService.calcInterest (JAVA). KEEP IN SYNC.     *
      *================================================================*
       IDENTIFICATION DIVISION.
       PROGRAM-ID. INTCALC.
       AUTHOR. UNIBANK-CORE-TEAM.
       DATE-WRITTEN. 1994-03-11.

       ENVIRONMENT DIVISION.
       CONFIGURATION SECTION.
       SOURCE-COMPUTER. IBM-Z15.

       DATA DIVISION.
       WORKING-STORAGE SECTION.
           COPY ACCTREC.
           COPY LOANREC.

       01  WS-FLAGS.
           05  WS-EOF-SW            PIC X(01)     VALUE 'N'.
               88  WS-EOF                         VALUE 'Y'.
       01  WS-COUNTERS.
           05  WS-LOANS-READ        PIC 9(09) COMP VALUE ZERO.
           05  WS-LOANS-POSTED      PIC 9(09) COMP VALUE ZERO.
           05  WS-ERRORS            PIC 9(09) COMP VALUE ZERO.
       01  WS-CALC.
           05  WS-ANNUAL-RATE       PIC S9(3)V9(4) COMP-3.
           05  WS-DAILY-INT         PIC S9(13)V99  COMP-3.
           05  WS-RUN-DATE          PIC X(10).
       01  WS-RATE-PARMS.
           05  RP-PRODUCT-CD        PIC X(04).
           05  RP-TENURE-MM         PIC 9(03).
           05  RP-RATE              PIC S9(3)V9(4) COMP-3.
           05  RP-RETURN-CD         PIC 9(02).

           EXEC SQL INCLUDE SQLCA END-EXEC.

           EXEC SQL
               DECLARE LOAN-CSR CURSOR WITH HOLD FOR
                   SELECT LOAN_ID, ACCT_ID, PRODUCT_CD, OUTSTANDING,
                          TENURE_MM, ACCRUED_INT, LAST_ACCRUAL_DT
                     FROM LOANS
                    WHERE STATUS = 'A'
                    ORDER BY ACCT_ID
           END-EXEC.

       PROCEDURE DIVISION.
       0000-MAIN.
           PERFORM 1000-INITIALIZE
           PERFORM 2000-PROCESS-LOANS UNTIL WS-EOF
           PERFORM 8000-FINALIZE
           STOP RUN.

       1000-INITIALIZE.
           ACCEPT WS-RUN-DATE FROM DATE YYYYMMDD
           EXEC SQL
               OPEN LOAN-CSR
           END-EXEC
           IF SQLCODE NOT = 0
               PERFORM 9999-ABEND
           END-IF
           PERFORM 2100-FETCH-LOAN.

       2000-PROCESS-LOANS.
           ADD 1 TO WS-LOANS-READ
           PERFORM 3000-LOOKUP-RATE
           PERFORM 4000-ACCRUE-INTEREST
           IF WS-DAILY-INT > ZERO
               PERFORM 5000-POST-INTEREST
           END-IF
           PERFORM 2100-FETCH-LOAN.

       2100-FETCH-LOAN.
           EXEC SQL
               FETCH LOAN-CSR
                INTO :LR-LOAN-ID, :LR-ACCT-ID, :LR-PRODUCT-CD,
                     :LR-OUTSTANDING, :LR-TENURE-MM, :LR-ACCRUED-INT,
                     :LR-LAST-ACCRUAL-DT
           END-EXEC
           EVALUATE SQLCODE
               WHEN 0
                   CONTINUE
               WHEN 100
                   SET WS-EOF TO TRUE
               WHEN OTHER
                   PERFORM 9999-ABEND
           END-EVALUATE.

       3000-LOOKUP-RATE.
           MOVE LR-PRODUCT-CD TO RP-PRODUCT-CD
           MOVE LR-TENURE-MM  TO RP-TENURE-MM
           CALL 'RATELKP' USING WS-RATE-PARMS
           IF RP-RETURN-CD NOT = 0
               ADD 1 TO WS-ERRORS
               MOVE 11.5000 TO RP-RATE
           END-IF
           MOVE RP-RATE TO WS-ANNUAL-RATE.

       4000-ACCRUE-INTEREST.
      *    SAME FORMULA AS LoanService.calcInterest - DO NOT DIVERGE
           COMPUTE WS-DAILY-INT ROUNDED =
               LR-OUTSTANDING * (WS-ANNUAL-RATE / 100) / 365
           EXEC SQL
               UPDATE LOANS
                  SET ACCRUED_INT     = ACCRUED_INT + :WS-DAILY-INT,
                      LAST_ACCRUAL_DT = :WS-RUN-DATE
                WHERE LOAN_ID = :LR-LOAN-ID
           END-EXEC.

       5000-POST-INTEREST.
           EXEC SQL
               INSERT INTO TRANSACTIONS
                      (ACCT_ID, TXN_TYPE, AMOUNT, CHANNEL, REF, POSTED_TS)
               VALUES (:LR-ACCT-ID, 'INT', :WS-DAILY-INT, 'BATCH',
                       :LR-LOAN-ID, CURRENT TIMESTAMP)
           END-EXEC
           EXEC SQL
               UPDATE ACCOUNTS
                  SET BALANCE = BALANCE - :WS-DAILY-INT
                WHERE ACCT_ID = :LR-ACCT-ID
           END-EXEC
           IF SQLCODE = 0
               ADD 1 TO WS-LOANS-POSTED
           ELSE
               ADD 1 TO WS-ERRORS
           END-IF.

       8000-FINALIZE.
           EXEC SQL
               CLOSE LOAN-CSR
           END-EXEC
           EXEC SQL COMMIT END-EXEC
           DISPLAY 'INTCALC LOANS READ   : ' WS-LOANS-READ
           DISPLAY 'INTCALC LOANS POSTED : ' WS-LOANS-POSTED
           DISPLAY 'INTCALC ERRORS       : ' WS-ERRORS.

       9999-ABEND.
           DISPLAY 'INTCALC ABEND SQLCODE=' SQLCODE
           EXEC SQL ROLLBACK END-EXEC
           MOVE 16 TO RETURN-CODE
           STOP RUN.
