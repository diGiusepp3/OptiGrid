import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = path.join(root, 'data', 'catalog', 'nova-air-products.json');
const familiesPath = path.join(root, 'data', 'catalog', 'favor-cool-product-lines.json');
const brandsPath = path.join(root, 'data', 'catalog', 'brand-source-register.json');
const manufacturerSourcesPath = path.join(root, 'data', 'catalog', 'manufacturer-source-register.json');
const outputDir = path.join(root, 'data', 'catalog', 'knowledge-packs');

function safeIdPart(value) {
  return String(value).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 80);
}

function productAnswer(product) {
  const facts = product.attributes
    .filter((attribute) => attribute.values.length > 0)
    .map((attribute) => `${attribute.name}: ${attribute.values.join(', ')}`)
    .slice(0, 50);
  const lines = [
    `${product.brand || 'Merk nog te controleren'} ${product.name}`,
    `Catalogusrol: ${product.catalog_role}; verkoop als los artikel: ${product.saleable_as_separate_item ? 'ja' : 'nee'}.`,
    `Productgroepen: ${product.device_groups.join(', ') || 'nog te classificeren'}.`,
    facts.length ? `Specificaties zoals vermeld door Nova-Air: ${facts.join('; ')}.` : 'Nova-Air vermeldt in deze productfeed geen gestructureerde specificatie-attributen.',
    'Bronstatus: overgenomen van de Nova-Air-productvermelding; niet onafhankelijk tegen de actuele fabrikantfiche gecontroleerd.',
    'Plannerstatus: niet vrijgegeven voor harde planningseisen of compatibiliteitsbesluiten; controleer fabrikantdocumenten en de systeemconfiguratie.',
    `Prijs: ${product.sales_data.price_source_note}`,
    `Productbron: ${product.source_url || 'geen productlink in de feed'}`,
  ];
  if (!product.brand) lines.push('Waarschuwing: merk is niet automatisch herkend; handmatige controle nodig.');
  if (product.catalog_role === 'catalog_item_unclassified') lines.push('Waarschuwing: productrol is niet automatisch geclassificeerd.');
  return lines.join('\n');
}

function productItem(product, tenantPrefix) {
  return {
    id: `know_${tenantPrefix}_nova_${product.source_id}`,
    scope: 'toestelmodel',
    category: 'Catalogus toestel',
    title: `${product.brand ? `${product.brand} — ` : ''}${product.name}`,
    structured_rule: {
      catalog_record: true,
      catalog_source: 'Nova-Air',
      source_id: product.source_id,
      source_sku: product.source_sku,
      source_url: product.source_url,
      brand: product.brand,
      brand_detection: product.brand_detection,
      device_groups: product.device_groups,
      catalog_role: product.catalog_role,
      saleable_as_separate_item: product.saleable_as_separate_item,
      specifications: product.attributes,
      manufacturer_verified: false,
      planner_status: 'needs_validation',
      price_available: product.sales_data.public_price_available,
      retrieved_at: product.provenance.retrieved_at,
    },
    answer_text: productAnswer(product),
    source: 'nova_air_catalog',
    source_ref: product.source_url || `https://www.nova-air.be/wp-json/wc/store/v1/products/${product.source_id}`,
    status: 'actief',
  };
}

function familyItem(family, tenantPrefix) {
  const lines = [
    `${family.brand} ${family.family}${family.model_code ? ` (${family.model_code})` : ''}.`,
    `Catalogusgroep: ${family.kind}.`,
    'Bronstatus: FavorCool vermeldt deze productfamilie. Dit is een installer-/verkoopvermelding, geen volledige fabrikantdatasheet.',
    'Plannerstatus: niet vrijgegeven voor harde eisen of compatibiliteit zolang actuele fabrikantdocumenten niet zijn gevalideerd.',
    `FavorCool-pagina: ${family.url}`,
  ];
  if (family.spec_document) lines.push(`Gekoppeld specificatiedocument: ${family.spec_document}`);
  if (/conflict|flag/i.test(family.evidence)) lines.push(`Bronconflict: ${family.evidence}`);
  return {
    id: `know_${tenantPrefix}_favorcool_family_${safeIdPart(`${family.brand}_${family.family}`)}`,
    scope: 'toestelmodel',
    category: 'Productfamilie FavorCool',
    title: `${family.brand} — ${family.family}`,
    structured_rule: {
      catalog_record: true,
      catalog_source: 'FavorCool',
      brand: family.brand,
      family: family.family,
      model_code: family.model_code,
      product_kind: family.kind,
      product_page: family.url,
      spec_document: family.spec_document,
      manufacturer_verified: false,
      planner_status: 'needs_validation',
      source_evidence: family.evidence,
    },
    answer_text: lines.join('\n'),
    source: 'favorcool_product_line',
    source_ref: family.spec_document || family.url,
    status: 'actief',
  };
}

