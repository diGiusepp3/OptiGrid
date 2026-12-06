# OptiGrid by Fourth Grid

OptiGrid is a modular operations and installation-planning product for HVAC teams. It combines work-order management, technical knowledge, deterministic scheduling, customer booking, and controlled communication. AI supports analysis; it does not assign appointments or override business rules.

## Runtime requirements

- Node.js 20 or newer
- MySQL 8.0.13 or newer
- A compatible local inference endpoint for Dolphin, or explicitly selected OpenAI/Codex credentials

## Local development

1. Install dependencies with `npm ci`.
2. Create a dedicated MySQL database and restricted application user.
3. Copy `.env.example` to `.env`; keep the file private and set unique bootstrap secrets.
4. Configure the AI provider and WhatsApp numbers/mode. Secrets belong in the protected server environment, never in the browser or repository.
5. Start with `npm run dev`.

## AI provider selection

Choose a company-scoped provider in **Beheer → AI-instellingen**:

- **Dolphin** sends requests only to `LOCAL_MODEL_URL`. No external fallback occurs.
- **OpenAI** requires a server-side `OPENAI_API_KEY`.
- **Hybrid** first uses the configured local endpoint. OpenAI fallback is available only when `AI_ALLOW_EXTERNAL_FALLBACK=true` is explicitly configured.
- **Codex CLI** uses the server's existing CLI login; an API key alone does not silently select OpenAI.
- **n8n-runtime** is a versioned integration contract only and is not an active provider.

The inference URL must expose the OpenAI-compatible chat-completions API. Image content is sent only to providers explicitly configured as vision-capable. AI output is schema-validated; the deterministic scheduler owns availability, capacity and hard rules. Local hosting may still incur infrastructure costs.

## WhatsApp safeguards

The sender session and recipient are separate. Modes are `SIMULATIE`, `TEST`, `DEMO`, and `PRODUCTIE`. Simulation sends nothing. Test delivery uses only `WHATSAPP_TEST_NUMBER`; demo delivery must use a number in `WHATSAPP_DEMO_APPROVED_NUMBERS`; production delivery requires an E.164 customer number and explicit consent. The default mode is simulation. The persistent outbox does not automatically retry uncertain provider delivery.

Never place live numbers, WhatsApp session files, customer exports, credentials, or production database content in Git. Use test numbers and an isolated MySQL database for integration testing.

## Checks

```sh
npm run lint
npm test
npm run build
```

The unit suite uses fakes for provider and transport behavior. Paid AI requests, live WhatsApp delivery, and production-database integration tests are not part of the default test command.

## Product documentation

See [`docs/content`](docs/content) for product capabilities, [`docs/AI_PLANNER_CONTROL_CENTER.md`](docs/AI_PLANNER_CONTROL_CENTER.md) for the central planner's routes, data semantics, release evidence, and limits, and [`docs/UI_HANDOFF.md`](docs/UI_HANDOFF.md) for API contracts, workflow events, and known gaps.
