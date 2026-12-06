# Planningsintelligentie: regels, optimalisatie en AI

## Hoe OptiGrid tot voorstellen komt

De planner combineert verschillende soorten intelligentie. Ze zijn niet uitwisselbaar en hebben verschillende bewijsniveaus.

| Laag | Rol | Bewijs in code / grens |
|---|---|---|
| Gegevensinname | Leest werkbon, toestel, foto, medewerkers, teams, werktijden, afspraken en bedrijfsregels. | MySQL-model en API bestaan. Volledigheid, actualiteit en juiste bronmapping zijn per tenant te valideren. |
| AI-model | Kan aangesloten tekst-/dossieranalyse uitvoeren en gestructureerde suggesties opleveren. | Providerlogica staat in `server/codex.ts`; de primaire planningsroute kan analyse opslaan. Welke taken werken hangt af van providerconfiguratie en niet iedere installatie gebruikt dezelfde route. |
| Harde regels | Verwerpt kandidaatcombinaties die niet voldoen aan gecodeerde voorwaarden, zoals competenties, merkondersteuning, capaciteit of conflicten. | `server/scheduler.ts`; de regelcontrole is deterministisch. Een foutieve bronwaarde kan wel tot een foutieve uitsluiting of toelating leiden. |
| Optimalisatie/rangschikking | Vergelijkt geschikte combinaties en rangschikt tijdsvoorstellen. | Lokale TypeScript scheduler heeft een score-/sorteringspad. Een aparte OR-Tools HTTP-adapter bestaat, maar actieve OR-Tools-uitvoering is niet bewezen. |
| Menselijke beslissing | Valideert aannames, lost uitzonderingen op en keurt voorstellen goed. | De workflow- en boekingscode is nu in deze lokale werkboom geïntegreerd. Unit-tests dekken tokenbeveiliging, workflowstatussen en dagdelen; de volledige MySQL-concurrency- en browserflow is nog niet end-to-end geaccepteerd. |

## Regelcategorieën

Voor de eerste HVAC-scope zijn relevante checks: de ingestelde bedrijfslimiet (tot zeven binnenunits), benodigde vaardigheden, ondersteund toestelmerk, ploegbezetting, werktijden, afwezigheid en overlapping met bestaande afspraken. Afhankelijk van ingevulde data kunnen ook reistijdschattingen, magazijnkeuze en capaciteit meespelen. Onbekend mag niet als “beschikbaar” of “compatibel” worden geïnterpreteerd.

Merkcompatibiliteit is een feitelijke competentie-/autorisatiedatawaarde. Een instructie om iedereen Daikin-compatibel te maken is geen grond om die waarde automatisch voor elke technicus te wijzigen; dat vereist verificatie en eventueel opleiding/attest. De planner hoort ontbrekende of tegenstrijdige merkdata als controlepunt zichtbaar te maken.

## Voorlopige duur

In masterplan 0C staat een voorstel voor een configureerbare tijdelijke fallback van 60 minuten vaste werkzaamheden plus 180 minuten per binnenunit, voor een ervaren ploeg van twee en alleen als betere gevalideerde data ontbreken. Dat is een interne werkhypothese, geen gemeten FavorCool-gemiddelde, universele norm of klantbelofte. De aparte workflow-werkboom documenteert deze fallback expliciet als lage/onbekende confidence. Gebruik voor besluitvorming de bron van de duur: gevalideerd historisch gegeven, ingestelde fallback of modeladvies.

## FavorCool: reservering per dagdeel

Voor installatieplanning bepaalt de technische duur welk blok nodig is; de gereserveerde capaciteit is daarna het volledige blok. Een korte resttijd binnen een VM- of NM-blok wordt niet automatisch aan een tweede installatie toegewezen.

| Blok | Betekenis | Huidige implementatiestatus |
|---|---|---|
| VM | Volledige voormiddag | Scheduler reserveert standaard 08:00–12:00; bedrijfssleutels `planning_vm_start` en `planning_vm_end` kunnen dit instellen. |
| NM | Volledige namiddag | Scheduler reserveert standaard 12:30–16:30; bedrijfssleutels `planning_nm_start` en `planning_nm_end` kunnen dit instellen. |
| DAG | VM en NM als één volledige werkdag | Wordt gekozen wanneer de technische duur niet binnen een passend halfdagblok valt; een duur die de hele werkdag overschrijdt levert geen kandidaatblok op. |
| FLEX | Exacte geschatte duur | Voorbereid als helper voor storingen; de storingsplanner valt buiten de huidige AI Planner-scope. |

