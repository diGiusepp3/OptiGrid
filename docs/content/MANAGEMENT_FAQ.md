# Management-FAQ

## Product en betrouwbaarheid

### 1. Wat doet OptiGrid?
Het ondersteunt HVAC-installatieplanning met dossiers, resourcegegevens, deterministische controles en planningsvoorstellen. De volledige end-to-end workflow is nog niet als productieproduct geaccepteerd.

### 2. Is het al klaar voor dagelijks klantgebruik?
Dat is op basis van deze audit niet aangetoond. Er zijn code en testmogelijkheden, maar de volledige database-, browser-, tenant-, beveiligings- en operationele acceptatie ontbreekt.

### 3. Welke app-versie wordt beoordeeld?
De audit gebruikt `Documents/OGW` als actieve werkboom en vergelijkt die met een aparte v1.3-workflowwerkboom. Het zijn verschillende codebaselines; een productiecommit is niet geverifieerd.

### 4. Hoe betrouwbaar zijn planningsvoorstellen?
De scheduler gebruikt expliciete controles, maar betrouwbaarheid hangt ook af van juiste competenties, werkuren, afwezigheid, duur, toestelgegevens, routes en afspraken. Databronnen moeten worden gevalideerd.

### 5. Wat gebeurt er als informatie ontbreekt?
De planner kan waarschuwingen of uitsluitingen geven en de taak voor review houden. We moeten per kritieke invoer bevestigen dat onbekend niet stilzwijgend als beschikbaar wordt behandeld.

### 6. Gebruikt de planner AI of OR-Tools?
De code bevat een deterministische TypeScript-planner en AI-providerlogica. Een OR-Tools HTTP-adapter bestaat, maar actieve OR-Tools-uitvoering is niet bewezen. Elke demo-run moet de werkelijk gebruikte route benoemen.

### 7. Leert het systeem vanzelf van nieuwe opdrachten?
Nee. Synthetische opdrachten zijn herhaalbare oefendata; ze trainen geen model. Learning vraagt betrouwbare historische uitkomsten, held-out-validatie, review en expliciete acceptatie.

### 8. Waarom kan iedereen niet meteen Daikin-compatibel worden gezet?
Merkondersteuning is een feitelijke competentie. Zonder verificatie wijzigen zou de planner een onjuiste veiligheids-/kwaliteitsclaim doen. Werkelijke bekwaamheid moet per technicus worden bevestigd.

## Kosten en schaal

### 9. Wat kost OptiGrid per maand?
Een gevalideerde totale kostprijs is niet beschikbaar. Mogelijke kosten omvatten hosting, database, AI-provider, ontwikkeling, integratie, support en beheer. Meet dit in een gecontroleerde pilot.

### 10. Hoe duur zijn AI-calls?
De code bevat AI-gebruiksregistratie, maar deze audit heeft geen actuele facturen, tokenvolumes of kosten per werkbon gemeten. Stel budget en taaklimieten vast vóór opschaling.

### 11. Kan het duizenden opdrachten aan?
Daar is geen loadtest of geaccepteerde schaalbenchmark voor geleverd. Database-indices, plannerduur, API-latency en concurrency moeten met representatieve datasets worden gemeten.

### 12. Hoeveel mensen zijn nodig voor beheer?
Er is nog geen ondertekend support- of beheerplan. Minimaal zijn functioneel producteigenaarschap, technisch eigenaarschap, security/privacy-contact en releaseverantwoordelijkheid nodig.

## Integratie met Nova Connect

### 13. Is OptiGrid al gekoppeld aan Nova Connect?
Nee. Er is geen Nova endpoint, SSO, MCP, module-SDK of centrale datalaagkoppeling aangetoond.

### 14. Is OptiGrid een concurrent?
De voorgestelde positie is gespecialiseerde aanvulling: OptiGrid verzorgt HVAC-planningslogica; Nova Connect kan later groepsbrede platformdiensten leveren. Dit is geen formeel overeengekomen positionering.

### 15. Is Entra SSO aanwezig?
Niet aangetoond in de code. OptiGrid heeft eigen auth; Entra/OIDC is een mogelijke toekomstige adapter na bevestiging van claims, tenantmapping en rollen.

### 16. Is er al een OpenAPI-contract?
Er zijn OptiGrid REST-routes en een lokale endpointbeschrijving in `docs/workflow-api-v1.md`. Een formeel, gepubliceerd OpenAPI-contract en Nova-compatibiliteitsreview zijn niet aangetoond.

