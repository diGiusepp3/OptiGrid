# Roadmap en eerstvolgende stappen

**Interne demo: 5–6 december 2026 · overleg: 16–17 december 2026**

Deze roadmap is een voorstel voor verificatie en besluitvorming, geen goedgekeurd budget of leveringsgarantie. De prioriteit is een eerlijke, herhaalbare demo van wat werkelijk beschikbaar is.

| Moment | Werkspoor | Resultaat / exitbewijs |
|---|---|---|
| Nu-3 dec | Demo-baseline vastzetten | Bevestig commit/hash, configuratie, testdatabase en fotoherkomst; de lokale workflow is geintegreerd maar niet uitgerold. |
| 2–4 dec | Geïsoleerde workflow review | Controleer advies/goedkeuring/boekingslink in de actieve werkboom met disposable MySQL-testdata; bekijk migratie, auth en echte UI. Geen productie-uitrol. |
| 3–4 dec | Demo-runbook en inhoud | Kies synthetische casus, leg feiten/aannames en verwachte uitsluitingen vast, documenteer fallback bij mislukte stap. |
| 5–6 dec | Interne demonstratie | Toon actieve app-functies; toon klantboekingsflow alleen na end-to-end verificatie in een geïsoleerde omgeving. |
| 7–11 dec | Kritieke gaten sluiten | Auth/tenantnegatieve tests, MySQL-concurrency, migratie/backfill en browserworkflow op disposable omgeving; testbewijs en issues bewaren. |
| 12–15 dec | Managementpakket finaliseren | Beslis eigenaarschap, integratiegesprek, risicoboodschap, demoomgeving en wie technische vragen beantwoordt. |
| 16–17 dec | Managementoverleg | Presenteer huidige status, gecontroleerde visie, open besluiten en volgende pilotvalidatiestap. Maak geen roadmapcommitment namens Nova. |

## Prioriteitsvolgorde

1. **Eén bron van waarheid voor demo:** commit/hash, configuratie, database en testdata vastleggen.
2. **Data- en plannerkwaliteit:** werkboninvoer, unitcount, merkcompetenties, werkduur, beschikbaarheid en reden bij geen voorstel.
3. **Workflow end-to-end:** de code is lokaal geintegreerd; verifieer foto-/voorbereidingsgate, goedkeuring, tokenlink, actuele VM/NM/DAG-slots, dubbele boeking en kalenderupdate.
4. **Toegangs- en herstelbewijs:** negatieve tenanttoegang, secrets, logging, migratie en rollback/restore.
5. **Nova-interoperabiliteit:** contractworkshop met Nova-eigenaren vóór adapterbouw of technologiekeuze.
6. **Bedrijfsanalist:** afzonderlijk discovery-/privacytraject; niet parallel als demo blocker lanceren.

## Fasepoorten

```mermaid
flowchart LR
  P0[Lokale synthetische demo] --> Gate1{Functionele review}
  Gate1 -->|goedgekeurd| Test[Geïsoleerde integratie- en securitytests]
  Gate1 -->|feedback| P0
  Test --> Gate2{Eigenaarschap en acceptatie}
  Gate2 -->|formeel besluit| Pilot[Beperkte pilot, na aparte toestemming]
  Gate2 -->|open| Plan[Contracten, risico's en budget bepalen]
  Pilot --> Nova[Nova-aansluiting alleen na platformcontract]
```

## Buiten de eerstvolgende release

Geen Entra-integratie, Nova SDK/MCP, Bronze/Silver/Gold-pipeline, multi-sectorlancering, automatische opnameverwerking, autonome release, echte klantmessaging of production deploy zolang daarvoor geen contract, eigenaar, securitybewijs en expliciete goedkeuring bestaat.

## P0 — Werkplek en URL-routing (2 december 2026)

**Status: geïmplementeerd; lokale lint-, build-, unit- en browserchecks geslaagd.**

- Een vaste URL voor iedere bestaande app-pagina, met browsergeschiedenis, refresh en directe detailkoppelingen.
- Persoonlijk profiel voor één, twee of drie schermen.
- Herbruikbare Kanban-, dashboard- en agendaweergaven in benoemde Firefox-vensters.
- Synchronisatie van tenantselectie, werkbonnen, planning en sessie tussen vensters.
- Blokkering van dubbele planningsruns die vanuit meerdere vensters gestart worden.
- Periodieke verversing zodat klantbevestigingen zonder paginareload zichtbaar worden.

### Volgende verificatie

- Bevestig vensterplaatsing op één, twee en drie fysieke schermen met de uiteindelijke Firefox-configuratie.
- Valideer dezelfde flows met echte tenantrollen en de MySQL-omgeving.
- Geen productie-uitrol gedaan in deze fase.

### Buiten deze fase

- Storingplanning en storingsmonteurs worden pas in een volgende ontwikkelfase opgepakt.
