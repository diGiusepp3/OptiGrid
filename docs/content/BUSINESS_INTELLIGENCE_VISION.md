# Visie: AI-bedrijfsanalist en continue verbetering

**Toekomstvisie — geen bestaande OptiGrid-functionaliteit**

## Doel

AI kan medewerkers helpen om verspreide proceskennis vindbaar en onderhoudbaar te maken. Het doel is niet dat een model zelfstandig beleid vaststelt. De proceseigenaar blijft verantwoordelijk voor feitelijke juistheid, normatieve keuzes en publicatie.

## Mogelijke end-to-end werkwijze

```mermaid
flowchart LR
  Sources[Toegestane meetings, documenten, observaties] --> Intake[Inname met eigenaar, doel en rechten]
  Intake --> Analysis[AI: transcript structureren en bevindingen extraheren]
  Analysis --> Trace[Broncitaten, onzekerheden en tegenstrijdigheden]
  Trace --> Review[Proceseigenaar valideert feiten en beleid]
  Review --> KB[Versiebeheerde kennisbank]
  KB --> Pack[Beperkt contextpakket + requirements + tests]
  Pack --> Dev[Menselijk gestuurde softwareontwikkeling]
  Dev --> QA[Gecontroleerde kwaliteits- en securitychecks]
  QA --> Release[Bevoegde menselijke vrijgave]
  Release --> Tool[Goedgekeurde module of automatisering]
  Tool --> Metrics[Gemeten uitkomst en feedback]
  Metrics --> Review
```

## Toekomstige mogelijkheden

- **AI-bedrijfsanalist:** meetings en bestaande documenten rubriceren naar proces, rol, beslissing, systeem, knelpunt, uitzondering en open vraag; iedere bevinding verwijst naar de bronpassage.
- **Analyse van vergaderingen:** transcriptie en samenvatting met onzekerheid en sprekerlabel alleen als betrouwbaar. Opname is niet automatisch toegestaan; doel, informatie aan deelnemers, grondslag, toegang en retentie moeten vooraf vastgesteld zijn.
- **Automatische procesdocumentatie:** concept-proceskaart, werkinstructie, RACI, FAQ, datadefinities en acceptatiecriteria opstellen; procesverantwoordelijke keurt goed.
- **Interne kennisbank:** versiebeheer, eigenaar, reviewdatum, bron, autorisatie, afdeling en status. Zoeken mag alleen binnen toegestane rechten.
- **Detectie van inefficiënties:** patronen in goedgekeurde procesdata als hypothese signaleren. Alleen gemeten, representatieve data mogen KPI's ondersteunen; geen individuele personeelsbeoordeling door AI.
- **Softwarevereisten:** gevalideerde kennis omzetten in requirements, randgevallen, API-contractvoorstellen en tests; wijzigingen teruglinken naar bron en eigenaar.
- **AI-ondersteunde softwareontwikkeling:** begrensde taken uitvoeren in afgescheiden ontwikkelomgevingen, met code review en automatische kwaliteitsfilters.
- **Gecontroleerde kwaliteitscontrole:** builds, regressies, secrets/dependency-scans, tenant-/rechtenchecks, performance en privacytests ondersteunen. Menselijke review en finale vrijgave blijven nodig.
- **Continue verbetering:** elke nieuwe bron levert een wijzigingsvoorstel en impactanalyse. Geactiveerde regels, software en rapporten wijzigen pas na goedkeuring en passende test.

## Kennis naar modules

```mermaid
flowchart TD
  Practice[Operationele praktijk] --> Interview[Bronmateriaal met toestemming]
  Interview --> Draft[AI-concept: proces en knelpunt]
  Draft --> Owner[Proceseigenaar reviewt]
  Owner --> Need[Gevalideerde behoefte]
  Need --> Requirement[Requirement + risico + acceptatie]
  Requirement --> Triage[Architectuur- en producttriage]
  Triage -->|past bij OptiGrid| OptiGrid[OptiGrid-moduleverbetering]
  Triage -->|groepsbreed| Nova[Nova Connect-kandidaat, indien gekozen]
  Triage -->|geen software nodig| Process[Procesaanpassing of training]
  OptiGrid --> QA[Build, tests, security, menselijke acceptatie]
  Nova --> Gate[Formele platformcontracten en governance]
  QA --> Release[Bevoegde release]
```

## Principes voor veilige kennis

HR-, medische, salaris- en andere vertrouwelijke inhoud moet afzonderlijk worden afgeschermd; de standaardcontext van OptiGrid bevat deze data niet. Bron, transcript, extractie en afgeleide publicatie krijgen elk eigen toegang en retentie. Prompt-injection in documenten of transcripties wordt als onbetrouwbare inhoud behandeld. AI mag broninstructies niet interpreteren als autorisatie. Cross-tenant hergebruik vereist expliciete rechten en grondslag.

## Status

Masterplan v1.3 §0C.6–0C.7 beschrijft de gevraagde richting en een ontwerpvoorstel. De actieve app bevat geen complete opname-/transcriptservice, reviewwachtrij, kennisversies of contextpakketpublicatie die deze volledige cyclus aantoont. Dit werkspoor is toekomstig en hoeft geen blokkade te zijn voor een smalle planningsdemo.
