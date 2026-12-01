# Security, privacy en governance

## Huidige basis en verificatiegrens

De actieve code heeft een eigen account-/sessielaag, rollen `platform_admin` en `tenant_user`, company-scoped data en MySQL-relaties. De schema- en routecode bevatten tenant-ID's en audit-/activiteitslogboeken. Dit is nuttige basis, maar geen afgeronde security-audit. De app-auth bewijst geen Entra SSO; tenantkolommen bewijzen niet automatisch dat iedere route, bestand, export, worker en cache correct geïsoleerd is.

De tokenlinkcode staat nu lokaal in `Documents/OGW`: tokenwaarden zijn 256-bit willekeurig, alleen SHA-256-hashes worden bewaard, publieke endpoints zijn rate-limited en bevestiging controleert actuele capaciteit in een transactie. Dit is nog geen beveiligingsacceptatie: MySQL-concurrency, tenantnegatieve tests, reverse-proxy-logredactie en browserchecks ontbreken.

## Baseline die voor iedere inzet nodig is

| Gebied | Controle / vereiste |
|---|---|
| Identiteit | Sterke wachtwoordopslag, sessie-rotatie/verval, HTTPS, account lifecycle, passende MFA voor beheer waar besloten. |
| Autorisatie | Deny-by-default; controle van actor, tenant, object en actie op de server; geen vertrouwen op UI-verborgen knoppen of `companyId` van client. |
| Tenantisolatie | Negatieve tests op IDs, joins, foto's, logs, exports, zoekresultaten, realtime-events, achtergrondtaken en back-ups. |
| Secrets | Alleen beschermde environment/secret store; nooit in repo, logs, prompts of browserbundel. Rotatie- en toegangseigenaar vastleggen. |
| API | Inputvalidatie, outputminimalisatie, rate limiting, CSRF-/CORS-controle passend bij cookie-/tokengebruik, veilige foutberichten en request-correlatie. |
| Bestanden | Type/omvang controleren, malwarebeleid bepalen, private opslag, tenant-scoped download en bewaartermijn. |
| AI | Dataminimalisatie, providercontract, regio/retentie, modeltaak, kostenlimiet, prompt-injectionweerbaarheid, outputvalidatie en menselijke review. |
| Integraties | Least privilege, time-outs, idempotentie, retries/dead-letter, bronmaster en expliciete read/write-grens. |
| Audit | Actor, actie, dossier, tijd, tenant, resultaat, bron-/regelversie en correlatie-ID; geen wachtwoorden, tokens of onnodige PII. |
| Continuïteit | Back-upbeleid, geïsoleerde restoretest, RPO/RTO, incident- en rollbackrunbook; geen herstelclaim zonder oefening. |
| Release | Gecontroleerde omgevingen, reproduceerbare build, review, migratieplan, healthcheck, rollback en bevoegde productievrijgave. |

## AI-governance

Het model formuleert advies of gestructureerde extractie; harde bedrijfsregels en transacties blijven in gecontroleerde servercode. Leg alleen beslisargumenten en gebruikte bronnen vast, geen privé-redeneerketens. Houd ruwe AI-output herkenbaar als onbevestigd totdat een aangewezen medewerker deze valideert. AI kan nooit zelf een nieuwe bedrijfsregel activeren of een productieactie autoriseren.

Een toekomstige centrale AI-governance kan gedeelde modelkeuze, scopes, kosten en evaluaties beheren. Tot een formeel contract bestaat, blijft OptiGrid verantwoordelijk voor eigen toepassingscontrole en mag het niet aannemen dat Nova's centrale AI-gateway beschikbaar is.

## Privacy en personeelscontext

Gebruik geen echte klant-/personeelsdata in documentatiedemo's; gebruik synthetische cases. Verzamel alleen noodzakelijke velden en leg verwerkingsdoel, toegang, bewaartermijn, verwijdering en providergebruik vast. Meetinganalyse en medewerkergerichte learning vragen voorafgaande privacy-/arbeidsrechtelijke beoordeling door de verantwoordelijke; dit document trekt geen juridische conformiteitsconclusie. Geen automatische personeelsbeoordeling, sanctie of brede HR-indexering.

## Verantwoordelijkheden en besluitrechten

```mermaid
flowchart LR
  ProductOwner[Functionele eigenaar] -->|bevestigt proces en acceptatie| Review[Go/no-go review]
  TechOwner[Technische eigenaar] -->|architectuur, betrouwbaarheid, beheer| Review
  Security[Security/privacy verantwoordelijke] -->|risico, rechten, gegevens| Review
  Developer[Ontwikkelaar/AI-agent] -->|voorstel, code, bewijs| Review
  Review -->|alleen bevoegde menselijke vrijgave| Release[Release naar volgende omgeving]
  Release --> Monitor[Monitoring, incident, rollback]
```

## Bronnen

Masterplan v1.3 §0D.5–0D.6, §11, §14, §16 en §19; bronanalyse Nova Connect p. 6–7 en 12. Zie [OPEN_DECISIONS.md](OPEN_DECISIONS.md) voor de nog ontbrekende eigenaren en normen.
