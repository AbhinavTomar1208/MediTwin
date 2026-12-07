import random
from datetime import datetime, timedelta

from db import get_connection


HOSPITAL_ID = 1
SEED = 20260922


def main():
    randomizer = random.Random(SEED)
    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute(
            """
            SELECT MAX(CAST(TransactionTime AS DATE))
            FROM dbo.MedicineTransactions
            WHERE HospitalID = ?
              AND TransactionType = 'Issued'
            """,
            HOSPITAL_ID,
        )
        latest_date = cursor.fetchone()[0]

        if latest_date is None:
            raise RuntimeError("No existing medicine issue history found.")

        cursor.execute(
            """
            SELECT DATEADD(DAY, -1, CAST(GETDATE() AS DATE))
            """
        )
        last_completed_date = cursor.fetchone()[0]

        if latest_date >= last_completed_date:
            print("Medicine data already covers every completed day.")
            return

        cursor.execute(
            """
            SELECT MedicineID, Quantity
            FROM dbo.MedicineTransactions
            WHERE HospitalID = ?
              AND TransactionType = 'Issued'
            """,
            HOSPITAL_ID,
        )
        history = cursor.fetchall()

        quantity_by_medicine = {}
        for medicine_id, quantity in history:
            quantity_by_medicine.setdefault(int(medicine_id), []).append(int(quantity))

        medicine_ids = list(quantity_by_medicine)

        cursor.execute(
            "SELECT PatientID FROM dbo.Patients WHERE HospitalID = ?",
            HOSPITAL_ID,
        )
        patient_ids = [int(row[0]) for row in cursor.fetchall()]

        cursor.execute(
            """
            SELECT DISTINCT PerformedBy
            FROM dbo.MedicineTransactions
            WHERE HospitalID = ?
              AND PerformedBy IS NOT NULL
            """,
            HOSPITAL_ID,
        )
        performer_ids = [int(row[0]) for row in cursor.fetchall()]

        if not medicine_ids or not patient_ids or not performer_ids:
            raise RuntimeError("Required medicine, patient, or staff history is missing.")

        cursor.execute(
            """
            SELECT COUNT(*)
            FROM dbo.MedicineTransactions
            WHERE HospitalID = ?
              AND TransactionType = 'Issued'
              AND TransactionTime >= DATEADD(DAY, -7, CAST(GETDATE() AS DATE))
              AND TransactionTime < CAST(GETDATE() AS DATE)
            """,
            HOSPITAL_ID,
        )
        recent_count = int(cursor.fetchone()[0])
        daily_target = max(1, round(recent_count / 7))

        rows = []
        current_date = latest_date + timedelta(days=1)
        while current_date <= last_completed_date:
            for _ in range(daily_target):
                medicine_id = randomizer.choice(medicine_ids)
                transaction_time = datetime.combine(
                    current_date,
                    datetime.min.time(),
                ) + timedelta(seconds=randomizer.randint(6 * 3600, 23 * 3600 + 59 * 60))
                rows.append(
                    (
                        medicine_id,
                        randomizer.choice(quantity_by_medicine[medicine_id]),
                        "Issued",
                        transaction_time,
                        randomizer.choice(patient_ids),
                        randomizer.choice(performer_ids),
                        HOSPITAL_ID,
                    )
                )
            current_date += timedelta(days=1)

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
        connection.commit()
        print(f"Inserted {len(rows)} medicine transactions through {last_completed_date}.")

    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()


if __name__ == "__main__":
    main()