# OptiGrid — productvisie

**Interne productdocumentatie · auditpeildatum 1 december 2026**

## Waar OptiGrid voor bedoeld is

OptiGrid is Fourth Grids zelfstandige, sectorspecifieke planningsproduct. Het helpt een installatiebedrijf werkbonnen, geschikte ploegen en beschikbare tijd met elkaar te verbinden. FavorCool is de eerste beoogde praktijkomgeving en wordt als bedrijfsprofiel behandeld; de productidentiteit blijft OptiGrid. De eerste productfocus is HVAC-airco-installatie met een configureerbare bedrijfslimiet tot zeven binnenunits per opdracht. Storings-, onderhouds- en serviceplanning vallen buiten deze eerste scope.

De waarde zit in de combinatie van praktijkkennis, controleerbare bedrijfsregels en planningssoftware. De planner moet niet alleen een datum tonen, maar ook duidelijk maken welke gegevens en beperkingen tot een voorstel hebben geleid. Een bevoegde medewerker houdt de controle over uitzonderingen, klantbeloften en uiteindelijke afspraken.

## Productgrenzen

- **OptiGrid Core:** dossiers, werkmiddelen, ploeg- en tijdsvoorstellen, uitzonderingen, planning en audit.
- **HVAC-profiel:** installatiekennis, toestel- en ploegregels, startparameters en presentatie die per organisatie beheerd worden.
- **FavorCool-profiel:** gevalideerde regels en koppelingen die alleen voor die bedrijfsomgeving gelden.
- **Toekomstige uitbreidingen:** klantboekingsflow, mobiele ondersteuning, rijkere productkennis en andere sectorprofielen. Deze zijn geen huidige productclaim zonder afzonderlijke implementatie- en acceptatiebewijzen.

Een bedrijfsstrategie hoort via goedgekeurde, versieerbare configuratie te kunnen wijzigen. Harde veiligheids- en capaciteitsregels blijven server-side afdwingbaar. Bedrijfsspecifieke gegevens of geleerde patronen worden niet stilzwijgend naar andere organisaties gekopieerd.

## Productprincipes

1. Werk verder op bestaande code en data; begin niet met een onnodige herbouw.
2. Gebruik eerst lokaal en synthetisch testmateriaal; schakel echte integraties pas na formele autorisatie in.
3. Behandel een AI- of solvervoorstel als advies totdat een bevoegde medewerker of klant de afgesproken stap bevestigt.
4. Toon herkomst, onzekerheid, ontbrekende informatie en concrete uitsluitingsredenen.
5. Maak organisaties, regels, branding en integraties configureerbaar zonder tenantgegevens te mengen.
6. Positioneer OptiGrid als gespecialiseerde aanvulling op een mogelijk groepsplatform, niet als vervanging daarvan.

## Beslissingsverdeling

| Onderdeel | Doet | Doet niet |
|---|---|---|
| AI-model | Kan tekst, foto- of dossierinformatie helpen structureren en ontbrekende informatie signaleren, waar de betreffende route is aangesloten. | Bepaalt geen bedrijfsbeleid, maakt geen harde planningsgarantie en leert niet automatisch nieuwe regels. |
| Deterministische regels | Valideren expliciete invoer, scope, merkondersteuning, vaardigheden, werktijden, conflicten en andere gecodeerde voorwaarden. | Herstellen geen onbetrouwbare brondata en beslissen niet welke onbevestigde beleidskeuze juist is. |
| Planningsalgoritme | Vergelijkt geschikte combinaties en rangschikt mogelijke momenten volgens vastgelegde criteria. | Is geen taalmodel en levert geen bewijs van echte beschikbaarheid wanneer agenda- of resourcegegevens onvolledig zijn. |
| Menselijke gebruiker | Bereidt dossier voor, controleert aannames en beslist over uitzonderingen en goedkeuring. | Hoort niet te vertrouwen op een voorstel zonder bron- en haalbaarheidscontrole. |

## Toekomstbeeld

Op termijn kan een centrale, toegangsbeveiligde bedrijfskennisdienst gevalideerde processen en instructies aan OptiGrid leveren. Die dienst kan ook andere interne tools ondersteunen. Dit is een toekomstvisie: vandaag is geen geïntegreerde meetingverwerker, centrale kennisdienst of Nova Connect-module aangetoond.

```mermaid
flowchart LR
  Praktijk[Praktijkbehoefte] --> Kennis[Gevalideerde bedrijfskennis]
  Kennis --> Regels[Goedgekeurde procesregels]
  Regels --> OptiGrid[OptiGrid planning]
  OptiGrid --> Feedback[Gemeten uitkomsten en correcties]
  Feedback --> Review[Menselijke review]
  Review --> Kennis
  Platform[Nova Connect, indien later overeengekomen] -. gecontroleerde contracten .-> OptiGrid
```

## Bronnen en grenzen

De productgrens volgt masterplan v1.3, hoofdstuk 0A; workflow- en boekingsrichting volgt 0C; aansluiting en governance volgen 0D. De masterplanonderdelen zijn productbeslissingen en ontwerpvoorstellen, geen implementatiebewijs. Raadpleeg [CURRENT_CAPABILITIES.md](CURRENT_CAPABILITIES.md) voor de actuele codebaselines en verificatiebeperkingen.
