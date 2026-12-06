# OptiGrid AI Planner — definitieve schermindeling

**Status:** goedgekeurde ontwerpbeslissing; dit document beschrijft de beoogde gebruikersinterface en is geen bewijs dat alle onderdelen al operationeel zijn.

## Doel

OptiGrid gebruikt één universele AI Planner als centrale werkplek voor adviseurs, planners en uitvoering. De gebruiker volgt dossierverwerking en beschikbare planning gelijktijdig. Er komen geen aparte planner-dashboards of tabbladen om tussen de essentiële onderdelen te wisselen.

## Schermopstellingen

| Aantal monitoren | Links | Midden | Rechts |
| --- | --- | --- | --- |
| 3 | Optioneel compact Kanbanbord met alle opdrachten | Centrale AI Planner met actieve opdracht, agents, controles en tijdlijn | Permanente live weekplanning, in Excel-achtige vorm |
| 2 | Centrale AI Planner met geïntegreerd compact opdrachtenregister en Kanbanoverzicht | — | Permanente live weekplanning, in Excel-achtige vorm |
| 1 | Dezelfde centrale AI Planner, met compacte geïntegreerde panelen en responsieve indeling | — | Planning blijft onderdeel van dezelfde werkplek |

De meegeleverde [layoutreferentie](assets/planner-screens.svg) toont de twee-monitoropstelling. De derde monitor voegt links het optionele Kanbanoverzicht toe. De planner en weekplanning behouden hun plaats en gedeelde gegevensstatus.

## Verwerkingsregels

- De werkplek ondersteunt minimaal 60 opdrachten in de wachtrij en kan naar grotere volumes schalen.
- Agents verwerken opdrachten één voor één.
- Een dossier dat wacht op informatie of een klantkeuze parkeert afzonderlijk; het houdt de overige opdrachten niet tegen.
- Alle monitoren tonen dezelfde opdrachtstatus en dezelfde planningsgegevens.
- De weekplanning blijft zichtbaar naast de actieve verwerking.
- De workflow past zich aan het opdrachtsoort en de betrokken afdeling aan.
- De interface legt in begrijpelijk Nederlands uit wat er gebeurt, waarom het gebeurt, wat gecontroleerd is en wat het resultaat betekent.

## Transparantie en veiligheid

- Statussen, animaties en resultaten in de operationele versie moeten uit echte backendgebeurtenissen komen.
- Toon geen fictieve technieker, beschikbaarheid, capaciteit, tijdslot of planningsresultaat als operationeel feit.
- Ontbrekende brongegevens worden zichtbaar gemaakt en leiden niet tot verzonnen aannames.
- Leg de werkelijk gebruikte planningsengine en de controles per voorstel uit.
- Klantcommunicatie wordt niet automatisch verstuurd tijdens tests.
- Een visueel prototype mag synthetische gegevens gebruiken als elk scherm en elk resultaat dit duidelijk als fictief prototype markeert.

## Ontwerpacceptatie

- [ ] De 1-, 2- en 3-monitorindeling is in dezelfde Planner beschikbaar.
- [ ] Geen afzonderlijke dashboards of tabbladen zijn nodig om de essentiële planneronderdelen te volgen.
- [ ] Minimaal 60 opdrachten zijn compact navigeerbaar via zoeken, filters en statusoverzicht.
- [ ] Actieve agentuitvoering, controles, reden van wachten en dossierhistoriek zijn zichtbaar.
- [ ] De permanente weekplanning toont ploeg, dag, tijdslot en beschikbaarheidsstatus op basis van echte gegevens zodra de backend is aangesloten.
- [ ] Een wachtend dossier blokkeert geen andere opdracht.
- [ ] Prototypegegevens zijn herkenbaar fictief en kunnen niet worden verward met live resultaten.

## Relatie met implementatie

Dit besluit is de visuele referentie voor de afzonderlijke frontendintegratie. Het document zelf realiseert geen backendkoppelingen, plannerlogica, agenda-integratie of klantcommunicatie. Die onderdelen moeten apart worden geïmplementeerd, getest en aantoonbaar op echte gegevens werken.
