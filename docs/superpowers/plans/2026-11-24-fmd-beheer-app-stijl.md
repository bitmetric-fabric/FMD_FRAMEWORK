# FMD-beheerapp, eigen stijl (fase 1b): implementatieplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** De frontend van de beheerapp omzetten van Fluent UI naar de goedgekeurde eigen stijl, met een zijbalk met
bronnen en tabellen, de omgeving als tabbladen, detailpagina's per tabel en per run, en runstaafjes per tabel.

**Architecture:** Werk op `feature/registratie-app` (worktree `wt-app`). De proef op branch `spike/beheerapp-stijl`
(commit `a7dd01a`) is de visuele referentie: haal bestanden op met `git show spike/beheerapp-stijl:<pad>` en neem ze
over waar dit plan dat zegt, maar met tests en zonder de proef-shortcuts. De Functions krijgen twee leesfuncties
(omgevingen en runstaafjes); de geteste hulpfuncties in `src/monitoring/` blijven.

**Tech Stack:** React 19 + Vite 8, `lucide-react` (iconen), eigen CSS met design tokens (`src/styles.css`), Rayfin 1.36.2,
`mssql` 12, Node 24 (`node --test`), SQL Server 2022 in Docker voor de querytests.

**Spec:** `docs/superpowers/specs/2026-11-24-fmd-beheer-app-design.md`, sectie "Stijl, tweede ronde" (en de rest voor de
context).

## Global Constraints

- Alle regels uit "Global Constraints" van `docs/superpowers/plans/2026-11-24-fmd-beheer-app-fase-0-1.md` gelden
  (worktree, LF, commit alleen met akkoord: dat akkoord is gegeven voor lokale commits op deze branch, niet pushen; geen
  SQL vanuit de frontend; Nederlandse labels met de vakterm in een tooltip; omgevingsregex `^(?:[DTAP]|DEV_[A-Za-z0-9_-]+)$`;
  domein `INTEGRATION`).
- Fluent UI vervalt volledig: `@fluentui/react-components` en `@fluentui/react-icons` uit `package.json`.
- Iconen alleen uit `lucide-react`. Kleuren, randen en radius alleen via de tokens in `src/styles.css` (`:root`).
- Accent Fabric-groen `#117865`. **Alleen licht thema.** Geen logo tot Mitchell de SVG levert (geen PNG gebruiken).
- Geen naam, logo, kleuren of code van FabriBuddy overnemen; alleen de patronen.
- Productie (`P`): tabblad rood, kopbalk met rode onderrand, tekst "Wijzigen vraagt bevestiging".
- De omgeving staat in de URL als `#env=<omgeving>`.
- Elke pagina begint met een `<h1>` en één zin (`.lead`) over wat je ziet en kunt aanklikken.

## Review Focus

1. **Een omgeving in de URL die niet (meer) bestaat** (`#env=A` terwijl A ontbreekt, of een oude link): verwacht de
   eerste bestaande omgeving, geen foutlus. Test in Task 2 (`pickEnvironment`).
2. **Van omgeving wisselen terwijl een tabel- of rundetailpagina open is**: die tabel bestaat in de andere omgeving niet.
   Verwacht terug naar de lijst van hetzelfde scherm. Test in Task 2 (`routeAfterEnvironmentChange`).
3. **Een installatie met honderden tabellen**: de boom in de zijbalk staat dicht en toont alleen de geopende bronnen;
   zoeken klapt open wat overeenkomt. Test in Task 2 (`sourceTree`).
4. **Een tabel zonder runs**: tien lege plekken, geen `NaN`-hoogtes. Test in Task 3 (`barHeights`).
5. **Een developer-werkruimte met een underscore in de naam** (`DEV_JAN_PIET_…`): de naam is niet eenduidig uit de
   workspacenaam te halen. Verwacht: afkappen bij de eerste underscore, met een `shortcut:`-commentaar. Test in Task 1.

---

### Task 1: Leesfuncties voor omgevingen en runstaafjes

**Files:**
- Modify: `app/rayfin/functions/src/queries.ts`, `app/rayfin/functions/src/function_app.ts`,
  `app/rayfin/functions/src/api-types.ts`, `app/rayfin/functions/src/rows.ts`
- Test: `app/rayfin/functions/test/queries.test.ts`, `app/rayfin/functions/test/rows.test.ts`, `app/rayfin/functions/test/seed.sql`

