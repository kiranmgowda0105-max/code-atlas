      *================================================================*
      * PROGRAM   : STMTGEN                                            *
      * SYSTEM    : UNIBANK CORE - NIGHTLY BATCH (JOB UBNITE01 STEP 5) *
      * PURPOSE   : GENERATE MONTHLY CUSTOMER STATEMENTS FROM          *
      *             ACCOUNTS + TRANSACTIONS (INCLUDING INT POSTINGS    *
      *             CREATED BY INTCALC).                               *
      *================================================================*
       IDENTIFICATION DIVISION.
       PROGRAM-ID. STMTGEN.

       ENVIRONMENT DIVISION.
       INPUT-OUTPUT SECTION.
       FILE-CONTROL.
           SELECT STMT-FILE ASSIGN TO STMTOUT
               ORGANIZATION IS SEQUENTIAL.

       DATA DIVISION.
       FILE SECTION.
       FD  STMT-FILE.
       01  STMT-LINE                PIC X(132).

       WORKING-STORAGE SECTION.
           COPY ACCTREC.

       01  WS-EOF-ACCT              PIC X VALUE 'N'.
       01  WS-EOF-TXN               PIC X VALUE 'N'.
       01  WS-FORMATTER             PIC X(08) VALUE 'FMTPDF01'.
       01  WS-TXN.
           05  WS-TXN-TYPE          PIC X(03).
           05  WS-TXN-AMOUNT        PIC S9(13)V99 COMP-3.
           05  WS-TXN-REF           PIC X(20).
           05  WS-TXN-TS            PIC X(26).
       01  WS-TOTALS.
           05  WS-TOT-CR            PIC S9(13)V99 COMP-3 VALUE 0.
           05  WS-TOT-DR            PIC S9(13)V99 COMP-3 VALUE 0.
           05  WS-TOT-INT           PIC S9(13)V99 COMP-3 VALUE 0.

           EXEC SQL INCLUDE SQLCA END-EXEC.

           EXEC SQL
               DECLARE ACCT-CSR CURSOR FOR
                   SELECT ACCT_ID, CUST_ID, PRODUCT_CD, BALANCE
                     FROM ACCOUNTS
                    WHERE STATUS <> 'C'
           END-EXEC.

           EXEC SQL
               DECLARE TXN-CSR CURSOR FOR
                   SELECT TXN_TYPE, AMOUNT, REF, POSTED_TS
                     FROM TRANSACTIONS
                    WHERE ACCT_ID = :AR-ACCT-ID
                      AND POSTED_TS >= CURRENT DATE - 1 MONTH
                    ORDER BY POSTED_TS
           END-EXEC.

       PROCEDURE DIVISION.
       0000-MAIN.
           OPEN OUTPUT STMT-FILE
           EXEC SQL OPEN ACCT-CSR END-EXEC
           PERFORM 1000-NEXT-ACCOUNT
           PERFORM 2000-BUILD-STATEMENT UNTIL WS-EOF-ACCT = 'Y'
           EXEC SQL CLOSE ACCT-CSR END-EXEC
           CLOSE STMT-FILE
           STOP RUN.

       1000-NEXT-ACCOUNT.
           EXEC SQL
               FETCH ACCT-CSR
                INTO :AR-ACCT-ID, :AR-CUST-ID, :AR-PRODUCT-CD, :AR-BALANCE
           END-EXEC
           IF SQLCODE = 100
               MOVE 'Y' TO WS-EOF-ACCT
           END-IF.

       2000-BUILD-STATEMENT.
           INITIALIZE WS-TOTALS
           PERFORM 2100-WRITE-HEADER
           MOVE 'N' TO WS-EOF-TXN
           EXEC SQL OPEN TXN-CSR END-EXEC
           PERFORM 3000-READ-TRANSACTIONS UNTIL WS-EOF-TXN = 'Y'
           EXEC SQL CLOSE TXN-CSR END-EXEC
           PERFORM 4000-WRITE-SUMMARY
           PERFORM 1000-NEXT-ACCOUNT.

       2100-WRITE-HEADER.
           MOVE SPACES TO STMT-LINE
           STRING 'UNIBANK STATEMENT  ACCOUNT: ' AR-ACCT-ID
                  '  CUSTOMER: ' AR-CUST-ID
                  DELIMITED BY SIZE INTO STMT-LINE
           WRITE STMT-LINE.

       3000-READ-TRANSACTIONS.
           EXEC SQL
               FETCH TXN-CSR
                INTO :WS-TXN-TYPE, :WS-TXN-AMOUNT, :WS-TXN-REF, :WS-TXN-TS
           END-EXEC
           IF SQLCODE = 100
               MOVE 'Y' TO WS-EOF-TXN
           ELSE
               EVALUATE WS-TXN-TYPE
                   WHEN 'CR'  ADD WS-TXN-AMOUNT TO WS-TOT-CR
                   WHEN 'DR'  ADD WS-TXN-AMOUNT TO WS-TOT-DR
                   WHEN 'INT' ADD WS-TXN-AMOUNT TO WS-TOT-INT
               END-EVALUATE
               PERFORM 3100-WRITE-DETAIL
           END-IF.

       3100-WRITE-DETAIL.
           MOVE SPACES TO STMT-LINE
           STRING WS-TXN-TS(1:10) '  ' WS-TXN-TYPE '  ' WS-TXN-REF
                  DELIMITED BY SIZE INTO STMT-LINE
           WRITE STMT-LINE.

       4000-WRITE-SUMMARY.
      *    FORMATTER MODULE NAME IS RESOLVED AT RUNTIME (DYNAMIC CALL)
           CALL WS-FORMATTER USING WS-TOTALS STMT-LINE
           WRITE STMT-LINE.
