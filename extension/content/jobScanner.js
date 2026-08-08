(function initJobScanner() {
  let scannedJobIds = new Set();
  let scanning = false;
  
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

  async function scanAndScoreJobs() {
    if (scanning) return;
    
    // We only care about search pages, not the individual job application page
    if (!window.location.pathname.includes('/jobs') && !window.location.pathname.includes('/fs/search')) {
      return;
    }

    const { resume } = await chrome.storage.local.get(['resume']);
    if (!resume) return; // No resume loaded, do nothing

    // Find job links
    const jobLinks = Array.from(document.querySelectorAll('a[href*="/job/"], a[href*="/job-details/"]'));
    if (!jobLinks.length) return;

    const jobsToScore = [];
    
    for (const link of jobLinks) {
      // Find the closest container for the job (usually an li)
      const container = link.closest('li') || link.closest('div[role="listitem"]') || link.parentElement;
      if (!container || container.hasAttribute('data-wai-scored')) continue;

      const url = new URL(link.href);
      const id = url.pathname;
      
      if (scannedJobIds.has(id)) continue;
      
      const title = link.textContent.trim();
      const descriptionEl = container.querySelector('[data-automation-id="locations"], .css-1yofrnt, ul');
      const description = descriptionEl ? descriptionEl.textContent.trim() : '';

      scannedJobIds.add(id);
      container.setAttribute('data-wai-scored', 'pending');
      
      jobsToScore.push({ id, title, description, container });
    }

    if (!jobsToScore.length) return;
    scanning = true;

    try {
      // Create a map to look up containers
      const containerMap = new Map();
      jobsToScore.forEach(j => containerMap.set(j.id, j.container));

      const reqJobs = jobsToScore.map(j => ({ id: j.id, title: j.title, description: j.description }));
      
      const data = await api({
        path: '/api/jobs/score',
        method: 'POST',
        body: { resume, jobs: reqJobs }
      });

      if (data && data.scores) {
        for (const s of data.scores) {
          const container = containerMap.get(s.id);
          if (!container) continue;
          
          container.setAttribute('data-wai-scored', 'true');
          
          let badge = container.querySelector('.wai-match-badge');
          if (!badge) {
            badge = document.createElement('div');
            badge.className = 'wai-match-badge';
            
            // Insert it near the title
            const linkEl = container.querySelector(`a[href$="${s.id.split('/').pop()}"]`) || container.querySelector('a');
            if (linkEl && linkEl.parentElement) {
              linkEl.parentElement.appendChild(badge);
            } else {
              container.appendChild(badge);
            }
          }
          
          const score = parseInt(s.score, 10) || 0;
          let color = '#ef4444'; // red
          if (score >= 80) color = '#22c55e'; // green
          else if (score >= 50) color = '#eab308'; // yellow
          
          badge.innerHTML = `<span style="background-color: ${color}; color: white; padding: 2px 6px; border-radius: 12px; font-size: 11px; font-weight: bold; margin-left: 8px;" title="${s.reason || 'AI Match'}" data-score="${score}">${score}% Match</span>`;
        }
        
        // Show Auto-Apply Button if Full Auto Mode is enabled
        const { fullAutoMode } = await chrome.storage.local.get(['fullAutoMode']);
        if (fullAutoMode && data.scores.length > 0) {
          showAutoApplyButton();
        }
      }
    } catch (err) {
      console.error('Workday AI: Job scoring failed', err);
    } finally {
      scanning = false;
    }
  }

  function showAutoApplyButton() {
    if (document.getElementById('wai-auto-apply-btn')) return;
    
    const btn = document.createElement('button');
    btn.id = 'wai-auto-apply-btn';
    btn.innerHTML = '🤖 Auto-Apply to Top 3 Matches';
    btn.style.cssText = 'position: fixed; bottom: 20px; right: 20px; z-index: 999999; background: #3b82f6; color: white; border: none; padding: 12px 20px; border-radius: 8px; font-weight: bold; font-size: 14px; cursor: pointer; box-shadow: 0 4px 6px rgba(0,0,0,0.1);';
    
    btn.addEventListener('click', () => {
      btn.innerText = 'Queueing...';
      btn.disabled = true;
      
      const allScored = Array.from(document.querySelectorAll('.wai-match-badge span[data-score]'));
      const sorted = allScored
        .map(span => ({
          score: parseInt(span.getAttribute('data-score'), 10),
          url: span.closest('li, div[role="listitem"]').querySelector('a[href*="/job/"], a[href*="/job-details/"]').href
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);
        
      if (sorted.length === 0) {
        btn.innerText = 'No jobs scored yet';
        return;
      }
      
      const urls = sorted.map(job => job.url);
      chrome.runtime.sendMessage({ type: 'QUEUE_JOBS', urls }, () => {
        btn.innerText = 'Jobs Queued! Bot started.';
        setTimeout(() => btn.remove(), 3000);
      });
    });
    
    document.body.appendChild(btn);
  }

  // Observe the document for new job results loading in
  const observer = new MutationObserver((mutations) => {
    let shouldScan = false;
    for (const m of mutations) {
      if (m.addedNodes.length > 0) {
        shouldScan = true;
        break;
      }
    }
    if (shouldScan) {
      // Debounce the scan
      clearTimeout(window._waiScanTimer);
      window._waiScanTimer = setTimeout(scanAndScoreJobs, 1500);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
  
  // Initial scan
  setTimeout(scanAndScoreJobs, 2000);

})();
