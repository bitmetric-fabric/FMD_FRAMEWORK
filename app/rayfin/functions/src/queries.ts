// The fixed read queries of the beheer app. The frontend never sends SQL; the Functions run only these.
// Tested against a local copy of the configdb: test/queries.test.ts.

// Parent/child links between pipeline runs, from every log table: a copy or notebook run does not always log
// itself in PipelineExecution.
const RUN_EDGES = `
edges AS (
    SELECT DISTINCT [PipelineRunGuid] AS [Child], [PipelineParentRunGuid] AS [Parent] FROM [logging].[PipelineExecution] WHERE [PipelineParentRunGuid] IS NOT NULL
    UNION
    SELECT DISTINCT [PipelineRunGuid], [PipelineParentRunGuid] FROM [logging].[CopyActivityExecution] WHERE [PipelineParentRunGuid] IS NOT NULL
    UNION
    SELECT DISTINCT [PipelineRunGuid], [PipelineParentRunGuid] FROM [logging].[NotebookExecution] WHERE [PipelineParentRunGuid] IS NOT NULL
)`;

// The error of one run, layer and entity: ErrorMessage from the JSON when there is one, else the raw LogData.
const ERROR_TEXT = `
OUTER APPLY (
    -- Notebooks log "ErrorMessage"; copy pipelines log the activity error object under "Message".
    SELECT TOP (1) LEFT(CASE WHEN ISJSON(l.[LogData]) = 1
                             THEN COALESCE(JSON_VALUE(l.[LogData], '$.ErrorMessage'), JSON_VALUE(l.[LogData], '$.Message.message'),
                                           JSON_VALUE(l.[LogData], '$.Message'), l.[LogData])
                             ELSE l.[LogData] END, 2000) AS [ErrorText]
    FROM (
        SELECT [PipelineRunGuid], [EntityLayer], [EntityId], [LogType], [LogDateTime], [LogData] FROM [logging].[CopyActivityExecution]
        UNION ALL
        SELECT [PipelineRunGuid], [EntityLayer], [EntityId], [LogType], [LogDateTime], [LogData] FROM [logging].[NotebookExecution]
    ) l
    WHERE l.[PipelineRunGuid] = e.[PipelineRunGuid] AND l.[EntityLayer] = e.[EntityLayer] AND l.[EntityId] = e.[EntityId]
      AND (l.[LogType] LIKE 'Fail%' OR (ISJSON(l.[LogData]) = 1 AND JSON_VALUE(l.[LogData], '$.Action') = 'Error'))
    ORDER BY l.[LogDateTime] DESC
) err`;

const ENTITY_COLUMNS = `
e.[PipelineRunGuid], e.[EntityLayer], e.[EntityId], e.[EntitySchema], e.[EntityName], e.[StartTime], e.[EndTime],
e.[DurationSeconds], e.[Status], e.[RowsRead], e.[RowsWritten], err.[ErrorText]`;

// @ws: name of the DATA workspace (the view has no GUID column).
export const LOAD_STATUS = `
SELECT [LandingzoneEntityId], [WorkspaceName], [DataSourceName], [SourceSchema], [SourceName], [IsActive], [LoadValue],
       [LastLoadDatetime], [LandingzoneLastEnd], [BronzeLastEnd], [SilverLastEnd], [LastErrorAt],
       [PendingLandingzoneFiles], [PendingBronzeFiles], [Status]
FROM [integration].[vw_LoadStatus]
WHERE [WorkspaceName] = @ws
ORDER BY [DataSourceName], [SourceSchema], [SourceName]`;

