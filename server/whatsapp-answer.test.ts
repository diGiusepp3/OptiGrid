import assert from 'node:assert/strict';
import test from 'node:test';
import { isWhatsAppCustomerAnswerComplete } from './whatsapp-answer.ts';

test('short clear answers complete yes/no and count questions', () => {
  assert.equal(isWhatsAppCustomerAnswerComplete('Is er een vrije buitenmuur?', 'Ja'), true);
  assert.equal(isWhatsAppCustomerAnswerComplete('Hoeveel binnenunits?', '2'), true);
});

test('vague acknowledgements do not complete open questions', () => {
  assert.equal(isWhatsAppCustomerAnswerComplete('Waar staat het toestel?', 'Ok'), false);
  assert.equal(isWhatsAppCustomerAnswerComplete('Waar staat het toestel?', 'Geen idee'), false);
  assert.equal(isWhatsAppCustomerAnswerComplete('Waar staat het toestel?', 'Misschien'), false);
  assert.equal(isWhatsAppCustomerAnswerComplete('Is er een vrije buitenmuur?', 'Misschien'), false);
});

test('substantive open answers are accepted', () => {
  assert.equal(isWhatsAppCustomerAnswerComplete('Waar staat het toestel?', 'Het toestel staat op zolder'), true);
  assert.equal(isWhatsAppCustomerAnswerComplete('Welke toegang is beschikbaar?', 'De lift is bruikbaar op één verdieping'), true);
});
