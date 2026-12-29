"""convert_small_numeric_columns_to_int may not touch the shared Spark session.

Notebooks started by runMultiple share one session. Switching spark.native.enabled there
broke the queries of the other Bronze notebooks. Runs without Spark:
python scripts/test_convert_own_session.py
"""
import types
from pathlib import Path
from unittest.mock import MagicMock

NOTEBOOK = Path(__file__).resolve().parents[1] / "src/NB_FMD_UTILITY_FUNCTIONS.Notebook/notebook-content.py"


class ByteType:
    def simpleString(self):
        return "tinyint"


class ShortType:
    def simpleString(self):
        return "smallint"


class LongType:
    pass


def load_function(spark):
    source = NOTEBOOK.read_text(encoding="utf-8")
    start = source.index("def convert_small_numeric_columns_to_int")
    names = {"spark": spark, "col": MagicMock(), "ByteType": ByteType, "ShortType": ShortType}
    exec("import os\n" + source[start:source.index("# METADATA", start)], names)
    return names["convert_small_numeric_columns_to_int"], names["col"]


def fake_spark(*types_):
    spark = MagicMock()
    fields = [types.SimpleNamespace(name=f"c{i}", dataType=t()) for i, t in enumerate(types_)]
    spark.read.parquet.return_value.schema.fields = fields
    spark.newSession.return_value.read.parquet.return_value.columns = [f.name for f in fields]
    return spark


# Small columns: converted in a session of its own, the shared one keeps its settings
spark = fake_spark(ByteType, LongType, ShortType)
convert, col = load_function(spark)
assert convert("Files/a/t.parquet") == "Files/a/t_converted"
session = spark.newSession.return_value
spark.conf.set.assert_not_called()
session.conf.set.assert_any_call("spark.native.enabled", "false")
session.read.parquet.assert_called_once_with("Files/a/t.parquet")
session.read.parquet.return_value.select.return_value.write.mode.return_value.parquet.assert_called_once_with("Files/a/t_converted")
assert [c.args for c in col.return_value.cast.call_args_list] == [("integer",)] * 2
assert [c.args[0] for c in col.call_args_list] == ["c0", "c1", "c2"]

# Nothing to convert: no extra session, no file
spark = fake_spark(LongType)
convert, _ = load_function(spark)
assert convert("Files/a/t.parquet") is None
spark.newSession.assert_not_called()

print("ok")