// @code: GUID of the CODE workspace; @days: window. A top-level run is a started run whose parent is not a run we
// logged (LOAD_ALL under the schedule wrapper, or a LOAD_* started by hand).
export const RUNS_FOR_WORKSPACE = `
WITH ${RUN_EDGES},
roots AS (
    SELECT s.[PipelineRunGuid] AS [RunGuid], MIN(s.[PipelineName]) AS [PipelineName], MIN(s.[LogDateTime]) AS [StartTime]
    FROM [logging].[PipelineExecution] s
    WHERE s.[WorkspaceGuid] = @code AND s.[LogType] LIKE 'Start%' AND s.[LogDateTime] >= DATEADD(DAY, -@days, SYSUTCDATETIME())
      AND (s.[PipelineParentRunGuid] IS NULL
           OR NOT EXISTS (SELECT 1 FROM [logging].[PipelineExecution] p WHERE p.[PipelineRunGuid] = s.[PipelineParentRunGuid]))
    GROUP BY s.[PipelineRunGuid]
),
tree AS (
    SELECT [RunGuid] AS [Root], [RunGuid] AS [Node] FROM roots
    UNION ALL
    SELECT t.[Root], ed.[Child] FROM tree t JOIN edges ed ON ed.[Parent] = t.[Node] AND ed.[Child] <> t.[Node]
),
-- LOAD_ALL logs a failure as soon as the landing zone fails and goes on with Bronze and Silver, so the run ends at its
-- last End/Fail record, not its first.
own AS (
    SELECT [PipelineRunGuid],
           MAX(CASE WHEN [LogType] LIKE 'End%' OR [LogType] LIKE 'Fail%' THEN [LogDateTime] END) AS [EndTime],
           MAX(CASE WHEN [LogType] LIKE 'Fail%' THEN 1 ELSE 0 END) AS [HasFailed],
           MAX(CASE WHEN [LogType] LIKE 'End%' THEN 1 ELSE 0 END) AS [HasEnded]
    FROM [logging].[PipelineExecution]
    WHERE [PipelineRunGuid] IN (SELECT [RunGuid] FROM roots)
    GROUP BY [PipelineRunGuid]
),
ent AS (
    SELECT t.[Root], COUNT(*) AS [Entities], SUM(CASE WHEN e.[Status] = 'Failed' THEN 1 ELSE 0 END) AS [FailedEntities]
    FROM (SELECT DISTINCT [Root], [Node] FROM tree) t
    JOIN [logging].[vw_ExecutionSummary] e ON e.[PipelineRunGuid] = t.[Node]
    GROUP BY t.[Root]
)
SELECT r.[RunGuid], r.[PipelineName], r.[StartTime], o.[EndTime],
       -- A cancelled or killed run logs no end at all; after a day it is no longer shown as running.
       CASE WHEN o.[HasFailed] = 1 THEN 'Failed' WHEN o.[HasEnded] = 1 THEN 'Succeeded'
            WHEN r.[StartTime] < DATEADD(DAY, -1, SYSUTCDATETIME()) THEN 'Unknown' ELSE 'Running' END AS [Status],
       CASE WHEN o.[EndTime] IS NULL THEN NULL
            ELSE CAST(DATEDIFF_BIG(MILLISECOND, r.[StartTime], o.[EndTime]) / 1000.0 AS DECIMAL(18, 3)) END AS [DurationSeconds],
       ISNULL(n.[Entities], 0) AS [Entities], ISNULL(n.[FailedEntities], 0) AS [FailedEntities]
FROM roots r
LEFT JOIN own o ON o.[PipelineRunGuid] = r.[RunGuid]
LEFT JOIN ent n ON n.[Root] = r.[RunGuid]
ORDER BY r.[StartTime] DESC
OPTION (MAXRECURSION 100)`;

// @run: GUID of a top-level run. Every entity row under it, landing zone first.
export const RUN_ENTITIES = `
WITH ${RUN_EDGES},
tree AS (
    SELECT @run AS [Node]
    UNION ALL
    SELECT ed.[Child] FROM tree t JOIN edges ed ON ed.[Parent] = t.[Node] AND ed.[Child] <> t.[Node]
)
SELECT ${ENTITY_COLUMNS}
FROM [logging].[vw_ExecutionSummary] e
${ERROR_TEXT}
WHERE e.[PipelineRunGuid] IN (SELECT [Node] FROM tree)
ORDER BY CASE e.[EntityLayer] WHEN 'Landingzone' THEN 1 WHEN 'Bronze' THEN 2 ELSE 3 END, e.[StartTime], e.[EntityName]
OPTION (MAXRECURSION 100)`;

