// The registration as plain objects, the same shape as the notebook's state dicts (NB_FMD_REGISTRATION_FUNCTIONS).
// Field names are the ones sp_RegisterEntities reads, so the payload needs no translation.

export type Mode = 'keep' | 'replace' | 'clear';
export type Rule = { function: string; columns: string; parameters?: Record<string, unknown> };

export type Source = {
  Source: string; // alias: only exists in the lists, not in the database
  ConnectionName: string;
  DataSourceName: string;
  Namespace: string;
  DataSourceType: string;
  LoadGroup: string;
  HistoryDays: number | null;
};

export type Entity = {
  Source: string;
  SourceSchema: string;
  SourceName: string;
  TargetSchema: string;
  TargetName: string;
  FileName: string;
  FileType: string;
  IsIncremental: number;
  IsIncrementalColumn: string;
  CustomNotebookName: string;
  PrimaryKeys: string;
  IsActive: number;
  IsHistorized: number;
  LoadGroup: string;
  SourceColumns: string;
  SourceFilter: string;
  Watermark: string | null;
  BronzeRules: Rule[];
  SilverRules: Rule[];
  BronzeMode: Mode;
  SilverMode: Mode;
  Registered: boolean;
  Selected: boolean;
};

export type Connection = { Name: string; Type: string };

export type State = {
  domain: string;
  environment: string;
  workspace: string;
  sources: Source[];
  entities: Entity[];
  connections: Connection[];
};

export type Discovered = {
  ObjectType: string | null;
  Columns: { Name: string; Type: string }[];
  PrimaryKeys: string;
  DiscoveredAt: string | null;
};
/** {alias: {"schema\u0000name": Discovered}}: a Map key cannot be a tuple, so the pair is joined. */
export type DiscoveredBySource = Record<string, Record<string, Discovered>>;

export type Problem = { table: string; field: string; level: 'error' | 'warning'; message: string };
export type EntityKey = string;

export type SourcePayload = Record<string, string | number>;
export type EntityPayload = Record<string, string | number | Rule[]>;
