/**
 * ZBS Wallet System
 * The balance and transaction history come from the backend
 * (GET /api/wallet, /api/wallet/transactions). Top-ups are recorded as
 * pending deposits and credited only after confirmation; withdrawals hold
 * the funds until paid out. localStorage keeps only UI preferences (cards
 * labels, settings) and a cache of the last server state for offline display.
 */
(function () {
    'use strict';

    const PREFS_KEY = 'zbs_wallet_prefs_v2';
    const CACHE_KEY = 'zbs_wallet_cache_v2';
    // Backend transaction types that add money to the wallet.
    const CREDIT_TYPES = ['deposit', 'refund', 'loan_disbursement', 'share_sale'];

    const defaultState = () => ({
        accountNumber: '—',
        balance: 0,
        pending: 0,
        moneyIn: 0,
        moneyOut: 0,
        currency: 'ZMW',
        isFrozen: false,
        transactions: [],
        cards: [],
        settings: { requirePin: false, biometric: false, notifications: true, promotions: false },
        loaded: false
    });

    function readJSON(key) {
        try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
    }
    function writeJSON(key, v) {
        try { v ? localStorage.setItem(key, JSON.stringify(v)) : localStorage.removeItem(key); } catch (e) {}
    }

    function load() {
        const s = defaultState();
        const prefs = readJSON(PREFS_KEY) || {};
        s.cards = Array.isArray(prefs.cards) ? prefs.cards : [];
        s.settings = Object.assign(s.settings, prefs.settings || {});
        const cached = readJSON(CACHE_KEY);
        if (cached && window.API && window.API.isLoggedIn()) Object.assign(s, cached, { cards: s.cards, settings: s.settings });
        return s;
    }

    function save(state) {
        writeJSON(PREFS_KEY, { cards: state.cards, settings: state.settings });
        if (state.loaded) {
            const { cards, settings, ...rest } = state;
            writeJSON(CACHE_KEY, rest);
        }
    }

    /** Maps a backend Transaction to the shape the history list renders. */
    function mapTx(t) {
        const isIn = CREDIT_TYPES.indexOf(t.type) !== -1;
        const status = t.status === 'completed' ? 'success' : t.status === 'pending' ? 'pending' : 'failed';
        const titles = {
            deposit: 'Wallet Top Up', withdrawal: 'Withdrawal', purchase: 'Payment', refund: 'Refund',
            loan_disbursement: 'Loan disbursement', loan_repayment: 'Loan repayment',
            advert_payment: 'Advert payment', share_purchase: 'Share purchase', share_sale: 'Share sale'
        };
        return {
            id: t._id,
            type: isIn ? 'in' : (t.type === 'withdrawal' ? 'out' : 'pay'),
            title: t.description || titles[t.type] || t.type,
            amount: Number(t.amount) || 0,
            status,
            note: t.reference || '',
            meta: t.provider || '',
            timestamp: new Date(t.createdAt).getTime()
        };
    }

    // ============================================================
    // WALLET API
    // ============================================================
    const Wallet = {
        state: null,
        balanceHidden: false,

        init: function () {
            this.state = load();
            this.bindEvents();
            window.addEventListener('zbs:login', () => this.sync());
            window.addEventListener('zbs:logout', () => this.sync());
            // Pick up admin confirmations of pending deposits/withdrawals.
            document.addEventListener('visibilitychange', () => { if (!document.hidden) this.sync(); });
            this.sync();
            this.refreshAll();
            this.renderHistory();
            this.renderCards();
            this.syncSettingsUI();
        },

        // ------ Formatting ------
        format: function (amount) {
            if (window.currencyManager) return window.currencyManager.format(amount);
            return `ZMW ${Number(amount).toFixed(2)}`;
        },
        currencyCode: function () {
            if (this.state && this.state.loaded) return this.state.currency;
            return window.currencyManager ? window.currencyManager.getCurrencyCode() : 'ZMW';
        },

        // ------ Balance helpers ------
        getBalance: function () { return this.state.balance; },
        canAfford: function (amount) { return this.state.balance >= Number(amount); },

        // ------ Persistence ------
        persist: function () {
            save(this.state);
            this.refreshAll();
            document.dispatchEvent(new CustomEvent('walletChanged', { detail: { state: this.state } }));
        },

        /** Reloads balance + history from the server. Safe to call often. */
        sync: function () {
            if (!window.API || !window.API.isLoggedIn()) {
                const keep = { cards: this.state.cards, settings: this.state.settings };
                this.state = Object.assign(defaultState(), keep);
                writeJSON(CACHE_KEY, null);
                this.persist();
                this.renderHistory();
                return Promise.resolve(this.state);
            }
            if (this._syncing) return this._syncing;
            this._syncing = Promise.all([window.API.wallet.get(), window.API.wallet.transactions({ limit: 50 })])
                .then(([w, t]) => {
                    const wallet = w.wallet || {};
                    const txs = (t.items || []).map(mapTx);
                    const st = this.state;
                    st.balance = Number(wallet.balance) || 0;
                    st.currency = wallet.currency || st.currency;
                    st.isFrozen = !!wallet.isFrozen;
                    st.accountNumber = wallet._id ? 'ZBS-' + String(wallet._id).slice(-10).toUpperCase() : '—';
                    st.transactions = txs;
                    st.pending = txs.filter(x => x.status === 'pending' && x.type === 'in').reduce((a, x) => a + x.amount, 0);
                    st.moneyIn = txs.filter(x => x.status === 'success' && x.type === 'in').reduce((a, x) => a + x.amount, 0);
                    st.moneyOut = txs.filter(x => x.status !== 'failed' && x.type !== 'in').reduce((a, x) => a + x.amount, 0);
                    st.loaded = true;
                    this.persist();
                    this.renderHistory(this._filter || 'all');
                    // Keep the header/sidebar wallet widgets in app.js in step.
                    if (typeof WalletController !== 'undefined') {
                        try { WalletController.set({ balance: st.balance, currency: st.currency }); } catch (e) {}
                    }
                    return st;
                })
                .catch((err) => {
                    console.warn('[Wallet] sync failed:', err.message);
                    return this.state;
                })
                .finally(() => { this._syncing = null; });
            return this._syncing;
        },

        /**
         * Starts a top-up. It is recorded as PENDING and the balance changes
         * only after the payment is confirmed. Returns the API response.
         */
        credit: function (amount, { method = 'mtn' } = {}) {
            return window.API.wallet.deposit(Number(amount), method).finally(() => this.sync());
        },

        /** Requests a withdrawal; the amount is held until paid out. */
        withdraw: function (amount, { destination, method }) {
            const dest = (method === 'mobile' ? 'Mobile Money: ' : 'Bank: ') + destination;
            return window.API.wallet.withdraw(Number(amount), dest).finally(() => this.sync());
        },

        /** Wallet payments must go through a service (POST /api/payments) so they are recorded server-side. */
        debit: function () {
            throw new Error('Direct wallet debits are not supported. Pay through the payment gateway.');
        },

        /** Wallet-to-wallet transfers are not available on the server yet. */
        send: function () {
            return Promise.reject(new Error('Sending money to another wallet is not available yet.'));
        },

        // ------ Cards ------
        addCard: function (label) {
            const card = {
                id: 'c_' + Date.now(),
                type: 'visa',
                label: label || 'Card •••• 0000',
                expiry: '01/30',
                isDefault: this.state.cards.length === 0
            };
            this.state.cards.push(card);
            this.persist();
            this.renderCards();
            return card;
        },

        // ------ Reset (local view only; server data is never deleted) ------
        reset: function () {
            writeJSON(CACHE_KEY, null);
            this.sync();
        },

        // ============================================================
        // UI RENDERING
        // ============================================================
        refreshAll: function () {
            // Balance display
            const balanceEl = document.getElementById('walletBalanceDisplay');
            if (balanceEl) {
                balanceEl.dataset.currencyBalance = this.state.balance;
                balanceEl.textContent = this.balanceHidden
                    ? '••••••'
                    : this.format(this.state.balance);
            }
            const currencyLabel = document.getElementById('walletBalanceCurrency');
            if (currencyLabel) currencyLabel.textContent = this.currencyCode();

            const acctEl = document.getElementById('walletAccountNumber');
            if (acctEl) acctEl.textContent = this.state.accountNumber;

            const moneyInEl = document.getElementById('walletMoneyIn');
            if (moneyInEl) moneyInEl.textContent = this.format(this.state.moneyIn);
            const moneyOutEl = document.getElementById('walletMoneyOut');
            if (moneyOutEl) moneyOutEl.textContent = this.format(this.state.moneyOut);
            const pendingEl = document.getElementById('walletPending');
            if (pendingEl) pendingEl.textContent = this.format(this.state.pending);

            // Header balance (top-right)
            const headerCurrency = document.getElementById('walletCurrency');
            if (headerCurrency) headerCurrency.textContent = this.currencyCode();
            const headerBalance = document.getElementById('walletBalance');
            if (headerBalance) headerBalance.textContent = Number(this.state.balance).toFixed(2);

            // Sidebar
            const sidebarBalance = document.getElementById('sidebarUserBalance');
            if (sidebarBalance) sidebarBalance.textContent = this.format(this.state.balance);

            // Dropdown
            const dropBalance = document.getElementById('dropdownWalletBalance');
            if (dropBalance) dropBalance.textContent = this.format(this.state.balance);

            // Settings currency display
            const currencyText = document.getElementById('walletCurrencyText');
            if (currencyText) {
                const map = {
                    ZMW: 'ZMW — Zambian Kwacha',
                    ZAR: 'ZAR — South African Rand',
                    KES: 'KES — Kenyan Shilling',
                    NGN: 'NGN — Nigerian Naira',
                    USD: 'USD — US Dollar',
                    GBP: 'GBP — British Pound',
                    EUR: 'EUR — Euro',
                    TZS: 'TZS — Tanzanian Shilling',
                    NAD: 'NAD — Namibian Dollar',
                    BWP: 'BWP — Botswana Pula',
                    ZWL: 'ZWL — Zimbabwean Dollar'
                };
                currencyText.textContent = map[this.currencyCode()] || this.currencyCode();
            }

            // Insurance limit
            const limitEl = document.getElementById('walletInsuredLimit');
            if (limitEl) limitEl.textContent = this.format(50000);

            // Sub-modal available balances
            ['walletWithdrawAvailable', 'walletSendAvailable'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.textContent = this.format(this.state.balance);
            });

            // Currency symbols in sub-modals
            ['topupCurrencySymbol', 'withdrawCurrencySymbol', 'sendCurrencySymbol'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.textContent = this.currencyCode();
            });
        },

        renderHistory: function (filter = 'all') {
            this._filter = filter;
            const list = document.getElementById('walletHistoryList');
            const empty = document.getElementById('walletHistoryEmpty');
            if (!list) return;

            let txs = this.state.transactions.slice();

            // Apply filter
            if (filter === 'in')      txs = txs.filter(t => t.type === 'in');
            else if (filter === 'out') txs = txs.filter(t => ['out', 'send', 'pay'].includes(t.type));
            else if (filter === 'pending') txs = txs.filter(t => t.status === 'pending');

            if (txs.length === 0) {
                list.innerHTML = '';
                if (empty) empty.hidden = false;
                return;
            }
            if (empty) empty.hidden = true;

            list.innerHTML = txs.map(tx => {
                const iconMap = {
                    in: 'fa-arrow-down',
                    out: 'fa-arrow-up',
                    send: 'fa-paper-plane',
                    pay: 'fa-shopping-bag',
                    pending: 'fa-clock'
                };
                const iconClassMap = {
                    in: 'wallet-tx-icon--in',
                    out: 'wallet-tx-icon--out',
                    send: 'wallet-tx-icon--send',
                    pay: 'wallet-tx-icon--pay',
                    pending: 'wallet-tx-icon--pending'
                };
                const isCredit = tx.type === 'in';
                const amountClass = tx.status === 'pending'
                    ? 'pending'
                    : isCredit ? 'positive' : 'negative';
                const sign = isCredit ? '+' : '−';
                const when = this.relTime(tx.timestamp);
                const statusBadge = tx.status !== 'success'
                    ? `<span class="wallet-tx-status wallet-tx-status--${tx.status}">${tx.status}</span>`
                    : '';

                return `
                    <div class="wallet-tx">
                        <div class="wallet-tx-icon ${iconClassMap[tx.type] || iconClassMap.pending}">
                            <i class="fas ${iconMap[tx.type] || 'fa-circle'}"></i>
                        </div>
                        <div class="wallet-tx-body">
                            <div class="wallet-tx-title">${escapeHtml(tx.title)}</div>
                            <div class="wallet-tx-meta">
                                <span>${when}</span>
                                ${tx.note ? `<span>•</span><span>${escapeHtml(tx.note)}</span>` : ''}
                                ${statusBadge}
                            </div>
                        </div>
                        <div class="wallet-tx-amount ${amountClass}">
                            ${sign}${this.format(tx.amount)}
                        </div>
                    </div>
                `;
            }).join('');
        },

        renderCards: function () {
            const list = document.getElementById('walletCardsList');
            if (!list) return;
            if (this.state.cards.length === 0) {
                list.innerHTML = '';
                return;
            }
            list.innerHTML = this.state.cards.map(card => `
                <div class="wallet-card-item">
                    <div class="wallet-card-item-icon"><i class="fas fa-credit-card"></i></div>
                    <div class="wallet-card-item-body">
                        <div class="wallet-card-item-title">${escapeHtml(card.label)}</div>
                        <div class="wallet-card-item-meta">Expires ${escapeHtml(card.expiry)}</div>
                    </div>
                    ${card.isDefault ? '<span class="wallet-card-item-default">Default</span>' : ''}
                </div>
            `).join('');
        },

        syncSettingsUI: function () {
            const s = this.state.settings;
            const setChecked = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.checked = !!val;
            };
            setChecked('walletPinToggle', s.requirePin);
            setChecked('walletBioToggle', s.biometric);
            setChecked('walletNotifToggle', s.notifications);
            setChecked('walletPromoToggle', s.promotions);
        },

        relTime: function (ts) {
            const diff = Date.now() - ts;
            const s = Math.floor(diff / 1000);
            if (s < 60) return 'Just now';
            const m = Math.floor(s / 60);
            if (m < 60) return `${m}m ago`;
            const h = Math.floor(m / 60);
            if (h < 24) return `${h}h ago`;
            const d = Math.floor(h / 24);
            if (d < 7) return `${d}d ago`;
            return new Date(ts).toLocaleDateString();
        },

        // ============================================================
        // EVENT BINDING
        // ============================================================
        bindEvents: function () {
            const self = this;

            // --- Open / close wallet modal ---
            document.addEventListener('click', (e) => {
                const el = e.target.closest('[data-action]');
                if (!el) return;
                const action = el.dataset.action;

                switch (action) {
                    case 'openWallet':       e.preventDefault(); self.open(); break;
                    case 'closeWallet':      e.preventDefault(); self.close(); break;
                    case 'walletTopUp':      e.preventDefault(); self.openTopUp(); break;
                    case 'walletWithdraw':   e.preventDefault(); self.openWithdraw(); break;
                    case 'walletSend':       e.preventDefault(); self.openSend(); break;
                    case 'walletScan':       e.preventDefault(); self.showToast('QR scanner coming soon.'); break;
                    case 'walletAddCard':    e.preventDefault(); self.addCardPrompt(); break;
                    case 'closeWalletTopUp': e.preventDefault(); self.closeSub('walletTopUpModal'); break;
                    case 'closeWalletWithdraw': e.preventDefault(); self.closeSub('walletWithdrawModal'); break;
                    case 'closeWalletSend':  e.preventDefault(); self.closeSub('walletSendModal'); break;
                    case 'walletReset':      e.preventDefault(); self.confirmReset(); break;
                }
            });

            // --- Tabs ---
            document.querySelectorAll('.wallet-tab').forEach(tab => {
                tab.addEventListener('click', () => {
                    const target = tab.dataset.walletTab;
                    document.querySelectorAll('.wallet-tab').forEach(t => t.classList.remove('active'));
                    document.querySelectorAll('.wallet-panel').forEach(p => p.classList.remove('active'));
                    tab.classList.add('active');
                    const panel = document.querySelector(`[data-wallet-panel="${target}"]`);
                    if (panel) panel.classList.add('active');
                });
            });

            // --- History filter chips ---
            document.querySelectorAll('.wallet-filter-chip').forEach(chip => {
                chip.addEventListener('click', () => {
                    document.querySelectorAll('.wallet-filter-chip').forEach(c => c.classList.remove('active'));
                    chip.classList.add('active');
                    self.renderHistory(chip.dataset.walletFilter);
                });
            });

            // --- Eye toggle ---
            const eyeBtn = document.getElementById('walletEyeBtn');
            if (eyeBtn) {
                eyeBtn.addEventListener('click', () => {
                    self.balanceHidden = !self.balanceHidden;
                    eyeBtn.innerHTML = self.balanceHidden
                        ? '<i class="fas fa-eye-slash"></i>'
                        : '<i class="fas fa-eye"></i>';
                    self.refreshAll();
                });
            }

            // --- Click outside to close ---
            const modal = document.getElementById('walletModal');
            if (modal) {
                modal.addEventListener('click', (e) => {
                    if (e.target === modal) self.close();
                });
            }
            ['walletTopUpModal', 'walletWithdrawModal', 'walletSendModal'].forEach(id => {
                const m = document.getElementById(id);
                if (m) m.addEventListener('click', (e) => { if (e.target === m) self.closeSub(id); });
            });

            // --- Top Up ---
            const topUpConfirm = document.getElementById('walletTopUpConfirmBtn');
            if (topUpConfirm) topUpConfirm.addEventListener('click', () => self.confirmTopUp());

            document.querySelectorAll('[data-topup]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const amountInput = document.getElementById('walletTopUpAmount');
                    if (amountInput) amountInput.value = btn.dataset.topup;
                });
            });

            // --- Withdraw ---
            const withdrawConfirm = document.getElementById('walletWithdrawConfirmBtn');
            if (withdrawConfirm) withdrawConfirm.addEventListener('click', () => self.confirmWithdraw());

            // --- Send ---
            const sendConfirm = document.getElementById('walletSendConfirmBtn');
            if (sendConfirm) sendConfirm.addEventListener('click', () => self.confirmSend());

            // --- Settings toggles ---
            const bindSetting = (id, key) => {
                const el = document.getElementById(id);
                if (!el) return;
                el.addEventListener('change', () => {
                    self.state.settings[key] = el.checked;
                    save(self.state);
                    self.showToast('Settings saved');
                });
            };
            bindSetting('walletPinToggle', 'requirePin');
            bindSetting('walletBioToggle', 'biometric');
            bindSetting('walletNotifToggle', 'notifications');
            bindSetting('walletPromoToggle', 'promotions');

            // --- Currency change ---
            document.addEventListener('currencyChanged', () => {
                self.state.currency = self.currencyCode();
                save(self.state);
                self.refreshAll();
                self.renderHistory();
            });
        },

        // ============================================================
        // OPEN / CLOSE
        // ============================================================
        open: function () {
            const m = document.getElementById('walletModal');
            if (!m) return;
            m.hidden = false;
            requestAnimationFrame(() => m.classList.add('visible'));
            this.refreshAll();
            this.renderHistory();
            this.renderCards();
            this.syncSettingsUI();
        },
        close: function () {
            const m = document.getElementById('walletModal');
            if (!m) return;
            m.classList.remove('visible');
            setTimeout(() => { m.hidden = true; }, 250);
        },
        openSub: function (id) {
            const m = document.getElementById(id);
            if (!m) return;
            m.hidden = false;
            requestAnimationFrame(() => m.classList.add('visible'));
            this.refreshAll();
        },
        closeSub: function (id) {
            const m = document.getElementById(id);
            if (!m) return;
            m.classList.remove('visible');
            setTimeout(() => { m.hidden = true; }, 200);
        },

        openTopUp: function () {
            const amountInput = document.getElementById('walletTopUpAmount');
            if (amountInput) amountInput.value = 100;
            this.openSub('walletTopUpModal');
        },
        openWithdraw: function () {
            const amountInput = document.getElementById('walletWithdrawAmount');
            if (amountInput) amountInput.value = 100;
            const dest = document.getElementById('walletWithdrawDestination');
            if (dest) dest.value = '';
            const status = document.getElementById('walletWithdrawStatus');
            if (status) status.hidden = true;
            this.openSub('walletWithdrawModal');
        },
        openSend: function () {
            const rec = document.getElementById('walletSendRecipient');
            if (rec) rec.value = '';
            const amount = document.getElementById('walletSendAmount');
            if (amount) amount.value = 50;
            const status = document.getElementById('walletSendStatus');
            if (status) status.hidden = true;
            this.openSub('walletSendModal');
        },

        // ============================================================
        // ACTIONS
        // ============================================================
        confirmTopUp: function () {
            if (!window.API || !window.API.requireLogin('🔒 Please sign in to top up')) return;
            const amountInput = document.getElementById('walletTopUpAmount');
            const amount = Number(amountInput && amountInput.value);
            if (!amount || amount < 10) {
                this.showToast('Minimum top-up is ' + this.format(10));
                return;
            }
            this.closeSub('walletTopUpModal');
            const done = (details) => {
                this.showToast(`⏳ Top-up of ${this.format(details.amount)} recorded — it will show in your balance once confirmed.`);
                this.sync();
            };
            if (!window.paymentGateway) {
                this.credit(amount).then(() => done({ amount }))
                    .catch(err => this.showToast('❌ ' + window.API.errorMessage(err)));
                return;
            }
            window.paymentGateway.open({
                amount,
                description: 'Wallet Top Up',
                mode: 'deposit',
                onPending: done,
                onSuccess: done
            });
        },

        confirmWithdraw: function () {
            const statusEl = document.getElementById('walletWithdrawStatus');
            const amountInput = document.getElementById('walletWithdrawAmount');
            const methodSelect = document.getElementById('walletWithdrawMethod');
            const destInput = document.getElementById('walletWithdrawDestination');

            const amount = Number(amountInput && amountInput.value);
            const method = methodSelect ? methodSelect.value : 'mobile';
            const destination = destInput ? destInput.value.trim() : '';

            const showError = (msg) => {
                if (statusEl) {
                    statusEl.textContent = msg;
                    statusEl.className = 'wallet-sub-status error';
                    statusEl.hidden = false;
                }
            };
            const showSuccess = (msg) => {
                if (statusEl) {
                    statusEl.textContent = msg;
                    statusEl.className = 'wallet-sub-status success';
                    statusEl.hidden = false;
                }
            };

            if (!window.API || !window.API.requireLogin('🔒 Please sign in to withdraw')) return;
            if (!amount || amount < 10) return showError('Minimum withdrawal is ' + this.format(10));
            if (!destination) return showError('Please enter a destination.');
            if (amount > this.state.balance) return showError('Insufficient balance.');

            this.withdraw(amount, { destination, method })
                .then(() => {
                    showSuccess(`✅ Withdrawal of ${this.format(amount)} requested. The amount is held and will be paid out after review.`);
                    setTimeout(() => this.closeSub('walletWithdrawModal'), 2000);
                })
                .catch(err => showError(window.API.errorMessage(err)));
        },

        confirmSend: function () {
            const statusEl = document.getElementById('walletSendStatus');
            const recipientInput = document.getElementById('walletSendRecipient');
            const amountInput = document.getElementById('walletSendAmount');
            const noteInput = document.getElementById('walletSendNote');

            const recipient = recipientInput ? recipientInput.value.trim() : '';
            const amount = Number(amountInput && amountInput.value);
            const note = noteInput ? noteInput.value.trim() : '';

            const showError = (msg) => {
                if (statusEl) {
                    statusEl.textContent = msg;
                    statusEl.className = 'wallet-sub-status error';
                    statusEl.hidden = false;
                }
            };
            const showSuccess = (msg) => {
                if (statusEl) {
                    statusEl.textContent = msg;
                    statusEl.className = 'wallet-sub-status success';
                    statusEl.hidden = false;
                }
            };

            if (!recipient) return showError('Enter a recipient wallet ID.');
            if (!amount || amount < 1) return showError('Enter a valid amount.');
            if (recipient === this.state.accountNumber) return showError('You cannot send to yourself.');

            void showSuccess;
            this.send(amount, { recipient, note }).catch(err => showError(err.message));
        },

        addCardPrompt: function () {
            const label = prompt('Enter card label (e.g. "Visa •••• 1234"):', 'Visa •••• 0000');
            if (label) {
                this.addCard(label);
                this.showToast('✅ Card added');
            }
        },

        confirmReset: function () {
            this.reset();
            this.showToast('Wallet refreshed from the server');
        },

        showToast: function (msg) {
            if (typeof window.showToast === 'function') {
                window.showToast(msg);
            } else {
                // Fallback
                console.log('[Wallet]', msg);
            }
        }
    };

    // ============================================================
    // UTIL
    // ============================================================
    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, s => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[s]));
    }

    // ============================================================
    // EXPOSE & INIT
    // ============================================================
    window.wallet = Wallet;
    document.addEventListener('DOMContentLoaded', () => Wallet.init());

    // ============================================================
    // INTEGRATION: paymentGateway — allow paying FROM wallet
    // ============================================================
    document.addEventListener('DOMContentLoaded', () => {
        if (!window.paymentGateway) return;

        // Extend the payment gateway with a wallet method + wallet option
        const pg = window.paymentGateway;
        if (!pg.paymentMethods) return;

        // Add "Wallet" as a payment method
        pg.paymentMethods['wallet'] = {
            label: 'Pay from Wallet',
            icon: '💰',
            fields: `
                <div class="form-group">
                    <div style="display:flex; align-items:center; justify-content:space-between; padding:12px; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; font-size:0.85rem;">
                        <span style="color:#166534; font-weight:600;">
                            <i class="fas fa-wallet"></i> Wallet Balance
                        </span>
                        <strong style="color:#14532d;" id="pgWalletBalance">—</strong>
                    </div>
                    <small style="display:block; margin-top:6px; color:#94a3b8; font-size:0.72rem; text-align:center;">
                        Funds are deducted when you confirm.
                    </small>
                </div>
            `
        };

        // Wrap renderMethods to inject wallet first when opening
        const origOpen = pg.open.bind(pg);
        pg.open = function (options) {
            origOpen(options);
            // After the modal is open, prepend Wallet method
            setTimeout(() => {
                const walletBal = document.getElementById('pgWalletBalance');
                if (walletBal && window.wallet) {
                    walletBal.textContent = window.wallet.format(window.wallet.getBalance());
                }
            }, 50);
        };

        // Paying with the wallet goes through the gateway's normal API call
        // (POST /api/payments with method 'wallet'); just check the balance first.
        const origProcess = pg.processPayment.bind(pg);
        pg.processPayment = function () {
            const selected = document.querySelector('#paymentGatewayModal input[name="paymentMethod"]:checked');
            if (selected && selected.value === 'wallet') {
                if (pg.mode === 'deposit') {
                    pg.showFeedback('Choose mobile money, card or bank to top up your wallet.', 'error');
                    return;
                }
                if (window.wallet && window.wallet.getBalance() < pg.currentAmount) {
                    pg.showFeedback('Insufficient wallet balance. Please top up.', 'error');
                    return;
                }
            }
            return origProcess();
        };
    });

})();