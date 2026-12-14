"""Generate a Fabric Copy job per data source from the FMD config database.

Spike (P-033): one Copy job per DataSource, built from integration.LandingzoneEntity,
written to Bronze tables with the built-in Fabric connectors. No new pipeline per
source type: a new source type is one entry in SOURCE_TYPES.

build_definition() is pure (no I/O) so it can move into a notebook unchanged.
The CLI around it reads metadata with sqlcmd and calls the Fabric REST API with
an az CLI token.

A Copy job has one jobMode for all its tables, so a data source gets two jobs:
- full load: jobMode Batch, writeBehavior Overwrite;
- incremental: jobMode CDC with changeDataSettings (readMethod SnapshotPlusIncremental,
  the watermark column in `columns`), writeBehavior Append. In a Copy job, "CDC" is also
  the mode for watermark-based copy; this shape was read from a job made in the UI
  (getDefinition, 2026-11-24), it is not in the published definition schema.
"""
import argparse
import base64
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid

# DataSource.Type prefix -> Copy job source settings.
# Type names follow the Copy activity in the FMD pipelines (PL_FMD_LDZ_COPY_FROM_*).
# enable_staging: Snowflake exports with COPY INTO, which writes directly only to Azure Blob
# Storage; to a Lakehouse it needs staging (the FMD pipeline sets enableStaging as well).
SOURCE_TYPES = {
    "ASQL": {"type": "AzureSqlTable", "connection_type": "AzureSqlDatabase", "uses_database": True, "enable_staging": False},
    "SNOWFLAKE": {"type": "SnowflakeTable", "connection_type": "Snowflake", "uses_database": True, "enable_staging": True},
    "ODATA": {"type": "ODataResource", "connection_type": "OData", "uses_database": False, "enable_staging": False},
    # The MySQL connection already holds the database; the dataset only names the table.
    "MYSQL": {"type": "MySqlTable", "connection_type": "MySql", "uses_database": False, "enable_staging": False},
    "AZUREMYSQL": {"type": "AzureMySqlTable", "connection_type": "AzureMySql", "uses_database": False, "enable_staging": False},
}


# Physical type of the watermark column (from integration.DiscoveredEntity.Columns) ->
# Copy job interim type. A Copy job without the type is refused (400 UnknownError, tested
# 2026-11-24). Only datetime is tested; the others follow the watermark types Copy job supports.
WATERMARK_TYPES = {
    "datetime": "DateTime", "datetime2": "DateTime", "smalldatetime": "DateTime", "date": "DateTime",
    "timestamp_ntz": "DateTime", "timestamp_ltz": "DateTime", "timestamp_tz": "DateTime",
    "int": "Int32", "bigint": "Int64", "number": "Decimal",
}
# Same type name, different meaning per source: MySQL TIMESTAMP is a date-time,
# SQL Server timestamp is rowversion (not mapped, so refused).
WATERMARK_TYPES_BY_KIND = {
    "MYSQL": {"timestamp": "DateTime"},
    "AZUREMYSQL": {"timestamp": "DateTime"},
}


def watermark_column(entity, kind=None):
    physical = (entity.get("IncrementalColumnType") or "").strip()
    interim = WATERMARK_TYPES_BY_KIND.get(kind, {}).get(physical.lower()) or WATERMARK_TYPES.get(physical.lower())
    if not interim:
        raise ValueError(f"Entity {entity['LandingzoneEntityId']}: type of watermark column "
                         f"{entity['IsIncrementalColumn']} unknown ('{physical}'); run discovery or extend WATERMARK_TYPES")
    return {"name": entity["IsIncrementalColumn"], "type": interim, "physicalType": physical}


def source_kind(datasource_type):
    """'ASQL_01' -> 'ASQL'. Raises for source types without a Copy job mapping."""
    kind = datasource_type.split("_")[0].upper()
    if kind not in SOURCE_TYPES:
        raise ValueError(f"No Copy job mapping for DataSource.Type '{datasource_type}'")
    return kind


def split_entities(entities):
    """Full-load and incremental entities go into separate Copy jobs (jobMode is per job)."""
    full = [e for e in entities if not e["IsIncremental"]]
    incremental = [e for e in entities if e["IsIncremental"]]
    return full, incremental


def destination_names(entity, schema_prefix):
    schema = f"{schema_prefix}{entity['Namespace']}".lower()
    table = f"{entity['BronzeSchema']}_{entity['BronzeName']}" if entity.get("BronzeSchema") else entity["BronzeName"]
    return schema, table


