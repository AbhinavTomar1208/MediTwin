import os
import time
import logging

import pyodbc
import pandas as pd
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("meditwin.database")

SERVER = os.getenv(
    "DB_SERVER",
    "meditwin-sql-abes.database.windows.net"
)
DATABASE = os.getenv("DB_DATABASE", "MediTwinDB_Migrated")
USERNAME = os.getenv("DB_USER")
PASSWORD = os.getenv("DB_PASSWORD")
DRIVER = "ODBC Driver 18 for SQL Server"

CONNECTION_TIMEOUT = 20
QUERY_MAX_ATTEMPTS = 3
RETRY_BASE_DELAY = 1

# pyodbc pooling is enabled by default. Closing a connection returns it
# to the ODBC pool; it does not necessarily create a new TCP connection.
# We deliberately do not keep a connection/cursor in thread-local state.


def _connection_string():
    if not USERNAME or not PASSWORD:
        raise ValueError("DB_USER and DB_PASSWORD must be configured in .env")

    return (
        f"DRIVER={{{DRIVER}}};"
        f"SERVER=tcp:{SERVER},1433;"
        f"DATABASE={DATABASE};"
        f"UID={USERNAME};"
        f"PWD={PASSWORD};"
        "Encrypt=yes;"
        "TrustServerCertificate=no;"
        f"Connection Timeout={CONNECTION_TIMEOUT};"
    )


def _is_transient_sql_error(error):
    """Return True only for errors that may succeed on a later attempt."""
    message = " ".join(str(arg) for arg in getattr(error, "args", (error,))).upper()

    # Firewall/authentication/configuration failures should not be retried.
    permanent_markers = (
        "40615",       # Azure SQL firewall denied client IP
        "18456",       # Login failed
        "42000",       # General SQL syntax/permission class; don't blindly retry
        "INVALID CONNECTION STRING ATTRIBUTE",
    )
    if any(marker in message for marker in permanent_markers):
        return False

    sqlstate = ""
    args = getattr(error, "args", ())
    if args and isinstance(args[0], str):
        sqlstate = args[0].upper()

    transient_states = (
        "08S01",       # Communication link failure
        "08001",       # Client unable to establish connection
        "08007",       # Connection failure during transaction
        "08S02",       # Server error / connection state
        "HYT00",       # Timeout
        "HYT01",       # Connection timeout
        "40001",       # Deadlock / serialization failure
    )
    if sqlstate in transient_states:
        return True

    transient_markers = (
        "40197",       # Azure SQL service error
        "40501",       # Service busy / throttling
        "40613",       # Database unavailable
        "10928",       # Resource limit
        "10929",       # Resource limit
        "1205",        # Deadlock victim
        "TIMEOUT",
        "TIMED OUT",
        "COMMUNICATION LINK FAILURE",
        "CONNECTION IS BROKEN",
        "CONNECTION WAS TERMINATED",
    )
    return any(marker in message for marker in transient_markers)


def _run_query_once(query):
    """Run one query using a short-lived connection and cursor."""
    connection = None
    cursor = None

    try:
        connection = pyodbc.connect(
            _connection_string(),
            timeout=CONNECTION_TIMEOUT,
            autocommit=True,
        )
        cursor = connection.cursor()
        cursor.execute(query)

        if cursor.description is None:
            return pd.DataFrame()

        columns = [column[0] for column in cursor.description]
        rows = cursor.fetchall()
        return pd.DataFrame.from_records(rows, columns=columns)

    finally:
        if cursor is not None:
            try:
                cursor.close()
            except pyodbc.Error:
                logger.warning("Could not close Azure SQL cursor.", exc_info=True)

        if connection is not None:
            try:
                connection.close()
            except pyodbc.Error:
                logger.warning("Could not close Azure SQL connection.", exc_info=True)


def read_query(query):
    """
    Execute a read query.

    Each attempt obtains and closes its own logical connection. Transient
    connection/service errors are retried; SQL syntax, permission, firewall,
    and other non-transient errors are raised immediately.
    """
    for attempt in range(1, QUERY_MAX_ATTEMPTS + 1):
        try:
            logger.info(
                "Azure SQL query starting (attempt %s/%s, thread=%s)",
                attempt,
                QUERY_MAX_ATTEMPTS,
                __import__("threading").current_thread().name,
            )
            result = _run_query_once(query)
            logger.info(
                "Azure SQL query completed (attempt %s, rows=%s, thread=%s)",
                attempt,
                len(result),
                __import__("threading").current_thread().name,
            )
            return result

        except pyodbc.Error as error:
            transient = _is_transient_sql_error(error)

            logger.exception(
                "Azure SQL query failed (attempt %s/%s, transient=%s, thread=%s): %s",
                attempt,
                QUERY_MAX_ATTEMPTS,
                transient,
                __import__("threading").current_thread().name,
                error,
            )

            if not transient or attempt == QUERY_MAX_ATTEMPTS:
                raise

            delay = RETRY_BASE_DELAY * (2 ** (attempt - 1))
            logger.warning("Retrying Azure SQL query in %s second(s).", delay)
            time.sleep(delay)


def test_connection():
    """Check Azure SQL connectivity and return True/False."""
    try:
        result = read_query(
            "SELECT DB_NAME() AS DatabaseName, GETDATE() AS ServerTime"
        )
        if result.empty:
            raise RuntimeError("Azure SQL test query returned no result.")

        logger.info(
            "Azure SQL connection successful. Database=%s, ServerTime=%s",
            result.iloc[0]["DatabaseName"],
            result.iloc[0]["ServerTime"],
        )
        return True

    except Exception:
        logger.exception("Azure SQL connection test failed.")
        return False


def close_connection():
    """
    Compatibility function for existing imports.

    Connections are closed inside read_query(), so there is no persistent
    thread-local connection to close.
    """
    return None


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    test_connection()
