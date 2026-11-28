export function isExplicitAppointmentAgreement(message: string): boolean {
  const text = message.trim();
  if (!text || /\b(nee|neen|niet akkoord|annuleer|andere datum|andere dag|later|vroeger|past niet|komt niet uit)\b/i.test(text)) return false;
  return /\b(ja|akkoord|bevestig|bevestigd|definitief akkoord)\b/i.test(text);
}

