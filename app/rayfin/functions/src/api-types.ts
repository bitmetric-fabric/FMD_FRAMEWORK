// The contract between the frontend and the functions. Node-free on purpose: the frontend imports it too.
// Inputs are primitives (sources and entities travel as JSON text) so the generated types.ts stays simple.

export type SourceRow = {
  ConnectionName: string;
  DataSourceName: string;
  Namespace: string;
  DataSourceType: string;
  LoadGroup: string | null;
};

// One registered table, as read from the configdb (the same columns the notebook reads).
export type EntityRow = {
  Namespace: string;
  DataSourceName: string;
  DataSourceType: string;
  ConnectionName: string;
  SourceSchema: string | null;
  SourceName: string;
  FileName: string;
  FileType: string;
  IsIncremental: boolean | number | null;
  IsIncrementalColumn: string | null;
  IsActive: boolean | number | null;
  CustomNotebookName: string | null;
  TargetSchema: string | null;
  TargetName: string | null;
  PrimaryKeys: string | null;
  BronzeRules: string | null;
  SilverRules: string | null;
  IsHistorized: boolean | number | null;
  EntityLoadGroup: string | null;
  SourceColumns: string | null;
  SourceFilter: string | null;
  Watermark: string | null;
};

export type RegistrationData = {
  workspaceName: string;
  workspaceGuid: string;
  sources: SourceRow[];
  entities: EntityRow[];
};

export type ConnectionRow = { Name: string; Type: string };

export type DiscoveredTable = {
  SourceSchema: string;
  SourceName: string;
  ObjectType: string | null;
  Columns: { Name: string; Type: string }[];
  PrimaryKeys: string;
  DiscoveredAt: string | null;
};

export type PreviewRow = {
  Action: string;
  SourceSchema: string;
  SourceName: string;
  Changes: string | null;
  Warning: string | null;
};
export type OrphanRow = { DataSourceName: string; SourceSchema: string; SourceName: string };
export type RegisteredRow = {
  SourceSchema: string;
  SourceName: string;
  IsActive: boolean | number;
  InLoadView: boolean | number | string;
  Watermark: string | null;
};
export type RequeuedRow = { SourceSchema: string; SourceName: string; Result: string };

export type RegisterResult = {
  resolvedWorkspace: string;
  dryRun: boolean;
  preview: PreviewRow[]; // dry run only
  orphans: OrphanRow[]; // dry run only
  registered: RegisteredRow[]; // real run only
  requeued: RequeuedRow[]; // real run with requeueSilver only
  silverChanged: string[]; // 'Schema.Name' of the entities whose Silver rule changes
};

export type WhoAmI = { caller: string | null; dbUser: string; database: string };
export type DiscoveryStart = { jobUrl: string; codeWorkspace: string };
export type DiscoveryStatus = { status: string; failureReason: string | null };

type NoInput = Record<string, never>;

export type FunctionsSchema = {
  whoAmI: { input: NoInput; output: WhoAmI };
  listConnections: { input: NoInput; output: ConnectionRow[] };
  loadRegistration: { input: { domain: string; environment: string }; output: RegistrationData };
  loadDiscovered: { input: { connectionName: string; dataSourceName: string }; output: DiscoveredTable[] };
  startDiscovery: {
    input: { connectionName: string; dataSourceName: string; schemaFilter: string; domain: string; environment: string };
    output: DiscoveryStart;
  };
  getDiscoveryStatus: { input: { jobUrl: string }; output: DiscoveryStatus };
  register: {
    input: {
      domain: string;
      environment: string;
      sourcesJson: string;
      entitiesJson: string;
      dryRun: boolean;
      requeueSilver: boolean;
    };
    output: RegisterResult;
  };
};
