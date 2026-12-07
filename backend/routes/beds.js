const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// VALID BED STATUSES
// =====================================================

const VALID_STATUSES = [
    "available",
    "occupied",
    "cleaning",
    "maintenance"
];


// =====================================================
// GET ALL BEDS
// GET /api/beds
// =====================================================

router.get("/", async (req, res) => {

    try {

        const hospitalId = req.user.hospitalId;

        const pool = await poolPromise;

        const result = await pool
            .request()
            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )
            .query(`
                SELECT
                    b.BedID,
                    b.BedNumber,
                    b.DepartmentID,
                    d.DepartmentName,
                    b.BedType,
                    b.Status,
                    b.PatientID,

                    CASE
                        WHEN p.PatientID IS NOT NULL
                        THEN CONCAT(
                            p.FirstName,
                            ' ',
                            p.LastName
                        )
                        ELSE NULL
                    END AS PatientName,

                    b.OccupiedSince,
                    b.UpdatedAt

                FROM dbo.Beds b

                LEFT JOIN dbo.Departments d
                    ON b.DepartmentID = d.DepartmentID
                   AND d.HospitalID = @HospitalID

                LEFT JOIN dbo.Patients p
                    ON b.PatientID = p.PatientID
                   AND p.HospitalID = @HospitalID

                WHERE b.HospitalID = @HospitalID

                ORDER BY b.BedID DESC
            `);


        res.json({
            success: true,
            count: result.recordset.length,
            beds: result.recordset
        });

    } catch (error) {

        console.error(
            "Error fetching beds:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Unable to fetch beds",
            error: error.message
        });
    }
});


// =====================================================
// GET BED BY ID
// GET /api/beds/:id
// =====================================================

