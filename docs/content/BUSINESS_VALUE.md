# Bedrijfswaarde

## Het operationele probleem

Installatieplanning vraagt vaak handmatig werk over meerdere bronnen: werkbonnen en foto's interpreteren, ontbrekende informatie opvolgen, toestel- en ploeggeschiktheid controleren, reistijd en agenda's combineren, uitzonderingen uitleggen en klanten een haalbare datum laten kiezen. Als dezelfde informatie op verschillende plekken staat, ontstaan wachttijd, herwerk en risico op onjuiste toezeggingen.

OptiGrid richt zich op het structureren van die beslissingen en het zichtbaar maken van de redenen. De waarde is pas aangetoond wanneer een planner met representatieve werkbonnen minder handmatig zoekwerk doet zonder meer planningsfouten of klantverwarring te veroorzaken.

## Waarde die we kunnen nastreven

- Eén dossierbeeld met werkbon, relevante foto's, vereisten, status en open vragen.
- Snellere identificatie van ontbrekende of onzekere gegevens.
- Herhaalbare controles van ploegcompetenties, merkondersteuning, capaciteit en conflicten.
- Uitlegbare uitsluitingen en een gerichte uitzonderingslijst voor planners.
- Minder dubbele invoer zodra betrouwbare broncontracten bestaan.
- Betere klantkeuze wanneer de actuele boekingsflow is geïmplementeerd en getest.
- Herbruikbare praktijkkennis voor volgende offertes, planning en medewerkersinstructies.

Dit zijn beoogde opbrengsten, geen gemeten productiviteitsclaims. We publiceren geen besparingspercentage, foutreductie of ROI zolang een baseline, vergelijkbare meetperiode en representatieve testset ontbreken.

## Hoe succes te meten

Begin met een vooraf gedefinieerde vergelijkingsgroep en registreer minimaal: dossiercompleetheid, tijd van ontvangst tot planvoorstel, menselijke behandeltijd, aandeel haalbaar/onplanbaar met reden, correcties na voorstel, dubbele/conflicterende afspraken, herplanningen, klantboekingstijd en foutieve compatibiliteitsuitsluitingen. Leg definities en bron vast; vergelijk alleen gelijksoortige installaties. Splits echte operationele cases en synthetische oefeningen.

```mermaid
flowchart LR
  Invoer[Werkbon, foto, regels] --> Controle[Gegevens- en regelcontrole]
  Controle --> Advies[Planningsadvies]
  Advies --> Mens[Planner beoordeelt]
  Mens --> Klant[Goedgekeurde klantstap]
  Klant --> Uitkomst[Werkelijke afspraak en resultaat]
  Uitkomst --> Meting[Gevalideerde KPI en feedback]
  Meting --> Verbetering[Menselijk beoordeelde procesverbetering]
```

## Praktijk naar product

FavorCool is de eerste beoogde praktijkomgeving waarmee HVAC-processen en aannames kunnen worden gevalideerd. Die praktijkkennis moet worden vertaald naar configureerbare productregels en niet naar vaste FavorCool-defaults voor iedere klant. Mogelijke uitbreiding naar Nova Air, NUOVA en ComfyCool vraagt per organisatie eigen proceseigenaren, databronnen, rechten, configuratie en acceptatie; er is geen formele uitrolbeslissing aangetoond.

## Kosten en eigenaarschap

Kosten bestaan mogelijk uit ontwikkeling en onderhoud, hosting/database, AI-providerverbruik, integratiebeheer, support en operationele kwaliteitscontrole. De code bevat AI-gebruiksregistratie, maar deze audit levert geen actuele totale kosten, prijsmodel of unit economics. Budgetvaluta, eigenaarschap van brondata, IP, licenties, productbeheer en supportafspraken zijn besluiten, geen aannames.

## Bronnen

Productgrenzen: masterplan v1.3 §0A. Meet-/learningprincipes: §0B, §13, §16 en §19. Zie [OPEN_DECISIONS.md](OPEN_DECISIONS.md) voor de beslispunten die een businesscase mogelijk maken.
