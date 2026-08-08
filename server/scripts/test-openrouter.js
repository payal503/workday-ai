import OpenAI from 'openai';
import dotenv from 'dotenv';

dotenv.config();

const client = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: 'https://openrouter.ai/api/v1',
  defaultHeaders: {
    'HTTP-Referer': 'http://localhost:5050',
    'X-Title': 'Workday AI Autofill',
  },
});

const models = [
  'google/gemma-4-31b-it:free',
  'openai/gpt-oss-20b:free',
  'openrouter/free',
  'nvidia/nemotron-3-nano-30b-a3b:free',
];

for (const model of models) {
  try {
    const r = await client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: 'Return JSON only: {"ok":true}' }],
    });
    console.log('OK', model, '=>', r.choices[0].message.content.slice(0, 160));
    process.exit(0);
  } catch (e) {
    console.log('FAIL', model, e.status, e.message);
  }
}

process.exit(1);
