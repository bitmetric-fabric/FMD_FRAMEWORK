"""
Writes app/frontend/src/logic/golden.json: what the notebook logic (NB_FMD_REGISTRATION_FUNCTIONS) gives for a set of
scenarios, so the TypeScript port in the app can be tested against it (npm test in app/frontend).

Run from the repo root, and again whenever the notebook logic changes:  python scripts/registration_golden.py
"""
import contextlib, copy, hashlib, html, io, json, re, traceback
from pathlib import Path

REPO = Path(__file__).parent.parent
NOTEBOOK = (REPO / "src/NB_FMD_REGISTRATION_FUNCTIONS.Notebook/notebook-content.py").read_text(encoding="utf-8")
OUT = REPO / "app/frontend/src/logic/golden.json"


def cell_with(marker):
    cells = re.split(r"^# CELL \*+\n", NOTEBOOK, flags=re.M)[1:]
    found = [re.split(r"^# METADATA \*+", c, flags=re.M)[0] for c in cells if marker in c]
    assert len(found) == 1, f"{marker}: {len(found)} cells"
    return "\n".join(l for l in found[0].split("\n") if not l.startswith("%"))


scope = {"hashlib": hashlib, "json": json, "re": re, "html": html, "copy": copy, "io": io, "contextlib": contextlib, "traceback": traceback}
exec(compile(cell_with("def build_state"), "registration logic", "exec"), scope)

# ---- fixture: the rows sp_RegisterEntities wrote, as the configdb returns them -------------------------------
SOURCES = [
    {"ConnectionName": "CON_AW_SQL", "DataSourceName": "AdventureWorks", "Namespace": "aw", "DataSourceType": "ASQL_01", "LoadGroup": None},
    {"ConnectionName": "CON_SF", "DataSourceName": "ANALYTICS", "Namespace": "sf", "DataSourceType": "SNOWFLAKE_01", "LoadGroup": "dagelijks"},
    {"ConnectionName": "CON_NB", "DataSourceName": "NB1", "Namespace": "nb", "DataSourceType": "NOTEBOOK", "LoadGroup": None},
]
CONNECTIONS = [{"Name": "CON_AW_SQL", "Type": "SQL"}, {"Name": "CON_SF", "Type": "SNOWFLAKE"}, {"Name": "CON_NB", "Type": "NOTEBOOK"}]


def entity_row(source, schema, name, pk, **kw):
    row = {"Namespace": source["Namespace"], "DataSourceName": source["DataSourceName"], "DataSourceType": source["DataSourceType"],
           "ConnectionName": source["ConnectionName"], "SourceSchema": schema, "SourceName": name, "FileName": f"{schema}_{name}",
           "FileType": "delta" if source["DataSourceType"] == "SNOWFLAKE_01" else "parquet", "IsIncremental": False, "IsIncrementalColumn": None,
           "IsActive": True, "CustomNotebookName": None, "TargetSchema": schema, "TargetName": name, "PrimaryKeys": pk, "BronzeRules": None,
           "SilverRules": None, "IsHistorized": False, "EntityLoadGroup": None, "SourceColumns": None, "SourceFilter": None, "Watermark": None}
    row.update(kw)
    return row


AW, SF, NB = SOURCES
ENTITIES = [
    entity_row(AW, "SalesLT", "Customer", "CustomerID", IsIncremental=True, IsIncrementalColumn="ModifiedDate", Watermark="2026-01-01",
               BronzeRules=json.dumps([{"function": "normalize_text", "columns": "FirstName;LastName", "parameters": {"case": "title"}}])),
    entity_row(AW, "SalesLT", "Product", "ProductID", SilverRules=json.dumps([{"function": "deduplicate_keys", "columns": "ProductID", "parameters": {}}])),
    entity_row(SF, "PUBLIC", "ORDERS", "ORDER_ID", IsHistorized=True, EntityLoadGroup="uurlijks"),
    entity_row(NB, "custom", "Feed", "Id", CustomNotebookName="NB_CUSTOM_FEED"),
]
DISCOVERED = {  # alias -> [(schema, name, columns, primary keys)]
    "AW": [("SalesLT", "Customer", [("CustomerID", "int"), ("FirstName", "nvarchar"), ("LastName", "nvarchar"), ("ModifiedDate", "datetime")], "CustomerID"),
           ("SalesLT", "Product", [("ProductID", "int"), ("Name", "nvarchar")], "ProductID"),
           ("SalesLT", "Address", [("AddressID", "int"), ("City", "nvarchar")], "AddressID")],
    "SF": [("PUBLIC", "ORDERS", [("ORDER_ID", "NUMBER"), ("ORDER_TS", "TIMESTAMP_NTZ"), ("ORDER_DAY", "DATE")], "ORDER_ID"),
           ("PUBLIC", "SHIFTS", [("SHIFT_ID", "NUMBER"), ("TIJD", "TIME"), ("WORKED", "NUMBER")], "SHIFT_ID")],
}

