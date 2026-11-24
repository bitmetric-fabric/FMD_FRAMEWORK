// A list of entity runs (one table in one layer per row), with the error text unfolding under a failed row.
import { Caption1, makeStyles, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow, tokens } from '@fluentui/react-components';
import { Fragment } from 'react';
import type { RunEntityRow } from '../../../rayfin/functions/src/api-types.ts';
import { formatDuration, formatRows, formatWhen, tableName } from '../monitoring/summary.ts';
import { RunStatusBadge } from './StatusBadge.tsx';

const LAYER: Record<RunEntityRow['EntityLayer'], string> = { Landingzone: 'Landing zone', Bronze: 'Bronze', Silver: 'Silver' };

const useStyles = makeStyles({
  error: { whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0, fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200 },
  details: { padding: `0 ${tokens.spacingHorizontalS} ${tokens.spacingVerticalS}` },
  number: { textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
});

export function EntityRuns({ rows, showName }: { rows: RunEntityRow[]; showName: boolean }) {
  const s = useStyles();
  if (rows.length === 0) return <Caption1>Geen runs gevonden.</Caption1>;
  return (
    <Table size="small" aria-label="Runs per tabel en laag">
      <TableHeader>
        <TableRow>
          {showName && <TableHeaderCell>Tabel</TableHeaderCell>}
          <TableHeaderCell>Laag</TableHeaderCell>
          <TableHeaderCell>Start</TableHeaderCell>
          <TableHeaderCell>Duur</TableHeaderCell>
          <TableHeaderCell className={s.number}>Rijen gelezen</TableHeaderCell>
          <TableHeaderCell className={s.number}>Rijen geschreven</TableHeaderCell>
          <TableHeaderCell>Status</TableHeaderCell>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r, i) => (
          <Fragment key={`${r.PipelineRunGuid}-${r.EntityLayer}-${r.EntityId}-${i}`}>
            <TableRow>
              {showName && <TableCell>{r.EntityName ? tableName(r.EntitySchema, r.EntityName) : `#${r.EntityId}`}</TableCell>}
              <TableCell>{LAYER[r.EntityLayer]}</TableCell>
              <TableCell>{formatWhen(r.StartTime)}</TableCell>
              <TableCell>{r.Status === 'Running' ? 'loopt' : formatDuration(r.DurationSeconds)}</TableCell>
              <TableCell className={s.number}>{formatRows(r.RowsRead)}</TableCell>
              <TableCell className={s.number}>{formatRows(r.RowsWritten)}</TableCell>
              <TableCell><RunStatusBadge status={r.Status} /></TableCell>
            </TableRow>
            {r.ErrorText && (
              <TableRow>
                <TableCell colSpan={showName ? 7 : 6}>
                  <details className={s.details}>
                    <summary>Foutmelding</summary>
                    <pre className={s.error}>{r.ErrorText}</pre>
                  </details>
                </TableCell>
              </TableRow>
            )}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}
