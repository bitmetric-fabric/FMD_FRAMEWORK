# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {}
# META }

# MARKDOWN ********************

# # Utility Functions
# This notebook contains function declarations for use in other notebooks.

# CELL ********************

import struct, pyodbc, os, time
from pyspark.sql.functions import col
from pyspark.sql.types import ByteType, ShortType


# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

def convert_small_numeric_columns_to_int(path):

    # Read source file
    df = spark.read.parquet(path)

    # Find ByteType and ShortType columns
    changed_columns = [
        (f.name, f.dataType.simpleString())
        for f in df.schema.fields
        if isinstance(f.dataType, (ByteType, ShortType))
    ]

    # Nothing to convert
    if not changed_columns:
        print(f"No ByteType or ShortType columns found in {path}")
        return None

    print(
        f"Converting {len(changed_columns)} columns from ByteType/ShortType to IntegerType:"
    )

    for name, dtype in changed_columns:
        print(f" - {name}: {dtype} -> integer")

    base, ext = os.path.splitext(path)
    # Spark writes Parquet as a directory; avoid implying a single ".parquet" file
    converted_path = f"{base}_converted" if ext.lower() == ".parquet" else f"{base}_converted{ext}"

    # Own session: notebooks started by runMultiple share one session, and switching native
    # execution there breaks the queries the other notebooks are running at that moment.
    session = spark.newSession()
    session.conf.set("spark.native.enabled", "false")
    # A new session does not inherit the settings NB_FMD_LOAD_LANDING_BRONZE made in the shared one
    for key in ("int96RebaseModeInRead", "int96RebaseModeInWrite",
                "datetimeRebaseModeInRead", "datetimeRebaseModeInWrite"):
        session.conf.set(f"spark.sql.parquet.{key}", "CORRECTED")

    # Cast columns and write parquet
    small_columns = {name for name, _ in changed_columns}
    source = session.read.parquet(path)
    (
        source.select(
            *[
                col(name).cast("integer").alias(name) if name in small_columns else col(name)
                for name in source.columns
            ]
        )
        .write
        .mode("overwrite")
        .parquet(converted_path)
    )

    print(f"Converted parquet written to: {converted_path}")

    return converted_path

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

def build_exec_statement(proc_name, **params):
    """Build a parameterized EXEC statement for safe stored procedure execution.

    Returns:
        tuple: (sql_template with ? placeholders, list of parameter values)
    """
    param_placeholders = []
    param_values = []
    for key, value in params.items():
        if value is not None:
            param_placeholders.append(f"@{key}=?")
            param_values.append(value)

    if param_placeholders:
        sql = f"EXEC {proc_name} " + ", ".join(param_placeholders)
    else:
        sql = f"EXEC {proc_name}"
    return sql, param_values


# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

