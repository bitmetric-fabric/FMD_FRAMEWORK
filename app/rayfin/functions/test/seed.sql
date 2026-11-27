-- Test data for the query tests (test/queries.test.ts). Fixed GUIDs, times relative to now.
-- Workspaces: DATA and CODE of D and of T. Entities 1-3 in D (3 has no schema, as a MySQL table), 4 in T.
-- Runs in the CODE workspace of D, each LOAD_ALL > LOAD_* > copy pipeline:
--   A: succeeded 3 days ago (Landingzone and Bronze of entity 1)
--   B: failed 1 day ago (Landingzone of entity 2 ok, Bronze of entity 2 fails with "boom")
--   C: still running, started 10 minutes ago (copy of entity 3 has no End)
--   E: succeeded 40 days ago (outside a 30-day window)
-- Run X is in the CODE workspace of T and must never show up for D.
DECLARE @now DATETIME2(6) = SYSUTCDATETIME();
DECLARE @dataD UNIQUEIDENTIFIER = '11111111-0000-0000-0000-000000000001',
        @codeD UNIQUEIDENTIFIER = '11111111-0000-0000-0000-000000000002',
        @dataT UNIQUEIDENTIFIER = '11111111-0000-0000-0000-000000000003',
        @codeT UNIQUEIDENTIFIER = '11111111-0000-0000-0000-000000000004';

INSERT INTO integration.Workspace (WorkspaceGuid, Name) VALUES
  (@dataD, 'FMD INTEGRATION DATA (D)'), (@codeD, 'FMD INTEGRATION CODE (D)'),
  (@dataT, 'FMD INTEGRATION DATA (T)'), (@codeT, 'FMD INTEGRATION CODE (T)'),
  -- A developer workspace (with a landing zone) and an A workspace without one: A does not count as an environment.
  ('11111111-0000-0000-0000-000000000005', 'DEV_MITCHELL_FMD_INTEGRATION_DATA'), ('11111111-0000-0000-0000-000000000006', 'FMD INTEGRATION DATA (A)');

INSERT INTO integration.Lakehouse (LakehouseGuid, WorkspaceGuid, Name) VALUES
  ('22222222-0000-0000-0000-000000000001', @dataD, 'LH_DATA_LANDINGZONE'),
  ('22222222-0000-0000-0000-000000000002', @dataD, 'LH_BRONZE_LAYER'),
  ('22222222-0000-0000-0000-000000000003', @dataD, 'LH_SILVER_LAYER'),
  ('22222222-0000-0000-0000-000000000004', @dataT, 'LH_DATA_LANDINGZONE'),
  ('22222222-0000-0000-0000-000000000005', @dataT, 'LH_BRONZE_LAYER'),
  ('22222222-0000-0000-0000-000000000006', @dataT, 'LH_SILVER_LAYER'),
  ('22222222-0000-0000-0000-000000000007', '11111111-0000-0000-0000-000000000005', 'LH_DATA_LANDINGZONE'),
  ('22222222-0000-0000-0000-000000000008', '11111111-0000-0000-0000-000000000006', 'LH_BRONZE_LAYER');

INSERT INTO integration.Connection (ConnectionGuid, Name, Type) VALUES ('33333333-0000-0000-0000-000000000001', 'CON_TEST', 'SQL');
INSERT INTO integration.DataSource (ConnectionId, Name, Namespace, Type) VALUES (1, 'ERP', 'erp', 'ASQL_01'), (1, 'MYDB', 'my', 'MYSQL_01');

INSERT INTO integration.LandingzoneEntity (DataSourceId, LakehouseId, SourceSchema, SourceName, FileName, FileType, FilePath) VALUES
  (1, 1, 'dbo', 'Klant', 'Klant', 'parquet', 'erp'),
  (1, 1, 'dbo', 'Orderregel', 'Orderregel', 'parquet', 'erp'),
  (2, 1, NULL, 'LOAN', 'LOAN', 'parquet', 'my'),
  (1, 4, 'dbo', 'Klant', 'Klant', 'parquet', 'erp');
