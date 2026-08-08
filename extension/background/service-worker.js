const DEFAULTS = {
  apiBaseUrl: 'http://127.0.0.1:5050',
  sessionId: '',
};

chrome.runtime.onInstalled.addListener(async () => {
  const current = await chrome.storage.local.get(['apiBaseUrl', 'sessionId']);
  const patch = {};
  if (!current.apiBaseUrl || current.apiBaseUrl === 'http://localhost:5050') patch.apiBaseUrl = DEFAULTS.apiBaseUrl;
  if (!current.sessionId) patch.sessionId = crypto.randomUUID();
  if (Object.keys(patch).length) {
    await chrome.storage.local.set(patch);
  }
  
  // Make the side panel open when clicking the extension icon
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error) => console.error(error));
});

let applicationQueue = [];
let isProcessingQueue = false;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;

  if (message.type === 'QUEUE_JOBS') {
    applicationQueue.push(...(message.urls || []));
    sendResponse({ ok: true });
    processQueue();
    return true;
  }

  if (message.type === 'APPLICATION_COMPLETE' || message.type === 'APPLICATION_FAILED') {
    isProcessingQueue = false;
    processQueue();
    sendResponse({ ok: true });
    return true;
  }

  if (message.type === 'API_FETCH') {
    handleApiFetch(message)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }));
    return true;
  }

  if (message.type === 'GET_STATE') {
    chrome.storage.local
      .get(['apiBaseUrl', 'sessionId', 'resume', 'historyId', 'resumeFileName', 'fullAutoMode'])
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
});

async function processQueue() {
  if (isProcessingQueue || applicationQueue.length === 0) return;
  
  isProcessingQueue = true;
  const nextUrl = applicationQueue.shift();
  
  try {
    // Open the job in a new tab (or current active tab)
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tabs.length > 0) {
      chrome.tabs.update(tabs[0].id, { url: nextUrl });
    } else {
      chrome.tabs.create({ url: nextUrl });
    }
  } catch (err) {
    console.error('Failed to process queue item', err);
    isProcessingQueue = false;
    processQueue();
  }
}

async function handleApiFetch(message) {
  const { path, method = 'GET', body, isFormData } = message;
  const { apiBaseUrl } = await chrome.storage.local.get(['apiBaseUrl']);
  const base = (apiBaseUrl || DEFAULTS.apiBaseUrl).replace(/\/$/, '');

  const headers = {};
  let payload = undefined;

  if (isFormData) {
    // body comes as { fields, fileBase64, fileName, mimeType }
    const form = new FormData();
    if (body?.fields) {
      for (const [k, v] of Object.entries(body.fields)) {
        if (v != null) form.append(k, String(v));
      }
    }
    if (body?.fileBase64) {
      const bin = Uint8Array.from(atob(body.fileBase64), (c) => c.charCodeAt(0));
      const blob = new Blob([bin], { type: body.mimeType || 'application/octet-stream' });
      form.append('resume', blob, body.fileName || 'resume.pdf');
    }
    payload = form;
  } else if (body != null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: payload,
    });
  } catch (err) {
    throw new Error(`Cannot reach API at ${base}. Is the server running?`);
  }

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Bad JSON from API (${res.status})`);
  }

  if (!res.ok) {
    throw new Error(data.error || `API error ${res.status}`);
  }

  return data;
}
