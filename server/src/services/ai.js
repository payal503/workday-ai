import OpenAI from 'openai';
import { assertAiConfigured, config } from '../config.js';
import { AppError } from '../middleware/errorHandler.js';

let client = null;

function getClient() {
  assertAiConfigured();
  if (!client) {
    const opts = {
      apiKey: config.openaiApiKey,
      baseURL: config.openaiBaseUrl,
    };

    // OpenRouter likes these headers for ranking / free tier
    if (config.aiProvider === 'openrouter') {
      opts.defaultHeaders = {
        'HTTP-Referer': config.siteUrl,
        'X-Title': config.siteName,
      };
    }

    client = new OpenAI(opts);
  }
  return client;
}

function safeJsonParse(text) {
  if (!text) {
    throw new AppError('Empty model response', 502);
  }

  // strip markdown fences if the model wraps json
  const cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch (err) {
    // last resort: grab first object-looking chunk
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new AppError('Could not parse AI JSON', 502, { raw: cleaned.slice(0, 400) });
    }
    try {
      return JSON.parse(match[0]);
    } catch (inner) {
      throw new AppError('Could not parse AI JSON', 502, { raw: cleaned.slice(0, 400) });
    }
  }
}

async function chatJson(system, user, temperature = 0.1) {
  const messages = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];

  try {
    let response;
    try {
      response = await getClient().chat.completions.create({
        model: config.openaiModel,
        temperature,
        max_tokens: 1500,
        response_format: { type: 'json_object' },
        messages,
      });
    } catch (err) {
      // some free OpenRouter models reject response_format
      const msg = String(err.message || '');
      if (!/response_format|json_object|unsupported/i.test(msg)) {
        throw err;
      }
      response = await getClient().chat.completions.create({
        model: config.openaiModel,
        temperature,
        max_tokens: 1500,
        messages,
      });
    }

    const content = response.choices?.[0]?.message?.content;
    return safeJsonParse(content);
  } catch (err) {
    if (err instanceof AppError) throw err;

    const status = err.status || err.statusCode || 502;
    throw new AppError(
      err.message || 'AI request failed',
      status >= 400 && status < 600 ? status : 502
    );
  }
}

const EMPTY_RESUME = {
  name: '',
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  location: '',
  summary: '',
  links: { linkedin: '', github: '', portfolio: '', other: [] },
  skills: [],
  certifications: [],
  experience: [],
  education: [],
};

export async function parseResumeWithAi(rawText) {
  if (!rawText || !rawText.trim()) {
    throw new AppError('Resume text is empty', 400);
  }

  // truncate very long resumes so we don't blow the context window
  const clipped = rawText.slice(0, 18000);

  const system = `You extract structured candidate data from resumes.
Return JSON only matching this shape:
{
  "name": "",
  "firstName": "",
  "lastName": "",
  "email": "",
  "phone": "",
  "location": "",
  "summary": "",
  "links": { "linkedin": "", "github": "", "portfolio": "", "other": [] },
  "skills": [],
  "certifications": [],
  "experience": [
    {
      "title": "",
      "company": "",
      "location": "",
      "startDate": "",
      "endDate": "",
      "current": false,
      "description": ""
    }
  ],
  "education": [
    {
      "school": "",
      "degree": "",
      "field": "",
      "location": "",
      "startDate": "",
      "endDate": "",
      "gpa": ""
    }
  ]
}
Infer first/last name from full name when possible.
Normalize dates to YYYY-MM when you can, else keep the original text.
Leave unknown fields as empty string / empty array. Do not invent employers.`;

  const parsed = await chatJson(system, clipped, 0);

  return {
    ...EMPTY_RESUME,
    ...parsed,
    links: { ...EMPTY_RESUME.links, ...(parsed.links || {}) },
    skills: Array.isArray(parsed.skills) ? parsed.skills : [],
    certifications: Array.isArray(parsed.certifications) ? parsed.certifications : [],
    experience: Array.isArray(parsed.experience) ? parsed.experience : [],
    education: Array.isArray(parsed.education) ? parsed.education : [],
  };
}

