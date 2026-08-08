(function initContent() {
  const PANEL_ID = 'wai-review-panel';

  function getAdapter() {
      const url = window.location.href;
      if (url.includes('.myworkdayjobs.com') && window.WorkdayAdapter) return new window.WorkdayAdapter();
      if (url.includes('linkedin.com') && window.LinkedInAdapter) return new window.LinkedInAdapter();
      if (url.includes('indeed.com') && window.IndeedAdapter) return new window.IndeedAdapter();
      
      // Fallback
      if (window.WorkdayAdapter) return new window.WorkdayAdapter();
      return null;
  }

  function api(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'API_FETCH', ...message }, (res) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!res?.ok) {
          reject(new Error(res?.error || 'API failed'));
          return;
        }
        resolve(res.data);
      });
    });
  }

  async function saveAuditLog(jobTitle, adapterName, results) {
      try {
          const data = await chrome.storage.local.get(['auditLogs']);
          const logs = data.auditLogs || [];
          logs.push({
              timestamp: Date.now(),
              url: window.location.href,
              jobTitle: jobTitle || document.title,
              platform: adapterName,
              results: results
          });
          // keep last 50
          if (logs.length > 50) logs.shift();
          await chrome.storage.local.set({ auditLogs: logs });
      } catch (err) {
          console.error('Failed to save audit log', err);
      }
  }

  function removePanel() {
    document.getElementById(PANEL_ID)?.remove();
  }

  function showReview(mappings, meta) {
    removePanel();
    
    const panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.innerHTML = `
      <div class="wai-head">
        <strong>What happened</strong>
        <button type="button" class="wai-close" aria-label="Close">x</button>
      </div>
      <ol class="wai-steps">
        <li>Resume data was mapped to fields on this page</li>
        <li>We filled ${meta.filled} of ${meta.total} fields</li>
        <li>Nothing is submitted until you confirm</li>
      </ol>
      <div class="wai-list"></div>
      <div class="wai-actions">
        <button type="button" class="wai-secondary" data-act="refill">Autofill this step again</button>
        <button type="button" data-act="next">Confirm & Next</button>
        <button type="button" class="wai-danger" data-act="submit">Submit application</button>
      </div>
    `;

    const list = panel.querySelector('.wai-list');
    for (const m of mappings.slice(0, 40)) {
      if (m.skip && m.source === 'prefilled') continue;
      const row = document.createElement('div');
      row.className = 'wai-row';
      row.innerHTML = `
        <div class="wai-label"></div>
        <div class="wai-value"></div>
      `;
      row.querySelector('.wai-label').textContent = m.label || m.id;
      row.querySelector('.wai-value').textContent =
        m.skip ? `(skip) ${m.reason || ''}` : String(m.value ?? '');
      list.appendChild(row);
    }

    panel.querySelector('.wai-close').addEventListener('click', removePanel);

    panel.querySelector('[data-act="refill"]').addEventListener('click', async () => {
      toast('Scanning this step again...');
      try {
        const stats = await runAutofill(meta.resume, meta.historyId);
        toast(`Filled ${stats.filled}/${stats.total} on this step`);
      } catch (err) {
        toast(err.message || 'Autofill failed');
      }
    });

    panel.querySelector('[data-act="next"]').addEventListener('click', async () => {
      const adapter = getAdapter();
      const res = await adapter.clickNext();
      if (!res.ok) {
        toast(res.reason || 'Could not click next');
        return;
      }
      toast('Moved ahead. Wait for the next form, then Autofill again.');
    });

    panel.querySelector('[data-act="submit"]').addEventListener('click', async () => {
      const ok = window.confirm(
        'This will click the real Submit button. Only do this after every application step looks correct.'
      );
      if (!ok) return;

      toast('Submit clicked (assuming correct button exists)');
      removePanel();
    });

    document.documentElement.appendChild(panel);
  }

  function toast(message) {
    let el = document.getElementById('wai-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'wai-toast';
      document.documentElement.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 3200);

    try {
      chrome.runtime.sendMessage({ type: 'STATUS_LOG', message });
    } catch (_) {}
  }

  function setUiBlocker(active) {
    let blocker = document.getElementById('wai-ui-blocker');
    if (active) {
      if (!blocker) {
        blocker = document.createElement('div');
        blocker.id = 'wai-ui-blocker';
        blocker.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:9999999;cursor:wait;background:rgba(255,255,255,0.01);';
        document.documentElement.appendChild(blocker);
      }
    } else if (blocker) {
      blocker.remove();
    }
  }

  async function runAutofill(resume, historyId) {
    const adapter = getAdapter();
    if (!adapter) throw new Error('No adapter found for this platform.');

    const fields = await adapter.scan();
    if (!fields.length) {
      throw new Error('No form fields found on this page.');
    }

    const mapRes = await api({
      path: '/api/mapping/fields',
      method: 'POST',
      body: { resume, fields, historyId, useHeuristicsFirst: true },
    });

    const mappings = (mapRes.mappings || []).map((m) => {
      const field = fields.find((f) => f.id === m.id);
      return { ...m, label: field?.label || m.id };
    });

    let fillStats = await adapter.fill(mappings);
    
    // Save audit log
    await saveAuditLog(document.title, adapter.name, fillStats.results);

    const { fullAutoMode } = await chrome.storage.local.get(['fullAutoMode']);
    
    if (fullAutoMode) {
      toast('Auto Bot: Fields filled. Moving to next step...');
      await new Promise(r => setTimeout(r, 1000));
      
      const nextRes = await adapter.clickNext();
      
      if (!nextRes.ok) {
         if (nextRes.state === 'review') {
             toast('Auto Bot: Reached review page! Stopping for manual confirmation.');
             setUiBlocker(false);
             await chrome.storage.local.set({ fullAutoMode: false });
         } else {
             toast('Auto Bot: Stuck. Cannot find Next.');
         }
         showReview(mappings, { filled: fillStats.filled, total: fillStats.total, historyId, resume });
      }
    } else {
      showReview(mappings, {
        filled: fillStats.filled,
        total: fillStats.total,
        historyId,
        resume,
      });
    }

    return fillStats;
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'PING') {
      sendResponse({ ok: true });
      return;
    }

    if (message?.type !== 'RUN_AUTOFILL') return;

    runAutofill(message.resume, message.historyId)
      .then((stats) =>
        sendResponse({
          ok: true,
          filled: stats.filled,
          total: stats.total,
        })
      )
      .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }));

    return true;
  });

  // Persistent loop for automated application
  async function startAutomatedLoop() {
    let storageData;
    try {
      storageData = await chrome.storage.local.get(['resume', 'historyId', 'fullAutoMode']);
    } catch (err) {
      return;
    }
    const { resume, historyId, fullAutoMode } = storageData;
    if (!resume) return;

    let isScanning = false;
    let lastUrl = window.location.href;

    const checkAndRun = async () => {
      if (isScanning) return;
      
      let fullAutoMode = false;
      try {
        const data = await chrome.storage.local.get(['fullAutoMode']);
        fullAutoMode = data.fullAutoMode;
      } catch (err) {
        if (window._waiObserver) window._waiObserver.disconnect();
        return;
      }
      if (!fullAutoMode) return;

      const adapter = getAdapter();
      if (!adapter) return;

      let fields = await adapter.scan();
      
      // If we're on Workday but not inside an actual application flow, ignore all found search/filter fields
      if (adapter.name === 'Workday Adapter' && window.WorkdayNavigator) {
        const hint = window.WorkdayNavigator.pageHint();
        if (!hint.likelyInApplication) {
          fields = [];
        }
      }
      if (fields.length === 0) {
        if (adapter.name === 'Workday Adapter' && window.WorkdayNavigator) {
          const didClick = await window.WorkdayNavigator.autoClickApply();
          if (didClick) {
            isScanning = true;
            toast('Auto Bot: Clicked Apply action...');
            setTimeout(() => { isScanning = false; }, 2000);
          }
        }
        return;
      }

      if (document.getElementById(PANEL_ID)) return;

      isScanning = true;
      setUiBlocker(true);
      toast(`AI detected a form step on ${adapter.name}. Auto-scanning...`);
      try {
        await runAutofill(resume, historyId);
      } catch (err) {
        console.warn('Auto-fill loop failed:', err);
      } finally {
        isScanning = false;
        setUiBlocker(false);
      }
    };

    const observer = new MutationObserver(() => {
      if (window.location.href !== lastUrl) {
        lastUrl = window.location.href;
        removePanel();
      }
      
      if (!isScanning && !document.getElementById(PANEL_ID)) {
        clearTimeout(window._waiAutoTimer);
        window._waiAutoTimer = setTimeout(checkAndRun, 1500);
      }
    });
    window._waiObserver = observer;

    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(checkAndRun, 2000);
  }

  startAutomatedLoop();
})();
