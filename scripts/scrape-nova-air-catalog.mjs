import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://www.nova-air.be/wp-json/wc/store/v1/products';
const PAGE_SIZE = 100;
const CONCURRENCY = 3;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputPath = path.join(root, 'data', 'catalog', 'nova-air-products.json');

const deviceCategory = /airco|warmtepomp|boiler|split|monoblock|binnenunit|buitenunit|mobiele airco/i;
const accessoryCategory = /toebehoren|accessoire|gereedschap|installatiemateriaal/i;
const accessoryName = /\b(diamantboor|slijpschijf|pijpsnijder|werklamp|werkmateriaal|reinigings|condenspomp|koelleiding|kabelgoot|montagebeugel|montagebalk|stekker|zekeringkast)\b/i;

const brands = [
  ['Mitsubishi Electric', /mitsubishi\s*electric|mistubishi\s*electric/i],
  ['Mitsubishi Heavy Industries', /mitsubishi\s*heavy/i],
  ['Olimpia Splendid', /olimp(?:ia)?\s*splend/i],
  ['Toshiba', /toshiba|\btosh\b/i],
  ['Tosot', /tosot/i],
  ['Daikin', /daikin/i],
  ['Nuova', /nuova/i],
  ['Fujitsu General', /fujitsu|\bgeneral\b/i],
  ['AUX', /\baux\b/i],
  ['Gree', /\bgree\b/i],
  ['LG', /\blg\b/i],
  ['Ariston', /ariston/i],
];

function decodeHtml(value = '') {
  return value
    .replace(/&#8217;|&#x2019;|&rsquo;/gi, '’')
    .replace(/&#8211;|&#x2013;|&ndash;/gi, '–')
    .replace(/&#8212;|&#x2014;|&mdash;/gi, '—')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getDeviceGroups(categories) {
  const names = categories.map((category) => category.name);
  const groups = [];
  if (names.some((name) => /single\s*split/i.test(name))) groups.push('single_split');
  if (names.some((name) => /multi\s*split/i.test(name))) groups.push('multi_split');
  if (names.some((name) => /commercial/i.test(name))) groups.push('commercial');
  if (names.some((name) => /monoblock/i.test(name))) groups.push('monoblock');
  if (names.some((name) => /mobiele\s*airco/i.test(name))) groups.push('mobile_air_conditioner');
  if (names.some((name) => /lucht\s*\/\s*water\s*warmtepomp/i.test(name))) groups.push('air_to_water_heat_pump');
  if (names.some((name) => /warmtepompboiler/i.test(name))) groups.push('heat_pump_water_heater');
  return groups;
}

function getRole(product, categoryNames) {
  const text = `${product.name} ${categoryNames.join(' ')}`;
  if (/\bbinnenunit\b/i.test(text)) return 'indoor_unit';
  if (/\bbuitenunit\b/i.test(text)) return 'outdoor_unit';
  if (product.type && product.type !== 'simple') return 'system_or_bundle';
  if (/\bset\b/i.test(product.name)) return 'system_or_bundle';
  if (/warmtepompboiler/i.test(text)) return 'complete_system';
  if (/lucht\s*\/\s*water\s*warmtepomp/i.test(text)) return 'complete_system';
  if (/monoblock|mobiele\s*airco/i.test(text)) return 'complete_system';
  return 'catalog_item_unclassified';
}

function rawAttributes(attributes = []) {
  return attributes.map((attribute) => ({
    name: decodeHtml(attribute.name || ''),
    taxonomy: attribute.taxonomy || null,
    values: (attribute.terms || []).map((term) => decodeHtml(term.name || '')).filter(Boolean),
  }));
}

function detectBrand(product, categoryNames) {
  const taxonomyBrand = (product.brands || []).map((item) => decodeHtml(item.name || '')).find(Boolean);
  if (taxonomyBrand) return { name: taxonomyBrand, method: 'nova_brand_taxonomy' };
  const text = `${product.name} ${categoryNames.join(' ')}`;
  const match = brands.find(([, pattern]) => pattern.test(text));
  return match ? { name: match[0], method: 'name_or_category_match' } : { name: null, method: 'unresolved' };
}

function normalizeProduct(product, scrapedAt) {
  const categories = (product.categories || []).map((category) => ({
    id: category.id,
    name: decodeHtml(category.name || ''),
    slug: category.slug || '',
  }));
  const categoryNames = categories.map((category) => category.name);
  const brand = detectBrand(product, categoryNames);
  const attributes = rawAttributes(product.attributes);
  const specLabels = new Set(attributes.map((attribute) => attribute.name));
  const description = decodeHtml(product.short_description || '').slice(0, 1800);
  const coolingCapacity = attributes.find((attribute) => /koelcapaciteit|capaciteit koelen/i.test(attribute.name));
  const heatingCapacity = attributes.find((attribute) => /verwarmingscapaciteit|capaciteit verwarmen/i.test(attribute.name));

  return {
    source_id: product.id,
    source_sku: product.sku || null,
    source_url: product.permalink || null,
    source_categories: categories,
    source_product_type: product.type || null,
    name: decodeHtml(product.name || ''),
    brand: brand.name,
    brand_detection: brand.method,
    device_groups: getDeviceGroups(categories),
    catalog_role: getRole(product, categoryNames),
    saleable_as_separate_item: !/niet apart verkoopbaar/i.test(categoryNames.join(' ')),
    short_description: description || null,
    images: (product.images || []).map((image) => image.src).filter(Boolean),
    attributes,
    spec_coverage: {
      attribute_count: attributes.length,
      has_cooling_capacity_attribute: Boolean(coolingCapacity),
      has_heating_capacity_attribute: Boolean(heatingCapacity),
      raw_spec_labels: [...specLabels],
      manufacturer_verified: false,
    },
    sales_data: {
      public_price_available: Boolean(product.prices?.price),
      price_source_note: product.prices?.price
        ? 'Nova-Air Store API; verify account-specific VAT/discount terms before quoting.'
        : 'No public price in the Store API response; do not infer a sales price.',
    },
    planner_data: {
      status: 'needs_validation',
      note: 'Retailer listing fields alone do not establish installation duration, electrical suitability, or unit compatibility.',
    },
    provenance: {
      source: 'Nova-Air public WooCommerce Store API',
      product_url: product.permalink || null,
      retrieved_at: scrapedAt,
      manufacturer_spec_status: 'not_cross_checked',
    },
  };
}

async function getPage(page) {
  const url = `${API}?per_page=${PAGE_SIZE}&page=${page}`;
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { accept: 'application/json' } });
      if (!response.ok) throw new Error(`HTTP ${response.status} for page ${page}`);
      return {
        products: await response.json(),
        total: Number(response.headers.get('x-wp-total') || 0),
        totalPages: Number(response.headers.get('x-wp-totalpages') || 0),
      };
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 500));
    }
  }
  throw lastError;
}

