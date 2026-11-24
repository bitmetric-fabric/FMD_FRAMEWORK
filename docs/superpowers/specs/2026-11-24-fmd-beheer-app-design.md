# Ontwerp: de FMD-beheerapp (Fabric App)

Datum: 2026-11-24
Status: goedgekeurd door Mitchell (2026-11-24)
Bouwt voort op: P-030 (branch `feature/registratie-app`) en ADR-023 (Proposed). Dit ontwerp verbreedt ADR-023 van
"registratie-editor" naar "beheerapp"; ADR-023 moet daarop worden bijgewerkt (zie Gevolgen).

## Waarom

De beheerder van een FMD-installatie werkt nu met een notebook-editor (`NB_REGISTRATIE`, vijf tabs in ipywidgets),
losse SQL uit `10_operations.md` en het Power BI-rapport FMD_Logging. De registratie-app uit P-030 vervangt alleen de
registratie en voelt daardoor te beperkt. Mitchell wil één moderne app waarin een beheerder **alle** werkzaamheden doet
die nodig zijn om het framework te beheren, inclusief de monitoring. Het ontwerp mag zich niet laten leiden door hoe de
notebook eruitziet.

## Doelen

- Alle beheertaken in één app: connecties, bronnen, tabellen (toevoegen, wijzigen, uitschakelen, verwijderen), laden,
  wachtrij en watermarks, omgevingen vergelijken en overzetten, en het logboek.
- Alle monitoring in de app: laadstatus, run-historie, duur en rijen, fouten. De app vervangt inhoudelijk tab 5 van de
  notebook en het FMD_Logging-rapport.
- Bruikbaar voor Bitmetric-engineers én beheerders bij de klant: labels in gewoon Nederlands, de vakterm in een tooltip,
  waarschuwingen altijd zichtbaar (niet alleen als tooltip).
- Ziet eruit en voelt als Fabric zelf.

## Niet-doelen

- Fabric-connecties met een wachtwoord of sleutel aanmaken. Dat gebeurt in Fabric zelf; de app linkt ernaar en voegt
  een bestaande Fabric-connectie toe aan het FMD (*keuze van Claude*, zie Beslissingen).
- De installatie of update van het framework (setup-notebooks, dacpac, pipelines).
- Business domains en Gold beheren.
- Meldingen bij een gefaalde run. Die blijven de Failure notifications op `PL_FMD_SCHEDULE_<env>` (ADR-017).
- Pipelines, notebooks of cleansing-functies bewerken.

## Anti-doelen (dan is het mislukt, ook als het werkt)

- De app schrijft rechtstreeks in configdb-tabellen en slaat daarmee de controles en transacties van de procedures over.
- De app neemt de vorm of de beperkingen van de notebook over (tabs per stap, de notebook als maatstaf voor meldingen).
- Iets start vanzelf: een load, een proefdraai of een vergelijking gebeurt alleen na een klik.
- Een secret of token belandt in de frontend.
- Klantspecifieke code in de app (ADR-003).

## Beslissingen in het gesprek (2026-11-24)

| Onderwerp | Besluit | Door |
|---|---|---|
| Platform | Fabric Apps (Rayfin SDK) | Mitchell |
| Indeling | Werkplek met een vast menu links per onderwerp; startscherm Overzicht (richting A) | Mitchell |
| Tabellenscherm | Doorzoekbare lijst van alle tabellen met per laag een status, zijpaneel per tabel. *Vervangen 2026-11-24, zie "Stijl, tweede ronde":* een detailpagina per tabel | voorstel Claude, binnen richting A |
| Stijl | Zoals Fabric zelf: Fluent UI 2, wit en rustig, Fabric-groen accent, licht en donker. *Vervangen 2026-11-24, zie "Stijl, tweede ronde"* | Mitchell |
| Stijl, tweede ronde | Eigen stijl met design tokens in plaats van Fluent, geïnspireerd op de opzet van FabriBuddy (zie onder) | Mitchell, na een proef |
| Rechten | Iedereen met toegang tot de app mag alles | Mitchell |
| Bouwwijze | Verder op P-030 met een nieuwe frontend; de pariteit met de notebook vervalt | Mitchell |
| Productie | Elke schrijfactie in P: eerst proefdraaien, dan de omgeving typen ter bevestiging | Claude |
| Logboek | Elke schrijfactie in `logging.ConfigChange`, met het e-mailadres van de gebruiker en een reden | Claude |
| Eén app | Eén app in de CONFIG-workspace beheert alle omgevingen (D, T, A, P en `DEV_<NAAM>`) | Claude |
| Notebook | `NB_REGISTRATIE` en `NB_FMD_REGISTRATION_FUNCTIONS` worden bevroren: terugval, alleen bugfixes | Claude |
| Eigenaar van de app | Een service principal per klant | Mitchell |
| Doelgroep installaties | Alleen nieuwe installaties; geen migratiescripts voor bestaande (ADR-002) | Mitchell |
| Tabel verwijderen | Registratie, watermark en open wachtrij weg; logs blijven; Delta-tabellen alleen na aanvinken en het typen van de omgeving | voorstel Claude, akkoord Mitchell |