def execute_with_outputs(exec_statement, driver, connstring, database, **params):
    """
    Runs the given T-SQL (optionally wrapping to capture return code).
    Returns a dict with:
      - result_sets: list[list[dict]]
      - return_code: int or None
      - out_params: dict (if you selected them)
      - messages: list[str]
    """
    # Get token for Azure SQL authentication
    token = notebookutils.credentials.getToken('https://analysis.windows.net/powerbi/api').encode("UTF-16-LE")
    token_struct = struct.pack(f'<I{len(token)}s', len(token), token)

    # Build connection
    # Under many parallel notebooks the login can time out (HYT00) before any logging happens: retry that only.
    for attempt in range(1, 4):
        try:
            conn = pyodbc.connect(
                f"DRIVER={driver};SERVER={connstring};PORT=1433;DATABASE={database};",
                attrs_before={1256: token_struct},
                timeout=12
            )
            break
        except pyodbc.Error as e:
            if attempt == 3 or e.args[0] != "HYT00":
                raise
            print(f"Login timeout, retry {attempt}/2: {e}")
            time.sleep(5 * attempt)
    if not exec_statement:
        raise ValueError("proc_name (exec_statement) must not be empty.")

    sql_to_run, sql_params = build_exec_statement(exec_statement, **params)
    use_wrapper = True


    result_sets = []
    messages = []
    return_code = None
    out_params = {}

    try:
        with conn.cursor() as cursor:
            # Warm-up
            cursor.execute("SELECT 1")
            cursor.fetchone()
            conn.timeout = 10

            cursor.execute(sql_to_run, sql_params)

            # Collect result sets
            while True:
                if cursor.description:
                    cols = [d[0] for d in cursor.description]
                    rows = cursor.fetchall()
                    result_sets.append([dict(zip(cols, r)) for r in rows])
                if not cursor.nextset():
                    break

            # If wrapped, pick return code from the last set (and remove it from result_sets)
            if use_wrapper and result_sets:
                last = result_sets[-1]
                if len(last) == 1 and "__return_code__" in last[0]:
                    return_code = last[0]["__return_code__"]
                    result_sets = result_sets[:-1]  # remove synthetic RC set

            # If you also SELECT’ed OUTPUT params (e.g., SELECT @p AS p)
            # you can parse them from another final small result set:
            # Example pattern:
            #   SELECT @out1 AS __out_out1, @out2 AS __out_out2;
            if result_sets:
                # Heuristic: if the final set looks like a single-row out-param bag, peel it off
                maybe = result_sets[-1]
                if len(maybe) == 1 and any(k.startswith("__out_") for k in maybe[0].keys()):
                    out_params = {k.replace("__out_", ""): v for k, v in maybe[0].items()}
                    result_sets = result_sets[:-1]

            try:
                cursor.commit()

            except Exception as e:
                print(f"Commit failed (expected for read-only operations): {e}")

            except Exception:
                pass  # commit may fail on read-only operations


    finally:
        try:
            conn.close()

        except Exception as e:
            print(f"Connection cleanup failed: {e}")  # best-effort connection cleanup

        except Exception:
            pass  # best-effort connection cleanup


    return {
        "result_sets": result_sets,
        "return_code": return_code,
        "out_params": out_params,
        "messages": messages
    }

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

def landing_path(workspace, lakehouse, file_path, file_name):
    """OneLake path of a landing zone delivery.

    A file_path that starts with 'Tables' is relative to the lakehouse root (Delta landing, ADR-014); anything else is relative to Files/.
    """
    root = "" if file_path == "Tables" or file_path.startswith("Tables/") else "Files/"
    return f"abfss://{workspace}@onelake.dfs.fabric.microsoft.com/{lakehouse}/{root}{file_path}/{file_name}"


def landing_format(file_path, file_type):
    """Format of a landing zone delivery: a delivery under Tables is a Delta table, whatever FileType says now.

    An entity switched to delta keeps its older COPY INTO deliveries in the queue (and the other way round),
    so the delivery decides, not the current registration. A delivery under Files/ is never read as Delta.
    """
    if file_path == "Tables" or file_path.startswith("Tables/"):
        return "delta"
    return "parquet" if file_type == "delta" else file_type


def delta_version(path):
    """Latest commit version of the Delta table at path, or -1 when it does not exist yet."""
    from delta.tables import DeltaTable
    if not DeltaTable.isDeltaTable(spark, path):
        return -1
    return DeltaTable.forPath(spark, path).history(1).collect()[0]["version"]


def delta_row_metrics(path, since_version):
    """Row counts of the commits after since_version (WRITE or MERGE), from the Delta history; no extra scan.

    Returns zeros when nothing was committed (a merge without changes may not commit). Keys: RowsWritten,
    RowsInserted, RowsUpdated, RowsDeleted (the last three only filled for a MERGE).
    """
    from delta.tables import DeltaTable
    metrics = {"RowsWritten": 0, "RowsInserted": 0, "RowsUpdated": 0, "RowsDeleted": 0}
    for h in DeltaTable.forPath(spark, path).history().filter(f"version > {since_version}").collect():
        m = h["operationMetrics"] or {}
        if h["operation"] == "WRITE":
            metrics["RowsWritten"] += int(m.get("numOutputRows", 0))
            metrics["RowsInserted"] += int(m.get("numOutputRows", 0))
        elif h["operation"] == "MERGE":
            metrics["RowsInserted"] += int(m.get("numTargetRowsInserted", 0))
            metrics["RowsUpdated"] += int(m.get("numTargetRowsUpdated", 0))
            metrics["RowsDeleted"] += int(m.get("numTargetRowsDeleted", 0))
            metrics["RowsWritten"] += int(m.get("numTargetRowsInserted", 0)) + int(m.get("numTargetRowsUpdated", 0))
    return metrics

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
