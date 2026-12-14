"""Checks for build_definition() in copyjob_generator.py. Run: python scripts/test_copyjob_generator.py"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from copyjob_generator import build_definition, source_kind, split_entities  # noqa: E402

WS, LH = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"


def entity(eid, schema, name, inc=False, ns="aw", wm_type="datetime"):
    return {"LandingzoneEntityId": eid, "SourceSchema": schema, "SourceName": name, "IsIncremental": inc,
            "IsIncrementalColumn": "ModifiedDate" if inc else None, "Namespace": ns,
            "IncrementalColumnType": wm_type if inc else None,
            "BronzeSchema": schema, "BronzeName": name}


def test_sql_full_load():
    ds = {"Name": "AdventureWorks", "Type": "ASQL_01", "ConnectionGuid": "cccc"}
    d = build_definition(ds, [entity(38, "Sales", "Currency")], WS, LH)
    src = d["properties"]["source"]
    assert src["type"] == "AzureSqlTable"
    assert src["connectionSettings"]["typeProperties"] == {"database": "AdventureWorks"}
    assert src["connectionSettings"]["externalReferences"]["connection"] == "cccc"
    dst = d["properties"]["destination"]["connectionSettings"]["typeProperties"]
    assert dst == {"workspaceId": WS, "artifactId": LH, "rootFolder": "Tables"}
    act = d["activities"][0]["properties"]
    assert act["source"]["datasetSettings"] == {"schema": "Sales", "table": "Currency"}
    assert act["destination"]["writeBehavior"] == "Overwrite"
    assert act["destination"]["datasetSettings"] == {"schema": "cj_aw", "table": "Sales_Currency"}


def test_stable_activity_id():
    ds = {"Name": "AdventureWorks", "Type": "ASQL_01", "ConnectionGuid": "cccc"}
    a = build_definition(ds, [entity(38, "Sales", "Currency")], WS, LH)["activities"][0]["id"]
    b = build_definition(ds, [entity(38, "Sales", "Currency")], WS, LH)["activities"][0]["id"]
    c = build_definition(ds, [entity(39, "Sales", "Currency")], WS, LH)["activities"][0]["id"]
    assert a == b and a != c


def test_snowflake_uses_staging():
    ds = {"Name": "FMD_BRON", "Type": "SNOWFLAKE_01", "ConnectionGuid": "ssss"}
    d = build_definition(ds, [entity(53, "TPCH", "NATION", ns="sf")], WS, LH)
    assert d["properties"]["source"]["type"] == "SnowflakeTable"
    assert d["activities"][0]["properties"]["enableStaging"] is True
    sql = build_definition({"Name": "AW", "Type": "ASQL_01", "ConnectionGuid": "c"}, [entity(38, "Sales", "Currency")], WS, LH)
    assert sql["activities"][0]["properties"]["enableStaging"] is False


def test_odata_uses_path_and_no_database():
    ds = {"Name": "northwind", "Type": "ODATA_01", "ConnectionGuid": "oooo"}
    d = build_definition(ds, [entity(88, "nw", "Customers", ns="nw")], WS, LH)
    assert d["properties"]["source"]["connectionSettings"]["typeProperties"] == {}
    assert d["activities"][0]["properties"]["source"]["datasetSettings"] == {"path": "Customers"}


def test_incremental_job_shape():
    full, inc = split_entities([entity(38, "Sales", "Currency"), entity(12, "Sales", "SalesOrderHeader", inc=True)])
    assert [e["LandingzoneEntityId"] for e in full] == [38]
    assert [e["LandingzoneEntityId"] for e in inc] == [12]
    ds = {"Name": "AdventureWorks", "Type": "ASQL_01", "ConnectionGuid": "cccc"}
    d = build_definition(ds, inc, WS, LH, incremental=True)
    assert d["properties"]["jobMode"] == "CDC" and d["properties"]["fullLoadBehavior"] == "Truncate"
    act = d["activities"][0]["properties"]
    cds = act["source"]["changeDataSettings"]
    assert cds["readMethod"] == "SnapshotPlusIncremental"
    assert cds["columns"] == [{"name": "ModifiedDate", "type": "DateTime", "physicalType": "datetime"}]
    # Unknown watermark type: refuse instead of creating a job Fabric rejects with UnknownError.
    try:
        build_definition(ds, [entity(12, "Sales", "SalesOrderHeader", inc=True, wm_type=None)], WS, LH, incremental=True)
    except ValueError:
        pass
    else:
        raise AssertionError("missing watermark type must be refused")
    assert act["destination"]["writeBehavior"] == "Append"
    # A full-load job never gets changeDataSettings, and modes are not mixed in one job.
    f = build_definition(ds, full, WS, LH)
    assert f["properties"]["jobMode"] == "Batch" and "changeDataSettings" not in f["activities"][0]["properties"]["source"]
    for wrong in ((full, True), (inc, False)):
        try:
            build_definition(ds, wrong[0], WS, LH, incremental=wrong[1])
        except ValueError:
            continue
        raise AssertionError("mixed modes must be refused")


def test_mysql_table_and_timestamp_watermark():
    ds = {"Name": "Rfam", "Type": "MYSQL_01", "ConnectionGuid": "mmmm"}
    full = build_definition(ds, [entity(1, "Rfam", "clan", ns="rfam")], WS, LH)
    assert full["properties"]["source"]["type"] == "MySqlTable"
    assert full["properties"]["source"]["connectionSettings"]["typeProperties"] == {}
    assert full["activities"][0]["properties"]["source"]["datasetSettings"] == {"table": "clan"}
    inc = build_definition(ds, [entity(2, "Rfam", "family", inc=True, ns="rfam", wm_type="timestamp")], WS, LH, incremental=True)
    col = inc["activities"][0]["properties"]["source"]["changeDataSettings"]["columns"][0]
    assert col["type"] == "DateTime" and col["physicalType"] == "timestamp"
    # In SQL Server, timestamp is rowversion: not a date-time, so refused.
    try:
        build_definition({"Name": "AW", "Type": "ASQL_01", "ConnectionGuid": "c"},
                         [entity(3, "dbo", "t", inc=True, wm_type="timestamp")], WS, LH, incremental=True)
    except ValueError:
        pass
    else:
        raise AssertionError("SQL Server timestamp must not map to DateTime")


def test_unknown_source_type():
    try:
        source_kind("FTP_01")
    except ValueError:
        pass
    else:
        raise AssertionError("unknown type must be refused")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"{len(tests)} of {len(tests)} ok")
