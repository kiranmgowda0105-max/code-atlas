      *================================================================*
      * COPYBOOK : LOANREC - LOAN RECORD (HOST VARS FOR LOANS)          *
      * USED BY  : INTCALC                                             *
      *================================================================*
       01  LOAN-REC.
           05  LR-LOAN-ID           PIC X(12).
           05  LR-ACCT-ID           PIC X(12).
           05  LR-PRODUCT-CD        PIC X(04).
           05  LR-PRINCIPAL         PIC S9(13)V99 COMP-3.
           05  LR-OUTSTANDING       PIC S9(13)V99 COMP-3.
           05  LR-ACCRUED-INT       PIC S9(13)V99 COMP-3.
           05  LR-TENURE-MM         PIC 9(03).
           05  LR-STATUS            PIC X(01).
           05  LR-LAST-ACCRUAL-DT   PIC X(10).
