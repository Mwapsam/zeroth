/* ============================================================================
   ZBS PAY — Mobile/Tablet Payment Extension
   Drop-in module. Requires: data-action delegation already in app.
   ============================================================================ */
(function () {
  'use strict';

  const API_BASE = document.querySelector('meta[name="api-base"]')?.content || '';
  const CURRENCY = () => window.ZBS?.currency || 'ZMW';
  const SYMBOL   = () => window.ZBS?.currencySymbol || 'K';

  /* ---------- State ---------- */
  const state = {
    open: false,
    method: 'airtel',
    amount: 0,
    reference: '',
    purpose: '',
    processing: false,
    sheetEl: null,
  };

  /* ---------- Utilities ---------- */
  const fmt = (n) => Number(n || 0).toLocaleString('en-ZM', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function')
        node.addEventListener(k.slice(2).toLowerCase(), v);
      else node.setAttribute(k, v);
    });
    (Array.isArray(children) ? children : [children]).forEach(c => {
      if (c == null) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  /* ---------- Build Sheet ---------- */
  function buildSheet() {
    if (state.sheetEl) return state.sheetEl;

    const overlay = el('div', {
      class: 'zbspay-overlay',
      id: 'zbspayOverlay',
      hidden: '',
      'data-zbspay': 'overlay',
      onclick: (e) => { if (e.target === overlay) closePay(); },
    });

    const sheet = el('div', {
      class: 'zbspay-sheet',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'zbspayTitle',
    });

    /* Header */
    const header = el('div', { class: 'zbspay-header' }, [
      el('div', { class: 'zbspay-handle', 'aria-hidden': 'true' }),
      el('div', { class: 'zbspay-title-row' }, [
        el('div', { class: 'zbspay-title', id: 'zbspayTitle', html:
          '<i class="fas fa-bolt"></i> ZBS Pay' }),
        el('button', {
          class: 'zbspay-close', type: 'button',
          'aria-label': 'Close payment',
          onclick: closePay,
        }, [el('span', { text: '\u00d7' })]),
      ]),
      el('p', { class: 'zbspay-sub', text: 'Secure mobile & card payments' }),
    ]);

    /* Amount display */
    const amountBox = el('div', { class: 'zbspay-amount' }, [
      el('span', { class: 'zbspay-amount-cur', id: 'zbspayCur', text: SYMBOL() }),
      el('input', {
        type: 'text', id: 'zbspayAmount', inputmode: 'decimal',
        class: 'zbspay-amount-input', placeholder: '0.00',
        autocomplete: 'off',
        'aria-label': 'Payment amount',
      }),
      el('span', { class: 'zbspay-amount-code', id: 'zbspayCode', text: CURRENCY() }),
    ]);

    /* Quick amounts */
    const quick = el('div', { class: 'zbspay-quick' },
      [20, 50, 100, 200, 500].map(v =>
        el('button', {
          type: 'button', class: 'zbspay-quick-btn', 'data-amt': v,
          onclick: () => { setAmount(v); },
        }, [`${SYMBOL()}${v}`])
      )
    );

    /* Method tabs */
    const methods = el('div', { class: 'zbspay-methods', role: 'tablist' }, [
      methodTab('airtel', 'fa-mobile-screen', 'Airtel'),
      methodTab('mtn', 'fa-mobile-screen', 'MTN'),
      methodTab('zamtel', 'fa-mobile-screen', 'Zamtel'),
      methodTab('card', 'fa-credit-card', 'Card'),
      methodTab('bank', 'fa-building-columns', 'Bank'),
    ]);

    /* Fields container */
    const fields = el('div', { class: 'zbspay-fields', id: 'zbspayFields' });

    /* Purpose / reference */
    const purpose = el('div', { class: 'zbspay-field' }, [
      el('label', { for: 'zbspayPurpose', text: 'What are you paying for?' }),
      el('input', {
        type: 'text', id: 'zbspayPurpose', placeholder: 'e.g. Shares, Loan top-up, Rent',
        maxlength: '80',
      }),
    ]);

    /* Footer */
    const footer = el('div', { class: 'zbspay-footer' }, [
      el('button', {
        type: 'button', class: 'zbspay-pay-btn', id: 'zbspayPayBtn',
        onclick: submitPay,
      }, [el('i', { class: 'fas fa-lock' }), ' Pay ', el('span', { id: 'zbspayPayAmt', text: '' })]),
      el('div', { class: 'zbspay-secure', html:
        '<i class="fas fa-shield-halved"></i> 256-bit encrypted • PCI-DSS compliant' }),
      el('div', { class: 'zbspay-status', id: 'zbspayStatus', role: 'status', hidden: '' }),
    ]);

    sheet.append(header, amountBox, quick, methods, fields, purpose, footer);
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);

    state.sheetEl = overlay;
    renderFields('airtel');
    wireAmountInput();
    return overlay;
  }

  function methodTab(id, icon, label) {
    return el('button', {
      type: 'button', class: 'zbspay-method' + (id === 'airtel' ? ' active' : ''),
      role: 'tab', 'data-method': id, 'aria-selected': id === 'airtel' ? 'true' : 'false',
      onclick: () => selectMethod(id),
    }, [el('i', { class: `fas ${icon}` }), el('span', { text: label })]);
  }

  function selectMethod(id) {
    state.method = id;
    state.sheetEl.querySelectorAll('.zbspay-method').forEach(b => {
      const on = b.dataset.method === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    renderFields(id);
  }

  function renderFields(method) {
    const c = document.getElementById('zbspayFields');
    if (!c) return;
    c.innerHTML = '';

    const add = (html) => c.insertAdjacentHTML('beforeend', html);

    if (['airtel', 'mtn', 'zamtel'].includes(method)) {
      const prefix = { airtel: '+260 97', mtn: '+260 96', zamtel: '+260 95' }[method];
      add(`
        <div class="zbspay-field">
          <label for="zbspayPhone">Mobile number</label>
          <div class="zbspay-prefix-wrap">
            <span class="zbspay-prefix">${prefix}</span>
            <input type="tel" id="zbspayPhone" inputmode="numeric"
                   placeholder="000 0000" maxlength="9" autocomplete="tel-national" />
          </div>
          <small class="zbspay-hint">You'll receive a PIN prompt on this number.</small>
        </div>`);
    } else if (method === 'card') {
      add(`
        <div class="zbspay-field">
          <label for="zbspayCard">Card number</label>
          <input type="text" id="zbspayCard" inputmode="numeric"
                 placeholder="0000 0000 0000 0000" maxlength="19"
                 autocomplete="cc-number" />
        </div>
        <div class="zbspay-row">
          <div class="zbspay-field">
            <label for="zbspayExp">Expiry</label>
            <input type="text" id="zbspayExp" inputmode="numeric"
                   placeholder="MM/YY" maxlength="5" autocomplete="cc-exp" />
          </div>
          <div class="zbspay-field">
            <label for="zbspayCvv">CVV</label>
            <input type="password" id="zbspayCvv" inputmode="numeric"
                   placeholder="123" maxlength="4" autocomplete="cc-csc" />
          </div>
        </div>`);
    } else if (method === 'bank') {
      add(`
        <div class="zbspay-field">
          <label for="zbspayBank">Bank</label>
          <select id="zbspayBank">
            <option value="">Select bank</option>
            <option>Zanaco</option><option>Zambia National Commercial Bank</option>
            <option>Stanbic</option><option>Absa</option><option>First National Bank</option>
            <option>Indo Zambia</option><option>Other</option>
          </select>
        </div>
        <div class="zbspay-field">
          <label for="zbspayAcct">Account number</label>
          <input type="text" id="zbspayAcct" inputmode="numeric"
                 placeholder="Account number" maxlength="20" />
        </div>`);
    }
  }

  function wireAmountInput() {
    const inp = document.getElementById('zbspayAmount');
    if (!inp) return;
    inp.addEventListener('input', () => {
      let v = inp.value.replace(/[^\d.]/g, '');
      const parts = v.split('.');
      if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
      if (parts[1]?.length > 2) v = parts[0] + '.' + parts[1].slice(0, 2);
      inp.value = v;
      state.amount = parseFloat(v) || 0;
      const btn = document.getElementById('zbspayPayAmt');
      if (btn) btn.textContent = state.amount > 0 ? `${SYMBOL()}${fmt(state.amount)}` : '';
    });
  }

  function setAmount(v) {
    const inp = document.getElementById('zbspayAmount');
    if (!inp) return;
    inp.value = Number(v).toFixed(2);
    state.amount = Number(v);
    const btn = document.getElementById('zbspayPayAmt');
    if (btn) btn.textContent = `${SYMBOL()}${fmt(state.amount)}`;
    inp.dispatchEvent(new Event('input'));
  }

  /* ---------- Open / Close ---------- */
  function openPay(opts = {}) {
    const overlay = buildSheet();
    state.amount = Number(opts.amount || 0);
    state.reference = opts.reference || '';
    state.purpose = opts.purpose || '';

    const amtEl = document.getElementById('zbspayAmount');
    if (amtEl) amtEl.value = state.amount > 0 ? state.amount.toFixed(2) : '';
    const pEl = document.getElementById('zbspayPurpose');
    if (pEl) pEl.value = state.purpose;

    document.getElementById('zbspayCur').textContent = SYMBOL();
    document.getElementById('zbspayCode').textContent = CURRENCY();
    const payAmt = document.getElementById('zbspayPayAmt');
    if (payAmt) payAmt.textContent = state.amount > 0 ? `${SYMBOL()}${fmt(state.amount)}` : '';

    setStatus('', false);
    overlay.hidden = false;
    requestAnimationFrame(() => overlay.classList.add('is-open'));
    document.body.classList.add('zbspay-lock');
    state.open = true;
    setTimeout(() => amtEl?.focus(), 120);
  }

  function closePay() {
    if (!state.sheetEl) return;
    state.sheetEl.classList.remove('is-open');
    setTimeout(() => {
      state.sheetEl.hidden = true;
      document.body.classList.remove('zbspay-lock');
      state.open = false;
    }, 240);
  }

  function setStatus(msg, isError = false) {
    const s = document.getElementById('zbspayStatus');
    if (!s) return;
    if (!msg) { s.hidden = true; s.textContent = ''; return; }
    s.hidden = false;
    s.textContent = msg;
    s.classList.toggle('is-error', isError);
  }

  function setProcessing(on) {
    state.processing = on;
    const btn = document.getElementById('zbspayPayBtn');
    if (!btn) return;
    btn.disabled = on;
    btn.classList.toggle('is-loading', on);
    btn.innerHTML = on
      ? '<i class="fas fa-spinner fa-spin"></i> Processing…'
      : '<i class="fas fa-lock"></i> Pay <span id="zbspayPayAmt"></span>';
    if (!on) {
      const payAmt = document.getElementById('zbspayPayAmt');
      if (payAmt) payAmt.textContent = state.amount > 0 ? `${SYMBOL()}${fmt(state.amount)}` : '';
    }
  }

  /* ---------- Submit ---------- */
  async function submitPay() {
    if (state.processing) return;
    if (!state.amount || state.amount <= 0) {
      setStatus('Enter an amount greater than zero.', true);
      return;
    }

    const payload = {
      amount: state.amount,
      currency: CURRENCY(),
      method: state.method,
      purpose: document.getElementById('zbspayPurpose')?.value?.trim() || state.purpose || 'ZBS Payment',
      reference: state.reference || `ZBS-${Date.now()}`,
    };

    // Collect method-specific fields
    if (['airtel', 'mtn', 'zamtel'].includes(state.method)) {
      const phone = document.getElementById('zbspayPhone')?.value?.replace(/\D/g, '');
      if (!phone || phone.length < 9) {
        setStatus('Enter a valid 9-digit mobile number.', true);
        return;
      }
      payload.phone = phone;
    } else if (state.method === 'card') {
      const card = document.getElementById('zbspayCard')?.value?.replace(/\s/g, '');
      const exp  = document.getElementById('zbspayExp')?.value;
      const cvv  = document.getElementById('zbspayCvv')?.value;
      if (!card || card.length < 13) { setStatus('Enter a valid card number.', true); return; }
      if (!exp || !/^\d{2}\/\d{2}$/.test(exp)) { setStatus('Enter expiry as MM/YY.', true); return; }
      if (!cvv || cvv.length < 3) { setStatus('Enter the CVV.', true); return; }
      payload.card = { number: card, expiry: exp, cvv };
    } else if (state.method === 'bank') {
      const bank = document.getElementById('zbspayBank')?.value;
      const acct = document.getElementById('zbspayAcct')?.value?.replace(/\D/g, '');
      if (!bank) { setStatus('Select a bank.', true); return; }
      if (!acct || acct.length < 6) { setStatus('Enter a valid account number.', true); return; }
      payload.bank = { name: bank, account: acct };
    }

    setProcessing(true);
    setStatus('Contacting payment gateway…');

    try {
      const token = localStorage.getItem('zbs_token') || sessionStorage.getItem('zbs_token');
      const res = await fetch(`${API_BASE}/api/payments/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error(`Gateway error ${res.status}`);
      const data = await res.json();

      if (data.status === 'pending' && data.pollUrl) {
        setStatus('Awaiting confirmation on your phone…');
        await pollPayment(data.pollUrl, token);
      } else if (data.status === 'success') {
        onSuccess(data);
      } else {
        throw new Error(data.message || 'Payment was not completed.');
      }
    } catch (err) {
      console.error('[ZBS Pay]', err);
      setProcessing(false);
      setStatus(err.message || 'Payment failed. Please try again.', true);
      // Emit failure event for host app
      window.dispatchEvent(new CustomEvent('zbspay:failed', { detail: { error: err.message } }));
    }
  }

  async function pollPayment(pollUrl, token) {
    const maxAttempts = 30;
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise(r => setTimeout(r, 2000));
      try {
        const r = await fetch(pollUrl, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const d = await r.json();
        if (d.status === 'success') { onSuccess(d); return; }
        if (d.status === 'failed') throw new Error(d.message || 'Payment declined.');
      } catch (e) {
        if (e.message?.includes('declined') || e.message?.includes('failed')) throw e;
        // network hiccup — keep polling
      }
    }
    throw new Error('Payment timed out. Check your wallet balance or transaction history.');
  }

  function onSuccess(data) {
    setProcessing(false);
    setStatus('✅ Payment successful!');
    window.dispatchEvent(new CustomEvent('zbspay:success', { detail: data }));
    // Refresh wallet UI if present
    if (typeof window.refreshWallet === 'function') window.refreshWallet();
    if (typeof window.ZBS?.refreshBalance === 'function') window.ZBS.refreshBalance();
    setTimeout(closePay, 1400);
  }

  /* ---------- Public API ---------- */
  window.ZBSPay = {
    open: openPay,
    close: closePay,
    isOpen: () => state.open,
    setCurrency: (code, symbol) => {
      if (code) localStorage.setItem('zbs_currency', code);
      if (symbol) localStorage.setItem('zbs_currency_symbol', symbol);
      const c = document.getElementById('zbspayCode');
      const s = document.getElementById('zbspayCur');
      if (c && code) c.textContent = code;
      if (s && symbol) s.textContent = symbol;
    },
  };

  /* ---------- Global delegation (works on mobile too) ---------- */
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-action="openZBSPay"], [data-zbspay-open]');
    if (!trigger) return;
    e.preventDefault();
    openPay({
      amount: parseFloat(trigger.dataset.amount || 0),
      purpose: trigger.dataset.purpose || '',
      reference: trigger.dataset.reference || '',
    });
  });

  /* ---------- Back/ESC closes sheet ---------- */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.open) closePay();
  });
  window.addEventListener('popstate', () => { if (state.open) closePay(); });

  /* ---------- Init currency from storage ---------- */
  const savedCode = localStorage.getItem('zbs_currency');
  const savedSym  = localStorage.getItem('zbs_currency_symbol');
  if (savedCode && savedSym) window.ZBSPay.setCurrency(savedCode, savedSym);
})();