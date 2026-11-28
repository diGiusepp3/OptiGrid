import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const MAXMEM = 64 * 1024 * 1024;

function derive(password: string, salt: Buffer, cost = SCRYPT_N, blockSize = SCRYPT_R, parallelization = SCRYPT_P): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { N: cost, r: blockSize, p: parallelization, maxmem: MAXMEM }, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

export function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string') return 'Wachtwoord is verplicht.';
  if (password.length < 14) return 'Gebruik een wachtwoord van minstens 14 tekens.';
  if (password.length > 128) return 'Wachtwoord mag maximaal 128 tekens bevatten.';
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await derive(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const [algorithm, nRaw, rRaw, pRaw, saltHex, hashHex, extra] = encoded.split('$');
  if (algorithm !== 'scrypt' || !nRaw || !rRaw || !pRaw || !saltHex || !hashHex || extra !== undefined) return false;
  const cost = Number(nRaw);
  const blockSize = Number(rRaw);
  const parallelization = Number(pRaw);
  if (!Number.isInteger(cost) || cost < 16_384 || cost > 262_144) return false;
  if (!Number.isInteger(blockSize) || blockSize < 1 || blockSize > 16) return false;
  if (!Number.isInteger(parallelization) || parallelization < 1 || parallelization > 4) return false;
  if (!/^[a-f0-9]{32}$/i.test(saltHex) || !/^[a-f0-9]{128}$/i.test(hashHex)) return false;

  try {
    const expected = Buffer.from(hashHex, 'hex');
    const actual = await derive(password, Buffer.from(saltHex, 'hex'), cost, blockSize, parallelization);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}
