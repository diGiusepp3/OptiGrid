import { createHash } from 'node:crypto';

import { createHmac } from 'node:crypto';

export const workflowStates = ['nieuw_binnengekomen', 'in_voorbereiding', 'ai_planner', 'in_afwachting', 'ingepland'] as const;
export type WorkflowState = typeof workflowStates[number];
export const workflowTransitions: Readonly<Record<WorkflowState, readonly WorkflowState[]>> = {
  nieuw_binnengekomen: ['in_voorbereiding'],
  in_voorbereiding: ['nieuw_binnengekomen', 'ai_planner'],
  ai_planner: ['in_voorbereiding'],
  in_afwachting: ['in_voorbereiding'],
  ingepland: [],
};

export function hashBookingToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function deriveBookingToken(linkId: string, secret: string): string {
  if (!linkId || secret.length < 32) throw new Error('Booking token secret is not configured securely.');
  return createHmac('sha256', secret).update(`optigrid-booking-v1:${linkId}`).digest('hex');
}

export function isBookingLinkExpired(expiresAt: string, now = Date.now()): boolean {
  const expiry = Date.parse(expiresAt);
  return !Number.isFinite(expiry) || expiry <= now;
}

export function isValidWorkflowState(value: unknown): value is WorkflowState {
  return typeof value === 'string' && (workflowStates as readonly string[]).includes(value);
}

export function canTransitionWorkflow(from: string, to: string): boolean {
  return isValidWorkflowState(from) && isValidWorkflowState(to) && workflowTransitions[from].includes(to);
}

export function approvedTeamMatches(slot: { team_id: string | null; technician_ids: string[] }, teams: Array<{ team_id: string | null; technician_ids: string[] }>): boolean {
  const signature = [...slot.technician_ids].sort().join(',');
  return teams.some((team) => (team.team_id || null) === (slot.team_id || null) && [...team.technician_ids].sort().join(',') === signature);
}

export function idempotencyRequestMatches(existing: { job_id: string; start_iso: string; end_iso: string }, requested: { job_id: string; start_iso: string; end_iso: string }): boolean {
  return existing.job_id === requested.job_id && existing.start_iso === requested.start_iso && existing.end_iso === requested.end_iso;
}
