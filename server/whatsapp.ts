import makeWASocket, { DisconnectReason, useMultiFileAuthState, type WASocket } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export type WhatsAppState = 'not_connected' | 'connecting' | 'waiting_for_qr' | 'connected' | 'stopped' | 'error';
export type IncomingWhatsAppMessage = {
  id: string;
  sender: string;
  text: string;
  timestamp: string;
};

type SocketLike = Pick<WASocket, 'ev' | 'user' | 'logout' | 'end' | 'sendMessage'>;
type OpenSocket = () => Promise<{ socket: SocketLike; saveCreds?: () => Promise<void> }>;
type Timer = ReturnType<typeof setTimeout>;
type WhatsAppManagerOptions = {
  plannerNumber?: string;
  openSocket?: OpenSocket;
  resetLoggedOutSession?: () => Promise<void>;
  persistConnectIntent?: (enabled: boolean) => Promise<void>;
  readConnectIntent?: () => Promise<boolean>;
  makeQrDataUrl?: (qr: string) => Promise<string>;
  schedule?: (callback: () => void, delay: number) => Timer;
  cancel?: (timer: Timer) => void;
  retryBaseMs?: number;
  retryMaxMs?: number;
  maxReconnectAttempts?: number;
};

export const normalizeWhatsAppPhone = (value: string) => value.replace(/\D/g, '').replace(/^00/, '');
export const WHATSAPP_PLANNER_NUMBER = process.env.WHATSAPP_PLANNER_NUMBER || '';
export const WHATSAPP_CUSTOMER_CONTACT_NUMBER = process.env.WHATSAPP_CUSTOMER_CONTACT_NUMBER || '';
export const WHATSAPP_TEST_NUMBER = process.env.WHATSAPP_TEST_NUMBER || '';
export type WhatsAppSendMode = 'SIMULATIE' | 'TEST' | 'DEMO' | 'PRODUCTIE';

export function normalizeWhatsAppE164(value: string, defaultCountry = 'BE'): string | null {
  let digits = normalizeWhatsAppPhone(String(value || '').trim());
  if (defaultCountry === 'BE' && digits.startsWith('0') && digits.length === 10) digits = `32${digits.slice(1)}`;
  if (!digits || digits.length < 8 || digits.length > 15 || digits.startsWith('0')) return null;
  return `+${digits}`;
}

export function resolveWhatsAppRecipient(params: {
  mode: WhatsAppSendMode;
  requested?: string;
  customerPhone?: string;
  consent?: boolean;
}): { recipient: string | null; reason: string } {
  if (params.mode === 'SIMULATIE') return { recipient: null, reason: 'Simulatie: er wordt niets verzonden.' };
  if (params.mode === 'TEST') {
    const recipient = normalizeWhatsAppE164(process.env.WHATSAPP_TEST_NUMBER || '');
    return recipient ? { recipient, reason: 'Geconfigureerd testnummer.' } : { recipient: null, reason: 'WHATSAPP_TEST_NUMBER ontbreekt of is ongeldig.' };
  }
  const demos = (process.env.WHATSAPP_DEMO_APPROVED_NUMBERS || '').split(',').map((phone) => normalizeWhatsAppE164(phone)).filter((phone): phone is string => Boolean(phone));
  if (params.mode === 'DEMO') {
    const requested = normalizeWhatsAppE164(params.requested || '');
    return requested && demos.includes(requested) ? { recipient: requested, reason: 'Goedgekeurd demo-nummer.' } : { recipient: null, reason: 'Demo-ontvanger staat niet op WHATSAPP_DEMO_APPROVED_NUMBERS.' };
  }
  const recipient = normalizeWhatsAppE164(params.customerPhone || '');
  if (!recipient || params.consent !== true) return { recipient: null, reason: 'Productieverzending vereist een geldig klantnummer en expliciete WhatsApp-toestemming.' };
  return { recipient, reason: 'Klantnummer met expliciete toestemming.' };
}

export function isAllowedWhatsAppCustomerNumber(value: string): boolean {
  const normalized = normalizeWhatsAppE164(value);
  if (!normalized) return false;
  const testNumber = normalizeWhatsAppE164(process.env.WHATSAPP_TEST_NUMBER || '');
  if (testNumber && normalized === testNumber) return true;
  return (process.env.WHATSAPP_DEMO_APPROVED_NUMBERS || '').split(',').some((phone) => normalizeWhatsAppE164(phone) === normalized);
}

/** Indicates the provider call was not made, so an outbox row is safe to retry. */
export class WhatsAppNotDispatchedError extends Error {
  public readonly safeToRetry = true;
}

