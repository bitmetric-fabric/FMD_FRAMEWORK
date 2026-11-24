# ADR-023: de registratie-editor als Fabric App

Status: Proposed
Datum: 2026-11-20

## Context

- ADR-018 legt de registratie vast in `NB_REGISTRATIE` en de ipywidgets-editor in `NB_FMD_REGISTRATION_FUNCTIONS`. De
  editor wordt gebruikt door engineers en door beheerders bij de klant. In een Fabric-notebook kost dat omwegen: een
  eigen `TabBar`, omdat `w.Tab` inactieve pagina's niet verbergt (zie het commentaar in `RegistrationUI.__init__`),
  zwakke ToggleButtons, tooltips die alleen op knoppen werken.
- Fabric Apps (preview, Rayfin) hosten een React-frontend met Fabric SSO en server-side Functions in TypeScript.
  Bron: learn.microsoft.com/fabric/apps/overview (gelezen 2026-11-20).

## Beslissing

- **Een app in `app/`** (React + Vite, Functions in TypeScript). **Fase 1** dekt wat tab 1 tot en met 3 van de editor
  doen (bronnen, tabellen, controleren en registreren). Het scherm volgt de notebook niet: bronnen links, de tabellen
  van een bron als lijst met schakelaars in de rij, een zijpaneel per tabel, en één overzicht van alle wijzigingen
  (oud → nieuw) waarin je proefdraait en publiceert. *Correctie 2026-11-20:* de eerste versie nam de drie tabs van de
  notebook over in de indeling van `AboutFabricApps`; op verzoek van Mitchell is de interface opnieuw ontworpen. Tab 4 (Omgevingen) en tab 5 (Beheer) volgen. `NB_REGISTRATIE` en
  `NB_FMD_REGISTRATION_FUNCTIONS` blijven: als terugval, voor tenants zonder Fabric Apps, en voor tab 4 en 5 zolang die
  ontbreken.
- **Alle toegang tot de configdb loopt via Functions** (`mssql` met `ctx.Tokens.Sql`). De connector `fabric-sqldatabase`
  doet alleen CRUD op tabellen, geen stored procedures (learn.microsoft.com/fabric/apps/connectors). De frontend stuurt
  geen SQL: lezen gebeurt met vaste queries (dezelfde als de notebook), schrijven alleen via `sp_RegisterEntities` en
  `sp_RequeueSilverLayerEntities`.
- **Identiteit: de eigenaar van het app-item.** Functions met `functions.auth.type: application` draaien als de
  eigenaar. Wie de app gedeeld krijgt, mag registreren. Er is geen `AppUser`-tabel. Gevolg: `sp_RegisterEntities` ziet
  de database-gebruiker van de eigenaar, niet die van de aanroeper, en de procedure heeft geen `ChangedBy`. Het
  e-mailadres van de aanroeper (claim `xms_attr.rfn_email` van het Rayfin-token) komt in de Function-log.
- **De logica is een TypeScript-port van de notebook** (`app/frontend/src/logic/`): state, payload, validatie, record.
  `scripts/registration_golden.py` draait de notebooklogica op vijftien scenario's en schrijft `golden.json`;
  `npm test` in `app/frontend` eist dezelfde payload, dezelfde meldingen (zelfde volgorde, dezelfde woorden), dezelfde
  recordtekst en dezelfde statussen. Zolang beide bestaan geldt: wijzig je de notebooklogica, draai dan het script
  opnieuw; een rode test betekent dat de port bijgewerkt moet worden.
- **De configdb wordt gevonden via een secret `CONFIG_WORKSPACE_ID`** (de GUID van de CONFIG-workspace, per installatie
  gezet met `npx rayfin secret set`). De Function zoekt daarin de enige `SQLDatabase`, zoals `resolve_config_database()`
  in de notebook. Geen GUID in de code (ADR-009).
