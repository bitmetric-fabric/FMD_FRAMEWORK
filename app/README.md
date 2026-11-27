# FMD-beheerapp (Fabric App)

Eén app om een FMD-installatie te beheren en te monitoren, gebouwd met Fabric Apps (Rayfin). Ontwerp:
[`docs/superpowers/specs/2026-11-24-fmd-beheer-app-design.md`](../docs/superpowers/specs/2026-11-24-fmd-beheer-app-design.md).
Beslissing en afwegingen: [ADR-023](../docs/adr/023-registratie-editor-als-fabric-app.md).

**Stand (2026-11-27): fase 1, alleen lezen, in de eigen stijl.** Overzicht, Tabellen (met een detailpagina per tabel),
Laden & runs (met een detailpagina per run) en Logboek werken. Connecties, Bronnen, Wachtrij & watermarks en Omgevingen
staan in het menu met "volgt"; gebruik daarvoor zolang `NB_REGISTRATIE`. Wijzigen komt in fase 2 en 3. De app is **nog
niet in Fabric gedraaid**: de queries zijn getest tegen een lokale SQL Server, de schermen met een nagebootste client.

## Indeling

```
app/
  rayfin/rayfin.yml                services: auth (Fabric SSO), functions (application), staticHosting (protected)
  rayfin/functions/src/
    function_app.ts                de Functions; lezen met vaste queries, schrijven alleen via procedures
    queries.ts                     alle leesqueries (laadstatus, runs, tabelhistorie, logboek)
    workspaces.ts                  DATA- en CODE-workspace van een omgeving vinden
    rows.ts                        mssql-rijen omzetten (BIGINT naar getal, datum naar ISO-tekst)
    api-types.ts                   het contract tussen frontend en Functions
  rayfin/functions/test/           querytests tegen een lokale kopie van de configdb
  frontend/src/
    App.tsx                        laadt per omgeving de laadstatus, runs en registratie; kiest de pagina
    styles.css                     de stijl: design tokens in :root, alleen licht thema
    ui.tsx                         statuspillen, laaglabels L/B/S, runstaafjes
    shell/                         zijbalk met bronnen en tabellen, omgevingstabbladen, routes (#env= in de URL)
    pages/                         Overzicht, Tabellen, tabeldetail, Laden & runs, rundetail, Logboek
    monitoring/                    pure hulpfuncties met tests (samenvatting, status per laag, filter, staafjes)
    logic/                         registratielogica uit P-030, voor fase 2
```

Opzet van het scherm: een eigen stijl met design tokens en de iconen van `lucide-react` (ontwerp, "Stijl, tweede ronde").
Labels in gewoon Nederlands; de vakterm staat in een tooltip. Niets start vanzelf behalve het lezen van het gekozen scherm.
Het Bitmetric-logo linksonder volgt zodra er een SVG is.

## Vereisten

- Fabric Apps (preview) moet in de tenant aan, en de workspace heeft een capaciteit nodig
  (learn.microsoft.com/fabric/apps/overview). Bij een klant: eerst vragen.
- Node 22 of nieuwer. `npm install` in `app/`, `app/frontend/` en `app/rayfin/functions/`.
- De Functions draaien als de **eigenaar van het app-item**: per klant een service principal (ontwerp 2026-11-24).
  Iedereen met toegang tot de app werkt met de rechten van die eigenaar. Rechten (*aanname*, nog niet getest): lezen en
  uitvoeren in de configdb, Contributor op de CODE- en DATA-workspaces, lezen op CONFIG.

## Uitrollen (na akkoord; het maakt een item in de workspace)

```
cd app
npx rayfin login                               # als de service principal; of dat kan, test fase 0
npx rayfin up                                  # kies de CONFIG-workspace
npx rayfin secret set CONFIG_WORKSPACE_ID      # de GUID van die workspace (niet in de code, ADR-009)
```

Open de app en controleer linksonder wie er is aangemeld. Deel de app daarna met wie mag beheren. De CLI schrijft
lokale bestanden (`rayfin/.env*`, `rayfin/.deployments.json`); die staan in `.gitignore`.

## Testen

```
cd frontend
npm test            # hulpfuncties van de schermen en changes.ts
npm run build       # tsc en vite
cd ../rayfin/functions && npx tsc --build
```

**Querytests** (`rayfin/functions/test/`): de vaste leesqueries uit `rayfin/functions/src/queries.ts` draaien tegen een
lokale kopie van de configdb. `test/localdb.ts` maakt de database `fmd_app_test`, laadt alle objecten uit
`src/Config_Database` en daarna `test/seed.sql`. Dit is SQL Server 2022, niet Fabric SQL database: groen hier is geen
bewijs voor Fabric.

```
docker run -d --name fmd-app-sql -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD=<wachtwoord> -p 14333:1433 mcr.microsoft.com/mssql/server:2022-latest
cd rayfin/functions
FMD_TEST_SQL_PASSWORD=<wachtwoord> FMD_TEST_SQL_PORT=14333 npm test
```

`frontend/src/logic/golden.json` is bevroren testdata voor `changes.test.ts`. Het generatiescript en de pariteitstest met
de notebook zijn vervallen (ontwerp 2026-11-24): de notebook is bevroren en de app volgt hem niet meer.
