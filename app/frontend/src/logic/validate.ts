// Port of validate_state / validate_rule / target_problems in NB_FMD_REGISTRATION_FUNCTIONS. The messages are the
// notebook's, word for word, so the troubleshooting docs apply to both. The dry run (sp_RegisterEntities) stays the
// authority: this catches the obvious before the round trip and names the table and field.
import {
  SOURCE_FILTER_TYPES, SOURCE_TYPES_BY_CONNECTION, buildPayload, entitiesToRegister, entityKey, splitColumn, stable, tableKey,
} from './state.ts';
import type { DiscoveredBySource, Entity, Problem, Rule, State } from './types.ts';

type Param =
  | { name: string; kind: 'choice'; options: string[]; default: string | null }
  | { name: string; kind: 'bool' | 'number' | 'str' | 'date' | 'json' | 'list'; default: unknown; required?: boolean; hint?: string };

// Cleansing functions as NB_FMD_DQ_CLEANSING reads them. Keep in step with that notebook.
export const CLEANSING_FUNCTIONS: Record<string, Param[]> = {
  normalize_text: [
    { name: 'case', kind: 'choice', options: ['lower', 'upper', 'title'], default: null },
    { name: 'collapse_spaces', kind: 'bool', default: true },
    { name: 'empty_as_null', kind: 'bool', default: true }],
  fill_nulls: [
    { name: 'default_string', kind: 'str', default: null },
    { name: 'default_numeric', kind: 'number', default: null },
    { name: 'default_date', kind: 'date', default: null },
    { name: 'defaults', kind: 'json', default: null }],
  parse_datetime: [
    { name: 'target_type', kind: 'choice', options: ['date', 'timestamp'], default: 'date' },
    { name: 'formats', kind: 'list', default: ['yyyy-MM-dd'], hint: 'yyyy-MM-dd, dd/MM/yyyy' },
    { name: 'into', kind: 'str', default: null },
    { name: 'keep_original', kind: 'bool', default: true }],
  exclude_rows: [
    { name: 'values', kind: 'list', default: null, required: true, hint: 'delete, D' }],
  clamp_min_date: [
    { name: 'min', kind: 'date', default: '1900-01-01' },
    { name: 'replacement', kind: 'str', default: null },
    { name: 'inclusive', kind: 'bool', default: false }],
  deduplicate_keys: [
    { name: 'keep', kind: 'choice', options: ['last', 'first'], default: 'last' }],
};

/** [level, message] for one rule {function, columns, parameters}. */
export function validateRule(rule: Rule, columns?: string[]): [Problem['level'], string][] {
  const out: [Problem['level'], string][] = [];
  const fn = rule.function || '';
  if (!fn) return [['error', 'function is missing']];
  const cols = (rule.columns || '').split(';').filter(Boolean);
  if (cols.length === 0) out.push(['error', `${fn}: no columns`]);
  else if (columns) for (const c of cols) if (!columns.includes(c)) out.push(['warning', `${fn}: column ${c} not found by discovery`]);
  const params = rule.parameters ?? {};
  if (typeof params !== 'object' || Array.isArray(params)) return [...out, ['error', `${fn}: parameters must be an object`]];
  if ('__invalid_json__' in params) return [...out, ['error', `${fn}: parameters are not valid JSON`]];
  const spec = CLEANSING_FUNCTIONS[fn];
  if (!spec) return [...out, ['warning', `${fn} is not built in; fine if NB_FMD_CUSTOM_DQ_CLEANSING registers it`]];
  const known = new Map(spec.map((p) => [p.name, p]));
  for (const p of spec) if ('required' in p && p.required && !(p.name in params)) out.push(['error', `${fn}.${p.name} is required`]);
  for (const [name, value] of Object.entries(params)) {
    const p = known.get(name);
    if (!p) out.push(['warning', `${fn}: parameter ${name} is ignored by the function`]);
    else if (p.kind === 'choice' && !p.options.includes(value as string)) out.push(['error', `${fn}.${name} must be one of [${p.options.map((o) => `'${o}'`).join(', ')}]`]); // as Python prints the list
    else if (p.kind === 'bool' && typeof value !== 'boolean') out.push(['error', `${fn}.${name} must be true or false`]);
    else if (p.kind === 'number' && !(typeof value === 'number' && Number.isFinite(value))) out.push(['error', `${fn}.${name} must be a number`]);
    else if (p.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) out.push(['error', `${fn}.${name} must be a date as yyyy-MM-dd`]);
    else if (p.kind === 'list' && !(Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'string'))) out.push(['error', `${fn}.${name} must be a non-empty list of text`]);
    else if (p.kind === 'json' && !(value && typeof value === 'object' && !Array.isArray(value))) out.push(['error', `${fn}.${name} must be an object`]);
  }
  if (fn === 'parse_datetime' && params.into && cols.length !== 1) out.push(['warning', 'parse_datetime: "into" only applies when exactly one column is given']);
  return out;
}

/**
 * Problems for tables that are about to be registered (`news`) and whose target is already the target of another table.
 * `taken` is {'schema\0name' in lower case: 'Schema.Table' of that table}. Bronze and Silver belong to the target, not
 * to the source: a second table with the same target takes over the Bronze and Silver rows of the first (FMD_TRIAL, T-L03).
 */
