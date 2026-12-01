# Managementdemo OptiGrid — script van 12–15 minuten

## Doel

Laat zien hoe praktijkkennis in controleerbare planningsvoorstellen wordt omgezet, waar een medewerker beslist en hoe OptiGrid op termijn als gespecialiseerde aanvulling kan aansluiten. De demo gebruikt uitsluitend synthetische `LEARN-`-opdrachten en gegenereerde installatiebeelden. Geen echte klantgegevens, externe verzendingen of productiemutaties.

## Demo-voorwaarde voor de boekingsstap

De lokale `Documents/OGW`-werkboom bevat nu de workflow, persoonlijke boekingslink en publieke kalender. De flow is lokaal gebouwd en unit-getest, maar MySQL-concurrency, migratie/backfill, browsergedrag en productie zijn nog niet gevalideerd. Toon de boekingsflow alleen op een aparte testomgeving na die checks; vermeld dat de code lokaal gebouwd is maar nog niet end-to-end getest.

## Beoogde definitieve workflow

![Conceptueel workflowoverzicht van AI Planner-start tot ingeplande werkbon](assets/definitieve-workflow.png)

Deze afbeelding toont de gewenste gebruikersflow voor de managementdemo. Ze is illustratief: de afbeelding bewijst niet dat WhatsApp-verzending, definitieve validatie of alle getoonde statusovergangen end-to-end werken. Benoem iedere stap volgens de actuele code- en teststatus.

### Concept klantkalender

![Conceptweergave van een persoonlijke kalender waarin de klant een beschikbare datum en voormiddag of namiddag kiest](assets/klantkalender-concept.png)

Dit scherm blijft een UX-referentie. De lokale code bevat nu de publieke datum- en dagdeelkeuze, maar het screenshot zelf is geen testbewijs. De live beschikbaarheid en bevestiging moeten nog met aparte MySQL- en browserchecks worden gevalideerd.

## Run-of-show

| Tijd | Onderdeel | Wat de presentator doet en zegt |
|---|---|---|
| 0:00–1:00 | Probleem | “Planning combineert werkboninformatie, toestelcompatibiliteit, vaardigheden, agenda's en klantafspraken. OptiGrid maakt die controle herhaalbaar en zichtbaar.” Geen besparingspercentage noemen. |
| 1:00–2:30 | Werkbon | Open synthetische `LEARN-`-bon en de gegenereerde foto. Toon klant-/adresvelden als fictief, unitcount, toestelmodel, bron en ontbrekende velden. Leg uit dat beeldmateriaal oefendata is en geen gecertificeerde technische inspectie. |
| 2:30–4:00 | Voorbereiding | Toon dossier- en toestelgegevens, aangehechte foto en eventuele open vragen. Benoem verschil tussen door medewerker bevestigde feiten, AI-suggesties en ontbrekende data. |
| 4:00–6:30 | Planningsbeslissing | Start planner op synthetische opdracht. Toon kandidaten en één concrete uitsluiting uit de ingevoerde regelset (bijvoorbeeld ontbrekende Daikin-ondersteuning). Laat zien dat de planner geen technicus automatisch Daikin-compatibel maakt. |
| 6:30–8:00 | Bedrijfsregels en onzekerheid | Licht harde constraints, capaciteit, tijdsduurbron en onzekerheid toe. Zeg welke checks code uitvoert en welke data nog menselijk gevalideerd moeten worden. Geen claim dat OR-Tools gebruikt is tenzij de runlog dat aantoonbaar meldt. |
| 8:00-9:00 | Menselijke goedkeuring | Toon de lokaal geintegreerde goedkeuringsstap alleen in een aparte testomgeving. |
| 9:00-10:30 | Klantboeking | Toon de klantkalender pas na validatie van de lokale testdatabase, racecondities en browserflow. Anders vermeld je dat de code lokaal gebouwd is maar nog niet end-to-end getest. |
| 10:30–11:30 | Planning zichtbaar maken | Toon kalender/backlog en status van de afspraak. Maak verschil zichtbaar tussen voorstel, testreservering en bevestigde afspraak. Live events alleen “live” noemen wanneer de run werkelijk van persistente events komt. |
| 11:30–13:00 | Nova Connect | Toon doelarchitectuur: OptiGrid als domeinmodule; Nova zou identiteit, rechten, modulecatalogus of goedgekeurde data-API's kunnen leveren als daar later contracten voor komen. Er is vandaag geen Nova-integratie of SDK aangetoond. |
| 13:00–14:00 | Toekomst en besluit | Bespreek bedrijfsanalist, centrale kennis en mogelijke uitbreiding naar andere groepsbedrijven als toekomstvisie. Vraag management om producteigenaar, testomgeving, data-/privacykaders, beslisrechten en platformcontact aan te wijzen. |

## Bewijs dat klaar moet liggen

- Commit/hash en naam van de werkboom, plus een schermafbeelding van branch en datum.
- Synthetische case-ID en gegevensherkomst; controleer dat geen echte klant of contactgegevens in beeld staan.
- Gedocumenteerde verwachte solveruitkomst en reden voor iedere uitsluiting.
- Bij live booking: geslaagde geïsoleerde database-/browserrun, negatieve cross-tenant controle, dubbele click/idempotency en conflictresponse. Zonder dit bewijs niet als werkend presenteren.
- Productie- versus testomgeving zichtbaar maken; alle externe connectors/WhatsApp uit of naar testallowlist.
- Offline demo-screenshots en gesproken fallback voor netwerk-, model- of database-uitval.

## Kernboodschap

“OptiGrid is een gespecialiseerde planningsapp die praktijkregels controleerbaar maakt. De actieve werkboom bevat dossiers, constraintplanning en een lokaal geïntegreerde persoonlijke boekingsflow. De code is lint-, unit- en build-getest; MySQL-, browser- en concurrencyacceptatie ontbreken nog. Nova Connect-aansluiting is een voorstel voor samenwerking en contracten, geen bestaande koppeling.”
