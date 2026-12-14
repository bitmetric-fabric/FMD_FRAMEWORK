# ADR-024: Lagen volgens het medallion-patroon: Bronze ruw, Silver gevalideerd

Status: Proposed
Datum: 2026-11-24

## Context

Het FMD heeft vier stappen: landing zone, Bronze, Silver en Gold. Vastgesteld bij het lezen van de code
(`NB_FMD_LOAD_LANDING_BRONZE`, `NB_FMD_LOAD_BRONZE_SILVER`, `NB_FMD_MAINTENANCE`, stand `origin/main` 8b2c6ff):

- **Landing zone:** ruwe leveringen in `Files/`. Een levering gaat weg als Bronze hem heeft verwerkt en hij ouder is
  dan `VAR_FMD.landingzone_retention_days`, standaard 30 dagen (ADR-015).
- **Bronze:** berekent `HashedPKColumn`, past de Bronze-cleansingregels toe, ontdubbelt (`deduplicate_keys`, ADR-022),
  controleert dubbele sleutels en merget op `HashedPKColumn`. Bij `IsIncremental = 0` verwijdert de merge rijen die niet
  in de levering staan (`whenNotMatchedBySourceDelete`). Bronze is daarmee een gevalideerde spiegel van de bron, zonder
  historie.
- **Silver:** past de Silver-cleansingregels toe en merget opnieuw: soft deletes (`IsDeleted`, `IsCurrent`) en
  optioneel SCD2 (`IsHistorized`, standaard 0 sinds 2026-10-13, ADR-016). Silver leest elke run de hele Bronze- en de
  hele Silver-tabel.

Daaruit volgen drie problemen.

1. **Bronze en Silver overlappen.** Zonder historie voegt Silver alleen soft deletes toe, de regels die alleen in Silver
   werken (`exclude_rows`) en dezelfde kolommen voor elke tabel. Daarvoor draait per entiteit een tweede notebook dat
   twee volledige tabellen leest, en staat de data twee keer op schijf.
2. **Er is geen permanente ruwe laag.** Na de bewaartermijn van de landing zone is de levering weg, en Bronze bewaart
   alleen de huidige stand. Silver opnieuw opbouwen of een fout in een cleansingregel herstellen kan dan niet meer, tenzij
   SCD2 aanstaat, en zelfs dan alleen na de cleansing.
3. **De cleansingregels zijn over twee lagen verdeeld, met verschillend gedrag.** `deduplicate_keys` werkt alleen als
   Bronze-regel (ADR-022), `exclude_rows` alleen als Silver-regel (ADR-016, aanvulling 2026-10-16). Wie een tabel
   registreert, moet weten welke regel in welke laag hoort.

Het gangbare medallion-patroon gebruikt de lagen anders. De skill `e2e-medallion-architecture` uit de Fabric-skills van
Microsoft (`fabric-skills` 0.3.23) beschrijft het zo:

- **Bronze**: "Land raw data exactly as received", "append-only, partitioned by ingestion date", met metadatakolommen
  (laadmoment, bronbestand, batch-ID), voor "audit trail, reprocessing, lineage".
- **Silver**: "Deduplicated, validated, conformed data", met de kwaliteitsregels in de stap van Bronze naar Silver.
- **Gold**: samengestelde, door de business goedgekeurde datasets voor rapportage.

Het FMD schuift dus een laag op: wat de skill Silver noemt, doet het FMD in Bronze. Gelijklopen met het gangbare patroon
heeft ook waarde buiten de techniek: dezelfde woorden als in de documentatie van Microsoft, bij de klant en bij
AI-agents die met de Fabric-skills werken.

Een framework-update bereikt bestaande installaties niet (ADR-002). Deze beslissing geldt dus voor nieuwe installaties.

## Beslissing

1. **De landing zone blijft een tijdelijke tussenstop.** De rol en de bewaartermijn veranderen niet (ADR-014, ADR-015).
   Ook de skill laat data eerst in `Files/` landen.
2. **Bronze wordt de ruwe laag en voegt alleen toe.**
   - Elke levering komt er ongewijzigd bij: de bronkolommen, zonder cleansing, ontdubbeling of sleutelcontrole.
   - Drie extra kolommen: `_fmd_ingestion_timestamp`, `_fmd_source_file` en `_fmd_batch_id`. Het batch-ID is het ID van
     de levering in de wachtrij (`execution.PipelineLandingzoneEntity`).
   - Gepartitioneerd op laaddatum. Een nieuwe bronkolom wordt toegevoegd (`mergeSchema`), niet geweigerd.
   - Een bewaartermijn per entiteit, met een standaard in `VAR_FMD`. Het onderhoud verwijdert partities die ouder zijn
     dan de termijn en draait daarna `VACUUM`.
