// Turning mssql rows into what the frontend expects. No imports: test/rows.test.ts loads this file directly.

type Row = Record<string, any>;

// mssql returns BIGINT and DECIMAL as text and datetimes as Date; the frontend gets numbers and ISO text.
const NUMERIC = new Set(['LandingzoneEntityId', 'EntityId', 'ObjectId', 'ChangeId', 'DurationSeconds', 'RowsRead', 'RowsWritten',
  'Entities', 'FailedEntities', 'PendingLandingzoneFiles', 'PendingBronzeFiles']);

export function plain<T>(rows: Row[]): T[] {
  return rows.map((row) => {
    const out: Row = {};
    for (const [key, value] of Object.entries(row)) {
      if (value instanceof Date) out[key] = value.toISOString();
      else if (value != null && NUMERIC.has(key)) out[key] = Number(value);
      else if (typeof value === 'string' && /Guid$/.test(key)) out[key] = value.toLowerCase();
      else out[key] = value;
    }
    return out as T;
  });
}

export function requireInt(value: number, min: number, max: number, what: string): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${what} moet een geheel getal tussen ${min} en ${max} zijn.`);
  return value;
}
