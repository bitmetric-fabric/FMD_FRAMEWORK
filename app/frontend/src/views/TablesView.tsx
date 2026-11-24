import { CloudDownload, History, Pencil, Search, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Ctx } from '../ctx.ts';
import { entityKey, newEntity, tableKey, tableStatus } from '../logic/state.ts';
import type { Discovered, Entity, EntityKey, Source } from '../logic/types.ts';
import { client, sleep } from '../rayfin.ts';
import { Badge, Switch, type Status } from '../ui.tsx';

const FINISHED = ['Completed', 'Failed', 'Cancelled', 'Deduped'];
const FILTERS: [Status | 'all', string][] = [['all', 'Alle'], ['registered', 'Geregistreerd'], ['new', 'Niet geregistreerd'], ['selected', 'Wordt toegevoegd'], ['changed', 'Gewijzigd']];

export function TablesView({ ctx, source }: { ctx: Ctx; source: Source }) {
  const { state, original, discovered, busy, edit, say, run } = ctx;
  const latest = useRef(state);
  latest.current = state;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [picked, setPicked] = useState<Set<EntityKey>>(new Set());
  const [progress, setProgress] = useState<string | null>(null);
  const [groupText, setGroupText] = useState<string | null>(null);

  const found = discovered[source.Source];
  const all = state.entities.filter((e) => e.Source === source.Source);
  const statusOf = (e: Entity) => tableStatus(e, original) as Status;
  const count = (f: Status | 'all') => (f === 'all' ? all.length : all.filter((e) => statusOf(e) === f).length);
  const q = query.trim().toLowerCase();
  const listed = all
    .filter((e) => filter === 'all' || statusOf(e) === filter)
    .filter((e) => {
      if (!q) return true;
      const cols = found?.[tableKey(e.SourceSchema, e.SourceName)]?.Columns.map((c) => c.Name).join(' ') ?? '';
      return `${e.SourceSchema}.${e.SourceName} ${e.LoadGroup} ${cols}`.toLowerCase().includes(q);
    })
    .sort((a, b) => `${a.SourceSchema}.${a.SourceName}`.localeCompare(`${b.SourceSchema}.${b.SourceName}`));
  const pickedHere = listed.filter((e) => picked.has(entityKey(e)));
  const set = (key: EntityKey, fn: (e: Entity) => void) => edit((s) => { const t = s.entities.find((x) => entityKey(x) === key); if (t) fn(t); });

  // ---- fetching tables from the source ----------------------------------------------------------------
  const loadFound = async (): Promise<number> => {
    const rows = await client.functions.loadDiscovered.invoke({ connectionName: source.ConnectionName, dataSourceName: source.DataSourceName });
    const tables: Record<string, Discovered> = {};
    for (const r of rows) tables[tableKey(r.SourceSchema, r.SourceName)] = { ObjectType: r.ObjectType, Columns: r.Columns, PrimaryKeys: r.PrimaryKeys, DiscoveredAt: r.DiscoveredAt };
    ctx.setDiscovered(source.Source, tables);
    const known = new Set(latest.current.entities.map(entityKey));
    const fresh = rows.filter((r) => !known.has(entityKey({ Source: source.Source, SourceSchema: r.SourceSchema, SourceName: r.SourceName })));
    edit((s) => {
      const have = new Set(s.entities.map(entityKey));
      for (const r of fresh) {
        const k = entityKey({ Source: source.Source, SourceSchema: r.SourceSchema, SourceName: r.SourceName });
        if (!have.has(k)) s.entities.push(newEntity(source, r.SourceSchema, r.SourceName, tables[tableKey(r.SourceSchema, r.SourceName)]));
      }
    });
    return fresh.length;
  };

  const showLast = () => run('Laatste resultaat lezen', async () => {
    const fresh = await loadFound();
    say({ level: 'ok', text: fresh === 0 ? 'Laatste ophaalresultaat gelezen; geen nieuwe tabellen.' : `Laatste ophaalresultaat gelezen: ${fresh} tabel(len) die nog niet geregistreerd zijn.` });
  });

  const fetchFromSource = () => run('Tabellen ophalen', async () => {
    const start = await client.functions.startDiscovery.invoke({
      connectionName: source.ConnectionName, dataSourceName: source.DataSourceName, schemaFilter: '', domain: state.domain, environment: state.environment,
    });
    const t0 = Date.now();
    try {
      for (;;) {
        setProgress(`Bezig in ${start.codeWorkspace}, ${Math.round((Date.now() - t0) / 1000)} s`);
        await sleep(10_000);
        const job = await client.functions.getDiscoveryStatus.invoke({ jobUrl: start.jobUrl });
        if (FINISHED.includes(job.status)) {
          if (job.status !== 'Completed') throw new Error(`Ophalen is niet gelukt (${job.status}). ${job.failureReason ?? ''}`.trim());
          break;
        }
        if (Date.now() - t0 > 20 * 60_000) throw new Error(`Ophalen duurt langer dan 20 minuten; de pipeline loopt mogelijk nog in ${start.codeWorkspace}.`);
      }
    } finally {
      setProgress(null);
    }
    const fresh = await loadFound();
    say({ level: 'ok', text: fresh === 0 ? 'Tabellen opgehaald; er zijn geen nieuwe bijgekomen.' : `Tabellen opgehaald: ${fresh} nieuw.` });
  });

  // ---- selection -----------------------------------------------------------------------------------------
  const toggle = (k: EntityKey) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const allPicked = listed.length > 0 && pickedHere.length === listed.length;
  const bulk = (fn: (e: Entity) => void) => {
    const keys = new Set(pickedHere.map(entityKey));
    edit((s) => { for (const e of s.entities) if (keys.has(entityKey(e))) fn(e); });
  };
  const addable = pickedHere.filter((e) => !e.Registered && !e.Selected).length;
  const removable = pickedHere.filter((e) => !e.Registered && e.Selected).length;

  const lastFound = found ? Object.values(found).map((d) => d.DiscoveredAt ?? '').sort().at(-1) : undefined;

  return (
    <section className="tables" aria-labelledby="src-title">
      <header className="view-head">
        <div>
          <h1 id="src-title">{source.DataSourceName}</h1>
          <p className="view-sub">
            <span title="Alias in deze registratie">{source.Source}</span>
            <span title="Connectie">{source.ConnectionName}</span>
            <span title="Brontype (DataSourceType)">{source.DataSourceType}</span>
            {source.LoadGroup && <span title="Laadgroep van de bron">Laadgroep {source.LoadGroup}</span>}
          </p>
        </div>
        <div className="view-actions">
          <button type="button" className="btn ghost" onClick={() => ctx.openSource(source.Source)}><Pencil size={15} /> Bron bewerken</button>
          <button type="button" className="btn" onClick={fetchFromSource} disabled={busy !== null}
            title="Start de ontdekking (PL_FMD_DISCOVER_SOURCE) in de CODE-werkruimte: leest welke tabellen en kolommen de bron heeft">
            <CloudDownload size={16} /> Tabellen ophalen uit de bron
          </button>
        </div>
      </header>

      {progress ? (
        <div className="banner info" role="status"><span className="pulse" aria-hidden /> Tabellen worden opgehaald. {progress}. Dit kan enkele minuten duren; je kunt intussen verder werken.</div>
      ) : (
        <p className="found-line">
          {lastFound ? <>Laatst opgehaald {new Date(lastFound).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' })}. </> : <>Nog niet opgehaald in deze sessie. </>}
          <button type="button" className="link" onClick={showLast} disabled={busy !== null}>
            <History size={14} /> Laatste ophaalresultaat gebruiken
          </button>
        </p>
      )}

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Zoek op tabel, laadgroep of kolom" aria-label="Zoeken" />
        </label>
        <div className="filters" role="radiogroup" aria-label="Toon">
          {FILTERS.map(([f, label]) => {
            const n = count(f);
            if (f !== 'all' && n === 0) return null;
            return <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => setFilter(f)}>{label} <span>{n}</span></button>;
          })}
        </div>
      </div>

      <div className="grid-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th className="col-check"><input type="checkbox" aria-label="Alles in deze lijst selecteren" checked={allPicked}
                onChange={() => setPicked(allPicked ? new Set() : new Set(listed.map(entityKey)))} /></th>
              <th>Tabel</th>
              <th>Laden</th>
              <th title="IsActive">Actief</th>
              <th title="IsHistorized: historie van wijzigingen in Silver (SCD2)">Historie</th>
              <th title="LoadGroup">Laadgroep</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {listed.map((e) => {
              const k = entityKey(e);
              const st = statusOf(e);
              return (
                <tr key={k} className={`${picked.has(k) ? 'picked ' : ''}st-${st}`} onClick={() => ctx.openTable(k)}>
                  <td className="col-check" onClick={(x) => x.stopPropagation()}>
                    <input type="checkbox" checked={picked.has(k)} onChange={() => toggle(k)} aria-label={`${e.SourceSchema}.${e.SourceName} selecteren`} />
                  </td>
                  <td>
                    <button type="button" className="table-name" onClick={(x) => { x.stopPropagation(); ctx.openTable(k); }}>
                      <span className="schema">{e.SourceSchema}.</span>{e.SourceName}
                    </button>
                  </td>
                  <td className="muted">{e.IsIncremental ? <>Incrementeel{e.IsIncrementalColumn && <> op <code>{e.IsIncrementalColumn}</code></>}</> : 'Volledig'}</td>
                  <td onClick={(x) => x.stopPropagation()}>
                    <Switch checked={e.IsActive === 1} label={`${e.SourceName} actief`} onChange={(v) => set(k, (t) => { t.IsActive = v ? 1 : 0; })} />
                  </td>
                  <td onClick={(x) => x.stopPropagation()}>
                    <Switch checked={e.IsHistorized === 1} label={`${e.SourceName} historie in Silver`} onChange={(v) => set(k, (t) => { t.IsHistorized = v ? 1 : 0; })} />
                  </td>
                  <td className="muted">{e.LoadGroup || <span className="inherit" title="Laadgroep van de bron">{source.LoadGroup || '—'}</span>}</td>
                  <td>
                    {st === 'new'
                      ? <button type="button" className="btn small" onClick={(x) => { x.stopPropagation(); set(k, (t) => { t.Selected = true; }); }}>Toevoegen</button>
                      : <Badge status={st} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {listed.length === 0 && (
          <div className="empty small">
            {all.length === 0
              ? <><h2>Nog geen tabellen</h2><p>Haal de tabellen op uit de bron, of gebruik het laatste ophaalresultaat.</p></>
              : <p>Geen tabellen die hierbij passen.</p>}
          </div>
        )}
      </div>

      {pickedHere.length > 0 && (
        <div className="bulkbar" role="region" aria-label="Acties voor de selectie">
          <strong>{pickedHere.length} geselecteerd</strong>
          {addable > 0 && <button type="button" className="btn primary small" onClick={() => bulk((e) => { if (!e.Registered) e.Selected = true; })}>{addable} toevoegen</button>}
          {removable > 0 && <button type="button" className="btn small" onClick={() => bulk((e) => { if (!e.Registered) e.Selected = false; })}>Toevoegen ongedaan maken</button>}
          <button type="button" className="btn small" onClick={() => bulk((e) => { e.IsActive = 1; })}>Actief aan</button>
          <button type="button" className="btn small" onClick={() => bulk((e) => { e.IsActive = 0; })}>Actief uit</button>
          {groupText === null
            ? <button type="button" className="btn small" onClick={() => setGroupText('')}>Laadgroep…</button>
            : (
              <form className="inline-form" onSubmit={(x) => { x.preventDefault(); const g = groupText.trim(); bulk((e) => { e.LoadGroup = g; }); setGroupText(null); }}>
                <input autoFocus type="text" value={groupText} onChange={(x) => setGroupText(x.target.value)} placeholder="leeg = die van de bron" aria-label="Laadgroep voor de selectie" />
                <button type="submit" className="btn small primary">Zetten</button>
              </form>
            )}
          <button type="button" className="icon-btn" onClick={() => { setPicked(new Set()); setGroupText(null); }} aria-label="Selectie wissen"><X size={16} /></button>
        </div>
      )}
    </section>
  );
}
