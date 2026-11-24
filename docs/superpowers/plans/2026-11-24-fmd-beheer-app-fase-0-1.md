# FMD-beheerapp, fase 0 en 1: implementatieplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** De basis van Fabric Apps in de trial bewijzen (fase 0) en de nieuwe app-schil met de monitoringschermen
bouwen die alleen lezen (fase 1).

**Architecture:** Verder op `feature/registratie-app` (P-030). De Functions-laag blijft (configdb via het secret
`CONFIG_WORKSPACE_ID`, vaste queries, `application`-identiteit); er komen leesfuncties bij voor laadstatus, runs en
logboek, met de SQL in één module die tegen een lokale SQL Server getest wordt. De frontend wordt opnieuw opgezet in
Fluent UI 2: een vast menu links, een omgevingskiezer bovenaan, en de schermen Overzicht, Tabellen, Laden & runs en
Logboek. Fase 2 en 3 krijgen een eigen plan na de uitkomst van fase 0.

**Tech Stack:** React 19 + Vite 8, `@fluentui/react-components` v9 en `@fluentui/react-icons`, Rayfin 1.36.2
(`@microsoft/rayfin-client`, `@microsoft/fabric-user-data-functions`), `mssql` 12, Node 24 (`node --test` op `.ts`),
SQL Server 2022 in Docker voor de querytests.

**Spec:** `docs/superpowers/specs/2026-11-24-fmd-beheer-app-design.md`

## Global Constraints

- Werk in de worktree van `feature/registratie-app` (`…/4426b7bb…/scratchpad/wt-app`). Bestanden LF.
- **Commit alleen na akkoord van Mitchell** (projectregel). Niets pushen, geen PR, geen `rayfin up` zonder akkoord.
- Iets in Fabric aanmaken (app-item, service principal-rechten, tenant-setting) gebeurt alleen na akkoord. De
  `CON_FMD_*`-connecties krijgen geen andere credential. Secrets nooit tonen of uitlezen.
- De frontend stuurt nooit SQL. Alle SQL staat vast in `app/rayfin/functions/src/queries.ts`.
- Geen workspace- of item-GUID in code (ADR-009); de configdb komt uit het secret `CONFIG_WORKSPACE_ID`.
- Zichtbare labels in gewoon Nederlands, de vakterm in een tooltip; waarschuwingen altijd zichtbaar. Niets start
  vanzelf behalve het lezen van het gekozen scherm.
- Identifiers en codecommentaar in het Engels; commits en documentatie in het Nederlands, zonder attributieregels.
- Omgeving: `D`, `T`, `A`, `P` of `DEV_<NAAM>`, regex `^(?:[DTAP]|DEV_[A-Za-z0-9_-]+)$` (zelfde als de Functions).
- Domein is vast `INTEGRATION` (business domains vallen buiten de scope).
- Productie (`P`) is altijd opvallend gemarkeerd in de omgevingskiezer.

## Review Focus

1. **Een omgeving zonder DATA-workspace** (A bestaat vaak niet): `sp_RegisterEntities` gooit een fout. Verwacht: een
   leesbare melding in het scherm ("Geen DATA-workspace gevonden voor omgeving A"), geen lege of crashende pagina.
   Test in Task 3 (`resolveDataWorkspace` geeft een `Error` met die tekst) en Task 4 (de schil toont een `MessageBar`).
2. **Een nieuwe installatie zonder logs**: geen runs, alle tabellen "Nooit geladen". Verwacht: tegels met 0 en "nog
   geen run", geen `NaN` of `Invalid Date`. Test in Task 5 (`summarize([], [])`).
3. **Een run die nog loopt** (geen End-record): verwacht status "Loopt", duur "loopt", nooit een negatieve duur. Test in
   Task 3 (query) en Task 5 (`formatDuration(null)`).
4. **Een tabel zonder schema** (MySQL zonder `SourceSchema`, `NULL`): verwacht naam zonder voorloop-punt. Test in Task 5
   (`tableName(null, 'LOAN') === 'LOAN'`).