INSERT INTO integration.BronzeLayerEntity (LandingzoneEntityId, LakehouseId, [Schema], Name, PrimaryKeys) VALUES
  (1, 2, 'erp', 'Klant', 'Id'), (2, 2, 'erp', 'Orderregel', 'Id'), (3, 2, 'my', 'LOAN', 'Id'), (4, 5, 'erp', 'Klant', 'Id');
INSERT INTO integration.SilverLayerEntity (BronzeLayerEntityId, LakehouseId, [Schema], Name) VALUES
  (1, 3, 'erp', 'Klant'), (2, 3, 'erp', 'Orderregel'), (3, 3, 'my', 'LOAN'), (4, 6, 'erp', 'Klant');

DECLARE @runs TABLE (Run UNIQUEIDENTIFIER, Parent UNIQUEIDENTIFIER, Ws UNIQUEIDENTIFIER, Name VARCHAR(100), StartAt DATETIME2(6), EndAt DATETIME2(6), EndType VARCHAR(50));
INSERT INTO @runs VALUES
  ('AAAAAAAA-0000-0000-0000-000000000000', NULL, @codeD, 'PL_FMD_LOAD_ALL', DATEADD(DAY, -3, @now), DATEADD(MINUTE, 30, DATEADD(DAY, -3, @now)), 'EndPipeline'),
  ('AAAAAAAA-0000-0000-0000-000000000001', 'AAAAAAAA-0000-0000-0000-000000000000', @codeD, 'PL_FMD_LOAD_LANDINGZONE', DATEADD(DAY, -3, @now), DATEADD(MINUTE, 10, DATEADD(DAY, -3, @now)), 'EndPipeline'),
  ('AAAAAAAA-0000-0000-0000-000000000002', 'AAAAAAAA-0000-0000-0000-000000000001', @codeD, 'PL_FMD_LDZ_COPY_FROM_ASQL_01', DATEADD(DAY, -3, @now), DATEADD(MINUTE, 9, DATEADD(DAY, -3, @now)), 'EndPipeline'),
  ('AAAAAAAA-0000-0000-0000-000000000003', 'AAAAAAAA-0000-0000-0000-000000000000', @codeD, 'PL_FMD_LOAD_BRONZE', DATEADD(MINUTE, 10, DATEADD(DAY, -3, @now)), DATEADD(MINUTE, 20, DATEADD(DAY, -3, @now)), 'EndPipeline'),
  ('BBBBBBBB-0000-0000-0000-000000000000', NULL, @codeD, 'PL_FMD_LOAD_ALL', DATEADD(DAY, -1, @now), DATEADD(MINUTE, 15, DATEADD(DAY, -1, @now)), 'FailPipeline'),
  ('BBBBBBBB-0000-0000-0000-000000000001', 'BBBBBBBB-0000-0000-0000-000000000000', @codeD, 'PL_FMD_LOAD_LANDINGZONE', DATEADD(DAY, -1, @now), DATEADD(MINUTE, 5, DATEADD(DAY, -1, @now)), 'EndPipeline'),
  ('BBBBBBBB-0000-0000-0000-000000000002', 'BBBBBBBB-0000-0000-0000-000000000001', @codeD, 'PL_FMD_LDZ_COPY_FROM_ASQL_01', DATEADD(DAY, -1, @now), DATEADD(MINUTE, 4, DATEADD(DAY, -1, @now)), 'EndPipeline'),
  ('BBBBBBBB-0000-0000-0000-000000000003', 'BBBBBBBB-0000-0000-0000-000000000000', @codeD, 'PL_FMD_LOAD_BRONZE', DATEADD(MINUTE, 5, DATEADD(DAY, -1, @now)), DATEADD(MINUTE, 14, DATEADD(DAY, -1, @now)), 'FailPipeline'),
  ('CCCCCCCC-0000-0000-0000-000000000000', NULL, @codeD, 'PL_FMD_LOAD_ALL', DATEADD(MINUTE, -10, @now), NULL, NULL),
  ('CCCCCCCC-0000-0000-0000-000000000001', 'CCCCCCCC-0000-0000-0000-000000000000', @codeD, 'PL_FMD_LOAD_LANDINGZONE', DATEADD(MINUTE, -10, @now), NULL, NULL),
  ('CCCCCCCC-0000-0000-0000-000000000002', 'CCCCCCCC-0000-0000-0000-000000000001', @codeD, 'PL_FMD_LDZ_COPY_FROM_MYSQL_01', DATEADD(MINUTE, -9, @now), NULL, NULL),
  ('EEEEEEEE-0000-0000-0000-000000000000', NULL, @codeD, 'PL_FMD_LOAD_ALL', DATEADD(DAY, -40, @now), DATEADD(MINUTE, 20, DATEADD(DAY, -40, @now)), 'EndPipeline'),
  ('FFFFFFFF-0000-0000-0000-000000000000', NULL, @codeD, 'PL_FMD_LOAD_ALL', DATEADD(DAY, -2, @now), DATEADD(MINUTE, 5, DATEADD(DAY, -2, @now)), 'FailedPipeline'),
  ('FFFFFFFF-0000-0000-0000-000000000001', 'FFFFFFFF-0000-0000-0000-000000000000', @codeD, 'PL_FMD_LDZ_COPY_FROM_ASQL_01', DATEADD(DAY, -2, @now), DATEADD(MINUTE, 4, DATEADD(DAY, -2, @now)), 'FailedPipeline'),
  ('99999999-0000-0000-0000-000000000000', NULL, @codeD, 'PL_FMD_DISCOVER_SOURCE', DATEADD(HOUR, -6, @now), DATEADD(SECOND, 40, DATEADD(HOUR, -6, @now)), 'EndPipeline'),
  ('88888888-0000-0000-0000-000000000000', NULL, @codeD, 'PL_FMD_LOAD_ALL', DATEADD(DAY, -4, @now), NULL, NULL),
  ('DDDDDDDD-0000-0000-0000-000000000000', NULL, @codeT, 'PL_FMD_LOAD_ALL', DATEADD(DAY, -2, @now), DATEADD(MINUTE, 20, DATEADD(DAY, -2, @now)), 'EndPipeline');

