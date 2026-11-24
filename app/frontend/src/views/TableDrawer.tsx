import { AlertTriangle, CircleAlert, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Ctx } from '../ctx.ts';
import { revertTable } from '../logic/changes.ts';
import { SOURCE_FILTER_TYPES, entityKey, joinColumns, splitColumn, tableKey, tableStatus } from '../logic/state.ts';
import type { Entity, EntityKey, Mode, Problem, Rule } from '../logic/types.ts';
import { CLEANSING_FUNCTIONS, validateState } from '../logic/validate.ts';
import { Badge, ColumnChips, Drawer, Field, Segmented, Switch, TextInput, type Status } from '../ui.tsx';

const csv = (t: string) => t.split(',').map((p) => p.trim()).filter(Boolean);

export function TableDrawer({ ctx, entityKeyValue: key, onClose }: { ctx: Ctx; entityKeyValue: EntityKey; onClose: () => void }) {
  const { state, original, discovered, edit } = ctx;
  const e = state.entities.find((x) => entityKey(x) === key)!;
  const source = state.sources.find((s) => s.Source === e.Source)!;
  const found = discovered[e.Source]?.[tableKey(e.SourceSchema, e.SourceName)];
  const columns = found?.Columns.map((c) => c.Name) ?? [];
  const before = original.entities.find((x) => entityKey(x) === key);
  const status = tableStatus(e, original) as Status;
  const set = <K extends keyof Entity>(field: K, value: Entity[K]) => edit((s) => { const t = s.entities.find((x) => entityKey(x) === key); if (t) t[field] = value; });
  const takesColumns = SOURCE_FILTER_TYPES.includes(source.DataSourceType);
  const name = `${e.SourceSchema}.${e.SourceName}`;
  // Checked as you go, so a problem shows next to the table instead of only at publishing.
  const all = status === 'registered' || status === 'new' ? [] : validateState(state, original, discovered).filter((p) => p.table === name);
  // A problem in a cleansing rule is shown under that rule; the rest at the top of the panel.
  const ruleProblems = (layer: string) => all.filter((p) => p.field.startsWith(`${layer}CleansingRules`));
  const problems = all.filter((p) => !p.field.includes('CleansingRules'));
  const picked = csv(e.SourceColumns).map((c) => splitColumn(c)[0]);
  const hasCast = csv(e.SourceColumns).some((c) => c.includes('::'));
  const [castEdit, setCastEdit] = useState(hasCast);

  return (
    <Drawer onClose={onClose}
      title={<span className="mono">{e.SourceSchema}.<strong>{e.SourceName}</strong></span>}
      sub={<><Badge status={status} /> <span className="muted">{source.DataSourceName}</span></>}
      footer={
        <>
          {status === 'new' && <button type="button" className="btn primary" onClick={() => set('Selected', true)}>Toevoegen aan de registratie</button>}
          {(status === 'changed' || status === 'selected') && (
            <button type="button" className="btn ghost" onClick={() => edit((s) => revertTable(s, original, key, found))}>
              <RotateCcw size={15} /> {status === 'selected' ? 'Niet toevoegen' : 'Wijzigingen terugdraaien'}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>Klaar</button>
        </>
      }>
      <ProblemList list={problems} />
      {status === 'new' && <p className="note">Deze tabel is gevonden in de bron maar nog niet geregistreerd. Wat je hier instelt, gaat mee als je hem toevoegt.</p>}

      <section className="group">
        <h3>Gedrag</h3>
        <div className="switch-row"><div><span>Actief</span><p className="hint">Een tabel die uit staat wordt niet meer geladen.</p></div>
          <Switch checked={e.IsActive === 1} label="Actief" onChange={(v) => set('IsActive', v ? 1 : 0)} /></div>
        <div className="switch-row"><div><span title="IsHistorized, ADR-016">Historie bewaren in Silver</span><p className="hint">Bewaart elke wijziging van een rij in plaats van alleen de laatste stand.</p></div>
          <Switch checked={e.IsHistorized === 1} label="Historie in Silver" onChange={(v) => set('IsHistorized', v ? 1 : 0)} /></div>
        <Field label="Laadgroep" term="LoadGroup" hint={source.LoadGroup ? `Leeg betekent: de laadgroep van de bron (${source.LoadGroup}).` : 'Leeg betekent: de laadgroep van de bron.'}>
          {(id) => <TextInput id={id} value={e.LoadGroup} onCommit={(v) => set('LoadGroup', v)} placeholder={source.LoadGroup || 'standaard'} />}
        </Field>
      </section>

      <section className="group">
        <h3>Laden uit de bron</h3>
        <Field label="Sleutelkolommen" term="PrimaryKeys" hint={columns.length === 0 ? 'Nog geen kolommen bekend: haal de tabellen op uit de bron om te kunnen kiezen.' : undefined}>
          {(id) => <ColumnChips id={id} value={csv(e.PrimaryKeys)} columns={columns} onChange={(v) => set('PrimaryKeys', v.join(','))} placeholder="Kies of typ een kolom" />}
        </Field>
        <Field label="Hoe laden" term="IsIncremental">
          {() => <Segmented label="Hoe laden" value={e.IsIncremental ? 'inc' : 'full'} options={[['full', 'Alles, elke keer'], ['inc', 'Alleen nieuw en gewijzigd']]}
            onChange={(v) => set('IsIncremental', v === 'inc' ? 1 : 0)} />}
        </Field>
        {e.IsIncremental === 1 && (
          <Field label="Watermarkkolom" term="IsIncrementalColumn"
            hint={e.Registered ? (e.Watermark ? <>Huidige stand: <code>{e.Watermark}</code></> : 'Nog geen watermark: de eerste load haalt alles op.') : 'De kolom waarop bepaald wordt wat nieuw is, meestal een wijzigingsdatum.'}>
            {(id) => (
              columns.length > 0
                ? <select id={id} value={e.IsIncrementalColumn} onChange={(x) => set('IsIncrementalColumn', x.target.value)}>
                    <option value="">Kies een kolom</option>
                    {!columns.includes(e.IsIncrementalColumn) && e.IsIncrementalColumn && <option>{e.IsIncrementalColumn}</option>}
                    {columns.map((c) => <option key={c}>{c}</option>)}
                  </select>
                : <TextInput id={id} value={e.IsIncrementalColumn} onCommit={(v) => set('IsIncrementalColumn', v)} placeholder="Kolomnaam" />
            )}
          </Field>
        )}
        {takesColumns && (
          <>
            <Field label="Kolommen" term="SourceColumns" hint={picked.length === 0 ? 'Geen keuze betekent: alle kolommen.' : undefined}>
              {(id) => castEdit
                ? <TextInput id={id} value={e.SourceColumns} onCommit={(v) => set('SourceColumns', v.replace(/\s*,\s*/g, ','))} placeholder="KOLOM_A,TIJD::VARCHAR" />
                : <ColumnChips id={id} value={picked} columns={columns} onChange={(v) => set('SourceColumns', joinColumns(v, e.SourceColumns))} placeholder="Alle kolommen" />}
            </Field>
            {source.DataSourceType === 'SNOWFLAKE_01' && (
              <button type="button" className="link small" onClick={() => setCastEdit((v) => !v)}>
                {castEdit ? 'Terug naar kolommen kiezen' : 'Een kolom omzetten naar een ander type (bijvoorbeeld TIJD::VARCHAR)'}
              </button>
            )}
            <Field label="Bronfilter" term="SourceFilter" hint="Eén voorwaarde zonder WHERE. De proefdraai controleert de voorwaarde niet; die draait pas bij het laden.">
              {(id) => <TextInput id={id} area value={e.SourceFilter} onCommit={(v) => set('SourceFilter', v)} placeholder="OrderDate >= '2024-01-01'" />}
            </Field>
          </>
        )}
        {source.DataSourceType === 'NOTEBOOK' && (
          <Field label="Eigen notebook" term="CustomNotebookName">
            {(id) => <TextInput id={id} value={e.CustomNotebookName} onCommit={(v) => set('CustomNotebookName', v)} />}
          </Field>
        )}
      </section>

      <section className="group">
        <h3>Opschonen</h3>
        <RuleLayer layer="Bronze" mode={e.BronzeMode} rules={e.BronzeRules} existing={before?.BronzeRules ?? []} columns={columns} problems={ruleProblems('Bronze')}
          onChange={(m, r) => edit((s) => { const t = s.entities.find((x) => entityKey(x) === key); if (t) { t.BronzeMode = m; t.BronzeRules = r; } })} />
        <RuleLayer layer="Silver" mode={e.SilverMode} rules={e.SilverRules} existing={before?.SilverRules ?? []} columns={columns} problems={ruleProblems('Silver')}
          onChange={(m, r) => edit((s) => { const t = s.entities.find((x) => entityKey(x) === key); if (t) { t.SilverMode = m; t.SilverRules = r; } })} />
      </section>

      <details className="group advanced">
        <summary>Waar het terechtkomt</summary>
        <Field label="Schema in het lakehouse" term="TargetSchema">{(id) => <TextInput id={id} value={e.TargetSchema} onCommit={(v) => set('TargetSchema', v)} />}</Field>
        <Field label="Tabelnaam in het lakehouse" term="TargetName">{(id) => <TextInput id={id} value={e.TargetName} onCommit={(v) => set('TargetName', v)} />}</Field>
        <Field label="Bestandsnaam in de landing zone" term="FileName">{(id) => <TextInput id={id} value={e.FileName} onCommit={(v) => set('FileName', v)} />}</Field>
        <Field label="Bestandstype" term="FileType">
          {() => <Segmented label="Bestandstype" value={e.FileType === 'delta' ? 'delta' : 'parquet'} options={[['parquet', 'Parquet'], ['delta', 'Delta']]} onChange={(v) => set('FileType', v)} />}
        </Field>
      </details>
    </Drawer>
  );
}

function ProblemList({ list }: { list: Problem[] }) {
  if (list.length === 0) return null;
  return (
    <ul className="problems" aria-label="Aandachtspunten">
      {list.map((p, i) => (
        <li key={i} className={p.level}>{p.level === 'error' ? <CircleAlert size={15} /> : <AlertTriangle size={15} />}<span><strong>{p.field}</strong> {p.message}</span></li>
      ))}
    </ul>
  );
}

const describe = (fn: string) =>
  (CLEANSING_FUNCTIONS[fn] ?? []).map((p) => `${p.name}${'options' in p ? ` (${p.options.join(' of ')})` : ''}`).join(', ');

function RuleLayer({ layer, mode, rules, existing, columns, problems, onChange }: {
  layer: 'Bronze' | 'Silver'; mode: Mode; rules: Rule[]; existing: Rule[]; columns: string[]; problems: Problem[]; onChange: (m: Mode, r: Rule[]) => void;
}) {
  const forRule = (i: number) => problems.filter((p) => p.field === `${layer}CleansingRules[${i + 1}]`);
  const forLayer = problems.filter((p) => !p.field.includes('['));
  // What is in effect after publishing: the edited list, nothing, or what was already there.
  const editing = mode === 'replace';
  const shown = mode === 'clear' ? [] : editing ? rules : existing;
  const startEditing = () => onChange('replace', rules.length > 0 ? rules : structuredClone(existing));
  const update = (next: Rule[]) => onChange(next.length === 0 && existing.length > 0 ? 'clear' : next.length === 0 ? 'keep' : 'replace', next);
  return (
    <div className={`layer layer-${layer.toLowerCase()}`}>
      <div className="layer-head">
        <span className="medal" aria-hidden />
        <strong>{layer}</strong>
        <span className="muted">{shown.length === 0 ? 'geen regels' : shown.length === 1 ? '1 regel' : `${shown.length} regels`}</span>
        {mode !== 'keep' && <button type="button" className="link small" onClick={() => onChange('keep', [])}>Herstellen</button>}
      </div>
      {mode === 'clear' && <p className="note warn">Alle {existing.length} bestaande regel(s) worden verwijderd.</p>}
      <ProblemList list={forLayer} />
      {shown.map((rule, i) => (
        <div key={i}>
          <RuleRow rule={rule} columns={columns} readOnly={!editing}
            onChange={(r) => update(shown.map((x, j) => (j === i ? r : x)))} onRemove={() => update(shown.filter((_, j) => j !== i))}
            onEdit={startEditing} />
          <ProblemList list={forRule(i)} />
        </div>
      ))}
      <button type="button" className="link small" onClick={() => onChange('replace', [...(editing ? rules : structuredClone(existing)), { function: 'normalize_text', columns: '', parameters: {} }])}>
        <Plus size={14} /> Regel toevoegen
      </button>
    </div>
  );
}

function RuleRow({ rule, columns, readOnly, onChange, onRemove, onEdit }: {
  rule: Rule; columns: string[]; readOnly: boolean; onChange: (r: Rule) => void; onRemove: () => void; onEdit: () => void;
}) {
  const [text, setText] = useState(JSON.stringify(rule.parameters ?? {}));
  const known = Object.keys(CLEANSING_FUNCTIONS);
  if (readOnly) {
    return (
      <button type="button" className="rule read" onClick={onEdit} title="Klik om de regels te bewerken">
        <code>{rule.function}</code> <span className="muted">op {rule.columns.split(';').join(', ') || '—'}</span>
      </button>
    );
  }
  return (
    <div className="rule">
      <div className="rule-top">
        <select value={rule.function} onChange={(x) => onChange({ ...rule, function: x.target.value })} aria-label="Functie">
          {!known.includes(rule.function) && <option>{rule.function}</option>}
          {known.map((f) => <option key={f}>{f}</option>)}
        </select>
        <button type="button" className="icon-btn" onClick={onRemove} aria-label="Regel verwijderen"><Trash2 size={16} /></button>
      </div>
      <ColumnChips id={`rule-${rule.function}`} value={rule.columns.split(';').filter(Boolean)} columns={columns}
        onChange={(v) => onChange({ ...rule, columns: v.join(';') })} placeholder="Op welke kolommen" />
      <textarea rows={2} value={text} spellCheck={false} aria-label="Instellingen (JSON)" className="mono"
        onChange={(x) => {
          setText(x.target.value);
          try { onChange({ ...rule, parameters: JSON.parse(x.target.value || '{}') }); } catch { onChange({ ...rule, parameters: { __invalid_json__: true } }); }
        }} />
      {describe(rule.function) && <p className="hint">Instellingen: {describe(rule.function)}</p>}
    </div>
  );
}
