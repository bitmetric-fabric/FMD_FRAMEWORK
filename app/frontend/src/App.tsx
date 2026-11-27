// The beheer app: sidebar with menu and sources, environment tabs on top, one page at a time.
import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { EntityRow, Environments, LoadStatusRow, RunRow } from '../../rayfin/functions/src/api-types.ts';
import { DOMAIN } from './config.ts';
import { Logbook } from './pages/Logbook.tsx';
import { Overview } from './pages/Overview.tsx';
import { Placeholder } from './pages/Placeholder.tsx';
import { RunDetail } from './pages/RunDetail.tsx';
import { Runs } from './pages/Runs.tsx';
import { TableDetail } from './pages/TableDetail.tsx';
import { Tables } from './pages/Tables.tsx';
import { client, errorText, signIn, startEmbedded } from './rayfin.ts';
import { EnvTabs } from './shell/EnvTabs.tsx';
import { isProduction } from './shell/environment.ts';
import { settled } from './shell/load.ts';
import { environmentFromHash, pickEnvironment, routeAfterEnvironmentChange, type Route } from './shell/route.ts';
import { Sidebar } from './shell/Sidebar.tsx';

// runsError: the runs could not be read (a developer workspace without a registered CODE workspace, for instance);
// the other pages still work.
export type EnvData = { rows: LoadStatusRow[]; runs: RunRow[]; runsError: string | null; entities: Map<string, EntityRow>; loadedAt: Date };
export type PageProps = { environment: string; data: EnvData; go(route: Route): void; onError(text: string): void };

export const keyOf = (source: string, schema: string | null, name: string) => `${source}|${schema ?? ''}|${name}`;

export function App() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [caller, setCaller] = useState<string | null>(null);
  const [envs, setEnvs] = useState<Environments | null>(null);
  const [environment, setEnvironment] = useState<string>(() => environmentFromHash(location.hash) ?? 'D');
  const [route, setRoute] = useState<Route>({ screen: 'overview' });
  const [data, setData] = useState<EnvData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  const changeEnvironment = useCallback((e: string) => {
    setRoute(routeAfterEnvironmentChange);
    setEnvironment(e);
  }, []);

  useEffect(() => {
    startEmbedded().then((s) => setSignedIn(Boolean(s))).catch((e) => {
      setSignedIn(false);
      setError(errorText(e));
    });
  }, []);
  useEffect(() => {
    if (!signedIn) return;
    client.functions.whoAmI.invoke().then((w) => setCaller(w.caller)).catch((e) => setError(errorText(e)));
  }, [signedIn]);
  // Also on Vernieuwen while the list is still missing (a first call can time out on a paused database).
  useEffect(() => {
    if (!signedIn || envs) return;
    let current = true;
    setError(null);
    client.functions.listEnvironments.invoke().then((available) => {
      if (!current) return;
      setEnvs(available);
      setEnvironment((e) => pickEnvironment(e, available));
    }).catch((e) => current && setError(errorText(e)));
    return () => {
      current = false;
    };
  }, [signedIn, envs, round]);

  // The environment lives in the URL, so D and P can be open side by side in two browser tabs.
  useEffect(() => {
    history.replaceState(null, '', `#env=${environment}`);
  }, [environment]);
  useEffect(() => {
    const follow = () => {
      const e = environmentFromHash(location.hash);
      if (e) changeEnvironment(envs ? pickEnvironment(e, envs) : e);
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [envs, changeEnvironment]);

  useEffect(() => {
    if (!envs) return;
    let current = true;
    setError(null);
    setData(null);
    Promise.all([
      client.functions.loadStatus.invoke({ environment }),
      settled(client.functions.listRuns.invoke({ environment, days: 30 }), [] as RunRow[]),
      client.functions.loadRegistration.invoke({ domain: DOMAIN, environment }),
    ])
      .then(([rows, runs, reg]) => {
        if (!current) return;
        setData({ rows, runs: runs.value, runsError: runs.error, entities: new Map(reg.entities.map((e) => [keyOf(e.DataSourceName, e.SourceSchema, e.SourceName), e])), loadedAt: new Date() });
      })
      .catch((e) => current && setError(errorText(e)));
    return () => {
      current = false;
    };
  }, [envs, environment, round]);

  const go = useCallback((r: Route) => {
    setError(null);
    setRoute(r);
  }, []);
  const prod = isProduction(environment);

  let page: ReactElement | null = null;
  if (data) {
    const props: PageProps = { environment, data, go, onError: setError };
    const pages: Partial<Record<Route['screen'], ReactElement>> = {
      overview: <Overview {...props} />,
      tables: route.table !== undefined ? <TableDetail {...props} id={route.table} /> : <Tables {...props} />,
      runs: route.run !== undefined ? <RunDetail {...props} run={route.run} /> : <Runs {...props} />,
      logbook: <Logbook {...props} />,
    };
    page = pages[route.screen] ?? <Placeholder screen={route.screen} />;
  }

  return (
    <div className="app">
      <Sidebar route={route} rows={data?.rows ?? []} caller={caller} go={go} />
      <div className="main">
        <header className={`top${prod ? ' prod' : ''}`}>
          {envs && <EnvTabs environments={envs.environments} developer={envs.developer} value={environment} onChange={changeEnvironment} />}
          {prod && <span className="prodnote">Wijzigen vraagt bevestiging</span>}
          <div className="top-right">
            {data && (
              <span className="live">
                <span className="dot green" />
                Bijgewerkt {data.loadedAt.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            <button className="btn" title="Vernieuwen" onClick={() => setRound((r) => r + 1)}>
              <RefreshCw />
              <span className="btn-label">Vernieuwen</span>
            </button>
          </div>
        </header>
        <div className="content">
          <div className="content-inner">
            {error && <div className="banner err" role="alert">{error}</div>}
            {signedIn === false && (
              <button className="btn primary" onClick={() => signIn().then(() => setSignedIn(true)).catch((e) => setError(errorText(e)))}>Aanmelden met Fabric</button>
            )}
            {signedIn && !data && !error && <p className="muted">Laden…</p>}
            {page}
          </div>
        </div>
      </div>
    </div>
  );
}
