// Small pure helpers for the monitoring screens. Tested in summary.test.ts.
import type { LoadStatusRow, RunRow } from '../../../rayfin/functions/src/api-types.ts';

export type OverviewSummary = { active: number; failed: number; queued: number; neverLoaded: number; lastRun: RunRow | null };

export function summarize(rows: LoadStatusRow[], runs: RunRow[]): OverviewSummary {
  const count = (status: LoadStatusRow['Status']) => rows.filter((r) => r.Status === status).length;
  const lastRun = runs.reduce<RunRow | null>((best, r) => (best === null || r.StartTime > best.StartTime ? r : best), null);
  return { active: rows.filter((r) => r.IsActive).length, failed: count('Fout'), queued: count('Wachtrij'), neverLoaded: count('Nooit geladen'), lastRun };
}

export function recentErrors(rows: LoadStatusRow[], limit: number): LoadStatusRow[] {
  return rows
    .filter((r) => r.Status === 'Fout')
    .sort((a, b) => (b.LastErrorAt ?? '').localeCompare(a.LastErrorAt ?? ''))
    .slice(0, limit);
}

// null means the run has no end yet.
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return 'loopt';
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} u ${String(minutes % 60).padStart(2, '0')} min`;
}

// null means unknown (older runs, or a truncated log row), which is not the same as 0.
export function formatRows(n: number | null): string {
  return n === null ? '—' : n.toLocaleString('nl-NL');
}

export function tableName(schema: string | null, name: string): string {
  return schema ? `${schema}.${name}` : name;
}

const DATE_TIME = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function formatWhen(iso: string | null): string {
  return iso ? DATE_TIME.format(new Date(iso)) : '—';
}

// Duration of a run as shown in a list: a run without an end is either still running or ended without logging it.
export function runDuration(run: Pick<RunRow, 'Status' | 'DurationSeconds'>): string {
  if (run.DurationSeconds !== null) return formatDuration(run.DurationSeconds);
  return run.Status === 'Running' ? 'loopt' : '—';
}

// The Overzicht is about loading; a discovery or maintenance run is not a "last run" there.
const NOT_A_LOAD = new Set(['PL_FMD_DISCOVER_SOURCE', 'PL_FMD_MAINTENANCE']);

export function loadRuns(runs: RunRow[]): RunRow[] {
  return runs.filter((r) => !NOT_A_LOAD.has(r.PipelineName));
}