## Approaches

1. **Verder op P-030, nieuwe frontend (gekozen).** De Functions-laag van P-030 blijft (configdb vinden via het secret
   `CONFIG_WORKSPACE_ID`, vaste leesqueries, schrijven alleen via procedures, de asynchrone ontdekking). De frontend wordt
   opnieuw opgezet. De TypeScript-port van de notebooklogica met de golden-test vervalt; controles die alleen in Python
   staan, verhuizen naar de procedures.
2. **Opnieuw beginnen vanaf een schone Rayfin-scaffold.** Afgewezen: gooit werkende backend weg zonder winst voor het
   nieuwe ontwerp.
3. **Backend in Python (User Data Functions), app als scherm.** Afgewezen: een tweede item per klant om uit te rollen,
   een extra stap per actie, en via gedeelde code bepaalt de notebook weer de vorm van de app.

## Gebruikers en rechten

- Toegang tot de app = het app-item gedeeld krijgen in Fabric (permissie *Run and interact*). Geen rollen in de app.
- De Functions draaien als de eigenaar van het app-item (`functions.auth.type: application`, ADR-023). De database ziet
  dus de eigenaar; de app geeft het e-mailadres van de aanroeper zelf mee als `@ChangedBy` (claim uit het Rayfin-token;
  ADR-023 noemt `xms_attr.rfn_email`, *aanname*, niet getest in Fabric).
- Bescherming zit in het wijzigpatroon (hieronder), niet in rollen.
- **Eigenaar is een service principal per klant** (Mitchell). Iedereen met app-toegang handelt met de rechten van die
  service principal, ook in workspaces waar de gebruiker zelf geen toegang heeft; dat is bewust geaccepteerd. Of een
  service principal eigenaar van een Fabric App kan zijn en `rayfin up` kan uitvoeren, is niet bekend: fase 0 test dat.
  Lukt het niet, dan komt de keuze terug bij Mitchell; er is geen stille terugval naar een persoonlijk account.
- De rechten die de service principal nodig heeft, legt de bouwer vast: configdb (lezen, procedures uitvoeren),
  Contributor op de CODE- en DATA-workspaces van alle omgevingen, en de Fabric-API's voor jobs, schedules, connecties en
  OneLake. De `CON_FMD_*`-connecties krijgen geen andere credential.

## Het wijzigpatroon (geldt voor elke schrijfactie)

1. De gebruiker stelt wijzigingen samen. Er gebeurt nog niets.
2. **Bekijk wijzigingen**: de app roept de procedure aan met `@DryRun = 1` en toont per object wat er verandert
   (nieuw, gewijzigd, ongewijzigd, verdwijnt; oud → nieuw) en de waarschuwingen.
3. **Toepassen** kan alleen voor precies de set van de proefdraai; elke wijziging daarna maakt de proefdraai ongeldig.
   Een reden is verplicht. In P typt de gebruiker de omgeving ter bevestiging.
4. Uitkomst en logboekregel worden getoond.

Het overzicht "N wijzigingen" uit P-030 (`src/logic/changes.ts`) is het startpunt voor stap 1 en 2.

**Acties zonder proefdraai** (*keuze van Claude*, na de bouwerscheck). Niet elke actie heeft een `@DryRun`: laden
starten, een schedule wijzigen, Delta-mappen wissen, een connectie toevoegen, en de bestaande
`sp_ResetLandingzoneEntityLastLoadValue` en `sp_SkipPipelineLandingzoneFile`. Voor die acties toont stap 2 een
samenvatting vooraf die de app zelf opbouwt (wat er gaat gebeuren, voor welke objecten, in welke omgeving) in plaats
van een proefdraai. Reden, bevestiging in P en de logboekregel gelden wel. Delta-mappen wissen vraagt in elke omgeving
om de omgeving te typen, omdat het niet terug te draaien is.