### 17. Is MCP beschikbaar?
Nee. Een MCP-server of Nova MCP-registry is niet aangetoond. Eventueel MCP-toolgebruik moet dezelfde tenant-, rechten- en actiecontroles als de API behouden.

### 18. Kan OptiGrid Bronze/Silver/Gold-data gebruiken?
Dat is een mogelijke integratieroute, geen huidige koppeling. Domeinmasterbron, actualiteit, toegangsrechten en mutatiegrens moeten eerst vastgesteld worden.

### 19. Moet OptiGrid naar .NET/Azure verhuizen?
Niet op basis van de beschikbare projectanalyse. .NET/Azure zijn beschreven als platformrichting/opties; een migratiebesluit is niet aangetoond. Behoud huidige stack tot formele architectuurkeuze.

## Security, data en eigenaarschap

### 20. Zijn klantgegevens veilig?
Er is een tenantgerichte auth/schema-basis, maar geen volledige onafhankelijke beveiligingsaudit of tenantisolatieacceptatie. Gebruik echte data pas na formele autorisatie en passende tests.

### 21. Worden klantgegevens naar AI gestuurd?
Dat hangt af van welke providerroute en configuratie is ingeschakeld. Voor elke live inzet moeten taak, datavelden, contract, regio, retentie, kosten en toegangscontrole bevestigd zijn.

### 22. Worden geheimen in de code opgeslagen?
De repository bevat configuratiepaden, geen reden om echte secrets op te nemen. Deploymentsecrets moeten server-side staan; controleer repositories en logs met een formele secret-scan vóór release.

### 23. Wat is het back-up- en herstelbeleid?
Deze audit heeft geen hersteltest of geaccepteerde RPO/RTO aangetroffen. Back-upfrequentie, retentie, encryptie en restore-eigenaar zijn open.

### 24. Wie bezit de software en data?
Formele IP-, licentie-, hosting- en datarechten zijn niet vastgesteld in deze audit. Dit moet met Fourth Grid, relevante groepsentiteiten en product-/data-eigenaren worden afgesproken.

### 25. Mag AI vergaderingen analyseren?
Dat is toekomstvisie. Eerst moeten doel, deelnemersinformatie, grondslag, bewaartermijn, toegang, provider en HR-scheiding worden goedgekeurd.

## Workflow, onderhoud en verantwoordelijkheid

### 26. Kan de klant zelf een afspraak boeken?
De actieve werkboom bevat de tokenlink en publieke kalender. Lokale lint-, unit- en buildchecks slagen; databaseconcurrency en browseracceptatie ontbreken nog. Er is niets uitgerold.

### 27. Houdt een verstuurde uitnodiging tijd vast?
De v1.3-richting zegt nee: uitnodiging zelf hoort geen capaciteit te reserveren. Alleen definitieve bevestiging na actuele controle mag een afspraak vastleggen. De actieve werkboom bevat dit pad; MySQL-concurrency en browseracceptatie moeten nog worden getest.

### 28. Wat als twee klanten hetzelfde slot kiezen?
Het doelontwerp vraagt atomaire hercontrole en één winnaar; de andere klant krijgt actuele slots. De actieve code gebruikt transactionele locking en idempotentiesleutels, maar races zijn nog niet getest tegen MySQL.

### 29. Hoe voorkomen we vendor lock-in?
Houd provider-, identity-, data- en messagingadapters vervangbaar en gebruik versieerbare API-schema's. Dat is een ontwerpdoel; de Nova- en deploymentcontracten bestaan nog niet.

### 30. Wie mag een AI-voorstel goedkeuren?
De exacte rollen moeten formeel worden bevestigd. Een knop in de UI is geen autorisatie; server-side rolcontrole en audit zijn vereist.

### 31. Wat is de grootste technische blocker?
Eén actuele baseline vastleggen en de kritieke flow testen in geïsoleerde MySQL/browseromgeving: tenantrechten, migratie, actuele beschikbaarheid, concurrency, restart en kalenderweergave.

### 32. Wat vragen we management te beslissen?
Product- en technische eigenaar, geautoriseerde testomgeving/data, approverrollen, support/eigenaarschap, privacy-/AI-kaders en wie namens Nova Connect het integratiecontract kan beoordelen.
