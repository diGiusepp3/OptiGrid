import makeWASocket, { DisconnectReason, useMultiFileAuthState, type WASocket } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type WhatsAppState = 'not_connected' | 'connecting' | 'waiting_for_qr' | 'connected' | 'stopped' | 'error';
export type IncomingWhatsAppMessage = {
  id: string;
  sender: string;
  text: string;
  timestamp: string;
};

export const normalizeWhatsAppPhone = (value: string) => value.replace(/\D/g, '').replace(/^00/, '');
export const WHATSAPP_PLANNER_NUMBER = process.env.WHATSAPP_PLANNER_NUMBER || '+32456207354';
export const WHATSAPP_CLIENT_NUMBER = process.env.WHATSAPP_CLIENT_NUMBER || '+32478118430';
export const isAllowedWhatsAppCustomerNumber = (value: string) => normalizeWhatsAppPhone(value) === normalizeWhatsAppPhone(WHATSAPP_CLIENT_NUMBER);

class WhatsAppManager {
  private socket: WASocket | null = null;
  private qrDataUrl: string | null = null;
  private state: WhatsAppState = 'not_connected';
  private detail = 'WhatsApp is nog niet gekoppeld.';
  private connectedNumber: string | null = null;
  private messageHandler: ((message: IncomingWhatsAppMessage) => Promise<void>) | null = null;
  private manualStop = false;
  private generation = 0;
  private sessionLoggedOut = false;

  public onMessage(handler: (message: IncomingWhatsAppMessage) => Promise<void>) {
    this.messageHandler = handler;
  }

  public getStatus() {
    return {
      state: this.state,
      detail: this.detail,
      qr_data_url: this.qrDataUrl,
      planner_number: WHATSAPP_PLANNER_NUMBER,
      client_number: WHATSAPP_CLIENT_NUMBER,
      connected_number: this.connectedNumber,
    };
  }

  private getSessionDirectory() {
    return path.resolve(process.env.OPTIGRID_WHATSAPP_SESSION_DIR || path.join(os.homedir(), '.local', 'share', 'optigrid', 'whatsapp-session'));
  }

