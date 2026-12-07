from training_readiness import get_training_readiness
from model_paths import validate_hospital_id

from train_admission_model import train_admission_model
from train_icu_model import train_icu_model
from train_bed_model import train_bed_model
from train_medicine_model import train_medicine_model
from train_emergency_model import train_emergency_model


# ============================================================
# SUPPORTED MODELS
# ============================================================

TRAINERS = {
    "admission": train_admission_model,
    "icu": train_icu_model,
    "bed": train_bed_model,
    "medicine": train_medicine_model,
    "emergency": train_emergency_model,
}


# ============================================================
# TRAIN ONE MODEL
# ============================================================

def train_hospital_model(hospital_id, model_type):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    model_type = str(
        model_type
    ).strip().lower()


    # --------------------------------------------------------
    # Validate model type
    # --------------------------------------------------------

    if model_type not in TRAINERS:

        raise ValueError(
            f"Unsupported model type: {model_type}. "
            f"Supported models: {', '.join(TRAINERS.keys())}"
        )


    # --------------------------------------------------------
    # Check readiness BEFORE training
    # --------------------------------------------------------

    readiness = get_training_readiness(
        hospital_id
    )

    model_readiness = readiness[
        "models"
    ][model_type]

    current_status = model_readiness[
        "status"
    ]


    print()
    print("=" * 70)
    print("MEDITWIN TRAINING MANAGER")
    print("=" * 70)
    print(
        f"HospitalID     : {hospital_id}"
    )
    print(
        f"Model          : {model_type}"
    )
    print(
        f"Current status : {current_status}"
    )
    print(
        f"Available days : "
        f"{model_readiness['availableDays']}"
    )
    print(
        f"Required days  : "
        f"{model_readiness['requiredDays']}"
    )
    print("=" * 70)


    # --------------------------------------------------------
    # Already trained
    # --------------------------------------------------------

    # --------------------------------------------------------
    # Insufficient hospital-specific data
    # --------------------------------------------------------

    if model_readiness["availableDays"] < model_readiness["requiredDays"]:

        return {
            "success": False,
            "hospitalId": hospital_id,
            "model": model_type,
            "status": "INSUFFICIENT_DATA",
            "availableDays":
                model_readiness[
                    "availableDays"
                ],
            "requiredDays":
                model_readiness[
                    "requiredDays"
                ],
            "remainingDays":
                model_readiness[
                    "remainingDays"
                ],
            "message": (
                f"Training blocked. HospitalID {hospital_id} "
                f"has {model_readiness['availableDays']} usable days; "
                f"{model_readiness['requiredDays']} are required for "
                f"the {model_type} model."
            )
        }


    # --------------------------------------------------------
    # State check
    # --------------------------------------------------------

    if current_status not in {"READY_TO_TRAIN", "TRAINED"}:

        return {
            "success": False,
            "hospitalId": hospital_id,
            "model": model_type,
            "status": "TRAINING_BLOCKED",
            "message": (
                f"Training blocked because model "
                f"status is {current_status}."
            )
        }


    # --------------------------------------------------------
    # Start hospital-specific training
    # --------------------------------------------------------

    trainer = TRAINERS[
        model_type
    ]

    print()
    print(
        f"Starting {model_type} training "
        f"for HospitalID {hospital_id}..."
    )


    try:

        training_result = trainer(
            hospital_id
        )

    except Exception as e:

        print()
        print(
            f"Training failed for HospitalID "
            f"{hospital_id}: {e}"
        )

        return {
            "success": False,
            "hospitalId": hospital_id,
            "model": model_type,
            "status": "TRAINING_FAILED",
            "error": str(e)
        }


    # --------------------------------------------------------
    # Verify model after training
    # --------------------------------------------------------

    updated_readiness = (
        get_training_readiness(
            hospital_id
        )
    )

    updated_status = (
        updated_readiness[
            "models"
        ][model_type]
    )


    if not updated_status["trained"]:

        return {
            "success": False,
            "hospitalId": hospital_id,
            "model": model_type,
            "status": "TRAINING_FAILED",
            "message": (
                "Training function completed but "
                "no hospital-specific model was detected."
            ),
            "trainingResult":
                training_result
        }


    return {
        "success": True,
        "hospitalId": hospital_id,
        "model": model_type,
        "status": "TRAINED",
        "message": (
            f"{model_type} model successfully trained "
            f"for HospitalID {hospital_id}."
        ),
        "trainingResult":
            training_result
    }


# ============================================================
# TRAIN ALL ELIGIBLE MODELS
# ============================================================

def train_all_ready_models(
    hospital_id
):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    readiness = get_training_readiness(
        hospital_id
    )

    ready_models = readiness[
        "readyToTrain"
    ]


    if not ready_models:

        return {
            "success": True,
            "hospitalId": hospital_id,
            "trainedCount": 0,
            "models": [],
            "message": (
                "No models are currently ready "
                "for training."
            )
        }


    results = []


    for model_type in ready_models:

        result = train_hospital_model(
            hospital_id,
            model_type
        )

        results.append(
            result
        )


    successful = [
        result
        for result in results
        if result.get("success")
    ]


    return {
        "success":
            len(successful)
            == len(results),

        "hospitalId":
            hospital_id,

        "requestedCount":
            len(ready_models),

        "trainedCount":
            len(successful),

        "results":
            results
    }


# ============================================================
# LOCAL SAFETY TEST
# ============================================================

if __name__ == "__main__":

    import pprint

    # IMPORTANT:
    # Hospital 2 currently has no historical data.
    # Training MUST be blocked.

    pprint.pp(
        train_hospital_model(
            2,
            "admission"
        )
    )