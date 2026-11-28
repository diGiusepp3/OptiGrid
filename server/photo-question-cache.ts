import crypto from 'crypto';

export function normalizeQuestionForReuse(question: string): string {
  return question.normalize('NFKC').toLocaleLowerCase('nl-BE').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function validatedPhotoQuestionHash(photoHashes: string[], question: string): string | null {
  const hashes = [...new Set(photoHashes.filter(Boolean))].sort();
  if (hashes.length === 0 || !normalizeQuestionForReuse(question)) return null;
  return crypto.createHash('sha256').update(`${hashes.join(':')}\n${normalizeQuestionForReuse(question)}`).digest('hex');
}
