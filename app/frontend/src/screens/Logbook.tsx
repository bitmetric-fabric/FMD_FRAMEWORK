// Who changed what, when and why (logging.ConfigChange). Read only.
import {
  Body1,
  Button,
  makeStyles,
  MessageBar,
  MessageBarBody,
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
} from '@fluentui/react-components';
import { ArrowClockwiseRegular } from '@fluentui/react-icons';
import { useMemo, useState } from 'react';
import type { ChangeRow } from '../../../rayfin/functions/src/api-types.ts';
import type { ScreenProps } from '../App.tsx';
import { formatWhen } from '../monitoring/summary.ts';
import { client } from '../rayfin.ts';
import { useLoad } from './useLoad.ts';

const useStyles = makeStyles({
  head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: tokens.spacingVerticalM },
  bar: { marginBottom: tokens.spacingVerticalM },
  search: { width: '320px', marginBottom: tokens.spacingVerticalM },
  table: { backgroundColor: tokens.colorNeutralBackground1, borderRadius: tokens.borderRadiusMedium },
  mono: { fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200, wordBreak: 'break-word' },
  wrap: { wordBreak: 'break-all' },
});

const change = (r: ChangeRow) => `${r.OldValue ?? '—'} → ${r.NewValue ?? '—'}`;

export function Logbook({ onError }: ScreenProps) {
  const s = useStyles();
  const [search, setSearch] = useState('');
  const { data, loading, reload } = useLoad<ChangeRow[]>(() => client.functions.listChanges.invoke({ limit: 200 }), onError);
  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (data ?? []).filter((r) => !needle || [r.ChangedBy, r.Action, r.ObjectType, String(r.ObjectId), r.Reason].some((v) => v.toLowerCase().includes(needle)));
  }, [data, search]);

  return (
    <div>
      <div className={s.head}>
        <Title2 as="h1">Logboek</Title2>
        <Button icon={<ArrowClockwiseRegular />} onClick={reload} disabled={loading}>Vernieuwen</Button>
      </div>
      <MessageBar className={s.bar} intent="info">
        <MessageBarBody>
          Het logboek geldt voor alle omgevingen samen. De omgeving per regel wordt vastgelegd vanaf fase 2; tot dan staat hier wat de beheeracties uit de notebook schreven.
        </MessageBarBody>
      </MessageBar>
      <SearchBox className={s.search} placeholder="Zoek op wie, actie, object of reden" value={search} onChange={(_, d) => setSearch(d.value)} />
      {loading && !data ? (
        <Spinner label="Laden…" />
      ) : !data ? null : shown.length === 0 ? (
        <Body1>{data.length === 0 ? 'Nog geen wijzigingen.' : 'Geen wijzigingen gevonden met deze zoekterm.'}</Body1>
      ) : (
        <Table className={s.table} size="small" aria-label="Logboek">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Wanneer</TableHeaderCell>
              <TableHeaderCell>Wie</TableHeaderCell>
              <TableHeaderCell>Actie</TableHeaderCell>
              <TableHeaderCell>Object</TableHeaderCell>
              <TableHeaderCell>Oud → nieuw</TableHeaderCell>
              <TableHeaderCell>Reden</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r) => (
              <TableRow key={r.ChangeId}>
                <TableCell>{formatWhen(r.ChangeDateTime)}</TableCell>
                <TableCell className={s.wrap}>{r.ChangedBy}</TableCell>
                <TableCell className={s.wrap}>{r.Action}</TableCell>
                <TableCell>{r.ObjectType} #{r.ObjectId}</TableCell>
                <TableCell className={s.mono}>{change(r)}</TableCell>
                <TableCell>{r.Reason}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