**Logboek voor alle acties** (*keuze van Claude*). `logging.ConfigChange` past nu alleen bij configdb-wijzigingen
(`ObjectId BIGINT NOT NULL`, `OldValue`/`NewValue` 200 tekens, geen omgeving). Uitbreiden met een kolom `Environment`,
een tekstsleutel voor objecten zonder id (pipeline-run, schedule, connectie) en langere waarden. Acties buiten de
configdb schrijven hun regel via een kleine logprocedure. `sp_UpsertConnection` krijgt `@ChangedBy` en `@Reason`.

**Als de e-mailclaim ontbreekt** (*keuze van Claude*). Blijkt in fase 0 dat de claim met het e-mailadres van de
aanroeper niet beschikbaar is, dan blokkeert de app schrijven niet. `ChangedBy` wordt dan `app:<eigenaar>` en de
beperking komt in de documentatie. Een zelf ingetypte naam gebruiken we niet, omdat die niet te controleren is.

**Laden terwijl er al een run loopt** (*keuze van Claude*). De app weigert een load te starten als er voor die omgeving
al een run van `PL_FMD_SCHEDULE_<env>` of `PL_FMD_ORCHESTRATION` actief is, en toont welke. Dat geldt ook voor een
selectie van tabellen, die buiten `PL_FMD_SCHEDULE_<env>` om gaat en dus niet door `concurrency: 1` wordt
tegengehouden.

**De bevroren notebook en verplaatste controles.** De notebookcode verandert niet. Een controle die naar een procedure
verhuist, geeft de notebook voortaan als foutmelding van de procedure. Meldingen in procedures blijven Engels, zodat
`11_troubleshooting.md` voor beide blijft gelden.

## Opbouw van de app

**Schil.** Menu links (Overzicht, Connecties, Bronnen, Tabellen, Laden & runs, Wachtrij & watermarks, Omgevingen,
Logboek). Bovenaan de omgevingskiezer; Productie in een opvallende kleur. Klein Bitmetric-logo onderin het menu mag.