**Interfaces:**
- Produces (`queries.ts`):
  - `DATA_WORKSPACES` — geen parameters: de namen uit `integration.Workspace` waarvan de naam `INTEGRATION DATA` of
    `INTEGRATION_DATA` bevat en die een actieve `LH_DATA_LANDINGZONE` hebben (`integration.Lakehouse`, `IsActive = 1`).
    Kolom `Name`.
  - `TABLE_RUN_BARS` — parameters `@ws NVARCHAR(100)` (naam DATA-workspace), `@n INT`: per landingzone-entity van die
    workspace de laatste `@n` rijen uit `logging.vw_ExecutionSummary` over alle drie de lagen (dezelfde koppeling als
    `ENTITY_HISTORY`), nieuwste eerst. Kolommen `LandingzoneEntityId`, `StartTime`, `Status`, `DurationSeconds`.
    Gebruik `ROW_NUMBER() OVER (PARTITION BY LandingzoneEntityId ORDER BY StartTime DESC)`.
- Produces (`rows.ts`): `export function environmentsFromWorkspaces(names: string[]): { environments: string[]; developer: string[] }`
  — `… (D)`/`(T)`/`(A)` geven D/T/A; een `INTEGRATION DATA`-naam zonder achtervoegsel en zonder `DEV_` geeft P;
  `DEV_<NAAM>_…` geeft `DEV_<NAAM>` waarbij `<NAAM>` tot de eerste `_` loopt
  (`// shortcut: a developer name with an underscore is cut at the first one; store the name in integration.Workspace when that bites`).
  `environments` in de volgorde D, T, A, P en zonder dubbelen; `developer` alfabetisch.
- Produces (`api-types.ts`): `Environments = { environments: string[]; developer: string[] }`;
  `RunBar = { LandingzoneEntityId: number; StartTime: string | null; Status: RunStatus; DurationSeconds: number | null }`;
  in `FunctionsSchema`: `listEnvironments: { input: NoInput; output: Environments }` en
  `listTableRunBars: { input: { environment: string }; output: RunBar[] }`.
- Produces (`function_app.ts`): `udf.func('listEnvironments', …)` en `udf.func('listTableRunBars', …)` (`@n` = 10, vast).
  Ook: de grens van `landingzoneEntityId` in `entityHistory` wordt `2147483647` in plaats van `Number.MAX_SAFE_INTEGER`
  (review fase 1, M8).

- [ ] **Step 1: Write the failing tests.** In `rows.test.ts`:

```ts
test('environmentsFromWorkspaces: D, T and P in order, developers apart, no A when it is missing', () => {
  assert.deepEqual(
    environmentsFromWorkspaces(['FMD INTEGRATION DATA (T)', 'FMD INTEGRATION DATA', 'FMD INTEGRATION DATA (D)', 'DEV_MITCHELL_FMD_INTEGRATION_DATA', 'DEV_ANNA_FMD_INTEGRATION_DATA']),
    { environments: ['D', 'T', 'P'], developer: ['DEV_ANNA', 'DEV_MITCHELL'] },
  );
});
test('environmentsFromWorkspaces: a developer name with an underscore is cut at the first one', () => {
  assert.deepEqual(environmentsFromWorkspaces(['DEV_JAN_PIET_FMD_INTEGRATION_DATA']).developer, ['DEV_JAN']);
});
```

  In `seed.sql`: workspace `DEV_MITCHELL_FMD_INTEGRATION_DATA` met een actieve `LH_DATA_LANDINGZONE`, en een
  `FMD INTEGRATION DATA (A)` **zonder** landing zone (die mag niet meetellen). In `queries.test.ts`:

```ts
test('data workspaces: only those with an active landing zone', async () => {
  const names = (await q(DATA_WORKSPACES, {})).map((r) => r.Name).sort();
  assert.deepEqual(names, ['DEV_MITCHELL_FMD_INTEGRATION_DATA', 'FMD INTEGRATION DATA (D)', 'FMD INTEGRATION DATA (T)']);
});
test('table run bars: at most n per table, newest first, only this workspace', async () => {
  const bars = await q(TABLE_RUN_BARS, { ws: 'FMD INTEGRATION DATA (D)', n: 2 });
  const one = bars.filter((b) => Number(b.LandingzoneEntityId) === 1);
  assert.equal(one.length, 2);
  assert.ok(one[0].StartTime > one[1].StartTime);
  assert.ok(bars.every((b) => Number(b.LandingzoneEntityId) !== 4));
});
```

- [ ] **Step 2:** Run `npm test` in `app/rayfin/functions` (met `FMD_TEST_SQL_PASSWORD`, `FMD_TEST_SQL_PORT=14333`).
  Expected: FAIL (exports ontbreken).