INSERT INTO logging.PipelineExecution (WorkspaceGuid, PipelineRunGuid, PipelineParentRunGuid, PipelineName, LogType, LogDateTime)
SELECT Ws, Run, Parent, Name, 'StartPipeline', StartAt FROM @runs
UNION ALL
SELECT Ws, Run, Parent, Name, EndType, EndAt FROM @runs WHERE EndAt IS NOT NULL
UNION ALL
-- Run F: LOAD_ALL logs its failure as soon as the landing zone fails, Bronze and Silver go on, and the run ends an hour later.
SELECT @codeD, 'FFFFFFFF-0000-0000-0000-000000000000', NULL, 'PL_FMD_LOAD_ALL', 'EndPipeline', DATEADD(MINUTE, 65, DATEADD(DAY, -2, @now));

INSERT INTO logging.CopyActivityExecution (WorkspaceGuid, PipelineRunGuid, PipelineParentRunGuid, EntityId, EntityLayer, LogType, LogDateTime, LogData) VALUES
  (@codeD, 'AAAAAAAA-0000-0000-0000-000000000002', 'AAAAAAAA-0000-0000-0000-000000000001', 1, 'Landingzone', 'StartCopyActivity', DATEADD(MINUTE, 1, DATEADD(DAY, -3, @now)), '{}'),
  (@codeD, 'AAAAAAAA-0000-0000-0000-000000000002', 'AAAAAAAA-0000-0000-0000-000000000001', 1, 'Landingzone', 'EndCopyActivity', DATEADD(MINUTE, 8, DATEADD(DAY, -3, @now)), '{"CopyOutput": {"rowsRead": 10, "rowsCopied": 10}}'),
  (@codeD, 'BBBBBBBB-0000-0000-0000-000000000002', 'BBBBBBBB-0000-0000-0000-000000000001', 2, 'Landingzone', 'StartCopyActivity', DATEADD(MINUTE, 1, DATEADD(DAY, -1, @now)), '{}'),
  (@codeD, 'BBBBBBBB-0000-0000-0000-000000000002', 'BBBBBBBB-0000-0000-0000-000000000001', 2, 'Landingzone', 'EndCopyActivity', DATEADD(MINUTE, 3, DATEADD(DAY, -1, @now)), '{"CopyOutput": {"rowsRead": 5, "rowsCopied": 5}}'),
  (@codeD, 'CCCCCCCC-0000-0000-0000-000000000002', 'CCCCCCCC-0000-0000-0000-000000000001', 3, 'Landingzone', 'StartCopyActivity', DATEADD(MINUTE, -8, @now), '{}'),
  -- Run H (4 days ago, never ended): its copy of entity 3 has a start and no end either.
  (@codeD, '88888888-0000-0000-0000-000000000001', '88888888-0000-0000-0000-000000000000', 3, 'Landingzone', 'StartCopyActivity', DATEADD(DAY, -4, @now), '{}'),
  -- A copy failure as the copy pipelines log it: the activity error object under "Message".
  (@codeD, 'FFFFFFFF-0000-0000-0000-000000000001', 'FFFFFFFF-0000-0000-0000-000000000000', 1, 'Landingzone', 'StartCopyActivity', DATEADD(MINUTE, 1, DATEADD(DAY, -2, @now)), '{}'),
  (@codeD, 'FFFFFFFF-0000-0000-0000-000000000001', 'FFFFFFFF-0000-0000-0000-000000000000', 1, 'Landingzone', 'FailedCopyActivity', DATEADD(MINUTE, 3, DATEADD(DAY, -2, @now)),
   '{"Action": "Error", "Message": {"errorCode": "2100", "message": "Login failed for user", "failureType": "UserError", "target": "CP_source_datalandingzone"}}');

