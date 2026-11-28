import assert from 'node:assert/strict';
import test from 'node:test';
import { WHATSAPP_PRECONSENT_APPOINTMENT_STATUS, WHATSAPP_PRECONSENT_JOB_STATUS, WHATSAPP_SLOT_TTL_MS, isWhatsAppAppointmentBooked, isWhatsAppSlotExpired, whatsappSlotExpiresAt } from './whatsapp-reservation.ts';

test('WhatsApp test proposals expire exactly 48 hours after creation', () => {
  const createdAt = Date.parse('2026-11-28T12:00:00.000Z');
  const expiry = whatsappSlotExpiresAt(createdAt);
  assert.equal(Date.parse(expiry), createdAt + 48 * 60 * 60 * 1000);
  assert.equal(WHATSAPP_SLOT_TTL_MS, 48 * 60 * 60 * 1000);
  assert.equal(isWhatsAppSlotExpired(expiry, createdAt + WHATSAPP_SLOT_TTL_MS - 1), false);
  assert.equal(isWhatsAppSlotExpired(expiry, createdAt + WHATSAPP_SLOT_TTL_MS), true);
});

test('missing, invalid and expired timestamps fail closed', () => {
  assert.equal(isWhatsAppSlotExpired(undefined, 0), true);
  assert.equal(isWhatsAppSlotExpired('not-a-time', 0), true);
  assert.equal(isWhatsAppSlotExpired('2026-11-28T11:59:59.000Z', Date.parse('2026-11-28T12:00:00.000Z')), true);
});

test('pre-consent options remain proposals and create no booked appointments', () => {
  const statuses: string[] = [WHATSAPP_PRECONSENT_APPOINTMENT_STATUS];
  assert.equal(WHATSAPP_PRECONSENT_JOB_STATUS, 'ongepland');
  assert.equal(statuses.filter((status) => status === 'voorstel').length, 1);
  assert.equal(statuses.filter((status) => status === 'gereserveerd').length, 0);
  assert.equal(statuses.filter((status) => status === 'bevestigd').length, 0);
  assert.equal(statuses.some(isWhatsAppAppointmentBooked), false);
});