- [ ] **Step 3:** Implementeer de queries, `environmentsFromWorkspaces`, de types en de twee Functions.
- [ ] **Step 4:** Run `npm test` en `npx tsc --build`. Expected: alles groen, tsc schoon.
- [ ] **Step 5: Commit:** `git commit -m "Beheerapp: leesfuncties voor omgevingen en runstaafjes per tabel"`

---

### Task 2: Schil in de eigen stijl (zijbalk, tabbladen, routes)

**Files:**
- Delete: `app/frontend/src/shell/AppShell.tsx`, `app/frontend/src/theme.ts`, `app/frontend/src/screens/` (alles)
- Modify: `app/frontend/package.json` (Fluent eruit, `lucide-react` erin), `app/frontend/src/main.tsx` (importeert `./styles.css`),
  `app/frontend/src/App.tsx` (herschreven)
- Create: `app/frontend/src/styles.css` (overnemen uit de proef), `app/frontend/src/shell/EnvTabs.tsx` (uit de proef,
  `src/EnvTabs.tsx`), `app/frontend/src/shell/Sidebar.tsx`, `app/frontend/src/shell/route.ts`,
  `app/frontend/src/shell/route.test.ts`, `app/frontend/src/ui.tsx` (uit de proef), `app/frontend/src/pages/Placeholder.tsx`
- Modify (mock, ongetrackt): `app/frontend/mock/rayfin.mock.ts` krijgt `listEnvironments` en `listTableRunBars`
  (zie de proef voor `listEnvironments`)

**Interfaces:**
- Consumes: `listEnvironments` (Task 1); `parseEnvironment`, `isProduction` (`shell/environment.ts`); `NAV`, `ScreenKey` (`shell/nav.ts`).
- Produces (`shell/route.ts`):
  - `export type Route = { screen: ScreenKey; table?: number; run?: string }`
  - `export function environmentFromHash(hash: string): string | null` — leest `env` uit `#env=P`, valideert met `parseEnvironment`.
  - `export function pickEnvironment(wanted: string | null, available: { environments: string[]; developer: string[] }): string`
    — `wanted` als die in `environments` of `developer` staat, anders de eerste uit `environments`, anders `'D'`.
  - `export function routeAfterEnvironmentChange(route: Route): Route` — `{ screen: route.screen }` (zonder `table`/`run`).
  - `export type SourceNode = { source: string; total: number; errors: number; tables: LoadStatusRow[] }`
  - `export function sourceTree(rows: LoadStatusRow[], search: string): SourceNode[]` — per bron (alfabetisch) de tabellen
    die op naam of bron overeenkomen; `total` en `errors` (status `Fout`) tellen altijd alle tabellen van die bron;
    een bron zonder treffer valt weg.
- Produces (`App.tsx`): `export type EnvData = { rows: LoadStatusRow[]; runs: RunRow[]; entities: Map<string, EntityRow>; loadedAt: Date }`,
  `export type PageProps = { environment: string; data: EnvData; go(route: Route): void; onError(text: string): void }`,
  `export const keyOf(source, schema, name)` zoals in de proef. Laadt per omgeving `loadStatus`, `listRuns` (30 dagen) en
  `loadRegistration`; houdt de omgeving in `#env=` (ook bij `hashchange`), en gebruikt `pickEnvironment` zodra
  `listEnvironments` binnen is.
- Produces (`ui.tsx`): `LoadPill`, `RunPill`, `Layers`, `RunBars`, `LOAD_DOT` zoals in de proef; `RunBars` krijgt
  `runs: Pick<RunBar, 'Status' | 'DurationSeconds'>[]`.
- `Sidebar.tsx`: merk, menu (met "volgt" voor fase 2 en 3), de boom uit `sourceTree` (dicht tenzij gezocht wordt of de
  open tabel erin zit), en onderaan de aangemelde gebruiker. Geen logo.

- [ ] **Step 1: Write the failing test** `shell/route.test.ts`:

```ts
test('environmentFromHash', () => {
  assert.equal(environmentFromHash('#env=P'), 'P');
  assert.equal(environmentFromHash('#env=PROD'), null);
  assert.equal(environmentFromHash(''), null);
});
test('pickEnvironment falls back to the first existing environment', () => {
  const available = { environments: ['D', 'T', 'P'], developer: ['DEV_MITCHELL'] };
  assert.equal(pickEnvironment('P', available), 'P');
  assert.equal(pickEnvironment('DEV_MITCHELL', available), 'DEV_MITCHELL');
  assert.equal(pickEnvironment('A', available), 'D');
  assert.equal(pickEnvironment(null, { environments: [], developer: [] }), 'D');
});
test('routeAfterEnvironmentChange drops the open table or run', () => {
  assert.deepEqual(routeAfterEnvironmentChange({ screen: 'tables', table: 4 }), { screen: 'tables' });
  assert.deepEqual(routeAfterEnvironmentChange({ screen: 'runs', run: 'x' }), { screen: 'runs' });
});
test('sourceTree counts all tables per source, filters on search, drops sources without a match', () => {
  const rows = [statusRow({ DataSourceName: 'ERP', SourceName: 'Klant' }), statusRow({ DataSourceName: 'ERP', SourceName: 'Order', Status: 'Fout' }), statusRow({ DataSourceName: 'AFAS', SourceSchema: null, SourceName: 'Medewerkers' })];
  assert.deepEqual(sourceTree(rows, '').map((n) => [n.source, n.total, n.errors]), [['AFAS', 1, 0], ['ERP', 2, 1]]);
  const hit = sourceTree(rows, 'klant');
  assert.deepEqual(hit.map((n) => [n.source, n.total, n.tables.map((t) => t.SourceName)]), [['ERP', 2, ['Klant']]]);
});
```

  (`statusRow` uit `src/monitoring/fixtures.ts`.)
- [ ] **Step 2:** Run `npm test` in `app/frontend`. Expected: FAIL (module ontbreekt).
- [ ] **Step 3:** Implementeer `route.ts`, verwijder Fluent en de oude schermen, schrijf de schil. Pagina's die nog niet
  bestaan tonen `Placeholder` (titel, tooltip van het menu-item als `.lead`, melding "volgt in fase N").
- [ ] **Step 4:** Run `npm test` en `npm run build`. Expected: groen, build zonder fouten, geen `@fluentui` meer in
  `package.json` of `src/` (`grep -r fluentui src package.json` leeg).
- [ ] **Step 5:** Playwright met de mock op 1400 en 1100 px: tabbladen D/T/P plus "Eigen werkruimte", `#env=A` valt
  terug op D, P maakt de kopbalk rood, de boom klapt open bij zoeken. Expected: geen consolefouten.
- [ ] **Step 6: Commit:** `git commit -m "Beheerapp: schil in eigen stijl met zijbalk, omgevingstabbladen en routes"`

---

### Task 3: Overzicht, Tabellen en de tabeldetailpagina

**Files:**
- Create: `app/frontend/src/pages/Overview.tsx`, `app/frontend/src/pages/Tables.tsx`, `app/frontend/src/pages/TableDetail.tsx`
  (alle drie uit de proef), `app/frontend/src/monitoring/bars.ts`, `app/frontend/src/monitoring/bars.test.ts`
