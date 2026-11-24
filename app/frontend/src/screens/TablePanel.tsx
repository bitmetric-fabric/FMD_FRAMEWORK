// Side panel with everything about one table: settings as registered, and the latest runs. Read only (phase 1).
import {
  Button,
  Caption1,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  makeStyles,
  mergeClasses,
  OverlayDrawer,
  Spinner,
  Subtitle2,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { DismissRegular } from '@fluentui/react-icons';
import type { EntityRow, LoadStatusRow, RunEntityRow } from '../../../rayfin/functions/src/api-types.ts';
import { formatWhen, tableName } from '../monitoring/summary.ts';
import { client } from '../rayfin.ts';
import { EntityRuns } from './EntityRuns.tsx';
import { LoadStatusBadge } from './StatusBadge.tsx';
import { useLoad } from './useLoad.ts';

const useStyles = makeStyles({
  grid: { display: 'grid', gridTemplateColumns: '160px 1fr', columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalXS, margin: `${tokens.spacingVerticalS} 0 ${tokens.spacingVerticalL}` },
  label: { color: tokens.colorNeutralForeground3, textDecorationLine: 'underline', textDecorationStyle: 'dotted', width: 'fit-content' },
  value: { wordBreak: 'break-word' },
  mono: { fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200 },
});

const yes = (v: boolean | number | null) => Boolean(Number(v));

type Field = { label: string; term: string; value: string; mono?: boolean };

function fields(e: EntityRow | null, status: LoadStatusRow): Field[] {
  if (!e) return [{ label: 'Registratie', term: 'De registratie van deze tabel kon niet worden gelezen.', value: '—' }];
  return [
    { label: 'Actief', term: 'IsActive: een uitgeschakelde tabel wordt niet geladen.', value: yes(e.IsActive) ? 'Ja' : 'Nee' },
    { label: 'Laadwijze', term: 'IsIncremental: volledig laadt elke keer alles, incrementeel alleen wat nieuwer is dan de watermark.', value: yes(e.IsIncremental) ? 'Incrementeel' : 'Volledig' },
    { label: 'Watermarkkolom', term: 'IsIncrementalColumn: de kolom waarop een incrementele load bepaalt wat nieuw is.', value: e.IsIncrementalColumn ?? '—' },
    { label: 'Watermark', term: 'LoadValue: tot waar de laatste incrementele load kwam.', value: status.LoadValue ?? '—', mono: true },
    { label: 'Sleutel', term: 'PrimaryKeys: de kolommen die een rij uniek maken (Bronze en Silver).', value: e.PrimaryKeys ?? '—', mono: true },
    { label: 'Historie', term: 'IsHistorized: bewaart in Silver elke versie van een rij (SCD type 2).', value: yes(e.IsHistorized) ? 'Aan' : 'Uit' },
    { label: 'Doel', term: 'Schema en naam van de tabel in Bronze en Silver.', value: e.TargetName ? tableName(e.TargetSchema, e.TargetName) : '—', mono: true },
    { label: 'Kolommen', term: 'SourceColumns: welke bronkolommen geladen worden.', value: e.SourceColumns || 'Alle', mono: Boolean(e.SourceColumns) },
    { label: 'Filter', term: 'SourceFilter: een voorwaarde op de bron, zonder WHERE.', value: e.SourceFilter || 'Geen', mono: Boolean(e.SourceFilter) },
    { label: 'Laadgroep', term: 'LoadGroup: welke schedule deze tabel laadt; leeg is die van de bron.', value: e.EntityLoadGroup || 'Die van de bron' },
    { label: 'Cleansing Bronze', term: 'CleansingRules: opschoonregels bij het laden in Bronze.', value: e.BronzeRules || 'Geen', mono: Boolean(e.BronzeRules) },
    { label: 'Cleansing Silver', term: 'CleansingRules: opschoonregels bij het laden in Silver.', value: e.SilverRules || 'Geen', mono: Boolean(e.SilverRules) },
    { label: 'Eigen notebook', term: 'CustomNotebookName: een eigen notebook dat de bron leest in plaats van de standaard pipeline.', value: e.CustomNotebookName || '—' },
  ];
}

type Props = { environment: string; status: LoadStatusRow; entity: EntityRow | null; onClose(): void; onError(text: string): void };

export function TablePanel({ environment, status, entity, onClose, onError }: Props) {
  const s = useStyles();
  const history = useLoad<RunEntityRow[]>(
    () => client.functions.entityHistory.invoke({ environment, landingzoneEntityId: status.LandingzoneEntityId, limit: 10 }),
    onError,
  );
  return (
    <OverlayDrawer open position="end" size="medium" onOpenChange={(_, d) => !d.open && onClose()}>
      <DrawerHeader>
        <DrawerHeaderTitle action={<Button appearance="subtle" aria-label="Sluiten" icon={<DismissRegular />} onClick={onClose} />}>
          {tableName(status.SourceSchema, status.SourceName)}
        </DrawerHeaderTitle>
        <Caption1>
          {status.DataSourceName} · <LoadStatusBadge status={status.Status} /> · laatst geladen {formatWhen(status.LastLoadDatetime)}
        </Caption1>
      </DrawerHeader>
      <DrawerBody>
        <Subtitle2>Instellingen</Subtitle2>
        <div className={s.grid}>
          {fields(entity, status).map((f) => (
            <div key={f.label} style={{ display: 'contents' }}>
              <Tooltip content={f.term} relationship="description">
                <span className={s.label} tabIndex={0}>{f.label}</span>
              </Tooltip>
              <span className={mergeClasses(s.value, f.mono && s.mono)}>{f.value}</span>
            </div>
          ))}
        </div>
        <Subtitle2>Laatste runs</Subtitle2>
        {history.loading && !history.data ? <Spinner size="small" label="Laden…" /> : <EntityRuns rows={history.data ?? []} showName={false} />}
      </DrawerBody>
    </OverlayDrawer>
  );
}
