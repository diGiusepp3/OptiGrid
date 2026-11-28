export function isExplicitAppointmentAgreement(message: string): boolean {
  const text = message.trim().toLocaleLowerCase('nl-BE').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!text || /\b(nee|neen|niet akkoord|annuleer|andere datum|andere dag|later|vroeger|past niet|komt niet uit|maar|misschien|eventueel|als het kan|ik denk)\b/.test(text)) return false;
  const normalized = text.replace(/[.!?]+$/g, '').replace(/\s+/g, ' ').trim();
  return /^(?:(?:ja|jawel),?\s+)?(?:(?:ik\s+)?(?:ga\s+)?akkoord|(?:ik\s+)?bevestig(?:\s+hierbij)?|definitief akkoord)(?:\s+(?:met\s+)?(?:deze\s+)?(?:afspraak|datum|tijdslot))?(?:\s+definitief)?$/.test(normalized);
}

