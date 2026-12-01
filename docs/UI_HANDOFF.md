# OptiGrid UI handoff — functional baseline

Updated: 2026-12-01 · Source baseline: repository `master` before this handoff update.

This document is a source-backed handoff for a frontend redesign. It records current routes and data contracts from `server/routes.ts`, `server/workflow-security.ts`, `server/schema.mysql.sql`, and `src/types.ts`. A route's presence does not imply a verified external integration or production test.

## Product and frontend areas

The frontend is a React application with these existing primary areas: Kanban/work orders, calendar, AI Planner, OptiGrid Live, customer booking, technician/team and warehouse administration, devices, tools, knowledge, AI questions, imports, WhatsApp, integrations, and Docs. React Flow (`@xyflow/react`) is already used by OptiGrid Live; do not introduce a second graph engine.

The intended handoff inventory is: Kanban; calendar; AI Planner; OptiGrid Live; AI Provider Manager; n8n monitoring views; Model Factory; Copilot; WhatsApp; customer portal; knowledge bases; Docs; and administration. The source does not establish that every future view or external integration is complete. Keep planned views visibly marked as planned until implemented.

## API contract inventory

Authenticated API routes are mounted under `/api` and use the existing session middleware. Public booking routes are registered before authenticated routes.

| Area | Existing routes | Notes |
| --- | --- | --- |
| Workflow | `GET /workflow/jobs`, `GET /workflow/jobs/:id/events`, `POST /jobs/:id/workflow`, `POST /jobs/:id/planning-advice`, `POST /jobs/:id/planning-advice/:adviceId/decision` | Tenant-scoped work order workflow and persisted events/advice. |
| Planner | `POST /planner/run`, `GET /planner/runs`, `POST /jobs/:id/analyze`, `POST /jobs/:id/validate-analysis` | Planning is synchronous at the request boundary; persisted runs/events are replayable. Polling/replay must not be presented as server streaming. |
| Public booking | `GET /public/booking/:token`, `GET /public/booking/:token/slots`, `POST /public/booking/:token/confirm` | No login. Token hash, expiry/revocation checks, no-store/referrer policy, explicit POST confirmation, transaction and idempotency checks. Browser path currently `/boeken/:token`. |
| Work orders and calendar | `/jobs`, `/jobs/:id/details`, `/jobs/:id/photos`, `/appointments`, `/exceptions` | Existing CRUD and validation routes. |
| Operations | `/warehouses`, `/technicians`, `/teams`, `/devices`, `/vehicles`, `/tools`, `/knowledge`, `/ai-questions` | Company-scoped records. |
| Integrations | `/integrations`, `/integrations/:id`, `/integrations/:id/simulate`, `/adapters/status` | Provider health is configuration status, not proof of live external connectivity. |
| WhatsApp | `/whatsapp/status`, `/whatsapp/test-jobs`, `/whatsapp/connect`, `/whatsapp/disconnect`, `/whatsapp/select-job`, `/whatsapp/automation/*`, `/whatsapp/handoff`, `/whatsapp/messages`, `/whatsapp/inbox`, `/whatsapp/send` | Persistent outbox; simulation is default. Test/demo recipients require server allowlists. Productive sends require recorded customer consent. |
| Reports and imports | `/dashboard`, `/self-learning/metrics`, `/import/*`, `/activity-logs`, `/business-rules` | Existing dashboard aggregates, import workflow, rules, and audit history. |

## Workflow state and events

Work-order state values are `nieuw_binnengekomen`, `in_voorbereiding`, `ai_planner`, `in_afwachting`, and `ingepland`. State changes are version-checked. Advice states include `pending`, `approved`, `rejected`, and `adjusted`.

Events are persisted with `id`, `timestamp`, `step_id`, `status`, `message`, `source_type`, and evidence where available. Workflow event snapshots can be polled. Playback speed changes presentation only. A waiting customer is persisted server-side and does not require an open browser.

Customer booking is the authoritative no-login date selection flow. The older WhatsApp conversation/date preference flow remains present for prior operations; avoid implementing another independent booking state machine. Booking confirmation revalidates current availability and approved teams transactionally and is idempotent for a matching request.

## AI Provider Manager contract

Company selection is stored in the `AI Provider Manager` integration config as `active_provider`. Supported selections are `openai`, `dolphin`, `hybrid`, `codex_cli`, and `n8n` (contract-only). The default selected provider is OpenAI. API secrets, endpoint URLs, models, timeout, and modality flags are server configuration, not browser fields.

`AI_PROVIDER` is a server default. A company selection overrides it. Merely having `OPENAI_API_KEY` does not change the selected provider. Dolphin-only never calls OpenAI. Hybrid uses local first; external fallback requires `AI_ALLOW_EXTERNAL_FALLBACK=true`. A local endpoint must support OpenAI-compatible `/v1/chat/completions`. `LOCAL_MODEL_SUPPORTS_VISION` defaults false; images are blocked unless capability is explicitly configured. AI JSON output is schema-validated. The deterministic scheduler remains responsible for allocation and hard business rules.

Provider observations are stored in `ai_provider_observations`. Tokens/cost are left unknown if the provider response does not provide authoritative measurements. Local inference cost is not reported as zero infrastructure cost. n8n is a versioned contract and is not connected.

## WhatsApp recipient policy

The sender session is configured separately from its recipient. Modes: `SIMULATIE` (no dispatch), `TEST` (server-configured test number), `DEMO` (explicit approved-number list), `PRODUCTIE` (customer record plus explicit, audited `whatsapp_consent`). Phone values normalize to E.164. Outbound messages are persisted before dispatch. An uncertain provider result is not automatically resent because delivery may already have occurred.

## Capacity interpretation

VM, NM, DAG, and FLEX are calendar reservations. The default VM/NM interval includes a lunch gap; effective capacity for an 8-hour installation is 480 minutes while the calendar reservation spans both blocks. The reported “450 hours/week” has no confirmed unit basis (person-hours versus crew-hours); it is not implemented as a hard scheduler limit.

## Known validation limits for this handoff

- Provider routing and capability behavior are unit-tested with deterministic fakes; no paid OpenAI/Dolphin request is part of the test suite.
- WhatsApp routing/recipient policy is unit-tested; no live WhatsApp send is part of the test suite.
- Booking security and scheduling primitives have unit tests. Concurrency against MySQL requires a dedicated isolated MySQL test database; do not substitute the production database.
- Production deployment health does not prove all workflows above. Check current release/version and the actual browser console/network before a demo.