5. **Rijen onbekend** (afgekapte `LogData`, oude runs): verwacht "—", niet 0. Test in Task 5 (`formatRows(null)`).

---

### Task 0: Het bestaande werk veiligstellen

**Files:** geen nieuwe; `.gitignore` in `app/` controleren.

- [ ] **Step 1:** Vraag Mitchell om akkoord voor een commit van P-030 plus spec en plan. Zonder akkoord: stop hier.
- [ ] **Step 2:** Controleer dat `app/frontend/mock/`, `app/frontend/vite.mock.config.ts`, `app/frontend/dist-mock/`,
  `node_modules/`, `dist/` en `rayfin/.env*` niet meegaan: `git status --short` mag ze niet als toe te voegen tonen
  (zet ze zo nodig in `app/.gitignore`).
- [ ] **Step 3:** Run `cd app/frontend && npm test && npm run build` en `cd app/rayfin/functions && npx tsc --build`.
  Expected: alles groen (stand van 2026-11-20).
- [ ] **Step 4: Commit**

```bash
git add app docs/adr/023-registratie-editor-als-fabric-app.md docs/adr/018-registratie-via-notebook.md docs/adr/README.md scripts/registration_golden.py docs/superpowers
git commit -m "Registratie-app (P-030) en ontwerp beheerapp vastgelegd"
```

---

### Task 1: Fase 0, de basis in de trial

Geen code; een test in Fabric met een vastgelegde uitkomst. Elke stap die iets aanmaakt, vraagt eerst akkoord.

**Files:**
- Modify: `../testplan-trial.md` (nieuw blok "T-APP01 t/m T-APP05")
- Modify: `../.claude/Progress.md` (P-030)

- [ ] **Step 1:** Vraag Mitchell welke service principal eigenaar wordt in de trial (een bestaande of een nieuwe) en
  hoe de CLI ermee inlogt. Toon of lees geen secret.
- [ ] **Step 2:** Controleer of de tenant-setting *Fabric Apps* aan staat (admin-portal of
  `GET https://api.fabric.microsoft.com/v1/admin/tenantsettings`, alleen lezen). Leg vast als T-APP01.
- [ ] **Step 3:** Run `npx rayfin login --help` en `npx rayfin up --help` in `app/`. Expected: een optie voor een service
  principal. Is die er niet, stop dan en leg aan Mitchell voor (spec: geen stille terugval). T-APP02.
- [ ] **Step 4 (na akkoord):** `npx rayfin up` als service principal in de trial-CONFIG-workspace, daarna
  `npx rayfin secret set CONFIG_WORKSPACE_ID`. Expected: een app-item met de eigenaar = service principal. T-APP03.
- [ ] **Step 5:** Open de app als Mitchell en roep `whoAmI` aan (de bestaande schil toont het linksonder). Expected:
  `caller` = het e-mailadres van Mitchell, `dbUser` = de service principal, `database` = de trial-configdb. Is
  `caller` leeg: noteer het (spec: dan `app:<eigenaar>`). T-APP04.
- [ ] **Step 6:** Lees in de trial-configdb
  `SELECT TOP 5 WorkspaceGuid, PipelineName, PipelineRunGuid, PipelineParentRunGuid, LogType FROM logging.PipelineExecution ORDER BY LogDateTime DESC`
  en vergelijk `WorkspaceGuid` met de GUID van de CODE-workspace van D. Expected: gelijk. Is het iets anders, pas dan
  `RUNS_FOR_WORKSPACE` in Task 3 aan op wat het wel is. T-APP05.
- [ ] **Step 7:** Werk testplan en Progress bij met run-ID's en uitkomsten. Commit na akkoord.

---

### Task 2: Leesqueries en een lokale configdb voor tests

**Files:**
- Create: `app/rayfin/functions/src/queries.ts`
- Create: `app/rayfin/functions/test/localdb.ts`
- Create: `app/rayfin/functions/test/seed.sql`
- Create: `app/rayfin/functions/test/queries.test.ts`
- Modify: `app/rayfin/functions/package.json` (script `"test": "node --test test/*.test.ts"`)
- Modify: `app/README.md` (sectie Testen: Docker-commando)

