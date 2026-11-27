// One run: every table and layer it touched, with the error under a failed step.
import { Fragment, useEffect, useState } from 'react';
import type { RunEntityRow } from '../../../rayfin/functions/src/api-types.ts';
import type { PageProps } from '../App.tsx';
import { formatRows, formatWhen, runDuration, tableName } from '../monitoring/summary.ts';
import { client, errorText } from '../rayfin.ts';
import { RunPill } from '../ui.tsx';

const LAYERS: { key: RunEntityRow['EntityLayer']; label: string }[] = [
  { key: 'Landingzone', label: 'Landing zone' },
  { key: 'Bronze', label: 'Bronze' },
  { key: 'Silver', label: 'Silver' },
];

export function RunDetail({ environment, data, go, onError, run }: PageProps & { run: string }) {
  const [rows, setRows] = useState<RunEntityRow[] | null>(null);
  const found = data.runs.find((r) => r.RunGuid === run);

  useEffect(() => {
    if (!found) return;
    let current = true;
    client.functions.runEntities.invoke({ environment, runGuid: run })
      .then((r) => current && setRows(r))
      .catch((e) => current && onError(errorText(e)));
    return () => {
      current = false;
    };
  }, [environment, run, found, onError]);

  if (!found) {
    return (
      <div className="banner err">
        Deze run bestaat niet in deze omgeving of valt buiten de laatste 30 dagen. <button className="link" onClick={() => go({ screen: 'runs' })}>Terug naar Laden &amp; runs</button>
      </div>
    );
  }

  return (
    <>
      <div className="crumb"><button onClick={() => go({ screen: 'runs' })}>Laden &amp; runs</button> / {formatWhen(found.StartTime)}</div>
      <div className="page-head">
        <div>
          <h1 style={{ display: 'inline' }}>Run van {formatWhen(found.StartTime)}</h1>{' '}
          <span style={{ verticalAlign: 'middle', marginLeft: 8 }}><RunPill status={found.Status} /></span>
          <p className="lead" style={{ marginBottom: 0 }}>Alle tabellen en lagen van deze run. Klik op een tabel in de landing zone voor de details van die tabel.</p>
        </div>
      </div>

      <div className="card card-pad" style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 16 }}>
        <div><div className="sub">PIPELINE</div><div className="mono">{found.PipelineName}</div></div>
        <div><div className="sub">DUUR</div><div>{runDuration(found)}</div></div>
        <div><div className="sub">EINDE</div><div>{formatWhen(found.EndTime)}</div></div>
        <div><div className="sub">LAADSTAPPEN</div><div>{found.Entities}</div></div>
        <div><div className="sub">MET FOUT</div><div className={found.FailedEntities ? 'bad' : undefined}>{found.FailedEntities}</div></div>
      </div>

      <div className="section">
        {!rows ? (
          <p className="muted">Laden…</p>
        ) : rows.length === 0 ? (
          <div className="card"><div className="empty">Geen tabellen gelogd voor deze run.</div></div>
        ) : (
          <div className="stack">
            {LAYERS.map((layer) => {
              const inLayer = rows.filter((r) => r.EntityLayer === layer.key);
              if (inLayer.length === 0) return null;
              return (
                <div className="card" key={layer.key}>
                  <div className="card-head">
                    <span className="title">{layer.label}</span>
                    <span className="muted">{inLayer.length} {inLayer.length === 1 ? 'tabel' : 'tabellen'} · {inLayer.filter((r) => r.Status === 'Failed').length} met fout</span>
                  </div>
                  <table className="tbl">
                    <thead><tr><th>Tabel</th><th>Start</th><th>Duur</th><th className="num">Rijen gelezen</th><th className="num">Rijen geschreven</th><th>Status</th></tr></thead>
                    <tbody>
                      {inLayer.map((r, i) => {
                        const name = r.EntityName ? tableName(r.EntitySchema, r.EntityName) : `#${r.EntityId}`;
                        return (
                          <Fragment key={`${r.PipelineRunGuid}-${r.EntityId}-${i}`}>
                            <tr>
                              <td>
                                {layer.key === 'Landingzone' && data.rows.some((t) => t.LandingzoneEntityId === r.EntityId)
                                  ? <button className="link name" onClick={() => go({ screen: 'tables', table: r.EntityId })}>{name}</button>
                                  : <span className="name">{name}</span>}
                              </td>
                              <td>{formatWhen(r.StartTime)}</td>
                              <td>{runDuration(r)}</td>
                              <td className="num">{formatRows(r.RowsRead)}</td>
                              <td className="num">{formatRows(r.RowsWritten)}</td>
                              <td><RunPill status={r.Status} /></td>
                            </tr>
                            {r.ErrorText && <tr><td colSpan={6}><div className="error-box" style={{ marginTop: 0 }}>{r.ErrorText}</div></td></tr>}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
