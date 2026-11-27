// Spike: small building blocks in the new style.
import { Check, Circle, Clock, Loader, Minus, Pause, X } from 'lucide-react';
import type { ReactElement } from 'react';
import type { LoadStatus, RunEntityRow, RunStatus } from '../../rayfin/functions/src/api-types.ts';
import type { LayerState } from './monitoring/tables.ts';

const LOAD: Record<LoadStatus, { cls: string; icon: ReactElement }> = {
  OK: { cls: 'ok', icon: <Check /> },
  Fout: { cls: 'err', icon: <X /> },
  Wachtrij: { cls: 'wait', icon: <Clock /> },
  'Nooit geladen': { cls: 'info', icon: <Circle /> },
  Uitgeschakeld: { cls: 'off', icon: <Pause /> },
};

export function LoadPill({ status }: { status: LoadStatus }) {
  const p = LOAD[status];
  return <span className={`pill ${p.cls}`}>{p.icon}{status}</span>;
}

const RUN: Record<RunStatus, { cls: string; label: string; icon: ReactElement }> = {
  Succeeded: { cls: 'ok', label: 'Geslaagd', icon: <Check /> },
  Failed: { cls: 'err', label: 'Mislukt', icon: <X /> },
  Running: { cls: 'info', label: 'Loopt', icon: <Loader /> },
  Unknown: { cls: 'off', label: 'Geen einde gelogd', icon: <Minus /> },
};

export function RunPill({ status }: { status: RunStatus }) {
  const p = RUN[status];
  return <span className={`pill ${p.cls}`}>{p.icon}{p.label}</span>;
}

export const LOAD_DOT: Record<LoadStatus, string> = { OK: 'green', Fout: 'red', Wachtrij: 'amber', 'Nooit geladen': 'grey', Uitgeschakeld: 'grey' };

const LAYER_LABEL = { L: 'Landing zone', B: 'Bronze', S: 'Silver' } as const;
const STATE_TEXT: Record<LayerState, string> = { ok: 'geladen', fout: 'waarschijnlijk hier gestopt', leeg: 'nog niet geladen' };

export function Layers({ states }: { states: Record<'L' | 'B' | 'S', LayerState> }) {
  return (
    <span className="layers">
      {(['L', 'B', 'S'] as const).map((k) => (
        <span key={k} className={`layer ${states[k]}`} title={`${LAYER_LABEL[k]}: ${STATE_TEXT[states[k]]}`}>{k}</span>
      ))}
    </span>
  );
}

// Last runs as bars, oldest left: height is the duration against the longest, colour is how it ended.
export function RunBars({ runs, slots = 10 }: { runs: Pick<RunEntityRow, 'Status' | 'DurationSeconds'>[]; slots?: number }) {
  const last = runs.slice(0, slots).reverse();
  const longest = Math.max(1, ...last.map((r) => r.DurationSeconds ?? 0));
  const empty = slots - last.length;
  return (
    <span className="bars" title={`Laatste ${last.length} runs`}>
      {Array.from({ length: empty }, (_, i) => <i key={`e${i}`} className="none" />)}
      {last.map((r, i) => (
        <i
          key={i}
          className={r.Status === 'Failed' ? 'fail' : r.Status === 'Running' ? 'run' : undefined}
          style={{ height: `${Math.max(15, ((r.DurationSeconds ?? longest) / longest) * 100)}%` }}
        />
      ))}
    </span>
  );
}
