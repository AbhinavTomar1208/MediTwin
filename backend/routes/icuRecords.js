const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// COMMON SELECT
// =====================================================

const icuSelect = `
    SELECT
        i.ICURecordID,

        i.PatientID,

        CONCAT(
            p.FirstName,
            ' ',
            p.LastName
        ) AS PatientName,

        i.BedID,
        b.BedNumber,
        b.BedType,
        b.Status AS BedStatus,

        b.DepartmentID,
        dept.DepartmentName,

        i.AdmissionTime,
        i.DischargeTime,
        i.Severity,
        i.Status,
        i.CreatedAt

    FROM dbo.ICURecords i

    INNER JOIN dbo.Patients p
        ON p.PatientID = i.PatientID
       AND p.HospitalID = @HospitalID

    INNER JOIN dbo.Beds b
        ON b.BedID = i.BedID
       AND b.HospitalID = @HospitalID

    LEFT JOIN dbo.Departments dept
        ON dept.DepartmentID = b.DepartmentID
       AND dept.HospitalID = @HospitalID
`;


// =====================================================
// HELPERS
// =====================================================

function isFinishedStatus(status) {
    const normalized =
        String(status || "")
            .trim()
            .toLowerCase();

    return (
        normalized === "discharged" ||
        normalized === "cancelled"
    );
}


async function rollbackSafe(transaction) {
    if (!transaction) return;

    try {
        await transaction.rollback();
    } catch (error) {
        console.error(
            "ICU transaction rollback error:",
            error
        );
    }
}


// =====================================================
// GET ALL
// =====================================================

