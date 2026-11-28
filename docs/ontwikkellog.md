# OptiGrid ontwikkellog

## 2026-11-28 — FavorCool testomgeving

### Bevindingen

- De live omgeving gebruikt `DeterministicConstraintScheduler` in TypeScript. OR-Tools is niet aangesloten; resultaten worden daarom niet als OR-Tools-optimalisatie aangeduid.
- De planner startte Codex CLI ook voor opdrachten zonder foto's of documenten als `ai_analysis` leeg was. Op de server wijst `CODEX_HOME` naar een ontbrekend, bewust uitgeschakeld pad. Dit veroorzaakte onnodige externe AI-pogingen en foutmeldingen.
- Een vaste ploeg werd als haalbaar gezien zodra één lid geschikt was. De planner controleerde niet of de ploegleider expliciet geschikt was en alle ploegleden aan de vereiste competenties voldeden.
- AI-antwoorden met bereik `toestelmodel` of `installatietype` werden opgeslagen, maar de kennisopzoeking kon ze niet betrouwbaar aan vergelijkbare opdrachten koppelen.
- Binnenunit-aantallen uit boninstructies zoals `Single split - 1 - ...` werden niet uit de opdrachttekst afgeleid.
- De bestaande magazijnrecords bevatten een lijst beschikbare materialen, maar de planner controleerde die lijst niet tegen de opdrachtmaterialen.
- Technische gegevens uit Bonnen(2).csv noemen zowel `CINF…ODU`/`CINF…IDU` als `2P/3P/4P/5P-CINF-MS…`. De 2P-buitenunit ondersteunt twee binnenunits. CSV-modelcodes zijn als brongegevens bruikbaar; niet-bevestigde productspecificaties blijven ter controle gemarkeerd.

### Oplossingen in de lokale broncode

- Codex CLI wordt alleen gestart wanneer een opdracht foto's of documenten heeft. Opdrachten zonder media gebruiken de bestaande kennis en deterministische regels zonder AI-call.
- Een vaste ploeg moet een expliciete geschikte ploegleider en geschikte leden hebben. Voorraad die als beschikbaarheidslijst is geregistreerd, wordt ook tegen de gevraagde materialen gecontroleerd.
- Voorstellen koppelen de gekozen vaste ploeg aan de kalenderafspraak. Testorders met `SIM-` krijgen in de afspraak de markering `TESTVOORSTEL`.
- De planner leidt het aantal binnenunits af uit split-instructies en IDU-regels.
- Model- en installatietypekennis wordt aan de bijbehorende productcode of het installatietype gekoppeld. Hergebruik wordt als echte lokale-kennisgebeurtenis vastgelegd en het gebruiksaantal verhoogd.
- Een gevalideerd antwoord op een model- of installatietypevraag wordt opgeslagen en op overeenkomstige open vragen met dezelfde sleutel toegepast.
- Vier scheduler-tests dekken unit-aantallen uit instructies, kennishergebruik, teamcompetenties en voorraadbeschikbaarheid.

### Grenzen en vervolg

- Materiaalbeschikbaarheid is nu een lijst met namen/codes, zonder aantallen of automatische voorraadvermindering. Kwantitatieve voorraad vereist een afzonderlijk productbesluit en mogelijk databasewerk.
- De reisduur is een deterministische schatting op basis van Belgische postcodezones; er is geen route-service aangesloten.
- De huidige planner is de TypeScript constraint solver; OR-Tools is niet geïmplementeerd.
- De Codex CLI-serverconfiguratie blijft bewust ongewijzigd. Voor media-analyse is een geldige, door FavorCool goedgekeurde AI-configuratie nodig.
- **Productvereiste voor later:** iedere nieuw geregistreerde gebruiker krijgt toegang tot een eigen geïsoleerd demobedrijf met herkenbare fictieve gegevens. Dit is geen onderdeel van deze FavorCool-oplevering en blokkeert die niet.


### Kalenderweekweergave en producthistoriek — 28 november 2026