3. **Silver wordt de gevalideerde laag. Het doet in één notebook wat Bronze en Silver nu samen doen.**
   - Leest alleen de batches uit Bronze die Silver nog niet heeft verwerkt, op volgorde van `_fmd_batch_id`. De laatst
     verwerkte batch staat per Silver-entiteit in de configdb.
   - Berekent `HashedPKColumn`, past de cleansingregels toe, ontdubbelt, controleert de sleutels en merget.
   - Soft deletes en optioneel SCD2 werken zoals in ADR-016. De kolommen `IsCurrent`, `IsDeleted`, `RecordStartDate`,
     `RecordEndDate` en `RecordModifiedDate` blijven, zodat Gold niet verandert.
   - Een volledige levering (`IsIncremental = 0`) is een snapshot. Een sleutel die in Silver actief is maar in de batch
     ontbreekt, wordt een soft delete. Nu gebeurt dat door de anti-join tussen Bronze en Silver; straks vergelijkt Silver
     met de batch.
4. **Eén lijst met cleansingregels per entiteit, en die geldt in Silver.** `deduplicate_keys` en `exclude_rows` worden
   allebei Silver-regels. De regels draaien in de volgorde van de lijst. De controle op dubbele sleutels komt na de
   cleansing (zoals in ADR-022). De Bronze-regels van een entiteit worden bij de migratie vóór de Silver-regels in de
   lijst gezet.
5. **Gold verandert niet.** Wat per klant verschilt, zoals namen gelijktrekken, typen standaardiseren, bronnen
   samenvoegen of afgeleide kolommen, hoort in Gold en is klantcode (ADR-003). Advies: maak het in een eigen schema met
   materialized lake views, vóór de `F_`- en `D_`-tabellen. Maak pas een gedeelde laag tussen Silver en de domeinen als
   een tweede domein dezelfde geconformeerde entiteit nodig heeft.
6. **De lakehouses en workspaces blijven zoals ze zijn.** `LH_DATA_LANDINGZONE`, `LH_BRONZE_LAYER` en `LH_SILVER_LAYER`
   houden hun naam; alleen hun inhoud verandert. De voorkeur van de skill voor één lakehouse met de schema's `bronze`,
   `silver` en `gold` nemen we niet over (zie Alternatieven).
7. **Silver bouwt de hashes zonder `concat_ws`.** `HashedPKColumn` en `HashedNonKeyColumns` worden
   `sha2(to_json(array(<kolommen als string>)), 256)`, met de kolommen in een vaste volgorde: de sleutel in de volgorde
   van `PrimaryKeys`, de overige kolommen op naam. De hash wordt berekend **na** de cleansing.
   - Waarom: `concat_ws` slaat NULL over en maskeert `||` niet. Daardoor botsen verschillende samengestelde sleutels,
     en een waarde die naar een kolom schuift die NULL was, valt in de wijzigingsdetectie weg (`testplan-trial.md`,
     T-HS01 tot en met T-HS03; `11_troubleshooting.md`).
   - Een JSON-array houdt NULL als `null` en maskeert de waarden.
   - Omdat dit alle hashes verandert, komt het alleen in nieuwe installaties (ADR-002). Bestaande installaties houden
     `concat_ws`, met de workaround uit de troubleshooting.

## Samenhang met andere ADR's

- **ADR-019 (Proposed)** gaat ervan uit dat Bronze de huidige stand bevat. Dat verandert hierdoor. ADR-019 moet daarom
  vóór de bouw worden herzien:
  - Punt 3: de sleutelsnapshot gaat als eigen batch naar Bronze, en Silver verwerkt hem als delete-detectie.
  - Punt 5 vervalt: Silver leest de nieuwe batches op `_fmd_batch_id`, dus Change Data Feed is daarvoor niet nodig.
  - Punt 1 (`_fmd_operation`, `_fmd_sequence`) past juist goed bij een Bronze die alleen toevoegt.
- **ADR-016** blijft gelden voor het gedrag van Silver. Het kostenpunt ("Silver leest elke run de hele Bronze- en Silver-tabel")
  is hiermee voor de Bronze-kant opgelost.
- **ADR-022** blijft gelden, maar `deduplicate_keys` verhuist van Bronze naar Silver.
- **ADR-015** krijgt er een opruimtaak bij: Bronze heeft een bewaartermijn per partitie, naast de landing zone.

## Alternatieven

- **De huidige opzet houden en Silver alleen de wijzigingen laten lezen** (ADR-019 punt 5). Dit maakt Silver goedkoper
  met een kleinere ingreep. Er komt dan geen ruwe laag en Bronze en Silver blijven overlappen. Dit is de terugvaloptie
  als deze ADR te veel werk blijkt.
