const vagueAnswers = new Set([
  'ok', 'okay', 'goed', 'prima', 'misschien', 'geen idee', 'weet ik niet', 'maakt niet uit', 'ik weet het niet', 'nvt', 'n.v.t.',
]);

export function isWhatsAppCustomerAnswerComplete(question: string, answer: string): boolean {
  const value = answer.trim().toLocaleLowerCase('nl-BE').replace(/[.!?]+$/g, '').trim();
  if (!value || vagueAnswers.has(value)) return false;
  const asksYesNo = /^(?:is|zijn|heeft|heeft u|beschikt u|kan|kunt u|mag|moet|wordt|heeft de klant|is er|zijn er)\b/i.test(question.trim());
  if (asksYesNo) return /^(?:ja|nee|neen|zeker|klopt|niet|dat klopt|dat is juist|dat is niet juist)(?:\b|$)/i.test(value);
  const asksForCount = /hoeveel|aantal|nummer|welke|wat voor|welk type|model/i.test(question);
  if (asksForCount && /^(?:\d+(?:[.,]\d+)?|[\p{L}\p{N}][\p{L}\p{N}-]{2,})$/iu.test(value)) return true;
  const words = value.match(/[\p{L}\p{N}]+/gu) || [];
  return words.length >= 2 || value.length >= 8;
}
