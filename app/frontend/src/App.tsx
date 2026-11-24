import { Database, GitCompareArrows, Moon, Plus, RefreshCw, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { WhoAmI } from '../../rayfin/functions/src/api-types.ts';
import type { Ctx, Flow, Notice } from './ctx.ts';
import { describeSourceChanges } from './logic/changes.ts';
import { buildState, entitiesToRegister, tableStatus } from './logic/state.ts';
import type { Discovered, DiscoveredBySource, EntityKey, State } from './logic/types.ts';
import { client, errorText, signIn, startEmbedded } from './rayfin.ts';
import { Review } from './views/Review.tsx';
import { SourceDrawer } from './views/SourceDrawer.tsx';
import { TableDrawer } from './views/TableDrawer.tsx';
import { TablesView } from './views/TablesView.tsx';

const EMPTY_FLOW: Flow = { dryRunOf: null, confirmedFor: null, doneOf: null, result: null, exported: null };
const ENVIRONMENT = /^(?:[DTAP]|DEV_[A-Za-z0-9_-]+)$/;
const ENV_NAME: Record<string, string> = { D: 'Ontwikkeling', T: 'Test', A: 'Acceptatie', P: 'Productie' };
const envName = (e: string) => ENV_NAME[e] ?? e;

function themeFromStorage(): boolean {
  try {
    const stored = localStorage.getItem('fmd-theme');
    if (stored) return stored === 'dark';
  } catch { /* storage blocked: follow the system */ }
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

export function App() {
  const [signedIn, setSignedIn] = useState(false);
  const [who, setWho] = useState<WhoAmI | null>(null);
  const [dark, setDark] = useState(themeFromStorage);
  const [domain, setDomain] = useState('INTEGRATION');
  const [environment, setEnvironment] = useState('D');
  const [state, setState] = useState<State | null>(null);
  const [original, setOriginal] = useState<State | null>(null);
  const [discovered, setDiscoveredAll] = useState<DiscoveredBySource>({});
  const [flow, setFlowAll] = useState<Flow>(EMPTY_FLOW);
  const [notice, say] = useState<Notice>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [table, setTable] = useState<EntityKey | null>(null);
  const [sourceDrawer, setSourceDrawer] = useState<string | null | undefined>(undefined); // undefined = closed, null = new
  const [reviewing, setReviewing] = useState(false);
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    startEmbedded().then((s) => s && setSignedIn(true)).catch((e) => say({ level: 'error', text: errorText(e) }));
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('fmd-theme', dark ? 'dark' : 'light'); } catch { /* not kept: fine */ }
  }, [dark]);
  useEffect(() => {
    if (signedIn) client.functions.whoAmI.invoke().then(setWho).catch((e) => say({ level: 'error', text: errorText(e) }));
  }, [signedIn]);
  useEffect(() => {
    if (notice?.level !== 'ok') return;
    const t = setTimeout(() => say((n) => (n === notice ? null : n)), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      say({ level: 'error', text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }, []);

  const pending = state && original ? entitiesToRegister(state, original).length + describeSourceChanges(state, original).filter((c) => c.kind === 'new').length : 0;

  const open = useCallback((d: string, env: string) => {
    if (!ENVIRONMENT.test(env)) return say({ level: 'error', text: 'Kies een omgeving: D, T, A, P of DEV_<NAAM>.' });
    if (pending > 0 && !window.confirm(`Je hebt ${pending} wijziging(en) die nog niet gepubliceerd zijn. Opnieuw openen gooit ze weg. Doorgaan?`)) return;
    void run('Openen', async () => {
      const [data, connections] = await Promise.all([
        client.functions.loadRegistration.invoke({ domain: d.trim(), environment: env }),
        client.functions.listConnections.invoke(),
      ]);
      const next = buildState(d.trim(), env, data, connections);
      setState(next);
      setOriginal(structuredClone(next));
      setDiscoveredAll({});
      setFlowAll(EMPTY_FLOW);
      setTable(null);
      setReviewing(false);
      setSwitching(false);
      setSource((s) => (s && next.sources.some((x) => x.Source === s) ? s : next.sources[0]?.Source ?? null));
      say(null);
    });
  }, [pending, run]);

  const edit = useCallback((fn: (s: State) => void) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  }, []);
  const setDiscovered = useCallback((alias: string, tables: Record<string, Discovered>) => setDiscoveredAll((d) => ({ ...d, [alias]: tables })), []);
  const setFlow = useCallback((patch: Partial<Flow>) => setFlowAll((f) => ({ ...f, ...patch })), []);
  const closeTable = useCallback(() => setTable(null), []);
  const closeSource = useCallback(() => setSourceDrawer(undefined), []);
  const closeReview = useCallback(() => setReviewing(false), []);

  const ctx: Ctx | null = useMemo(() => (state && original ? {
    state, original, discovered, flow, busy, edit, setDiscovered, setFlow, say, run,
    openTable: setTable, openSource: (a) => setSourceDrawer(a), reload: () => open(state.domain, state.environment),
  } : null), [state, original, discovered, flow, busy, edit, setDiscovered, setFlow, run, open]);

  const themeButton = (
    <button type="button" className="icon-btn" onClick={() => setDark((d) => !d)} aria-label={dark ? 'Lichte weergave' : 'Donkere weergave'}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );

  if (!ctx) {
    return (
      <div className="welcome">
        <div className="welcome-panel">
          <div className="brand-mark" aria-hidden><Database size={22} /></div>
          <h1>Bronnen en tabellen registreren</h1>
          <p>Kies welk domein en welke omgeving je wilt bekijken. Er wordt alleen gelezen; wijzigingen publiceer je later zelf, na een proefdraai.</p>
          <ContextForm domain={domain} environment={environment} setDomain={setDomain} setEnvironment={setEnvironment}
            disabled={!signedIn || busy !== null} busy={busy !== null} onOpen={() => open(domain, environment)} />
          {!signedIn && (
            <button type="button" className="btn" onClick={() => signIn().then(() => setSignedIn(true)).catch((e) => say({ level: 'error', text: errorText(e) }))}>
              Aanmelden met Fabric
            </button>
          )}
          {notice?.level === 'error' && <div className="banner error" role="alert">{notice.text}</div>}
        </div>
        <div className="welcome-theme">{themeButton}</div>
      </div>
    );
  }

  const { state: s, original: o } = ctx;
  const counts = (alias: string) => {
    const list = s.entities.filter((e) => e.Source === alias);
    return { registered: list.filter((e) => e.Registered).length, pending: list.filter((e) => ['changed', 'selected'].includes(tableStatus(e, o))).length };
  };
  const sourceChanges = new Map(describeSourceChanges(s, o).map((c) => [c.alias, c]));
  const current = s.sources.find((x) => x.Source === source) ?? s.sources[0];

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand"><Database size={18} aria-hidden /> FMD registratie</div>
        <div className="context">
          <button type="button" className="context-btn" onClick={() => setSwitching((v) => !v)} aria-expanded={switching}>
            <span className="ctx-domain">{s.domain}</span>
            <span className={`env env-${s.environment.startsWith('DEV_') ? 'dev' : s.environment}`}>{envName(s.environment)}</span>
          </button>
          <span className="ctx-ws" title="De DATA-werkruimte waarin geregistreerd wordt">{s.workspace}</span>
          {switching && (
            <div className="popover">
              <ContextForm domain={domain} environment={environment} setDomain={setDomain} setEnvironment={setEnvironment}
                disabled={busy !== null} busy={busy === 'Openen'} onOpen={() => open(domain, environment)} />
            </div>
          )}
        </div>
        <div className="topbar-end">
          <button type="button" className="icon-btn" onClick={ctx.reload} disabled={busy !== null} aria-label="Opnieuw lezen uit de configdb" title="Opnieuw lezen uit de configdb">
            <RefreshCw size={18} className={busy === 'Openen' ? 'spin' : ''} />
          </button>
          {themeButton}
          <button type="button" className={`changes-btn${pending > 0 ? ' has' : ''}`} onClick={() => setReviewing(true)}>
            <GitCompareArrows size={17} aria-hidden />
            {pending === 0 ? 'Geen wijzigingen' : pending === 1 ? '1 wijziging' : `${pending} wijzigingen`}
          </button>
        </div>
      </header>

      <nav className="sources" aria-label="Bronnen">
        <h2>Bronnen</h2>
        <ul>
          {s.sources.map((x) => {
            const c = counts(x.Source);
            const changed = sourceChanges.has(x.Source) || c.pending > 0;
            return (
              <li key={x.Source}>
                <button type="button" className={x.Source === current?.Source ? 'on' : ''} onClick={() => { setSource(x.Source); setTable(null); }}>
                  <span className="src-name">{x.DataSourceName}</span>
                  <span className="src-meta">{x.Source} <span className="src-type">{x.DataSourceType}</span></span>
                  <span className="src-count" aria-label={`${c.registered} tabellen geregistreerd`}>{c.registered}</span>
                  {changed && <span className="dot" aria-label="heeft wijzigingen" />}
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn ghost add-source" onClick={() => setSourceDrawer(null)}><Plus size={16} /> Bron toevoegen</button>
        {who && <p className="whoami">Aangemeld als {who.caller ?? 'onbekend'}</p>}
      </nav>

      <main className="main">
        {notice?.level === 'error' && (
          <div className="banner error" role="alert">
            <span>{notice.text}</span>
            <button type="button" className="link" onClick={() => say(null)}>Sluiten</button>
          </div>
        )}
        {current ? <TablesView key={current.Source} ctx={ctx} source={current} /> : (
          <div className="empty">
            <h2>Nog geen bronnen in deze werkruimte</h2>
            <p>Voeg een bron toe om tabellen te kunnen ophalen en registreren.</p>
            <button type="button" className="btn primary" onClick={() => setSourceDrawer(null)}><Plus size={16} /> Bron toevoegen</button>
          </div>
        )}
      </main>

      {notice && notice.level !== 'error' && <div className={`toast ${notice.level}`} role="status">{notice.text}</div>}
      {table && s.entities.some((e) => `${e.Source}\u0000${e.SourceSchema}\u0000${e.SourceName}` === table) && <TableDrawer ctx={ctx} entityKeyValue={table} onClose={closeTable} />}
      {sourceDrawer !== undefined && <SourceDrawer ctx={ctx} alias={sourceDrawer} onClose={closeSource} onSaved={(a) => { setSource(a); setSourceDrawer(undefined); }} />}
      {reviewing && <Review ctx={ctx} onClose={closeReview} />}
    </div>
  );
}

function ContextForm({ domain, environment, setDomain, setEnvironment, onOpen, disabled, busy }: {
  domain: string; environment: string; setDomain: (v: string) => void; setEnvironment: (v: string) => void; onOpen: () => void; disabled: boolean; busy: boolean;
}) {
  const usual = ['D', 'T', 'A', 'P'];
  const other = !usual.includes(environment);
  return (
    <form className="context-form" onSubmit={(e) => { e.preventDefault(); onOpen(); }}>
      <div className="field">
        <label htmlFor="ctx-domain">Domein</label>
        <input id="ctx-domain" type="text" value={domain} onChange={(e) => setDomain(e.target.value)} autoComplete="off" />
      </div>
      <div className="field">
        <span className="label" id="ctx-env-label">Omgeving</span>
        <div className="segmented" role="radiogroup" aria-labelledby="ctx-env-label">
          {usual.map((e) => (
            <button key={e} type="button" role="radio" aria-checked={environment === e} onClick={() => setEnvironment(e)} title={envName(e)}>{e}</button>
          ))}
          <button type="button" role="radio" aria-checked={other} onClick={() => setEnvironment('DEV_')}>Eigen</button>
        </div>
        {other && <input type="text" value={environment} onChange={(e) => setEnvironment(e.target.value.toUpperCase())} aria-label="Eigen omgeving, DEV_<NAAM>" placeholder="DEV_<NAAM>" />}
      </div>
      <button type="submit" className="btn primary" disabled={disabled}>{busy ? 'Bezig met openen…' : 'Openen'}</button>
    </form>
  );
}