/** Resolve only an explicit phone-number JID. LIDs are accepted only when Baileys supplies a phone JID alias. */
export function resolveWhatsAppPhoneJid(remoteJid: string | null | undefined, remoteJidAlt?: string | null): string | null {
  const candidates = [remoteJid, remoteJidAlt];
  for (const candidate of candidates) {
    if (!candidate || !candidate.endsWith('@s.whatsapp.net')) continue;
    const local = candidate.slice(0, -'@s.whatsapp.net'.length).split(':')[0];
    const number = normalizeWhatsAppPhone(local);
    if (number) return number;
  }
  return null;
}

function sessionDirectory(): string {
  return path.resolve(process.env.OPTIGRID_WHATSAPP_SESSION_DIR || path.join(os.homedir(), '.local', 'share', 'optigrid', 'whatsapp-session'));
}

function assertSessionOutsideProject(sessionDir: string): void {
  const relative = path.relative(path.resolve(process.cwd()), sessionDir);
  if (relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))) {
    throw new Error('WhatsApp-sessiemap moet buiten de Git-projectmap staan.');
  }
}

function connectIntentFile(): string {
  const sessionDir = sessionDirectory();
  assertSessionOutsideProject(sessionDir);
  return `${sessionDir}.connect-intent`;
}

async function persistDefaultConnectIntent(enabled: boolean): Promise<void> {
  const sessionDir = sessionDirectory();
  assertSessionOutsideProject(sessionDir);
  const intentPath = connectIntentFile();
  const parent = path.dirname(intentPath);
  await fs.mkdir(parent, { recursive: true, mode: 0o700 });
  const tempPath = `${intentPath}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tempPath, enabled ? 'enabled\n' : 'disabled\n', { encoding: 'utf8', mode: 0o600 });
  await fs.chmod(tempPath, 0o600);
  await fs.rename(tempPath, intentPath);
  await fs.chmod(intentPath, 0o600);
}

async function readDefaultConnectIntent(): Promise<boolean> {
  try {
    const intent = await fs.readFile(connectIntentFile(), 'utf8');
    return intent.trim() === 'enabled';
  } catch {
    return false;
  }
}

async function resetBaileysSession(): Promise<void> {
  const sessionDir = sessionDirectory();
  assertSessionOutsideProject(sessionDir);
  await fs.rm(sessionDir, { recursive: true, force: true });
  await fs.mkdir(sessionDir, { recursive: true, mode: 0o700 });
  await fs.chmod(sessionDir, 0o700);
}

async function openBaileysSocket(): Promise<{ socket: SocketLike; saveCreds: () => Promise<void> }> {
  const sessionDir = sessionDirectory();
  assertSessionOutsideProject(sessionDir);
  await fs.mkdir(sessionDir, { recursive: true, mode: 0o700 });
  await fs.chmod(sessionDir, 0o700);
  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
  const socket = makeWASocket({
    auth: state,
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    browser: ['OptiGrid', 'Chrome', '1.0.0'],
    syncFullHistory: false,
    // The test connector only needs live appointment replies; skip WhatsApp history replay.
    shouldSyncHistoryMessage: () => false,
  });
  const tighten = async (directory: string): Promise<void> => {
    await fs.chmod(directory, 0o700).catch(() => undefined);
    const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
    await Promise.all(entries.map(async (entry) => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await fs.chmod(fullPath, 0o700).catch(() => undefined);
        await tighten(fullPath);
      } else if (entry.isFile()) {
        await fs.chmod(fullPath, 0o600).catch(() => undefined);
      }
    }));
  };
  await tighten(sessionDir);
  socket.ev.on('creds.update', async () => {
    await saveCreds();
    await tighten(sessionDir);
  });
  // Credentials remain under the private user data directory. Tighten again after successful auth.
  return { socket, saveCreds: async () => { await saveCreds(); await tighten(sessionDir); } };
}

export class WhatsAppManager {
  private socket: SocketLike | null = null;
  private qrDataUrl: string | null = null;
  private state: WhatsAppState = 'not_connected';
  private detail = 'WhatsApp is nog niet gekoppeld.';
  private connectedNumber: string | null = null;
  private messageHandler: ((message: IncomingWhatsAppMessage) => Promise<void>) | null = null;
  private manualStop = false;
  private generation = 0;
  private sessionLoggedOut = false;
  private retryCount = 0;
  private reconnectTimer: Timer | null = null;
  private startPromise: Promise<ReturnType<WhatsAppManager['getStatus']>> | null = null;
  private readonly openSocket: OpenSocket;
  private readonly resetLoggedOutSession: () => Promise<void>;
  private readonly persistConnectIntent: (enabled: boolean) => Promise<void>;
  private readonly readConnectIntent: () => Promise<boolean>;
  private intentWrite = Promise.resolve();
  private readonly makeQrDataUrl: (qr: string) => Promise<string>;
  private readonly schedule: (callback: () => void, delay: number) => Timer;
  private readonly cancel: (timer: Timer) => void;
  private readonly retryBaseMs: number;
  private readonly retryMaxMs: number;
  private readonly maxReconnectAttempts: number;
  private readonly plannerNumber: string;

  public constructor(options: WhatsAppManagerOptions = {}) {
    this.plannerNumber = options.plannerNumber ?? WHATSAPP_PLANNER_NUMBER;
    this.openSocket = options.openSocket || openBaileysSocket;
    this.resetLoggedOutSession = options.resetLoggedOutSession || resetBaileysSession;
    this.persistConnectIntent = options.persistConnectIntent || persistDefaultConnectIntent;
    this.readConnectIntent = options.readConnectIntent || readDefaultConnectIntent;
    this.makeQrDataUrl = options.makeQrDataUrl || ((qr) => QRCode.toDataURL(qr, { errorCorrectionLevel: 'M', margin: 2, width: 300 }));
    this.schedule = options.schedule || ((callback, delay) => setTimeout(callback, delay));
    this.cancel = options.cancel || clearTimeout;
    this.retryBaseMs = options.retryBaseMs ?? 1_000;
    this.retryMaxMs = options.retryMaxMs ?? 60_000;
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? 8;
  }

  public onMessage(handler: (message: IncomingWhatsAppMessage) => Promise<void>) {
    this.messageHandler = handler;
  }

  public getStatus() {
    return {
      state: this.state,
      detail: this.detail,
      qr_data_url: this.qrDataUrl,
      planner_number: this.plannerNumber,
      client_number: WHATSAPP_TEST_NUMBER,
      connected_number: this.connectedNumber,
    };
  }

  public async start() {
    if (this.socket && (this.state === 'connecting' || this.state === 'waiting_for_qr' || this.state === 'connected')) return this.getStatus();
    if (this.startPromise) return this.startPromise;
    this.cancelReconnect();
    this.manualStop = false;
    this.retryCount = 0;
    const resetSession = this.sessionLoggedOut;
    this.sessionLoggedOut = false;
    this.qrDataUrl = null;
    this.connectedNumber = null;
    this.state = 'connecting';
    this.detail = 'WhatsApp-verbinding wordt gestart; wacht op QR-code.';
    const operation = (async () => {
      await this.writeConnectIntent(true);
      if (this.manualStop) return this.getStatus();
      return this.connect(resetSession);
    })();
    this.startPromise = operation;
    try {
      return await this.startPromise;
    } finally {
      this.startPromise = null;
    }
  }

  /** Resume only a previously opted-in session after the application has initialized its database. */
  public async restoreAfterRestart(): Promise<{ restored: boolean; status: ReturnType<WhatsAppManager['getStatus']> }> {
    if (!await this.readConnectIntent()) return { restored: false, status: this.getStatus() };
    const status = await this.start();
    return { restored: true, status };
  }

  private writeConnectIntent(enabled: boolean): Promise<void> {
    const write = this.intentWrite.then(() => this.persistConnectIntent(enabled));
    this.intentWrite = write.catch(() => undefined);
    return write;
  }

  private async connect(resetSession = false): Promise<ReturnType<WhatsAppManager['getStatus']>> {
    if (this.manualStop) return this.getStatus();
    const generation = ++this.generation;
    this.state = 'connecting';
    try {
      if (resetSession) await this.resetLoggedOutSession();
      const { socket } = await this.openSocket();
      if (generation !== this.generation || this.manualStop) {
        await socket.end(undefined);
        return this.getStatus();
      }
      this.socket = socket;
      socket.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
        if (generation !== this.generation || this.manualStop) return;
        if (qr) {
          this.qrDataUrl = await this.makeQrDataUrl(qr);
          this.state = 'waiting_for_qr';
          this.detail = 'Scan deze QR met de plannertelefoon via WhatsApp > Gekoppelde apparaten.';
        }
        if (connection === 'open') {
          const rawNumber = String(socket.user?.id || '').split('@')[0].split(':')[0];
          const connected = normalizeWhatsAppPhone(rawNumber);
          const expected = normalizeWhatsAppPhone(this.plannerNumber);
          if (!connected || connected !== expected) {
            this.state = 'error';
            this.detail = 'De gekoppelde WhatsApp is niet het toegestane plannernummer; sessie wordt gesloten.';
            this.connectedNumber = connected ? `+${connected}` : null;
            this.socket = null;
            this.generation++;
            void this.writeConnectIntent(false).catch(() => undefined);
            await socket.logout().catch(() => undefined);
            return;
          }
          this.state = 'connected';
          this.detail = 'WhatsApp is verbonden met het toegestane plannernummer.';
          this.connectedNumber = `+${connected}`;
          this.qrDataUrl = null;
          this.retryCount = 0;
        }
        if (connection === 'close') {
          if (this.socket === socket) this.socket = null;
          this.qrDataUrl = null;
          const code = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
          const loggedOut = code === DisconnectReason.loggedOut;
          this.sessionLoggedOut = loggedOut;
          this.connectedNumber = null;
          this.state = this.manualStop ? 'stopped' : loggedOut ? 'not_connected' : 'error';
          this.detail = this.manualStop
            ? 'WhatsApp-verbinding handmatig gestopt.'
            : loggedOut
              ? 'WhatsApp-sessie is afgemeld. Koppel opnieuw met een QR-code.'
              : 'WhatsApp-verbinding is verbroken; er wordt opnieuw verbinding gemaakt.';
          if (loggedOut) void this.writeConnectIntent(false).catch(() => undefined);
          if (!this.manualStop && !loggedOut) this.scheduleReconnect();
        }
      });
      socket.ev.on('messages.upsert', async ({ type, messages }) => {
        if (type !== 'notify' || generation !== this.generation || this.state !== 'connected') return;
        for (const message of messages) {
          if (!message.key.id || message.key.fromMe) continue;
          const remoteJid = String(message.key.remoteJid || '');
          const sender = resolveWhatsAppPhoneJid(remoteJid, (message.key as { remoteJidAlt?: string }).remoteJidAlt);
          if (!sender || !isAllowedWhatsAppCustomerNumber(sender)) continue;
          const body = message.message?.conversation
            || message.message?.extendedTextMessage?.text
            || message.message?.buttonsResponseMessage?.selectedDisplayText
            || message.message?.listResponseMessage?.title
            || '';
          if (!body.trim()) continue;
          const timestamp = Number(message.messageTimestamp || Math.floor(Date.now() / 1000));
          try {
            await this.messageHandler?.({
              id: message.key.id,
              sender: `+${sender}`,
              text: body.trim(),
              timestamp: new Date(timestamp * 1000).toISOString(),
            });
          } catch (error) {
            this.detail = `Bericht kon niet duurzaam worden opgeslagen: ${error instanceof Error ? error.message : 'onbekende fout'}`;
          }
        }
      });
      return this.getStatus();
    } catch (error) {
      if (generation === this.generation && !this.manualStop) {
        this.socket = null;
        this.state = 'error';
        this.detail = error instanceof Error ? error.message : 'WhatsApp-sessie starten is mislukt.';
        this.scheduleReconnect();
      }
      return this.getStatus();
    }
  }

  private scheduleReconnect() {
    if (this.manualStop || this.sessionLoggedOut || this.reconnectTimer || this.retryCount >= this.maxReconnectAttempts) return;
    const delay = Math.min(this.retryBaseMs * (2 ** this.retryCount), this.retryMaxMs);
    this.retryCount++;
    this.reconnectTimer = this.schedule(() => {
      this.reconnectTimer = null;
      if (!this.manualStop && !this.sessionLoggedOut && !this.socket) void this.connect();
    }, delay);
  }

  private cancelReconnect() {
    if (this.reconnectTimer) this.cancel(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  public async stop() {
    this.manualStop = true;
    this.cancelReconnect();
    this.generation++;
    const socket = this.socket;
    this.socket = null;
    this.qrDataUrl = null;
    this.connectedNumber = null;
    this.state = 'stopped';
    this.detail = 'WhatsApp-verbinding handmatig gestopt; gekoppelde sessie blijft beveiligd opgeslagen.';
    await this.writeConnectIntent(false).catch((error) => {
      this.detail = `WhatsApp is gestopt, maar de herstelvoorkeur kon niet worden opgeslagen: ${error instanceof Error ? error.message : 'onbekende fout'}`;
    });
    if (socket) await socket.end(undefined);
    return this.getStatus();
  }

  public async sendToRecipient(recipient: string, text: string, explicitlyConsentedProduction = false) {
    if (!this.socket || this.state !== 'connected') throw new WhatsAppNotDispatchedError('WhatsApp is niet verbonden.');
    const normalizedText = text.trim();
    if (!normalizedText || normalizedText.length > 4000) throw new WhatsAppNotDispatchedError('Bericht moet 1 tot 4000 tekens bevatten.');
    if (!explicitlyConsentedProduction && !isAllowedWhatsAppCustomerNumber(recipient)) throw new WhatsAppNotDispatchedError('Ontvanger is niet vooraf goedgekeurd voor test- of demoverzending.');
    const normalizedRecipient = normalizeWhatsAppE164(recipient);
    if (!normalizedRecipient) throw new WhatsAppNotDispatchedError('Ontvanger is geen geldig E.164-nummer.');
    const jid = `${normalizedRecipient.slice(1)}@s.whatsapp.net`;
    return this.socket.sendMessage(jid, { text: normalizedText });
  }
}

export const whatsappManager = new WhatsAppManager();
