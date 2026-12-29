import { getAIConfig, GROQ_MODEL_CHAIN } from '../../config/ai.config.js';
import {
  AIConfigurationError,
  AIAuthenticationError,
  AIRateLimitError,
  AITimeoutError,
  AIResponseParsingError,
  AIError,
} from './ai.interface.js';
import { parseStructuredJson } from './structuredParser.js';

export { GROQ_MODEL_CHAIN };

export function sanitizeErrorMessage(rawMessage) {
  if (rawMessage === null || rawMessage === undefined) {
    return 'An unexpected AI service error occurred.';
  }
  const str = typeof rawMessage === 'string' ? rawMessage : String(rawMessage);
  if (!str.trim()) return 'An unexpected AI service error occurred.';
  return str
    .replace(/gsk_[a-zA-Z0-9_\-]+/gi, 'gsk_[REDACTED_KEY]')
    .replace(/xai-[a-zA-Z0-9_\-]+/gi, 'xai-[REDACTED_KEY]')
    .replace(/key=[a-zA-Z0-9_\-]+/gi, 'key=[REDACTED]')
    .replace(/bearer\s+[a-zA-Z0-9_\-\.]+/gi, 'Bearer [REDACTED]');
}

function parseRetryAfterSeconds(headerValue, fallback = 30) {
  if (!headerValue) return fallback;
  const num = parseInt(String(headerValue).trim(), 10);
  if (Number.isFinite(num) && num > 0) return Math.min(num, 300);
  return fallback;
}

function isReasoningModel(modelName) {
  return typeof modelName === 'string' && modelName.startsWith('openai/gpt-oss-');
}

function isModelRotationTrigger(status, errMsg) {
  if (status === 429 || status === 404) return true;
  const lower = String(errMsg || '').toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes('decommissioned') ||
    lower.includes('not supported') ||
    lower.includes('model_not_found') ||
    lower.includes('do not have access') ||
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('tokens per minute') ||
    lower.includes('tpm') ||
    lower.includes('tpd') ||
    lower.includes('rpm') ||
    lower.includes('rpd')
  );
}

function buildCandidateModels(preferredModel, customChain) {
  const source = Array.isArray(customChain) && customChain.length > 0
    ? customChain
    : [preferredModel, ...GROQ_MODEL_CHAIN];
  const unique = [];
  for (const m of source) {
    const trimmed = typeof m === 'string' ? m.trim() : '';
    if (trimmed && !unique.includes(trimmed)) unique.push(trimmed);
  }
  return unique.length > 0 ? unique : [...GROQ_MODEL_CHAIN];
}

export class GroqProvider {
  constructor() {
    this.providerName = 'groq';
    this.endpoint = 'https://api.groq.com/openai/v1/chat/completions';
  }

  get modelName() {
    const config = getAIConfig();
    return config.model || GROQ_MODEL_CHAIN[0];
  }

  get apiKey() {
    const config = getAIConfig();
    return config.apiKey || '';
  }

  isConfigured() {
    const key = this.apiKey;
    return Boolean(key && key.length > 5);
  }

  ensureApiKey() {
    if (!this.isConfigured()) {
      throw new AIConfigurationError('Groq API key is not configured. Please set GROQ_API_KEY in backend/.env');
    }
    return this.apiKey;
  }

  mapError(err, status, retryAfter) {
    if (err instanceof AIError) return err;

    if (err?.name === 'AbortError') {
      return new AITimeoutError('Groq API request timed out.');
    }

    if (status === 401 || status === 403) {
      return new AIAuthenticationError('Invalid Groq API Key or unauthorized access.');
    }

    if (status === 429) {
      return new AIRateLimitError(
        'Groq API rate limit exceeded. Please try again shortly.',
        retryAfter ?? 30
      );
    }

    const msg = sanitizeErrorMessage(err?.message ?? err);
    return new AIError(`Groq API Error: ${msg}`, 'AI_PROVIDER_ERROR', status || 500);
  }