- De overgang van de Vis Timeline naar de weekweergave veroorzaakte een browserfout: `groupTemplate` kreeg tijdens het vernietigen van de timeline tijdelijk `null`. De renderer retourneert nu veilig een lege container. De weekgrid begrenst daarnaast de horizontale overflow en toont de weekperiode.
- De twee nieuwe CSV-bronnen zijn tenant-gescheiden verwerkt voor FavorCool: 399 toestelprofielen toegevoegd; 22 bestaande profielen behouden. Catalogusprofielen blijven `te_controleren`; onbekende duur, capaciteit, competenties en technische vereisten zijn leeg gelaten.
- De 764 waargenomen buitenunit/binnenunit-combinaties zijn opgenomen in 421 modelgebonden kennisregels, met expliciete status als historische, onbevestigde waarneming. Ze zijn geen bevestigde compatibiliteitsregels. Bij plannergebruik kunnen ze als lokale kennis worden hergebruikt en geteld.
- Alleen `devices`, `knowledge_items`, importhistoriek en activiteitslog zijn gewijzigd. Geen opdrachten, afspraken, klantcontacten, bestellingen of AI-aanroepen.

### WhatsApp-proefdossier en echte media-analyse — 28 november 2026

- Proefdossier `SIM-OFF2524853` (FavorCool) geselecteerd. De 12 foto's uit `Downloads/afbeeldingen_complex_dossier.zip` zijn als werffoto's aan die bestaande testopdracht gekoppeld.
- Eerste fotoanalyse faalde werkelijk: de server wees `CODEX_HOME` naar een ontbrekende map. Na controle van de bestaande serverconfiguratie is multimodale analyse via de geconfigureerde OpenAI Responses API toegevoegd; er is geen Gemini gebruikt.
- De analyse draaide met alle 12 foto's en gaf HTTP 200 terug met `sourceType=openai_api`. De echte analyse is in FavorCool opgeslagen en maakte vier open AI-vragen aan over montageplaatsen, duur/datum, hoogtewerk en ploeggrootte. Deze antwoorden zijn nog niet ingevuld.
- De WhatsApp-testopdrachtlijst was begrensd op 100 rijen en liet het gekozen dossier daardoor niet zien. De limiet is verhoogd; de echte opdracht is nu selecteerbaar.
- De planning bij een gekozen tijdslot vraagt expliciet om klantakkoord. Alleen een expliciete bevestiging voert een hercontrole uit en bevestigt de afspraak; een datumvoorkeur alleen is geen akkoord.
- Gevalideerd met `npm run lint`, 20 tests en `npm run build`. De bestaande `optigrid.service` is bijgewerkt; HTTP 200 gecontroleerd. Geen schemawijziging of nieuwe infrastructuur.
- WhatsApp is nog niet gekoppeld en er is geen WhatsApp-bericht verstuurd. QR-start wacht op actiebevestiging; externe communicatie blijft uit tot de gebruiker de echte test start.

### Open punten

- Baileys gebruikt het onofficiële WhatsApp Web-protocol; accountblokkering blijft mogelijk. De sessie wordt buiten de repository opgeslagen met beperkte bestandsrechten.
- De klant moet nog antwoorden op de vier AI-vragen voordat de opdracht technisch compleet is en de planningsconversatie verder kan.

### WhatsApp-informatiefase en sessieherstel — 28 november 2026

- De WhatsApp-startflow probeerde eerst echte datums te berekenen terwijl het geselecteerde proefdossier nog open technische AI-vragen had. De flow vraagt nu de bestaande, opgeslagen vragen één voor één aan de klant, bewaart antwoorden op de AI-vraag/opdracht en vraagt een expliciete schatting wanneer een antwoord op een duurvraag geen duur bevat. Pas als alle open vragen beantwoord zijn, roept hij de bestaande scheduler aan voor drie werkelijk beschikbare testslots.
- Tijdens een ontbrekende-informatie-fase kan een technische klantvraag via Codex en gevalideerde lokale kennis worden afgehandeld zonder de open installatievraag als beantwoord te markeren. De UI toont die fase en laat hervatten na handmatige overname toe.
- Een WhatsApp `loggedOut`-status liet Baileys ongeldige opgeslagen sleutels opnieuw proberen, waardoor geen verse QR verscheen. Alleen na de expliciete loggedOut-status ruimt een nieuwe, door de gebruiker gestarte koppeling die onbruikbare sessie op en vraagt een nieuwe QR.
- De wijziging is uitgerold naar de bestaande `optigrid.service`; de live site en lokale endpoint antwoordden HTTP 200. `npm run lint`, `npm run build` en alle 20 bestaande tests slagen.
- Er is geen klantbericht verzonden en geen afspraak gereserveerd of bevestigd. De vernieuwde QR is zichtbaar; de plannertelefoon moet die nog scannen voordat een echte conversatietest verder kan.

