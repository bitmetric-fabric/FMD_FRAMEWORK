import { AlertTriangle, Check, CircleAlert, Copy, RotateCcw } from 'lucide-react';
import type { Ctx } from '../ctx.ts';
import { describeSourceChanges, describeTableChanges, revertSource, revertTable, type FieldChange } from '../logic/changes.ts';
import { buildPayload, exportTables, fingerprint, tableKey } from '../logic/state.ts';
import type { Problem } from '../logic/types.ts';
import { validateState } from '../logic/validate.ts';
import { client } from '../rayfin.ts';
import { Drawer } from '../ui.tsx';

const ENV_NAME: Record<string, string> = { D: 'Ontwikkeling', T: 'Test', A: 'Acceptatie', P: 'Productie' };
const KIND: Record<string, string> = { new: 'Nieuw', changed: 'Gewijzigd', source: 'Bron gewijzigd' };

/**
 * Look over every change, dry-run it, then publish. The safety rule of the notebook stays: publishing is only possible
 * for exactly the set of changes that was dry-run and confirmed (fingerprint), and any edit afterwards switches it off.
 */
export function Review({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const { state, original, discovered, flow, busy, edit, setFlow, say, run } = ctx;
  const tables = describeTableChanges(state, original);
  const sources = describeSourceChanges(state, original);
  const [srcPayload, entPayload] = buildPayload(state, original);
  const fp = fingerprint(state, original);
  const problems = validateState(state, original, discovered);
  const errors = problems.filter((p) => p.level === 'error');
  const env = ENV_NAME[state.environment] ?? state.environment;
  const production = state.environment === 'P';

  const dryDone = flow.dryRunOf === fp;
  const confirmed = flow.confirmedFor === fp;
  const published = flow.doneOf === fp && flow.result && !flow.result.dryRun;
  const stale = flow.dryRunOf !== null && !dryDone && !published;
  const step = published ? 3 : dryDone ? 2 : 1;

  const why = entPayload.length === 0 ? 'Er is niets om te publiceren.'
    : errors.length > 0 ? `Los eerst ${errors.length === 1 ? 'het probleem' : `de ${errors.length} problemen`} hierboven op.`
    : !dryDone ? 'Draai eerst een proef met precies deze wijzigingen.'
    : !confirmed ? 'Bevestig dat je de uitkomst hebt nagekeken.' : '';

  const call = (dryRun: boolean) => client.functions.register.invoke(
    { domain: state.domain, environment: state.environment, sourcesJson: JSON.stringify(srcPayload), entitiesJson: JSON.stringify(entPayload), dryRun, requeueSilver: false },
    { timeoutMs: 240_000 },
  );
  const dryRun = () => run('Proefdraaien', async () => {
    const result = await call(true);
    setFlow({ result, exported: null, dryRunOf: fp, confirmedFor: null });
  });
  const publish = () => run('Publiceren', async () => {
    if (!(dryDone && confirmed)) return;
    const result = await call(false);
    setFlow({ result, exported: exportTables(srcPayload, entPayload), doneOf: fp, confirmedFor: null });
    say({ level: 'ok', text: `Gepubliceerd naar ${env}.` });
  });

  const problemsFor = (name: string) => problems.filter((p) => p.table === name);
  const preview = new Map((flow.result?.dryRun && dryDone ? flow.result.preview : []).map((p) => [`${p.SourceSchema}.${p.SourceName}`, p]));

  if (published && flow.result) {
    return (
      <Drawer wide onClose={onClose} title={`Gepubliceerd naar ${env}`} sub={flow.result.resolvedWorkspace}
        footer={<><button type="button" className="btn" onClick={onClose}>Sluiten</button><button type="button" className="btn primary" onClick={() => { onClose(); ctx.reload(); }}>Actuele stand lezen</button></>}>
        <div className="done"><Check size={20} /> {flow.result.registered.length} tabel(len) staan nu zo in de configdb. De volgende laadrun gebruikt deze instellingen.</div>
        <table className="grid compact">
          <thead><tr><th>Tabel</th><th>Actief</th><th>Klaar om te laden</th><th>Watermark</th></tr></thead>
          <tbody>{flow.result.registered.map((r, i) => (
            <tr key={i}><td className="mono">{r.SourceSchema}.{r.SourceName}</td><td>{r.IsActive ? 'ja' : 'nee'}</td><td>{r.InLoadView ? 'ja' : 'nee'}</td><td>{r.Watermark ?? '—'}</td></tr>
          ))}</tbody>
        </table>
        {flow.exported && (
          <details className="record">
            <summary>Vastlegging (tekst voor table() in de notebook)</summary>
            <pre>{flow.exported}</pre>
            <button type="button" className="btn small" onClick={() => void navigator.clipboard.writeText(flow.exported ?? '')}><Copy size={14} /> Kopiëren</button>
          </details>
        )}
      </Drawer>
    );
  }

  return (
    <Drawer wide onClose={onClose} title={`Wijzigingen publiceren naar ${env}`} sub={state.workspace}
      footer={
        <div className="publish-bar">
          {dryDone && (
            <label className="confirm">
              <input type="checkbox" checked={confirmed} disabled={busy !== null} onChange={(e) => setFlow({ confirmedFor: e.target.checked ? fp : null })} />
              Ik heb de uitkomst van de proefdraai nagekeken
            </label>
          )}
          <p className="why" aria-live="polite">{why}</p>
          <button type="button" className={dryDone ? 'btn' : 'btn primary'} disabled={busy !== null || entPayload.length === 0 || errors.length > 0} onClick={dryRun}>
            {busy === 'Proefdraaien' ? 'Proefdraaien…' : dryDone ? 'Opnieuw proefdraaien' : 'Proefdraaien'}
          </button>
          <button type="button" className={`btn ${production ? 'danger' : 'primary'}`} disabled={busy !== null || why !== ''} onClick={publish}>
            {busy === 'Publiceren' ? 'Publiceren…' : `Publiceren naar ${env}`}
          </button>
        </div>
      }>
      <ol className="steps" aria-label="Voortgang">
        {['Nakijken', 'Proefdraaien', 'Publiceren'].map((label, i) => (
          <li key={label} className={i + 1 < step ? 'done' : i + 1 === step ? 'now' : ''} aria-current={i + 1 === step ? 'step' : undefined}>
            <span className="step-n">{i + 1 < step ? <Check size={13} /> : i + 1}</span>{label}
          </li>
        ))}
      </ol>
      <p className="steps-text">
        {step === 1 && 'Kijk na wat er verandert. De proefdraai voert alle controles en de registratie uit in de configdb en draait die daarna terug.'}
        {step === 2 && 'De proefdraai is gelukt en teruggedraaid. Kijk de uitkomst na, bevestig, en publiceer.'}
      </p>
      {stale && <div className="banner warn" role="status"><AlertTriangle size={16} /> Er is iets veranderd sinds de proefdraai. Draai opnieuw een proef voordat je publiceert.</div>}

      {tables.length === 0 && sources.length === 0 ? (
        <div className="empty small"><h2>Geen wijzigingen</h2><p>Zet een tabel aan of uit, voeg tabellen toe of pas instellingen aan; ze verschijnen dan hier.</p></div>
      ) : (
        <>
          {errors.length > 0 && <div className="banner error"><CircleAlert size={16} /> {errors.length === 1 ? '1 probleem' : `${errors.length} problemen`} houden de proefdraai tegen. Ze staan bij de tabel.</div>}
          {sources.map((c) => (
            <article key={c.alias} className="change">
              <header>
                <span className="mono">{state.sources.find((s) => s.Source === c.alias)?.DataSourceName ?? c.alias}</span>
                <span className={`tag ${c.kind}`}>{c.kind === 'new' ? 'Nieuwe bron' : 'Bron gewijzigd'}</span>
                <button type="button" className="link small push" onClick={() => edit((s) => revertSource(s, original, c.alias))}><RotateCcw size={13} /> Terugdraaien</button>
              </header>
              <Diff fields={c.fields} />
              <Problems list={problemsFor(c.alias)} />
            </article>
          ))}
          {tables.map((c) => {
            const name = `${c.entity.SourceSchema}.${c.entity.SourceName}`;
            const p = preview.get(name);
            return (
              <article key={c.key} className="change">
                <header>
                  <button type="button" className="table-name mono" onClick={() => { onClose(); ctx.openTable(c.key); }}>
                    <span className="schema">{c.entity.SourceSchema}.</span>{c.entity.SourceName}
                  </button>
                  <span className={`tag ${c.kind}`}>{KIND[c.kind]}</span>
                  <button type="button" className="link small push" onClick={() => edit((s) => revertTable(s, original, c.key, discovered[c.entity.Source]?.[tableKey(c.entity.SourceSchema, c.entity.SourceName)]))}>
                    <RotateCcw size={13} /> Terugdraaien
                  </button>
                </header>
                {c.kind === 'new' && <p className="muted small-text">Wordt geregistreerd met sleutel {c.entity.PrimaryKeys || '—'}, {c.entity.IsIncremental ? `incrementeel op ${c.entity.IsIncrementalColumn || '—'}` : 'volledig laden'}.</p>}
                {c.kind === 'source' && <p className="muted small-text">Gaat mee omdat de bron is gewijzigd.</p>}
                <Diff fields={c.fields} />
                <Problems list={problemsFor(name)} />
                {p && (
                  <p className="dry">
                    <Check size={14} /> Proefdraai: {p.Action}{p.Changes ? `, ${p.Changes}` : ''}
                    {p.Warning && <span className="warn-text"> Let op: {p.Warning}</span>}
                  </p>
                )}
              </article>
            );
          })}
          {dryDone && flow.result?.silverChanged.length ? (
            <div className="banner warn"><AlertTriangle size={16} /> Een gewijzigde Silver-regel werkt alleen op rijen die daarna veranderen. Wil je bestaande rijen opnieuw verwerken, gebruik dan na het publiceren
              in NB_REGISTRATIE de actie "Silver opnieuw laten verwerken".</div>
          ) : null}
          {dryDone && flow.result?.orphans.length ? (
            <p className="muted small-text">Actief in deze werkruimte maar hier niet aangepast (blijven zoals ze zijn): {flow.result.orphans.map((o) => `${o.SourceSchema}.${o.SourceName}`).join(', ')}.</p>
          ) : null}
        </>
      )}
    </Drawer>
  );
}

function Diff({ fields }: { fields: FieldChange[] }) {
  if (fields.length === 0) return null;
  return (
    <dl className="diff">
      {fields.map((f) => (
        <div key={f.field}>
          <dt>{f.label}</dt>
          <dd><del>{f.before}</del><span aria-hidden> → </span><span className="sr-only"> wordt </span><ins>{f.after}</ins></dd>
        </div>
      ))}
    </dl>
  );
}

function Problems({ list }: { list: Problem[] }) {
  if (list.length === 0) return null;
  return (
    <ul className="problems">
      {list.map((p, i) => <li key={i} className={p.level}>{p.level === 'error' ? <CircleAlert size={15} /> : <AlertTriangle size={15} />}<span><strong>{p.field}</strong> {p.message}</span></li>)}
    </ul>
  );
}