- **De ontdekking loopt asynchroon.** `startDiscovery` start `PL_FMD_DISCOVER_SOURCE` in de CODE-workspace en geeft de
  job-URL terug; de frontend vraagt `getDiscoveryStatus` elke 10 seconden. Een aanroep van een Function duurt maximaal
  250 seconden (Rayfin-gids, `FUNCTIONS_INVOKE_TIMEOUT_MS`), een ontdekking tot 20 minuten. `getDiscoveryStatus`
  accepteert alleen een Fabric-job-URL, omdat het app-token meegaat.

## Alternatieven

- **De notebook blijven verbeteren.** Verworpen: de beperkingen zitten in het widgetgedrag van Fabric.
- **De connector `fabric-sqldatabase` direct vanuit de frontend.** Verworpen: geen procedures, dus geen
  `sp_RegisterEntities` met zijn controles en dry run.
- **Per-gebruiker toegang (delegated).** Niet beschikbaar voor Functions die externe resources aanroepen; die gebruiken
  de app-identiteit (learn.microsoft.com/fabric/apps/functions-connect-external-resources).
- **Power Apps of Translytical Task Flows.** Niet onderzocht.

## Gevolgen

- Fabric Apps is een preview. De tenant-setting en een capaciteit zijn nodig; bij de klant is dat een vraag vóór de
  uitrol. *Niet getest in de trial*: tot nu toe zijn alleen de logica (`npm test`), de build en de schermen met een
  nagebootste client gecontroleerd.
- Er is in fase 1 geen audit per gebruiker in de database. Wie dat nodig heeft, krijgt het via een eigen aanroep van
  `logging.ConfigChange` (staat op een aparte branch) of via een extra parameter op de procedure.
  *Correctie 2026-11-24:* `logging.ConfigChange` staat al op `main` (PR #93); de beheerprocedures schrijven erin met
  `@ChangedBy`. Alleen `sp_RegisterEntities` doet dat nog niet (fase 2 van de beheerapp).
- De validatiemeldingen blijven Engels, zoals in de notebook, zodat `11_troubleshooting.md` voor beide geldt.
- De eigenaar van de app heeft dezelfde rechten nodig als nu de gebruiker van de notebook: lezen en uitvoeren in de
  configdb, Contributor op de CODE-workspace (pipeline starten), lezen op CONFIG. *Aanname*, nog niet getest.
- Uitrol naar klantomgevingen met `rayfin up` per CONFIG-workspace. Of de app mee kan met Git-integratie en
  deployment pipelines (de Fabric-docs zeggen van wel) is nog niet getest; dat hoort bij fase 2.

## Bijgewerkt 2026-11-24: van registratie-editor naar beheerapp

*Reden:* de registratie-app voelde te beperkt; Mitchell wil één app voor alle beheertaken en alle monitoring.
Ontwerp, goedgekeurd door Mitchell op 2026-11-24: `docs/superpowers/specs/2026-11-24-fmd-beheer-app-design.md`.

- **Scope:** de app heet nu FMD-beheerapp (`rayfin.yml`: `fmd-beheer-app`) en dekt connecties, bronnen, tabellen,
  laden, wachtrij en watermarks, omgevingen en het logboek, plus de monitoring die tab 5 en het FMD_Logging-rapport nu
  doen. Fase 1 (alleen lezen) is gebouwd; fase 2 en 3 volgen.
- **Scherm:** een menu per onderwerp in Fluent UI 2 (stijl van Fabric) vervangt de indeling van 2026-11-20.
- **Notebook bevroren:** `NB_REGISTRATIE` en `NB_FMD_REGISTRATION_FUNCTIONS` blijven als terugval en krijgen alleen
  bugfixes. De pariteitstest met de notebook (`logic.test.ts`) en `scripts/registration_golden.py` zijn vervallen;
  `golden.json` blijft als bevroren testdata voor `changes.test.ts`. Controles die alleen in Python staan, verhuizen in
  fase 2 naar de procedures.
- **Rechten:** iedereen met toegang tot de app mag alles; bescherming via proefdraai, het typen van de omgeving in P en
  `logging.ConfigChange`. Eigenaar van de app is per klant een service principal (of dat kan: fase 0).
- **Alleen nieuwe installaties** (ADR-002): geen migratiescripts voor bestaande.
