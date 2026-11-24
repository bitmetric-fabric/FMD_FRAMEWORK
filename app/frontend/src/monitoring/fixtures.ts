// Test data builders for the monitoring tests.
import type { LoadStatusRow, RunRow } from '../../../rayfin/functions/src/api-types.ts';

export function statusRow(over: Partial<LoadStatusRow>): LoadStatusRow {
  return {
    LandingzoneEntityId: 1, WorkspaceName: 'W', DataSourceName: 'ERP', SourceSchema: 'dbo', SourceName: 'Klant', IsActive: true,
    LoadValue: null, LastLoadDatetime: null, LandingzoneLastEnd: null, BronzeLastEnd: null, SilverLastEnd: null, LastErrorAt: null,
    PendingLandingzoneFiles: 0, PendingBronzeFiles: 0, Status: 'OK', ...over,
  };
}

export function run(over: Partial<RunRow>): RunRow {
  return { RunGuid: 'r', PipelineName: 'PL_FMD_LOAD_ALL', StartTime: '2026-11-24T06:00:00.000Z', EndTime: null, Status: 'Running', DurationSeconds: null, Entities: 0, FailedEntities: 0, ...over };
}