INSERT INTO logging.NotebookExecution (WorkspaceGuid, PipelineRunGuid, PipelineParentRunGuid, EntityId, EntityLayer, LogType, LogDateTime, LogData) VALUES
  (@codeD, 'AAAAAAAA-0000-0000-0000-000000000003', 'AAAAAAAA-0000-0000-0000-000000000000', 1, 'Bronze', 'StartNotebookActivity', DATEADD(MINUTE, 11, DATEADD(DAY, -3, @now)), '{"Action": "Start"}'),
  (@codeD, 'AAAAAAAA-0000-0000-0000-000000000003', 'AAAAAAAA-0000-0000-0000-000000000000', 1, 'Bronze', 'EndNotebookActivity', DATEADD(MINUTE, 19, DATEADD(DAY, -3, @now)), '{"Action": "End", "CopyOutput": {"RowsWritten": 10}}'),
  (@codeD, 'BBBBBBBB-0000-0000-0000-000000000003', 'BBBBBBBB-0000-0000-0000-000000000000', 2, 'Bronze', 'StartNotebookActivity', DATEADD(MINUTE, 6, DATEADD(DAY, -1, @now)), '{"Action": "Start"}'),
  (@codeD, 'BBBBBBBB-0000-0000-0000-000000000003', 'BBBBBBBB-0000-0000-0000-000000000000', 2, 'Bronze', 'EndNotebookActivity', DATEADD(MINUTE, 13, DATEADD(DAY, -1, @now)), '{"Action": "Error", "ErrorMessage": "boom"}');

INSERT INTO logging.ConfigChange (ChangeDateTime, ChangedBy, Action, ObjectType, ObjectId, OldValue, NewValue, Reason) VALUES
  (DATEADD(HOUR, -2, @now), 'a@example.com', 'ResetWatermark', 'LandingzoneEntity', 1, '2026-01-01', NULL, 'test oud'),
  (DATEADD(HOUR, -1, @now), 'b@example.com', 'SkipQueue', 'LandingzoneEntity', 2, NULL, NULL, 'test nieuw');