**Interfaces:**
- Produces (`queries.ts`, alle `export const … : string`):
  - `LOAD_STATUS` — parameter `@ws NVARCHAR(100)` (naam DATA-workspace): `SELECT … FROM integration.vw_LoadStatus WHERE WorkspaceName = @ws`, alle kolommen van de view.
  - `RUNS_FOR_WORKSPACE` — parameters `@code UNIQUEIDENTIFIER` (CODE-workspace), `@days INT`: één rij per run op het hoogste niveau (een `StartPipeline`-rij in `logging.PipelineExecution` met `WorkspaceGuid = @code` waarvan de `PipelineParentRunGuid` leeg is of niet als `PipelineRunGuid` in de tabel voorkomt), van de laatste `@days` dagen. Kolommen: `RunGuid`, `PipelineName`, `StartTime`, `EndTime` (eerste `End%`/`Fail%` van die run, anders `NULL`), `Status` (`Failed` als er een `Fail%`-rij is, `Succeeded` bij een `End%`, anders `Running`), `DurationSeconds` (`NULL` als `EndTime` `NULL` is), `Entities` en `FailedEntities` (uit `vw_ExecutionSummary` over alle onderliggende runs).
  - `RUN_ENTITIES` — parameter `@run UNIQUEIDENTIFIER`: alle rijen van `logging.vw_ExecutionSummary` waarvan de run onder `@run` valt (recursieve CTE over `PipelineParentRunGuid` in `logging.PipelineExecution` én `vw_ExecutionSummary`), plus `ErrorText` (de `LogData` van het laatste fout-record van die run en entity, maximaal 2000 tekens, anders `NULL`).
  - `ENTITY_HISTORY` — parameters `@lz INT`, `@limit INT`: de laatste `@limit` rijen uit `vw_ExecutionSummary` voor de Landingzone-, Bronze- en Silver-entity die bij `LandingzoneEntityId = @lz` horen, nieuwste eerst, met `ErrorText` zoals hierboven.
  - `CHANGES` — parameter `@limit INT`: de laatste `@limit` rijen uit `logging.ConfigChange`, nieuwste eerst.
- Produces (`test/localdb.ts`): `export async function freshDb(): Promise<sql.ConnectionPool>` — verbindt met
  `localhost,1433` als `sa` met `process.env.FMD_TEST_SQL_PASSWORD` (gooit een duidelijke fout als die ontbreekt),
  maakt database `fmd_app_test` opnieuw, maakt de schema's `integration`, `execution`, `logging`, laadt alle `.sql`
  uit `src/Config_Database` (zonder `bin/`, `obj/`) in herhaalde rondes tot geen bestand meer slaagt, en voert
  `test/seed.sql` uit.
- `seed.sql`: workspaces `FMD INTEGRATION DATA (D)` en `FMD INTEGRATION CODE (D)`, lakehouses, één connectie, drie
  entiteiten via `sp_RegisterEntities` (waarvan één zonder `SourceSchema`), en logrijen voor: één geslaagde run
  (LOAD_ALL > LOAD_LANDINGZONE > COPY), één gefaalde run met een Bronze-fout (`{"Action":"Error","ErrorMessage":"boom"}`)
  en één lopende run zonder End-record.

