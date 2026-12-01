import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { isAllowedWhatsAppCustomerNumber, normalizeWhatsAppPhone, resolveWhatsAppPhoneJid, WhatsAppManager, whatsappManager, WHATSAPP_PLANNER_NUMBER } from './whatsapp.ts';
import { staleWhatsAppProcessingStatus } from './whatsapp-queue.ts';
import { isExplicitAppointmentAgreement } from './whatsapp-conversation.ts';
import { interpretWhatsAppMessage } from './whatsapp-intelligence.ts';

test('WhatsApp transport does not connect when the server module is imported', () => {
  assert.equal(whatsappManager.getStatus().state, 'not_connected');
  assert.equal(whatsappManager.getStatus().qr_data_url, null);
});

test('incoming customer allowlist accepts only the one approved client number', () => {
  process.env.WHATSAPP_TEST_NUMBER = '+999000000001';
  assert.equal(normalizeWhatsAppPhone('+999 000 00 00 01'), '999000000001');
  assert.equal(isAllowedWhatsAppCustomerNumber('+999 000 00 00 01'), true);
  assert.equal(isAllowedWhatsAppCustomerNumber(WHATSAPP_PLANNER_NUMBER), false);
  assert.equal(isAllowedWhatsAppCustomerNumber('+999000000002'), false);
});

test('phone allowlist resolution rejects LIDs and non-private JIDs unless a phone JID alias exists', () => {
  assert.equal(resolveWhatsAppPhoneJid('123456@lid'), null);
  assert.equal(resolveWhatsAppPhoneJid('999000000001@g.us'), null);
  assert.equal(resolveWhatsAppPhoneJid('123456@lid', '999000000001@s.whatsapp.net'), '999000000001');
  assert.equal(resolveWhatsAppPhoneJid('999000000001:4@s.whatsapp.net'), '999000000001');
});

function fakeSocket() {
  const ev = new EventEmitter();
  const socket = {
    ev,
    user: { id: `${normalizeWhatsAppPhone('+999000000003')}:1@s.whatsapp.net` },
    logout: async () => undefined,
    end: async () => undefined,
    sendMessage: async () => ({ key: { id: 'sent' } }),
  };
  return { socket, ev };
}

test('start is singleton and manual stop cancels pending reconnect', async () => {
  const created = fakeSocket();
  let openCount = 0;
  let persistedIntent: boolean | null = null;
  const scheduled: Array<{ callback: () => void; delay: number; cancelled: boolean }> = [];
  const manager = new WhatsAppManager({ plannerNumber: '+999000000003',
    openSocket: async () => { openCount++; return { socket: created.socket as never }; },
    persistConnectIntent: async (enabled) => { persistedIntent = enabled; },
    readConnectIntent: async () => false,
    schedule: (callback, delay) => { const item = { callback, delay, cancelled: false }; scheduled.push(item); return item as never; },
    cancel: (timer) => { const item = timer as unknown as { cancelled: boolean }; item.cancelled = true; },
    retryBaseMs: 100,
  });
  const [first, second] = await Promise.all([manager.start(), manager.start()]);
  assert.equal(openCount, 1);
  assert.equal(persistedIntent, true);
  assert.equal(first.state, 'connecting');
  assert.equal(second.state, 'connecting');

  created.ev.emit('connection.update', { connection: 'open' });
  assert.equal(manager.getStatus().state, 'connected');
  created.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 500 } } } });
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].delay, 100);
  assert.equal(manager.getStatus().state, 'error');

  await manager.stop();
  assert.equal(persistedIntent, false);
  assert.equal(scheduled[0].cancelled, true);
  scheduled[0].callback();
  await Promise.resolve();
  assert.equal(openCount, 1);
  assert.equal(manager.getStatus().state, 'stopped');
});

test('logged-out disconnect is distinct and does not reconnect automatically', async () => {
  const created = fakeSocket();
  let scheduled = 0;
  const manager = new WhatsAppManager({ plannerNumber: '+999000000003',
    openSocket: async () => ({ socket: created.socket as never }),
    persistConnectIntent: async () => undefined,
    readConnectIntent: async () => false,
    schedule: () => { scheduled++; return 1 as never; },
    cancel: () => undefined,
  });
  await manager.start();
  created.ev.emit('connection.update', { connection: 'open' });
  created.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } });
  assert.equal(manager.getStatus().state, 'not_connected');
  assert.match(manager.getStatus().detail, /afgemeld/);
  assert.equal(scheduled, 0);
});