async function main() {
  const firstPage = await getPage(1);
  const pages = [];
  for (let start = 2; start <= firstPage.totalPages; start += CONCURRENCY) {
    const pageNumbers = Array.from(
      { length: Math.min(CONCURRENCY, firstPage.totalPages - start + 1) },
      (_, index) => start + index
    );
    pages.push(...(await Promise.all(pageNumbers.map(getPage))));
  }

  const scrapedAt = new Date().toISOString();
  const sourceProducts = [...firstPage.products, ...pages.flatMap((page) => page.products)];
  const selectedProducts = sourceProducts.filter((product) => {
    const names = (product.categories || []).map((category) => decodeHtml(category.name || ''));
    if (!names.some((name) => deviceCategory.test(name))) return false;
    if (names.some((name) => accessoryCategory.test(name))) return false;
    if (accessoryName.test(decodeHtml(product.name || ''))) return false;
    return true;
  });

  const products = selectedProducts.map((product) => normalizeProduct(product, scrapedAt));
  const unresolvedBrandCount = products.filter((product) => !product.brand).length;
  const unresolvedRoleCount = products.filter((product) => product.catalog_role === 'catalog_item_unclassified').length;
  const output = {
    schema_version: 1,
    title: 'Nova-Air HVAC product listing snapshot',
    scraped_at: scrapedAt,
    product_knowledge_sharing: {
      authorized_tenants: ['FavorCool', 'FourthGrid (OptiGrid product development)'],
      allowed_content: 'Public equipment listings and product specifications, with source provenance.',
      excluded_content: 'FavorCool customer, job, staff, quote, and installation-history data.',
    },
    source: {
      name: 'Nova-Air',
      storefront: 'https://www.nova-air.be/winkel/',
      public_api: `${API}?per_page=${PAGE_SIZE}&page={n}`,
      source_product_count: firstPage.total,
      source_page_count: firstPage.totalPages,
      extracted_device_listing_count: products.length,
      notes: [
        'This snapshot covers Nova-Air product listings assigned to HVAC equipment categories; accessories and tools are excluded.',
        'The listing API exposes retailer attributes, not a complete manufacturer-verified technical dossier.',
        'Missing prices are deliberately preserved as unavailable; account-specific pricing must be obtained from Nova-Air.',
        'Indoor/outdoor unit compatibility and installation requirements are not inferred from product names.',
        'Unresolved brands and product roles require human review before planner use.',
      ],
    },
    quality_summary: {
      unresolved_brand_count: unresolvedBrandCount,
      unresolved_role_count: unresolvedRoleCount,
      manufacturer_verified_count: 0,
      planner_ready_count: 0,
    },
    products,
  };

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Saved ${products.length} HVAC catalog listings to ${path.relative(root, outputPath)}`);
  console.log(`Source reports ${firstPage.total} total products across ${firstPage.totalPages} pages.`);
  console.log(`Unresolved brands: ${unresolvedBrandCount}; unclassified roles: ${unresolvedRoleCount}.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
