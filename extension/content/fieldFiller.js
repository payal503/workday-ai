// fills scanned fields using React-friendly events where we can

(function initFieldFiller(global) {
  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function setNativeValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
  }

  function setNativeChecked(el, checked) {
    const proto = HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'checked');
    if (desc && desc.set) {
      desc.set.call(el, checked);
    } else {
      el.checked = checked;
    }
  }

  function fire(el, type, opts = {}) {
    el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true, ...opts }));
  }

  function simulateClick(el) {
    if (!el) return;
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
    el.click();
  }

  function simulateType(el, value, shouldBlur = true) {
    el.focus();
    setNativeValue(el, '');
    fire(el, 'input');
    
    setNativeValue(el, String(value));
    
    const tracker = el._valueTracker;
    if (tracker) {
      tracker.setValue('');
    }
    
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    if (shouldBlur) el.blur();
  }

  async function fillText(el, value) {
    let valStr = String(value);
    const labelText = (window.WorkdayFormScanner.labelFor(el) || '').toLowerCase();
    if (labelText.includes('phone') && !labelText.includes('code') && !labelText.includes('device') && !labelText.includes('extension')) {
      valStr = valStr.replace(/^\+\d{1,3}\s*/, '');
    }
    simulateType(el, valStr, true);
  }

  async function fillSelect(el, value) {
    const target = String(value).toLowerCase();
    let matched = null;
    for (const opt of el.options) {
      const text = (opt.textContent || '').trim().toLowerCase();
      const val = String(opt.value || '').toLowerCase();
      if (text === target || val === target || text.includes(target) || target.includes(text)) {
        matched = opt;
        break;
      }
    }
    if (!matched) return false;
    el.value = matched.value;
    fire(el, 'input');
    fire(el, 'change');
    return true;
  }

  async function fillCheckbox(el, value) {
    const want =
      value === true ||
      String(value).toLowerCase() === 'yes' ||
      String(value).toLowerCase() === 'true';
    if (el.checked !== want) {
      // Generalize: click label if possible to trigger custom framework events
      const label = el.closest('label') || document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) {
        simulateClick(label);
      } else {
        simulateClick(el);
      }
      fire(el, 'change');
    }
    return true;
  }

  async function fillRadio(el, value) {
    const target = String(value).toLowerCase();
    
    // Find all radios in the document to group them
    const name = el.name;
    let group = [];
    if (name) {
      group = Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(name)}"]`));
    } else {
      const container = el.closest('fieldset, [role="group"], [role="radiogroup"], .radio-group, div') || document.body;
      group = Array.from(container.querySelectorAll('input[type="radio"], [role="radio"]'));
    }
    if (!group.includes(el)) group.push(el);
    
    for (const radio of group) {
      // Look everywhere near the radio button for the text "Yes" or "No"
      let text = '';
      const label = radio.closest('label') || document.querySelector(`label[for="${CSS.escape(radio.id)}"]`);
      if (label) text += ' ' + label.textContent;
      
      const parent = radio.parentElement;
      if (parent) text += ' ' + parent.textContent;
      
      let sibling = radio.nextElementSibling;
      while (sibling) {
        text += ' ' + sibling.textContent;
        sibling = sibling.nextElementSibling;
      }
      text = text.toLowerCase();
      
      if (text.includes(target) || radio.textContent.toLowerCase().includes(target)) {
        setNativeChecked(radio, true);
        fire(radio, 'input');
        fire(radio, 'change');
        if (label) {
          simulateClick(label);
        } else if (parent) {
          simulateClick(parent);
        } else {
          simulateClick(radio);
        }
        fire(radio, 'change');
        return true;
      }
    }
    return false;
  }

  async function fillCombobox(el, value) {
    const targetStr = String(value).toLowerCase();
    
    simulateClick(el);
    el.focus();
    await sleep(200);
    
    if (el.tagName.toLowerCase() === 'input') {
       simulateType(el, String(value), false); // Do NOT blur, keeps dropdown open
    }
    
    // Workday specifically responds to ArrowDown to open the popup
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }));
    await sleep(800); // Wait for list to fetch and render
    
    let options = Array.from(document.querySelectorAll('[data-automation-id*="promptOption"], [role="option"], [role="menuitem"], li, .css-1ycbxco, [data-automation-id*="menuItem"]'));
    let match = options.find(opt => {
      const text = opt.textContent.trim().toLowerCase();
      return text === targetStr || text.includes(targetStr) || targetStr.includes(text);
    });
    
    if (match) {
      simulateClick(match);
      fire(el, 'change');
      return true;
    }
    
    // If not found, simulate typing it character by character if it's an input
    if (el.tagName.toLowerCase() === 'input') {
      setNativeValue(el, '');
      for (const char of targetStr) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: char, bubbles: true }));
        setNativeValue(el, el.value + char);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new KeyboardEvent('keyup', { key: char, bubbles: true }));
        await sleep(50);
      }
      await sleep(800);
      
      options = Array.from(document.querySelectorAll('[data-automation-id*="promptOption"], [role="option"], [role="menuitem"], li, [data-automation-id*="menuItem"]'));
      match = options.find(opt => {
        const text = opt.textContent.trim().toLowerCase();
        return text === targetStr || text.includes(targetStr) || targetStr.includes(text);
      });
      
      if (match) {
        simulateClick(match);
      } else if (options.length > 0) {
        // Safe fallback: pick the first real option if we still can't match it
        let safeOption = options.find(o => !o.textContent.toLowerCase().includes('select'));
        if (safeOption) simulateClick(safeOption);
        else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
      } else {
        // Final fallback
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
      }
    } else {
       if (options.length > 0) {
           let safeOption = options.find(o => !o.textContent.toLowerCase().includes('select'));
           if (safeOption) simulateClick(safeOption);
           else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
       } else {
           el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
       }
    }

    fire(el, 'change');
    el.blur();
    return true;
  }

  async function fillFile(el, value) {
    if (value === 'UPLOAD_RESUME') {
      try {
        const { resumeBase64, resumeFileName, resumeMimeType } = await chrome.storage.local.get(['resumeBase64', 'resumeFileName', 'resumeMimeType']);
        if (!resumeBase64) return false;
        
        const bin = Uint8Array.from(atob(resumeBase64), c => c.charCodeAt(0));
        const file = new File([bin], resumeFileName || 'resume.pdf', { type: resumeMimeType || 'application/pdf' });
        
        const dt = new DataTransfer();
        dt.items.add(file);
        
        // 1. Assign to files property
        el.files = dt.files;
        
        // 2. Dispatch change event (Workday typically listens to this)
        fire(el, 'input');
        fire(el, 'change');
        
        // 3. Dispatch a 'drop' event on the dropzone, in case Workday relies on Drag-and-Drop
        const dropzone = el.closest('div[data-automation-id*="drop"], .css-1s6z0, form') || el.parentElement;
        if (dropzone) {
          const dropEvent = new DragEvent('drop', {
            dataTransfer: dt,
            bubbles: true,
            cancelable: true
          });
          dropzone.dispatchEvent(dropEvent);
        }
        
        // HUGE DELAY: We must wait for Workday's XHR request to finish uploading the file
        // before the bot clicks Next, otherwise Workday thinks it's still empty.
        await sleep(4000);
        
        return true;
      } catch (err) {
        console.error('File upload failed', err);
        return false;
      }
    }
    return false;
  }

  async function fillOne(el, mapping) {
    if (!el || mapping.skip) return { ok: false, reason: 'skipped' };
    if (mapping.value === '' || mapping.value == null) {
      return { ok: false, reason: 'empty' };
    }

    // don't clobber good prefilled values
    if (mapping.source === 'prefilled') {
      return { ok: false, reason: 'prefilled' };
    }

    const type = el.tagName.toLowerCase() === 'select'
      ? 'select'
      : (el.getAttribute('type') || el.getAttribute('role') || 'text').toLowerCase();

    try {
      if (type === 'checkbox') {
        await fillCheckbox(el, mapping.value);
      } else if (type === 'radio') {
        await fillRadio(el, mapping.value);
      } else if (type === 'select' || el.tagName.toLowerCase() === 'select') {
        const ok = await fillSelect(el, mapping.value);
        if (!ok) return { ok: false, reason: 'no option match' };
      } else if (type === 'combobox' || el.getAttribute('role') === 'combobox') {
        await fillCombobox(el, mapping.value);
      } else if (type === 'file') {
        await fillFile(el, mapping.value);
      } else {
        await fillText(el, mapping.value);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err.message || 'fill error' };
    }
  }

  async function fillAll(mappings, { delayMs = 80 } = {}) {
    let filled = 0;
    const results = [];

    for (const mapping of mappings) {
      const el = window.WorkdayFormScanner.findByWaiId(mapping.id);
      const result = await fillOne(el, mapping);
      if (result.ok) filled += 1;
      results.push({ id: mapping.id, ...result });
      if (delayMs) await sleep(delayMs);
    }

    return { filled, total: mappings.length, results };
  }

  global.WorkdayFieldFiller = { fillAll, fillOne, sleep };
})(window);
