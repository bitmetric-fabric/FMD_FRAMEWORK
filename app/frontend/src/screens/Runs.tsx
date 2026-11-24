// Run history of this environment. Starting a load follows in phase 3.
import {
  Body1,
  Button,
  Caption1,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  Dropdown,
  Link,
  makeStyles,
  Option,
  OverlayDrawer,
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
import { ArrowClockwiseRegular, DismissRegular } from '@fluentui/react-icons';
import { useState } from 'react';
import type { RunEntityRow, RunRow } from '../../../rayfin/functions/src/api-types.ts';
import type { ScreenProps } from '../App.tsx';
import { formatDuration, formatWhen } from '../monitoring/summary.ts';
import { client } from '../rayfin.ts';
import { EntityRuns } from './EntityRuns.tsx';
import { RunStatusBadge } from './StatusBadge.tsx';
import { useLoad } from './useLoad.ts';

const WINDOWS = [
  { days: 1, label: 'Laatste 24 uur' },
  { days: 7, label: 'Laatste 7 dagen' },
  { days: 30, label: 'Laatste 30 dagen' },
];

const useStyles = makeStyles({
  head: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, marginBottom: tokens.spacingVerticalM },
  title: { marginRight: 'auto' },
  note: { color: tokens.colorNeutralForeground3, marginBottom: tokens.spacingVerticalM, display: 'block' },
  table: { backgroundColor: tokens.colorNeutralBackground1, borderRadius: tokens.borderRadiusMedium },
  number: { fontVariantNumeric: 'tabular-nums' },
  bad: { color: tokens.colorPaletteRedForeground1, fontWeight: tokens.fontWeightSemibold },
});

function RunDetail({ environment, run, onClose, onError }: { environment: string; run: RunRow; onClose(): void; onError(text: string): void }) {
  const detail = useLoad<RunEntityRow[]>(() => client.functions.runEntities.invoke({ environment, runGuid: run.RunGuid }), onError);
  return (
    <OverlayDrawer open position="end" size="large" onOpenChange={(_, d) => !d.open && onClose()}>
      <DrawerHeader>
        <DrawerHeaderTitle action={<Button appearance="subtle" aria-label="Sluiten" icon={<DismissRegular />} onClick={onClose} />}>
          Run van {formatWhen(run.StartTime)}
        </DrawerHeaderTitle>
        <Caption1>
          {run.PipelineName} · <RunStatusBadge status={run.Status} /> · duur {formatDuration(run.DurationSeconds)}
        </Caption1>
      </DrawerHeader>
      <DrawerBody>
        {detail.loading && !detail.data ? <Spinner size="small" label="Laden…" /> : <EntityRuns rows={detail.data ?? []} showName />}
      </DrawerBody>
    </OverlayDrawer>
  );
}

export function Runs({ environment, onError }: ScreenProps) {
  const s = useStyles();
  const [days, setDays] = useState(7);
  const [selected, setSelected] = useState<RunRow | null>(null);
  const { data, loading, reload } = useLoad<RunRow[]>(() => client.functions.listRuns.invoke({ environment, days }), onError);

  return (
    <div>
      <div className={s.head}>
        <Title2 as="h1" className={s.title}>Laden &amp; runs</Title2>
        <Dropdown
          aria-label="Periode"
          value={WINDOWS.find((w) => w.days === days)!.label}
          selectedOptions={[String(days)]}
          onOptionSelect={(_, d) => {
            setDays(Number(d.optionValue));
            reload();
          }}
        >
          {WINDOWS.map((w) => <Option key={w.days} value={String(w.days)}>{w.label}</Option>)}
        </Dropdown>
        <Button icon={<ArrowClockwiseRegular />} onClick={reload} disabled={loading}>Vernieuwen</Button>
      </div>
      <Caption1 className={s.note}>Laden starten vanuit de app volgt in fase 3. Start een load zolang via de pipeline in Fabric.</Caption1>
      {loading && !data ? (
        <Spinner label="Laden…" />
      ) : !data ? null : data.length === 0 ? (
        <Body1>Geen runs in deze periode.</Body1>
      ) : (
        <Table className={s.table} size="small" aria-label="Runs">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Start</TableHeaderCell>
              <TableHeaderCell>Pipeline</TableHeaderCell>
              <TableHeaderCell>Duur</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell className={s.number}>Tabellen</TableHeaderCell>
              <TableHeaderCell className={s.number}>Met fout</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((r) => (
              <TableRow key={r.RunGuid}>
                <TableCell><Link as="button" onClick={() => setSelected(r)}>{formatWhen(r.StartTime)}</Link></TableCell>
                <TableCell>{r.PipelineName}</TableCell>
                <TableCell>{formatDuration(r.DurationSeconds)}</TableCell>
                <TableCell><RunStatusBadge status={r.Status} /></TableCell>
                <TableCell className={s.number}>{r.Entities}</TableCell>
                <TableCell className={s.number}><span className={r.FailedEntities > 0 ? s.bad : undefined}>{r.FailedEntities}</span></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {selected && <RunDetail environment={environment} run={selected} onClose={() => setSelected(null)} onError={onError} />}
    </div>
  );
}
