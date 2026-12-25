/* ============================================================
   ZBS WALLET CONTROLLER
   Handles: open/close, tabs, eye toggle, send money, settings
   Deposit/Withdraw delegate to ZBSPayment via data-action attrs.
   ============================================================ */
(function () {
    'use strict';

    const $ = (sel, root) => (root || document).querySelector(sel);
    const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

    const walletModal = $('#walletModal');
    const methodsModal = $('#walletMethodsModal');
    const sendModal = $('#walletSendModal');

    if (!walletModal) return;

    // ---------- BASIC MODAL ----------
    function openModal(el) {
        if (!el) return;
        el.hidden = false;
        requestAnimationFrame(() => el.classList.add('show'));
    }
    function closeModal(el) {
        if (!el) return;
        el.classList.remove('show');
        setTimeout(() => { el.hidden = true; }, 250);
    }

    // Open wallet
    document.addEventListener('click', (e) => {
        const t = e.target.closest('[data-action="openWallet"]');
        if (t) {
            e.preventDefault();
            openWallet();
        }
        if (e.target.closest('[data-action="closeWallet"]')) {
            e.preventDefault();
            closeModal(walletModal);
        }
        if (e.target.closest('[data-action="closeWalletMethods"]')) {
            e.preventDefault();
            closeModal(methodsModal);
        }
        if (e.target.closest('[data-action="closeWalletSend"]')) {
            e.preventDefault();
            closeModal(sendModal);
        }
    });

    function openWallet() {
        refreshWalletBalance();
        refreshWalletMeta();
        renderHistory();
        renderPaymentChips();
        openModal(walletModal);
        switchTab('history');
    }

    // Expose for external triggers
    window.ZBSWallet = { open: openWallet };

    // Backdrop / Escape
    [walletModal, methodsModal, sendModal].forEach(m => {
        if (!m) return;
        m.addEventListener('click', (e) => { if (e.target === m) closeModal(m); });
    });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (sendModal && !sendModal.hidden)     return closeModal(sendModal);
        if (methodsModal && !methodsModal.hidden) return closeModal(methodsModal);
        if (walletModal && !walletModal.hidden)  return closeModal(walletModal);
    });

    // ---------- BALANCE ----------
    function currentBalance() {
        return parseFloat(localStorage.getItem('zbs_wallet_balance') || '0');
    }
    function currentCurrency() {
        return localStorage.getItem('zbs_wallet_currency') || 'ZMW';
    }

    function refreshWalletBalance() {
        const disp = $('#walletBalanceDisplay');
        const cur  = $('#walletBalanceCurrency');
        const bal  = currentBalance();
        const curr = currentCurrency();
        if (disp) {
            disp.textContent = bal.toFixed(2);
            disp.setAttribute('data-currency-balance', bal);
        }
        if (cur) cur.textContent = curr;

        // account number — derive from user id or fallback
        const acct = $('#walletAccountNumber');
        if (acct) {
            const stored = localStorage.getItem('zbs_wallet_account');
            const account = stored || 'ZBS-' + String(Math.floor(1e9 + Math.random() * 9e9)).slice(0, 10);
            localStorage.setItem('zbs_wallet_account', account);
            acct.textContent = account;
        }
    }

    function refreshWalletMeta() {
        const txList = JSON.parse(localStorage.getItem('zbs_wallet_tx') || '[]');
        let inSum = 0, outSum = 0, pending = 0;
        txList.forEach(t => {
            if (t.type === 'deposit') inSum += Number(t.amount) || 0;
            else if (t.type === 'withdraw') outSum += Number(t.amount) || 0;
            else if (t.type === 'payment') outSum += Number(t.amount) || 0;
            if (t.pending) pending += Number(t.amount) || 0;
        });
        const inEl = $('#walletMoneyIn');
        const outEl = $('#walletMoneyOut');
        const pendEl = $('#walletPending');
        if (inEl) inEl.textContent = inSum.toFixed(2);
        if (outEl) outEl.textContent = outSum.toFixed(2);
        if (pendEl) pendEl.textContent = pending.toFixed(2);
    }

    // React to payment gateway updates
    document.addEventListener('zbs:wallet-updated', () => {
        refreshWalletBalance();
        refreshWalletMeta();
    });
    document.addEventListener('zbs:wallet-transaction', () => {
        refreshWalletMeta();
        renderHistory();
    });

    // ---------- EYE TOGGLE ----------
    const eyeBtn = $('#walletEyeBtn');
    if (eyeBtn) {
        eyeBtn.addEventListener('click', () => {
            const disp = $('#walletBalanceDisplay');
            if (!disp) return;
            disp.classList.toggle('hidden');
            const icon = eyeBtn.querySelector('i');
            if (icon) {
                const hidden = disp.classList.contains('hidden');
                icon.className = hidden ? 'fas fa-eye-slash' : 'fas fa-eye';
            }
        });
    }

    // ---------- TABS ----------
    $$('.wallet-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            switchTab(tab.getAttribute('data-wallet-tab'));
        });
    });
    function switchTab(name) {
        $$('.wallet-tab').forEach(t => {
            const active = t.getAttribute('data-wallet-tab') === name;
            t.classList.toggle('active', active);
            t.setAttribute('aria-selected', String(active));
        });
        $$('.wallet-panel').forEach(p => {
            p.classList.toggle('active', p.getAttribute('data-wallet-panel') === name);
        });
        if (name === 'cards') renderPaymentCards();
    }

    // ---------- HISTORY ----------
    let historyFilter = 'all';
    $$('.wallet-filter-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            $$('.wallet-filter-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            historyFilter = chip.getAttribute('data-wallet-filter');
            renderHistory();
        });
    });

    function renderHistory() {
        const list = $('#walletHistoryList');
        const empty = $('#walletHistoryEmpty');
        if (!list) return;
        const txList = JSON.parse(localStorage.getItem('zbs_wallet_tx') || '[]');

        list.innerHTML = '';
        const filtered = txList.filter(t => {
            if (historyFilter === 'all') return true;
            if (historyFilter === 'in') return t.type === 'deposit';
            if (historyFilter === 'out') return t.type !== 'deposit';
            if (historyFilter === 'pending') return !!t.pending;
            return true;
        });

        if (!filtered.length) {
            if (empty) empty.style.display = 'flex';
            return;
        }
        if (empty) empty.style.display = 'none';

        filtered.forEach(tx => list.appendChild(buildHistoryRow(tx)));
    }

    function buildHistoryRow(tx) {
        const isIn = tx.type === 'deposit';
        const icon = isIn ? 'fa-arrow-down'
                    : tx.type === 'withdraw' ? 'fa-arrow-up'
                    : 'fa-paper-plane';
        const sign = isIn ? '+' : '−';
        const cls = isIn ? 'positive' : 'negative';

        const li = document.createElement('li');
        li.className = 'wallet-history-item wallet-history-' + (isIn ? 'in' : 'out');
        li.innerHTML = `
            <div class="wallet-history-icon"><i class="fas ${icon}"></i></div>
            <div class="wallet-history-info">
                <span class="wallet-history-title">${escapeHtml(tx.context || capitalise(tx.type))}</span>
                <span class="wallet-history-meta">${escapeHtml(providerLabel(tx.provider))} · ${new Date(tx.ts).toLocaleString()}</span>
            </div>
            <div class="wallet-history-amount ${cls}">${sign}${escapeHtml(tx.currency)} ${Number(tx.amount).toFixed(2)}</div>
        `;
        return li;
    }

    // ---------- PAYMENT METHODS ----------
    const METHODS = [
        { id: 'airtel', label: 'Airtel Money',  logo: 'images/logo-airtel.png' },
        { id: 'mtn',    label: 'MTN MoMo',      logo: 'images/logo-mtn.jpg' },
        { id: 'zamtel', label: 'Zamtel Money',  logo: 'images/logo-zamtel.jpg' },
        { id: 'card',   label: 'Card',          logo: 'images/logo-visa-mastercard.png' },
    ];

    function renderPaymentChips() {
        const wrap = $('#walletMethodsChips');
        if (!wrap) return;
        wrap.innerHTML = METHODS.map(m => `
            <span class="wallet-method-chip">
                <img src="${m.logo}" alt="${m.label}"
                     onerror="this.src='https://via.placeholder.com/22x16?text=${m.label[0]}'" />
                ${m.label}
            </span>
        `).join('');
    }

    function renderPaymentCards() {
        const wrap = $('#walletCardsList');
        if (!wrap) return;
        wrap.innerHTML = METHODS.map(m => `
            <div class="wallet-card-row">
                <img src="${m.logo}" alt="${m.label}"
                     onerror="this.src='https://via.placeholder.com/46x30?text=${m.label[0]}'" />
                <div class="wallet-card-row-info">
                    <strong>${m.label}</strong>
                    <small>Linked · Ready to use</small>
                </div>
                <button class="window-close-btn" data-remove-method="${m.id}"
                        aria-label="Remove">&times;</button>
            </div>
        `).join('');

        wrap.querySelectorAll('[data-remove-method]').forEach(btn => {
            btn.addEventListener('click', () => {
                btn.closest('.wallet-card-row').remove();
            });
        });
    }

    // Manage methods modal
    document.addEventListener('click', (e) => {
        if (e.target.closest('[data-action="walletManageMethods"]')) {
            e.preventDefault();
            openMethodsModal();
        }
        if (e.target.closest('[data-action="walletAddCard"]')) {
            e.preventDefault();
            alert('Add Payment Method — hook this to your provider onboarding flow.');
        }
    });

    function openMethodsModal() {
        const list = $('#walletMethodsFullList');
        if (list) {
            list.innerHTML = METHODS.map(m => `
                <div class="wallet-card-row">
                    <img src="${m.logo}" alt="${m.label}"
                         onerror="this.src='https://via.placeholder.com/46x30?text=${m.label[0]}'" />
                    <div class="wallet-card-row-info">
                        <strong>${m.label}</strong>
                        <small>Linked · Ready to use</small>
                    </div>
                </div>
            `).join('');
        }
        openModal(methodsModal);
    }

    // ---------- SEND MONEY ----------
    document.addEventListener('click', (e) => {
        if (e.target.closest('[data-action="walletSend"]')) {
            e.preventDefault();
            openSendModal();
        }
        if (e.target.closest('[data-action="walletScan"]')) {
            e.preventDefault();
            alert('QR scan coming soon.');
        }
    });

    function openSendModal() {
        if (!sendModal) return;
        const avail = $('#walletSendAvailable');
        const cur   = $('#sendCurrencySymbol');
        if (avail) avail.textContent = currentCurrency() + ' ' + currentBalance().toFixed(2);
        if (cur) cur.textContent = currentCurrency();
        $('#walletSendRecipient').value = '';
        $('#walletSendAmount').value = '50';
        $('#walletSendNote').value = '';
        $('#walletSendStatus').hidden = true;
        openModal(sendModal);
    }

    const sendConfirm = $('#walletSendConfirmBtn');
    if (sendConfirm) {
        sendConfirm.addEventListener('click', () => {
            const status = $('#walletSendStatus');
            const recipient = ($('#walletSendRecipient').value || '').trim();
            const amount = parseFloat($('#walletSendAmount').value);
            const note = ($('#walletSendNote').value || '').trim();

            const showErr = (msg) => {
                status.hidden = false;
                status.className = 'wallet-sub-status error';
                status.textContent = msg;
            };

            if (!recipient)  return showErr('Enter a recipient wallet ID.');
            if (!amount || amount < 1) return showErr('Enter a valid amount.');
            if (amount > currentBalance()) return showErr('Insufficient wallet balance.');

            // Simulate send
            sendConfirm.disabled = true;
            sendConfirm.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Sending…';

            setTimeout(() => {
                const newBal = currentBalance() - amount;
                localStorage.setItem('zbs_wallet_balance', String(newBal));
                document.dispatchEvent(new CustomEvent('zbs:wallet-updated', {
                    detail: { balance: newBal, currency: currentCurrency() }
                }));

                const tx = {
                    type: 'payment',
                    amount,
                    currency: currentCurrency(),
                    provider: 'wallet',
                    context: note || ('Sent to ' + recipient),
                    ts: Date.now(),
                };
                const stored = JSON.parse(localStorage.getItem('zbs_wallet_tx') || '[]');
                stored.unshift(tx);
                localStorage.setItem('zbs_wallet_tx', JSON.stringify(stored.slice(0, 100)));
                document.dispatchEvent(new CustomEvent('zbs:wallet-transaction', { detail: tx }));

                status.hidden = false;
                status.className = 'wallet-sub-status success';
                status.textContent = `Sent ${currentCurrency()} ${amount.toFixed(2)} to ${recipient}.`;

                sendConfirm.disabled = false;
                sendConfirm.innerHTML = '<i class="fas fa-paper-plane"></i> Send';

                setTimeout(() => closeModal(sendModal), 1400);
            }, 1200);
        });
    }

    // ---------- SETTINGS ----------
    function bindSettingToggle(id, key, defaultVal) {
        const el = $('#' + id);
        if (!el) return;
        const saved = localStorage.getItem('zbs_wallet_' + key);
        el.checked = saved !== null ? saved === 'true' : defaultVal;
        el.addEventListener('change', () => {
            localStorage.setItem('zbs_wallet_' + key, String(el.checked));
        });
    }
    bindSettingToggle('walletPinToggle',   'pin',   false);
    bindSettingToggle('walletBioToggle',   'bio',   false);
    bindSettingToggle('walletNotifToggle', 'notif', true);
    bindSettingToggle('walletPromoToggle', 'promo', false);

    // Currency display
    const currencyText = $('#walletCurrencyText');
    if (currencyText) {
        currencyText.textContent = currentCurrency() + ' — Wallet currency';
    }

    // Reset
    document.addEventListener('click', (e) => {
        if (e.target.closest('[data-action="walletReset"]')) {
            e.preventDefault();
            if (!confirm('Reset wallet balance and history? (Demo only)')) return;
            localStorage.removeItem('zbs_wallet_balance');
            localStorage.removeItem('zbs_wallet_tx');
            localStorage.removeItem('zbs_wallet_account');
            document.dispatchEvent(new CustomEvent('zbs:wallet-updated', {
                detail: { balance: 0, currency: currentCurrency() }
            }));
            refreshWalletBalance();
            refreshWalletMeta();
            renderHistory();
        }
    });

    // ---------- HELPERS ----------
    function capitalise(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
    function providerLabel(v) {
        return ({
            airtel: 'Airtel Money', mtn: 'MTN Mobile Money',
            zamtel: 'Zamtel Money', card: 'Card', wallet: 'ZBS Wallet',
        }[v]) || (v || 'Payment');
    }
    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[c]));
    }

    // ---------- INIT ----------
    document.addEventListener('DOMContentLoaded', () => {
        refreshWalletBalance();
        refreshWalletMeta();
        renderHistory();
        renderPaymentChips();
    });

    // Hydrate history from the integration bridge once it runs
    setTimeout(() => {
        refreshWalletBalance();
        refreshWalletMeta();
        renderHistory();
    }, 300);
})();