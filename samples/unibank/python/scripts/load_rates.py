"""
Loads the quarterly rate grid published by Treasury (CSV) into RATES.
RATELKP (COBOL) reads this table; the Java RateTable is a stale copy.
"""
import csv
import sys


def parse_grid(path: str) -> list[tuple]:
    rows = []
    with open(path) as fh:
        for rec in csv.DictReader(fh):
            rows.append((rec["product"], rec["band"], rec["rate"], rec["effective"]))
    return rows


def load(conn, rows: list[tuple]) -> int:
    cur = conn.cursor()
    cur.executemany(
        "INSERT INTO RATES (PRODUCT_CD, TENURE_BAND, ANNUAL_RATE, EFFECTIVE_DT) VALUES (?, ?, ?, ?)",
        rows,
    )
    conn.commit()
    return len(rows)


if __name__ == "__main__":
    import sqlite3

    print(load(sqlite3.connect("unibank.db"), parse_grid(sys.argv[1])))
