from model_paths import (
    validate_hospital_id,
    get_model_status
)

from features import build_daily_dataset
from icu_features import build_icu_features
from bed_features import build_bed_features
from medicine_features import build_medicine_features
from emergency_features import build_emergency_features


# ============================================================
# MINIMUM TRAINING REQUIREMENTS
# ============================================================

MINIMUM_REQUIREMENTS = {
    "admission": 15,
    "icu": 15,
    "bed": 15,
    "medicine": 15,
    "emergency": 15
}


# ============================================================
# SAFE ROW COUNT
# ============================================================

def _count_rows(builder, hospital_id):

    try:

        df = builder(hospital_id)

        if df is None or df.empty:
            return 0

        return len(df)

    except Exception as e:

        print(
            f"Readiness check failed for "
            f"HospitalID {hospital_id}: {e}"
        )

        return 0


# ============================================================
# MEDICINE UNIQUE-DAY COUNT
# ============================================================

def _count_medicine_days(hospital_id):

    try:

        df = build_medicine_features(
            hospital_id
        )

        if df is None or df.empty:
            return 0

        if "Date" not in df.columns:
            return 0

        return int(
            df["Date"].nunique()
        )

    except Exception as e:

        print(
            f"Medicine readiness check failed "
            f"for HospitalID {hospital_id}: {e}"
        )

        return 0


# ============================================================
# TRAINING READINESS
# ============================================================

def get_training_readiness(
    hospital_id
):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    model_status = get_model_status(
        hospital_id
    )


    available = {

        "admission":
            _count_rows(
                build_daily_dataset,
                hospital_id
            ),

        "icu":
            _count_rows(
                build_icu_features,
                hospital_id
            ),

        "bed":
            _count_rows(
                build_bed_features,
                hospital_id
            ),

        "medicine":
            _count_medicine_days(
                hospital_id
            ),

        "emergency":
            _count_rows(
                build_emergency_features,
                hospital_id
            )
    }


    result = {}


    for model_type, required in (
        MINIMUM_REQUIREMENTS.items()
    ):

        status = model_status.get(
            model_type,
            {}
        )

        trained = bool(
            status.get(
                "trained",
                False
            )
        )

        available_count = int(
            available.get(
                model_type,
                0
            )
        )


        if trained:

            readiness_status = (
                "TRAINED"
            )

        elif available_count >= required:

            readiness_status = (
                "READY_TO_TRAIN"
            )

        else:

            readiness_status = (
                "INSUFFICIENT_DATA"
            )


        result[model_type] = {

            "trained":
                trained,

            "status":
                readiness_status,

            "availableDays":
                available_count,

            "requiredDays":
                required,

            "remainingDays":
                max(
                    0,
                    required -
                    available_count
                )
        }


    ready_to_train = [
        model_type
        for model_type, status
        in result.items()
        if status["status"]
        == "READY_TO_TRAIN"
    ]


    return {

        "hospitalId":
            hospital_id,

        "models":
            result,

        "readyToTrain":
            ready_to_train,

        "readyToTrainCount":
            len(
                ready_to_train
            )
    }


# ============================================================
# LOCAL TEST
# ============================================================

if __name__ == "__main__":

    import pprint

    TEST_HOSPITAL_ID = 2

    pprint.pp(
        get_training_readiness(
            TEST_HOSPITAL_ID
        )
    )