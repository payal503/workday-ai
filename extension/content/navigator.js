// step navigation helpers for multi-page Workday application forms

(function initNavigator(global) {
  const NEXT_EXACT = [
    'next',
    'continue',
    'save and continue',
    'save & continue',
    'continue to next step',
    'review'
  ];

  const SUBMIT_EXACT = ['submit', 'submit application', 'submit your application'];

  function textOf(el) {
    return String(el.innerText || el.value || el.getAttribute('aria-label') || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function visible(el) {
    return window.WorkdayFormScanner?.visible
      ? window.WorkdayFormScanner.visible(el)
      : true;
  }

  // ignore carousel / job list arrows that also say "next"
  function looksLikeAppNav(el) {
    const auto = (el.getAttribute('data-automation-id') || '').toLowerCase();
    if (
      /bottom-navigation|bottombutton|next|continue|submit|wizard/i.test(auto)
    ) {
      return true;
    }

    // footer/action bars on application pages
    const inFooter = el.closest(
      '[data-automation-id*="bottom"], [data-automation-id*="Footer"], footer, [class*="footer"], [class*="Footer"]'
    );
    if (inFooter) return true;

    // reject tiny icon-only carousel buttons
    const t = textOf(el);
    if (!t || t.length > 40) return false;
    if (/previous|back|close|cancel|apply|sign in|create account/i.test(t)) {
      return false;
    }
    return NEXT_EXACT.includes(t) || SUBMIT_EXACT.includes(t);
  }

  function candidates() {
    return Array.from(
      document.querySelectorAll(
        'button, a[role="button"], input[type="button"], input[type="submit"], [data-automation-id]'
      )
    ).filter((el) => visible(el));
  }

  function findByExactText(wantedList) {
    const list = candidates();

    // 1) Workday automation ids first
    const byAuto = list.find((el) => {
      const id = (el.getAttribute('data-automation-id') || '').toLowerCase();
      return wantedList.some((w) => id.includes(w.replace(/\s+/g, '')));
    });
    if (byAuto && looksLikeAppNav(byAuto)) return byAuto;

    // 2) exact label match only (no loose includes)
    for (const want of wantedList) {
      const hit = list.find((el) => textOf(el) === want && looksLikeAppNav(el));
      if (hit) return hit;
    }

    return null;
  }

  function pageHint() {
    const url = location.href.toLowerCase();
    const hasApply = /\/apply|\/jobApplication|application/i.test(url);
    const applyBtn = candidates().find((el) => textOf(el) === 'apply');
    return {
      likelyOnJobDetails: Boolean(applyBtn) && !hasApply,
      likelyInApplication: hasApply || Boolean(
        document.querySelector('[data-automation-id*="applyFlow"], [data-automation-id*="wizard"], [data-automation-id="formField"]')
      ) && !Boolean(document.querySelector('[data-automation-id="jobResults"]')),
    };
  }

  async function clickNext() {
    const hint = pageHint();
    if (hint.likelyOnJobDetails) {
      return {
        ok: false,
        reason: 'You are still on the job page. Click Apply on the Workday page first, then Scan & autofill again.',
      };
    }

    let btn = findByExactText(NEXT_EXACT);
    
    // Broad fallback if exact text didn't match
    if (!btn) {
       btn = candidates().find(el => {
          const t = textOf(el);
          return (t.includes('next') || t.includes('continue')) && looksLikeAppNav(el);
       });
    }

    if (!btn) {
      // Are we on the review page? (Next is missing, but Submit is present)
      const submitBtn = findByExactText(SUBMIT_EXACT);
      if (submitBtn || document.querySelector('[data-automation-id="reviewSection"]')) {
         return { ok: false, state: 'review' };
      }
      return {
        ok: false,
        reason: 'No application Next/Continue button found on this step.',
      };
    }
    btn.click();
    await window.WorkdayFieldFiller.sleep(800);
    return { ok: true, label: textOf(btn) };
  }

  async function clickSubmit() {
    const hint = pageHint();
    if (hint.likelyOnJobDetails) {
      return {
        ok: false,
        reason: 'Not in the application form yet. Click Apply first.',
      };
    }

    const btn = findByExactText(SUBMIT_EXACT);
    if (!btn) return { ok: false, reason: 'Submit button not found on this page' };
    btn.click();
    return { ok: true, label: textOf(btn) };
  }

  function watchDom(onChange, timeoutMs = 15000) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (payload) => {
        if (done) return;
        done = true;
        observer.disconnect();
        clearTimeout(timer);
        resolve(payload);
      };

      const observer = new MutationObserver(() => {
        try {
          if (onChange()) finish({ ok: true });
        } catch (err) {
          finish({ ok: false, error: err.message });
        }
      });

      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
      });

      const timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }), timeoutMs);

      try {
        if (onChange()) finish({ ok: true });
      } catch (_) {
        // ignore
      }
    });
  }

  async function autoClickApply() {
    // Check if modal with options like "Apply Manually", "Autofill with Resume" is open
    const modalBtns = candidates().filter(el => {
      const txt = textOf(el);
      return txt.includes('apply manually') || txt.includes('autofill with resume') || txt.includes('apply with resume') || txt.includes('use my last application');
    });
    
    if (modalBtns.length > 0) {
      // Prefer "Apply Manually" so our extension does the heavy lifting, or Autofill. 
      const manualBtn = modalBtns.find(el => textOf(el).includes('apply manually'));
      if (manualBtn) {
        manualBtn.click();
        return true;
      }
      modalBtns[0].click();
      return true;
    }

    // Check if main Apply button is visible on job details
    const hint = pageHint();
    if (hint.likelyOnJobDetails) {
        const applyBtn = candidates().find(el => textOf(el) === 'apply');
        if (applyBtn) {
            applyBtn.click();
            return true;
        }
    }
    return false;
  }

  global.WorkdayNavigator = { clickNext, clickSubmit, findByExactText, pageHint, watchDom, autoClickApply };
})(window);