export function targetProblems(news: Entity[], taken: Map<string, string>, withinBatch = true): Problem[] {
  const out: Problem[] = [];
  const claimed = new Map(taken);
  for (const e of news) {
    const name = `${e.SourceSchema}.${e.SourceName}`;
    const key = `${e.TargetSchema.toLowerCase()}\u0000${e.TargetName.toLowerCase()}`;
    const owner = claimed.get(key);
    if (owner !== undefined) {
      out.push({
        table: name, field: 'TargetName', level: 'error',
        message: `the target ${e.TargetSchema}.${e.TargetName} is already the target of ${owner}: registering this table would take over its Bronze and Silver table and leave ${owner} without. Give it its own TargetSchema or TargetName`,
      });
    } else if (withinBatch) claimed.set(key, name);
  }
  return out;
}

const csv = (text: string): string[] => text.split(',').map((p) => p.trim()).filter(Boolean);

export function validateState(state: State, original: State, discovered: DiscoveredBySource = {}): Problem[] {
  const problems: Problem[] = [];
  const add = (table: string, field: string, level: Problem['level'], message: string) => problems.push({ table, field, level, message });

  const [sources] = buildPayload(state, original);
  const byAlias = new Map(state.sources.map((s) => [s.Source, s]));
  const connectionTypes = new Map(state.connections.map((c) => [c.Name, c.Type]));
  for (const s of sources) {
    for (const field of ['Source', 'ConnectionName', 'DataSourceName', 'Namespace', 'DataSourceType']) {
      if (!s[field]) add(String(s.Source) || '(source)', field, 'error', 'required');
    }
    const ctype = connectionTypes.get(String(s.ConnectionName));
    if (ctype && !(SOURCE_TYPES_BY_CONNECTION[ctype] ?? []).includes(String(s.DataSourceType))) {
      add(String(s.Source), 'DataSourceType', 'error', `${s.DataSourceType} does not fit connection type ${ctype}`);
    }
    if (s.HistoryDays !== undefined && Number(s.HistoryDays) < 1) add(String(s.Source), 'HistoryDays', 'error', 'must be 1 or more');
  }

  const chosen = entitiesToRegister(state, original);
  const registered = new Set(original.entities.map(entityKey));
  problems.push(...targetProblems(
    chosen.filter((e) => !registered.has(entityKey(e))),
    new Map(original.entities.map((o) => [`${o.TargetSchema.toLowerCase()}\u0000${o.TargetName.toLowerCase()}`, `${o.SourceSchema}.${o.SourceName}`])),
  ));

  const originals = new Map(original.entities.map((o) => [entityKey(o), o]));
  const seen = new Set<string>();
  for (const e of chosen) {
    const name = `${e.SourceSchema}.${e.SourceName}`;
    if (seen.has(entityKey(e))) add(name, 'SourceName', 'error', 'listed twice');
    seen.add(entityKey(e));
    for (const field of ['SourceName', 'TargetSchema', 'TargetName', 'FileName', 'FileType', 'PrimaryKeys'] as const) {
      if (!e[field]) add(name, field, 'error', 'required');
    }
    for (const field of ['IsIncremental', 'IsActive', 'IsHistorized'] as const) {
      if (e[field] !== 0 && e[field] !== 1) add(name, field, 'error', 'must be 0 or 1');
    }
    const source = byAlias.get(e.Source);
    if (!source) {
      add(name, 'Source', 'error', `source ${e.Source} is not defined`);
      continue;
    }
    if (source.DataSourceType === 'NOTEBOOK' && !e.CustomNotebookName) add(name, 'CustomNotebookName', 'error', 'required for type NOTEBOOK');

    const found = discovered[e.Source]?.[tableKey(e.SourceSchema, e.SourceName)];
    const snowflake = source.DataSourceType === 'SNOWFLAKE_01';
    const norm = (x: string) => (snowflake ? x : x.toLowerCase());
    let columns: Map<string, string> | null = null;
    if (found) {
      columns = new Map(found.Columns.map((c) => [c.Name, c.Type]));
      const lookup = new Set([...columns.keys()].map(norm));
      for (const pk of csv(e.PrimaryKeys)) if (!lookup.has(norm(pk))) add(name, 'PrimaryKeys', 'error', `column ${pk} not found by discovery`);
      if (e.IsIncremental === 1 && e.IsIncrementalColumn && !lookup.has(norm(e.IsIncrementalColumn))) {
        add(name, 'IsIncrementalColumn', 'error', `column ${e.IsIncrementalColumn} not found by discovery`);
      } else if (snowflake && e.IsIncremental === 1 && columns.has(e.IsIncrementalColumn)) {
        const ctype = columns.get(e.IsIncrementalColumn)!.toUpperCase();
        if (!(ctype.startsWith('DATE') || ctype.startsWith('TIMESTAMP'))) add(name, 'IsIncrementalColumn', 'error', `type ${ctype}; Snowflake needs DATE or TIMESTAMP`);
      }
    } else if (source.DataSourceType !== 'NOTEBOOK') {
      add(name, 'SourceName', 'warning', 'not found in the discovered tables (run PL_FMD_DISCOVER_SOURCE)');
    }
    if (e.IsIncremental === 1 && !e.IsIncrementalColumn) add(name, 'IsIncrementalColumn', 'error', 'required when IsIncremental = 1');
    if (e.LoadGroup.length > 50) add(name, 'LoadGroup', 'error', 'longer than 50 characters');

    const parsed = e.SourceColumns.split(',').filter((c) => c.trim()).map(splitColumn);
    const wanted = parsed.map(([n]) => n);
    const casts = new Map(parsed.filter(([, t]) => t !== null) as [string, string][]);
    if ((wanted.length > 0 || e.SourceFilter) && !SOURCE_FILTER_TYPES.includes(source.DataSourceType)) {
      add(name, wanted.length > 0 ? 'SourceColumns' : 'SourceFilter', 'error', `only supported for ${SOURCE_FILTER_TYPES.join(', ')}`);
    }
    for (const [n, t] of casts) {
      if (!snowflake) add(name, 'SourceColumns', 'error', `column ${n}: a cast (name::TYPE) is only supported for SNOWFLAKE_01`);
      else if (!n || !/^[A-Za-z0-9_]+$/.test(t)) add(name, 'SourceColumns', 'error', `column ${n}::${t}: use name::TYPE with TYPE letters, digits or underscore only, e.g. TIJD::VARCHAR`);
      else if (e.IsIncremental === 1 && n === e.IsIncrementalColumn) add(name, 'SourceColumns', 'error', `column ${n} is the IsIncrementalColumn: no cast, the watermark query reads the column as it is`);
    }
    if (snowflake && columns) {
      // Delta has no TIME type: the Copy activity to a delta landing fails on it (DeltaNotSupportedInterimDataType, found 2026-10-26).
      for (const [n, ctype] of columns) {
        if (ctype.toUpperCase() === 'TIME' && (wanted.length === 0 || wanted.includes(n)) && !casts.get(n)) {
          add(name, 'SourceColumns', e.FileType === 'delta' ? 'error' : 'warning',
            `column ${n} is type TIME, which Delta cannot hold (parquet landing: not tested): list the columns in SourceColumns and write ${n}::VARCHAR`);
        }
      }
    }
    const before = originals.get(entityKey(e));
    if (before && before.SourceColumns !== e.SourceColumns) {
      add(name, 'SourceColumns', 'warning', 'taking columns away from a table that is already in Bronze makes the Bronze merge fail '
        + '(DELTA_MERGE_UNRESOLVED_EXPRESSION, tested 2026-10-20): drop the Bronze and Silver table first. Adding columns is not tested');
      const beforeCasts = new Map(before.SourceColumns.split(',').map(splitColumn).filter(([, t]) => t !== null) as [string, string][]);
      if (stable(Object.fromEntries(casts)) !== stable(Object.fromEntries(beforeCasts))) {
        add(name, 'SourceColumns', 'warning', 'a cast changes the type of the column in the landing zone; for a table already in Bronze '
          + 'the merge can fail on the type change (not tested)');
      }
    }
    if (e.SourceFilter.includes(';')) add(name, 'SourceFilter', 'error', 'must be one predicate: no semicolon');
    else if (e.SourceFilter) add(name, 'SourceFilter', 'warning', 'runs against the source at load time; the dry run does not test the predicate');

    if (wanted.length > 0) {
      const have = new Set(wanted.map(norm));
      for (const pk of csv(e.PrimaryKeys)) if (!have.has(norm(pk))) add(name, 'PrimaryKeys', 'error', `column ${pk} is not in SourceColumns`);
      if (e.IsIncremental === 1 && e.IsIncrementalColumn && !have.has(norm(e.IsIncrementalColumn))) {
        add(name, 'IsIncrementalColumn', 'error', `column ${e.IsIncrementalColumn} is not in SourceColumns`);
      }
      if (columns && columns.size > 0) {
        const known = new Set([...columns.keys()].map(norm));
        for (const c of wanted.filter((c) => !known.has(norm(c)))) add(name, 'SourceColumns', 'error', `column ${c} not found by discovery`);
      }
    }
    for (const layer of ['Bronze', 'Silver'] as const) {
      const mode = e[`${layer}Mode`];
      const rules = e[`${layer}Rules`];
      if (mode === 'replace' && rules.length === 0) add(name, `${layer}CleansingRules`, 'error', 'replace with an empty list: choose "Remove all" instead');
      if (mode === 'replace') {
        rules.forEach((rule, i) => {
          for (const [level, message] of validateRule(rule, columns && columns.size > 0 ? [...columns.keys()] : undefined)) {
            add(name, `${layer}CleansingRules[${i + 1}]`, level, message);
          }
        });
      }
      const existing = originals.get(entityKey(e))?.[`${layer}Rules`];
      if (mode === 'clear' && existing && existing.length > 0) add(name, `${layer}CleansingRules`, 'warning', `removes all ${existing.length} existing rule(s)`);
    }
  }
  return problems;
}
