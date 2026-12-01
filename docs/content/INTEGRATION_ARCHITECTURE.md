# Integratiearchitectuur

## Ontwerpdoel

OptiGrid behoudt een zelfstandige productkern met domeinlogica en verwisselbare adapters. Integratiecontracten houden de planner onafhankelijk van één identiteit-, cloud-, AI- of bronsysteemplatform. Dit document beschrijft een doelarchitectuur en maakt geen claim dat de Nova Connect-koppeling bestaat.

```mermaid
flowchart TB
  subgraph User[Gebruikerskanalen]
    Staff[Planner / beheerder]
    Customer[Beperkte klantboeking]
    Module[Nova menu of directe OptiGrid UI]
  end
  subgraph Edge[Toegangsgrens]
    Auth[OptiGrid auth vandaag]
    SSO[OIDC/Entra adapter toekomstig]
    API[Versieerbare HTTPS API]
  end
  subgraph Core[OptiGrid domeinkern]
    Workflow[Werkbon lifecycle]
    Planner[Constraints en rangschikking]
    Booking[Atomaire boeking indien beschikbaar]
    Audit[Beslis-/actieaudit]
  end
  subgraph Data[Data en adapters]
    DB[(MySQL vandaag)]
    Source[Bronadapter / import]
    Gold[Goedgekeurde Silver/Gold API later]
    External[Bron-API voor mutaties]
  end
  subgraph Providers[Optionele providers]
    AI[AI-provider/CLI]
    MCP[MCP-tools na governance]
    Msg[WhatsApp/e-mail adapter]
  end
  Staff --> Auth --> API
  Customer --> API
  Module -. later .-> API
  SSO -. tokenuitgifte .-> API
  API --> Workflow --> Planner --> Booking
  Workflow --> DB
  Planner --> DB
  Booking --> DB
  API --> Audit --> DB
  Source --> DB
  Gold -. gecontroleerde lezing .-> Source
  Booking -. geautoriseerde writeback .-> External
  Workflow -. taakgebonden .-> AI
  MCP -. autorisatie blijft gelden .-> API
  Workflow -. expliciet kanaal .-> Msg
```

## Contracten

Een API-contract moet minimaal versie, actor/tenantscope, resource-id, schema, foutcodes, correlatie-ID, idempotentie waar mutaties retrybaar zijn, time-out, rate limit, auditgedrag en gegevensclassificatie beschrijven. Versieer schema's en beheer compatibiliteit. OpenAPI is een geschikt overdrachtsformaat zodra endpoints en eigenaarschap bevestigd zijn; aanwezigheid van een Express-API betekent niet dat een OpenAPI-document al bestaat.

Een modulemanifest is toekomstig. Het voorstel bevat: unieke module-ID, versie, product/API-compatibiliteit, eigenaar, navigatie, scopes, config-schema, healthcheck, afhankelijkheden, databeleid, deploymentmodel en lifecycle. Nova-runtime en installatiecontract moeten eerst formeel worden bevestigd.

## Identity, SSO en tenantcontext

De huidige app-auth en rolmodel zijn OptiGrid-eigen. Later kan een OIDC/Entra-adapter een geverifieerde identity leveren. De API moet daarna issuer, audience, handtekening, verloop en scopes controleren en gebruikers-/groepsidentiteit naar een expliciete tenantmembership mappen. Een e-mailadres of clientparameter is geen afdoende tenantgrens. OptiGrid blijft de object- en actieautorisatie server-side uitvoeren.

## Gegevensuitwisseling en datalagen

Bronimport moet herkomst, bron-ID, mappingversie, wijzigingstijd, validatiestatus en eventuele tombstone behouden. Een canoniek OptiGrid-model voorkomt dat de scheduler per bronsysteem verandert. Een toekomstige Bronze-laag kan ruwe, toegestane payloads bewaren; Silver normaliseert en koppelt; Gold levert goedgekeurde rapportage-/consumptiedatasets. Dit is een groepsontwerpvoorstel, geen OptiGrid-pipeline. Schrijf naar de bron via diens goedgekeurde API, niet naar een gedeelde warehousekopie.

## AI en MCP

Modelcalls krijgen alleen minimale gegevens voor een afgebakende taak. Provider/model, verwerkingstype, kosten, toestemming, retentie en foutafhandeling moeten configureerbaar zijn. MCP-tools moeten dezelfde tenant- en actieautorisatie, inputvalidatie, audit en menselijke goedkeuring toepassen als de API. Geen vrije SQL/database-tool of modelgestuurde mutatie zonder domeincontrole.

## Beschikbaarheid en booking

Een boekingspad moet capaciteit opnieuw controleren en de afspraak atomair vastleggen. De klant ziet alleen beschikbare slots, geen personeelsrooster, route of andere klantgegevens. Een uitnodiging houdt geen capaciteit vast. Een toekomstige vertraagde datalaag is onvoldoende; de bron van waarheid moet een betrouwbare actuele check ondersteunen.

## Deployment en technologische onafhankelijkheid

Behoud huidige stack tijdens huidige productfase. Containerisatie, Azure, .NET, Fabric of API Management zijn geen automatische vereisten. Maak build-, configuratie- en adaptergrenzen overdraagbaar, documenteer secret-/environmentconfiguratie en houd releases reproduceerbaar. Nieuwe deploymentlocatie of migratie vereist formeel besluit, kostenplaat, restoreplan en acceptatietest.

## Bronverwijzingen

Ontwerp volgt masterplan v1.3 §0D.2–0D.7 en 0A; Nova bronanalyse p. 3–8. Aanwezige codegrenzen: `server/adapters.ts`, `server/auth.ts`, `server/routes.ts`, `server/db.ts` en `server/schema.mysql.sql`.
