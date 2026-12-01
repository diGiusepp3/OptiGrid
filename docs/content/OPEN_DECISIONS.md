# Open beslissingen en verificatiepunten

## Besluiten vóór een geloofwaardige demo

| Beslissing | Eigenaar die nodig is | Waarom / opleverbewijs |
|---|---|---|
| Welke branch is de demonstratiebaseline? | Product-/technisch eigenaar | `Documents/OGW` en `working-copy` bevatten verschillende functionaliteit. Leg commit, build, server en database vast. |
| Mag de demo de lokaal geïntegreerde workflow gebruiken? | Product-/demo-eigenaar | Bevestig een geïsoleerde demo-omgeving en maak de resterende integratietestgrens zichtbaar; dit is geen productieclaim. |
| Welke synthetische casus en foto's zijn veilig? | Demo-eigenaar | Verifieer fictieve identiteit, assetherkomst en geen klant-/serverdata. |
| Welke slot-/boekingsstap kan live getoond worden? | Technisch eigenaar | Alleen na browser- en MySQL-concurrencytest, anders walkthrough met in-ontwikkeling-label. |
| Welke plannerlogica draaide tijdens demo? | Technisch eigenaar | Laat log/route zien: deterministic TypeScript, AI-analyse of optionele OR-Tools. |

## Product- en bedrijfsbesluiten

- Wie is de formele product owner en wie beheert de OptiGrid-roadmap?
- Welke rol mag AI-advies goedkeuren, wijzigen, terugsturen of externe klantuitnodigingen activeren?
- Welke bedrijfsscope geldt na de eerste installatiecases; blijft max. 2 BU de actieve grens?
- Wie verifieert competenties en merkondersteuning, zoals Daikin, en welke bewijsbron geldt?
- Welke duurbron krijgt voorrang: historische registratie, gevalideerde profielparameter, medewerkerinput of modeladvies?
- Welke bron is master voor werkbon, klant, product, medewerkerbeschikbaarheid, voorraad en afspraak?
- Welke beschikbaarheidsvertraging is acceptabel en hoe wordt “stale” getoond?
- Is klantboekingsflow onderdeel van de volgende release? Linkverval, klantkanaal, reminders en wijzigingsproces moeten worden gekozen.
- Welke operationele KPI's worden gemeten en welke baseline is representatief?
- Is er een privacy-/arbeidsrechtelijke beoordeling voor meetingverwerking of medewerkergerichte metrics?

## Techniek, security en beheer

- Wie levert MySQL-integratie-/acceptatieomgeving en geautoriseerde synthetische seeddata?
- Wie beheert DB-migraties, backup/restore, RPO/RTO, retentie en incidenten?
- Welke rollen/scopes en negatieve cross-tenant tests zijn verplicht voor elke route/resource?
- Welke authenticatie is leidend: huidige OptiGrid-login of later OIDC/Entra; wie beheert de mapping?
- Wat is de servercode- en databaseversie in productie en hoe verschilt die van GitHub en lokale werkbomen?
- Welke AI-provider, model, gegevensverwerking, geografische regio, retentie en maandbudget zijn goedgekeurd?
- Welke loggingvelden zijn toegestaan, hoe lang worden ze bewaard en wie mag ze raadplegen?
- Welke releasepipeline, securityscan, menselijke review en rollback zijn vereist?
- Is de hoge dependency-auditbevinding uit de recente UI-afhankelijkheidsinstallatie onderzocht en opgelost vóór een release?

## Nova Connect

- Heeft Nova Connect een goedgekeurde Master Architecture, technische eigenaar en formele API-/modulecontracten?
- Wordt OptiGrid als losse externe applicatie, module of toekomstige integratie beschouwd?
- Welke identity-, tenant-, rol- en lifecycle-claims zijn toegestaan?
- Welke datalaag en syncmethode zijn gekozen; wie is master per domein en hoe wordt actualiteit gegarandeerd?
- Is OpenAPI de contractvorm, welke version policy geldt en wie beheert de gateway?
- Komt er een modulemanifest/SDK/runtime en wat zijn installatie, upgrade en uninstall semantics?
- Is MCP gewenst, welke tools zijn toegestaan en hoe worden scopes/acties gelogd?
- Welke AI-governance, centrale kostenattributie, modelkeuze en zoekrechten gelden?
- Wie is platformeigenaar, operationeel eigenaar, security-reviewer en release approver?
- Welke IP-, data-, support-, hosting- en commerciële afspraken gelden tussen Fourth Grid, groepsbedrijven en eventuele platformleveranciers?

## Centrale bedrijfskennis en AI-bedrijfsanalist

- Is opname geautoriseerd; waar worden originele audio en transcript opgeslagen en hoe verwijderd?
- Welke deelnemerinformatie, toestemming/grondslag, retentie en providercontract zijn vereist?
- Wie zijn proceseigenaren per afdeling en wie mag kennis publiceren?
- Hoe worden conflicterende instructies en verouderde kennis afgehandeld?
- Welke scheiding is nodig voor HR, medische en andere vertrouwelijke onderwerpen?
- Welke output verwacht softwarebouw: requirements, beslisregels, API-contracten, tests of contextpakket?
- Hoe bewijzen we dat een nieuwe kennisversie niet automatisch een bedrijfsregel of productiecode activeert?

## Bekende technische bewijsleemten

1. Er is geen onafhankelijke reconciliatie gedaan van GitHub, actieve servercode, lokale actieve werkboom en databasesnapshot.
2. De 58 unit-tests, build en lint zijn alleen in het aparte workflow-implementatieregister geregistreerd. Geen productie- of integratieacceptatie is aangetoond.
3. MySQL concurrency, migration/backfill, restart/recovery, browserflow en tenantnegatieve tests ontbreken voor bookingbranch volgens het register.
4. Geen actuele cost/load/security/restore metingen zijn in de bronnen aangetroffen.
5. Nova Connect is gebaseerd op een interne projectanalyse, geen Nova codeaudit of API-contract.

## Referenties

Masterplan v1.3 §0C.10, §0D.9 en §17; Nova Connect-projectanalyse p. 1–13; `docs/MASTERPLAN_V1.3_IMPLEMENTATION_REGISTER.md` in de aparte workflowwerkboom.
