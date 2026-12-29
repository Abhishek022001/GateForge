import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, stopTestServer } from '../setup/testServer.js';
import { groqProvider, GROQ_MODEL_CHAIN } from '../../backend/src/services/ai/groq.provider.js';
import { validateSemanticVerificationOutput } from '../../backend/src/validators/semanticVerificationValidator.js';

describe('AI Infrastructure & Pattern Analytics', () => {
  let baseUrl;

  before(async () => {
    baseUrl = await startTestServer();
  });

  after(async () => {
    await stopTestServer();
  });

  it('GET /api/ai/health should return provider readiness without exposing secrets', async () => {
    const res = await fetch(`${baseUrl}/api/ai/health`);
    assert.equal(res.status, 200, 'HTTP status should be 200');

    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data, 'AI health data should exist');
    assert.ok(['ready', 'not_configured', 'error'].includes(body.data.status));
    assert.ok(body.data.provider, 'Provider should be specified');
    assert.ok(body.data.model, 'Model should be specified');

    // Security check: Verify no API keys or sensitive authorization headers are leaked
    const jsonStr = JSON.stringify(body);
    assert.equal(jsonStr.includes('gsk_'), false, 'Groq API keys must not be exposed');
    assert.equal(jsonStr.includes('AIza'), false, 'Google API keys must not be exposed');
    assert.equal(body.data.apiKey, undefined, 'apiKey property must not be returned');
    assert.equal(body.data.secret, undefined, 'secret property must not be returned');
  });

  it('GET /api/ai/patterns should return pattern metrics and taxonomy coverage', async () => {
    const res = await fetch(`${baseUrl}/api/ai/patterns`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data);
    assert.equal(typeof body.data.totalQuestions, 'number');
    assert.equal(typeof body.data.analyzedQuestions, 'number');
    assert.equal(typeof body.data.coveragePercentage, 'number');
  });

  describe('GroqProvider Regression Checks', () => {
    it('should preserve HTTP 429 status (not 500) when all model candidates exhaust rate limit', async () => {
      const origFetch = globalThis.fetch;
      const prevKey = process.env.GROQ_API_KEY;
      const calledModels = [];
      process.env.GROQ_API_KEY = 'gsk_test_dummy_key_for_429_check';
      globalThis.fetch = async (_url, opts) => {
        const parsed = JSON.parse(opts.body);
        calledModels.push(parsed.model);
        return new Response(
          JSON.stringify({ error: { message: 'Rate limit exceeded for model' } }),
          { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '12' } }
        );
      };

      try {
        await assert.rejects(
          () => groqProvider.generateText('Say OK', { maxRetries: 0 }),
          (err) => {
            assert.equal(err.status, 429, `Expected 429, got ${err.status} (${err.message})`);
            assert.equal(err.code, 'AI_RATE_LIMITED');
            return true;
          }
        );
        assert.equal(calledModels.length, GROQ_MODEL_CHAIN.length, 'Should rotate through all models on 429');
      } finally {
        globalThis.fetch = origFetch;
        if (prevKey === undefined) delete process.env.GROQ_API_KEY;
        else process.env.GROQ_API_KEY = prevKey;
      }
    });

    it('should fail fast on HTTP 401 without rotating across fallback models', async () => {
      const origFetch = globalThis.fetch;
      const prevKey = process.env.GROQ_API_KEY;
      let calls = 0;
      process.env.GROQ_API_KEY = 'gsk_test_invalid_key_401';
      globalThis.fetch = async () => {
        calls++;
        return new Response(
          JSON.stringify({ error: { message: 'Invalid API key gsk_test_invalid_key_401' } }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        );
      };

      try {
        await assert.rejects(
          () => groqProvider.generateText('Say OK', { maxRetries: 2 }),
          (err) => {
            assert.equal(err.status, 401);
            assert.equal(err.code, 'AI_AUTH_ERROR');
            assert.equal(err.message.includes('gsk_test_invalid_key_401'), false);
            return true;
          }
        );
        assert.equal(calls, 1, 'HTTP 401 must fail fast in 1 request');
      } finally {
        globalThis.fetch = origFetch;
        if (prevKey === undefined) delete process.env.GROQ_API_KEY;
        else process.env.GROQ_API_KEY = prevKey;
      }
    });
  });

  describe('semanticVerificationValidator Regression Checks', () => {
    const validPayload = {
      valid: true,
      questionSolvable: true,
      answerCorrect: true,
      explanationConsistent: true,
      conceptMatch: true,
      questionTypeValid: true,
      ambiguityDetected: false,
      independentAnswer: 'B',
      confidence: 0.91,
      issues: [],
    };

    it('should accept complete valid verifier output', () => {
      const res = validateSemanticVerificationOutput(validPayload);
      assert.equal(res.isValid, true);
      assert.equal(res.sanitized.independentAnswer, 'B');
      assert.equal(res.sanitized.confidence, 0.91);
    });

    it('should reject missing required boolean fields, missing independentAnswer, and missing/invalid confidence', () => {
      const missingBool = { ...validPayload };
      delete missingBool.answerCorrect;
      assert.equal(validateSemanticVerificationOutput(missingBool).isValid, false);

      const missingAns = { ...validPayload };
      delete missingAns.independentAnswer;
      assert.equal(validateSemanticVerificationOutput(missingAns).isValid, false);

      const emptyAns = { ...validPayload, independentAnswer: '   ' };
      assert.equal(validateSemanticVerificationOutput(emptyAns).isValid, false);

      const missingConf = { ...validPayload };
      delete missingConf.confidence;
      assert.equal(validateSemanticVerificationOutput(missingConf).isValid, false);

      const outOfRangeConf = { ...validPayload, confidence: 1.5 };
      assert.equal(validateSemanticVerificationOutput(outOfRangeConf).isValid, false);
    });
  });
});
