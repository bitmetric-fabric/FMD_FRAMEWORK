import type { RegisterResult } from '../../rayfin/functions/src/api-types.ts';
import type { Discovered, DiscoveredBySource, EntityKey, State } from './logic/types.ts';

export type Notice = { level: 'info' | 'ok' | 'error'; text: string } | null;

/** What the review remembers: which exact set of changes was dry-run, confirmed and published (see fingerprint()). */
export type Flow = {
  dryRunOf: string | null;
  confirmedFor: string | null;
  doneOf: string | null;
  result: RegisterResult | null;
  exported: string | null;
};

export type Ctx = {
  state: State;
  original: State;
  discovered: DiscoveredBySource;
  flow: Flow;
  busy: string | null;
  edit: (fn: (s: State) => void) => void;
  setDiscovered: (alias: string, tables: Record<string, Discovered>) => void;
  setFlow: (patch: Partial<Flow>) => void;
  say: (n: Notice) => void;
  run: (label: string, fn: () => Promise<void>) => Promise<void>;
  openTable: (key: EntityKey) => void;
  openSource: (alias: string | null) => void;
  reload: () => void;
};
