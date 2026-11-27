import type { PageProps } from '../App.tsx';
import { formatWhen, loadRuns, recentErrors, runDuration, summarize, tableName, formatDuration } from '../monitoring/summary.ts';
import { layerStates } from '../monitoring/tables.ts';
import { Layers, LoadPill, RunPill } from '../ui.tsx';

export function Overview({ data, go }: PageProps) {
  const runs = loadRuns(data.runs);
  const s = summarize(data.rows, runs);
  const finished = runs.filter((r) => r.DurationSeconds !== null).slice(0, 14).reverse();
  const longest = Math.max(1, ...finished.map((r) => r.DurationSeconds ?? 0));
  const errors = recentErrors(data.rows, 8);
  const bySource = [...new Set(data.rows.map((r) => r.DataSourceName))].sort().map((source) => {
    const rows = data.rows.filter((r) => r.DataSourceName === source);
    return { source, total: rows.length, failed: rows.filter((r) => r.Status === 'Fout').length, ok: rows.filter((r) => r.Status === 'OK').length };
  });

  return (
    <>
      <h1>Overzicht</h1>
      <p className="lead">Hoe het framework er in deze omgeving voor staat: welke tabellen een fout hebben, wat er in de wachtrij staat en hoe de laatste runs liepen. Klik op een tabel voor de details.</p>

      {data.runsError && <div className="banner info">De runs van deze omgeving zijn niet te lezen: {data.runsError}</div>}
      <div className="grid4">
        <div className="card card-pad tile">
          <div className="label">Actieve tabellen</div>
          <div className="value">{s.active}</div>
          <div className="note">{data.rows.length - s.active} uitgeschakeld</div>
        </div>
        <div className={`card card-pad tile${s.failed ? ' bad' : ''}`}>
          <div className="label">Met fout</div>
          <div className="value">{s.failed}</div>
          <div className="note">in de laatste run</div>
        </div>
        <div className={`card card-pad tile${s.queued ? ' warn' : ''}`}>
          <div className="label"><span className="term" title="Bestanden die geland zijn maar nog niet in Bronze of Silver verwerkt (wachtrij).">In wachtrij</span></div>
          <div className="value">{s.queued}</div>
          <div className="note">{s.neverLoaded} nog nooit geladen</div>
        </div>
        <div className={`card card-pad tile${s.lastRun?.Status === 'Failed' ? ' bad' : ''}`}>
          <div className="label">Laatste run</div>
          <div className="value">{s.lastRun ? runDuration(s.lastRun) : '—'}</div>
          <div className="note">{s.lastRun ? <>{formatWhen(s.lastRun.StartTime)} · <RunPill status={s.lastRun.Status} /></> : 'Nog geen run'}</div>
        </div>
      </div>

      <div className="grid2">
        <div className="card">
          <div className="card-head"><span className="title">Duur van de laatste {finished.length} runs</span><button className="link" onClick={() => go({ screen: 'runs' })}>Alle runs</button></div>
          <div className="card-pad">
            {finished.length === 0 ? (
              <div className="empty">Nog geen afgeronde run in de laatste 30 dagen.</div>
            ) : (
              <>
                <div className="bigbars">
                  {finished.map((r, i) => (
                    <div
                      key={r.RunGuid}
                      className={r.Status === 'Failed' ? 'fail' : i === finished.length - 1 ? 'last' : undefined}
                      style={{ height: `${Math.max(6, ((r.DurationSeconds ?? 0) / longest) * 100)}%` }}
                      title={`${formatWhen(r.StartTime)}: ${formatDuration(r.DurationSeconds)}${r.Status === 'Failed' ? ', mislukt' : ''}`}
                    />
                  ))}
                </div>
                <div className="axis"><span>{formatWhen(finished[0].StartTime)}</span><span>{formatWhen(finished[finished.length - 1].StartTime)}</span></div>
              </>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-head"><span className="title">Per bron</span></div>
          <table className="tbl">
            <tbody>
              {bySource.map((b) => (
                <tr key={b.source}>
                  <td><strong>{b.source}</strong><div className="subline">{b.total} {b.total === 1 ? 'tabel' : 'tabellen'}</div></td>
                  <td className="num">{b.failed > 0 ? <span className="bad">{b.failed} met fout</span> : <span className="muted">{b.ok} ok</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="section">
        <div className="section-head">
          <div><h2>Recente fouten</h2><p className="sub">Tabellen waarvan de laatste run mislukte, nieuwste eerst</p></div>
        </div>
        <div className="card">
          {errors.length === 0 ? (
            <div className="empty">Geen tabellen met een fout.</div>
          ) : (
            <table className="tbl">
              <thead><tr><th>Tabel</th><th>Lagen</th><th>Laatste fout</th><th>Status</th><th /></tr></thead>
              <tbody>
                {errors.map((r) => (
                  <tr key={r.LandingzoneEntityId}>
                    <td><div className="name">{tableName(r.SourceSchema, r.SourceName)}</div><div className="subline">{r.DataSourceName}</div></td>
                    <td><Layers states={layerStates(r)} /></td>
                    <td>{formatWhen(r.LastErrorAt)}</td>
                    <td><LoadPill status={r.Status} /></td>
                    <td className="num"><button className="link" onClick={() => go({ screen: 'tables', table: r.LandingzoneEntityId })}>Bekijken</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
