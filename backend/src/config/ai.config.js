import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
  dotenv.config();
}

export const GROQ_MODEL_CHAIN = [
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
  'openai/gpt-oss-20b',
];

export function getAIConfig() {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  const provider = 'groq';
  const model = (process.env.AI_MODEL || GROQ_MODEL_CHAIN[0]).trim();

  const rawTimeout = process.env.AI_REQUEST_TIMEOUT_MS;
  const parsedTimeout = rawTimeout !== undefined && rawTimeout.trim() !== ''
    ? parseInt(rawTimeout, 10)
    : 20000;
  const timeoutMs = Math.max(1000, Number.isFinite(parsedTimeout) ? parsedTimeout : 20000);

  const rawRetries = process.env.AI_MAX_RETRIES;
  const parsedRetries = rawRetries !== undefined && rawRetries.trim() !== ''
    ? parseInt(rawRetries, 10)
    : 1;
  const maxRetries = Math.max(0, Math.min(2, Number.isFinite(parsedRetries) ? parsedRetries : 1));

  const temperature = 0.7;

  return {
    apiKey,
    provider,
    model,
    timeoutMs,
    maxRetries,
    temperature,
  };
}

export function isAIConfigured() {
  const config = getAIConfig();
  return Boolean(config.apiKey && config.apiKey.length > 5);
}

export function getAISafeConfig() {
  const config = getAIConfig();
  return {
    configured: isAIConfigured(),
    provider: config.provider,
    model: config.model,
    timeoutMs: config.timeoutMs,
    maxRetries: config.maxRetries,
  };
}
