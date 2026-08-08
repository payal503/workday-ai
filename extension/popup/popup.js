const els = {
  apiBaseUrl: document.getElementById('apiBaseUrl'),
  saveSettings: document.getElementById('saveSettings'),
  resumeFile: document.getElementById('resumeFile'),
  parseBtn: document.getElementById('parseBtn'),
  autofillBtn: document.getElementById('autofillBtn'),
  resumeMeta: document.getElementById('resumeMeta'),
  status: document.getElementById('status'),
};

// Listen for status logs from content script
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'STATUS_LOG') {
    setStatus(msg.message, 'ok');
  }
});

function setStatus(text, kind = '') {
  els.status.textContent = text || '';
  els.status.className = `status ${kind}`.trim();
}

function api(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: 'API_FETCH', ...message }, (res) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!res?.ok) {
        reject(new Error(res?.error || 'API call failed'));
        return;
      }
      resolve(res.data);
    });
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0];
}

async function loadSettings() {
  const data = await chrome.storage.local.get([
    'apiBaseUrl',
    'resume',
    'resumeFileName',
    'historyId',
    'fullAutoMode'
  ]);
  els.apiBaseUrl.value = data.apiBaseUrl || 'http://127.0.0.1:5050';
  document.getElementById('fullAutoMode').checked = !!data.fullAutoMode;
  if (data.resume) {
    const name = data.resume.name || 'Candidate';
    els.resumeMeta.textContent = `Loaded: ${data.resumeFileName || 'resume'} (${name})`;
  }
}

async function saveSettings() {
  const apiBaseUrl = els.apiBaseUrl.value.trim().replace(/\/$/, '');
  if (!apiBaseUrl) {
    setStatus('API URL is required', 'error');
    return;
  }
  const fullAutoMode = document.getElementById('fullAutoMode').checked;
  await chrome.storage.local.set({ apiBaseUrl, fullAutoMode });
  setStatus('Settings saved', 'ok');
}

async function parseResume() {
  const file = els.resumeFile.files?.[0];
  if (!file) {
    setStatus('Pick a PDF or DOCX first', 'error');
    return;
  }

  setStatus('Parsing resume...');

  try {
    const tab = await getActiveTab();
    const storage = await chrome.storage.local.get(['sessionId']);
    const fileBase64 = await fileToBase64(file);

    const data = await api({
      path: '/api/resume/parse',
      method: 'POST',
      isFormData: true,
      body: {
        fileBase64,
        fileName: file.name,
        mimeType: file.type,
        fields: {
          jobUrl: tab?.url || '',
          jobTitle: tab?.title || '',
          sessionId: storage.sessionId || '',
        },
      },
    });

    await chrome.storage.local.set({
      resume: data.resume,
      historyId: data.historyId || null,
      resumeFileName: file.name,
      resumeMimeType: file.type,
      resumeBase64: fileBase64,
    });

    els.resumeMeta.textContent = `Parsed: ${file.name} (${data.resume?.name || 'ok'})`;
    setStatus('Resume ready', 'ok');
  } catch (err) {
    setStatus(err.message || 'Parse failed', 'error');
  }
}

async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'PING' });
    return;
  } catch (_) {
    // not injected yet
  }

  await chrome.scripting.executeScript({
    target: { tabId },
    files: [
      'content/formScanner.js',
      'content/fieldFiller.js',
      'content/navigator.js',
      'content/content.js',
    ],
  });
  await chrome.scripting.insertCSS({
    target: { tabId },
    files: ['content/content.css'],
  });
}

async function runAutofill() {
  const { resume, historyId, resumeBase64 } = await chrome.storage.local.get(['resume', 'historyId', 'resumeBase64']);
  if (!resumeBase64) {
    setStatus('Please re-select your Resume file (PDF) to save it for auto-upload!', 'error');
    return;
  }

  const tab = await getActiveTab();
  if (!tab?.id) {
    setStatus('No active tab', 'error');
    return;
  }



  els.autofillBtn.disabled = true;
  setStatus('Scanning page...');

  try {
    await ensureContentScript(tab.id);

    const response = await chrome.tabs.sendMessage(tab.id, {
      type: 'RUN_AUTOFILL',
      resume,
      historyId,
    });

    if (!response?.ok) {
      throw new Error(response?.error || 'Autofill failed');
    }

    setStatus(
      `Mapped ${response.filled || 0}/${response.total || 0} fields`,
      'ok'
    );
  } catch (err) {
    if (String(err.message || '').includes('Could not establish connection')) {
      setStatus('Reload the Workday tab, then try again', 'error');
    } else {
      setStatus(err.message || 'Autofill failed', 'error');
    }
  } finally {
    els.autofillBtn.disabled = false;
  }
}

els.saveSettings.addEventListener('click', saveSettings);
els.resumeFile.addEventListener('change', parseResume);
els.autofillBtn.addEventListener('click', runAutofill);

document.getElementById('dashboardBtn').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });
});

document.addEventListener('click', async (e) => {
  if (e.target.matches('.portal-btn')) {
    let url = e.target.getAttribute('data-url');
    if (url) {
      try {
        const { resume } = await chrome.storage.local.get(['resume']);
        if (resume) {
          let query = '';
          if (resume.experience && resume.experience.length > 0 && resume.experience[0].title) {
            query = resume.experience[0].title;
          }
          if (query) {
            url += `?q=${encodeURIComponent(query)}`;
          }
        }
      } catch (err) {
        console.error('Failed to append search query', err);
      }
      chrome.tabs.create({ url });
    }
  }
});

document.getElementById('fullAutoMode').addEventListener('change', async (e) => {
  await chrome.storage.local.set({ fullAutoMode: e.target.checked });
  setStatus(`Auto Bot ${e.target.checked ? 'Enabled' : 'Disabled'}`, 'ok');
});

loadSettings()
  .catch((err) => setStatus(err.message, 'error'));
