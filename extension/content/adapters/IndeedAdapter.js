class IndeedAdapter {
    constructor() {
        this.name = 'Indeed Adapter';
    }

    match(url) {
        return url.includes('indeed.com');
    }

    async scan() {
        // Indeed Apply is typically inside an iframe. 
        // This content script must run inside the iframe context (all_frames: true).
        const fields = [];
        const inputs = document.querySelectorAll('input:not([type="hidden"]), select, textarea');
        inputs.forEach((el, index) => {
            const id = el.id || `in-input-${index}`;
            el.setAttribute('data-wai-id', id);
            
            let labelText = '';
            const label = document.querySelector(`label[for="${el.id}"]`);
            if (label) {
                labelText = label.textContent.trim();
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
                    let matched = false;
                    for (const opt of el.options) {
                        if (opt.textContent.toLowerCase().includes(String(mapping.value).toLowerCase())) {
                            el.value = opt.value;
                            matched = true;
                            break;
                        }
                    }
                    if (matched) el.dispatchEvent(new Event('change', { bubbles: true }));
                } else if (el.type === 'radio' || el.type === 'checkbox') {
                    const want = mapping.value === true || String(mapping.value).toLowerCase() === 'yes';
                    if (el.checked !== want) el.click();
                } else {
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
        const nextBtn = document.querySelector('.ia-continueButton');
        if (nextBtn && !nextBtn.disabled) {
            nextBtn.click();
            return { ok: true, state: 'next' };
        }

        const submitBtn = document.querySelector('.ia-submitButton');
        if (submitBtn) {
            return { ok: false, state: 'review', message: 'Review page reached' };
        }

        return { ok: false };
    }
}

window.IndeedAdapter = IndeedAdapter;
