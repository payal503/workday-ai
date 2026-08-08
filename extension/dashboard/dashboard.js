document.addEventListener('DOMContentLoaded', async () => {
    const historyList = document.getElementById('historyList');
    const totalApplied = document.getElementById('totalApplied');
    const totalFields = document.getElementById('totalFields');
    const modal = document.getElementById('auditModal');
    const closeBtn = document.querySelector('.close');
    const modalTitle = document.getElementById('modalTitle');
    const modalMeta = document.getElementById('modalMeta');
    const auditTableBody = document.getElementById('auditTableBody');

    // Fetch history from local storage
    async function loadDashboard() {
        try {
            const data = await chrome.storage.local.get(['auditLogs']);
            const logs = data.auditLogs || [];
            
            if (logs.length === 0) {
                return; // Leave empty state
            }

            historyList.innerHTML = '';
            let fieldsCount = 0;

            logs.reverse().forEach((log, index) => {
                fieldsCount += (log.results ? log.results.length : 0);
                
                const item = document.createElement('div');
                item.className = 'history-item';
                
                const when = new Date(log.timestamp).toLocaleString();
                
                item.innerHTML = `
                    <div class="history-item-info">
                        <h3>${escapeHtml(log.jobTitle || log.url)}</h3>
                        <p>${escapeHtml(log.platform)} &bull; ${escapeHtml(when)} &bull; Mapped ${log.results?.length || 0} fields</p>
                    </div>
                    <div class="history-item-actions">
                        <button class="view-log-btn" data-index="${index}">View Audit Log</button>
                    </div>
                `;
                historyList.appendChild(item);
            });

            totalApplied.textContent = logs.length;
            totalFields.textContent = fieldsCount;

            // Add event listeners to buttons
            document.querySelectorAll('.view-log-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const idx = e.target.getAttribute('data-index');
                    showModal(logs[idx]);
                });
            });

        } catch (err) {
            console.error('Error loading dashboard:', err);
        }
    }

    function showModal(log) {
        modalTitle.textContent = log.jobTitle || 'Application';
        modalMeta.textContent = `${log.platform} - ${new Date(log.timestamp).toLocaleString()}`;
        
        auditTableBody.innerHTML = '';
        
        if (log.results && log.results.length > 0) {
            log.results.forEach(res => {
                const tr = document.createElement('tr');
                let confStr = '100%';
                if (res.confidence !== undefined) {
                    confStr = `${Math.round(res.confidence * 100)}%`;
                }
                
                tr.innerHTML = `
                    <td>${escapeHtml(res.label || res.id)}</td>
                    <td>${escapeHtml(res.value)}</td>
                    <td><span style="color: ${res.confidence > 0.8 ? 'var(--success)' : 'orange'}">${confStr}</span></td>
                `;
                auditTableBody.appendChild(tr);
            });
        } else {
            auditTableBody.innerHTML = '<tr><td colspan="3" style="text-align: center;">No fields mapped in this step.</td></tr>';
        }
        
        modal.style.display = 'block';
    }

    closeBtn.onclick = function() {
        modal.style.display = 'none';
    }

    window.onclick = function(event) {
        if (event.target == modal) {
            modal.style.display = 'none';
        }
    }

    function escapeHtml(value) {
        return String(value || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
    }

    loadDashboard();
});