  private async prepareSessionDirectory() {
    const sessionDir = this.getSessionDirectory();
    const relative = path.relative(path.resolve(process.cwd()), sessionDir);
    if (relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))) {
      throw new Error('WhatsApp-sessiemap moet buiten de Git-projectmap staan.');
    }
    await fs.mkdir(sessionDir, { recursive: true, mode: 0o700 });
    await fs.chmod(sessionDir, 0o700);
    return sessionDir;
  }

  private async tightenSessionPermissions(sessionDir: string) {
    await fs.chmod(sessionDir, 0o700).catch(() => undefined);
    const entries = await fs.readdir(sessionDir, { withFileTypes: true }).catch(() => []);
    await Promise.all(entries.map(async (entry) => {
      const fullPath = path.join(sessionDir, entry.name);
      if (entry.isDirectory()) {
        await fs.chmod(fullPath, 0o700).catch(() => undefined);
        await this.tightenSessionPermissions(fullPath);
      } else if (entry.isFile()) {
        await fs.chmod(fullPath, 0o600).catch(() => undefined);
      }
    }));
  }

  public async start() {
    if (this.socket && (this.state === 'connecting' || this.state === 'waiting_for_qr' || this.state === 'connected')) return this.getStatus();
    this.manualStop = false;
    const generation = ++this.generation;
    this.state = 'connecting';
    this.detail = 'WhatsApp-verbinding wordt gestart; wacht op QR-code.';
    this.qrDataUrl = null;
    this.connectedNumber = null;

    try {
      let sessionDir = await this.prepareSessionDirectory();
      if (this.sessionLoggedOut) {
        // WhatsApp has explicitly invalidated these credentials (401/loggedOut).
        // Clear only that irrecoverable session so the next user-requested connect
        // starts a fresh QR flow instead of retrying invalid credentials forever.
        await fs.rm(sessionDir, { recursive: true, force: true });
        sessionDir = await this.prepareSessionDirectory();
        this.sessionLoggedOut = false;
      }
      const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
      const socket = makeWASocket({
        auth: state,
        printQRInTerminal: false,
        markOnlineOnConnect: false,
        browser: ['OptiGrid', 'Chrome', '1.0.0'],
        syncFullHistory: false,
      });
      this.socket = socket;

      socket.ev.on('creds.update', async () => {
        await saveCreds();
        await this.tightenSessionPermissions(sessionDir);
      });

      socket.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
        if (generation !== this.generation) return;
        if (qr) {
          this.qrDataUrl = await QRCode.toDataURL(qr, { errorCorrectionLevel: 'M', margin: 2, width: 300 });
          this.state = 'waiting_for_qr';
          this.detail = 'Scan deze QR met de plannertelefoon via WhatsApp > Gekoppelde apparaten.';
        }
        if (connection === 'open') {
          const rawNumber = String(socket.user?.id || '').split('@')[0].split(':')[0];
          const connected = normalizeWhatsAppPhone(rawNumber);
          const expected = normalizeWhatsAppPhone(WHATSAPP_PLANNER_NUMBER);
          if (!connected || connected !== expected) {
            this.state = 'error';
            this.detail = 'De gekoppelde WhatsApp is niet het toegestane plannernummer; sessie wordt gesloten.';
            this.connectedNumber = connected ? `+${connected}` : null;
            this.qrDataUrl = null;
            this.socket = null;
            this.generation++;
            await socket.logout().catch(() => undefined);
            return;
          }
          this.state = 'connected';
          this.detail = 'WhatsApp is verbonden met het toegestane plannernummer.';
          this.connectedNumber = `+${connected}`;
          this.qrDataUrl = null;
          await this.tightenSessionPermissions(sessionDir);
        }
        if (connection === 'close') {
          this.socket = null;
          this.qrDataUrl = null;
          const code = (lastDisconnect?.error as any)?.output?.statusCode;
          const loggedOut = code === DisconnectReason.loggedOut;
          if (loggedOut) this.sessionLoggedOut = true;
          this.state = this.manualStop ? 'stopped' : loggedOut ? 'not_connected' : 'error';
          this.detail = this.manualStop
            ? 'WhatsApp-verbinding handmatig gestopt.'
            : loggedOut
              ? 'WhatsApp-sessie is afgemeld. Koppel opnieuw met een QR-code.'
              : 'WhatsApp-verbinding is verbroken. Start opnieuw om te verbinden.';
          this.connectedNumber = null;
        }
      });

      socket.ev.on('messages.upsert', async ({ type, messages }) => {
        if (type !== 'notify' || generation !== this.generation || this.state !== 'connected') return;
        for (const message of messages) {
          if (!message.key.id || message.key.fromMe) continue;
          const remoteJid = String(message.key.remoteJid || '');
          const sender = normalizeWhatsAppPhone(remoteJid.split('@')[0].split(':')[0]);
          if (!sender || !isAllowedWhatsAppCustomerNumber(sender)) continue;
          const body = message.message?.conversation
            || message.message?.extendedTextMessage?.text
            || message.message?.buttonsResponseMessage?.selectedDisplayText
            || message.message?.listResponseMessage?.title
            || '';
          if (!body.trim()) continue;
          await this.messageHandler?.({
            id: message.key.id,
            sender: `+${sender}`,
            text: body.trim(),
            timestamp: new Date(Number(message.messageTimestamp || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
          });
        }
      });

      await this.tightenSessionPermissions(sessionDir);
      return this.getStatus();
    } catch (error) {
      this.socket = null;
      this.state = 'error';
      this.detail = error instanceof Error ? error.message : 'WhatsApp-sessie starten is mislukt.';
      throw error;
    }
  }

  public async stop() {
    this.manualStop = true;
    this.generation++;
    const socket = this.socket;
    this.socket = null;
    this.qrDataUrl = null;
    this.connectedNumber = null;
    this.state = 'stopped';
    this.detail = 'WhatsApp-verbinding handmatig gestopt; gekoppelde sessie blijft beveiligd opgeslagen.';
    if (socket) await socket.end(undefined);
    return this.getStatus();
  }

  public async sendToApprovedClient(text: string) {
    if (!this.socket || this.state !== 'connected') throw new Error('WhatsApp is niet verbonden.');
    const normalizedText = text.trim();
    if (!normalizedText || normalizedText.length > 4000) throw new Error('Bericht moet 1 tot 4000 tekens bevatten.');
    const jid = `${normalizeWhatsAppPhone(WHATSAPP_CLIENT_NUMBER)}@s.whatsapp.net`;
    return this.socket.sendMessage(jid, { text: normalizedText });
  }
}

export const whatsappManager = new WhatsAppManager();