router.get("/:id", async (req, res) => {

    try {

        const bedID = parseInt(req.params.id);
        const hospitalId = req.user.hospitalId;


        if (isNaN(bedID)) {

            return res.status(400).json({
                success: false,
                message: "Invalid bed ID"
            });
        }


        const pool = await poolPromise;


        const result = await pool
            .request()

            .input(
                "BedID",
                sql.Int,
                bedID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                SELECT
                    b.BedID,
                    b.BedNumber,
                    b.DepartmentID,
                    d.DepartmentName,
                    b.BedType,
                    b.Status,
                    b.PatientID,

                    CASE
                        WHEN p.PatientID IS NOT NULL
                        THEN CONCAT(
                            p.FirstName,
                            ' ',
                            p.LastName
                        )
                        ELSE NULL
                    END AS PatientName,

                    b.OccupiedSince,
                    b.UpdatedAt

                FROM dbo.Beds b

                LEFT JOIN dbo.Departments d
                    ON b.DepartmentID = d.DepartmentID
                   AND d.HospitalID = @HospitalID

                LEFT JOIN dbo.Patients p
                    ON b.PatientID = p.PatientID
                   AND p.HospitalID = @HospitalID

                WHERE b.BedID = @BedID
                  AND b.HospitalID = @HospitalID
            `);


        if (result.recordset.length === 0) {

            return res.status(404).json({
                success: false,
                message: "Bed not found"
            });
        }


        res.json({
            success: true,
            bed: result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error fetching bed:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Unable to fetch bed",
            error: error.message
        });
    }
});


// =====================================================
// ADD NEW BED
// POST /api/beds
// =====================================================

router.post("/", async (req, res) => {

    try {

        const hospitalId = req.user.hospitalId;


        const {
            BedNumber,
            DepartmentID,
            BedType,
            Status,
            PatientID
        } = req.body;


        // =================================================
        // REQUIRED FIELDS
        // =================================================

        if (
            !BedNumber ||
            !String(BedNumber).trim()
        ) {

            return res.status(400).json({
                success: false,
                message: "BedNumber is required"
            });
        }


        if (
            DepartmentID === undefined ||
            DepartmentID === null ||
            DepartmentID === ""
        ) {

            return res.status(400).json({
                success: false,
                message: "DepartmentID is required"
            });
        }


        if (
            !Status ||
            !String(Status).trim()
        ) {

            return res.status(400).json({
                success: false,
                message: "Status is required"
            });
        }


        const cleanBedNumber =
            String(BedNumber).trim();

        const cleanStatus =
            String(Status).trim();

        const departmentID =
            parseInt(DepartmentID);


        if (isNaN(departmentID)) {

            return res.status(400).json({
                success: false,
                message:
                    "DepartmentID must be a valid integer"
            });
        }


        // =================================================
        // STATUS VALIDATION
        // =================================================

        if (
            !VALID_STATUSES.includes(
                cleanStatus.toLowerCase()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Status must be Available, Occupied, Cleaning or Maintenance"
            });
        }


        const pool = await poolPromise;


        // =================================================
        // CHECK DEPARTMENT BELONGS TO THIS HOSPITAL
        // =================================================

        const department = await pool
            .request()

            .input(
                "DepartmentID",
                sql.Int,
                departmentID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                SELECT DepartmentID

                FROM dbo.Departments

                WHERE DepartmentID = @DepartmentID
                  AND HospitalID = @HospitalID
            `);


        if (department.recordset.length === 0) {

            return res.status(400).json({
                success: false,
                message:
                    "Department not found for this hospital"
            });
        }


        // =================================================
        // CHECK DUPLICATE BED NUMBER
        //
        // Different hospitals may use the same bed number.
        // =================================================

        const duplicateBed = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "BedNumber",
                sql.VarChar(30),
                cleanBedNumber
            )

            .query(`
                SELECT
                    BedID,
                    BedNumber

                FROM dbo.Beds

                WHERE HospitalID = @HospitalID
                  AND LOWER(LTRIM(RTRIM(BedNumber)))
                      =
                      LOWER(LTRIM(RTRIM(@BedNumber)))
            `);


        if (
            duplicateBed.recordset.length > 0
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Bed number already exists",
                existingBed:
                    duplicateBed.recordset[0]
            });
        }


        // =================================================
        // CHECK PATIENT
        // =================================================

        let patientID = null;


        if (
            PatientID !== undefined &&
            PatientID !== null &&
            PatientID !== ""
        ) {

            patientID =
                parseInt(PatientID);


            if (isNaN(patientID)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "PatientID must be a valid integer"
                });
            }


            const patient = await pool
                .request()

                .input(
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT PatientID

                    FROM dbo.Patients

                    WHERE PatientID = @PatientID
                      AND HospitalID = @HospitalID
                `);


            if (
                patient.recordset.length === 0
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Patient not found for this hospital"
                });
            }
        }


        // =================================================
        // OCCUPANCY VALIDATION
        // =================================================

        let occupiedSince = null;


        if (
            cleanStatus.toLowerCase() ===
            "occupied"
        ) {

            if (patientID === null) {

                return res.status(400).json({
                    success: false,
                    message:
                        "An occupied bed must have a PatientID"
                });
            }


            occupiedSince = new Date();

        } else {

            // A non-occupied bed cannot keep a patient.
            patientID = null;
            occupiedSince = null;
        }


        // =================================================
        // INSERT BED
        // =================================================

        const result = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "BedNumber",
                sql.VarChar(30),
                cleanBedNumber
            )

            .input(
                "DepartmentID",
                sql.Int,
                departmentID
            )

            .input(
                "BedType",
                sql.VarChar(30),
                BedType
                    ? String(BedType).trim()
                    : null
            )

            .input(
                "Status",
                sql.VarChar(30),
                cleanStatus
            )

            .input(
                "PatientID",
                sql.Int,
                patientID
            )

            .input(
                "OccupiedSince",
                sql.DateTime2,
                occupiedSince
            )

            .query(`
    INSERT INTO dbo.Beds
    (
        HospitalID,
        BedNumber,
        DepartmentID,
        BedType,
        Status,
        PatientID,
        OccupiedSince
    )

    VALUES
    (
        @HospitalID,
        @BedNumber,
        @DepartmentID,
        @BedType,
        @Status,
        @PatientID,
        @OccupiedSince
    );

    DECLARE @NewBedID INT = SCOPE_IDENTITY();

    SELECT
        BedID,
        HospitalID,
        BedNumber,
        DepartmentID,
        BedType,
        Status,
        PatientID,
        OccupiedSince,
        UpdatedAt

    FROM dbo.Beds

    WHERE BedID = @NewBedID
      AND HospitalID = @HospitalID;
`);


        res.status(201).json({
            success: true,
            message:
                "Bed added successfully",
            bed:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error adding bed:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Unable to add bed",
            error: error.message
        });
    }
});


// =====================================================
// UPDATE BED
// PUT /api/beds/:id
// =====================================================

router.put("/:id", async (req, res) => {

    try {

        const bedID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(bedID)) {

            return res.status(400).json({
                success: false,
                message: "Invalid bed ID"
            });
        }


        const {
            BedNumber,
            DepartmentID,
            BedType,
            Status,
            PatientID
        } = req.body;


        // =================================================
        // REQUIRED FIELDS
        // =================================================

        if (
            !BedNumber ||
            !String(BedNumber).trim()
        ) {

            return res.status(400).json({
                success: false,
                message: "BedNumber is required"
            });
        }


        if (
            DepartmentID === undefined ||
            DepartmentID === null ||
            DepartmentID === ""
        ) {

            return res.status(400).json({
                success: false,
                message: "DepartmentID is required"
            });
        }


        if (
            !Status ||
            !String(Status).trim()
        ) {

            return res.status(400).json({
                success: false,
                message: "Status is required"
            });
        }


        const cleanBedNumber =
            String(BedNumber).trim();

        const cleanStatus =
            String(Status).trim();

        const departmentID =
            parseInt(DepartmentID);


        if (isNaN(departmentID)) {

            return res.status(400).json({
                success: false,
                message:
                    "DepartmentID must be a valid integer"
            });
        }


        if (
            !VALID_STATUSES.includes(
                cleanStatus.toLowerCase()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Status must be Available, Occupied, Cleaning or Maintenance"
            });
        }


        const pool = await poolPromise;


        // =================================================
        // CHECK BED BELONGS TO THIS HOSPITAL
        // =================================================

        const existingBed = await pool
            .request()

            .input(
                "BedID",
                sql.Int,
                bedID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                SELECT
                    BedID,
                    PatientID,
                    Status,
                    OccupiedSince

                FROM dbo.Beds

                WHERE BedID = @BedID
                  AND HospitalID = @HospitalID
            `);


        if (
            existingBed.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message: "Bed not found"
            });
        }


        // =================================================
        // CHECK DEPARTMENT
        // =================================================

        const department = await pool
            .request()

            .input(
                "DepartmentID",
                sql.Int,
                departmentID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                SELECT DepartmentID

                FROM dbo.Departments

                WHERE DepartmentID = @DepartmentID
                  AND HospitalID = @HospitalID
            `);


        if (
            department.recordset.length === 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Department not found for this hospital"
            });
        }


        // =================================================
        // CHECK DUPLICATE BED NUMBER
        // =================================================

        const duplicateBed = await pool
            .request()

            .input(
                "BedID",
                sql.Int,
                bedID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "BedNumber",
                sql.VarChar(30),
                cleanBedNumber
            )

            .query(`
                SELECT
                    BedID,
                    BedNumber

                FROM dbo.Beds

                WHERE HospitalID = @HospitalID
                  AND BedID <> @BedID

                  AND LOWER(LTRIM(RTRIM(BedNumber)))
                      =
                      LOWER(LTRIM(RTRIM(@BedNumber)))
            `);


        if (
            duplicateBed.recordset.length > 0
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Another bed already uses this bed number",
                existingBed:
                    duplicateBed.recordset[0]
            });
        }


        // =================================================
        // CHECK PATIENT
        // =================================================

        let patientID = null;


        if (
            PatientID !== undefined &&
            PatientID !== null &&
            PatientID !== ""
        ) {

            patientID =
                parseInt(PatientID);


            if (isNaN(patientID)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "PatientID must be a valid integer"
                });
            }


            const patient = await pool
                .request()

                .input(
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT PatientID

                    FROM dbo.Patients

                    WHERE PatientID = @PatientID
                      AND HospitalID = @HospitalID
                `);


            if (
                patient.recordset.length === 0
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Patient not found for this hospital"
                });
            }
        }


        // =================================================
        // OCCUPANCY LOGIC
        // =================================================

        let occupiedSince = null;


        if (
            cleanStatus.toLowerCase() ===
            "occupied"
        ) {

            if (patientID === null) {

                return res.status(400).json({
                    success: false,
                    message:
                        "An occupied bed must have a PatientID"
                });
            }


            const oldBed =
                existingBed.recordset[0];


            // Preserve the original occupancy time if
            // the same patient is still occupying the bed.
            if (
                oldBed.Status &&
                oldBed.Status
                    .toLowerCase() === "occupied" &&
                Number(oldBed.PatientID) ===
                    Number(patientID) &&
                oldBed.OccupiedSince
            ) {

                occupiedSince =
                    oldBed.OccupiedSince;

            } else {

                occupiedSince =
                    new Date();
            }

        } else {

            patientID = null;
            occupiedSince = null;
        }


        // =================================================
        // UPDATE BED
        // =================================================

        const result = await pool
            .request()

            .input(
                "BedID",
                sql.Int,
                bedID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "BedNumber",
                sql.VarChar(30),
                cleanBedNumber
            )

            .input(
                "DepartmentID",
                sql.Int,
                departmentID
            )

            .input(
                "BedType",
                sql.VarChar(30),
                BedType
                    ? String(BedType).trim()
                    : null
            )

            .input(
                "Status",
                sql.VarChar(30),
                cleanStatus
            )

            .input(
                "PatientID",
                sql.Int,
                patientID
            )

            .input(
                "OccupiedSince",
                sql.DateTime2,
                occupiedSince
            )

            .query(`
                UPDATE dbo.Beds

                SET
                    BedNumber = @BedNumber,
                    DepartmentID = @DepartmentID,
                    BedType = @BedType,
                    Status = @Status,
                    PatientID = @PatientID,
                    OccupiedSince = @OccupiedSince,
                    UpdatedAt = SYSDATETIME()


                WHERE BedID = @BedID
                  AND HospitalID = @HospitalID

		SELECT
        		BedID,
        		HospitalID,
        		BedNumber,
        		DepartmentID,
        		BedType,
      			Status,
        		PatientID,
        		OccupiedSince,
		        UpdatedAt

    		FROM dbo.Beds

    WHERE BedID = @BedID
      AND HospitalID = @HospitalID;
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message: "Bed not found"
            });
        }


        res.json({
            success: true,
            message:
                "Bed updated successfully",
            bed:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error updating bed:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to update bed",
            error:
                error.message
        });
    }
});


// =====================================================
// DELETE BED
// DELETE /api/beds/:id
// =====================================================

router.delete("/:id", async (req, res) => {

    try {

        const bedID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(bedID)) {

            return res.status(400).json({
                success: false,
                message: "Invalid bed ID"
            });
        }


        const pool = await poolPromise;


        const existingBed = await pool
    .request()

    .input(
        "BedID",
        sql.Int,
        bedID
    )

    .input(
        "HospitalID",
        sql.Int,
        hospitalId
    )

    .query(`
        SELECT
            BedID,
            HospitalID,
            BedNumber,
            DepartmentID,
            BedType,
            Status,
            PatientID,
            OccupiedSince,
            UpdatedAt

        FROM dbo.Beds

        WHERE BedID = @BedID
          AND HospitalID = @HospitalID
    `);


if (existingBed.recordset.length === 0) {

    return res.status(404).json({
        success: false,
        message: "Bed not found"
    });
}


const bedToDelete =
    existingBed.recordset[0];


await pool
    .request()

    .input(
        "BedID",
        sql.Int,
        bedID
    )

    .input(
        "HospitalID",
        sql.Int,
        hospitalId
    )

    .query(`
        DELETE FROM dbo.Beds

        WHERE BedID = @BedID
          AND HospitalID = @HospitalID
    `);


res.json({
    success: true,
    message:
        "Bed deleted successfully",
    bed:
        bedToDelete
});


        
    } catch (error) {

        console.error(
            "Error deleting bed:",
            error
        );


        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "Bed cannot be deleted because related records exist"
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete bed",
            error:
                error.message
        });
    }
});


module.exports = router;