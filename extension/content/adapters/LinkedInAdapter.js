class LinkedInAdapter {
    constructor() {
        this.name = 'LinkedIn Adapter';
    }

    match(url) {
        return url.includes('linkedin.com/jobs');
    }

    async scan() {
        const fields = [];
        // Look inside the Easy Apply modal if it's open
        const modal = document.querySelector('.jobs-easy-apply-modal');
        if (!modal) return [];

        const inputs = modal.querySelectorAll('input:not([type="hidden"]), select, textarea');
        inputs.forEach((el, index) => {
            const id = el.id || `li-input-${index}`;
            el.setAttribute('data-wai-id', id);
            
            let labelText = '';
            const label = modal.querySelector(`label[for="${el.id}"]`);
            if (label) {
                labelText = label.textContent.trim();
            } else {
                const parent = el.closest('.fb-dash-form-element');
                if (parent) {
                    const span = parent.querySelector('span[aria-hidden="true"], legend span');
                    if (span) labelText = span.textContent.trim();
                }
            }

            fields.push({
                id,
                type: el.tagName.toLowerCase() === 'select' ? 'select' : el.type || 'text',
                label: labelText || el.getAttribute('aria-label') || el.name || 'Unknown',
                required: el.required || el.getAttribute('aria-required') === 'true',
                currentValue: el.value || ''
            });
        });
        return fields;
    }

    async fill(mappings) {
        let filled = 0;
        const results = [];
        
        for (const mapping of mappings) {
            if (mapping.skip || !mapping.value) {
                results.push({ id: mapping.id, ok: false, reason: 'skipped' });
                continue;
            }

            const el = document.querySelector(`[data-wai-id="${mapping.id}"]`);
            if (!el) {
                results.push({ id: mapping.id, ok: false, reason: 'element not found' });
                continue;
            }

            try {
                if (el.tagName.toLowerCase() === 'select') {
                    // Match option
                    let matched = false;
                    for (const opt of el.options) {
                        if (opt.textContent.toLowerCase().includes(String(mapping.value).toLowerCase())) {
                            el.value = opt.value;
                            matched = true;
                            break;
                        }
                    }
                    if (matched) {
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                } else if (el.type === 'radio' || el.type === 'checkbox') {
                    const want = mapping.value === true || String(mapping.value).toLowerCase() === 'yes';
                    if (el.checked !== want) {
                        el.click();
                    }
                } else {
                    // text input
                    el.value = mapping.value;
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                }
                
                filled++;
                results.push({ id: mapping.id, ok: true, value: mapping.value, confidence: mapping.confidence });
            } catch (err) {
                results.push({ id: mapping.id, ok: false, reason: err.message });
            }
        }
        
        return { filled, total: mappings.length, results };
    }

    async clickNext() {
        const modal = document.querySelector('.jobs-easy-apply-modal');
        if (!modal) return { ok: false };

        const nextBtn = modal.querySelector('button[aria-label="Continue to next step"], button[aria-label="Review your application"]');
        if (nextBtn && !nextBtn.disabled) {
            nextBtn.click();
            return { ok: true, state: 'next' };
        }

        const submitBtn = modal.querySelector('button[aria-label="Submit application"]');
        if (submitBtn) {
            return { ok: false, state: 'review', message: 'Review page reached' };
        }

        return { ok: false };
    }
}

window.LinkedInAdapter = LinkedInAdapter;
