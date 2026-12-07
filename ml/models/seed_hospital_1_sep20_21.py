import random
from datetime import datetime, timedelta

from db import get_connection


HOSPITAL_ID = 1
SEED = 20260921

TARGETS = {
    "2026-09-20": {
        "admissions": 27,
        "emergency_visits": 30,
    },
    "2026-09-21": {
        "admissions": 27,
        "emergency_visits": 30,
    },
}


def day_range(date_string):
    start = datetime.strptime(date_string, "%Y-%m-%d")
    return start, start + timedelta(days=1)


def existing_count(cursor, table, time_column, date_string):
    start, end = day_range(date_string)
    cursor.execute(
        f"""
        SELECT COUNT(*)
        FROM dbo.{table}
        WHERE HospitalID = ?
          AND {time_column} >= ?
          AND {time_column} < ?
        """,
        HOSPITAL_ID,
        start,
        end,
    )
    return int(cursor.fetchone()[0])


def random_time(day, randomizer):
    seconds = randomizer.randint(6 * 3600, (23 * 3600) + (59 * 60))
    return day + timedelta(seconds=seconds)


def main():
    randomizer = random.Random(SEED)
    conn = get_connection()
    cursor = conn.cursor()

    try:
        for date_string, target in TARGETS.items():
            admission_count = existing_count(
                cursor,
                "Admissions",
                "AdmissionTime",
                date_string,
            )
            emergency_count = existing_count(
                cursor,
                "EmergencyVisits",
                "ArrivalTime",
                date_string,
            )

            if admission_count not in (0, target["admissions"]):
                raise RuntimeError(
                    f"Hospital 1 already has {admission_count} admissions "
                    f"on {date_string}; expected 0 or "
                    f"{target['admissions']}."
                )

            if emergency_count not in (0, target["emergency_visits"]):
                raise RuntimeError(
                    f"Hospital 1 already has {emergency_count} emergency "
                    f"visits on {date_string}; expected 0 or "
                    f"{target['emergency_visits']}."
                )

        cursor.execute(
            "SELECT PatientID FROM dbo.Patients WHERE HospitalID = ?",
            HOSPITAL_ID,
        )
        patient_ids = [int(row[0]) for row in cursor.fetchall()]

        if not patient_ids:
            raise RuntimeError("No Hospital 1 patients found.")

        admission_rows = []
        emergency_rows = []

        for date_string, target in TARGETS.items():
            day, _ = day_range(date_string)

            if existing_count(cursor, "Admissions", "AdmissionTime", date_string) == 0:
                for _ in range(target["admissions"]):
                    admission_time = random_time(day, randomizer)
                    admission_rows.append(
                        (
                            randomizer.choice(patient_ids),
                            admission_time,
                            "Admitted",
                            admission_time,
                            HOSPITAL_ID,
                        )
                    )

            if existing_count(cursor, "EmergencyVisits", "ArrivalTime", date_string) == 0:
                for _ in range(target["emergency_visits"]):
                    arrival_time = random_time(day, randomizer)
                    emergency_rows.append(
                        (
                            randomizer.choice(patient_ids),
                            arrival_time,
                            randomizer.choice((1, 2, 3)),
                            randomizer.choice(("Critical", "High", "Moderate")),
                            "Open",
                            arrival_time,
                            HOSPITAL_ID,
                        )
                    )

        if admission_rows:
            cursor.executemany(
                """
                INSERT INTO dbo.Admissions
                (
                    PatientID,
                    AdmissionTime,
                    Status,
                    CreatedAt,
                    HospitalID
                )
                VALUES (?, ?, ?, ?, ?)
                """,
                admission_rows,
            )

        if emergency_rows:
            cursor.executemany(
                """
                INSERT INTO dbo.EmergencyVisits
                (
                    PatientID,
                    ArrivalTime,
                    TriageLevel,
                    Severity,
                    Status,
                    CreatedAt,
                    HospitalID
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                emergency_rows,
            )

        conn.commit()

        print("Hospital 1 September 20-21 seed completed.")
        print("Admissions inserted:", len(admission_rows))
        print("Emergency visits inserted:", len(emergency_rows))

    except Exception:
        conn.rollback()
        raise

    finally:
        cursor.close()
        conn.close()


if __name__ == "__main__":
    main()