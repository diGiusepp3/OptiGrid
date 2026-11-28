# OptiGrid product catalog and knowledge design

## Product ownership and data sharing

FourthGrid develops and owns the OptiGrid software product. OptiGrid is the planning, AI, and sales application being developed for FourthGrid. Public equipment specifications collected from Nova-Air, FavorCool, and manufacturer publications may be made available to both the FavorCool and FourthGrid knowledge bases. FavorCool customer, job, staff, pricing, and installation-history data are separate and are not part of this product-knowledge sharing permission.

## Current source snapshots

- `data/catalog/nova-air-products.json` is a public Nova-Air storefront snapshot. It keeps one row per WooCommerce product listing, including separate system listings and component listings.
- `data/catalog/favor-cool-product-lines.json` records FavorCool's featured product families and links to its product/specification pages.
- `data/catalog/brand-source-register.json` keeps website-claimed brands distinct from brands actually present in the extracted product feed.
- `data/catalog/manufacturer-source-register.json` records candidate primary technical-document sources, market caveats, and verification status by brand.
- `scripts/scrape-nova-air-catalog.mjs` refreshes the Nova-Air listing snapshot. It reads the public Store API and writes only the JSON snapshot; it does not open or modify OptiGrid's database.
- `data/catalog/knowledge-packs/favorcool.json` and `fourthgrid-optigrid.json` contain parallel, tenant-scoped knowledge-item exports of the public product data.
- `scripts/import-product-knowledge-packs.mjs` imports those exports only when given an explicit database path and both verified tenant IDs. It defaults to a read-only dry run; `--apply` commits an idempotent transaction for catalog-owned rows only.

Nova-Air is a wholesaler listing source. FavorCool is an installer and customer-facing source for the product lines, services, and installation context it currently promotes. Manufacturer-issued technical documents should be the primary evidence for exact engineering values. A retailer or installer page can establish what it lists or promotes, but it does not establish current availability, system compatibility, installation suitability, or a company-specific price.

## Recommended canonical model

Keep these concepts distinct so a planner never confuses a purchasable set with a loose component:

1. **Manufacturer and brand** — canonical manufacturer identity, aliases, region, and brand evidence.
2. **Product family** — a marketing/model range such as Daikin Perfera, with a documented family code and valid generation/market.
3. **Catalog item** — a precise manufacturer model code and/or supplier SKU, with status and source links.
4. **Physical unit** — indoor unit, outdoor unit, controller, tank, or complete monoblock; a product family can contain several physical units.
5. **System configuration** — a verified set of compatible indoor/outdoor components and allowed quantities. Compatibility must be backed by the manufacturer's combination tables, never inferred from matching brand or nominal kW.
6. **Specification claim** — one typed value with unit, basis/conditions, valid model and market, source document/page/table, source date, extraction date, and review status. Preserve the source wording alongside normalized values.
7. **Installation profile** — operational constraints and actual labor history. Keep manufacturer requirements separate from FavorCool's own observed installation duration and practices.
8. **Sales profile** — customer-facing name, differentiators, image/product links, warranty terms, live price/discount/availability and last-checked time. Prices and availability need an authenticated, current supplier source or an explicit FavorCool quote; blank public prices stay blank.

Use stable IDs from manufacturer model codes where available and retain retailer SKU plus retailer product ID as source aliases. Never use display names as join keys. Treat generations and markets as separate records when code/specs change.

## Evidence and AI rules

- Preserve `source_url`, publisher, document identifier, retrieval date, and page/section for each specification claim. Record conflicts rather than silently selecting a value.
- Mark claims as `retailer_listed`, `manufacturer_document`, `company_confirmed`, or `measured_historical`. Add reviewer and verification date for any value used as a hard planner constraint.
- Keep an explicit `unknown` state. AI may summarize evidenced fields and must cite the source item/document. It may not fill a blank with a typical value or present an inferred pairing as compatible.
- Sales summaries may use curated feature claims, but financial, warranty, savings, lifespan, room-size, and subsidy claims need their own source, region, dates, and qualification conditions.
- The public Nova-Air Store API currently returns empty price fields. Do not create price claims from the storefront snapshot.
- The FavorCool Nova Air Monoblock page is headed “Nova Air Monoblock” but shows a Daikin brand label in its page chrome; retain this as a source conflict until FavorCool confirms the manufacturer attribution.
- FavorCool's homepage advertises 15 years of full-omnium airco warranty, while its terms describe a 10-year installation warranty unless the offer says otherwise. Preserve the exact scope and contract/offer source before sales staff present a warranty claim.

## Use by each OptiGrid surface

- **Sales catalog:** search product family/model/SKU, category, nominal capacity, design/color, verified features, and source links. Show whether each record is a complete system or a separately listed component. Show only current, approved quote values as prices.
- **AI knowledge base:** index product families and source documents, but retrieve structured specification claims by model code. Include citations and evidence status in generated answers.
- **Planner:** consume only validated compatibility records and normalized constraints such as nominal/min/max heating/cooling capacity, refrigerant, electrical phase/voltage/current, pipe sizes/length limits, elevation limits, ambient operating ranges, and unit-role. Installation duration comes from FavorCool's validated job history or an explicitly approved estimate—not a product title or generic capacity rule.
- **Tenant sharing:** duplicate/shared public equipment knowledge into FavorCool and FourthGrid knowledge bases with the original source provenance intact. Keep customer-specific records, job photos, quotes, contracts, and staff records tenant-scoped unless the owner separately authorizes a precise use.

## Migration path from the current app

The current `devices` table is a tenant-owned inventory/planning list with a few product fields, while `knowledge_items` stores free-text answers. Neither can safely represent the full supplier catalog, versioned technical claims, or multi-unit compatibility matrix on its own. Add a product-catalog domain and read-only supplier import first; then expose search/browse APIs and a sales catalog UI. Link a selected, verified catalog item/configuration to a job and have the AI and planner retrieve that canonical record. Do not bulk-copy the 1,498 scraped listings into a tenant's operational `devices` list as if they were installed or stocked units.

## Snapshot quality from this pass

- Nova-Air's public Store API reports 1,722 storefront products on 18 pages.
- The extraction contains 1,498 equipment-category listings after obvious accessories/tools are excluded. This count includes separately listed indoor and outdoor units, not just complete systems.
- Product attributes and item links are captured as retailer evidence; none are marked manufacturer-verified yet.
- The extraction has unresolved product-role flags that need review. This listing snapshot is not ready to drive automatic planning without the manufacturer-document and compatibility work above.
- The two tenant packages contain 1,540 knowledge items each: 1,498 Nova-Air listings, 18 FavorCool product families, 12 source-registered brands, and 12 manufacturer source-index entries.
- These are generated import packages, not live database writes. This checkout had no `data/optigrid.db` file and no API service answering at `127.0.0.1:3000` when checked. The importer therefore has not been applied to a live FavorCool or FourthGrid knowledge base.
