// The run bars of a table: oldest left, height is the duration against the longest run, colour is how it ended.
import type { RunBar } from '../../../rayfin/functions/src/api-types.ts';

export type Bar = { height: number; kind: 'ok' | 'fail' | 'run' | 'unknown' | 'none' };

const MIN = 15;

// runs: newest first, as the queries return them.
export function barHeights(runs: Pick<RunBar, 'Status' | 'DurationSeconds'>[], slots: number): Bar[] {
  const shown = runs.slice(0, slots).reverse();
  const longest = Math.max(0, ...shown.map((r) => r.DurationSeconds ?? 0));
  const bars: Bar[] = shown.map((r) => {
    const kind = r.Status === 'Failed' ? 'fail' : r.Status === 'Running' ? 'run' : r.Status === 'Unknown' ? 'unknown' : 'ok';
    if (r.DurationSeconds === null) return { height: r.Status === 'Running' ? 100 : MIN, kind };
    const height = longest > 0 ? Math.round((r.DurationSeconds / longest) * 100) : MIN;
    return { height: Math.max(MIN, height), kind };
  });
  return [...Array.from({ length: slots - bars.length }, (): Bar => ({ height: 0, kind: 'none' })), ...bars];
}

export function barsByTable(bars: RunBar[]): Map<number, RunBar[]> {
  const out = new Map<number, RunBar[]>();
  for (const b of bars) out.set(b.LandingzoneEntityId, [...(out.get(b.LandingzoneEntityId) ?? []), b]);
  return out;
}
