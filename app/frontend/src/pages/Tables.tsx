import { Filter, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { LoadStatus, RunBar } from '../../../rayfin/functions/src/api-types.ts';
import { keyOf, type PageProps } from '../App.tsx';
import { barsByTable } from '../monitoring/bars.ts';
import { formatWhen, tableName } from '../monitoring/summary.ts';
import { filterTables, layerStates } from '../monitoring/tables.ts';
import { client, errorText } from '../rayfin.ts';
import { Layers, LoadPill, RunBars } from '../ui.tsx';

const STATUSES: LoadStatus[] = ['Fout', 'Wachtrij', 'Nooit geladen', 'OK', 'Uitgeschakeld'];

export function Tables({ environment, data, go, onError }: PageProps) {
  const [search, setSearch] = useState('');
  const [source, setSource] = useState<string | null>(null);
  const [status, setStatus] = useState<LoadStatus | null>(null);
  const [mode, setMode] = useState<'all' | 'inc' | 'full'>('all');
  const [bars, setBars] = useState<Map<number, RunBar[]>>(new Map());

  const sources = useMemo(() => [...new Set(data.rows.map((r) => r.DataSourceName))].sort(), [data]);
  const incremental = (id: number) => {
    const r = data.rows.find((x) => x.LandingzoneEntityId === id)!;
    return Boolean(Number(data.entities.get(keyOf(r.DataSourceName, r.SourceSchema, r.SourceName))?.IsIncremental));
  };
  const shown = filterTables(data.rows, { search, source, status }).filter((r) => mode === 'all' || (mode === 'inc') === incremental(r.LandingzoneEntityId));

  useEffect(() => {
    let current = true;
    client.functions.listTableRunBars.invoke({ environment })
      .then((all) => current && setBars(barsByTable(all)))
      .catch((e) => current && onError(errorText(e)));
    return () => {
      current = false;
    };
  }, [environment, data, onError]);

  return (
    <>
      <h1>Tabellen</h1>
      <p className="lead">Alle geregistreerde tabellen van deze omgeving: hoe ze geladen worden, in welke laag ze staan en hoe hun laatste laadstappen liepen (één staafje per laag per load; hoogte is de duur, rood is mislukt, grijs is zonder einde). Klik op een tabel voor de details.</p>

      <div className="card filters">
        <div className="ftitle"><Filter />Filters</div>
        <div className="field">
          <label htmlFor="f-source">Bron</label>
          <select id="f-source" value={source ?? ''} onChange={(e) => setSource(e.target.value || null)}>
            <option value="">Alle</option>
            {sources.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-status">Status</label>
          <select id="f-status" value={status ?? ''} onChange={(e) => setStatus((e.target.value || null) as LoadStatus | null)}>
            <option value="">Alle</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Laadwijze</label>
          <div className="seg">
            <button className={mode === 'all' ? 'on' : ''} onClick={() => setMode('all')}>Alle</button>
            <button className={mode === 'inc' ? 'on' : ''} onClick={() => setMode('inc')}>Incrementeel</button>
            <button className={mode === 'full' ? 'on' : ''} onClick={() => setMode('full')}>Volledig</button>
          </div>
        </div>
      </div>

      <div className="toolbar">
        <span className="count">{shown.length} tabellen</span>
        <span className="muted">van {data.rows.length}</span>
        <div className="side-search" style={{ margin: '0 0 0 auto', width: 300 }}>
          <Search />
          <input placeholder="Zoek op tabel of bron" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="card">
        {shown.length === 0 ? (
          <div className="empty">Geen tabellen gevonden met deze filters.</div>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Tabel</th>
                <th>Status</th>
                <th><span className="term" title="Landing zone (L), Bronze (B) en Silver (S). Groen is geladen, rood is waar de laatste run waarschijnlijk stopte, grijs is nog niet geladen.">Lagen</span></th>
                <th>Laatst geladen</th>
                <th><span className="term" title="Tot waar de laatste incrementele load kwam.">Watermark</span></th>
                <th><span className="term" title="Eén staafje per laadstap: deze tabel in één laag (landing zone, Bronze of Silver) in één load.">Laatste laadstappen</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const e = data.entities.get(keyOf(r.DataSourceName, r.SourceSchema, r.SourceName));
                return (
                  <tr key={r.LandingzoneEntityId}>
                    <td>
                      <button className="link name" onClick={() => go({ screen: 'tables', table: r.LandingzoneEntityId })}>{tableName(r.SourceSchema, r.SourceName)}</button>
                      <div className="subline">{r.DataSourceName} · {Number(e?.IsIncremental) ? 'incrementeel' : 'volledig'}{Number(e?.IsHistorized) ? ' · historie' : ''}</div>
                    </td>
                    <td><LoadPill status={r.Status} /></td>
                    <td><Layers states={layerStates(r)} /></td>
                    <td>{formatWhen(r.LastLoadDatetime)}</td>
                    <td className="mono muted">{r.LoadValue ?? '—'}</td>
                    <td><RunBars runs={bars.get(r.LandingzoneEntityId) ?? []} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
