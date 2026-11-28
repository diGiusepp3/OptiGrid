export const WHATSAPP_SLOT_TTL_MS = 48 * 60 * 60 * 1000;
export const WHATSAPP_PRECONSENT_APPOINTMENT_STATUS = 'voorstel' as const;
export const WHATSAPP_PRECONSENT_JOB_STATUS = 'ongepland' as const;

export function isWhatsAppAppointmentBooked(status: string): boolean {
  return status === 'gereserveerd' || status === 'bevestigd';
}

export function whatsappSlotExpiresAt(now = Date.now()): string {
  return new Date(now + WHATSAPP_SLOT_TTL_MS).toISOString();
}

export function isWhatsAppSlotExpired(expiresAt: string | undefined | null, now = Date.now()): boolean {
  if (!expiresAt) return true;
  const timestamp = Date.parse(expiresAt);
  return !Number.isFinite(timestamp) || timestamp <= now;
}
