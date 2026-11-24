import { Badge, type BadgeProps } from '@fluentui/react-components';
import type { LoadStatus, RunStatus } from '../../../rayfin/functions/src/api-types.ts';

const LOAD: Record<LoadStatus, BadgeProps['color']> = {
  OK: 'success',
  Fout: 'danger',
  Wachtrij: 'warning',
  'Nooit geladen': 'informative',
  Uitgeschakeld: 'subtle',
};

export function LoadStatusBadge({ status }: { status: LoadStatus }) {
  return <Badge appearance="tint" color={LOAD[status]}>{status}</Badge>;
}

const RUN: Record<RunStatus, { label: string; color: BadgeProps['color'] }> = {
  Succeeded: { label: 'Geslaagd', color: 'success' },
  Failed: { label: 'Mislukt', color: 'danger' },
  Running: { label: 'Loopt', color: 'brand' },
  Unknown: { label: 'Geen einde gelogd', color: 'subtle' },
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  return <Badge appearance="tint" color={RUN[status].color}>{RUN[status].label}</Badge>;
}