// @lz: LandingzoneEntityId; @limit: number of rows. The runs of that table in every layer, newest first.
export const ENTITY_HISTORY = `
SELECT TOP (@limit) ${ENTITY_COLUMNS}
FROM [logging].[vw_ExecutionSummary] e
${ERROR_TEXT}
WHERE (e.[EntityLayer] = 'Landingzone' AND e.[EntityId] = @lz)
   OR (e.[EntityLayer] = 'Bronze' AND e.[EntityId] IN (SELECT [BronzeLayerEntityId] FROM [integration].[BronzeLayerEntity] WHERE [LandingzoneEntityId] = @lz))
   OR (e.[EntityLayer] = 'Silver' AND e.[EntityId] IN (
        SELECT s.[SilverLayerEntityId] FROM [integration].[SilverLayerEntity] s
        JOIN [integration].[BronzeLayerEntity] b ON b.[BronzeLayerEntityId] = s.[BronzeLayerEntityId]
        WHERE b.[LandingzoneEntityId] = @lz))
ORDER BY e.[StartTime] DESC`;

// @limit: number of rows.
export const CHANGES = `
SELECT TOP (@limit) [ChangeId], [ChangeDateTime], [ChangedBy], [Action], [ObjectType], [ObjectId], [OldValue], [NewValue], [Reason]
FROM [logging].[ConfigChange]
ORDER BY [ChangeDateTime] DESC, [ChangeId] DESC`;

// The DATA workspaces of the integration domain that have an active landing zone: one per environment, plus the
// developer workspaces. The environment code is derived from the name in rows.ts (environmentsFromWorkspaces).
export const DATA_WORKSPACES = `
SELECT DISTINCT w.[Name]
FROM [integration].[Workspace] w
JOIN [integration].[Lakehouse] l ON l.[WorkspaceGuid] = w.[WorkspaceGuid] AND l.[Name] = 'LH_DATA_LANDINGZONE' AND l.[IsActive] = 1
WHERE w.[Name] LIKE '%INTEGRATION DATA%' OR w.[Name] LIKE '%INTEGRATION[_]DATA%'
ORDER BY w.[Name]`;

// @ws: name of the DATA workspace; @n: bars per table. The last @n entity runs of every table, over all three layers.
export const TABLE_RUN_BARS = `
WITH ent AS (
    SELECT le.[LandingzoneEntityId], ble.[BronzeLayerEntityId], sle.[SilverLayerEntityId]
    FROM [integration].[LandingzoneEntity] le
    JOIN [integration].[Lakehouse] lh ON lh.[LakehouseId] = le.[LakehouseId]
    JOIN [integration].[Workspace] w ON w.[WorkspaceGuid] = lh.[WorkspaceGuid]
    LEFT JOIN [integration].[BronzeLayerEntity] ble ON ble.[LandingzoneEntityId] = le.[LandingzoneEntityId]
    LEFT JOIN [integration].[SilverLayerEntity] sle ON sle.[BronzeLayerEntityId] = ble.[BronzeLayerEntityId]
    WHERE w.[Name] = @ws
),
ranked AS (
    SELECT ent.[LandingzoneEntityId], e.[StartTime], e.[Status], e.[DurationSeconds],
           ROW_NUMBER() OVER (PARTITION BY ent.[LandingzoneEntityId] ORDER BY e.[StartTime] DESC) AS [rn]
    FROM ent
    JOIN [logging].[vw_ExecutionSummary] e
      ON (e.[EntityLayer] = 'Landingzone' AND e.[EntityId] = ent.[LandingzoneEntityId])
      OR (e.[EntityLayer] = 'Bronze' AND e.[EntityId] = ent.[BronzeLayerEntityId])
      OR (e.[EntityLayer] = 'Silver' AND e.[EntityId] = ent.[SilverLayerEntityId])
)
-- A step without an end for more than a day was cancelled or killed, not still running (as in RUNS_FOR_WORKSPACE).
SELECT [LandingzoneEntityId], [StartTime],
       CASE WHEN [Status] = 'Running' AND [StartTime] < DATEADD(DAY, -1, SYSUTCDATETIME()) THEN 'Unknown' ELSE [Status] END AS [Status],
       [DurationSeconds]
FROM ranked
WHERE [rn] <= @n
ORDER BY [LandingzoneEntityId], [StartTime] DESC`;