| Scherm | Taken | Backend |
|---|---|---|
| **Overzicht** (start) | Tegels: actief, fout, wachtrij, laatste run; duur van de laatste nachtelijke runs; recente fouten met link naar de tabel; wat er nu draait | `vw_LoadStatus`, `vw_ExecutionSummary` (bestaan); lopende runs via de Fabric Jobs-API (nieuw) |
| **Connecties** | Lijst met type en gebruikt door welke bronnen; een bestaande Fabric-connectie toevoegen aan het FMD; link naar Fabric voor een nieuwe | `sp_UpsertConnection` (bestaat); lijst Fabric-connecties via `GET /v1/connections` (nieuw) |
| **Bronnen** | Bron toevoegen en wijzigen (type, database, namespace, laadgroep); tabellen ontdekken | `sp_RegisterEntities` (`@Sources`), `PL_FMD_DISCOVER_SOURCE` (bestaan; async-start uit P-030) |
| **Tabellen** | Lijst van alle tabellen, zoeken en filteren, status per laag (L/B/S); zijpaneel met instellingen, laatste runs en acties. Toevoegen uit ontdekte tabellen; wijzigen (sleutel, laadwijze, watermarkkolom, kolommen, filter, historie, cleansing); uitschakelen; verwijderen; opruimen na een sleutelwijziging | `sp_RegisterEntities` (bestaat); verwijderen: nieuwe procedure; opruimen: Delta-mappen wissen via de OneLake-API (nieuw in de app, bestaat in de notebook) |
| **Laden & runs** | Run-historie (start, einde, duur, status, rijen per laag, foutmelding); per tabel de trend van duur en rijen; laden starten (alles, één bron, een selectie tabellen); schedules bekijken en wijzigen | `logging.*`, `vw_ExecutionSummary` (bestaan); starten via de Fabric Jobs-API op de pipelines van de omgeving (nieuw); schedules van `PL_FMD_SCHEDULE_<env>` via de Job Scheduler-API (nieuw) |
| **Wachtrij & watermarks** | Open bestanden zien en overslaan; watermark resetten of zetten; Silver opnieuw laten verwerken | `sp_SkipOpenPipelineQueue`, `sp_SkipPipelineLandingzoneFile`, `sp_ResetLandingzoneEntityLastLoadValue`, `sp_RequeueSilverLayerEntities` (bestaan, met `@ChangedBy` en `@Reason`) |
| **Omgevingen** | D, T, A, P naast elkaar vergelijken; registratie overzetten van D naar T of P | Logica staat nu in Python (`compare_environments`, `plan_copy`, `copy_registration`); schrijven via `sp_RegisterEntities` |
| **Logboek** | Alle wijzigingen met wie, wat, oud → nieuw, reden, tijd; filter op object en gebruiker | `logging.ConfigChange` (bestaat, op `main` sinds PR #93) |

**Startpunt laden.** Een load voor een omgeving start via de pipelines die de schedules ook gebruiken
(`PL_FMD_SCHEDULE_<env>` → `PL_FMD_ORCHESTRATION`), zodat de app en de schedule dezelfde weg nemen. Een selectie
van tabellen kan daar niet (ADR-017 laat `Entities` bewust weg); daarvoor gaat de app direct naar de pipeline in CODE
die `Entities` accepteert (`10_operations.md`, "Een subset van tabellen laden").

## Stijl, tweede ronde (2026-11-24)

*Reden:* na fase 1 vond Mitchell de Fluent-versie minder sterk dan de opzet van FabriBuddy
(github.com/zan-tavcar/msfabric-fabribuddy, MIT, ook een Fabric App). Een proef op branch `spike/beheerapp-stijl`
(commit `5ff7243`, met nagebootste data) is goedgekeurd: "dit ziet er goed uit". We nemen de patronen en de
uitstraling over, niet hun naam, logo, kleuren of code.

- **Uitstraling:** eigen design tokens in één CSS-bestand (kleuren, randen, radius), een zacht grijsgroene pagina,
  witte kaarten met ronde hoeken, Fabric-groen `#117865` als accent, statuspillen met icoon, iconen van `lucide-react`.
  Fluent UI vervalt. **Alleen licht thema** (*keuze van Claude*, zoals in de proef; donker kan later als tokens).
- **Zijbalk:** merk, menu, en daaronder een doorzoekbare boom **Bronnen en tabellen** met tellers, een rood getal bij
  fouten en een statusstip per tabel. **Linksonder komt het Bitmetric-logo** (Mitchell); Mitchell levert
  daarvoor later een SVG aan. Tot dan geen logo. *Correctie 2026-11-24:* een eerste versie met `logo-bitmetric.png` (cyaan op
  een donkere strook) is teruggedraaid op verzoek van Mitchell, in afwachting van de SVG.
- **Kop:** de omgeving als **tabbladen** (segmentknop) in plaats van een keuzelijst (Mitchell, na een proef): één tabblad
  per omgeving die in deze installatie een DATA-workspace heeft (D, T, A, P; een ontbrekende A krijgt geen tabblad), en
  één knop "Eigen werkruimte" met een lijstje van de `DEV_<NAAM>`-werkruimtes. Productie: het tabblad wordt rood, de
  kopbalk krijgt een rode onderrand en de tekst "Wijzigen vraagt bevestiging". De omgeving staat in de URL (`#env=P`),
  zodat D en P naast elkaar in twee browsertabbladen kunnen. Rechts "Bijgewerkt hh:mm" en Vernieuwen.
  Nieuw in de backend: `listEnvironments` (leest de DATA-workspaces uit `integration.Workspace`).
- **Elke pagina** begint met een titel en één zin over wat je ziet en kunt aanklikken.
- **Tabellen:** filterblok (bron, status, laadwijze), zoeken, rijen met naam plus subregel (bron · laadwijze ·
  historie), statuspil, labels L/B/S per laag, watermark en **de laatste tien runs als staafjes** (hoogte is duur,
  kleur is uitkomst).
- **Detailpagina per tabel** in plaats van een zijpaneel: kruimelpad, titel, acties, een kerncijferrij met de laatste
  runs, tabbladen Overzicht (stroom landing zone → Bronze → Silver met de foutlaag rood, details, laatste foutmelding),
  Runs en Instellingen. Fase 2 zet het wijzigen in het tabblad Instellingen.
- **Nieuw in de backend:** één query die voor alle tabellen van een omgeving de laatste tien runs teruggeeft; de proef
  deed dat met een aanroep per tabel.
- Laden & runs en Logboek krijgen dezelfde stijl; een run openen wordt ook een detailpagina.

## Architectuur

- **Frontend:** React + Vite in `app/frontend`, in een eigen stijl met design tokens en `lucide-react` (zie "Stijl,
  tweede ronde"). *Bijgewerkt 2026-11-24:* eerst Fluent UI 2, na de proef vervangen.
- **Functions:** TypeScript in `app/rayfin/functions`, één Function per actie, `application`-identiteit. De frontend stuurt
  nooit SQL. Lezen gebeurt met vaste queries en views; schrijven alleen via procedures. Fabric-API's (jobs, schedules,
  connecties, OneLake) roept de Function aan met het app-token.
- **Logica:** de controles horen in de procedures, zodat app en notebook dezelfde regels hebben. De frontend doet alleen
  directe invoerhulp (bijvoorbeeld een verplicht veld). `scripts/registration_golden.py`, `golden.json` en de
  pariteitstest vervallen.
- **Configuratie:** secret `CONFIG_WORKSPACE_ID` per installatie, geen GUID's in code (ADR-009, ADR-023).

## Nieuwe of gewijzigde configdb-objecten

- `sp_RegisterEntities` krijgt `@ChangedBy` en schrijft per gewijzigde entiteit een regel in `logging.ConfigChange`.
- Een procedure om een tabel te verwijderen, met `@DryRun`, `@Reason` en `@ChangedBy` (akkoord Mitchell
  2026-11-24): de registratie verdwijnt (Landingzone-, Bronze- en Silver-entiteit, watermark, open wachtrij); de logs
  blijven; de Delta-tabellen worden alleen gewist als de gebruiker dat aanvinkt en de omgeving typt (zelfde mechanisme
  als opruimen).
- Alleen voor nieuwe installaties (Mitchell): wijzigingen gaan via de dacpac, zonder migratiescripts voor bestaande
  installaties (ADR-002, ADR-004). De app hoeft geen oudere configdb-schema's te ondersteunen.
- Controles uit `validate_state` en `plan_copy` die de procedures nog niet doen, worden naar de procedures verplaatst.
  Welke dat zijn, inventariseert de bouwer.
- Elke wijziging gaat via een nieuwe dacpac (`FMD/CLAUDE.md`).

## Fasering (*voorstel van Claude*)

0. **Basis in de trial.** Tenant-setting voor Fabric Apps, `rayfin up` door een service principal in de trial-CONFIG,
   één Function die de configdb leest als die eigenaar, en of de e-mailclaim van de aanroeper binnenkomt. Niets daarvan
   is getest; dit gaat vóór alles.
1. **Schil en monitoring (alleen lezen).** Menu, omgevingskiezer, Overzicht, Laden & runs (historie), Tabellen (lijst en
   zijpaneel, alleen lezen), Logboek.
2. **Wijzigen met bestaande procedures.** Wijzigpatroon, Tabellen toevoegen en wijzigen, Bronnen, Wachtrij & watermarks,
   `@ChangedBy` in `sp_RegisterEntities`.
3. **Nieuwe backend.** Verwijderen, opruimen, laden starten, lopende runs, schedules, Connecties, Omgevingen.

Na fase 3 kan het FMD_Logging-rapport uit de uitrol.

## Gevolgen

- ADR-023 bijwerken: scope wordt beheerapp; de notebook wordt bevroren; de golden-test vervalt; de opmerking dat
  `logging.ConfigChange` op een aparte branch staat, is achterhaald (op `main` sinds PR #93).
- `output/`-documentatie (`10_operations.md`, `11_troubleshooting.md`, draaiboek) per fase bijwerken.
- Fabric Apps is een preview. Bij een klant zonder de tenant-setting blijft de bevroren notebook de route.

## Aan de bouwer

- De precieze schermindeling binnen elk menu-onderdeel, componentkeuze binnen Fluent UI 2, en de grafiekbibliotheek
  (als die nodig is).
- Welke Python-controles naar de procedures gaan en hoe.
- De Fabric-API-aanroepen voor jobs, schedules, connecties en OneLake, en de rechten die de app-eigenaar daarvoor nodig
  heeft (vastleggen en testen in de trial).
- Of de app via Git, de deployment pipeline of de setup-notebook uitgerold kan worden (fase 0 en 3). Volgens Microsoft
  Learn ondersteunen Fabric Apps Git-integratie en deployment pipelines (Progress.md P-030, aanvulling 2026-11-24;
  *aanname*, niet getest).

## Open punten en aannames

- Of de claim met het e-mailadres van de aanroeper in een deployed Function beschikbaar is (*aanname*).
- Of de app-eigenaar alle benodigde rechten kan hebben zonder dat dat de `CON_FMD_*`-connecties raakt (die zijn
  tenant-breed en worden gedeeld; hun credential niet wijzigen).
- De preview-status van Fabric Apps per 2026-11-24 is niet opnieuw gecontroleerd.