router.get("/", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    ${icuSelect}

                    WHERE i.HospitalID =
                        @HospitalID

                    ORDER BY
                        i.AdmissionTime DESC
                `);


        res.json({
            success: true,
            count:
                result.recordset.length,
            icuRecords:
                result.recordset
        });


    } catch (error) {

        console.error(
            "Error fetching ICU records:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch ICU records",
            error:
                error.message
        });
    }
});


// =====================================================
// GET BY ID
// =====================================================

router.get("/:id", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const icuRecordID =
            parseInt(req.params.id);


        if (isNaN(icuRecordID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid ICU record ID"
            });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "ICURecordID",
                    sql.Int,
                    icuRecordID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    ${icuSelect}

                    WHERE
                        i.ICURecordID =
                            @ICURecordID

                    AND i.HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "ICU record not found"
            });
        }


        res.json({
            success: true,
            icuRecord:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error fetching ICU record:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch ICU record",
            error:
                error.message
        });
    }
});


// =====================================================
// CREATE ICU RECORD
// =====================================================

router.post("/", async (req, res) => {

    let transaction = null;

    try {

        const hospitalId =
            req.user.hospitalId;


        const {
            PatientID,
            BedID,
            AdmissionTime,
            DischargeTime,
            Severity,
            Status
        } = req.body;


        if (
            PatientID === undefined ||
            PatientID === null ||
            PatientID === ""
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID is required"
            });
        }


        if (
            BedID === undefined ||
            BedID === null ||
            BedID === ""
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "BedID is required"
            });
        }


        if (!AdmissionTime) {

            return res.status(400).json({
                success: false,
                message:
                    "AdmissionTime is required"
            });
        }


        if (!Status) {

            return res.status(400).json({
                success: false,
                message:
                    "Status is required"
            });
        }


        const patientID =
            parseInt(PatientID);

        const bedID =
            parseInt(BedID);


        if (
            isNaN(patientID) ||
            isNaN(bedID)
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID and BedID must be valid integers"
            });
        }


        const admissionDate =
            new Date(AdmissionTime);


        if (
            isNaN(
                admissionDate.getTime()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid AdmissionTime"
            });
        }


        let dischargeDate = null;


        if (
            DischargeTime !== undefined &&
            DischargeTime !== null &&
            DischargeTime !== ""
        ) {

            dischargeDate =
                new Date(DischargeTime);


            if (
                isNaN(
                    dischargeDate.getTime()
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid DischargeTime"
                });
            }


            if (
                dischargeDate <
                admissionDate
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DischargeTime cannot be before AdmissionTime"
                });
            }
        }


        const pool =
            await poolPromise;

        transaction =
            new sql.Transaction(pool);

        await transaction.begin();


        // =============================================
        // PATIENT - SAME HOSPITAL
        // =============================================

        const patient =
            await transaction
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

                    WHERE
                        PatientID =
                            @PatientID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            patient.recordset.length === 0
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(404).json({
                success: false,
                message:
                    "Patient not found"
            });
        }


        // =============================================
        // BED - SAME HOSPITAL
        // Lock it because we may occupy it.
        // =============================================

        const bedResult =
            await transaction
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
                        BedNumber,
                        BedType,
                        Status,
                        PatientID

                    FROM dbo.Beds
                    WITH (
                        UPDLOCK,
                        ROWLOCK
                    )

                    WHERE
                        BedID =
                            @BedID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            bedResult.recordset.length === 0
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(404).json({
                success: false,
                message:
                    "Bed not found"
            });
        }


        const selectedBed =
            bedResult.recordset[0];


        if (
            String(
                selectedBed.BedType || ""
            )
                .trim()
                .toLowerCase() !== "icu"
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(400).json({
                success: false,
                message:
                    "Selected bed is not an ICU bed"
            });
        }


        /*
         * If this is an immediately completed historical
         * record, we do not need to occupy the current bed.
         */
        const finished =
            isFinishedStatus(Status);


        if (
            !finished &&
            String(
                selectedBed.Status || ""
            )
                .trim()
                .toLowerCase() !==
                "available"
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(409).json({
                success: false,
                message:
                    "Selected ICU bed is not available",
                bed:
                    selectedBed
            });
        }


        // =============================================
        // PATIENT ALREADY IN ICU
        // =============================================

        if (!finished) {

            const existingPatient =
                await transaction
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
                        SELECT TOP 1
                            ICURecordID,
                            BedID,
                            AdmissionTime,
                            Status

                        FROM dbo.ICURecords

                        WHERE
                            PatientID =
                                @PatientID

                        AND HospitalID =
                                @HospitalID

                        AND LOWER(
                            LTRIM(
                                RTRIM(Status)
                            )
                        )
                        NOT IN (
                            'discharged',
                            'cancelled'
                        )
                    `);


            if (
                existingPatient
                    .recordset.length > 0
            ) {

                await rollbackSafe(transaction);
                transaction = null;

                return res.status(409).json({
                    success: false,
                    message:
                        "Patient already has an active ICU record",
                    existingRecord:
                        existingPatient
                            .recordset[0]
                });
            }
        }


        // =============================================
        // INSERT ICU RECORD
        // =============================================

        const result =
            await transaction
                .request()

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .input(
                    "BedID",
                    sql.Int,
                    bedID
                )

                .input(
                    "AdmissionTime",
                    sql.DateTime2,
                    admissionDate
                )

                .input(
                    "DischargeTime",
                    sql.DateTime2,
                    dischargeDate
                )

                .input(
                    "Severity",
                    sql.VarChar(30),
                    Severity?.trim() ||
                        null
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    Status.trim()
                )

                .query(`
                    INSERT INTO dbo.ICURecords
                    (
                        HospitalID,
                        PatientID,
                        BedID,
                        AdmissionTime,
                        DischargeTime,
                        Severity,
                        Status
                    )

                    OUTPUT INSERTED.*

                    VALUES
                    (
                        @HospitalID,
                        @PatientID,
                        @BedID,
                        @AdmissionTime,
                        @DischargeTime,
                        @Severity,
                        @Status
                    )
                `);


        // =============================================
        // OCCUPY BED FOR ACTIVE RECORD
        // =============================================

        if (!finished) {

            const bedUpdate =
                await transaction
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
                        "PatientID",
                        sql.Int,
                        patientID
                    )

                    .input(
                        "OccupiedSince",
                        sql.DateTime2,
                        admissionDate
                    )

                    .query(`
                        UPDATE dbo.Beds

                        SET
                            Status =
                                'Occupied',

                            PatientID =
                                @PatientID,

                            OccupiedSince =
                                @OccupiedSince,

                            UpdatedAt =
                                GETDATE()

                        WHERE
                            BedID =
                                @BedID

                        AND HospitalID =
                                @HospitalID
                    `);


            if (
                bedUpdate.rowsAffected[0] !== 1
            ) {

                throw new Error(
                    "Unable to occupy ICU bed"
                );
            }
        }


        await transaction.commit();
        transaction = null;


        res.status(201).json({
            success: true,
            message:
                "ICU record created successfully",
            icuRecord:
                result.recordset[0]
        });


    } catch (error) {

        await rollbackSafe(transaction);


        console.error(
            "Error creating ICU record:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to create ICU record",
            error:
                error.message
        });
    }
});


