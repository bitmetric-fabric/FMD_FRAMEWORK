// Where the app is: the screen, an open table or run, and the environment (kept in the URL as #env=P).
import type { Environments, LoadStatusRow } from '../../../rayfin/functions/src/api-types.ts';
import { tableName } from '../monitoring/summary.ts';
import { parseEnvironment } from './environment.ts';
import type { ScreenKey } from './nav.ts';

export type Route = { screen: ScreenKey; table?: number; run?: string };

export function environmentFromHash(hash: string): string | null {
  return parseEnvironment(new URLSearchParams(hash.replace(/^#/, '')).get('env') ?? '');
}

// The environment from the URL when it exists in this installation, else the first one there is (an old link to A,
// for instance, when A has no DATA workspace).
export function pickEnvironment(wanted: string | null, available: Environments): string {
  if (wanted && (available.environments.includes(wanted) || available.developer.includes(wanted))) return wanted;
  return available.environments[0] ?? 'D';
}

// An open table or run belongs to the environment it was opened in.
export function routeAfterEnvironmentChange(route: Route): Route {
  return { screen: route.screen };
}

export type SourceNode = { source: string; total: number; errors: number; tables: LoadStatusRow[] };

export function sourceTree(rows: LoadStatusRow[], search: string): SourceNode[] {
  const needle = search.trim().toLowerCase();
  const bySource = new Map<string, LoadStatusRow[]>();
  for (const r of rows) bySource.set(r.DataSourceName, [...(bySource.get(r.DataSourceName) ?? []), r]);
  return [...bySource.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([source, all]) => ({
      source,
      total: all.length,
      errors: all.filter((t) => t.Status === 'Fout').length,
      tables: all
        .filter((t) => !needle || source.toLowerCase().includes(needle) || tableName(t.SourceSchema, t.SourceName).toLowerCase().includes(needle))
        .sort((a, b) => tableName(a.SourceSchema, a.SourceName).localeCompare(tableName(b.SourceSchema, b.SourceName))),
    }))
    .filter((n) => n.tables.length > 0);
}
