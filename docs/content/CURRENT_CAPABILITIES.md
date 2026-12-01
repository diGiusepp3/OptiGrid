# Actuele mogelijkheden en technische audit

**Peildatum: 1 december 2026 · beoordeling van code, documentatie en beschikbare verificatieregistratie**

## Reikwijdte van deze audit

De lokale `Documents/OGW`-werkboom is nu de actieve integratieboom. De v1.3-workflow uit `workspaces/optigrid-release/working-copy` is lokaal gereconcilieerd; dagdeelplanning, WhatsApp-wijzigingen en synthetische-offertegenerator zijn behouden. Productieconfiguratie en database zijn niet onderzocht of gewijzigd.

Verificatie op 1 december omvat `npm run lint`, `npm test` (63 tests) en `npm run build` in `Documents/OGW`. Dit is lokale verificatie; geen disposable MySQL, browser-E2E, concurrency-, restart- of productiecontrole is uitgevoerd.

## Statusindeling

| Status | Wat het betekent |
|---|---|
| Volledig operationeel en getest | Uitgevoerde, reproduceerbare relevante tests of productievalidatie bewijzen de volledige gebruikersstroom. |
| Geïmplementeerd, onvoldoende getest | De code bestaat; belangrijke integratie-, browser-, database- of operationele controles ontbreken. |
| Gedeeltelijk geïmplementeerd | Een deel van de flow werkt, maar essentiële stappen of randvoorwaarden ontbreken. |
| In ontwikkeling | Er is code of ontwerpwerk, maar de functionaliteit is nog niet als end-to-end product aanvaard. |
| Toekomstig | Alleen visie, masterplanvereiste of ontwerpvoorstel. |
| Externe afhankelijkheid | Vereist een provider, platformcontract, toegangsbesluit of bronsysteem dat niet beschikbaar of bevestigd is. |

## Capability matrix — actieve `Documents/OGW`-werkboom

| Mogelijkheid | Status | Technisch bewijs en grens |
|---|---|---|
| Webapp en API | Geïmplementeerd, onvoldoende getest | React/TypeScript/Vite-frontend en Express-server (`src/`, `server.ts`, `server/routes.ts`); API gebruikt MySQL. Geen volledige browseracceptatie vastgelegd in deze werkboom. |
| Dossiers, resources en agenda-objecten | Geïmplementeerd, onvoldoende getest | MySQL-schema bevat o.a. `jobs`, `job_photos`, `technicians`, `teams`, `devices`, `appointments`, `business_rules` en `planning_runs`. Dat een tabel bestaat, bewijst geen correcte live brondata. |
| Deterministische planningsvoorstellen | Gedeeltelijk geïmplementeerd | `server/scheduler.ts` bevat constraintchecks en slotrangschikking. De standaardroute roept de lokale TypeScript-scheduler aan. Volledige vergelijking met echte historische planning, beschikbaarheid en alle 0A–0D-eisen is niet aangetoond. |
| OR-Tools | Adapter voorbereid; gebruik niet aangetoond | `server/adapters.ts` bevat een optionele asynchrone HTTP-adapter met lokale fallback. De aangetroffen plannerroute gebruikt de deterministische scheduler; er is geen bewijs dat een OR-Tools-service actief is of dat een demoresultaat van OR-Tools komt. |
| AI/Codex-analyse | Gedeeltelijk geïmplementeerd, externe afhankelijkheid | `server/codex.ts` bevat provider-/CLI-paden, gebruiksregistratie en tijdslimieten. Modeltoegang, credentialstatus, providerbeschikbaarheid en actuele taakdekking zijn deploymentafhankelijk. AI-uitkomsten blijven afhangen van gevalideerde invoer en menselijke controle. |
| Toestelmerk- en vaardigheidsfilter | Geïmplementeerd, onvoldoende datavalidatie | Scheduler bevat harde checks op vereiste competenties en ondersteunde merken. Een correcte uitkomst vereist actuele, juiste technicus- en toestelinvoer; generiek iedereen Daikin-compatibel maken zou gegevens vervalsen en is niet gebeurd. |
| WhatsApp-testgesprekken | Gedeeltelijk geïmplementeerd | Er zijn queue-, gesprek-, antwoord- en reserveringsmodules en een testinterface. Recente code onderdrukt history sync en stuurt verwerkingsfouten naar handmatige overname. Dit is geen officiële WhatsApp Business-integratie of bewijs van algemene klantcommunicatie. De getoonde testflow gebruikt SIM-/scenario-opdrachten. |
| Voorstellen versus capaciteitsblokkering | Geïmplementeerd, onvoldoende end-to-end getest | De goedkeuringsstap maakt een tokenlink aan zonder capaciteit te reserveren. De publieke boekingsroute herberekent slots en bevestigt transactioneel met idempotentiesleutel. MySQL-race- en browsertests ontbreken nog. |
| Synthetische offertes met afbeeldingen | Geïmplementeerd in actieve werkboom; werking eerder op server uitgerold volgens eerdere sessiestatus | `server/synthetic-offers.ts` maakt uitsluitend herkenbare `LEARN-`-testopdrachten met fictieve gegevens en gekoppeld beeldmateriaal; scheduler kan die voor oefening verwerken. Dit genereert geen echte klantoffertes en traint geen model. Periodieke productieactiviteit is hier niet opnieuw live geverifieerd. |
| Planning Workflow en goedkeuring | Geïmplementeerd, onvoldoende end-to-end getest | `PlanningWorkflowView` ondersteunt workflowstatus, adviesversies, interne goedkeuring en linkaanmaak. MySQL-/browseracceptatie ontbreekt nog. |
| OptiGrid Live | Gedeeltelijk geïmplementeerd | Run- en eventdata blijven persistente snapshots; planning opent Live direct, maar de planner rekent synchroon en toont de volledige eventset na afloop. Dit is nog geen live eventstream of hervatbare achtergrondtaak. |
| Klantboekingslink volgens masterplan 0C | Geïmplementeerd, onvoldoende end-to-end getest | `/boeken/:token` toont zonder login alleen de eigen opdracht en haalbare dagdelen; server bewaart tokenhashes en bevestigt na actuele controle transactioneel. Racecondities, restart en browserflow zijn nog niet getest tegen een geïsoleerde MySQL-omgeving. |
| Nova Connect, Entra ID/SSO, MCP, module-SDK | Toekomstig / externe afhankelijkheid | Geen Nova endpoint, Entra federatie, MCP-server, groepsbrede rechtenservice of modulemanifest/runtime is in deze werkboom aangetoond. |
| AI-bedrijfsanalist en centrale kennisbank | Toekomstig | Er bestaan AI-vragen en kennisbank-UI-onderdelen, maar geen gecontroleerde opname/transcript→review→versiebeheer→publicatie-stroom is aangetoond. |

