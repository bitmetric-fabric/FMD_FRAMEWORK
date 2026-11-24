// All registered tables of this environment with their status per layer. Read only in phase 1.
import {
  Body1,
  Button,
  Caption1,
  Dropdown,
  Link,
  makeStyles,
  mergeClasses,
  Option,
  SearchBox,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Title2,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { ArrowClockwiseRegular } from '@fluentui/react-icons';
import { useMemo, useState } from 'react';
import type { EntityRow, LoadStatus, LoadStatusRow } from '../../../rayfin/functions/src/api-types.ts';
import type { ScreenProps } from '../App.tsx';
import { DOMAIN } from '../config.ts';
import { formatWhen, tableName } from '../monitoring/summary.ts';
import { filterTables, layerStates, type LayerState } from '../monitoring/tables.ts';
import { client } from '../rayfin.ts';
import { LoadStatusBadge } from './StatusBadge.tsx';
import { TablePanel } from './TablePanel.tsx';
import { useLoad } from './useLoad.ts';

const STATUSES: LoadStatus[] = ['Fout', 'Wachtrij', 'Nooit geladen', 'OK', 'Uitgeschakeld'];
const LAYERS = [['L', 'Landing zone'], ['B', 'Bronze'], ['S', 'Silver']] as const;
const STATE_TEXT: Record<LayerState, string> = { ok: 'geladen', fout: 'fout in de laatste run', leeg: 'nog niet geladen' };
const ALL = '__all__';

const useStyles = makeStyles({
  head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: tokens.spacingVerticalM },
  toolbar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalM, marginBottom: tokens.spacingVerticalM },
  search: { width: '280px' },
  count: { marginLeft: 'auto', color: tokens.colorNeutralForeground3 },
  dots: { display: 'inline-flex', gap: tokens.spacingHorizontalXS },
  dot: { width: '10px', height: '10px', borderRadius: tokens.borderRadiusCircular, display: 'inline-block' },
  ok: { backgroundColor: tokens.colorPaletteGreenBackground3 },
  fout: { backgroundColor: tokens.colorPaletteRedBackground3 },
  leeg: { backgroundColor: tokens.colorNeutralStroke1 },
  table: { backgroundColor: tokens.colorNeutralBackground1, borderRadius: tokens.borderRadiusMedium },
});

const keyOf = (source: string, schema: string | null, name: string) => `${source}|${schema ?? ''}|${name}`;

type Data = { rows: LoadStatusRow[]; entities: Map<string, EntityRow> };

export function Tables({ environment, onError, openTable }: ScreenProps) {
  const s = useStyles();
  const [search, setSearch] = useState('');
  const [source, setSource] = useState<string | null>(null);
  const [status, setStatus] = useState<LoadStatus | null>(null);
  const [selected, setSelected] = useState<number | null>(openTable);
  const { data, loading, reload } = useLoad<Data>(async () => {
    const [rows, registration] = await Promise.all([
      client.functions.loadStatus.invoke({ environment }),
      client.functions.loadRegistration.invoke({ domain: DOMAIN, environment }),
    ]);
    return { rows, entities: new Map(registration.entities.map((e) => [keyOf(e.DataSourceName, e.SourceSchema, e.SourceName), e])) };
  }, onError);

  const sources = useMemo(() => [...new Set((data?.rows ?? []).map((r) => r.DataSourceName))].sort(), [data]);
  const shown = useMemo(() => filterTables(data?.rows ?? [], { search, source, status }), [data, search, source, status]);
  const current = data?.rows.find((r) => r.LandingzoneEntityId === selected) ?? null;

  return (
    <div>
      <div className={s.head}>
        <Title2 as="h1">Tabellen</Title2>
        <Button icon={<ArrowClockwiseRegular />} onClick={reload} disabled={loading}>Vernieuwen</Button>
      </div>
      {loading && !data ? (
        <Spinner label="Laden…" />
      ) : !data ? null : (
        <>
          <div className={s.toolbar}>
            <SearchBox className={s.search} placeholder="Zoek op tabel of bron" value={search} onChange={(_, d) => setSearch(d.value)} />
            <Dropdown aria-label="Bron" value={source ?? 'Alle bronnen'} selectedOptions={[source ?? ALL]} onOptionSelect={(_, d) => setSource(d.optionValue === ALL ? null : d.optionValue ?? null)}>
              <Option value={ALL}>Alle bronnen</Option>
              {sources.map((x) => <Option key={x} value={x}>{x}</Option>)}
            </Dropdown>
            <Dropdown aria-label="Status" value={status ?? 'Alle statussen'} selectedOptions={[status ?? ALL]} onOptionSelect={(_, d) => setStatus(d.optionValue === ALL ? null : (d.optionValue as LoadStatus))}>
              <Option value={ALL}>Alle statussen</Option>
              {STATUSES.map((x) => <Option key={x} value={x}>{x}</Option>)}
            </Dropdown>
            <Caption1 className={s.count}>{shown.length} van {data.rows.length} tabellen</Caption1>
          </div>
          {shown.length === 0 ? (
            <Body1>{data.rows.length === 0 ? 'Er zijn in deze omgeving nog geen tabellen geregistreerd.' : 'Geen tabellen gevonden met deze filters.'}</Body1>
          ) : (
            <Table className={s.table} size="small" aria-label="Tabellen">
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>Tabel</TableHeaderCell>
                  <TableHeaderCell>Bron</TableHeaderCell>
                  <TableHeaderCell>
                    <Tooltip content="Status per laag: landing zone (L), Bronze (B) en Silver (S). Groen is geladen, rood is de laag waar de laatste run stopte, grijs is nog niet geladen." relationship="description">
                      <span tabIndex={0}>Lagen</span>
                    </Tooltip>
                  </TableHeaderCell>
                  <TableHeaderCell>Laatst geladen</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((r) => {
                  const layers = layerStates(r);
                  return (
                    <TableRow key={r.LandingzoneEntityId}>
                      <TableCell>
                        <Link as="button" onClick={() => setSelected(r.LandingzoneEntityId)}>{tableName(r.SourceSchema, r.SourceName)}</Link>
                      </TableCell>
                      <TableCell>{r.DataSourceName}</TableCell>
                      <TableCell>
                        <span className={s.dots}>
                          {LAYERS.map(([k, label]) => (
                            <Tooltip key={k} content={`${label}: ${STATE_TEXT[layers[k]]}`} relationship="label">
                              <span className={mergeClasses(s.dot, s[layers[k]])} tabIndex={0} />
                            </Tooltip>
                          ))}
                        </span>
                      </TableCell>
                      <TableCell>{formatWhen(r.LastLoadDatetime)}</TableCell>
                      <TableCell><LoadStatusBadge status={r.Status} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          {current && (
            <TablePanel
              environment={environment}
              status={current}
              entity={data.entities.get(keyOf(current.DataSourceName, current.SourceSchema, current.SourceName)) ?? null}
              onClose={() => setSelected(null)}
              onError={onError}
            />
          )}
        </>
      )}
    </div>
  );
}
