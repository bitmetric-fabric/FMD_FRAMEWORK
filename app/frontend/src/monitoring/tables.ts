// Helpers for the Tabellen screen. Tested in tables.test.ts.
import type { LoadStatusRow } from '../../../rayfin/functions/src/api-types.ts';
import { tableName } from './summary.ts';

export type LayerState = 'ok' | 'fout' | 'leeg';
type Layers = { L: LayerState; B: LayerState; S: LayerState };

// vw_LoadStatus knows that a table failed, not in which layer. A round runs landing zone, then Bronze, then Silver,
// so the layers that finished in the failing round have ends that rise from left to right; the first layer whose end
// drops below that of the layer before it is where the round stopped. No drop at all: the round failed at the start.
// A heuristic, like the view's own status.
export function layerStates(row: LoadStatusRow): Layers {
  const ends = [row.LandingzoneLastEnd, row.BronzeLastEnd, row.SilverLastEnd];
  const states = ends.map((e): LayerState => (e ? 'ok' : 'leeg'));
  if (row.Status === 'Fout') {
    const at = (i: number) => ends[i] ?? '';
    let failed = 0;
    for (let i = 0; i < 2; i++) {
      if (at(i + 1) < at(i)) {
        failed = i + 1;
        break;
      }
    }
    states[failed] = 'fout';
  }
  return { L: states[0], B: states[1], S: states[2] };
}

export type TableFilter = { search: string; source: string | null; status: LoadStatusRow['Status'] | null };

export function filterTables(rows: LoadStatusRow[], f: TableFilter): LoadStatusRow[] {
  const needle = f.search.trim().toLowerCase();
  return rows
    .filter((r) => (f.source === null || r.DataSourceName === f.source) && (f.status === null || r.Status === f.status))
    .filter((r) => !needle || tableName(r.SourceSchema, r.SourceName).toLowerCase().includes(needle) || r.DataSourceName.toLowerCase().includes(needle))
    .sort((a, b) => a.DataSourceName.localeCompare(b.DataSourceName) || tableName(a.SourceSchema, a.SourceName).localeCompare(tableName(b.SourceSchema, b.SourceName)));
}
