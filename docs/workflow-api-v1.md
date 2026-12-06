# Planning Workflow API v1

This contract implements the OptiGrid masterplan v1.3 workflow on the existing Express/MySQL stack. It is an OptiGrid API contract only; it does not claim or implement a Nova Connect integration.

## Workflow states

`nieuw_binnengekomen` → `in_voorbereiding` → `ai_planner` → `in_afwachting` → `ingepland`.

The server validates state and `workflow_version` for every transition. A planning action requires an attached site photo. Photo presence is checked; neither upload nor the scheduler claims that the route markings were visually verified. An approved advice is required to create a customer link. Only the customer confirmation endpoint can transition an awaiting job to `ingepland`.

## Authenticated endpoints

- `GET /api/workflow/jobs?companyId=` returns `{ jobs: WorkflowJob[] }`. Each job appears once and includes `workflow_status`, `workflow_version`, `latest_advice_id`, `latest_advice_status`, `proposed_team_name`, `missing_information`, and `next_action` alongside the dossier card fields.
- `POST /api/jobs/:id/workflow` accepts `{ company_id, to_status, expected_version }`. Direct movement to `in_afwachting` or `ingepland` is rejected.
- `POST /api/jobs/:id/planning-advice` accepts `{ company_id }`, moves a prepared job into `ai_planner`, runs the existing deterministic scheduling engine synchronously, then persists the planning run and a versioned pending advice. It returns `{ advice, run_id, workflow_steps, events }`. It does not create a capacity hold.
- `POST /api/jobs/:id/planning-advice/:adviceId/decision` accepts `{ company_id, decision, expected_version, notes?, adjustments? }`. `approve` creates a one-time booking URL and moves the job into `in_afwachting`; `reject` and `return` send it back to preparation; `adjust` creates a new advice version and requires subsequent approval.
- `GET /api/workflow/jobs/:id/events?run_id=` returns persisted workflow audit events and scheduler run events. The planner currently runs synchronously, so the response is a completed snapshot rather than an event stream during calculation.

## Customer booking link

The link is `/boeken/:token`; its API handlers are public, token-scoped and registered before authenticated middleware. Token values are 256-bit random values; only SHA-256 hashes are stored. The default expiry is 168 hours and can be configured with `BOOKING_LINK_TTL_HOURS` (1–720 hours). Configure `PUBLIC_APP_URL` to the public OptiGrid origin in hosted environments.

- `GET /api/public/booking/:token` returns a minimal job summary, approved advice summary and expiry. After booking it returns only the appointment receipt.
- `GET /api/public/booking/:token/slots?from=YYYY-MM-DD&to=YYYY-MM-DD` uses a half-open `[from,to)` range of at most 14 days and the existing strict scheduler. It returns only `{ slots: [{ start_iso, end_iso, label }] }`; team and staff data remain private.
- `POST /api/public/booking/:token/confirm` accepts `{ start_iso, end_iso, idempotency_key }`. It locks the company and its appointment capacity rows, re-runs current strict planning checks, then inserts the confirmed appointment, updates the workflow and writes audit events in one MySQL transaction. Same-key/same-request retries return the stored receipt. Key reuse with a different request is rejected.

Expected token errors: 404 invalid/revoked, 410 expired, 409 changed advice/state, 409 slot conflict with refreshed slots, 409 site photo required, and 429 rate limit. Responses use `Cache-Control: no-store` and `Referrer-Policy: no-referrer`. The handlers never send email or WhatsApp; communication outbox/transport integration remains a separate approved step.

## Persistence and migration

New tables store advice versions, booking-link hashes, and workflow events. Existing `jobs` receive `workflow_status` and `workflow_version`; the one-time backfill maps confirmed jobs to `ingepland`, old proposal/reservation jobs to `ai_planner`, info/exception jobs to preparation, and other jobs to new intake. This backfill only runs when the new column is first added. `appointments.idempotency_key` is nullable and uniquely indexed per company.

The app seeds missing preliminary-duration configuration values (60 fixed minutes + 180 per indoor unit, experienced crew size 2) without overwriting existing company values. The deterministic solver consumes these values only for a known unit count within the company's configured limit (up to 7 BU) when no stronger duration source exists. It records the fallback source and unknown confidence; it is not a measured FavorCool rule.

## Verification limits

Pure contract tests cover token hashing/expiry, state transitions, approved-team matching and idempotency request matching. MySQL locking, concurrent confirmation, tenant isolation and migration/backfill still require integration tests against a disposable MySQL database. No production release is performed by this change.