- **De landing zone langer bewaren als ruw archief.** Dat is de kleinste ingreep voor een ruwe laag. Bestanden zijn
  alleen niet als tabel te bevragen, er is geen schemageschiedenis, en herverwerken gaat via de pipeline in plaats van
  via een query. De overlap tussen Bronze en Silver blijft.
- **Silver per tabel overslaan, zodat Gold Bronze leest.** Verworpen: Gold ziet dan harde deletes en moet per tabel
  vertakken. Dezelfde reden als in ADR-016.
- **Eén lakehouse met schema's** (de voorkeur van de skill). Verworpen voor nu: alle paden, shortcuts, Variable
  Libraries en de setup moeten mee, en inhoudelijk levert het weinig op. De aparte lakehouses vallen onder de optie die
  de skill als "legacy" noemt.
- **Silver partitioneren op een bedrijfsdatum** (ook uit de skill). Niet generiek in te bouwen, want de bedrijfsdatum
  verschilt per entiteit. Kan later als optie per entiteit.

## Gevolgen

- **Opslag.** Bronze groeit met elke levering. Bij een volledige load van een grote tabel telt dat snel op. Een
  voorbeeld ter illustratie: 10 GB per dag met een termijn van 365 dagen is ruim 3,6 TB, vóór compressie van Delta en
  zonder te hebben gemeten. De bewaartermijn moet daarom per entiteit instelbaar zijn, met een korte standaard voor
  volledige loads.
- **Privacy.** Ruwe persoonsgegevens staan gedurende de bewaartermijn in Bronze in plaats van alleen in de landing zone.
  Een verwijderverzoek moet ook Bronze raken.
- **Herverwerken.** Silver is binnen de bewaartermijn opnieuw op te bouwen uit Bronze, ook na een fout in een
  cleansingregel.
- **Rekentijd.** Er draait één Spark-stap minder per entiteit, en Silver leest alleen nieuwe batches. Bronze schrijft
  alleen toe, zonder merge. Netto naar verwachting minder; dat is niet gemeten.
- **Werk aan het framework.** Dit raakt:
  - beide notebooks en de pipelines `PL_FMD_LOAD_BRONZE` en `PL_FMD_LOAD_SILVER`;
  - de configdb: cleansingregels, laatst verwerkte batch en bewaartermijn per entiteit, plus een nieuwe dacpac (ADR-013);
  - `NB_REGISTRATIE`, het onderhoudsnotebook, de handleidingen en de documentatie in `output/`.
- **Bestaande installaties veranderen niet** (ADR-002). In de CHANGELOG komt een duidelijke breuk tussen de generaties.
- **Het FMD wijkt verder af van upstream** (`edkreuk/FMD_FRAMEWORK`). Wijzigingen van upstream overnemen wordt lastiger.
- **Voor Gold en de semantische modellen verandert niets:** Silver houdt dezelfde kolommen en dezelfde betekenis.
  Er is één uitzondering. Gold-logica die zelf een hash naberekent, bijvoorbeeld een foreign key op `HashedPKColumn`,
  moet dezelfde functie gebruiken. Zet die daarom als hulpfunctie in `NB_FMD_UTILITY_FUNCTIONS`, en niet overgeschreven
  per tabel.

## Open punten

- De standaard bewaartermijn voor Bronze, en of die verschilt tussen volledige en incrementele loads.
- Of Silver meerdere openstaande batches in één run verwerkt (op volgorde), of per run één.
- Of de pipelines `PL_FMD_LOAD_BRONZE` en `PL_FMD_LOAD_SILVER` samengaan, en hoe de notebooks gaan heten.
- Wat Silver doet met een nieuwe bronkolom: automatisch toevoegen of de run laten falen.
- De volgorde ten opzichte van ADR-019: eerst deze ADR, dan een herziene ADR-019.

## Niet getest

De ADR als geheel is niet getest; het voorstel is gebaseerd op het lezen van de code en de skill. Alleen de hashfunctie
uit punt 7 is getest, en dan alleen los, in het geheugen (*getest in eigen omgeving* 2026-11-24, Livy-sessie `e9cb562f`,
trial-Dev, T-HS03): 5 verschillende sleutels gaven 5 hashes, en alle drie de wijzigingen werden gezien.

## Test

Een prototype in de trial (FMD_TRIAL, trial-Dev) met één bron, als volledige én als incrementele load:

- Bronze voegt alleen toe, met de metadatakolommen.
- Silver verwerkt alleen nieuwe batches.
- Soft deletes uit een volledige load.
- SCD2 aan en uit.
- Silver opnieuw opbouwen uit Bronze.
- De opslaggroei na een aantal runs, gemeten.
- De nieuwe hash: een samengestelde sleutel met NULL in een sleutelkolom en een waarde met `||` geeft geen dubbele
  sleutel, en een waarde die naar een kolom schuift die NULL was, geeft een update.

Daarna volgt een besluit over de bouw van de rest.