Een technische schatting blijft apart van de gereserveerde blokduur. De scheduler gebruikt bedrijfssleutels voor VM/NM en reserveert een volledig dagdeel of een volledige dag. De persoonlijke boekingskalender biedt VM en NM apart aan, of een volledige dag als de duur dat vereist; de bevestigingspagina communiceert geen aankomstuur. Ploegspecifieke klokinstellingen en volledige kalenderacceptatie zijn nog open. Bestaande afspraken blijven op hun werkelijke start/eindtijd overlappen, dus ook storingsafspraken bezetten de betrokken technieker.

De genoemde 450 uur per week is nog niet als harde grens in de planner toegepast: eerst moet de eigenaar bevestigen of dit techniekeruren, ploeguren of een andere eenheid betreft. Techniekeruren zijn niet hetzelfde als ploeguren; tel een ploeglid maar eenmaal mee. Werkelijke uitgevoerde uren zijn een afzonderlijke meting en worden niet afgeleid uit gereserveerde blokken.

## Proces in de actieve lokale werkboom

```mermaid
flowchart TD
  A[Werkbon en beschikbare gegevens] --> B{Kritieke invoer bekend?}
  B -- Nee --> Q[Menselijke controle / aanvullen]
  B -- Ja --> C[Eventuele AI-dossieranalyse]
  C --> D[Deterministische constraints]
  D --> E{Kandidaten haalbaar?}
  E -- Nee --> X[Uitzondering met reden]
  E -- Ja --> F[Lokale scheduler rangschikt opties]
  F --> G[Voorstel opslaan en tonen]
  G --> H{Menselijke/klantbevestiging nodig?}
  H --> I[Afspraak pas na ondersteunde bevestigingsstap]
```

**Architectuurbeslissing nog te reconciliëren:** de oudere Product Masterplan 2.0-baseline noemt OR-Tools als enige planningsautoriteit; masterplan v1.3 vraagt OR-Tools op echte kandidaten te verifiëren. De actieve `Documents/OGW`-route gebruikt de lokale TypeScript constraint-scheduler. Leg vast of die route uitsluitend een fail-safe/fallback is of dat de implementatie nog afwijkt van de bedoelde solverarchitectuur. Noem een voorstel niet “OR-Tools-geoptimaliseerd” zonder runbewijs.

## Learning is geen automatische training

De aanwezige self-learning scherm-/rapportage-elementen en synthetische cases bewijzen geen modeltraining. Om duur- of kwaliteitsvoorspellingen verantwoord te leren zijn betrouwbare historische uitkomsten, held-out validatie, representatieve steekproeven, correcties, confidence-kalibratie en een expliciet acceptatieproces nodig. Bedrijfsregels mogen niet automatisch veranderen doordat een model een patroon ontdekt.

## Wanneer kan een planneruitkomst vertrouwd worden?

Controleer vóór een operationele belofte: juiste klant- en toestelgegevens, unitcount, geldige competenties/merkondersteuning, echte beschikbaarheid, werkduur, benodigde materialen, reis-/werktijd, bestaande afspraakconflicten, actualiteit van externe bronnen en goedkeuringsstatus. Als een kerngegeven onbekend is, moet OptiGrid het als onbekend tonen of de opdracht voor review houden.

## Bronnen

Code: `server/scheduler.ts`, `server/planning-blocks.ts`, `server/routes.ts`, `server/workflow-security.ts`, `src/components/PlanningWorkflowView.tsx`, `src/components/CustomerBookingPage.tsx`; beleid: masterplan v1.3 §0A, §0C.3–0C.5, §7–8, §13 en §16. De code is lokaal geïntegreerd; productie-uitrol en MySQL/browser-concurrencyacceptatie zijn niet uitgevoerd.
