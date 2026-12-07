import random
from datetime import datetime, timedelta

from db import get_connection

HOSPITAL_ID = 1
SEED = 42

TARGETS = {
    "2026-09-18": 64,   # number of issue transactions
    "2026-09-19": 62,
}


def main():
    random.seed(SEED)

    conn = get_connection()
    cursor = conn.cursor()

    try:
        # ------------------------------------------------------
        # Idempotency check
        # ------------------------------------------------------
        cursor.execute(
            """
            SELECT
                CAST(TransactionTime AS DATE) AS [Date],
                COUNT(*) AS Cnt
            FROM dbo.MedicineTransactions
            WHERE HospitalID = ?
              AND TransactionTime >= '2026-09-18'
              AND TransactionTime <  '2026-09-20'
            GROUP BY CAST(TransactionTime AS DATE)
            """,
            HOSPITAL_ID,
        )

        existing = {
            str(row[0]): int(row[1])
            for row in cursor.fetchall()
        }

        if existing:
            print("Sep 18/19 already contain transactions:")
            for date, count in sorted(existing.items()):
                print(date, count)

            print("No rows inserted.")
            return

        # ------------------------------------------------------
        # Medicine issue history Sep 1-17.
        # Repeated appearances naturally make frequently-used
        # medicines more likely to be selected.
        # ------------------------------------------------------
        cursor.execute(
            """
            SELECT MedicineID, Quantity
            FROM dbo.MedicineTransactions
            WHERE HospitalID = ?
              AND TransactionType = 'Issued'
              AND TransactionTime >= '2026-09-01'
              AND TransactionTime <  '2026-09-18'
            """,
            HOSPITAL_ID,
        )

        history = cursor.fetchall()

        if not history:
            raise RuntimeError(
                "No Hospital 1 medicine issue history found."
            )

        medicine_samples = [
            int(row[0]) for row in history
        ]

        quantity_by_medicine = {}

        for row in history:
            medicine_id = int(row[0])
            quantity = int(row[1])

            quantity_by_medicine.setdefault(
                medicine_id, []
            ).append(quantity)

        # ------------------------------------------------------
        # Valid Hospital 1 patients
        # ------------------------------------------------------
        cursor.execute(
            """
            SELECT PatientID
            FROM dbo.Patients
            WHERE HospitalID = ?
            """,
            HOSPITAL_ID,
        )

        patient_ids = [
            int(row[0])
            for row in cursor.fetchall()
        ]

        if not patient_ids:
            raise RuntimeError(
                "No Hospital 1 patients found."
            )

        # ------------------------------------------------------
        # Existing performer IDs from Hospital 1 transactions.
        # This avoids assuming which staff/user table owns it.
        # ------------------------------------------------------
        cursor.execute(
            """
            SELECT DISTINCT PerformedBy
            FROM dbo.MedicineTransactions
            WHERE HospitalID = ?
              AND PerformedBy IS NOT NULL
            """,
            HOSPITAL_ID,
        )

        performer_ids = [
            int(row[0])
            for row in cursor.fetchall()
        ]

        if not performer_ids:
            raise RuntimeError(
                "No existing Hospital 1 PerformedBy values found."
            )

        rows = []

        for date_string, transaction_count in TARGETS.items():

            day = datetime.strptime(
                date_string,
                "%Y-%m-%d",
            )

            for _ in range(transaction_count):

                medicine_id = random.choice(
                    medicine_samples
                )

                historical_quantities = (
                    quantity_by_medicine[
                        medicine_id
                    ]
                )

                quantity = random.choice(
                    historical_quantities
                )

                # Random historical time during the day.
                seconds = random.randint(
                    6 * 3600,
                    (23 * 3600) + (59 * 60),
                )

                transaction_time = (
                    day + timedelta(seconds=seconds)
                )

                patient_id = random.choice(
                    patient_ids
                )

                performed_by = random.choice(
                    performer_ids
                )

                rows.append(
                    (
                        medicine_id,
                        quantity,
                        "Issued",
                        transaction_time,
                        patient_id,
                        performed_by,
                        HOSPITAL_ID,
                    )
                )

        # ------------------------------------------------------
        # Insert
        # ------------------------------------------------------
        cursor.executemany(
            """
            INSERT INTO dbo.MedicineTransactions
            (
                MedicineID,
                Quantity,
                TransactionType,
                TransactionTime,
                PatientID,
                PerformedBy,
                HospitalID
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            rows,
        )

        # ------------------------------------------------------
        # Verify BEFORE commit
        # ------------------------------------------------------
        cursor.execute(
            """
            SELECT
                CAST(TransactionTime AS DATE) AS [Date],
                COUNT(*) AS Transactions,
                COUNT(DISTINCT MedicineID) AS MedicinesIssued,
                SUM(Quantity) AS TotalIssued
            FROM dbo.MedicineTransactions
            WHERE HospitalID = ?
              AND TransactionType = 'Issued'
              AND TransactionTime >= '2026-09-18'
              AND TransactionTime <  '2026-09-20'
            GROUP BY CAST(TransactionTime AS DATE)
            ORDER BY [Date]
            """,
            HOSPITAL_ID,
        )

        verification = cursor.fetchall()

        if len(verification) != 2:
            raise RuntimeError(
                "Verification failed. Expected exactly two dates."
            )

        conn.commit()

        print()
        print("Medicine seed completed successfully.")
        print()

        for row in verification:
            print(
                row[0],
                "Transactions:",
                row[1],
                "Medicines:",
                row[2],
                "TotalIssued:",
                row[3],
            )

        print()
        print("Inserted rows:", len(rows))

    except Exception:
        conn.rollback()
        print("Transaction rolled back.")
        raise

    finally:
        cursor.close()
        conn.close()


if __name__ == "__main__":
    main()