def build_definition(datasource, entities, dest_workspace_id, dest_lakehouse_id, schema_prefix="cj_",
                     incremental=False):
    """Return copyjob-content.json (as dict) for one data source.

    incremental=False: full-load entities only (Batch, Overwrite).
    incremental=True: incremental entities only (CDC mode with a watermark column, Append).
    """
    kind = source_kind(datasource["Type"])
    st = SOURCE_TYPES[kind]
    source_type_properties = {"database": datasource["Name"]} if st["uses_database"] else {}
    activities = []
    for e in entities:
        if bool(e["IsIncremental"]) != incremental:
            raise ValueError(f"Entity {e['LandingzoneEntityId']} does not match incremental={incremental}")
        if incremental and not e.get("IsIncrementalColumn"):
            raise ValueError(f"Entity {e['LandingzoneEntityId']} is incremental without IsIncrementalColumn")
        schema, table = destination_names(e, schema_prefix)
        if kind == "ODATA":
            src_ds = {"path": e["SourceName"]}
        elif kind in ("MYSQL", "AZUREMYSQL"):
            src_ds = {"table": e["SourceName"]}
        else:
            src_ds = {"schema": e["SourceSchema"], "table": e["SourceName"]}
        source = {"datasetSettings": src_ds}
        if incremental:
            source["changeDataSettings"] = {
                "readMethod": "SnapshotPlusIncremental",
                "columns": [watermark_column(e, kind)],
                "nullWatermarkBehavior": "Skip",
            }
        activities.append({
            # Stable id per entity, so a regenerated definition keeps its activities.
            "id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"fmd-landingzone-entity/{e['LandingzoneEntityId']}")),
            "properties": {
                "source": source,
                "destination": {
                    "writeBehavior": "Append" if incremental else "Overwrite",
                    "datasetSettings": {"schema": schema, "table": table},
                },
                "enableStaging": st["enable_staging"],
                "translator": {"type": "TabularTranslator"},
                "typeConversionSettings": {
                    "typeConversion": {"allowDataTruncation": True, "treatBooleanAsNumber": False}
                },
            },
        })
    properties = {"jobMode": "CDC", "fullLoadBehavior": "Truncate"} if incremental else {"jobMode": "Batch"}
    return {
        "properties": {
            **properties,
            "source": {
                "type": st["type"],
                "connectionSettings": {
                    "type": st["connection_type"],
                    "typeProperties": source_type_properties,
                    "externalReferences": {"connection": datasource["ConnectionGuid"].lower()},
                },
            },
            "destination": {
                "type": "LakehouseTable",
                "connectionSettings": {
                    "type": "Lakehouse",
                    "typeProperties": {
                        "workspaceId": dest_workspace_id,
                        "artifactId": dest_lakehouse_id,
                        "rootFolder": "Tables",
                    },
                },
            },
            "policy": {"timeout": "0.12:00:00"},
        },
        "activities": activities,
    }


# ---------------------------------------------------------------- I/O (spike only)

METADATA_SQL = """SET NOCOUNT ON;
SELECT le.LandingzoneEntityId, le.SourceSchema, le.SourceName, le.IsIncremental, le.IsIncrementalColumn,
       ds.Name AS DataSourceName, ds.Type AS DataSourceType, ds.Namespace, c.ConnectionGuid,
       be.[Schema] AS BronzeSchema, be.[Name] AS BronzeName, be.PrimaryKeys,
       (SELECT TOP 1 j.[Type] FROM integration.DiscoveredEntity de
          CROSS APPLY OPENJSON(de.Columns) WITH ([Name] NVARCHAR(200), [Type] NVARCHAR(100)) j
        WHERE de.ConnectionId = ds.ConnectionId AND de.DataSourceName = ds.Name
          AND de.SourceSchema = le.SourceSchema AND de.SourceName = le.SourceName
          AND j.[Name] = le.IsIncrementalColumn) AS IncrementalColumnType
FROM integration.LandingzoneEntity le
JOIN integration.DataSource ds ON ds.DataSourceId = le.DataSourceId
JOIN integration.Connection c ON c.ConnectionId = ds.ConnectionId
JOIN integration.Lakehouse lh ON lh.LakehouseId = le.LakehouseId
LEFT JOIN integration.BronzeLayerEntity be ON be.LandingzoneEntityId = le.LandingzoneEntityId
WHERE le.DataSourceId = {ds_id} AND lh.WorkspaceGuid = '{ws}' {extra}
ORDER BY le.LandingzoneEntityId
FOR JSON PATH, INCLUDE_NULL_VALUES;"""


def read_metadata(server, database, datasource_id, metadata_workspace, entity_ids, include_inactive):
    extra = ""
    if entity_ids:
        extra += " AND le.LandingzoneEntityId IN (" + ",".join(str(int(i)) for i in entity_ids) + ")"
    if not include_inactive:
        extra += " AND le.IsActive = 1"
    sql = METADATA_SQL.format(ds_id=int(datasource_id), ws=str(uuid.UUID(metadata_workspace)), extra=extra)
    out = subprocess.run(
        ["sqlcmd", "-S", server, "-d", database, "--authentication-method", "ActiveDirectoryAzCli",
         "-h", "-1", "-y", "0", "-Q", sql],
        capture_output=True, text=True, check=True).stdout
    rows = json.loads("".join(out.split("\n")).strip() or "[]")
    for r in rows:
        r["IsIncremental"] = bool(r["IsIncremental"])
    if not rows:
        return None, []
    first = rows[0]
    datasource = {"Name": first["DataSourceName"], "Type": first["DataSourceType"],
                  "ConnectionGuid": first["ConnectionGuid"]}
    return datasource, rows


