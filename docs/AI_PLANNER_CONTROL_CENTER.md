# OptiGrid AI Planner — operationeel controlecentrum

## Doel

De centrale AI Planner brengt de bestaande OptiGrid Live-workflow, opdrachtenwachtrij, technische context en kalender in één werkplek samen. Het workflowcanvas gebruikt de bestaande React Flow-integratie; OptiGrid blijft de enige uitvoerings- en planningsengine.

## Schermindeling

| Schermen | Vensters |
| --- | --- |
| 1 | `/optigrid-live`: compacte opdrachtenwachtrij, centrale workflow en contextpaneel. |
| 2 | `/optigrid-live/planner` plus `/optigrid-live/week`: planner links en bestaande weekkalender rechts. |
| 3 | `/optigrid-live/queue`, `/optigrid-live/planner` en `/optigrid-live/week`: Kanban links, planner midden en weekkalender rechts. |

De vensters blijven op dezelfde oorsprong en synchroniseren opdrachtselectie via `BroadcastChannel`, met een `storage`-fallback. De bestaande sessie- en bedrijfsbeveiliging blijft gelden. Browserinstellingen kunnen meerdere vensters blokkeren; de planner meldt dit en biedt een knop om ze te openen.

## Werkelijke gegevens en status

- De productieplanner vraagt opdrachten, planningruns, afspraken, foto's, vragen, kandidaten en gebeurtenissen op via de bestaande tenant-beveiligde OptiGrid API.
- De compacte wachtrij telt de opdrachten die de API voor het geselecteerde bedrijf teruggeeft. De API retourneert de volledige niet-gearchiveerde opdrachtenlijst; de UI heeft daarom geen vaste limiet van 50 of 60 rijen.
- Statusaantallen zijn afgeleid van `planning_status`; de actieve opdracht wordt alleen getoond wanneer een echte run de status `bezig` heeft.
- De Live-weergave ververst opdrachten en afspraken elke 15 seconden en planningruns elke 2,5 seconden. De context voor een opdracht gebruikt bestaande dossier-, vraag-, foto-, kandidaat-, agenda- en eventroutes.
- De backend voert planning synchroon uit en bewaart de run en events. De browser toont een momentopname/pollingweergave en replay van opgeslagen events; dit is geen servergestuurde eventstream.
- Workflowstappen zonder opgeslagen run/event zijn alleen de vaste processtructuur van de UI. Zij zijn geen bewijs dat een agent de stap al heeft uitgevoerd. Onbekende technische gegevens of beschikbaarheid mogen niet als positief resultaat worden geïnterpreteerd.
- De Preview-modus gebruikt uitsluitend expliciet gemarkeerde, geïsoleerde voorbeeldgegevens. Productiedata wordt standaard via de echte API geladen.
- WhatsApp wordt alleen via de bestaande beveiligde communicatieflow gebruikt. Deze Planner-weergave verstuurt geen automatisch bericht tijdens het openen of inspecteren van een opdracht.

## BLOX-dossiers

De bestaande geauthenticeerde BLOX-importer accepteert complete, gevalideerde gewonnen airco-offertes, koppelt brongegevens, technische gegevens, PDF en vereiste werffoto's, en voorkomt dubbele opdrachten op basis van offerte-ID. Een geïmporteerd dossier met ontbrekende bronvelden blijft zichtbaar en kan niet worden ingepland totdat die velden zijn aangevuld. De 500-regelige offerte-export in Downloads is geen gevalideerde opdrachtimport en mag niet rechtstreeks als opdrachtenregister worden ingeladen.

## Techniekers en materiaal

Plannerresultaten komen van de bestaande serverplanner en tenantgegevens. Een lokaal CSV- of XLSX-bestand in Downloads is niet automatisch onderdeel van de productiegegevens. Techniekers moeten via het bestaande Importcentrum worden gevalideerd en toegewezen aan het juiste bedrijf, team, competenties, regio's, magazijn en beschikbaarheid voordat ze als echt planbaar mogen gelden.

Magazijnbeschikbaarheid is in het huidige schema een lijst met materiaalnamen/codes (`available_materials`), zonder kwantitatieve aantallen of automatische voorraadvermindering. Een Excel-stockbestand kan daarom niet veilig als kwantitatieve voorraad worden voorgesteld zonder een schema- en importuitbreiding. De planner toont de werkelijke ingevoerde lijst, maar bewijst daarmee geen fysieke hoeveelheid.

