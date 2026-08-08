import dotenv from 'dotenv';

dotenv.config();

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing env: ${name}`);
  }
  return value;
}

const provider = (process.env.AI_PROVIDER || 'openrouter').toLowerCase();

// OpenRouter key preferred; keep OPENAI_API_KEY as fallback name
const apiKey =
  process.env.OPENROUTER_API_KEY ||
  process.env.OPENAI_API_KEY ||
  '';

const defaultBaseUrl =
  provider === 'openrouter'
    ? 'https://openrouter.ai/api/v1'
    : 'https://api.openai.com/v1';

const defaultModel =
  provider === 'openrouter'
    ? 'openai/gpt-oss-20b:free'
    : 'gpt-4o-mini';

export const config = {
  port: Number(process.env.PORT || 5050),
  mongoUri: required(
    'MONGO_URI',
    process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/workday_ai'
  ),
  aiProvider: provider,
  openaiApiKey: apiKey,
  openaiBaseUrl: process.env.OPENAI_BASE_URL || defaultBaseUrl,
  openaiModel: process.env.OPENAI_MODEL || defaultModel,
  siteUrl: process.env.SITE_URL || 'http://localhost:5050',
  siteName: process.env.SITE_NAME || 'Workday AI Autofill',
  clientOrigin: process.env.CLIENT_ORIGIN || '*',
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 8),
};

export function assertAiConfigured() {
  if (!config.openaiApiKey) {
    const err = new Error('OPENROUTER_API_KEY (or OPENAI_API_KEY) is not set');
    err.status = 503;
    throw err;
  }
}
