import test from 'node:test';
import assert from 'node:assert/strict';
import { approvedTeamMatches, canTransitionWorkflow, deriveBookingToken, hashBookingToken, idempotencyRequestMatches, isBookingLinkExpired } from './workflow-security.ts';

test('booking token hash is deterministic and does not expose raw token', () => {
  const token = 'a'.repeat(64);
  const hash = hashBookingToken(token);
  assert.equal(hash.length, 64);
  assert.match(hash, /^[a-f0-9]+$/);
  assert.notEqual(hash, token);
  assert.equal(hashBookingToken(token), hash);
});

test('derived booking link tokens are repeatable, scoped to a link and never stored as hashes', () => {
  const secret = 'secure-session-secret-for-isolated-test-123456';
  const token = deriveBookingToken('link-a', secret);
  assert.equal(token.length, 64);
  assert.equal(deriveBookingToken('link-a', secret), token);
  assert.notEqual(deriveBookingToken('link-b', secret), token);
  assert.notEqual(hashBookingToken(token), token);
  assert.throws(() => deriveBookingToken('link-a', 'short'));
});

test('booking expiry treats invalid or elapsed timestamps as expired', () => {
  assert.equal(isBookingLinkExpired('invalid', Date.now()), true);
  assert.equal(isBookingLinkExpired(new Date(1000).toISOString(), 1000), true);
  assert.equal(isBookingLinkExpired(new Date(2000).toISOString(), 1000), false);
});

test('workflow transitions reject bypasses to waiting or scheduled', () => {
  assert.equal(canTransitionWorkflow('nieuw_binnengekomen', 'in_voorbereiding'), true);
  assert.equal(canTransitionWorkflow('in_voorbereiding', 'ai_planner'), true);
  assert.equal(canTransitionWorkflow('ai_planner', 'in_afwachting'), false);
  assert.equal(canTransitionWorkflow('in_afwachting', 'ingepland'), false);
  assert.equal(canTransitionWorkflow('ongepland', 'ingepland'), false);
});

test('approved dynamic and fixed teams match exact technician membership', () => {
  const slot = { team_id: null, technician_ids: ['tech-b', 'tech-a'] };
  assert.equal(approvedTeamMatches(slot, [{ team_id: null, technician_ids: ['tech-a', 'tech-b'] }]), true);
  assert.equal(approvedTeamMatches(slot, [{ team_id: null, technician_ids: ['tech-a'] }]), false);
  assert.equal(approvedTeamMatches(slot, [{ team_id: 'fixed', technician_ids: ['tech-a', 'tech-b'] }]), false);
});

test('idempotency receipt matches only the same job and exact slot', () => {
  const existing = { job_id: 'job-a', start_iso: '2026-12-01T08:00:00+01:00', end_iso: '2026-12-01T12:00:00+01:00' };
  assert.equal(idempotencyRequestMatches(existing, existing), true);
  assert.equal(idempotencyRequestMatches(existing, { ...existing, job_id: 'job-b' }), false);
  assert.equal(idempotencyRequestMatches(existing, { ...existing, start_iso: '2026-12-01T13:00:00+01:00' }), false);
});