def fabric_token():
    return subprocess.run(
        ["az", "account", "get-access-token", "--resource", "https://api.fabric.microsoft.com",
         "--query", "accessToken", "-o", "tsv"],
        capture_output=True, text=True, check=True, shell=(sys.platform == "win32")).stdout.strip()


def fabric(method, path, body=None, token=None):
    url = path if path.startswith("http") else f"https://api.fabric.microsoft.com/v1/{path}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as resp:
            raw = resp.read().decode()
            return resp.status, dict(resp.headers), (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as err:
        return err.code, dict(err.headers), err.read().decode()


def wait_lro(status, headers, body, token):
    """Follow a 202 long-running operation until it finishes."""
    while status == 202 and headers.get("Location"):
        time.sleep(int(headers.get("Retry-After", "5")))
        status, headers, body = fabric("GET", headers["Location"], token=token)
        if isinstance(body, dict) and body.get("status") in ("Running", "NotStarted"):
            status = 202
        elif isinstance(body, dict) and body.get("status") == "Succeeded" and headers.get("Location"):
            status, headers, body = fabric("GET", headers["Location"], token=token)
    return status, body


def definition_parts(content):
    payload = base64.b64encode(json.dumps(content).encode()).decode()
    return {"parts": [{"path": "copyjob-content.json", "payload": payload, "payloadType": "InlineBase64"}]}


def upsert_copyjob(workspace_id, name, content, token):
    _, _, existing = fabric("GET", f"workspaces/{workspace_id}/copyJobs", token=token)
    match = [j for j in (existing or {}).get("value", []) if j["displayName"] == name]
    if match:
        job_id = match[0]["id"]
        status, headers, body = fabric("POST", f"workspaces/{workspace_id}/copyJobs/{job_id}/updateDefinition",
                                       {"definition": definition_parts(content)}, token)
        status, body = wait_lro(status, headers, body, token)
        return job_id, status, body
    status, headers, body = fabric("POST", f"workspaces/{workspace_id}/copyJobs",
                                   {"displayName": name, "description": "Generated by copyjob_generator.py (FMD spike P-033)",
                                    "definition": definition_parts(content)}, token)
    status, body = wait_lro(status, headers, body, token)
    if isinstance(body, dict) and body.get("id"):
        return body["id"], status, body
    _, _, existing = fabric("GET", f"workspaces/{workspace_id}/copyJobs", token=token)
    match = [j for j in (existing or {}).get("value", []) if j["displayName"] == name]
    return (match[0]["id"] if match else None), status, body


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--server")
    p.add_argument("--database")
    p.add_argument("--datasource-id", type=int)
    p.add_argument("--metadata-workspace", help="WorkspaceGuid of the landing lakehouse whose entities are used")
    p.add_argument("--metadata-file", help="JSON rows in the shape of METADATA_SQL, instead of the config database")
    p.add_argument("--dest-workspace", required=True)
    p.add_argument("--dest-lakehouse", required=True)
    p.add_argument("--schema-prefix", default="cj_")
    p.add_argument("--entity-ids", type=lambda s: [int(x) for x in s.split(",")], default=None)
    p.add_argument("--include-inactive", action="store_true")
    p.add_argument("--name", help="Copy job display name (default CJ_FMD_<DataSource>_<Type>)")
    p.add_argument("--apply", action="store_true", help="Create or update the Copy job (default: dry run)")
    a = p.parse_args()

    if a.metadata_file:
        with open(a.metadata_file, encoding="utf-8") as f:
            rows = json.load(f)
        datasource = {"Name": rows[0]["DataSourceName"], "Type": rows[0]["DataSourceType"],
                      "ConnectionGuid": rows[0]["ConnectionGuid"]} if rows else None
    else:
        if not all([a.server, a.database, a.datasource_id, a.metadata_workspace]):
            sys.exit("--server, --database, --datasource-id and --metadata-workspace are required without --metadata-file")
        datasource, rows = read_metadata(a.server, a.database, a.datasource_id, a.metadata_workspace,
                                         a.entity_ids, a.include_inactive)
    if not rows:
        sys.exit("No entities found")
    full, incremental = split_entities(rows)
    base = a.name or f"CJ_FMD_{datasource['Name']}_{datasource['Type']}"
    jobs = [(base, full, False), (f"{base}_INC", incremental, True)]
    token = fabric_token() if a.apply else None
    for name, entities, inc in jobs:
        if not entities:
            continue
        content = build_definition(datasource, entities, a.dest_workspace, a.dest_lakehouse, a.schema_prefix, inc)
        print(f"--- {name} ({len(entities)} entities)", file=sys.stderr)
        print(json.dumps(content, indent=2))
        if a.apply:
            job_id, status, body = upsert_copyjob(a.dest_workspace, name, content, token)
            print(f"copy job '{name}': id={job_id} status={status} body={str(body)[:300]}", file=sys.stderr)


if __name__ == "__main__":
    main()
