# Integratievisie Nova Connect

**Interne strategie; geen formeel partnerschap of goedgekeurde integratie**

## Positionering

Nova Connect wordt in de interne projectanalyse beschreven als beoogde centrale digitale werkplek en platform voor groepsbrede identiteiten, rechten, modules, data en integraties. OptiGrid kan daarin een gespecialiseerde HVAC-planningsapplicatie of module zijn. Het lost een dieper operationeel planningsvraagstuk op en hoort geen concurrerend groepsportaal, HR-platform of generieke ERP te worden.

Een aansluiting kan wederzijds waardevol zijn: Nova Connect kan later centrale toegang en goedgekeurde gegevenscontracten bieden; OptiGrid brengt een concreet domeinproces, planner, uitzonderingen en operationele UI mee. Dit is een voorstel voor samenwerking, geen toezegging dat OptiGrid gekozen of geaccepteerd is.

## Wat de bron wel en niet zegt

De PDF is een interne ClickUp-projectanalyse met peildatum 26 november 2026, 13 pagina's. Zij stelt dat Nova's strategische/functionele richting beschreven is, terwijl technische fundamenten grotendeels analyse/voorbereiding zijn. .NET is in de platformkern opgenomen; Azure, Entra ID en Azure API Management zijn voorgesteld, terwijl dataplatform, databases, module-runtime en synchronisatiekeuzes open blijven. Modulebeheer en SDK staan in backlog/niet aangetroffen. De analyse is geen codeaudit en zegt niet dat Nova productie-klaar is.

De bron noemt een mogelijke Bronze/Silver/Gold-datalaag. Lezen is bedoeld via gecontroleerde Silver/Gold-toegang; wijzigingen horen via de bevoegde bron-API te lopen in plaats van rechtstreeks in de datalaag te schrijven. Geen synchronisatieoptie is in die analyse als gekozen aangetoond. Een geschatte batchvertraging van 15–30 minuten is een bespreking, geen SLA.

## Integratieprincipes

1. Houd OptiGrid zelfstandig bruikbaar en testbaar; Nova-afhankelijkheid is optioneel.
2. Behoud de bestaande TypeScript/React/Express/MySQL-stack totdat een formele architectuurbeslissing anders bepaalt.
3. Gebruik versieerbare API-contracten, expliciete scopes en adapters; geen databasekoppeling met gedeelde brede credentials.
4. Laat tenant en bevoegdheden server-side valideren, ook als identiteit later via Entra wordt aangeleverd.
5. Gebruik alleen goedgekeurde kennis en datasets. Een vertraagde datareplica is geen bewijs van actuele capaciteit.
6. Laat operationele mutaties via de eigenaar van het bronsysteem lopen, met goedkeuring, idempotentie, audit en foutafhandeling.
7. Behandel MCP als gecontroleerde tool-exposure boven dezelfde autorisatie- en validatieregels, nooit als bypass.
8. Maak geen nieuwe Nova-infrastructuur en voer geen migratie uit als onderdeel van deze visie.

## Aansluitroute

```mermaid
flowchart LR
  Identity[Toekomstige Nova identiteit] -. OIDC/Entra contract .-> Gateway[Goedgekeurde API-gateway]
  NovaData[Silver/Gold, indien beschikbaar] -. geautoriseerde lees-API .-> Adapter[OptiGrid data-adapter]
  Adapter --> Canonical[OptiGrid canoniek planningsmodel]
  Canonical --> Planner[Regels en planner]
  Planner --> Audit[OptiGrid beslis- en actieaudit]
  Planner -. goedgekeurde mutatie .-> SourceAPI[Bevoegde bronsysteem-API]
  MCP[MCP-gateway, indien goedgekeurd] -. expliciete scopes .-> Gateway
```

## Technisch voorbereid tegenover toekomstig

| Onderwerp | Vandaag aangetoond | Nog afhankelijk van afspraak/ontwikkeling |
|---|---|---|
| REST/API | OptiGrid heeft interne Express-API-routes. | Nova OpenAPI-contract, gatewayregistratie, auth/scopes, version policy en support-SLA. |
| Identity | De app heeft eigen account/session- en tenant-scope code. | Entra/OIDC SSO, groepsclaims, rolmapping en centrale lifecycle. |
| Tenantmodel | `companies`/`company_id` en scoped querypatronen in OptiGrid. | Gedeelde Nova tenant-ID's, cross-tenant assurance en gecertificeerde negatieve tests. |
| Data | MySQL-schema en adapterpatronen bestaan. | Bronze/Silver/Gold-contract, domeinmasterbronnen, syncfrequentie, tombstones, consent/rechten en writeback. |
| Modulemanifest/SDK | Niet aangetoond. | Nova modulemanifest, lifecycle API, runtime, compatibiliteit en installatie/verwijdering. |
| MCP | Geen OptiGrid MCP-server of Nova registry aangetoond. | Tool catalogus, delegated auth, logging, approval semantics en threat model. |
| Centrale audit/AI-governance | OptiGrid heeft lokale activiteits-/AI-logging. | Groepsbrede eventstandaard, modelbeleid, centrale kosten/retentie en gedeeld toegangsbeheer. |
| Deployment | Huidige serverapp bestaat. | Goedgekeurde omgevingen, pipeline, hosting, support, release, rollback en service-eigenaarschap. |

## Geen rechtstreekse datalaagmutaties

Een latere integratie zou bron per domein vastleggen: orders/offertes, klanten, producten, voorraden, medewerkersbeschikbaarheid en afspraken kunnen verschillende eigenaars hebben. Alleen een gecontroleerde API met actuele versie, bevoegdheid en transactiesemantiek mag operationele wijzigingen doen. Als actuele beschikbaarheid niet transactioneel kan worden herbevestigd, mag OptiGrid geen definitieve boeking beloven.

## Vertrouwelijkheid

De bronanalyse is intern vertrouwelijk. De documentatie-interface hoort achter applicatie-authenticatie te blijven. Publiceer de PDF, bronlinks, namen, meetingdetails, interne roadmap of niet-openbare groepsinformatie niet publiek. De strategie abstraheert de interne bron en bevat geen klantdossiers of credentials.

## Bron

`Nova_Connect_ClickUp_Projectanalyse.pdf`, peildatum 26 november 2026, p. 1–13; masterplan v1.3 §0D.1–0D.9. De PDF bevat geen broncodeverificatie en de genoemde architectuurkeuzes zijn niet allemaal formeel vastgesteld.