function brandItem(brand, tenantPrefix) {
  const countNote = brand.nova_air_listing_count > 0
    ? `De Nova-Air-snapshot bevat ${brand.nova_air_listing_count} listings onder deze genormaliseerde merknaam.`
    : 'In de huidige Nova-Air-productfeed is geen passend toestel gevonden; de website noemt dit merk wel.';
  return {
    id: `know_${tenantPrefix}_brand_${safeIdPart(brand.brand_as_listed)}`,
    scope: 'toestelmodel',
    category: 'Merken en assortiment',
    title: `Merk — ${brand.brand_as_listed}`,
    structured_rule: {
      catalog_record: true,
      record_type: 'brand_source_register',
      brand_as_listed: brand.brand_as_listed,
      canonical_manufacturer_name: brand.canonical_manufacturer_name || null,
      source_class: brand.source_class,
      nova_air_listing_count: brand.nova_air_listing_count,
      review_note: brand.review_note || null,
      verified_for_current_stock: false,
    },
    answer_text: [
      `De bronwebsites vermelden ${brand.brand_as_listed} in hun assortimentinformatie.`,
      countNote,
      'Dit is geen voorraad-, verkoopstatus-, technische fiche- of aanbevelingsclaim. Controleer het exacte model en de actuele fabrikantdocumentatie.',
      brand.review_note || '',
    ].filter(Boolean).join('\n'),
    source: 'product_brand_source_register',
    source_ref: 'https://www.nova-air.be/over-ons/',
    status: 'actief',
  };
}

function manufacturerSourceItem(entry, tenantPrefix) {
  const text = [
    `Technische bronindex voor ${entry.brand}.`,
    `Bronstatus: ${entry.status}.`,
    `Brontype: ${entry.source_type}.`,
    `Markt-/revisiecontrole: ${entry.region_note}`,
    'Deze bronverwijzing bewijst niet dat een Nova-Air- of FavorCool-productrecord ermee is gematcht. Controleer modelcode, suffix, markt en documentrevisie voordat je er specs uit overneemt.',
    `Officiële bron: ${entry.source_url}`,
    entry.document_url ? `Document/verzameling: ${entry.document_url}` : '',
  ].filter(Boolean);
  return {
    id: `know_${tenantPrefix}_manufacturer_source_${safeIdPart(entry.brand)}`,
    scope: 'toestelmodel',
    category: 'Fabrikantdocumentatie',
    title: `Fabrikantbron — ${entry.brand}`,
    structured_rule: {
      catalog_record: true,
      record_type: 'manufacturer_source_index',
      brand: entry.brand,
      source_url: entry.source_url,
      document_url: entry.document_url,
      source_type: entry.source_type,
      status: entry.status,
      region_note: entry.region_note,
      exact_model_crosswalk_verified: false,
    },
    answer_text: text.join('\n'),
    source: 'manufacturer_source_register',
    source_ref: entry.document_url || entry.source_url,
    status: 'actief',
  };
}

async function main() {
  const catalog = JSON.parse(await fs.readFile(catalogPath, 'utf8'));
  const favorCool = JSON.parse(await fs.readFile(familiesPath, 'utf8'));
  const brandRegister = JSON.parse(await fs.readFile(brandsPath, 'utf8'));
  const manufacturerSources = JSON.parse(await fs.readFile(manufacturerSourcesPath, 'utf8'));
  await fs.mkdir(outputDir, { recursive: true });

  const tenants = [
    { file: 'favorcool.json', prefix: 'fc', tenant_name: 'FavorCool' },
    { file: 'fourthgrid-optigrid.json', prefix: 'fg', tenant_name: 'FourthGrid (OptiGrid product development)' },
  ];

  for (const tenant of tenants) {
    const items = [
      ...catalog.products.map((product) => productItem(product, tenant.prefix)),
      ...favorCool.families.map((family) => familyItem(family, tenant.prefix)),
      ...brandRegister.brand_candidates.map((brand) => brandItem(brand, tenant.prefix)),
      ...manufacturerSources.sources.map((entry) => manufacturerSourceItem(entry, tenant.prefix)),
    ];
    const pack = {
      schema_version: 1,
      tenant_name: tenant.tenant_name,
      generated_at: new Date().toISOString(),
      source_dataset: ['../nova-air-products.json', '../favor-cool-product-lines.json', '../brand-source-register.json', '../manufacturer-source-register.json'],
      sharing_authorization: 'User-authorized sharing of public equipment/product knowledge with FavorCool and FourthGrid (OptiGrid). No customer, job, staff, quote, or installation-history records included.',
      intended_consumers: ['AI knowledge retrieval', 'sales catalog indexing'],
      planner_gate: 'Items are useful for search and discovery, but none is manufacturer-verified or planner-ready. Do not use these items alone as hard constraints or compatibility approvals.',
      item_count: items.length,
      items,
    };
    await fs.writeFile(path.join(outputDir, tenant.file), `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
    console.log(`${tenant.tenant_name}: exported ${items.length} knowledge items to data/catalog/knowledge-packs/${tenant.file}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
