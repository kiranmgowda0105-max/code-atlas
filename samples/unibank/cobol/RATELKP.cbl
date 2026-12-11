      *================================================================*
      * PROGRAM   : RATELKP                                            *
      * PURPOSE   : RETURN THE ANNUAL RATE FOR A PRODUCT/TENURE FROM   *
      *             THE RATES TABLE. CALLED BY INTCALC.                *
      *================================================================*
       IDENTIFICATION DIVISION.
       PROGRAM-ID. RATELKP.

       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01  WS-BAND                  PIC X(04).
           EXEC SQL INCLUDE SQLCA END-EXEC.

       LINKAGE SECTION.
       01  LK-RATE-PARMS.
           05  LK-PRODUCT-CD        PIC X(04).
           05  LK-TENURE-MM         PIC 9(03).
           05  LK-RATE              PIC S9(3)V9(4) COMP-3.
           05  LK-RETURN-CD         PIC 9(02).

       PROCEDURE DIVISION USING LK-RATE-PARMS.
       0000-MAIN.
           MOVE ZERO TO LK-RETURN-CD
           PERFORM 1000-DERIVE-BAND
           PERFORM 2000-READ-RATE
           GOBACK.

       1000-DERIVE-BAND.
           EVALUATE TRUE
               WHEN LK-TENURE-MM > 240
                   MOVE 'XL' TO WS-BAND
               WHEN LK-TENURE-MM > 120
                   MOVE 'L'  TO WS-BAND
               WHEN LK-TENURE-MM > 60
                   MOVE 'M'  TO WS-BAND
               WHEN OTHER
                   MOVE 'S'  TO WS-BAND
           END-EVALUATE.

       2000-READ-RATE.
           EXEC SQL
               SELECT ANNUAL_RATE
                 INTO :LK-RATE
                 FROM RATES
                WHERE PRODUCT_CD  = :LK-PRODUCT-CD
                  AND TENURE_BAND = :WS-BAND
                  AND EFFECTIVE_DT <= CURRENT DATE
                ORDER BY EFFECTIVE_DT DESC
                FETCH FIRST 1 ROW ONLY
           END-EXEC
           IF SQLCODE NOT = 0
               MOVE 12 TO LK-RETURN-CD
           END-IF.
