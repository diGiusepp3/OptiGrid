import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWhatsAppE164, resolveWhatsAppRecipient } from './whatsapp.ts';

test('Belgian national, international and 00-prefixed numbers normalize to E.164', () => {
  assert.equal(normalizeWhatsAppE164('0123456789'), '+32123456789');
  assert.equal(normalizeWhatsAppE164('+32 123 45 67 89'), '+32123456789');
  assert.equal(normalizeWhatsAppE164('0032123456789'), '+32123456789');
  assert.equal(normalizeWhatsAppE164('invalid'), null);
});

test('simulation never resolves a recipient; TEST uses only server configured test number', () => {
  process.env.WHATSAPP_TEST_NUMBER = '+999000000001';
  assert.deepEqual(resolveWhatsAppRecipient({ mode: 'SIMULATIE', requested: '+999000000001' }), { recipient: null, reason: 'Simulatie: er wordt niets verzonden.' });
  assert.equal(resolveWhatsAppRecipient({ mode: 'TEST', requested: '+999000000002' }).recipient, '+999000000001');
});

test('DEMO requires an approved number and PRODUCTIE requires explicit consent', () => {
  process.env.WHATSAPP_DEMO_APPROVED_NUMBERS = '+32123456788';
  assert.equal(resolveWhatsAppRecipient({ mode: 'DEMO', requested: '0123456788' }).recipient, '+32123456788');
  assert.equal(resolveWhatsAppRecipient({ mode: 'DEMO', requested: '+999000000003' }).recipient, null);
  assert.equal(resolveWhatsAppRecipient({ mode: 'PRODUCTIE', customerPhone: '+32123456788', consent: false }).recipient, null);
  assert.equal(resolveWhatsAppRecipient({ mode: 'PRODUCTIE', customerPhone: '+32123456788', consent: true }).recipient, '+32123456788');
});
