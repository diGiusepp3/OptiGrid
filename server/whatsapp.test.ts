import assert from 'node:assert/strict';
import test from 'node:test';
import { isAllowedWhatsAppCustomerNumber, normalizeWhatsAppPhone, whatsappManager, WHATSAPP_PLANNER_NUMBER } from './whatsapp.ts';
import { isExplicitAppointmentAgreement } from './whatsapp-conversation.ts';

test('WhatsApp transport does not connect when the server module is imported', () => {
  assert.equal(whatsappManager.getStatus().state, 'not_connected');
  assert.equal(whatsappManager.getStatus().qr_data_url, null);
});

test('incoming customer allowlist accepts only the one approved client number', () => {
  assert.equal(normalizeWhatsAppPhone('+32 478 11 84 30'), '32478118430');
  assert.equal(isAllowedWhatsAppCustomerNumber('+32 478 11 84 30'), true);
  assert.equal(isAllowedWhatsAppCustomerNumber(WHATSAPP_PLANNER_NUMBER), false);
  assert.equal(isAllowedWhatsAppCustomerNumber('+32470000000'), false);
});

test('a preferred date is not appointment approval; an explicit yes is', () => {
  assert.equal(isExplicitAppointmentAgreement('1'), false);
  assert.equal(isExplicitAppointmentAgreement('Dinsdag past goed.'), false);
  assert.equal(isExplicitAppointmentAgreement('Ja, die datum past'), true);
  assert.equal(isExplicitAppointmentAgreement('Nee, later graag'), false);
  assert.equal(isExplicitAppointmentAgreement('Ja, maar graag een andere datum'), false);
});
