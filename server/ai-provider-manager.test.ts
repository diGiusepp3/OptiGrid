import test from 'node:test';
import assert from 'node:assert/strict';
import { n8nRuntimeContract, planAIRequest, resolveAIProviderConfig, resolveOpenAICompatibleChatEndpoint, validateCanonicalAIObject } from './ai-provider-manager.ts';

test('provider selection is explicit; an OpenAI key does not replace Dolphin', () => {
  const config = resolveAIProviderConfig({ AI_PROVIDER: 'dolphin', OPENAI_API_KEY: 'configured', LOCAL_MODEL_URL: 'http://inference/v1' });
  assert.equal(config.provider, 'dolphin');
  assert.deepEqual(planAIRequest(config, false).providers, ['dolphin']);
});

test('Dolphin-only blocks missing endpoint and vision images without forwarding', () => {
  assert.throws(() => planAIRequest(resolveAIProviderConfig({ AI_PROVIDER: 'dolphin' }), false), /LOCAL_MODEL_URL/);
  const config = resolveAIProviderConfig({ AI_PROVIDER: 'dolphin', LOCAL_MODEL_URL: 'http://inference/v1' });
  assert.throws(() => planAIRequest(config, true), /tekst-only/);
});

test('hybrid fallback is opt-in and only OpenAI receives a vision request if local vision is unavailable', () => {
  const noFallback = resolveAIProviderConfig({ AI_PROVIDER: 'hybrid', LOCAL_MODEL_URL: 'http://inference/v1' });
  assert.throws(() => planAIRequest(noFallback, true), /fallback is niet toegestaan/);
  const allowed = resolveAIProviderConfig({ AI_PROVIDER: 'hybrid', LOCAL_MODEL_URL: 'http://inference/v1', AI_ALLOW_EXTERNAL_FALLBACK: 'true' });
  assert.deepEqual(planAIRequest(allowed, true).providers, ['openai']);
  assert.equal(allowed.fallbackEnabled, true);
});

test('OpenAI, Codex CLI, and n8n contract are distinct explicit routes', () => {
  assert.deepEqual(planAIRequest(resolveAIProviderConfig({ AI_PROVIDER: 'openai' }), true).providers, ['openai']);
  assert.deepEqual(planAIRequest(resolveAIProviderConfig({ AI_PROVIDER: 'codex_cli' }), false).providers, ['codex_cli']);
  assert.equal(n8nRuntimeContract().status, 'planned');
  assert.throws(() => planAIRequest(resolveAIProviderConfig({ AI_PROVIDER: 'n8n' }), false), /alleen een contract/);
});

test('canonical JSON object validation rejects missing schema fields', () => {
  assert.deepEqual(validateCanonicalAIObject({ a: 1 }, ['a']), { a: 1 });
  assert.throws(() => validateCanonicalAIObject({ a: 1 }, ['a', 'b']), /mist verplichte velden/);
});

test('OpenAI-compatible endpoints accept base URLs, /v1, and full chat-completions URLs', () => {
  assert.equal(resolveOpenAICompatibleChatEndpoint('http://dolphin.local'), 'http://dolphin.local/v1/chat/completions');
  assert.equal(resolveOpenAICompatibleChatEndpoint('http://dolphin.local/v1/'), 'http://dolphin.local/v1/chat/completions');
  assert.equal(resolveOpenAICompatibleChatEndpoint('http://dolphin.local/v1/chat/completions'), 'http://dolphin.local/v1/chat/completions');
});

test('OpenAI image content is blocked when a custom text-only model is selected', () => {
  assert.throws(() => planAIRequest(resolveAIProviderConfig({ AI_PROVIDER: 'openai', OPENAI_API_MODEL: 'text-only-model' }), true), /niet expliciet als vision-geschikt/);
});
