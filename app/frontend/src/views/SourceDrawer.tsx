import { useState } from 'react';
import type { Ctx } from '../ctx.ts';
import { SOURCE_TYPES_BY_CONNECTION } from '../logic/state.ts';
import type { Source } from '../logic/types.ts';
import { Drawer, Field } from '../ui.tsx';

/** Add a source (alias null) or change one. Nothing is written until the changes are published. */
export function SourceDrawer({ ctx, alias, onClose, onSaved }: { ctx: Ctx; alias: string | null; onClose: () => void; onSaved: (alias: string) => void }) {
  const { state, edit } = ctx;
  const existing = alias ? state.sources.find((s) => s.Source === alias) : undefined;
  const [f, setF] = useState<Source>(existing ?? {
    Source: '', ConnectionName: state.connections[0]?.Name ?? '', DataSourceName: '', Namespace: '', DataSourceType: '', LoadGroup: '', HistoryDays: null,
  });
  const [days, setDays] = useState(existing?.HistoryDays ? String(existing.HistoryDays) : '');
  const [tried, setTried] = useState(false);
  const types = SOURCE_TYPES_BY_CONNECTION[state.connections.find((c) => c.Name === f.ConnectionName)?.Type ?? ''] ?? [];
  const type = types.includes(f.DataSourceType) ? f.DataSourceType : types[0] ?? '';
  const put = (patch: Partial<Source>) => setF((x) => ({ ...x, ...patch }));

  const problems: Record<string, string> = {};
  if (!f.Source.trim()) problems.Source = 'Geef de bron een korte naam.';
  else if (!existing && state.sources.some((s) => s.Source === f.Source.trim())) problems.Source = 'Deze naam bestaat al.';
  if (!f.ConnectionName) problems.ConnectionName = 'Kies een connectie.';
  if (!f.DataSourceName.trim()) problems.DataSourceName = 'Vul de database in.';
  if (!f.Namespace.trim()) problems.Namespace = 'Vul de namespace in.';
  if (!type) problems.DataSourceType = 'Deze connectie heeft geen bekend brontype.';
  if (days.trim() && !(Number.isInteger(Number(days)) && Number(days) >= 1)) problems.HistoryDays = 'Een heel getal van 1 of meer.';
  const err = (k: string) => (tried && problems[k] ? <span className="field-error">{problems[k]}</span> : undefined);

  const save = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    const item: Source = { ...f, Source: f.Source.trim(), DataSourceName: f.DataSourceName.trim(), Namespace: f.Namespace.trim(), DataSourceType: type, LoadGroup: f.LoadGroup.trim(), HistoryDays: days.trim() ? Number(days) : null };
    edit((s) => {
      const at = s.sources.findIndex((x) => x.Source === item.Source);
      if (at >= 0) s.sources[at] = item;
      else s.sources.push(item);
    });
    onSaved(item.Source);
  };

  return (
    <Drawer onClose={onClose} title={existing ? `Bron ${existing.DataSourceName} bewerken` : 'Bron toevoegen'}
      sub={existing ? 'Een gewijzigde bron wordt met al haar tabellen opnieuw geregistreerd.' : 'Daarna haal je de tabellen op uit de bron.'}
      footer={<><button type="button" className="btn" onClick={onClose}>Annuleren</button><button type="button" className="btn primary" onClick={save}>{existing ? 'Wijziging bewaren' : 'Bron toevoegen'}</button></>}>
      {state.environment.startsWith('DEV_') && <p className="note">In een eigen omgeving (DEV_) deelt een bron haar gegevens met Ontwikkeling.</p>}
      <section className="group">
        <Field label="Korte naam" term="Alias: bestaat alleen in deze registratie" hint={err('Source')}>
          {(id) => <input id={id} type="text" value={f.Source} disabled={!!existing} placeholder="bijvoorbeeld AW" onChange={(e) => put({ Source: e.target.value })} />}
        </Field>
        <Field label="Connectie" term="ConnectionName" hint={err('ConnectionName')}>
          {(id) => <select id={id} value={f.ConnectionName} onChange={(e) => put({ ConnectionName: e.target.value })}>{state.connections.map((c) => <option key={c.Name}>{c.Name}</option>)}</select>}
        </Field>
        <Field label="Brontype" term="DataSourceType" hint={err('DataSourceType') ?? (types.length === 1 ? 'Volgt uit de connectie.' : undefined)}>
          {(id) => <select id={id} value={type} disabled={types.length <= 1} onChange={(e) => put({ DataSourceType: e.target.value })}>{types.map((t) => <option key={t}>{t}</option>)}</select>}
        </Field>
        <Field label="Database" term="DataSourceName" hint={err('DataSourceName')}>
          {(id) => <input id={id} type="text" value={f.DataSourceName} onChange={(e) => put({ DataSourceName: e.target.value })} />}
        </Field>
        <Field label="Namespace" term="Namespace" hint={err('Namespace') ?? 'Dezelfde waarde in elke omgeving.'}>
          {(id) => <input id={id} type="text" value={f.Namespace} placeholder="bijvoorbeeld aw" onChange={(e) => put({ Namespace: e.target.value })} />}
        </Field>
        <Field label="Laadgroep" term="LoadGroup" hint="Leeg betekent: de standaardgroep. Een tabel kan een eigen groep krijgen.">
          {(id) => <input id={id} type="text" value={f.LoadGroup} onChange={(e) => put({ LoadGroup: e.target.value })} />}
        </Field>
        <Field label="Dagen historie bij de eerste load" term="HistoryDays" hint={err('HistoryDays') ?? 'Alleen voor nieuwe incrementele tabellen; een bestaand watermark verandert niet.'}>
          {(id) => <input id={id} type="text" inputMode="numeric" value={days} placeholder="alles" onChange={(e) => setDays(e.target.value)} />}
        </Field>
      </section>
    </Drawer>
  );
}
