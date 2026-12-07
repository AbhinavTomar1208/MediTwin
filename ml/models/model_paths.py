import os
import json


# ============================================================
# BASE DIRECTORIES
# ============================================================

BASE_DIR = os.path.dirname(
    os.path.abspath(__file__)
)

# Existing production model directory.
# DO NOT move the current Hospital 1 models yet.
LEGACY_MODEL_DIR = os.path.join(
    BASE_DIR,
    "models"
)


# ============================================================
# MODEL FILE DEFINITIONS
# ============================================================

MODEL_FILES = {

    "admission": {
        "model": "admission_demand_model.joblib",
        "metadata": "admission_demand_metadata.json"
    },

    "icu": {
        "model": "icu_occupancy_model.joblib",
        "metadata": "icu_occupancy_metadata.json"
    },

    "bed": {
        "model": "bed_utilization_model.joblib",
        "metadata": "bed_utilization_metadata.json"
    },

    "medicine": {
        "model": "medicine_demand_model.joblib",
        "metadata": "medicine_demand_metadata.json"
    },

    "emergency": {
        "model": "emergency_load_model.joblib",
        "metadata": "emergency_load_metadata.json"
    }
}

# Models below this score are not production quality and must not be published.
MINIMUM_R2 = 0.3
MAXIMUM_R2 = 0.9


# ============================================================
# HOSPITAL VALIDATION
# ============================================================

def validate_hospital_id(hospital_id):

    try:
        hospital_id = int(hospital_id)

    except (TypeError, ValueError):
        raise ValueError(
            "HospitalID must be a valid integer."
        )

    if hospital_id <= 0:
        raise ValueError(
            "HospitalID must be greater than 0."
        )

    return hospital_id


# ============================================================
# VALIDATE MODEL TYPE
# ============================================================

def validate_model_type(model_type):

    model_type = str(
        model_type
    ).lower().strip()

    if model_type not in MODEL_FILES:

        valid = ", ".join(
            MODEL_FILES.keys()
        )

        raise ValueError(
            f"Invalid model type '{model_type}'. "
            f"Valid model types: {valid}"
        )

    return model_type


# ============================================================
# HOSPITAL MODEL DIRECTORY
# ============================================================

def get_hospital_model_dir(
    hospital_id,
    create=False
):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    hospital_dir = os.path.join(
        LEGACY_MODEL_DIR,
        f"hospital_{hospital_id}"
    )

    if create:

        os.makedirs(
            hospital_dir,
            exist_ok=True
        )

    return hospital_dir


# ============================================================
# NEW HOSPITAL-SPECIFIC PATHS
# ============================================================

def get_hospital_model_path(
    hospital_id,
    model_type,
    create_dir=False
):

    model_type = validate_model_type(
        model_type
    )

    hospital_dir = (
        get_hospital_model_dir(
            hospital_id,
            create=create_dir
        )
    )

    return os.path.join(
        hospital_dir,
        MODEL_FILES[
            model_type
        ]["model"]
    )


def get_hospital_metadata_path(
    hospital_id,
    model_type,
    create_dir=False
):

    model_type = validate_model_type(
        model_type
    )

    hospital_dir = (
        get_hospital_model_dir(
            hospital_id,
            create=create_dir
        )
    )

    return os.path.join(
        hospital_dir,
        MODEL_FILES[
            model_type
        ]["metadata"]
    )


# ============================================================
# LEGACY HOSPITAL 1 PATHS
# ============================================================

def get_legacy_model_path(
    model_type
):

    model_type = validate_model_type(
        model_type
    )

    return os.path.join(
        LEGACY_MODEL_DIR,
        MODEL_FILES[
            model_type
        ]["model"]
    )


def get_legacy_metadata_path(
    model_type
):

    model_type = validate_model_type(
        model_type
    )

    return os.path.join(
        LEGACY_MODEL_DIR,
        MODEL_FILES[
            model_type
        ]["metadata"]
    )


# ============================================================
# RESOLVE MODEL PATH
# ============================================================

