# OptiGrid-roadmap — installatieflow eerst

**Doel:** één installatiebon aantoonbaar van ondertekende offerte naar bevestigde afspraak en uitvoering brengen. Nieuwe productontwikkeling buiten deze flow staat stil totdat dit proces betrouwbaar getest is.

## Kernflow

Adviseur wint klant → offerte en foto’s worden ontvangen → OptiGrid maakt één bon aan → technische analyse stelt alleen resterende vragen → de bestaande deterministische planner zoekt haalbare ploegen en tijdsloten → klant kiest → bevestiging wordt atomair vastgelegd → Kanban, dashboard en agenda synchroniseren.

## P0-volgorde en exitbewijs

| Stap | Werk | Exitbewijs |
|---|---|---|
| 1 | Werkplek en URL-routing | Directe routes, refresh, browsergeschiedenis, één/twee/drie schermprofiel en gedeelde sessie bewezen in Firefox. |
| 2 | Offerte-instroom | Ondertekende offerte en meerdere foto’s opgeslagen; adviseur en bekende klantgegevens gekoppeld; identieke offerte levert geen tweede bon op; nieuwe bon staat op Te plannen. |
| 3 | Eén-bonwachtrij | Persistente status, maximaal één actieve analyse/planning per bedrijf, pause/resume tussen bonnen en herstel na serverherstart bewezen. Wachten op antwoord of klantkeuze blokkeert de wachtrij niet. |
| 4 | Technische voorbereiding | Vastgestelde feiten, schattingen en ontbrekende informatie gescheiden; fotogebonden vragen worden opgeslagen en antwoorden hervatten de workflow zonder volledige heranalyse. |
| 5 | Bestaande planner | OR-Tools gebruikt werkelijke ploegvaardigheden, capaciteit, agenda, reistijd, blokkades en afwezigheden; redenen voor geschikte/uitgesloten teams zijn zichtbaar. |
| 6 | Klantboeking | Persoonlijke link is maximaal vijf dagen geldig; alleen interne ontvangers tijdens tests; actuele beschikbaarheid wordt bij bevestiging opnieuw en atomair gevalideerd. |
| 7 | Drie schermen live | Kanban, control center en agenda tonen dezelfde serverstatus; boekingsbevestiging verschijnt zonder handmatige refresh. |
| 8 | Praktijktest | Eén geautoriseerde historische bon doorloopt ontvangst tot bevestigde afspraak; pas na herstel van fouten volgen vier bonnen één voor één. |

## Huidige implementatiestatus

- Bestaande routed views, werkplekprofielen, vensterhergebruik en browser-synchronisatie zijn aanwezig in de codebase.
- De plannerknop en operationele AI Planner zijn aangepast naar één ongeplande bon per start.
- Serververgrendeling voorkomt parallelle planneracties; een persistente bedrijfsslotrij wordt toegevoegd voor gedeelde serverinstantie en herstel.
- Er is een nieuwe invoer voor gewonnen offertes met adviseur, klant-/werfgegevens, originele offerte, meerdere foto’s en deduplicatie op offertehash. Originele bestanden worden alleen via een geauthenticeerde downloadroute beschikbaar gemaakt. Selecteerbare PDF-tekst wordt uitgelezen en duidelijk gelabelde klant-, contact-, adres-, unit- en productvelden worden voorzichtig ingevuld; gescande PDF’s krijgen geen OCR.
- De volledigheid van extractie op echte offerteformaten, automatische analyse zonder handmatige start, de elf-staps backendstatusmapping en automatisch versturen van boekingsuitnodigingen zijn nog niet bewezen als end-to-end-flow.
- De klantboekingsflow en bestaande agenda/planner zijn beschikbaar, maar vereisen nog geïsoleerde concurrency- en browserverificatie.

## Test- en dataregels

- De bereikbare FavorCool-database is niet als geïsoleerde testdatabase aangetoond. Voer daarop geen reset, testboeking, klantbericht of destructieve wijziging uit.
- Een planningreset mag alleen na een verifieerbare backup én bewijs dat de database uitsluitend testdata bevat.
- Geen echte klantcommunicatie, betaalde AI-testen, BLOX-wijzigingen of productie-uitrol tijdens de P0-testfase.
- Gebruik voor de eerste volledige proef één historische installatiebon waarvan de eigenaar het gebruik voor dit doel bevestigt. Tot die bevestiging is een synthetische, geïsoleerde fixture de veilige optie.
- Rapporteer alleen resultaten die in de geïsoleerde omgeving werkelijk zijn uitgevoerd.

## Scope freeze

Geen storingplanning of storingstechniekers, storing.favorcool.be-integratie, Model Factory, modeltraining, autonome agents, externe platformintegraties of breed redesign totdat de installatieflow de P0-exitbewijzen heeft gehaald. Storingsbonnen horen later via `storing.favorcool.be` in een afzonderlijk instroomproces.