## Codeintegratie en verificatie

De workflow- en boekingsimplementatie uit `workspaces/optigrid-release/working-copy` is gereconcilieerd en lokaal geïntegreerd. Elke planningsrun wordt nu vóór de solver aangemaakt en krijgt daarna de uitkomst bijgewerkt; de TypeScript-solver is synchroon en levert geen live eventstream tijdens het rekenen. Token-, status-, idempotentie- en dagdeeltests draaien in `Documents/OGW`. Er zijn geen MySQL end-to-end-, concurrency-, restart-, migratie/backfill-, tenantnegatieve of browserworkflowtests uitgevoerd; er is geen productie-uitrol gedaan.

## Architectuur en intelligentie

```mermaid
flowchart LR
  UI[React UI] --> API[Express API]
  API --> DB[(MySQL)]
  API --> Rules[Deterministische TypeScript-planner]
  API -. optioneel modeladvies .-> LLM[Codex / OpenAI of CLI]
  API -. optionele adapter .-> ORT[OR-Tools HTTP-service]
  API --> WA[WhatsApp-testqueue]
  API --> Syn[Synthetische offertegenerator]
```

De deterministische code maakt kandidaatselecties en controleert programmeerbare regels. Een taalmodel helpt alleen bij expliciet aangesloten analyse-/teksttaken. De solver, AI-model en menselijke planner hebben verschillende rollen. Een modeltekst is geen validatie van een rooster; een constraintcheck is geen bewijs dat de brondata kloppen.

## Oudere projectnotities en historische productieclaims

Een statusnotitie in `workspaces/favorcool-ai-planner/docs/archive/FAVORCOOL_AI_PLANNER_STATUS_2026-11-27.md` vermeldt dat een React Flow-monitor met eventstream, SSE/replay, redactie en een scenario van 50 installaties was uitgerold en getest (20 tests, productie-build, API health 200). Die notitie zegt ook dat monitor-login en klantfiltering in productie nog geblokkeerd waren tot credentials/configuratie beschikbaar kwamen en dat de monitor-auth de rest van de app niet authenticeert. Dit is een historische statusclaim uit een afzonderlijke oudere repo, geen onafhankelijke verificatie van de huidige `Documents/OGW`-code of actuele productieconfiguratie. In de actieve werkboom tonen de UI en schema een snapshot-gebaseerde Live-weergave; versie- en deploymentreconciliatie is nodig vóór een actuele claim over SSE.

`workspaces/favorcool-ai-planner/docs/ontwikkellog.md` bevat ook historische 28-novembermeldingen over lokale `npm run lint`/build/test-uitkomsten, testnummers en eerdere `optigrid.service`-uitrol. Dat log is nuttig als ontwikkelgeschiedenis; het bewijst niet zelfstandig dat de huidige lokale checkout, GitHub-branch of productie exact dezelfde code/configuratie bevat.

## Test- en releasebewijs

- In deze taak zijn `npm run lint`, `npm test` (64/64 geslaagd), `npm run build` en `git diff --check` uitgevoerd op `Documents/OGW`. Dit bewijs dekt geen echte MySQL- of browserworkflow.
- De andere werkboom bevat de genoemde testregistratie van 29 november, met expliciete open gaten.
- De GitHub-stand, production commit, databaseversie en actieve configuratie zijn niet in deze audit vergeleken. Git-wijzigingen en deployment mogen niet uit lokale bestanden worden afgeleid.
- Geen formele productiegoedkeuring, Nova-integratieacceptatie, loadtest, hersteltest of security-audit is aangetroffen.

## Belangrijkste technische beperkingen

1. De codebaselines verschillen; functies zijn niet automatisch beschikbaar in beide.
2. Plannerkwaliteit staat of valt met actuele werkuren, afwezigheid, ploegmapping, competenties, merkondersteuning, route- en materiaalkennis.
3. De bestaande schema-/authlaag is tenantgericht, maar tenantisolatie moet per API-route, export, bestand, cache en worker negatief worden getest.
4. De huidige testchat is geen kanaalcontract voor algemene klantcommunicatie.
5. Synthetische data ondersteunen herhaalbare oefening; ze tellen niet als productiehistoriek of gevalideerde learningdata.

## Bewijsbronnen

Hoofdbronnen: `server/routes.ts`, `server/scheduler.ts`, `server/planning-blocks.ts`, `server/workflow-security.ts`, `server/schema.mysql.sql`, `src/components/PlanningWorkflowView.tsx` en `src/components/CustomerBookingPage.tsx`; beleidsbron: masterplan v1.3, hoofdstukken 0A, 0C, 0D en 16-19.