def resolve_model_path(
    hospital_id,
    model_type
):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    model_type = validate_model_type(
        model_type
    )


    # --------------------------------------------------------
    # First preference:
    # hospital-specific model
    # --------------------------------------------------------

    hospital_path = (
        get_hospital_model_path(
            hospital_id,
            model_type
        )
    )

    if os.path.exists(
        hospital_path
    ):

        return hospital_path


    # --------------------------------------------------------
    # Backward compatibility:
    # ONLY Hospital 1 may use existing production model.
    #
    # IMPORTANT:
    # Hospital 2, 3, ... can NEVER fall back to Hospital 1.
    # --------------------------------------------------------

    if hospital_id == 1:

        legacy_path = (
            get_legacy_model_path(
                model_type
            )
        )

        if os.path.exists(
            legacy_path
        ):

            return legacy_path


    # --------------------------------------------------------
    # No model available
    # --------------------------------------------------------

    raise FileNotFoundError(
        f"{model_type.capitalize()} model is not "
        f"trained for HospitalID {hospital_id}."
    )


# ============================================================
# RESOLVE METADATA PATH
# ============================================================

def resolve_metadata_path(
    hospital_id,
    model_type
):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    model_type = validate_model_type(
        model_type
    )


    # Hospital-specific metadata
    hospital_path = (
        get_hospital_metadata_path(
            hospital_id,
            model_type
        )
    )

    if os.path.exists(
        hospital_path
    ):

        return hospital_path


    # Legacy metadata is allowed ONLY for Hospital 1.
    if hospital_id == 1:

        legacy_path = (
            get_legacy_metadata_path(
                model_type
            )
        )

        if os.path.exists(
            legacy_path
        ):

            return legacy_path


    return None


# ============================================================
# MODEL EXISTS
# ============================================================

def model_exists(
    hospital_id,
    model_type
):

    try:

        resolve_model_path(
            hospital_id,
            model_type
        )

        return True

    except FileNotFoundError:

        return False


# ============================================================
# MODEL STATUS
# ============================================================

def get_model_status(
    hospital_id
):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    status = {}

    for model_type in MODEL_FILES:

        try:

            path = resolve_model_path(
                hospital_id,
                model_type
            )

            metadata = load_model_metadata(
                hospital_id,
                model_type
            )
            quality_passed = bool(
                metadata.get(
                    "quality_passed",
                    metadata.get("qualityPassed", False)
                )
            )

            # A persisted model is usable for inference even when its
            # validation score is below the publication threshold. Quality
            # remains visible to the UI as a warning instead of disabling
            # predictions altogether.
            status[
                model_type
            ] = {
                "trained": True,
                "qualityPassed": quality_passed,
                "path": path,
                "source": (
                    "hospital-specific"
                    if (
                        f"hospital_{hospital_id}"
                        in path
                    )
                    else "legacy"
                ),
                "metadata": metadata
            }

        except FileNotFoundError:

            status[
                model_type
            ] = {
                "trained": False,
                "path": None,
                "source": None
            }

    return status


def load_model_metadata(hospital_id, model_type):
    metadata_path = resolve_metadata_path(hospital_id, model_type)

    if metadata_path is None:
        return {}

    try:
        with open(metadata_path, "r", encoding="utf-8") as file:
            metadata = json.load(file)
    except (OSError, json.JSONDecodeError):
        return {}

    r2 = metadata.get("test_r2")

    return {
        "modelName": metadata.get("model_name"),
        "mae": metadata.get("test_mae"),
        "rmse": metadata.get("test_rmse"),
        "r2": r2,
        "cvR2": metadata.get("cv_r2"),
        "qualityThreshold": MINIMUM_R2,
        "qualityPassed": r2 is not None and float(r2) >= MINIMUM_R2
    }


# ============================================================
# TEST
# ============================================================

if __name__ == "__main__":

    print("=" * 70)
    print("MediTwin Hospital Model Path Test")
    print("=" * 70)

    print("\nHospital 1:")

    hospital1 = get_model_status(
        1
    )

    for name, info in hospital1.items():

        print(
            f"{name:12} "
            f"trained={info['trained']} "
            f"source={info['source']}"
        )


    print("\nHospital 2:")

    hospital2 = get_model_status(
        2
    )

    for name, info in hospital2.items():

        print(
            f"{name:12} "
            f"trained={info['trained']} "
            f"source={info['source']}"
        )