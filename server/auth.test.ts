import assert from 'node:assert/strict';
import test from 'node:test';
import { LoginThrottle, requestOriginIsSame } from './auth.ts';
import { createSessionToken, hashPassword, hashSessionToken, validatePassword, verifyPassword } from './auth-crypto.ts';

test('password hashes are salted and verify only the matching password', async () => {
  const password = 'a-long-unique-password-123';
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.equal(first.includes(password), false);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword('a-different-password', first), false);
});

test('password policy rejects short and oversized values', () => {
  assert.match(validatePassword('too-short') || '', /minstens 14/);
  assert.match(validatePassword('a'.repeat(129)) || '', /maximaal 128/);
  assert.equal(validatePassword('correct-horse-battery'), null);
});

test('session tokens are random opaque values and stored as one-way digests', () => {
  const one = createSessionToken();
  const two = createSessionToken();
  assert.equal(one.length, 43);
  assert.notEqual(one, two);
  assert.notEqual(hashSessionToken(one), one);
  assert.equal(hashSessionToken(one).length, 64);
});

test('login throttle blocks after the configured number of failures and clears on success', () => {
  const limiter = new LoginThrottle(2, 1000, 5000);
  limiter.fail(['ip:test'], 100);
  assert.equal(limiter.isBlocked(['ip:test'], 100), false);
  limiter.fail(['ip:test'], 200);
  assert.equal(limiter.isBlocked(['ip:test'], 201), true);
  assert.equal(limiter.isBlocked(['ip:test'], 5200), false);
  limiter.success(['ip:test']);
  assert.equal(limiter.isBlocked(['ip:test'], 202), false);
});

test('same-origin guard requires an exact host match and valid web protocol', () => {
  const request = (origin: string | undefined, host: string | undefined) => ({
    get: (name: string) => name === 'origin' ? origin : name === 'host' ? host : undefined,
  }) as any;
  assert.equal(requestOriginIsSame(request('https://example.test', 'example.test')), true);
  assert.equal(requestOriginIsSame(request('https://evil.test', 'example.test')), false);
  assert.equal(requestOriginIsSame(request('null', 'example.test')), false);
  assert.equal(requestOriginIsSame(request(undefined, 'example.test')), false);
});