- [ ] **Step 1: Write the failing tests** in `test/queries.test.ts` (`q(query, params)` is een lokale helper die de
  query met getypte inputs uitvoert op de pool van `freshDb()` en `recordset` teruggeeft; `CODE_D` en `FAILED_RUN`
  zijn de vaste GUID's uit `seed.sql`):

```ts
test('runs: three top-level runs, newest first, with status', async () => {
  const runs = await q(RUNS_FOR_WORKSPACE, { code: CODE_D, days: 30 });
  assert.deepEqual(runs.map((r) => r.Status), ['Running', 'Failed', 'Succeeded']);
  assert.equal(runs[0].EndTime, null);
  assert.equal(runs[0].DurationSeconds, null);
  assert.equal(runs[1].FailedEntities, 1);
});
test('run entities: child runs are included and the error text comes along', async () => {
  const rows = await q(RUN_ENTITIES, { run: FAILED_RUN });
  const bronze = rows.find((r) => r.EntityLayer === 'Bronze');
  assert.equal(bronze.Status, 'Failed');
  assert.match(bronze.ErrorText, /boom/);
});
test('load status: only the DATA workspace of D', async () => {
  const rows = await q(LOAD_STATUS, { ws: 'FMD INTEGRATION DATA (D)' });
  assert.equal(rows.length, 3);
  assert.ok(rows.some((r) => r.SourceSchema === null));
});
test('entity history: newest first, limited', async () => { /* @lz of the failed entity, @limit 2 → 2 rows, StartTime descending */ });
test('changes: newest first', async () => { /* seed two ConfigChange rows → order by ChangeDateTime desc */ });
```

- [ ] **Step 2:** Start SQL Server: `docker run -d --name fmd-app-sql -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD=$FMD_TEST_SQL_PASSWORD -p 1433:1433 mcr.microsoft.com/mssql/server:2022-latest`. Run `npm test` in `app/rayfin/functions`. Expected: FAIL (queries bestaan niet).
- [ ] **Step 3:** Schrijf `queries.ts`, `localdb.ts` en `seed.sql`.
- [ ] **Step 4:** Run `npm test`. Expected: 5 van 5 groen. Run `npx tsc --build`. Expected: schoon.
- [ ] **Step 5:** Commit (na akkoord): `git commit -m "Beheerapp: leesqueries voor laadstatus, runs en logboek, met lokale test"`

---

### Task 3: Leesfuncties in de Functions

**Files:**
- Modify: `app/rayfin/functions/src/function_app.ts`
- Modify: `app/rayfin/functions/src/api-types.ts`
- Test: `app/rayfin/functions/test/queries.test.ts` (uitbreiden)

**Interfaces:**
- Consumes: de queries uit Task 2; bestaande `withDb`, `resolveDataWorkspace`, `requireEnvironment`, `callerOf`.
- Produces (`api-types.ts`):
  - `LoadStatusRow = { LandingzoneEntityId: number; WorkspaceName: string; DataSourceName: string; SourceSchema: string | null; SourceName: string; IsActive: boolean; LoadValue: string | null; LastLoadDatetime: string | null; LandingzoneLastEnd: string | null; BronzeLastEnd: string | null; SilverLastEnd: string | null; LastErrorAt: string | null; PendingLandingzoneFiles: number; PendingBronzeFiles: number; Status: 'Uitgeschakeld' | 'Fout' | 'Wachtrij' | 'Nooit geladen' | 'OK' }`
  - `RunRow = { RunGuid: string; PipelineName: string; StartTime: string; EndTime: string | null; Status: 'Succeeded' | 'Failed' | 'Running'; DurationSeconds: number | null; Entities: number; FailedEntities: number }`
  - `RunEntityRow = { PipelineRunGuid: string; EntityLayer: 'Landingzone' | 'Bronze' | 'Silver'; EntityId: number; EntitySchema: string | null; EntityName: string | null; StartTime: string | null; EndTime: string | null; DurationSeconds: number | null; Status: 'Succeeded' | 'Failed' | 'Running'; RowsRead: number | null; RowsWritten: number | null; ErrorText: string | null }`
  - `ChangeRow = { ChangeId: number; ChangeDateTime: string; ChangedBy: string; Action: string; ObjectType: string; ObjectId: number; OldValue: string | null; NewValue: string | null; Reason: string }`
  - `FunctionsSchema` krijgt: `loadStatus: { input: { environment: string }; output: LoadStatusRow[] }`, `listRuns: { input: { environment: string; days: number }; output: RunRow[] }`, `runEntities: { input: { environment: string; runGuid: string }; output: RunEntityRow[] }`, `entityHistory: { input: { environment: string; landingzoneEntityId: number; limit: number }; output: RunEntityRow[] }`, `listChanges: { input: { limit: number }; output: ChangeRow[] }`.
- Produces (`function_app.ts`): `async function codeWorkspaceOf(pool: sql.ConnectionPool, dataWorkspaceName: string): Promise<{ name: string; guid: string }>` — de bestaande logica uit `startDiscovery` (naam `DATA` → `CODE`, opzoeken in `integration.Workspace`), daarna door `startDiscovery` hergebruikt.

- [ ] **Step 1:** Voeg een test toe: `resolveDataWorkspace` voor omgeving `A` (bestaat niet in de seed) gooit een fout
  waarvan de tekst `Geen DATA-workspace gevonden voor omgeving A` bevat (Review Focus 1). Exporteer daarvoor
  `resolveDataWorkspace` en `codeWorkspaceOf` uit een nieuw bestand `src/workspaces.ts`, zodat de test ze zonder de
  Rayfin-host kan aanroepen.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Verplaats `resolveDataWorkspace` en de nieuwe `codeWorkspaceOf` naar `src/workspaces.ts`; vang de fout
  van de procedure af en gooi de Nederlandse tekst. Voeg de vijf `udf.func`'s toe: ze valideren `environment` met
  `requireEnvironment`, `days` tussen 1 en 90, `limit` tussen 1 en 500, `runGuid` met de bestaande `GUID`-regex, en
  voeren alleen de queries uit `queries.ts` uit. Datums gaan als ISO-tekst terug.
- [ ] **Step 4:** Run `npm test` en `npx tsc --build`. Expected: groen en schoon.
- [ ] **Step 5:** Commit (na akkoord): `git commit -m "Beheerapp: leesfuncties voor laadstatus, runs, tabelhistorie en logboek"`

---

### Task 4: De nieuwe schil in Fluent UI 2

**Files:**
- Delete: `app/frontend/src/views/`, `app/frontend/src/ui.tsx`, `app/frontend/src/ctx.ts`, `app/frontend/src/styles.css`,
  `app/frontend/src/logic/logic.test.ts`, `app/frontend/src/logic/golden.json`, `scripts/registration_golden.py`
  (`logic/state.ts`, `types.ts`, `changes.ts`, `changes.test.ts` en `validate.ts` blijven voor fase 2)
- Modify: `app/frontend/package.json` (eruit: `lucide-react`, `@fontsource/*`; erbij: `@fluentui/react-components`,
  `@fluentui/react-icons`)
- Rewrite: `app/frontend/src/main.tsx`, `app/frontend/src/App.tsx`
- Create: `app/frontend/src/config.ts`, `app/frontend/src/theme.ts`, `app/frontend/src/shell/environment.ts`,
  `app/frontend/src/shell/environment.test.ts`, `app/frontend/src/shell/nav.ts`, `app/frontend/src/shell/AppShell.tsx`,
  `app/frontend/src/screens/Placeholder.tsx`

**Interfaces:**
- Produces:
  - `config.ts`: `export const DOMAIN = 'INTEGRATION'`.
  - `theme.ts`: `export const lightTheme: Theme`, `export const darkTheme: Theme` — `createLightTheme`/`createDarkTheme`
    op een `BrandVariants`-reeks rond Fabric-groen `#117865` (stap 80 = `#117865`).
  - `shell/environment.ts`: `export const ENVIRONMENTS = ['D', 'T', 'A', 'P'] as const`;
    `export function parseEnvironment(input: string): string | null` (regex uit Global Constraints, trimt);
    `export function isProduction(env: string): boolean` (alleen `'P'`).
  - `shell/nav.ts`: `export type ScreenKey = 'overview' | 'connections' | 'sources' | 'tables' | 'runs' | 'queue' | 'environments' | 'logbook'`;
    `export const NAV: { key: ScreenKey; label: string; tooltip: string; phase: 1 | 2 | 3 }[]` met labels
    Overzicht, Connecties, Bronnen, Tabellen, Laden & runs, Wachtrij & watermarks, Omgevingen, Logboek; fase 1 voor
    overview, tables, runs, logbook; fase 2 voor sources, queue; fase 3 voor connections, environments.
  - `shell/AppShell.tsx`: `export function AppShell(props: { screen: ScreenKey; onScreen(k: ScreenKey): void; environment: string; onEnvironment(e: string): void; caller: string | null; children: ReactNode }): JSX.Element`.
    Menu links (`NavDrawer` of een `TabList vertical`); een item uit een latere fase is zichtbaar met de badge "volgt"
    en opent `Placeholder`. Bovenaan de omgevingskiezer (`Dropdown` met D/T/A/P plus een invoer voor `DEV_<NAAM>`); bij
    `P` een rode `Badge` "Productie" en een rode rand onder de kopbalk. Rechtsboven licht/donker. Onderin het menu
    `caller` en een klein Bitmetric-woordmerk in tekst.
  - `App.tsx`: houdt `screen` en `environment` in state (begin: `overview`, `D`; de laatste keuze in `localStorage`,
    in try/catch), meldt fouten van Functions in een `MessageBar` bovenaan het scherm (Review Focus 1).

- [ ] **Step 1: Write the failing test** `shell/environment.test.ts`:

```ts
test('parseEnvironment', () => {
  assert.equal(parseEnvironment(' P '), 'P');
  assert.equal(parseEnvironment('DEV_MITCHELL'), 'DEV_MITCHELL');
  assert.equal(parseEnvironment('dev_x'), null);
  assert.equal(parseEnvironment('PROD'), null);
  assert.equal(parseEnvironment("DEV_a'b"), null);
});
test('isProduction', () => {
  assert.equal(isProduction('P'), true);
  assert.equal(isProduction('A'), false);
});
```

- [ ] **Step 2:** Run `npm test` in `app/frontend`. Expected: FAIL (module ontbreekt).
- [ ] **Step 3:** Verwijder de bestanden, pas `package.json` aan (`npm install`), schrijf de nieuwe bestanden.
- [ ] **Step 4:** Run `npm test` en `npm run build`. Expected: groen; build zonder fouten.
- [ ] **Step 5:** Controleer met Playwright op de lokale build met de (ongetrackte) nagebootste client, uitgebreid met
  `whoAmI`: licht en donker, 1280 px en 1024 px breed, P gekozen. Expected: geen consolefouten, P duidelijk rood,
  menu-items uit fase 2 en 3 tonen "volgt".
- [ ] **Step 6:** Commit (na akkoord): `git commit -m "Beheerapp: nieuwe schil in Fluent UI 2 met menu en omgevingskiezer"`

---

### Task 5: Overzicht

**Files:**
- Create: `app/frontend/src/monitoring/summary.ts`, `app/frontend/src/monitoring/summary.test.ts`,
  `app/frontend/src/screens/Overview.tsx`

**Interfaces:**
- Consumes: `LoadStatusRow`, `RunRow` (Task 3); `client.functions.loadStatus.invoke({ environment })`,
  `client.functions.listRuns.invoke({ environment, days: 14 })` (aanroepvorm zoals de bestaande `whoAmI.invoke()`).
- Produces (`summary.ts`):
  - `export type OverviewSummary = { active: number; failed: number; queued: number; neverLoaded: number; lastRun: RunRow | null }`
  - `export function summarize(rows: LoadStatusRow[], runs: RunRow[]): OverviewSummary` — `active` = `IsActive`;
    `failed`/`queued`/`neverLoaded` tellen `Status`; `lastRun` = nieuwste run of `null`.
  - `export function recentErrors(rows: LoadStatusRow[], limit: number): LoadStatusRow[]` — `Status = 'Fout'`, op
    `LastErrorAt` aflopend.
  - `export function formatDuration(seconds: number | null): string` — `null` → `'loopt'`; `< 60` → `'45 s'`;
    `< 3600` → `'12 min'`; anders `'1 u 05 min'`.
  - `export function formatRows(n: number | null): string` — `null` → `'—'`; anders met puntscheiding (`'54.343'`).
  - `export function tableName(schema: string | null, name: string): string` — zonder schema alleen de naam.
- `Overview.tsx`: vier tegels (Actief, Met fout, In wachtrij, Laatste run met `formatDuration` en tijd), een staafje per
  run voor de duur van de laatste 14 runs (eigen SVG, geen grafiekbibliotheek; de laatste staaf in de accentkleur, een
  gefaalde run rood), en de tabel Recente fouten (maximaal 10) waarvan een rij naar Tabellen springt met die tabel
  open. Laadt bij het openen en bij een omgevingswissel; knop "Vernieuwen".

- [ ] **Step 1: Write the failing tests** in `summary.test.ts`:

```ts
test('summarize on an empty installation', () => {
  assert.deepEqual(summarize([], []), { active: 0, failed: 0, queued: 0, neverLoaded: 0, lastRun: null });
});
test('formatDuration', () => {
  assert.equal(formatDuration(null), 'loopt');
  assert.equal(formatDuration(45), '45 s');
  assert.equal(formatDuration(720), '12 min');
  assert.equal(formatDuration(3900), '1 u 05 min');
});
test('formatRows and tableName', () => {
  assert.equal(formatRows(null), '—');
  assert.equal(formatRows(54343), '54.343');
  assert.equal(tableName(null, 'LOAN'), 'LOAN');
  assert.equal(tableName('dbo', 'Klant'), 'dbo.Klant');
});
test('recentErrors sorts on LastErrorAt, newest first, and limits', () => { /* three Fout rows, limit 2 → newest two */ });
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Schrijf `summary.ts` en `Overview.tsx`; koppel het scherm in `App.tsx`.
- [ ] **Step 4:** Run `npm test` en `npm run build`. Expected: groen.
- [ ] **Step 5:** Commit (na akkoord): `git commit -m "Beheerapp: scherm Overzicht"`

---

### Task 6: Tabellen (alleen lezen)

**Files:**
- Create: `app/frontend/src/monitoring/tables.ts`, `app/frontend/src/monitoring/tables.test.ts`,
  `app/frontend/src/screens/Tables.tsx`, `app/frontend/src/screens/TablePanel.tsx`

**Interfaces:**
- Consumes: `loadStatus`, `loadRegistration` (bestaand, met `DOMAIN`), `entityHistory`; `tableName`, `formatDuration`,
  `formatRows` uit Task 5.
- Produces (`tables.ts`):
  - `export type LayerState = 'ok' | 'fout' | 'leeg'`
  - `export function layerStates(row: LoadStatusRow): { L: LayerState; B: LayerState; S: LayerState }` — een laag is
    `fout` als `LastErrorAt` nieuwer is dan zijn eigen `…LastEnd` én nieuwer dan het `…LastEnd` van de vorige laag;
    `ok` met een `…LastEnd`; anders `leeg`. (De view weet niet in welke laag de fout zat; dit is de benadering, zie
    het commentaar in `vw_LoadStatus`.)
  - `export type TableFilter = { search: string; source: string | null; status: LoadStatusRow['Status'] | null }`
  - `export function filterTables(rows: LoadStatusRow[], f: TableFilter): LoadStatusRow[]` — zoeken zonder
    hoofdlettergevoeligheid op `tableName(...)` en `DataSourceName`; sorteren op bron en naam.
- `Tables.tsx`: zoekveld, filters Bron en Status, een `DataGrid` met Tabel, Bron, L/B/S-stippen (met tooltip), Laatst
  geladen, Status. Een rij aanklikken opent `TablePanel` (`OverlayDrawer` rechts) met de instellingen uit `EntityRow`
  (laadwijze, sleutel, watermarkkolom en -waarde, historie, kolommen, filter, cleansing; vakterm in tooltip) en de
  laatste 10 runs uit `entityHistory` met de foutmelding uitklapbaar. Geen knoppen die iets wijzigen (fase 2).

- [ ] **Step 1: Write the failing tests** in `tables.test.ts`:

```ts
test('layerStates: error after a successful landing marks bronze', () => {
  assert.deepEqual(layerStates(row({ LandingzoneLastEnd: '2026-11-24T06:00', BronzeLastEnd: '2026-11-23T06:00', LastErrorAt: '2026-11-24T06:08' })), { L: 'ok', B: 'fout', S: 'leeg' });
});
test('layerStates: never loaded', () => {
  assert.deepEqual(layerStates(row({})), { L: 'leeg', B: 'leeg', S: 'leeg' });
});
test('filterTables: search ignores case and matches the source', () => {
  assert.deepEqual(filterTables(rows, { search: 'erp', source: null, status: null }).map((r) => r.SourceName), ['Klant', 'Orderregel']);
});
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Schrijf `tables.ts`, `Tables.tsx`, `TablePanel.tsx`; de sprong vanuit Overzicht opent het paneel.
- [ ] **Step 4:** Run `npm test` en `npm run build`. Expected: groen.
- [ ] **Step 5:** Commit (na akkoord): `git commit -m "Beheerapp: scherm Tabellen (alleen lezen)"`

---

### Task 7: Laden & runs (historie) en Logboek

**Files:**
- Create: `app/frontend/src/screens/Runs.tsx`, `app/frontend/src/screens/Logbook.tsx`

**Interfaces:**
- Consumes: `listRuns` (`days` keuze 1, 7, 30; standaard 7), `runEntities`, `listChanges` (`limit` 200);
  `formatDuration`, `formatRows`, `tableName`.
- `Runs.tsx`: lijst van runs (start, pipeline, duur, status, aantal tabellen, aantal fouten); een run aanklikken toont
  per laag de tabellen met duur, rijen gelezen/geschreven, status en uitklapbare foutmelding. Status "Running" heet
  in het scherm "Loopt". Geen startknop (fase 3); wel de zichtbare tekst "Laden starten volgt".
- `Logboek.tsx`: tabel met tijd, wie, actie, object, oud → nieuw, reden; zoekveld op wie en object. Boven de tabel een
  zichtbare melding dat de omgeving per regel pas in fase 2 wordt vastgelegd.

- [ ] **Step 1:** Run `npm run build` na het schrijven van beide schermen. Expected: geen fouten. (De logica zit in de
  geteste helpers van Task 5; deze schermen tonen alleen.)
- [ ] **Step 2:** Controleer met Playwright en de nagebootste client: een lopende run toont "Loopt" en duur "loopt"; een
  gefaalde Bronze-tabel toont de foutmelding; een lege logboektabel toont "Nog geen wijzigingen". Expected: geen
  consolefouten.
- [ ] **Step 3:** Commit (na akkoord): `git commit -m "Beheerapp: schermen Laden & runs en Logboek (alleen lezen)"`

---

### Task 8: Documentatie en test van fase 1 in de trial

**Files:**
- Modify: `app/README.md` (naam beheerapp, indeling, testen met Docker, uitrol als service principal)
- Modify: `docs/adr/023-registratie-editor-als-fabric-app.md` (correctie met datum: scope beheerapp, notebook bevroren,
  golden-test vervallen, `logging.ConfigChange` staat op `main` sinds PR #93; verwijzing naar de spec)
- Modify: `app/rayfin/rayfin.yml` (`id` en `name` → `fmd-beheer-app`)
- Modify: `../testplan-trial.md`, `../.claude/Progress.md`

- [ ] **Step 1:** Werk README, ADR-023 en `rayfin.yml` bij.
- [ ] **Step 2 (na akkoord):** `npx rayfin up` naar het trial-app-item uit Task 1. Open de app als Mitchell, omgeving D.
  Expected: Overzicht toont dezelfde aantallen als
  `SELECT Status, COUNT(*) FROM integration.vw_LoadStatus WHERE WorkspaceName = '<DATA (D)>' GROUP BY Status`;
  Laden & runs toont de laatste run met dezelfde status als in de Fabric-monitor; omgeving A geeft de leesbare
  melding. Leg vast als T-APP06 t/m T-APP08 met run-ID's.
- [ ] **Step 3:** Werk Progress (P-030) bij: fase 1 af, wat getest is, wat niet; volgende stap = plan fase 2.
- [ ] **Step 4:** Commit (na akkoord): `git commit -m "Beheerapp fase 1: documentatie en trialtest"`