test('reconnect delay grows exponentially and stops at the configured bound', async () => {
  const sockets: ReturnType<typeof fakeSocket>[] = [];
  const timers: Array<{ callback: () => void; delay: number }> = [];
  const manager = new WhatsAppManager({ plannerNumber: '+999000000003',
    openSocket: async () => {
      const created = fakeSocket();
      sockets.push(created);
      return { socket: created.socket as never };
    },
    persistConnectIntent: async () => undefined,
    readConnectIntent: async () => false,
    schedule: (callback, delay) => { const timer = { callback, delay }; timers.push(timer); return timer as never; },
    cancel: () => undefined,
    retryBaseMs: 100,
    retryMaxMs: 250,
    maxReconnectAttempts: 3,
  });
  await manager.start();
  for (let attempt = 0; attempt < 4; attempt++) {
    sockets[attempt].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 500 } } } });
    if (attempt < 3) {
      assert.equal(timers[attempt].delay, [100, 200, 250][attempt]);
      timers[attempt].callback();
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }
  assert.equal(sockets.length, 4);
  assert.equal(timers.length, 3);
});

test('restart restoration requires a persisted opt-in', async () => {
  let storedIntent = false;
  let openCount = 0;
  const notOptedIn = new WhatsAppManager({ plannerNumber: '+999000000003',
    openSocket: async () => { openCount++; return { socket: fakeSocket().socket as never }; },
    persistConnectIntent: async (enabled) => { storedIntent = enabled; },
    readConnectIntent: async () => storedIntent,
  });
  const skipped = await notOptedIn.restoreAfterRestart();
  assert.equal(skipped.restored, false);
  assert.equal(openCount, 0);

  storedIntent = true;
  const restored = await notOptedIn.restoreAfterRestart();
  assert.equal(restored.restored, true);
  assert.equal(openCount, 1);
});

test('stale queue recovery retries inbound work but never resends uncertain outbound work', () => {
  assert.equal(staleWhatsAppProcessingStatus('inbound'), 'pending');
  assert.equal(staleWhatsAppProcessingStatus('outbound'), 'uncertain');
});

test('a preferred date is not appointment approval; an explicit yes is', () => {
  assert.equal(isExplicitAppointmentAgreement('1'), false);
  assert.equal(isExplicitAppointmentAgreement('Dinsdag past goed.'), false);
  assert.equal(isExplicitAppointmentAgreement('Ja'), false);
  assert.equal(isExplicitAppointmentAgreement('Ja, die datum past'), false);
  assert.equal(isExplicitAppointmentAgreement('Ja, akkoord met deze afspraak.'), true);
  assert.equal(isExplicitAppointmentAgreement('Ik bevestig hierbij definitief.'), true);
  assert.equal(isExplicitAppointmentAgreement('Akkoord, maar liever woensdag.'), false);
  assert.equal(isExplicitAppointmentAgreement('Ja, maar een andere dag.'), false);
  assert.equal(isExplicitAppointmentAgreement('Ja, hoe lang duurt de installatie?'), false);
  assert.equal(isExplicitAppointmentAgreement('Nee, later graag'), false);
  assert.equal(isExplicitAppointmentAgreement('Ja, maar graag een andere datum'), false);
});