  async _executeRequest({
    messages,
    temperature,
    maxTokens,
    responseFormat,
    timeoutMs,
    maxRetries,
    deadlineMs,
    reasoningEffort,
    candidateModels,
    label,
    parseJson = false,
  }) {
    const apiKey = this.ensureApiKey();
    const startTime = Date.now();
    const candidates = buildCandidateModels(this.modelName, candidateModels);
    const effectiveMaxRetries = Math.max(0, Math.min(2, maxRetries));

    let lastError = null;
    let totalNetworkCalls = 0;
    const maxTotalCalls = candidates.length + effectiveMaxRetries;

    console.log(`[AI:Groq] ${label} started (candidates: ${candidates.join(' -> ')})`);

    for (let mIdx = 0; mIdx < candidates.length; mIdx++) {
      const currentModel = candidates[mIdx];
      let includeReasoningEffort = Boolean(reasoningEffort && isReasoningModel(currentModel));
      let strippedReasoningOnce = false;

      for (let attempt = 0; attempt <= effectiveMaxRetries; attempt++) {
        if (totalNetworkCalls >= maxTotalCalls && mIdx > 0) {
          break;
        }

        const now = Date.now();
        let attemptTimeout = timeoutMs;
        if (typeof deadlineMs === 'number') {
          const remainingMs = deadlineMs - now;
          if (remainingMs <= 300) {
            lastError = lastError || new AITimeoutError('Groq API deadline budget exceeded.');
            mIdx = candidates.length;
            break;
          }
          attemptTimeout = Math.min(timeoutMs, remainingMs);
        }

        if (attempt > 0) {
          const backoffMs = Math.min(400 * attempt, typeof deadlineMs === 'number' ? Math.max(0, deadlineMs - Date.now() - 500) : 800);
          if (backoffMs > 0) {
            console.log(`[AI:Groq] Retrying ${currentModel} (attempt ${attempt + 1}/${effectiveMaxRetries + 1})...`);
            await new Promise((r) => setTimeout(r, backoffMs));
          }
        }

        const payload = {
          model: currentModel,
          messages,
          temperature,
          max_tokens: maxTokens,
        };
        if (responseFormat) {
          payload.response_format = responseFormat;
        }
        if (includeReasoningEffort) {
          payload.reasoning_effort = reasoningEffort;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), attemptTimeout);
        totalNetworkCalls++;

        try {
          const res = await fetch(this.endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });

          clearTimeout(timer);

          if (!res.ok) {
            const errBody = await res.json().catch(() => ({}));
            const rawErrMsg = errBody?.error?.message || `HTTP ${res.status} ${res.statusText}`;
            const safeErrMsg = sanitizeErrorMessage(rawErrMsg);
            const retryAfter = res.status === 429
              ? parseRetryAfterSeconds(res.headers?.get?.('retry-after'), 30)
              : undefined;

            // Graceful fallback if API rejects optional reasoning_effort field on a model
            if (
              res.status === 400 &&
              includeReasoningEffort &&
              !strippedReasoningOnce &&
              safeErrMsg.toLowerCase().includes('reasoning_effort')
            ) {
              console.warn(`[AI:Groq] Model ${currentModel} rejected reasoning_effort; retrying without it.`);
              includeReasoningEffort = false;
              strippedReasoningOnce = true;
              attempt--;
              continue;
            }

            const mappedErr = this.mapError(new Error(safeErrMsg), res.status, retryAfter);
            lastError = mappedErr;

            // Fail fast on non-retryable client/auth errors
            if (res.status === 400 || res.status === 401 || res.status === 403) {
              throw mappedErr;
            }

            // Rotate immediately across per-request candidates on 429 / 404 / model errors
            if (isModelRotationTrigger(res.status, safeErrMsg)) {
              if (mIdx + 1 < candidates.length) {
                console.warn(`[AI:Groq] Model ${currentModel} unavailable or rate-limited (HTTP ${res.status}). Rotating to ${candidates[mIdx + 1]}...`);
                break; // break inner loop -> move to next model candidate
              }
              throw mappedErr;
            }

            // Transient 5xx: retry on primary model only within retry budget
            if (res.status >= 500 && attempt < effectiveMaxRetries && mIdx === 0) {
              continue;
            }
            if (mIdx + 1 < candidates.length) {
              console.warn(`[AI:Groq] Model ${currentModel} returned HTTP ${res.status}. Rotating to ${candidates[mIdx + 1]}...`);
              break;
            }
            throw mappedErr;
          }

          const data = await res.json();
          const latencyMs = Date.now() - startTime;
          const choice = data?.choices?.[0] || {};
          const finishReason = choice.finish_reason || null;
          const text = typeof choice?.message?.content === 'string' ? choice.message.content : '';

          if (finishReason === 'length') {
            console.warn(`[AI:Groq] Model ${currentModel} hit finish_reason="length" (contentLen=${text.length})`);
          }

          // Never return empty content (e.g. reasoning model spent full token budget on reasoning);
          // rotate to the next candidate instead of leaking raw reasoning or failing silently.
          if (!text.trim()) {
            const reason = finishReason === 'length'
              ? `Model ${currentModel} exhausted token limit before emitting content.`
              : `Model ${currentModel} returned empty content.`;
            lastError = new AIError(reason, 'AI_EMPTY_RESPONSE', 502);
            if (mIdx + 1 < candidates.length) {
              console.warn(`[AI:Groq] ${reason} Rotating to ${candidates[mIdx + 1]}...`);
              break;
            }
            throw lastError;
          }

          if (parseJson) {
            const parsed = parseStructuredJson(text);
            console.log(`[AI:Groq] Structured request succeeded in ${latencyMs}ms (model: ${currentModel})`);
            return {
              data: parsed,
              rawText: text,
              model: currentModel,
              latencyMs,
              finishReason,
            };
          }

          console.log(`[AI:Groq] Request completed in ${latencyMs}ms (model: ${currentModel})`);
          return {
            text,
            model: currentModel,
            latencyMs,
            finishReason,
          };
        } catch (err) {
          clearTimeout(timer);

          // Fail fast immediately on non-retryable auth/config/client/parse errors
          if (
            err instanceof AIAuthenticationError ||
            err instanceof AIConfigurationError ||
            err instanceof AIResponseParsingError ||
            (err instanceof AIError && (err.status === 400 || err.status === 401 || err.status === 403))
          ) {
            throw err;
          }

          const mapped = this.mapError(err);
          lastError = mapped;

          if (err?.name === 'AbortError' || mapped instanceof AITimeoutError) {
            const remainingMs = typeof deadlineMs === 'number' ? deadlineMs - Date.now() : timeoutMs;
            if (mIdx + 1 < candidates.length && remainingMs > 1500) {
              console.warn(`[AI:Groq] Timeout calling ${currentModel}. Rotating to ${candidates[mIdx + 1]}...`);
              break;
            }
            throw mapped;
          }

          if (attempt < effectiveMaxRetries && mIdx === 0) {
            continue;
          }
          if (mIdx + 1 < candidates.length) {
            console.warn(`[AI:Groq] Error on ${currentModel}: ${sanitizeErrorMessage(mapped.message)}. Rotating to ${candidates[mIdx + 1]}...`);
            break;
          }
          throw mapped;
        }
      }
    }

    const latencyMs = Date.now() - startTime;
    const finalError = lastError || new AIError('All Groq model candidates failed.', 'AI_PROVIDER_ERROR', 503);
    console.error(`[AI:Groq] ${label} failed after ${latencyMs}ms:`, sanitizeErrorMessage(finalError.message));
    throw this.mapError(finalError);
  }

  async generateText(prompt, options = {}) {
    const config = getAIConfig();
    const messages = [];
    if (options.systemInstruction) {
      messages.push({ role: 'system', content: options.systemInstruction });
    }
    messages.push({ role: 'user', content: prompt });

    return this._executeRequest({
      messages,
      temperature: options.temperature !== undefined ? options.temperature : config.temperature,
      maxTokens: options.maxOutputTokens || 4096,
      responseFormat: null,
      timeoutMs: options.timeoutMs || config.timeoutMs || 20000,
      maxRetries: options.maxRetries ?? config.maxRetries ?? 1,
      deadlineMs: options.deadlineMs,
      reasoningEffort: options.reasoningEffort,
      candidateModels: options.candidateModels,
      label: 'Text generation',
      parseJson: false,
    });
  }

  async generateStructuredOutput(prompt, options = {}) {
    const config = getAIConfig();
    const systemInst =
      (options.systemInstruction ? options.systemInstruction + '\n\n' : '') +
      'CRITICAL: Return valid, well-formed JSON ONLY. No markdown fences, no conversational prose, no markdown codeblocks.';

    const messages = [
      { role: 'system', content: systemInst },
      { role: 'user', content: prompt },
    ];

    return this._executeRequest({
      messages,
      temperature: options.temperature !== undefined ? options.temperature : config.temperature,
      maxTokens: options.maxOutputTokens || 4096,
      responseFormat: { type: 'json_object' },
      timeoutMs: options.timeoutMs || config.timeoutMs || 20000,
      maxRetries: options.maxRetries ?? config.maxRetries ?? 1,
      deadlineMs: options.deadlineMs,
      reasoningEffort: options.reasoningEffort,
      candidateModels: options.candidateModels,
      label: 'Structured generation',
      parseJson: true,
    });
  }

  async checkHealth() {
    const configured = this.isConfigured();
    if (!configured) {
      return {
        configured: false,
        provider: this.providerName,
        model: this.modelName,
        status: 'not_configured',
        details: 'GROQ_API_KEY is not set.',
      };
    }

    return {
      configured: true,
      provider: this.providerName,
      model: this.modelName,
      status: 'ready',
    };
  }
}

export const groqProvider = new GroqProvider();