export async function mapFieldsWithAi(resume, fields) {
  if (!resume || typeof resume !== 'object') {
    throw new AppError('Resume JSON is required', 400);
  }
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new AppError('fields array is required', 400);
  }

  // batch large forms so prompts stay manageable
  const BATCH = 25;
  const mapped = [];
  const aiFields = [];

  for (const f of fields) {
    if (f.type === 'file' || f.label.toLowerCase().includes('resume') || f.label.toLowerCase().includes('cv') || f.label.toLowerCase().includes('upload')) {
      mapped.push({
        id: f.id,
        value: 'UPLOAD_RESUME',
        confidence: 1,
        source: 'generated',
        skip: false,
        reason: 'Auto-mapped file upload'
      });
    } else {
      aiFields.push(f);
    }
  }

  for (let i = 0; i < aiFields.length; i += BATCH) {
    const batch = aiFields.slice(i, i + BATCH);

    const system = `You map Workday application fields to resume data.
For each field return the best value from the resume, or a short sensible answer for custom questions.
Return JSON:
{
  "mappings": [
    {
      "id": "field id from input",
      "value": "string | boolean | string[]",
      "confidence": 0-1,
      "source": "resume path or 'generated' or 'skip'",
      "skip": false,
      "reason": "short note"
    }
  ]
}
Rules:
- Prefer exact resume facts over invented ones.
- If unsure and the field looks optional, set skip=true and value="".
- If a field is explicitly marked as REQUIRED (required: true), DO NOT skip it. If you cannot find the answer in the resume, provide the most likely safe default (e.g., "LinkedIn" for "How did you hear about us", "No" for previous employment).
- For yes/no legal questions you cannot know, skip unless resume clearly implies an answer, UNLESS it is required, in which case guess "No" or the safest option.
- If the form has a separate "Country Phone Code" field, DO NOT include the country code (like +91 or +1) in the "Phone Number" field. Provide only the local number.
- Do not overwrite with placeholders like N/A unless the label asks for it.
- Keep values short and form-friendly.`;

    const user = JSON.stringify({
      resume,
      fields: batch.map((f) => ({
        id: f.id,
        label: f.label,
        type: f.type,
        required: !!f.required,
        options: f.options || [],
        section: f.section || '',
        currentValue: f.currentValue || '',
      })),
    });

    const result = await chatJson(system, user, 0.1);
    const rows = Array.isArray(result.mappings) ? result.mappings : [];
    mapped.push(...rows);
  }

  return mapped;
}

export async function answerCustomQuestion(resume, question) {
  const system = `Answer a job application question using the candidate resume.
Return JSON: { "answer": "", "confidence": 0-1, "skip": false }
Keep the answer concise. Skip if you would be guessing.`;

  return chatJson(
    system,
    JSON.stringify({ resume, question }),
    0.2
  );
}

export async function scoreJobsWithAi(resume, jobs) {
  if (!resume || typeof resume !== 'object') {
    throw new AppError('Resume JSON is required', 400);
  }
  if (!Array.isArray(jobs) || jobs.length === 0) {
    throw new AppError('Jobs array is required', 400);
  }

  const BATCH = 15;
  const scored = [];

  for (let i = 0; i < jobs.length; i += BATCH) {
    const batch = jobs.slice(i, i + BATCH);

    const system = `You evaluate job listings against a candidate's resume.
For each job, return a match score between 0 and 100 based on how well the candidate's skills and experience fit the job title and description.
Return JSON:
{
  "scores": [
    {
      "id": "job id from input",
      "score": 85,
      "reason": "Short explanation for the score"
    }
  ]
}`;

    const user = JSON.stringify({
      resume,
      jobs: batch.map((j) => ({
        id: j.id,
        title: j.title,
        description: j.description || '',
      })),
    });

    const result = await chatJson(system, user, 0.1);
    const rows = Array.isArray(result.scores) ? result.scores : [];
    scored.push(...rows);
  }

  return scored;
}