## n8n-achtige interactie, native uitvoering

Het canvas gebruikt React Flow voor verbonden processtappen, poorten, status, zoom en minimap. n8n wordt niet geïnstalleerd of aangeroepen. Toekomstige externe workflows kunnen aansluiten via een gecontroleerde API/webhook-adapter en gestructureerde events, zonder OptiGrid-status, validatie of solver te vervangen.

## Verificatie en beperkingen

- De queue-helper heeft tests voor 60 synthetische opdrachten, statusaantallen, filters, wachttijd en echte actieve-runselectie. De productieomgeving bevatte daarnaast gemarkeerde synthetische leeropdrachten; de live wachtrij filtert die expliciete markers uit zonder de bronrecords te verwijderen.
- Typecheck, unit-tests en productiebuild moeten vóór publicatie opnieuw worden uitgevoerd.
- Een lokaal buildresultaat bewijst geen geldige productieconfiguratie, echte databaseverbinding, serverimport van Downloads, externe WhatsApp-verbinding of daadwerkelijke uitrol.
- MySQL-concurrency-, migratie-, herstel- en tenantintegratietests vereisen een geïsoleerde testdatabase; gebruik de productie-database hiervoor niet.

## Releasebewijs — 6 december 2026

- Change merged to `master` as `2cdca0cf5a66e1a636de4ab9a62c295cf94df45d` (PR #2).
- The frontend build was copied to the active server release at `/home/fourthgrid/ai-planner/releases/optigrid-legacy-backup-20261204/dist`; the previous build remains at `dist.rollback-ai-planner-0e8987f`. The Node service was not restarted because this release changed static frontend files only.
- Public route `/optigrid-live` returned HTTP 200. The new main JS bundle, application bundle, and stylesheet returned HTTP 200 and contained the new queue/monitor implementation.
- An unauthenticated browser session was redirected to the sign-in screen; protected API calls returned HTTP 403. Therefore this smoke-check did not verify an authenticated planner workflow or the tenant's real database rows.
- Local Downloads were not uploaded to production by this release. Technician roster fields and quantitative stock must be validated and imported through a supported, tenant-authenticated data workflow; a downloaded spreadsheet is not itself proof of live planner data.

## Live-data correction — 6 December 2026

- A production screenshot showed `LEARN-...` records labelled `[SYNTHETISCHE LEERCASE · GEEN ECHTE KLANT]` mixed into the operational queue. Those are persisted test records, not live customer work. The queue now excludes these explicit synthetic markers from rows, status totals, and active-run selection; it does not delete database records.
- The technician importer now recognizes the real roster's `allowed_regions` and `emergency_only_regions` headers. Region text is normalized into scheduler-readable labels, and technicians marked for emergency-only regions are excluded from non-urgent work. `do_not_schedule` and the refrigerant-work flag are retained as review notes because the current data model cannot safely execute their source-specific semantics.
- The downloaded stock workbook is a quantitative source export, but not yet planner inventory. Warehouse records have no item/quantity table, and the solver currently checks presence in a material-name list only. Do not treat this workbook as imported inventory or use its quantities for allocation until that model is added.
- Verification for this correction: `npm run lint`, all `npm test` tests, `npm run build`, plus targeted scheduler and 60-item queue tests passed. These checks do not prove that the local roster or stock workbook has been imported into the authenticated FavorCool tenant.
- Historical pre-release audit: before the live backend reconciliation below, FavorCool had 502 non-archived jobs (350 `csv_import`, 150 `synthetische_leerdata`, 2 manual), 0 technician records, 3 warehouses, and 0 BLOX intake keys. The 350 CSV jobs had core text/product fields but only 18 attached photos and no job documents, so they were not equivalent to complete BLOX dossiers. The central BLOX store contained 467 dossiers validated by the store verifier; none had yet been imported as a BLOX job.
- The scheduler now excludes every technician whose validation status is not `gevalideerd`; this prevents an imported but unreviewed roster from producing real-looking availability or proposals.

## Live release and first real dossier — 6 December 2026

- Backend commit `678fa9afd5780489fdc2c907fbedfd552fd2b430` and frontend/data-filter commit `7ef8f67058e4f8b0beee7d0aa329aa19cca465a6` are published on GitHub `master` and `codex/ai-planner-control-center`. The frontend release from `7ef8f67` and the compatible BLOX intake/store and scheduler changes are deployed to the active OptiGrid service. `/optigrid-live` returns HTTP 200; the service is active. The service restart also exposed repeated WhatsApp transport reconnect failures; no outbound messages were queued during this verification.
- The initial live screen still showed persisted `LEARN-*` and `SIM-*` fixtures because its job selector read the raw jobs array rather than the operational queue helper. The production selector and queue now exclude those marked learning/simulation records. The database records remain untouched; the dedicated Test Lab retains its fixtures.
- The authenticated, read-only BLOX inventory endpoint returned 467 complete dossiers and 0 previously imported. The approved first dossier, BLOX offer 143018, was then imported by itself through the existing authenticated intake route. OptiGrid stored 19 photos and 4 dossier documents, marked 4 required source details missing, and placed the job in `wacht_op_info`. It created no appointment, and the automatic queue correctly did not run a dossier awaiting information. No customer communication was sent.
- The production tenant currently has no technician records, so this first dossier cannot yet be used to demonstrate real technician selection or a feasible appointment. The real roster in Downloads still requires review and authenticated import; its free-text scheduling exclusions and refrigerant-work flag must not be guessed. The quantitative stock workbook likewise remains outside the current inventory model.
- Verification after the queue-selector correction: `npm run lint`, full `npm test` (including 60-item queue coverage and new SIM/scenario exclusion coverage), and `npm run build` passed. At 1830×953 desktop resolution, the authenticated browser showed only `BLOX-143018` in the planner selector and zero `LEARN-*`/`SIM-*` records. Dark and light mode both rendered. The browser console still reports 403 responses from the separately permission-restricted adapter-status route; the app remains usable and loads the other protected planner APIs. The browser also verified authenticated BLOX inventory/import responses and the stored job's waiting status, photo count, document count, and absence of appointments. This is a first-dossier intake check, not completion of the required five-dossier end-to-end scheduling validation.


## Production reconciliation update ? 6 December 2026

- The follow-up backend fix `abb49f3` is now on GitHub `master` and `codex/ai-planner-control-center`, deployed to the active OptiGrid service, and verified after restart: service active, public `/optigrid-live` HTTP 200, authenticated jobs and technician APIs HTTP 200.
- Reprocessing the already imported, explicitly authorized `BLOX-143018` returned `bestond_al` (duplicate protection worked). The reconciliation filled the previously blank installation address, postcode, and municipality from the dossier's explicit BLOX address fields. It remains `wacht_op_info`: the current open exception lists customer name and device/model as missing. There are no AI-question rows, no planning run or appointment, and no customer message was sent. The live planner visibly shows `BLOX-143018` as waiting and renders the real import and reconciliation events; the first import event still records the original missing-address list, followed by the later address-reconciliation event. The dossier still has 19 photos and 4 documents. This confirms intake and deduplication, not completed technical analysis or scheduling.
- The real Downloads technician roster has been imported through the authenticated Importcentrum: 18 records are present, all with validation status `te_controleren`. The scheduler intentionally excludes them until a responsible reviewer validates their skills, regions, working hours, warehouse assignment, and free-text restrictions. There are currently no validated roster entries to use for real technician proposals.
- The downloaded stock workbook is not imported as planner inventory. It contains numeric on-hand quantities, but the application has no warehouse-code-linked inventory position table or quantity reservation model; no quantities or reservations are being inferred from it.
- The UI/API selector now uses the filtered operational queue. Marked `LEARN-*`, `SIM-*`, and scenario fixtures no longer appear in live counts or selection; records remain stored for Test Lab use. The authenticated live queue currently returns 503 total jobs from its API, while the operational planner selector showed only the single imported BLOX order during the prior browser check.
- No production customer communication was sent. The service restart showed WhatsApp transport reconnect failures; inspect that integration separately before relying on live WhatsApp delivery.
- Local lint, complete unit suite, and production build had passed for the deployed application changes. Current production smoke checks verified service/public availability and authenticated record APIs. Five-offer end-to-end planning acceptance is still outstanding; do not describe the planner as fully operational until the first dossier is technically complete and the roster has validated schedulable staff.


## Live exception context ? 6 December 2026

- Commit `b7cde13` adds tenant-scoped exception lookup by job and shows open exceptions in the selected dossier's planner context. Selecting a job in `wacht_op_info` opens the missing-information workflow step automatically. The panel separates saved dossier exceptions from open AI questions and states that no customer message has been sent.
- The change is deployed at `/home/fourthgrid/ai-planner/releases/ai-planner-live-exceptions-b7cde13/dist`; the previous static build is retained under `ai-planner-live-data-7ef8f67/dist`. The server route file was backed up at `backend-backup-before-live-exception-b7cde13/routes.ts`. Service active; public route HTTP 200.
- Authenticated browser check at 1829?952 verified the real `BLOX-143018` dossier and its open exception reasons in the context panel, together with the 13-step canvas. Dark and light modes both rendered the same real dossier and exception. The filtered exception endpoint returned one open exception for that dossier. No communication or planning run was started.
- Verification for this change: `npm run lint`, full `npm test` (including 60-item synthetic queue coverage), and `npm run build` passed before deployment. The build reports the existing large-chunk and React directive warnings.


## Imported-offer workflow states ? 6 December 2026

- Commit `a69d6e4` makes the no-run workflow canvas derive its initial states from persisted intake events and the current backend order status: an observed `won_offer_received` event marks intake complete, while a current wait/exception state and its open exception or AI questions mark the missing-information step blocked. Other unobserved steps remain waiting; no agent completion is fabricated.
- The frontend release is deployed at `/home/fourthgrid/ai-planner/releases/ai-planner-live-events-a69d6e4/dist`. Authenticated browser verification at 1829?952 showed `BLOX-143018`, one completed intake step, the missing-information step blocked with the current two reasons, and the other steps waiting. The same real dossier and blocked-step explanation rendered in dark and light mode.

## Live data correction and current baseline — 6 December 2026

- Commit `725dde7` is published to GitHub `master` and `codex/ai-planner-control-center` and deployed to the existing service. The real dossier card now shows only its current two source omissions (`Klantnaam` and `Type toestel/model`); its old generated address/postcode warnings were stale. Re-importing BLOX offer 143018 returned `bestond_al`, preserved duplicate protection, and reconciled the generated description. No planning run, appointment, or customer message was created.
- Commit `91d5b37` is published to GitHub and deployed. `/api/workflow/jobs` now returns all 503 tenant rows in about 3.3 seconds rather than issuing three extra database requests per row. The real offer's current missing information is returned with its workflow row.
- A source audit of the Downloads stock workbook `1-Favor_Cool-06-12-2026-InvStockPositions.xlsx` found 6,079 rows, 2,939 distinct item codes, numeric on-hand quantity in every row, and 25 warehouse codes (1–24 excluding 25, plus 26). This is real quantitative source data. It is not yet imported into the scheduler: the application has no inventory-position table or quantity reservation checks, and the workbook does not map those numeric warehouse codes to business warehouse records. Do not allocate materials from it until those mappings and reservation semantics are implemented.
- The genuine roster contains 18 technicians and is present in the FavorCool tenant. All 18 remain `te_controleren`, so the scheduler correctly excludes them pending review of the skills, regions, working hours, loading locations, and scheduling restrictions. A separate real agenda workbook contains date-specific availability notes; its free-text entries have not yet been mapped into the availability model.
- The live tenant also contained 25 explicitly marked `synthetische_testdata` teams and three warehouse rows marked `TESTDATA`. They were archived through the authenticated application API (reversible; records retained) so they no longer appear as active resources. The current unarchived resource API contains 18 unvalidated roster technicians, no validated operational teams, and no active warehouse records. The existing Kluisbergen address instruction still needs to be attached to a verified real warehouse/code mapping before it can be used for stock allocation.
- Production verification: service active; local `/optigrid-live` returned HTTP 200; authenticated jobs, roster, and workflow APIs returned HTTP 200. The workflow endpoint returned 503 jobs in about 3.3 seconds. The 60-item queue test, all 95 unit tests, TypeScript check, and production build passed. WhatsApp reconnect instability remains separate; no customer communication was sent.