- Modify: `app/frontend/src/App.tsx` (pagina's koppelen)

**Interfaces:**
- Consumes: `PageProps`, `Route` (Task 2); `listTableRunBars`, `entityHistory` (Task 1 en fase 1); helpers uit
  `monitoring/summary.ts` en `monitoring/tables.ts`.
- Produces (`monitoring/bars.ts`):
  - `export function barHeights(runs: Pick<RunBar, 'Status' | 'DurationSeconds'>[], slots: number): { height: number; kind: 'ok' | 'fail' | 'run' | 'none' }[]`
    — precies `slots` elementen, oudste links; lege plekken eerst als `{ height: 0, kind: 'none' }`; hoogte in procenten
    t.o.v. de langste duur, minimaal 15; een run zonder duur krijgt 100 als hij loopt, anders 15; nooit `NaN`.
  - `export function barsByTable(bars: RunBar[]): Map<number, RunBar[]>`.
- `RunBars` in `ui.tsx` gebruikt `barHeights`. `Tables.tsx` haalt de staafjes met **één** aanroep `listTableRunBars`
  (vervangt de aanroep per tabel uit de proef). `TableDetail.tsx` zoals de proef: kruimelpad, titel, acties (*Opnieuw
  laden* uitgeschakeld met tooltip "Volgt in fase 3"; *Open in Fabric* weg tot er een betrouwbare link is), kerncijfers,
  tabbladen Overzicht / Runs / Instellingen. Bestaat de tabel niet in deze omgeving: melding plus link terug.

- [ ] **Step 1: Write the failing test** `monitoring/bars.test.ts`:

```ts
test('barHeights: a table without runs gives empty slots, never NaN', () => {
  assert.deepEqual(barHeights([], 3), [{ height: 0, kind: 'none' }, { height: 0, kind: 'none' }, { height: 0, kind: 'none' }]);
});
test('barHeights: oldest left, height against the longest, failed and running marked', () => {
  const runs = [
    { Status: 'Running', DurationSeconds: null },
    { Status: 'Failed', DurationSeconds: 30 },
    { Status: 'Succeeded', DurationSeconds: 60 },
  ] as const;
  assert.deepEqual(barHeights([...runs], 4), [
    { height: 0, kind: 'none' },
    { height: 100, kind: 'ok' },
    { height: 50, kind: 'fail' },
    { height: 100, kind: 'run' },
  ]);
});
test('barsByTable groups on LandingzoneEntityId and keeps the order', () => { /* two tables, three bars → map sizes 2 and 1, order kept */ });
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementeer `bars.ts`, pas `RunBars` aan, neem de drie pagina's over en koppel ze.
- [ ] **Step 4:** Run `npm test` en `npm run build`. Expected: groen.
- [ ] **Step 5:** Playwright met de mock: Overzicht → "Bekijken" bij een fout opent de detailpagina; Tabellen-filters en
  zoeken; een tabel zonder runs (LOAN) toont lege staafjes; omgeving wisselen op een detailpagina gaat terug naar de lijst.
- [ ] **Step 6: Commit:** `git commit -m "Beheerapp: Overzicht, Tabellen en tabeldetail in eigen stijl"`

---

### Task 4: Laden & runs (met rundetailpagina) en Logboek

**Files:**
- Create: `app/frontend/src/pages/Runs.tsx`, `app/frontend/src/pages/RunDetail.tsx`, `app/frontend/src/pages/Logbook.tsx`
- Modify: `app/frontend/src/App.tsx`

**Interfaces:**
- Consumes: `PageProps`, `Route` met `run` (Task 2); `listRuns`, `runEntities`, `listChanges`; `RunPill`, `runDuration`,
  `formatWhen`, `formatRows`, `tableName`.
- `Runs.tsx`: titel en `.lead`; segmentknop periode (24 uur / 7 dagen / 30 dagen, standaard 7); tabel met start, pipeline,
  duur, status, **"Laadstappen"** (met tooltip "Aantal tabel-en-laag-stappen in deze run"; review fase 1, M1) en
  "Met fout"; een klik op de start opent `{ screen: 'runs', run: RunGuid }`. Tekst "Laden starten volgt in fase 3".
- `RunDetail.tsx`: kruimelpad Laden & runs / start, titel, kerncijfers (pipeline, status, duur, stappen, met fout),
  tabel per laag (landing zone, Bronze, Silver) met de foutmelding onder een mislukte rij, en een link naar de
  tabeldetailpagina als de rij een landingzone-entity is. Bestaat de run niet (andere omgeving): melding plus link terug.
- `Logbook.tsx`: titel en `.lead`, melding dat het logboek voor alle omgevingen samen geldt tot fase 2, zoeken op wie,
  actie, object of reden, tabel met lange waarden die afbreken.

- [ ] **Step 1:** Schrijf de drie pagina's in de stijl van de proef (kaarten, `.tbl`, pillen) en koppel ze in `App.tsx`.
- [ ] **Step 2:** Run `npm test` en `npm run build`. Expected: groen (de logica zit in de geteste helpers).
- [ ] **Step 3:** Playwright met de mock: een lopende run toont "Loopt" en duur "loopt"; een run van vier dagen zonder
  einde toont "Geen einde gelogd"; de mislukte run toont de foutmelding van de Bronze-rij; een leeg logboek toont
  "Nog geen wijzigingen."; geen consolefouten.
- [ ] **Step 4: Commit:** `git commit -m "Beheerapp: Laden & runs met rundetail, en Logboek in eigen stijl"`

---

### Task 5: Opruimen en documentatie

**Files:**
- Modify: `app/README.md` (indeling: `pages/`, `shell/`, `styles.css`; geen Fluent; alleen licht thema; logo volgt),
  `../.claude/Progress.md` (P-030)
- Verwijder in deze worktree niets van de proefbranch; de branch `spike/beheerapp-stijl` blijft staan tot Mitchell zegt
  dat hij weg mag.

- [ ] **Step 1:** Werk README en Progress bij.
- [ ] **Step 2:** Run in `app/frontend` `npm test` en `npm run build`, en in `app/rayfin/functions` `npx tsc --build` en
  `npm test`. Expected: alles groen.
- [ ] **Step 3: Commit:** `git commit -m "Beheerapp: README bijgewerkt voor de eigen stijl"`