# ---- scenarios: edits applied by this script and by the TypeScript test -------------------------------------
K = lambda a, s, n: [a, s, n]
SCENARIOS = [
    {"name": "untouched", "ops": []},
    {"name": "edit a registered table", "ops": [
        {"op": "set", "key": K("AW", "SalesLT", "Product"), "field": "PrimaryKeys", "value": "ProductID,Name"},
        {"op": "set", "key": K("AW", "SalesLT", "Product"), "field": "LoadGroup", "value": "snel"},
        {"op": "set", "key": K("SF", "PUBLIC", "ORDERS"), "field": "IsActive", "value": 0}]},
    {"name": "a changed source writes all its tables", "ops": [
        {"op": "source", "alias": "AW", "field": "LoadGroup", "value": "nachtelijk"},
        {"op": "source", "alias": "AW", "field": "HistoryDays", "value": 30}]},
    {"name": "new tables with defaults", "ops": [
        {"op": "new", "alias": "AW", "schema": "SalesLT", "name": "Address"}, {"op": "select", "key": K("AW", "SalesLT", "Address")},
        {"op": "new", "alias": "SF", "schema": "PUBLIC", "name": "SHIFTS"}, {"op": "select", "key": K("SF", "PUBLIC", "SHIFTS")}]},
    {"name": "snowflake TIME column without a cast", "ops": [
        {"op": "new", "alias": "SF", "schema": "PUBLIC", "name": "SHIFTS"}, {"op": "select", "key": K("SF", "PUBLIC", "SHIFTS")},
        {"op": "set", "key": K("SF", "PUBLIC", "SHIFTS"), "field": "SourceColumns", "value": "SHIFT_ID,WORKED"}]},
    {"name": "snowflake TIME column with a cast", "ops": [
        {"op": "new", "alias": "SF", "schema": "PUBLIC", "name": "SHIFTS"}, {"op": "select", "key": K("SF", "PUBLIC", "SHIFTS")},
        {"op": "set", "key": K("SF", "PUBLIC", "SHIFTS"), "field": "SourceColumns", "value": "SHIFT_ID,TIJD::VARCHAR,WORKED"}]},
    {"name": "cast on a non-snowflake source and a filter with a semicolon", "ops": [
        {"op": "set", "key": K("AW", "SalesLT", "Product"), "field": "SourceColumns", "value": "ProductID,Name::VARCHAR"},
        {"op": "set", "key": K("AW", "SalesLT", "Product"), "field": "SourceFilter", "value": "Name <> 'x'; DROP TABLE y"}]},
    {"name": "columns and filter on a type that does not take them", "ops": [
        {"op": "set", "key": K("NB", "custom", "Feed"), "field": "SourceColumns", "value": "Id"},
        {"op": "set", "key": K("NB", "custom", "Feed"), "field": "CustomNotebookName", "value": ""}]},
    {"name": "primary key and watermark not in the picked columns", "ops": [
        {"op": "set", "key": K("AW", "SalesLT", "Customer"), "field": "SourceColumns", "value": "FirstName,Bogus"}]},
    {"name": "unknown primary key and watermark", "ops": [
        {"op": "set", "key": K("AW", "SalesLT", "Customer"), "field": "PrimaryKeys", "value": "customerid,Nope"},
        {"op": "set", "key": K("AW", "SalesLT", "Customer"), "field": "IsIncrementalColumn", "value": "Gone"}]},
    {"name": "incremental without a column", "ops": [
        {"op": "set", "key": K("AW", "SalesLT", "Product"), "field": "IsIncremental", "value": 1}]},
    {"name": "snowflake watermark must be DATE or TIMESTAMP", "ops": [
        {"op": "set", "key": K("SF", "PUBLIC", "ORDERS"), "field": "IsIncremental", "value": 1},
        {"op": "set", "key": K("SF", "PUBLIC", "ORDERS"), "field": "IsIncrementalColumn", "value": "ORDER_ID"}]},
    {"name": "two tables on one target", "ops": [
        {"op": "new", "alias": "AW", "schema": "SalesLT", "name": "Address"}, {"op": "select", "key": K("AW", "SalesLT", "Address")},
        {"op": "set", "key": K("AW", "SalesLT", "Address"), "field": "TargetName", "value": "Customer"}]},
    {"name": "cleansing rules: replace, clear, invalid", "ops": [
        {"op": "mode", "key": K("AW", "SalesLT", "Customer"), "layer": "Bronze", "mode": "replace",
         "rules": [{"function": "normalize_text", "columns": "FirstName;Missing", "parameters": {"case": "shout"}},
                   {"function": "exclude_rows", "columns": "LastName", "parameters": {}},
                   {"function": "my_custom", "columns": "", "parameters": {}}]},
        {"op": "mode", "key": K("AW", "SalesLT", "Product"), "layer": "Silver", "mode": "clear", "rules": []},
        {"op": "mode", "key": K("SF", "PUBLIC", "ORDERS"), "layer": "Silver", "mode": "replace", "rules": []}]},
    {"name": "cleansing rule with valid parameters", "ops": [
        {"op": "mode", "key": K("AW", "SalesLT", "Customer"), "layer": "Silver", "mode": "replace",
         "rules": [{"function": "parse_datetime", "columns": "ModifiedDate", "parameters": {"target_type": "date", "formats": ["dd/MM/yyyy"], "into": "D"}},
                   {"function": "clamp_min_date", "columns": "ModifiedDate", "parameters": {"min": "1900-01-01", "inclusive": True}}]}]},
]