### Testvoortgang na QR-herstel — 28 november 2026

- De plannertelefoon is gekoppeld als +32 456 20 73 54. Baileys gaf na QR-scan eerst de verwachte 515-restart; een herstart met de opgeslagen, geldige inloggegevens bracht de status op `connected`.
- De echte testconversatie is gestart op `SIM-OFF2524853`. Het eerste uitgaande WhatsApp-bericht is via de allowlist naar het klanttestnummer verzonden en persistent opgeslagen in `job_communications`: OptiGrid vraagt hoeveel minuten de installatie duurt.
- Er zijn nog geen tijdsloten berekend of gereserveerd: OptiGrid wacht op het klantantwoord. Automatische herstart bij Baileys-code 515 blijft een verbeterpunt; deze keer is de herverbinding handmatig via de bestaande Connect-knop uitgevoerd.

### Correctie adviseursinschatting en werkelijke planningstijden — 28 november 2026

- De klant hoeft de installatieduur niet te bepalen. De duur komt uit de offerte/adviseurinschatting en blijft een interne planningswaarde. Voor het proefdossier geldt op verzoek van de gebruiker voorlopig circa 60 minuten per binnenunit (2 binnenunits = circa 120 minuten); dit is geen gemeten historische norm.
- De FavorCool-bronnen zijn gecontroleerd: `Bonnen(2).csv` bevat geen begin-/eindtijden of duurveld. `Installatieplanning 2025 - 2026.xlsx` telt 5.802 gewerkte ploegdagen met een gemiddelde van 2,57 binnenunits per ploegdag (mediaan 2; middelste helft 2–3). Dat is dagcapaciteit over gemengde opdrachten en levert geen duur per installatie op. Geïmporteerde product- en kennisrecords hebben geen historische montageduur.
- Externe richtlijnen bevestigen dat de duur sterk afhangt van leidingtrajecten, condensafvoer, voeding, toegang en complexiteit. LG noemt 5–8 uur voor een typische single-zone wandunit onder standaardomstandigheden; Nesta noemt voor een 2-kops multisplit minder dan een dag, met grote variatie. Deze benchmarks zijn geen FavorCool-metingen en vervangen de adviseursinschatting niet.
- De klant kreeg een correctiebericht dat de duur intern wordt ingeschat, gevolgd door drie werkelijk door de scheduler beschikbaar bevonden tijdsloten van telkens 120 minuten. Die slots staan als tijdelijke reserveringen op 30 november, 2 december en 3 december 2026. Geen slot is bevestigd; de communicatiehistoriek toont nog geen inkomend antwoord.
- De eerdere dubbele ploeggroottevraag is gearchiveerd; de geldige voorkeur van twee techniekers blijft staan. De twee binnenunits en interne richtduur van 120 minuten zijn op de opdracht opgeslagen.
- Bronnen voor de externe vergelijking: [LG installatieduur](https://www.lg.com/global/business/insights/hvac/blog/ac-installation-time/), [Nesta air-to-air rapport](https://media.nesta.org.uk/documents/Air_to_air_report__findings_and_learnings.pdf), [UK Space Cooling Market Landscape Update](https://assets.publishing.service.gov.uk/media/6aabbc0f2f29b3888481860a/uk-space-cooling-market-landscape-update-report.pdf).

### Planningshorizon verlengd — 28 november 2026

- De scheduler zocht uitsluitend 14 kalenderdagen vooruit en rapporteerde dit onjuist als 14 werkdagen. De beschikbaarheidszoektocht gebruikt nu standaard 180 kalenderdagen vooruit; de bestaande bedrijfsregel `planning_horizon_days` kan de waarde instellen (begrensd op 1–366 dagen).
- Kandidaatdatums blijven gecontroleerd tegen werktijden, verlof, bestaande afspraken, teamcompetenties en de regel tegen dubbele boekingen. De run toont de gebruikte horizon en het aantal onderzochte datums.
- Scheduler-test toegevoegd voor een ploeg die de eerste 24 dagen niet beschikbaar is; het voorstel wordt daarna gevonden. `npm run lint`, 22 tests en `npm run build` slagen. Alleen de bestaande servercode wordt uitgerold; geen database-, plannings- of WhatsApp-testrecords gewijzigd.

### Proefbon WB2629185 — 28 november 2026

- Er is een geïsoleerde FavorCool-testkopie `SIM-WB2629185` aangemaakt. De klantnaam is vervangen door `Klant 9185`; telefoonnummer, e-mail en echt straatadres ontbreken. De bronbon is niet gewijzigd.
- Zes unieke, van de oorspronkelijke achternaam ontdane foto’s zijn toegevoegd. Een zevende download was byte-identiek aan een andere en is niet dubbel opgeslagen. De huidige testfase bevat de woonkamer en twee slaapkamers; de bureau-unit is uitgesteld tot de renovatie in 2028.
- De bestaande OpenAI API heeft de foto’s daadwerkelijk geanalyseerd (`source_type=openai_api`, niet uit cache). De interne voorlopige duur is 180 minuten op basis van 3 binnenunits × 60 minuten; dit is geen gemeten historische montageduur.
- De analyse leverde drie nog open technische vragen op: leidinglengten/hoogteverschillen, bevestiging van elektra en zekering, en keuze/positie van goot en condensafvoer. Deze gegevens zijn niet uit de foto’s af te leiden en worden niet verzonnen.
- De testregel voor maximaal aantal binnenunits is aangepast van 2 naar 4, passend bij het te testen 4MXM80A-systeem. De kennisbank bevat een bronverwijzing naar Daikin; exacte combinatiegeschiktheid blijft te controleren.
- Een bug verhinderde kandidaatselectie doordat niet-gevalideerde AI-competentiesuggesties meteen als harde eisen golden. De lokale fix bewaart AI-voorstellen apart en gebruikt ze pas als harde uitsluiting na expertvalidatie. Scheduler-tests zijn toegevoegd en lokaal gevalideerd (lint, 23 tests en build). Commit 2dc01ca is naar GitHub gepusht en uitgerold naar de bestaande optigrid.service; de service is actief, /api/health geeft 200 en de WhatsApp-verbinding met het toegestane plannernummer is hersteld.
- Er zijn nog geen planningsvoorstellen opgeslagen voor deze testkopie. De drie onopgeloste technische vragen moeten eerst worden afgehandeld; er is geen klantbericht verzonden en geen kalenderafspraak bevestigd.

### Multi-split competenties in techniekermenu — 28 november 2026

- Het techniekermenu heeft aanvinkbare competenties voor Multi-split montage algemeen, capaciteit tot 2/3/4 binnenunits, multisplit-inbedrijfstelling en vacumeren/druk- en lektest. De opties worden samen met overige competenties in hetzelfde techniekerprofiel opgeslagen.
- De planner vergelijkt een expliciete unitcapaciteit met het aantal binnenunits op de opdracht. Een profiel met `Multi-split montage tot 2 binnenunits` wordt daardoor uitgesloten bij drie units, ook wanneer de algemene Multi-split-tag aanwezig is.
- Aan 15 bestaande, expliciet fictieve FavorCool-testtechniekers zijn capaciteiten van 2, 3 of 4 binnenunits toegevoegd; drie senior testprofielen kregen ook de twee afwerkingsskills. Alle profielen blijven `te_controleren` en hun notities blijven aangeven dat het om niet-bevestigde testdata gaat.
- Een scheduler-test controleert dat een 2-unit capaciteit niet voldoet aan een 3-unit opdracht en dat een 3-unit capaciteit wel voldoet.
- De update is gepubliceerd in commit `0cce444` op `master` en uitgerold naar de bestaande `optigrid.service`; de productiepagina toont de zes multisplit-checkboxes. De WhatsApp-testverbinding is na de serverherstart opnieuw verbonden met het toegestane plannernummer.

### Planningshorizon versus kalenderdekking — 28 november 2026

- De melding over `14 werkdagen` kwam uit een opgeslagen run van vóór de 180-dagen-update. Een nieuwe echte OptiGrid-run (`run_576435b0fa0c`) controleerde 180 kalenderdagen, van 30 november 2026 t/m 27 mei 2027.
- Die run vond op basis van de huidige FavorCool-kalender een eerste testslot op 14 december. De database bevatte op dat moment afspraken slechts t/m 12 december, terwijl de gebruiker aangeeft dat er al tot maart wordt gepland. Het slot was dus niet betrouwbaar ten opzichte van de volledige bedrijfsagenda.
- Het door die run aangemaakte `TESTVOORSTEL` is uit de kalender verwijderd; de testopdracht staat weer ongepland. Er is geen klantcommunicatie geweest en geen echte afspraak geboekt.
- De twee `AGENDA-BESCHIKBAARHEDEN SERVICE TECHNIEKERS`-werkboeken bevatten roostergegevens tot december 2026. `Installatieplanning 2027.xlsx` bevat teamplanning door maart/april 2027. De 50 bestaande OptiGrid-techniekers zijn expliciet fictieve profielen; hun namen/teamindeling komen niet overeen met de echte namen en ploegindeling in de planningsbestanden.
- Blokker: de toekomstige roosterbron kan niet betrouwbaar aan de huidige technieker-ID's worden gekoppeld zonder de keuze om echte rooster-/teamgegevens in FavorCool te importeren of de fictieve testroster te blijven gebruiken met een expliciete startdatum vanaf maart. Er zijn geen willekeurige bezettingen toegevoegd.
- De verouderde exception `exc_3fe9002f00db` is opgelost met een notitie die de 180-dagen-run en ontbrekende kalenderdekking tot maart vastlegt; de opdracht staat ongepland totdat de roosterbron correct is aangesloten.

### Visuele Jorgo-test — 28 november 2026

- `npm run lint`, `npm test` en `npm run build` zijn uitgevoerd: alle geslaagd; de testsuite bevat 25 passerende tests.
- Na codewijziging `77da52e` is een productie-browserrun gestart voor `SIM-OFF2521755` met expliciete startdatum 1 maart 2027 en simulatie-/testmarkering. Run `run_3edeabe58049` is voltooid: de actieve engine doorzocht 180 kalenderdagen (1 maart t/m 27 augustus), evalueerde 50 techniekers (34 geschikt, 16 uitgesloten), vormde 25 ploegcombinaties en sloeg één onbevestigd `TESTVOORSTEL` op 1 maart 08:00–14:00 op. De AI was niet nodig: zeven lokale kennisregels werden toegepast, zonder fotoanalyse of externe AI-call.

### Fotoantwoord-hergebruik en WhatsApp-datumkeuze — 28 november 2026

- Een eerder expertantwoord op dezelfde fotoreeks wordt hergebruikt wanneer zowel de exacte set fotohashes als de genormaliseerde vraag overeenkomen binnen hetzelfde bedrijf. Andere fotoreeksen of vragen krijgen geen antwoord uit deze cache. Alleen antwoorden die expliciet via AI Vragen zijn gevalideerd worden opgeslagen.
- Model- en installatietypevragen krijgen nu waar eenduidig een canonieke product-/type-referentie, zodat de bestaande kennisbank de regels daadwerkelijk kan terugvinden.
- Een FavorCool-testplannerun start na een voorstel automatisch de bestaande WhatsApp-datumflow, uitsluitend naar het ingestelde testnummer. Werkelijk beschikbare momenten worden tijdelijk gereserveerd; definitieve bevestiging wacht op expliciet klantakkoord. Niet-verbonden WhatsApp levert een zichtbare geblokkeerde rungebeurtenis op.
- De WhatsApp-pagina toont communicatievoortgang, feitelijke tijdslotkaarten, klantkeuze en bevestigingsstatus; een handmatige start vraagt eerst expliciete goedkeuring.
- **Productvereiste voor later:** vervang het vaste klanttestnummer door een configureerbare, geverifieerde klantbestemming en geschikte toestemmings-/communicatie-instellingen. Voor vandaag gaan tests uitsluitend naar het reeds ingestelde eigen nummer.
- OptiGrid Live toont de echte run-events, kandidaatredenen en de afspraak als `Simulatie (voorstel)`; de status is `voorstel`, niet bevestigd. Er is geen klantbericht verzonden.
- Screenshotsmap: `Downloads/OptiGrid_Jorgo_Visual_Test_2026-11-28/OptiGrid-Live-SIM-OFF2521755.png`.
- Beperking voor de demo: de testroster is fictief en de OptiGrid-kalender bevat geen externe FavorCool-reserveringen na 12 december. De run gebruikt daarom expliciet de startdatum 1 maart en test de optimizer met de huidige testkalender; hij bewijst nog geen echte medewerkersbeschikbaarheid in maart.
