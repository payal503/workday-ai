// scans visible Workday-ish form controls and returns a normalized field list

(function initFormScanner(global) {
  function visible(el) {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.type === 'file' || el.tagName.toLowerCase() === 'file') return true; // File inputs are always hidden by CSS
    
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function cleanLabel(text) {
    return String(text || '')
      .replace(/\*/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function labelFor(el) {
    if (el.labels && el.labels.length) {
      return cleanLabel(el.labels[0].innerText || el.labels[0].textContent);
    }

    const aria = el.getAttribute('aria-label');
    if (aria) return cleanLabel(aria);

    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const parts = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id))
        .filter(Boolean)
        .map((n) => cleanLabel(n.innerText || n.textContent));
      if (parts.length) return parts.join(' ');
    }

    // walk up a bit for nearby text Workday often uses
    let node = el.parentElement;
    for (let i = 0; i < 4 && node; i += 1) {
      const candidate =
        node.querySelector('label, legend, [data-automation-id*="label"], .css-1s1r74j') ||
        null;
      if (candidate) {
        const t = cleanLabel(candidate.innerText || candidate.textContent);
        if (t && t.length < 120) return t;
      }
      node = node.parentElement;
    }

    return cleanLabel(el.getAttribute('placeholder') || el.name || el.id || 'Unknown field');
  }

  function sectionFor(el) {
    const heading = el.closest('section, fieldset, [role="group"]');
    if (!heading) return '';
    const h =
      heading.querySelector('h1,h2,h3,legend,[data-automation-id*="header"]') ||
      null;
    return cleanLabel(h?.innerText || h?.textContent || '');
  }

  function fieldType(el) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'select') return 'select';
    if (tag === 'textarea') return 'textarea';
    if (el.getAttribute('role') === 'combobox' || el.getAttribute('aria-haspopup') === 'listbox') {
      return 'combobox';
    }
    if (el.getAttribute('role') === 'radio') return 'radio';
    if (el.getAttribute('role') === 'checkbox') return 'checkbox';
    
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (['checkbox', 'radio', 'file', 'date', 'email', 'tel', 'number'].includes(type)) {
      return type;
    }
    return 'text';
  }

  function optionsFor(el) {
    if (el.tagName.toLowerCase() === 'select') {
      return Array.from(el.options || [])
        .map((o) => cleanLabel(o.textContent))
        .filter(Boolean)
        .slice(0, 40);
    }
    return [];
  }

  function uid(el, index) {
    return (
      el.getAttribute('data-automation-id') ||
      el.id ||
      el.name ||
      `field_${index}`
    );
  }

  function currentValue(el, type) {
    if (type === 'checkbox' || type === 'radio') return el.checked;
    if (type === 'file') return el.files?.[0]?.name || '';
    return el.value || el.getAttribute('value') || '';
  }

  function scan(root = document) {
    const nodes = root.querySelectorAll(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select, [role="combobox"], [role="radio"], [role="checkbox"]'
    );

    const fields = [];
    let i = 0;
    for (const el of nodes) {
      if (!visible(el)) continue;
      const type = fieldType(el);
      const id = `${uid(el, i)}_${i}`;
      el.setAttribute('data-wai-id', id);

      fields.push({
        id,
        label: labelFor(el),
        type,
        required: el.required || el.getAttribute('aria-required') === 'true',
        options: optionsFor(el),
        section: sectionFor(el),
        currentValue: currentValue(el, type),
      });
      i += 1;
    }

    return fields;
  }

  function findByWaiId(id) {
    return document.querySelector(`[data-wai-id="${CSS.escape(id)}"]`);
  }

  global.WorkdayFormScanner = { scan, findByWaiId, visible, labelFor };
})(window);
