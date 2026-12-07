/* ============================================================
   ZBS PAYMENT GATEWAY — unified modal
   Public: window.ZBSPayment.open(opts) / .close()
   ============================================================ */
(function () {
    'use strict';

    const API_RATES  = 'https://open.er-api.com/v6/latest/';
    const MIN_AMOUNT = 1;

    const overlay = document.getElementById('paymentModalOverlay');
    if (!overlay) return;

    const closeBtn       = document.getElementById('paymentModalClose');
    const titleEl        = document.getElementById('paymentModalTitle');
    const subtitleEl     = document.getElementById('paymentModalSubtitle');
    const contextBox     = document.getElementById('payContext');
    const contextText    = document.getElementById('payContextText');
    const walletStrip    = document.getElementById('payWalletStrip');
    const walletBalanceEl= document.getElementById('payWalletBalance');
    const typeTabs       = document.getElementById('payTypeTabs');
    const typeButtons    = typeTabs.querySelectorAll('.pay-type-tab');
    const amountInput    = document.getElementById('payAmount');
    const fromCurInput   = document.getElementById('payFromCurrency');
    const toCurInput     = document.getElementById('payToCurrency');
    const convertedEl    = document.getElementById('payConvertedResult');
    const rateEl         = document.getElementById('payConversionRate');
    const providerLabel  = document.getElementById('payProviderLabel');
    const providerHidden = document.getElementById('paySelectedProvider');
    const warningBox     = document.getElementById('payWarning');
    const warningText    = document.getElementById('payWarningText');
    const summaryBox     = document.getElementById('paySummary');
    const submitBtn      = document.getElementById('paySubmitBtn');
    const successBox     = document.getElementById('paySuccess');
    const successTitle   = document.getElementById('paySuccessTitle');
    const successMsg     = document.getElementById('paySuccessMsg');
    const successDone    = document.getElementById('paySuccessDone');

    const state = {
        type: 'deposit',
        context: '',
        provider: '',
        fromCurrency: 'ZMW',
        toCurrency: 'ZMW',
        amount: 0,
        allowWithdraw: true,
        onSuccess: null,
        walletBalance: 0,
        walletCurrency: 'ZMW',
        rateCache: {},
    };

    // ---------- WALLET HELPERS ----------
    function getWalletBalance() {
        const disp = document.getElementById('walletBalanceDisplay');
        if (disp) {
            const attr = parseFloat(disp.getAttribute('data-currency-balance'));
            if (!isNaN(attr)) return attr;
        }
        const el = document.getElementById('walletBalance');
        if (el) {
            const n = parseFloat(el.textContent.replace(/[^\d.]/g, ''));
            if (!isNaN(n)) return n;
        }
        const stored = localStorage.getItem('zbs_wallet_balance');
        return stored ? parseFloat(stored) : 0;
    }

    function getWalletCurrency() {
        const cur = document.getElementById('walletBalanceCurrency');
        if (cur && cur.textContent.trim()) return cur.textContent.trim();
        return localStorage.getItem('zbs_wallet_currency') || 'ZMW';
    }

    function updateWalletDisplay(newBalance) {
        const disp = document.getElementById('walletBalanceDisplay');
        if (disp) {
            disp.textContent = newBalance.toFixed(2);
            disp.setAttribute('data-currency-balance', newBalance);
        }
        const cur = document.getElementById('walletBalanceCurrency');
        if (cur) cur.textContent = state.walletCurrency;

        const text = state.walletCurrency + ' ' + newBalance.toFixed(2);
        const sidebar = document.getElementById('sidebarUserBalance');
        if (sidebar) sidebar.textContent = text;
        const drop = document.getElementById('dropdownWalletBalance');
        if (drop) drop.textContent = text;
        const header = document.getElementById('walletBalance');
        if (header) header.textContent = newBalance.toFixed(2);

        try {
            localStorage.setItem('zbs_wallet_balance', String(newBalance));
            localStorage.setItem('zbs_wallet_currency', state.walletCurrency);
        } catch (_) {}
    }

    function setWalletStrip(show) {
        walletStrip.hidden = !show;
        if (show) {
            state.walletBalance  = getWalletBalance();
            state.walletCurrency = getWalletCurrency();
            walletBalanceEl.textContent = state.walletCurrency + ' ' + state.walletBalance.toFixed(2);
        }
    }

    // ---------- DROPDOWN PLUMBING ----------
    function wireDropdown(dropdownId, triggerId, optionsId, displayId, hiddenInputId, onSelect) {
        const dropdown = document.getElementById(dropdownId);
        const trigger  = document.getElementById(triggerId);
        const options  = document.getElementById(optionsId);
        const display  = document.getElementById(displayId);
        const hidden   = document.getElementById(hiddenInputId);

        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            document.querySelectorAll('.pay-dropdown-options').forEach(el => {
                if (el !== options) el.classList.remove('show');
            });
            document.querySelectorAll('.pay-dropdown-trigger').forEach(el => {
                if (el !== trigger) el.classList.remove('active');
            });
            options.classList.toggle('show');
            trigger.classList.toggle('active');
        });

        document.addEventListener('click', (e) => {
            if (!dropdown.contains(e.target)) {
                options.classList.remove('show');
                trigger.classList.remove('active');
            }
        });

        options.querySelectorAll('.pay-dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                const value = item.getAttribute('data-value');
                const text  = item.querySelector('span').innerText;
                const logo  = item.querySelector('.pay-logo-chip');

                hidden.value = value;
                display.innerHTML = '';
                if (logo) {
                    const clone = logo.cloneNode(true);
                    const img = clone.querySelector('img');
                    if (img) img.removeAttribute('onerror');
                    display.appendChild(clone);
                }
                const span = document.createElement('span');
                span.innerText = text;
                display.appendChild(span);

                options.querySelectorAll('.pay-dropdown-item')
                       .forEach(i => i.classList.remove('selected'));
                item.classList.add('selected');

                options.classList.remove('show');
                trigger.classList.remove('active');

                if (onSelect) onSelect(value);
            });
        });
    }

    wireDropdown('payFromDropdown', 'payFromTrigger', 'payFromOptions',
                 'payFromDisplay', 'payFromCurrency', (v) => {
                     state.fromCurrency = v; convertCurrency();
                 });
    wireDropdown('payToDropdown', 'payToTrigger', 'payToOptions',
                 'payToDisplay', 'payToCurrency', (v) => {
                     state.toCurrency = v; convertCurrency();
                 });
    wireDropdown('payProviderDropdown', 'payProviderTrigger', 'payProviderOptions',
                 'payProviderDisplay', 'paySelectedProvider', (v) => {
                     state.provider = v;
                     updateSummary();
                     validateAmount();
                 });

    // ---------- CURRENCY CONVERSION ----------
    async function convertCurrency() {
        const amount = parseFloat(amountInput.value);
        const from = state.fromCurrency;
        const to   = state.toCurrency;

        if (!amount || amount <= 0) {
            convertedEl.innerText = '';
            rateEl.innerText = '';
            return;
        }
        if (from === to) {
            convertedEl.innerText = `${amount.toFixed(2)} ${to}`;
            rateEl.innerText = '1:1 Exchange Rate';
            return;
        }
        convertedEl.innerText = 'Fetching rate…';
        try {
            let rate = state.rateCache[from] && state.rateCache[from][to];
            if (!rate) {
                const res  = await fetch(API_RATES + from);
                const data = await res.json();
                if (data.result === 'success') {
                    state.rateCache[from] = data.rates;
                    rate = data.rates[to];
                }
            }
            if (!rate) throw new Error('rate not found');
            convertedEl.innerText = `${(amount * rate).toFixed(2)} ${to}`;
            rateEl.innerText = `1 ${from} = ${rate.toFixed(4)} ${to}`;
        } catch (err) {
            console.error(err);
            convertedEl.innerText = 'Rate unavailable';
            rateEl.innerText = '';
        }
    }

    amountInput.addEventListener('input', () => {
        state.amount = parseFloat(amountInput.value) || 0;
        convertCurrency();
        updateSummary();
        validateAmount();
    });

    // ---------- TRANSACTION TYPE ----------
    typeButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            typeButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.type = btn.getAttribute('data-pay-type');
            applyTypeUi();
            updateSummary();
            validateAmount();
        });
    });

    function applyTypeUi() {
        if (state.type === 'deposit') {
            titleEl.textContent = 'Deposit';
            subtitleEl.textContent = 'Add funds to your wallet';
            providerLabel.textContent = 'Deposit Via';
            submitBtn.textContent = 'Proceed to Deposit';
            setWalletStrip(false);
        } else if (state.type === 'withdraw') {
            titleEl.textContent = 'Withdraw';
            subtitleEl.textContent = 'Withdraw funds from your wallet';
            providerLabel.textContent = 'Withdraw To';
            submitBtn.textContent = 'Proceed to Withdraw';
            setWalletStrip(true);
        } else {
            titleEl.textContent = 'Payment';
            subtitleEl.textContent = state.context || 'Complete your payment';
            providerLabel.textContent = 'Payment Method';
            submitBtn.textContent = 'Proceed to Pay';
            setWalletStrip(true);
        }
    }

    // ---------- VALIDATION / SUMMARY ----------
    function validateAmount() {
        warningBox.classList.remove('show');
        warningText.textContent = '';
        if (!state.amount || state.amount < MIN_AMOUNT) return;
        if (state.type === 'withdraw' && state.amount > state.walletBalance) {
            warningText.textContent =
                `Insufficient wallet balance. Available: ${state.walletCurrency} ${state.walletBalance.toFixed(2)}`;
            warningBox.classList.add('show');
        }
        if (state.type === 'payment' && state.provider === 'wallet'
            && state.amount > state.walletBalance) {
            warningText.textContent = 'Insufficient wallet balance for this payment.';
            warningBox.classList.add('show');
        }
    }

    function updateSummary() {
        if (!state.amount || !state.provider) {
            summaryBox.classList.remove('show');
            summaryBox.innerHTML = '';
            return;
        }
        const rows = [];
        rows.push(rowHtml('Type', capitalize(state.type)));
        rows.push(rowHtml('Amount', `${state.amount.toFixed(2)} ${state.fromCurrency}`));
        if (state.fromCurrency !== state.toCurrency && convertedEl.innerText) {
            rows.push(rowHtml('Converted', convertedEl.innerText));
        }
        rows.push(rowHtml('Provider', providerLabelFor(state.provider)));
        if (state.context && state.type === 'payment') {
            rows.push(rowHtml('For', escapeHtml(state.context)));
        }
        summaryBox.innerHTML = rows.join('');
        summaryBox.classList.add('show');
    }

    function rowHtml(label, value) {
        return `<div class="pay-summary-row"><span>${escapeHtml(label)}</span><strong>${value}</strong></div>`;
    }

    function providerLabelFor(v) {
        return ({
            airtel: 'Airtel Money',
            mtn: 'MTN Mobile Money',
            zamtel: 'Zamtel Money',
            card: 'Debit / Credit Card',
            wallet: 'ZBS Wallet',
        }[v]) || v;
    }

    function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[c]));
    }

    // ---------- OPEN / CLOSE ----------
    function open(opts) {
        opts = opts || {};
        resetModal();

        state.type = opts.type || 'deposit';
        state.context = opts.context || '';
        state.onSuccess = typeof opts.onSuccess === 'function' ? opts.onSuccess : null;
        state.allowWithdraw = opts.allowWithdraw !== false;

        if (opts.amount) {
            amountInput.value = opts.amount;
            state.amount = parseFloat(opts.amount) || 0;
        }

        const wc = opts.currency || getWalletCurrency();
        state.fromCurrency = wc;
        state.toCurrency   = wc;
        setDropdownValue('payFromDropdown', 'payFromDisplay', 'payFromCurrency', wc);
        setDropdownValue('payToDropdown', 'payToDisplay', 'payToCurrency', wc);

        if (opts.provider) {
            state.provider = opts.provider;
            setDropdownValue('payProviderDropdown', 'payProviderDisplay', 'paySelectedProvider', opts.provider);
        }

        const withdrawTab = typeTabs.querySelector('[data-pay-type="withdraw"]');
        if (withdrawTab) withdrawTab.style.display = state.allowWithdraw ? '' : 'none';

        if (state.context) {
            contextText.textContent = state.context;
            contextBox.hidden = false;
        } else {
            contextBox.hidden = true;
        }

        typeButtons.forEach(b => {
            b.classList.toggle('active', b.getAttribute('data-pay-type') === state.type);
        });

        applyTypeUi();
        convertCurrency();
        updateSummary();
        validateAmount();

        overlay.hidden = false;
        requestAnimationFrame(() => overlay.classList.add('show'));

        setTimeout(() => { if (!amountInput.value) amountInput.focus(); }, 300);
    }

    function close() {
        overlay.classList.remove('show');
        setTimeout(() => { overlay.hidden = true; resetModal(); }, 250);
    }

    function resetModal() {
        amountInput.value = '';
        state.amount = 0;
        state.provider = '';
        providerHidden.value = '';
        document.getElementById('payProviderDisplay').innerHTML =
            '<span class="placeholder-text">-- Select a provider --</span>';
        document.querySelectorAll('#payProviderOptions .pay-dropdown-item')
               .forEach(i => i.classList.remove('selected'));
        convertedEl.innerText = '';
        rateEl.innerText = '';
        warningBox.classList.remove('show');
        summaryBox.classList.remove('show');
        summaryBox.innerHTML = '';
        successBox.classList.remove('show');
        submitBtn.style.display = '';
        submitBtn.disabled = false;
        submitBtn.textContent = 'Proceed';
        contextBox.hidden = true;
        walletStrip.hidden = true;
    }

    function setDropdownValue(dropdownId, displayId, hiddenId, value) {
        const display = document.getElementById(displayId);
        const hidden  = document.getElementById(hiddenId);
        if (hidden) hidden.value = value;

        const listId = {
            payFromDropdown: 'payFromOptions',
            payToDropdown: 'payToOptions',
            payProviderDropdown: 'payProviderOptions',
        }[dropdownId];
        if (!listId) return;

        const list = document.getElementById(listId);
        if (!list) return;

        const item = list.querySelector(`[data-value="${value}"]`);
        if (!item) return;

        const text = item.querySelector('span') ? item.querySelector('span').innerText : value;
        const logo = item.querySelector('.pay-logo-chip');

        display.innerHTML = '';
        if (logo) {
            const clone = logo.cloneNode(true);
            const img = clone.querySelector('img');
            if (img) img.removeAttribute('onerror');
            display.appendChild(clone);
        }
        const span = document.createElement('span');
        span.innerText = text;
        display.appendChild(span);

        list.querySelectorAll('.pay-dropdown-item')
            .forEach(i => i.classList.remove('selected'));
        item.classList.add('selected');
    }

    // ---------- SUBMIT ----------
    submitBtn.addEventListener('click', async () => {
        if (!state.amount || state.amount < MIN_AMOUNT) {
            warningText.textContent = `Please enter a valid amount (minimum ${MIN_AMOUNT}).`;
            warningBox.classList.add('show');
            amountInput.focus();
            return;
        }
        if (!state.provider) {
            warningText.textContent = 'Please select a payment provider.';
            warningBox.classList.add('show');
            return;
        }
        if (state.type === 'withdraw' && state.amount > state.walletBalance) {
            warningText.textContent = 'Insufficient wallet balance.';
            warningBox.classList.add('show');
            return;
        }
        if (state.type === 'payment' && state.provider === 'wallet'
            && state.amount > state.walletBalance) {
            warningText.textContent = 'Insufficient wallet balance for this payment.';
            warningBox.classList.add('show');
            return;
        }

        submitBtn.disabled = true;
        const originalLabel = submitBtn.textContent;
        submitBtn.innerHTML = '<span class="pay-btn-spinner"></span>Processing…';

        await new Promise(r => setTimeout(r, 1400));

        let newBal = state.walletBalance;
        if (state.type === 'deposit') {
            newBal = state.walletBalance + state.amount;
            updateWalletDisplay(newBal);
        } else if (state.type === 'withdraw'
                || (state.type === 'payment' && state.provider === 'wallet')) {
            newBal = Math.max(0, state.walletBalance - state.amount);
            updateWalletDisplay(newBal);
        }

        if (state.onSuccess) {
            try {
                state.onSuccess({
                    type: state.type,
                    amount: state.amount,
                    currency: state.fromCurrency,
                    provider: state.provider,
                    context: state.context,
                });
            } catch (e) { console.error(e); }
        }

        showSuccess();
        submitBtn.disabled = false;
        submitBtn.textContent = originalLabel;
    });

    function showSuccess() {
        submitBtn.style.display = 'none';
        summaryBox.classList.remove('show');
        warningBox.classList.remove('show');

        successTitle.textContent = {
            deposit: 'Deposit Successful',
            withdraw: 'Withdrawal Initiated',
            payment: 'Payment Successful',
        }[state.type] || 'Transaction Complete';

        successMsg.textContent = {
            deposit: `${state.amount.toFixed(2)} ${state.fromCurrency} added to your wallet via ${providerLabelFor(state.provider)}.`,
            withdraw: `${state.amount.toFixed(2)} ${state.fromCurrency} will be sent to ${providerLabelFor(state.provider)}.`,
            payment: `Payment of ${state.amount.toFixed(2)} ${state.fromCurrency} processed via ${providerLabelFor(state.provider)}.`,
        }[state.type] || '';

        successBox.classList.add('show');

        const newBal = getWalletBalance();
        document.dispatchEvent(new CustomEvent('zbs:wallet-updated', {
            detail: { balance: newBal, currency: state.walletCurrency }
        }));
        document.dispatchEvent(new CustomEvent('zbs:wallet-transaction', {
            detail: {
                type: state.type,
                amount: state.amount,
                currency: state.fromCurrency,
                provider: state.provider,
                context: state.context,
                ts: Date.now(),
            }
        }));
    }

    successDone.addEventListener('click', () => {
        close();
        state.walletBalance = getWalletBalance();
    });

    // ---------- CLOSE HANDLERS ----------
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !overlay.hidden) close();
    });

    // ---------- PUBLIC API ----------
    window.ZBSPayment = {
        open, close,
        getWalletBalance, getWalletCurrency, updateWalletDisplay,
    };

    // Click delegate: data-action="openPaymentModal"
    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-action="openPaymentModal"]');
        if (!trigger) return;
        e.preventDefault();
        open({
            type: trigger.getAttribute('data-pay-type') || 'payment',
            amount: parseFloat(trigger.getAttribute('data-amount')) || undefined,
            currency: trigger.getAttribute('data-currency') || undefined,
            provider: trigger.getAttribute('data-provider') || undefined,
            context: trigger.getAttribute('data-context') || undefined,
        });
    });
    // ---------- E. SIDEBAR WALLET CHIP ----------
function syncSidebarWalletChip(balance, currency) {
    const cur = document.getElementById('sidebarWalletChipCurrency');
    const amt = document.getElementById('sidebarWalletChipAmount');
    if (cur) cur.textContent = currency || 'ZMW';
    if (amt) amt.textContent = Number(balance || 0).toFixed(2);
}

document.addEventListener('zbs:wallet-updated', (e) => {
    const { balance, currency } = e.detail || {};
    syncSidebarWalletChip(balance, currency);
});

// Initial hydrate on load
document.addEventListener('DOMContentLoaded', () => {
    const stored = parseFloat(localStorage.getItem('zbs_wallet_balance') || '0');
    const curr   = localStorage.getItem('zbs_wallet_currency') || 'ZMW';
    syncSidebarWalletChip(stored, curr);
});
})();