// =====================================================
// UPDATE ICU RECORD
// =====================================================

router.put("/:id", async (req, res) => {

    let transaction = null;

    try {

        const hospitalId =
            req.user.hospitalId;

        const icuRecordID =
            parseInt(req.params.id);


        if (isNaN(icuRecordID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid ICU record ID"
            });
        }


        const {
            PatientID,
            BedID,
            AdmissionTime,
            DischargeTime,
            Severity,
            Status
        } = req.body;


        if (
            PatientID === undefined ||
            PatientID === null ||
            PatientID === "" ||
            BedID === undefined ||
            BedID === null ||
            BedID === ""
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID and BedID are required"
            });
        }


        if (
            !AdmissionTime ||
            !Status
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "AdmissionTime and Status are required"
            });
        }


        const patientID =
            parseInt(PatientID);

        const bedID =
            parseInt(BedID);


        if (
            isNaN(patientID) ||
            isNaN(bedID)
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID and BedID must be valid integers"
            });
        }


        const admissionDate =
            new Date(AdmissionTime);


        if (
            isNaN(
                admissionDate.getTime()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid AdmissionTime"
            });
        }


        let dischargeDate = null;


        if (
            DischargeTime !== undefined &&
            DischargeTime !== null &&
            DischargeTime !== ""
        ) {

            dischargeDate =
                new Date(DischargeTime);


            if (
                isNaN(
                    dischargeDate.getTime()
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid DischargeTime"
                });
            }


            if (
                dischargeDate <
                admissionDate
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DischargeTime cannot be before AdmissionTime"
                });
            }
        }


        const pool =
            await poolPromise;

        transaction =
            new sql.Transaction(pool);

        await transaction.begin();


        // =============================================
        // CURRENT ICU RECORD - SAME HOSPITAL
        // =============================================

        const existing =
            await transaction
                .request()

                .input(
                    "ICURecordID",
                    sql.Int,
                    icuRecordID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT *

                    FROM dbo.ICURecords
                    WITH (
                        UPDLOCK,
                        ROWLOCK
                    )

                    WHERE
                        ICURecordID =
                            @ICURecordID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            existing.recordset.length === 0
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(404).json({
                success: false,
                message:
                    "ICU record not found"
            });
        }


        const oldRecord =
            existing.recordset[0];


        // =============================================
        // PATIENT - SAME HOSPITAL
        // =============================================

        const patient =
            await transaction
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

                    WHERE
                        PatientID =
                            @PatientID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            patient.recordset.length === 0
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(404).json({
                success: false,
                message:
                    "Patient not found"
            });
        }


        // =============================================
        // BED - SAME HOSPITAL
        // =============================================

        const bedResult =
            await transaction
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
                        BedNumber,
                        BedType,
                        Status,
                        PatientID

                    FROM dbo.Beds
                    WITH (
                        UPDLOCK,
                        ROWLOCK
                    )

                    WHERE
                        BedID =
                            @BedID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            bedResult.recordset.length === 0
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(404).json({
                success: false,
                message:
                    "Bed not found"
            });
        }


        const selectedBed =
            bedResult.recordset[0];


        if (
            String(
                selectedBed.BedType || ""
            )
                .trim()
                .toLowerCase() !== "icu"
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(400).json({
                success: false,
                message:
                    "Selected bed is not an ICU bed"
            });
        }


        const finished =
            isFinishedStatus(Status);

        const oldFinished =
            isFinishedStatus(
                oldRecord.Status
            );

        const bedChanged =
            Number(bedID) !==
            Number(oldRecord.BedID);


        // =============================================
        // NEW BED MUST BE AVAILABLE
        // =============================================

        if (
            !finished &&
            bedChanged &&
            String(
                selectedBed.Status || ""
            )
                .trim()
                .toLowerCase() !==
                "available"
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(409).json({
                success: false,
                message:
                    "Selected ICU bed is not available",
                bed:
                    selectedBed
            });
        }


        /*
         * If a previously discharged/cancelled record
         * is reactivated on the same bed, that bed must
         * also currently be available.
         */
        if (
            !finished &&
            !bedChanged &&
            oldFinished &&
            String(
                selectedBed.Status || ""
            )
                .trim()
                .toLowerCase() !==
                "available"
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(409).json({
                success: false,
                message:
                    "Selected ICU bed is not available",
                bed:
                    selectedBed
            });
        }


        // =============================================
        // PREVENT SECOND ACTIVE ICU RECORD
        // =============================================

        if (!finished) {

            const activeRecord =
                await transaction
                    .request()

                    .input(
                        "PatientID",
                        sql.Int,
                        patientID
                    )

                    .input(
                        "ICURecordID",
                        sql.Int,
                        icuRecordID
                    )

                    .input(
                        "HospitalID",
                        sql.Int,
                        hospitalId
                    )

                    .query(`
                        SELECT TOP 1
                            ICURecordID,
                            BedID,
                            AdmissionTime,
                            Status

                        FROM dbo.ICURecords

                        WHERE
                            PatientID =
                                @PatientID

                        AND HospitalID =
                                @HospitalID

                        AND ICURecordID <>
                                @ICURecordID

                        AND LOWER(
                            LTRIM(
                                RTRIM(Status)
                            )
                        )
                        NOT IN (
                            'discharged',
                            'cancelled'
                        )
                    `);


            if (
                activeRecord
                    .recordset.length > 0
            ) {

                await rollbackSafe(transaction);
                transaction = null;

                return res.status(409).json({
                    success: false,
                    message:
                        "Patient already has another active ICU record",
                    existingRecord:
                        activeRecord
                            .recordset[0]
                });
            }
        }


        // =============================================
        // UPDATE ICU RECORD
        // =============================================

        const result =
            await transaction
                .request()

                .input(
                    "ICURecordID",
                    sql.Int,
                    icuRecordID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .input(
                    "BedID",
                    sql.Int,
                    bedID
                )

                .input(
                    "AdmissionTime",
                    sql.DateTime2,
                    admissionDate
                )

                .input(
                    "DischargeTime",
                    sql.DateTime2,
                    dischargeDate
                )

                .input(
                    "Severity",
                    sql.VarChar(30),
                    Severity?.trim() ||
                        null
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    Status.trim()
                )

                .query(`
                    UPDATE dbo.ICURecords

                    SET
                        PatientID =
                            @PatientID,

                        BedID =
                            @BedID,

                        AdmissionTime =
                            @AdmissionTime,

                        DischargeTime =
                            @DischargeTime,

                        Severity =
                            @Severity,

                        Status =
                            @Status

                    OUTPUT INSERTED.*

                    WHERE
                        ICURecordID =
                            @ICURecordID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            throw new Error(
                "ICU record update failed"
            );
        }


        // =============================================
        // RELEASE OLD BED IF NECESSARY
        // =============================================

        if (
            bedChanged &&
            !oldFinished
        ) {

            await transaction
                .request()

                .input(
                    "OldBedID",
                    sql.Int,
                    oldRecord.BedID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "OldPatientID",
                    sql.Int,
                    oldRecord.PatientID
                )

                .query(`
                    UPDATE dbo.Beds

                    SET
                        Status =
                            'Available',

                        PatientID =
                            NULL,

                        OccupiedSince =
                            NULL,

                        UpdatedAt =
                            GETDATE()

                    WHERE
                        BedID =
                            @OldBedID

                    AND HospitalID =
                            @HospitalID

                    AND (
                        PatientID =
                            @OldPatientID

                        OR PatientID IS NULL
                    )
                `);
        }


        // =============================================
        // FINISHED RECORD -> RELEASE CURRENT BED
        // =============================================

        if (finished) {

            /*
             * Only release the selected bed if it belongs
             * to this ICU patient. This prevents an old
             * historical record from freeing a bed that
             * another patient currently occupies.
             */
            await transaction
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
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .query(`
                    UPDATE dbo.Beds

                    SET
                        Status =
                            'Available',

                        PatientID =
                            NULL,

                        OccupiedSince =
                            NULL,

                        UpdatedAt =
                            GETDATE()

                    WHERE
                        BedID =
                            @BedID

                    AND HospitalID =
                            @HospitalID

                    AND PatientID =
                            @PatientID
                `);
        }


        // =============================================
        // ACTIVE RECORD -> OCCUPY CURRENT BED
        // =============================================

        else {

            const occupyResult =
                await transaction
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
                        "PatientID",
                        sql.Int,
                        patientID
                    )

                    .input(
                        "OccupiedSince",
                        sql.DateTime2,
                        admissionDate
                    )

                    .query(`
                        UPDATE dbo.Beds

                        SET
                            Status =
                                'Occupied',

                            PatientID =
                                @PatientID,

                            OccupiedSince =
                                @OccupiedSince,

                            UpdatedAt =
                                GETDATE()

                        WHERE
                            BedID =
                                @BedID

                        AND HospitalID =
                                @HospitalID
                    `);


            if (
                occupyResult.rowsAffected[0] !==
                1
            ) {

                throw new Error(
                    "Unable to occupy ICU bed"
                );
            }
        }


        await transaction.commit();
        transaction = null;


        res.json({
            success: true,
            message:
                "ICU record updated successfully",
            icuRecord:
                result.recordset[0]
        });


    } catch (error) {

        await rollbackSafe(transaction);


        console.error(
            "Error updating ICU record:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to update ICU record",
            error:
                error.message
        });
    }
});


// =====================================================
// DELETE ICU RECORD
// =====================================================

router.delete("/:id", async (req, res) => {

    let transaction = null;

    try {

        const hospitalId =
            req.user.hospitalId;

        const icuRecordID =
            parseInt(req.params.id);


        if (isNaN(icuRecordID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid ICU record ID"
            });
        }


        const pool =
            await poolPromise;

        transaction =
            new sql.Transaction(pool);

        await transaction.begin();


        // =============================================
        // GET ICU RECORD FROM CURRENT HOSPITAL
        // =============================================

        const existing =
            await transaction
                .request()

                .input(
                    "ICURecordID",
                    sql.Int,
                    icuRecordID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT
                        ICURecordID,
                        PatientID,
                        BedID,
                        Status

                    FROM dbo.ICURecords
                    WITH (
                        UPDLOCK,
                        ROWLOCK
                    )

                    WHERE
                        ICURecordID =
                            @ICURecordID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            existing.recordset.length === 0
        ) {

            await rollbackSafe(transaction);
            transaction = null;

            return res.status(404).json({
                success: false,
                message:
                    "ICU record not found"
            });
        }


        const record =
            existing.recordset[0];


        // =============================================
        // DELETE RECORD
        // =============================================

        const result =
            await transaction
                .request()

                .input(
                    "ICURecordID",
                    sql.Int,
                    icuRecordID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    DELETE FROM
                        dbo.ICURecords

                    OUTPUT DELETED.*

                    WHERE
                        ICURecordID =
                            @ICURecordID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            throw new Error(
                "ICU record deletion failed"
            );
        }


        // =============================================
        // RELEASE BED ONLY IF THIS RECORD WAS ACTIVE
        // AND BED STILL BELONGS TO THIS PATIENT.
        // =============================================

        if (
            !isFinishedStatus(
                record.Status
            )
        ) {

            await transaction
                .request()

                .input(
                    "BedID",
                    sql.Int,
                    record.BedID
                )

                .input(
                    "PatientID",
                    sql.Int,
                    record.PatientID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    UPDATE dbo.Beds

                    SET
                        Status =
                            'Available',

                        PatientID =
                            NULL,

                        OccupiedSince =
                            NULL,

                        UpdatedAt =
                            GETDATE()

                    WHERE
                        BedID =
                            @BedID

                    AND HospitalID =
                            @HospitalID

                    AND PatientID =
                            @PatientID
                `);
        }


        await transaction.commit();
        transaction = null;


        res.json({
            success: true,
            message:
                "ICU record deleted successfully",
            icuRecord:
                result.recordset[0]
        });


    } catch (error) {

        await rollbackSafe(transaction);


        console.error(
            "Error deleting ICU record:",
            error
        );


        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "ICU record cannot be deleted because related records reference it."
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete ICU record",
            error:
                error.message
        });
    }
});


module.exports = router;