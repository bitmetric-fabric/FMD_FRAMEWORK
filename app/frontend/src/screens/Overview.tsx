// Startscherm: how the framework is doing in this environment.
import {
  Body1,
  Button,
  Caption1,
  Card,
  Link,
  makeStyles,
  mergeClasses,
  Spinner,
  Subtitle2,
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
import type { LoadStatusRow, RunRow } from '../../../rayfin/functions/src/api-types.ts';
import type { ScreenProps } from '../App.tsx';
import { formatDuration, formatWhen, loadRuns, recentErrors, runDuration, summarize, tableName } from '../monitoring/summary.ts';
import { client } from '../rayfin.ts';
import { useLoad } from './useLoad.ts';

const useStyles = makeStyles({
  head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: tokens.spacingVerticalM },
  tiles: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: tokens.spacingHorizontalM, marginBottom: tokens.spacingVerticalL },
  number: { display: 'block', fontSize: tokens.fontSizeHero700, fontWeight: tokens.fontWeightSemibold, lineHeight: tokens.lineHeightHero700, fontVariantNumeric: 'tabular-nums' },
  bad: { color: tokens.colorPaletteRedForeground1 },
  warn: { color: tokens.colorPaletteDarkOrangeForeground1 },
  muted: { color: tokens.colorNeutralForeground3 },
  section: { marginBottom: tokens.spacingVerticalL },
  chart: { display: 'flex', alignItems: 'flex-end', gap: '4px', height: '72px', marginTop: tokens.spacingVerticalS },
  bar: { flex: 1, minWidth: '8px', borderRadius: '2px 2px 0 0', backgroundColor: tokens.colorBrandBackground2Hover },
  barLast: { backgroundColor: tokens.colorBrandBackground },
  barFailed: { backgroundColor: tokens.colorPaletteRedBackground3 },
});

type Data = { rows: LoadStatusRow[]; runs: RunRow[] };

export function Overview({ environment, onError, onOpenTable }: ScreenProps) {
  const s = useStyles();
  const { data, loading, reload } = useLoad<Data>(async () => {
    const [rows, runs] = await Promise.all([
      client.functions.loadStatus.invoke({ environment }),
      client.functions.listRuns.invoke({ environment, days: 30 }),
    ]);
    return { rows, runs };
  }, onError);

  const runs = loadRuns(data?.runs ?? []);
  const summary = summarize(data?.rows ?? [], runs);
  const finished = runs.filter((r) => r.DurationSeconds !== null).slice(0, 14).reverse();
  const longest = Math.max(1, ...finished.map((r) => r.DurationSeconds ?? 0));
  const errors = recentErrors(data?.rows ?? [], 10);
  const last = summary.lastRun;

  return (
    <div>
      <div className={s.head}>
        <Title2 as="h1">Overzicht</Title2>
        <Button icon={<ArrowClockwiseRegular />} onClick={reload} disabled={loading}>Vernieuwen</Button>
      </div>
      {loading && !data ? (
        <Spinner label="Laden…" />
      ) : !data ? null : (
        <>
          <div className={s.tiles}>
            <Card>
              <Caption1>Actieve tabellen</Caption1>
              <span className={s.number}>{summary.active}</span>
            </Card>
            <Card>
              <Caption1>Met fout</Caption1>
              <span className={mergeClasses(s.number, summary.failed > 0 && s.bad)}>{summary.failed}</span>
            </Card>
            <Card>
              <Tooltip content="Bestanden die geland zijn maar nog niet in Bronze of Silver verwerkt (wachtrij)." relationship="description">
                <Caption1>In wachtrij</Caption1>
              </Tooltip>
              <span className={mergeClasses(s.number, summary.queued > 0 && s.warn)}>{summary.queued}</span>
            </Card>
            <Card>
              <Caption1>Laatste run</Caption1>
              {last ? (
                <>
                  <span className={mergeClasses(s.number, last.Status === 'Failed' && s.bad)}>{runDuration(last)}</span>
                  <Caption1 className={s.muted}>
                    {formatWhen(last.StartTime)} · {last.Status === 'Failed' ? 'mislukt' : last.Status === 'Running' ? 'loopt nog' : last.Status === 'Unknown' ? 'geen einde gelogd' : 'geslaagd'}
                  </Caption1>
                </>
              ) : (
                <Body1 className={s.muted}>Nog geen run</Body1>
              )}
            </Card>
          </div>

          <Card className={s.section}>
            <Subtitle2>Duur van de laatste runs</Subtitle2>
            {finished.length === 0 ? (
              <Body1 className={s.muted}>Nog geen afgeronde run in de laatste 30 dagen.</Body1>
            ) : (
              <div className={s.chart} role="img" aria-label={`Duur van de laatste ${finished.length} runs`}>
                {finished.map((r, i) => (
                  <Tooltip key={r.RunGuid} content={`${formatWhen(r.StartTime)}: ${formatDuration(r.DurationSeconds)}${r.Status === 'Failed' ? ', mislukt' : ''}`} relationship="label">
                    <div
                      className={mergeClasses(s.bar, r.Status === 'Failed' ? s.barFailed : i === finished.length - 1 && s.barLast)}
                      style={{ height: `${Math.max(4, ((r.DurationSeconds ?? 0) / longest) * 100)}%` }}
                    />
                  </Tooltip>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <Subtitle2>Recente fouten</Subtitle2>
            {errors.length === 0 ? (
              <Body1 className={s.muted}>Geen tabellen met een fout.</Body1>
            ) : (
              <Table size="small" aria-label="Recente fouten">
                <TableHeader>
                  <TableRow>
                    <TableHeaderCell>Tabel</TableHeaderCell>
                    <TableHeaderCell>Bron</TableHeaderCell>
                    <TableHeaderCell>Fout sinds</TableHeaderCell>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {errors.map((r) => (
                    <TableRow key={r.LandingzoneEntityId}>
                      <TableCell>
                        <Link as="button" onClick={() => onOpenTable(r.LandingzoneEntityId)}>{tableName(r.SourceSchema, r.SourceName)}</Link>
                      </TableCell>
                      <TableCell>{r.DataSourceName}</TableCell>
                      <TableCell>{formatWhen(r.LastErrorAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
