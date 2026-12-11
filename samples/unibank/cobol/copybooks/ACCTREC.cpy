      *================================================================*
      * COPYBOOK : ACCTREC - ACCOUNT RECORD (HOST VARS FOR ACCOUNTS)    *
      * USED BY  : INTCALC, STMTGEN                                    *
      *================================================================*
       01  ACCT-REC.
           05  AR-ACCT-ID           PIC X(12).
           05  AR-CUST-ID           PIC X(10).
           05  AR-PRODUCT-CD        PIC X(04).
           05  AR-BALANCE           PIC S9(13)V99 COMP-3.
           05  AR-HOLD-AMT          PIC S9(13)V99 COMP-3.
           05  AR-STATUS            PIC X(01).
               88  AR-ACTIVE                       VALUE 'A'.
               88  AR-FROZEN                       VALUE 'F'.
               88  AR-CLOSED                       VALUE 'C'.
           05  AR-OPENED-DT         PIC X(10).
