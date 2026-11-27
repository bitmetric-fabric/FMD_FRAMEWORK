import { ArrowRight, RotateCcw } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import type { RunEntityRow } from '../../../rayfin/functions/src/api-types.ts';
import { keyOf, type PageProps } from '../App.tsx';
import { formatRows, formatWhen, runDuration, tableName } from '../monitoring/summary.ts';
import { layerStates } from '../monitoring/tables.ts';
import { client, errorText } from '../rayfin.ts';
import { LoadPill, RunBars, RunPill } from '../ui.tsx';

const LAYER: Record<RunEntityRow['EntityLayer'], string> = { Landingzone: 'Landing zone', Bronze: 'Bronze', Silver: 'Silver' };
const yes = (v: boolean | number | null | undefined) => Boolean(Number(v));

export function TableDetail({ environment, data, go, id }: PageProps & { id: number }) {
  const [tab, setTab] = useState<'overview' | 'runs' | 'settings'>('overview');
  const [runs, setRuns] = useState<RunEntityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const row = data.rows.find((r) => r.LandingzoneEntityId === id);

  useEffect(() => {
    let current = true;
    setRuns(null);
    client.functions.entityHistory.invoke({ environment, landingzoneEntityId: id, limit: 20 })
      .then((h) => current && setRuns(h))
      .catch((e) => current && setError(errorText(e)));
    return () => {
      current = false;
    };
  }, [environment, id]);

  if (!row) {
    return (
      <div className="banner err">
        Deze tabel bestaat niet in deze omgeving. <button className="link" onClick={() => go({ screen: 'tables' })}>Terug naar Tabellen</button>
      </div>
    );
  }
  const e = data.entities.get(keyOf(row.DataSourceName, row.SourceSchema, row.SourceName));
  const layers = layerStates(row);
  const lastError = runs?.find((r) => r.ErrorText);
  const settings: [string, string, string][] = [
    ['Actief', 'IsActive: een uitgeschakelde tabel wordt niet geladen.', yes(e?.IsActive) ? 'Ja' : 'Nee'],
    ['Laadwijze', 'IsIncremental: volledig laadt elke keer alles, incrementeel alleen wat nieuwer is dan de watermark.', yes(e?.IsIncremental) ? 'Incrementeel' : 'Volledig'],
    ['Watermarkkolom', 'IsIncrementalColumn: de kolom waarop een incrementele load bepaalt wat nieuw is.', e?.IsIncrementalColumn ?? '—'],
    ['Sleutel', 'PrimaryKeys: de kolommen die een rij uniek maken.', e?.PrimaryKeys ?? '—'],
    ['Historie', 'IsHistorized: bewaart in Silver elke versie van een rij (SCD type 2).', yes(e?.IsHistorized) ? 'Aan' : 'Uit'],
    ['Doel', 'Schema en naam in Bronze en Silver.', e?.TargetName ? tableName(e.TargetSchema, e.TargetName) : '—'],
    ['Kolommen', 'SourceColumns: welke bronkolommen geladen worden.', e?.SourceColumns || 'Alle'],
    ['Filter', 'SourceFilter: een voorwaarde op de bron, zonder WHERE.', e?.SourceFilter || 'Geen'],
    ['Laadgroep', 'LoadGroup: welke schedule deze tabel laadt.', e?.EntityLoadGroup || 'Die van de bron'],
    ['Cleansing Bronze', 'CleansingRules: opschoonregels bij het laden in Bronze.', e?.BronzeRules || 'Geen'],
    ['Cleansing Silver', 'CleansingRules: opschoonregels bij het laden in Silver.', e?.SilverRules || 'Geen'],
    ['Eigen notebook', 'CustomNotebookName: een eigen notebook in plaats van de standaard pipeline.', e?.CustomNotebookName || '—'],
  ];
  const flow = [
    { k: 'L' as const, label: 'Landing zone', end: row.LandingzoneLastEnd, extra: row.PendingLandingzoneFiles ? `${row.PendingLandingzoneFiles} in wachtrij` : null },
    { k: 'B' as const, label: 'Bronze', end: row.BronzeLastEnd, extra: row.PendingBronzeFiles ? `${row.PendingBronzeFiles} in wachtrij` : null },
    { k: 'S' as const, label: 'Silver', end: row.SilverLastEnd, extra: null },
  ];

  return (
    <>
      <div className="crumb">
        <button onClick={() => go({ screen: 'tables' })}>Tabellen</button> / {row.DataSourceName} / {tableName(row.SourceSchema, row.SourceName)}
      </div>
      <div className="page-head">
        <div>
          <h1 className="mono" style={{ display: 'inline' }}>{tableName(row.SourceSchema, row.SourceName)}</h1>{' '}
          <span style={{ verticalAlign: 'middle', marginLeft: 8 }}><LoadPill status={row.Status} /></span>
          <p className="lead" style={{ marginBottom: 0 }}>{row.DataSourceName} · {yes(e?.IsIncremental) ? 'incrementeel' : 'volledig'} geladen naar <span className="mono">{e?.TargetName ? tableName(e.TargetSchema, e.TargetName) : '—'}</span></p>
        </div>
        <div className="actions">
          <button className="btn" disabled title="Volgt in fase 3"><RotateCcw />Opnieuw laden</button>
        </div>
      </div>

      <div className="card card-pad" style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 16 }}>
        <div><div className="sub">LAATST GELADEN</div><div>{formatWhen(row.LastLoadDatetime)}</div></div>
        <div><div className="sub">WATERMARK</div><div className="mono">{row.LoadValue ?? '—'}</div></div>
        <div><div className="sub">LAATSTE FOUT</div><div>{formatWhen(row.LastErrorAt)}</div></div>
        <div><div className="sub">WACHTRIJ</div><div>{row.PendingLandingzoneFiles + row.PendingBronzeFiles === 1 ? '1 bestand' : `${row.PendingLandingzoneFiles + row.PendingBronzeFiles} bestanden`}</div></div>
        <div><div className="sub">LAATSTE LAADSTAPPEN</div><RunBars runs={runs ?? []} /></div>
      </div>

      <div className="tabs">
        <button className={tab === 'overview' ? 'on' : ''} onClick={() => setTab('overview')}>Overzicht</button>
        <button className={tab === 'runs' ? 'on' : ''} onClick={() => setTab('runs')}>Runs<span className="n">{runs?.length ?? '…'}</span></button>
        <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>Instellingen</button>
      </div>

      {error && <div className="banner err">{error}</div>}

      {tab === 'overview' && (
        <div className="stack">
          <div className="card">
            <div className="card-head"><span className="title">Door de lagen</span></div>
            <div className="flow">
              {flow.map((f, i) => (
                <Fragment key={f.k}>
                  {i > 0 && <ArrowRight className="flow-arrow" />}
                  <div className={`flow-step${layers[f.k] === 'fout' ? ' fout' : ''}`}>
                    <div className="k">{f.label}</div>
                    <div className="v">{layers[f.k] === 'fout' ? 'Laatste run waarschijnlijk hier gestopt' : f.end ? `Geladen ${formatWhen(f.end)}` : 'Nog niet geladen'}</div>
                    {f.extra && <div className="v muted">{f.extra}</div>}
                  </div>
                </Fragment>
              ))}
            </div>
          </div>
          <div className="grid2">
            <div className="card">
              <div className="card-head"><span className="title">Details</span></div>
              <table className="kv"><tbody>
                {settings.slice(0, 6).map(([k, term, v]) => <tr key={k}><td><span className="term" title={term}>{k}</span></td><td>{v}</td></tr>)}
              </tbody></table>
            </div>
            <div className="card">
              <div className="card-head"><span className="title">Laatste foutmelding</span></div>
              <div className="card-pad">
                {lastError ? (
                  <>
                    <div className="muted">{LAYER[lastError.EntityLayer]} · {formatWhen(lastError.StartTime)}</div>
                    <div className="error-box">{lastError.ErrorText}</div>
                  </>
                ) : (
                  <div className="muted">Geen fout in de laatste runs.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'runs' && (
        <div className="card">
          {!runs ? <div className="empty">Laden…</div> : runs.length === 0 ? <div className="empty">Nog geen runs.</div> : (
            <table className="tbl">
              <thead><tr><th>Start</th><th>Laag</th><th>Duur</th><th className="num">Rijen gelezen</th><th className="num">Rijen geschreven</th><th>Status</th></tr></thead>
              <tbody>
                {runs.map((r, i) => (
                  <Fragment key={i}>
                    <tr>
                      <td>{formatWhen(r.StartTime)}</td>
                      <td>{LAYER[r.EntityLayer]}</td>
                      <td>{runDuration(r)}</td>
                      <td className="num">{formatRows(r.RowsRead)}</td>
                      <td className="num">{formatRows(r.RowsWritten)}</td>
                      <td><RunPill status={r.Status} /></td>
                    </tr>
                    {r.ErrorText && <tr><td colSpan={6}><div className="error-box" style={{ marginTop: 0 }}>{r.ErrorText}</div></td></tr>}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <>
          <div className="banner info">Zo staat de tabel nu geregistreerd. Wijzigen vanuit de app volgt in fase 2; dan komt hier een knop "Wijzigen" met eerst een proefdraai.</div>
          <div className="card">
            <table className="kv"><tbody>
              {settings.map(([k, term, v]) => <tr key={k}><td><span className="term" title={term}>{k}</span></td><td>{v}</td></tr>)}
            </tbody></table>
          </div>
        </>
      )}
    </>
  );
}