def find(state, key):
    return next(e for e in state["entities"] if [e["Source"], e["SourceSchema"], e["SourceName"]] == key)


def discovered_for(alias, schema, name):
    for s, n, cols, pk in DISCOVERED.get(alias, []):
        if (s, n) == (schema, name):
            return {"ObjectType": "BASE TABLE", "Columns": [{"Name": c, "Type": t} for c, t in cols], "PrimaryKeys": pk, "DiscoveredAt": None}
    return None


def run(scenario):
    state = scope["build_state"]("INTEGRATION", "D", "TRIAL INTEGRATION DATA (D)", SOURCES, ENTITIES)
    state["connections"] = CONNECTIONS
    original = copy.deepcopy(state)
    discovered = {alias: {(s, n): discovered_for(alias, s, n) for s, n, _, _ in tables} for alias, tables in DISCOVERED.items()}
    for o in scenario["ops"]:
        if o["op"] == "set":
            find(state, o["key"])[o["field"]] = o["value"]
        elif o["op"] == "select":
            find(state, o["key"])["Selected"] = True
        elif o["op"] == "source":
            next(s for s in state["sources"] if s["Source"] == o["alias"])[o["field"]] = o["value"]
        elif o["op"] == "new":
            source = next(s for s in state["sources"] if s["Source"] == o["alias"])
            state["entities"].append(scope["new_entity"](source, o["schema"], o["name"], discovered_for(o["alias"], o["schema"], o["name"])))
        elif o["op"] == "mode":
            e = find(state, o["key"])
            e[f"{o['layer']}Mode"], e[f"{o['layer']}Rules"] = o["mode"], o["rules"]
    sources, entities = scope["build_payload"](state, original)
    return {"name": scenario["name"], "ops": scenario["ops"], "payload": {"sources": sources, "entities": entities},
            "problems": scope["validate_state"](state, original, discovered), "exported": scope["export_tables"](sources, entities),
            "statuses": {"|".join(scope["entity_key"](e)): scope["table_status"](e, original) for e in state["entities"]}}


golden = {
    "data": {"workspaceName": "TRIAL INTEGRATION DATA (D)", "workspaceGuid": "00000000-0000-0000-0000-000000000001", "sources": SOURCES, "entities": ENTITIES},
    "connections": CONNECTIONS,
    "discovered": [{"alias": a, "schema": s, "name": n, "Columns": [{"Name": c, "Type": t} for c, t in cols], "PrimaryKeys": pk, "ObjectType": "BASE TABLE"}
                   for a, tables in DISCOVERED.items() for s, n, cols, pk in tables],
    "scenarios": [run(s) for s in SCENARIOS],
}
OUT.write_text(json.dumps(golden, indent=1) + "\n", encoding="utf-8", newline="\n")
print(f"{len(golden['scenarios'])} scenarios -> {OUT.relative_to(REPO)}")