test('WhatsApp intelligence bounds context and resolves a Brussels weekday to offered options', async () => {
  let prompt = '';
  const result = await interpretWhatsAppMessage({
    message: 'Woensdag lukt, graag in de voormiddag.',
    now: new Date('2026-11-28T12:00:00Z'),
    context: {
      history: Array.from({ length: 30 }, (_, index) => ({ role: 'customer' as const, text: `turn-${index}` })),
      facts: { address: 'Leuven' },
      active_slots: { installatieduur: '6 uur' },
      options: [
        { id: 'mon', start_iso: '2026-11-30T08:00:00+01:00', end_iso: '2026-11-30T12:00:00+01:00' },
        { id: 'wed', start_iso: '2026-12-02T08:00:00+01:00', end_iso: '2026-12-02T12:00:00+01:00' },
      ],
      knowledge: [],
    },
    provider: async (input) => {
      prompt = input;
      return {
        intents: ['choose_option', 'other'], selected_option_ids: ['forged-id'], selected_date: '',
        customer_preferences: ['voormiddag'], knowledge_ids: ['fake-knowledge'], reply_guidance: 'ignored',
        confidence: 0.91, requires_handoff: false,
      };
    },
  });
  assert.equal(prompt.includes('turn-29'), true);
  assert.equal(prompt.includes('turn-17'), false);
  assert.deepEqual(result.selected_option_ids, ['wed']);
  assert.equal(result.selected_date, '2026-12-02');
  assert.deepEqual(result.customer_preferences, ['voormiddag']);
  assert.deepEqual(result.knowledge_ids, []);
  assert.deepEqual(result.actions, [{ type: 'select_option', option_id: 'wed' }]);
});

test('technical reply guidance is limited to supplied knowledge and unknown details hand off', async () => {
  const context = {
    knowledge: [{ id: 'k1', title: 'Elektrische aansluiting', answer_text: 'De aansluiting moet door een erkend elektricien worden gecontroleerd.' }],
  };
  const safe = await interpretWhatsAppMessage({
    message: 'Wie controleert de aansluiting?', context,
    provider: async () => ({
      intents: ['technical_question'], selected_option_ids: [], selected_date: '', customer_preferences: [],
      knowledge_ids: ['k1'], reply_guidance: 'Verzonnen modelantwoord.', confidence: 0.9, requires_handoff: false,
    }),
  });
  assert.equal(safe.reply_guidance, context.knowledge[0].answer_text);
  const unknown = await interpretWhatsAppMessage({
    message: 'Wat is de exacte zekeringwaarde?', context,
    provider: async () => ({
      intents: ['technical_question'], selected_option_ids: [], selected_date: '', customer_preferences: [],
      knowledge_ids: ['untrusted'], reply_guidance: 'De zekering is 16 A.', confidence: 0.99, requires_handoff: false,
    }),
  });
  assert.equal(unknown.reply_guidance, '');
  assert.equal(unknown.requires_handoff, true);
  assert.deepEqual(unknown.actions, [{ type: 'handoff' }]);
});

test('compound assent with an alternative or question never becomes an appointment choice', async () => {
  for (const message of ['Ja, maar graag een andere dag.', 'Ja, hoe lang duurt de installatie?']) {
    const result = await interpretWhatsAppMessage({
      message,
      context: { options: [{ id: 'slot-1', start_iso: '2026-12-02T08:00:00+01:00', end_iso: '2026-12-02T12:00:00+01:00' }] },
      provider: async () => ({
        intents: ['agree', 'choose_option', 'technical_question'], selected_option_ids: ['slot-1'], selected_date: '2026-12-02',
        customer_preferences: ['andere dag'], knowledge_ids: [], reply_guidance: 'unsupported', confidence: 0.99, requires_handoff: false,
      }),
    });
    assert.equal(result.intents.includes('agree'), false);
    assert.deepEqual(result.selected_option_ids, []);
    assert.equal(result.actions.some((action) => action.type === 'select_option'), false);
  }
});

test('a weekday preference matching several offered slots is not a slot selection', async () => {
  const result = await interpretWhatsAppMessage({
    message: 'Vrijdag na 10 uur past het best.', now: new Date('2026-11-28T12:00:00Z'),
    context: { options: [
      { id: 'fri-1', start_iso: '2026-12-04T10:00:00+01:00', end_iso: '2026-12-04T12:00:00+01:00' },
      { id: 'fri-2', start_iso: '2026-12-04T14:00:00+01:00', end_iso: '2026-12-04T16:00:00+01:00' },
    ] },
    provider: async () => ({
      intents: ['choose_option'], selected_option_ids: ['fri-1'], selected_date: '', customer_preferences: ['na 10 uur'],
      knowledge_ids: [], reply_guidance: '', confidence: 0.9, requires_handoff: false,
    }),
  });
  assert.deepEqual(result.selected_option_ids, []);
  assert.equal(result.intents.includes('choose_option'), false);
});
