import assert from 'node:assert/strict';
import test from 'node:test';
import { extractOfferFields } from './offer-extract.ts';

test('extracts only explicitly labelled customer, address, unit and product fields', () => {
  const fields = extractOfferFields('Klantnaam: Elise Test E-mail: elise@example.be Telefoon: +32 478 12 34 56 Werfadres: Industrieweg 7, 3960 Bree Binnenunits: 2 Buitenunits: 1 Product: Daikin Perfera');
  assert.deepEqual(fields, {
    customer_name: 'Elise Test',
    customer_email: 'elise@example.be',
    customer_phone: '+32478123456',
    installation_address: 'Industrieweg 7',
    postal_code: '3960',
    city: 'Bree',
    indoor_unit_count: 2,
    outdoor_unit_count: 1,
    product_name: 'Daikin Perfera',
  });
});

test('leaves unlabeled values unknown instead of guessing', () => {
  assert.deepEqual(extractOfferFields('Daikin Perfera, twee units, Industrieweg in Bree'), {});
});
