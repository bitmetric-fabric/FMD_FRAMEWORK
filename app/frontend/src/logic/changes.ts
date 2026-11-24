// What the review screen shows: per table and per source, what changes from the loaded state (old -> new), and how to
// undo one change. Pure functions over the state; what gets sent stays buildPayload's job.
import { changedFields, entitiesToRegister, entityKey, newEntity, stable } from './state.ts';
import type { Discovered, Entity, EntityKey, Rule, Source, State } from './types.ts';

export type FieldChange = { field: string; label: string; before: string; after: string };
export type TableChange = { key: EntityKey; entity: Entity; kind: 'new' | 'changed' | 'source'; fields: FieldChange[] };
export type SourceChange = { alias: string; kind: 'new' | 'changed'; fields: FieldChange[] };

/** Plain-language names, with the configdb term kept for the tooltip. */
export const FIELD_LABEL: Record<string, [string, string]> = {
  TargetSchema: ['Doelschema', 'TargetSchema'],
  TargetName: ['Doeltabel', 'TargetName'],
  FileName: ['Bestandsnaam', 'FileName'],
  FileType: ['Bestandstype', 'FileType'],
  IsIncremental: ['Incrementeel laden', 'IsIncremental'],
  IsIncrementalColumn: ['Watermarkkolom', 'IsIncrementalColumn'],
  CustomNotebookName: ['Eigen notebook', 'CustomNotebookName'],
  PrimaryKeys: ['Sleutelkolommen', 'PrimaryKeys'],
  IsActive: ['Actief', 'IsActive'],
  IsHistorized: ['Historie in Silver', 'IsHistorized'],
  LoadGroup: ['Laadgroep', 'LoadGroup'],
  SourceColumns: ['Kolommen', 'SourceColumns'],
  SourceFilter: ['Bronfilter', 'SourceFilter'],
  BronzeCleansingRules: ['Bronze-regels', 'BronzeLayerEntity.CleansingRules'],
  SilverCleansingRules: ['Silver-regels', 'SilverLayerEntity.CleansingRules'],
  ConnectionName: ['Connectie', 'ConnectionName'],
  DataSourceName: ['Database', 'DataSourceName'],
  Namespace: ['Namespace', 'Namespace'],
  DataSourceType: ['Brontype', 'DataSourceType'],
  HistoryDays: ['Dagen historie bij eerste load', 'HistoryDays'],
};

const SWITCHES = new Set(['IsIncremental', 'IsActive', 'IsHistorized']);
const show = (field: string, v: unknown): string =>
  SWITCHES.has(field) ? (v ? 'aan' : 'uit') : v === '' || v === null || v === undefined ? '—' : String(v);
const rules = (r: Rule[]) => (r.length === 0 ? 'geen' : r.map((x) => x.function).join(', '));
/** Rules that read the same by name changed in their columns or settings: say so, or the diff would read "x -> x". */
const ruleDiff = (before: Rule[], after: Rule[]): [string, string] => {
  const [b, a] = [rules(before), rules(after)];
  return b === a ? [b, `${a} (kolommen of instellingen gewijzigd)`] : [b, a];
};

export function describeTableChanges(state: State, original: State): TableChange[] {
  const originals = new Map(original.entities.map((e) => [entityKey(e), e]));
  return entitiesToRegister(state, original).map((e) => {
    const before = originals.get(entityKey(e));
    if (!e.Registered || !before) return { key: entityKey(e), entity: e, kind: 'new' as const, fields: [] };
    const fields = changedFields(e, before).map((f): FieldChange => {
      const layer = f.startsWith('Bronze') ? 'Bronze' : f.startsWith('Silver') ? 'Silver' : null;
      if (layer) {
        const [b, a] = ruleDiff(before[`${layer}Rules`], e[`${layer}Mode`] === 'clear' ? [] : e[`${layer}Rules`]);
        return { field: f, label: FIELD_LABEL[f][0], before: b, after: a };
      }
      const k = f as keyof Entity;
      return { field: f, label: FIELD_LABEL[f]?.[0] ?? f, before: show(f, before[k]), after: show(f, e[k]) };
    });
    return { key: entityKey(e), entity: e, kind: fields.length > 0 ? 'changed' as const : 'source' as const, fields };
  });
}

export function describeSourceChanges(state: State, original: State): SourceChange[] {
  const before = new Map(original.sources.map((s) => [s.Source, s]));
  return state.sources.flatMap((s): SourceChange[] => {
    const o = before.get(s.Source);
    if (!o) return [{ alias: s.Source, kind: 'new', fields: [] }];
    if (stable(o) === stable(s)) return [];
    const fields = (Object.keys(s) as (keyof Source)[]).filter((k) => k !== 'Source' && o[k] !== s[k])
      .map((k) => ({ field: k, label: FIELD_LABEL[k]?.[0] ?? k, before: show(k, o[k]), after: show(k, s[k]) }));
    return [{ alias: s.Source, kind: 'changed', fields }];
  });
}

/** Undo the changes of one table: back to the loaded row, or (a table that was going to be added) not added after all. */
export function revertTable(s: State, original: State, key: EntityKey, discovered?: Discovered): void {
  const at = s.entities.findIndex((e) => entityKey(e) === key);
  if (at < 0) return;
  const before = original.entities.find((e) => entityKey(e) === key);
  if (before) s.entities[at] = structuredClone(before);
  else {
    const source = s.sources.find((x) => x.Source === s.entities[at].Source);
    s.entities[at] = source ? newEntity(source, s.entities[at].SourceSchema, s.entities[at].SourceName, discovered) : { ...s.entities[at], Selected: false };
  }
}

/** Undo the changes of one source: back to the loaded row; a new source is removed with the tables that were found for it. */
export function revertSource(s: State, original: State, alias: string): void {
  const before = original.sources.find((x) => x.Source === alias);
  const at = s.sources.findIndex((x) => x.Source === alias);
  if (at < 0) return;
  if (before) s.sources[at] = structuredClone(before);
  else {
    s.sources.splice(at, 1);
    s.entities = s.entities.filter((e) => e.Source !== alias);
  }
}
