// The run history of this environment. Starting a load follows in phase 3.
import { useState } from 'react';
import type { PageProps } from '../App.tsx';
import { formatWhen, runDuration } from '../monitoring/summary.ts';
import { RunPill } from '../ui.tsx';

const WINDOWS = [
  { days: 1, label: 'Laatste 24 uur' },
  { days: 7, label: 'Laatste 7 dagen' },
  { days: 30, label: 'Laatste 30 dagen' },
];

export function Runs({ data, go }: PageProps) {
  const [days, setDays] = useState(7);
  // The app already holds 30 days of runs; a shorter window is a filter, not a new call.
  const since = Date.now() - days * 86_400_000;
  const runs = data.runs.filter((r) => Date.parse(r.StartTime) >= since);

  return (
    <>
      <h1>Laden &amp; runs</h1>
      <p className="lead">Elke run van het framework in deze omgeving: wanneer hij liep, hoe lang, en hoeveel stappen er misgingen. Klik op een starttijd voor alle tabellen en lagen van die run.</p>

      {data.runsError && <div className="banner info">De runs van deze omgeving zijn niet te lezen: {data.runsError}</div>}
      <div className="toolbar">
        <div className="seg" role="tablist" aria-label="Periode">
          {WINDOWS.map((w) => (
            <button key={w.days} role="tab" aria-selected={days === w.days} className={days === w.days ? 'on' : ''} onClick={() => setDays(w.days)}>{w.label}</button>
          ))}
        </div>
        <span className="count" style={{ marginLeft: 12 }}>{runs.length} runs</span>
        <span className="muted" style={{ marginLeft: 'auto' }}>Laden starten volgt in fase 3; start een load zolang via de pipeline in Fabric.</span>
      </div>

      <div className="card">
        {runs.length === 0 ? (
          <div className="empty">Geen runs in deze periode.</div>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Start</th>
                <th>Pipeline</th>
                <th>Duur</th>
                <th>Status</th>
                <th className="num"><span className="term" title="Aantal stappen in deze run: één per tabel per laag (landing zone, Bronze, Silver).">Laadstappen</span></th>
                <th className="num">Met fout</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.RunGuid}>
                  <td><button className="link" onClick={() => go({ screen: 'runs', run: r.RunGuid })}>{formatWhen(r.StartTime)}</button></td>
                  <td className="mono">{r.PipelineName}</td>
                  <td>{runDuration(r)}</td>
                  <td><RunPill status={r.Status} /></td>
                  <td className="num">{r.Entities}</td>
                  <td className="num">{r.FailedEntities > 0 ? <span className="bad">{r.FailedEntities}</span> : 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
