# FMD registratie-app (Fabric App)

De registratie-editor van `NB_REGISTRATIE` als Fabric App (Rayfin). Beslissing en afwegingen: [ADR-023](../docs/adr/023-registratie-editor-als-fabric-app.md).

**Stand (2026-11-20):** fase 1 = bronnen, tabellen, controleren en registreren (tab 1 tot en met 3). Omgevingen (tab 4) en Beheer (tab 5) staan in de zijbalk als "volgt"; gebruik daarvoor zolang de notebook. De app is **nog niet in een Fabric-omgeving gedraaid**: de logica, de build en de schermen met een nagebootste client zijn gecontroleerd, de Functions zijn alleen gecompileerd.

## Indeling

```
app/
  rayfin/rayfin.yml            services: auth (Fabric SSO), functions (application), staticHosting (protected)
  rayfin/functions/src/        Functions: configdb lezen, sp_RegisterEntities, ontdekking starten
    api-types.ts               het contract tussen frontend en Functions
    secrets.generated.ts       namen van de secrets (de CLI schrijft dit bestand)
  frontend/src/logic/          TypeScript-port van de notebooklogica (state, payload, validatie) en changes.ts (oud -> nieuw)
  frontend/src/views/          tabellen per bron, zijpaneel per tabel en per bron, nakijken en publiceren
  frontend/src/ui.tsx          kleine bouwstenen (schakelaar, keuzeknoppen, kolomchips, zijpaneel)
```

## Opbouw van het scherm

- Links de bronnen; in het midden de tabellen van de gekozen bron. Actief en Historie zet je direct in de rij om; met
  vinkjes selecteer je tabellen voor een actie op allemaal tegelijk.
- Een tabel aanklikken opent rechts een paneel met alle instellingen. Problemen staan bij het veld of de regel.
- Niets wordt geschreven tot je publiceert. De knop "N wijzigingen" bovenaan opent het overzicht: per tabel wat er
  verandert (oud → nieuw), dan proefdraaien, bevestigen en publiceren. Een wijziging na de proefdraai zet publiceren
  weer uit.

## Vereisten

- Fabric Apps (preview) moet in de tenant aan, en de workspace heeft een capaciteit nodig
  (learn.microsoft.com/fabric/apps/overview). Bij een klant: eerst vragen.
- Node 22 of nieuwer. `npm install` in `app/`, `app/frontend/` en `app/rayfin/functions/`.
- De Functions draaien als de **eigenaar van het app-item**. Die heeft nodig (*aanname*, zoals de gebruiker van de
  notebook nu): lezen en uitvoeren in de configdb, Contributor op de CODE-workspace, lezen op CONFIG.

## Uitrollen (na akkoord; het maakt een item in de workspace)

```
cd app
npx rayfin login
npx rayfin up                                  # kies de CONFIG-workspace
npx rayfin secret set CONFIG_WORKSPACE_ID      # de GUID van die workspace (niet in de code, ADR-009)
```

Open de app en controleer linksonder of het juiste configdb wordt getoond. Deel de app daarna met wie mag registreren:
**iedereen met toegang mag registreren**, want de Functions draaien als de eigenaar. De CLI schrijft lokale bestanden
(`rayfin/.env*`, `rayfin/.deployments.json`); die staan in `.gitignore` en horen niet bij iemand anders.

## Testen

```
cd frontend
npm test            # de port tegen de notebooklogica (golden.json) plus enkele eigen controles
npm run build       # tsc en vite
cd ../rayfin/functions && npx tsc --build
```

`frontend/src/logic/golden.json` komt uit de notebook: `python scripts/registration_golden.py` (vanuit de repo-root).
Draai dat opnieuw als je `NB_FMD_REGISTRATION_FUNCTIONS` wijzigt; een rode test betekent dat de port bijgewerkt moet worden.
