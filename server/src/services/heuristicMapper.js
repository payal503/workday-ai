// cheap first-pass mapping so we don't burn tokens on obvious labels

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pick(obj, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}

const RULES = [
  { keys: ['first name', 'given name', 'fname'], path: 'firstName' },
  { keys: ['last name', 'family name', 'surname', 'lname'], path: 'lastName' },
  { keys: ['full name', 'legal name', 'candidate name', 'name'], path: 'name' },
  { keys: ['email', 'e mail', 'email address'], path: 'email' },
  { keys: ['phone', 'mobile', 'cell', 'telephone', 'phone number'], path: 'phone' },
  { keys: ['city', 'location', 'address city', 'current city'], path: 'location' },
  { keys: ['linkedin'], path: 'links.linkedin' },
  { keys: ['github'], path: 'links.github' },
  { keys: ['portfolio', 'website', 'personal website'], path: 'links.portfolio' },
  { keys: ['summary', 'about me', 'profile summary'], path: 'summary' },
  { keys: ['skills', 'technical skills'], path: 'skills' },
];

function matchRule(label) {
  const n = norm(label);
  if (!n) return null;

  for (const rule of RULES) {
    for (const key of rule.keys) {
      // bare "name" is too greedy on labels like company name
      if (key === 'name') {
        if (n === 'name' || n === 'full name' || n === 'legal name' || n === 'candidate name') {
          return rule;
        }
        continue;
      }
      if (n === key || n.includes(key)) {
        return rule;
      }
    }
  }
  return null;
}

function formatValue(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value;
  return String(value);
}

export function heuristicMap(resume, fields) {
  const resolved = [];
  const unresolved = [];

  for (const field of fields) {
    // leave already-filled fields alone
    if (field.currentValue && String(field.currentValue).trim()) {
      resolved.push({
        id: field.id,
        value: field.currentValue,
        confidence: 1,
        source: 'prefilled',
        skip: true,
        reason: 'already filled',
      });
      continue;
    }

    const rule = matchRule(field.label);
    if (!rule) {
      unresolved.push(field);
      continue;
    }

    let value = pick(resume, rule.path);

    // name fallbacks
    if ((!value || value === '') && rule.path === 'name') {
      value = [resume.firstName, resume.lastName].filter(Boolean).join(' ');
    }
    if ((!value || value === '') && rule.path === 'firstName' && resume.name) {
      value = String(resume.name).split(/\s+/)[0];
    }
    if ((!value || value === '') && rule.path === 'lastName' && resume.name) {
      const parts = String(resume.name).trim().split(/\s+/);
      value = parts.length > 1 ? parts.slice(1).join(' ') : '';
    }

    if (value == null || value === '' || (Array.isArray(value) && !value.length)) {
      unresolved.push(field);
      continue;
    }

    resolved.push({
      id: field.id,
      value: formatValue(value),
      confidence: 0.9,
      source: rule.path,
      skip: false,
      reason: 'heuristic',
    });
  }

  return { resolved, unresolved };
}
