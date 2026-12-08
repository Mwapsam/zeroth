/**
 * Payment Gateway
 * A universal payment overlay for all checkout flows.
 * Usage:
 *   window.paymentGateway.open({
 *       amount: 250.00,
 *       description: 'Market Hub Order',
 *       onSuccess: (details) => { ... },
 *       onFailure: (error) => { ... }
 *   });
 */
(function () {
    'use strict';

    window.paymentGateway = {
        modal: null,
        feedbackEl: null,
        payBtn: null,
        payAmountEl: null,
        amountEl: null,
        descEl: null,
        currentAmount: 0,
        currentDescription: '',
        onSuccess: null,
        onFailure: null,
        paymentMethods: {},

        init: function () {
            this.modal = document.getElementById('paymentGatewayModal');
            if (!this.modal) {
                console.error('Payment Gateway modal HTML not found.');
                return;
            }
            this.feedbackEl = document.getElementById('paymentFeedback');
            this.payBtn = document.getElementById('paymentPayBtn');
            this.payAmountEl = document.getElementById('paymentPayAmount');
            this.amountEl = document.getElementById('paymentAmount');
            this.descEl = document.getElementById('paymentDescription');
            this.initPaymentMethods();
            this.bindEvents();
        },

        initPaymentMethods: function () {
            this.paymentMethods = {
                'mobile-money': {
                    label: 'Mobile Money',
                    icon: '📱',
                    fields: `
                        <div class="form-group">
                            <label for="payMobileNetwork">Network</label>
                            <select id="payMobileNetwork" name="network" required>
                                <option value="Airtel">Airtel Money</option>
                                <option value="MTN">MTN Mobile Money</option>
                                <option value="Zamtel">Zamtel Kwacha</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label for="payMobileNumber">Phone Number</label>
                            <input type="tel" id="payMobileNumber" name="phone" placeholder="+260 97 000 0000" required />
                        </div>
                    `
                },
                // No card processor is connected yet, so card details are never
                // collected: the server returns instructions for completing payment.
                'card': {
                    label: 'Card Payment',
                    icon: '💳',
                    fields: `
                        <div class="form-group">
                            <small style="display:block;color:#64748b;font-size:0.8rem;">
                                You will receive instructions to complete the card payment.
                                Your order is confirmed once the payment is received.
                            </small>
                        </div>
                    `
                },
                'bank-transfer': {
                    label: 'Bank Transfer',
                    icon: '🏦',
                    fields: `
                        <div style="font-size: 0.9rem; color: #475569; line-height: 1.6;">
                            <p><strong>Bank:</strong> Zanaco</p>
                            <p><strong>Account Name:</strong> Zeroth Business Solutions Ltd.</p>
                            <p><strong>Account No:</strong> 1234567890</p>
                            <p><strong>Branch:</strong> Lusaka Main</p>
                            <p style="margin-top: 8px;"><em>Please use your payment reference as the transfer narrative.</em></p>
                        </div>
                    `
                }
            };
        },

        bindEvents: function () {
            this.modal.addEventListener('click', (e) => {
                if (e.target === this.modal) {
                    this.close();
                }
            });
            document.getElementById('paymentMethodsList').addEventListener('change', (e) => {
                if (e.target.name === 'paymentMethod') {
                    this.renderMethodFields(e.target.value);
                }
            });
            this.payBtn.addEventListener('click', () => this.processPayment());
        },

        updateCurrency: function () {
            if (!window.currencyManager) return;
            const fmt = (amt) => window.currencyManager.format(amt);
            if (this.amountEl) this.amountEl.textContent = fmt(this.currentAmount);
            if (this.payAmountEl) this.payAmountEl.textContent = fmt(this.currentAmount);
        },

        renderMethods: function () {
            const list = document.getElementById('paymentMethodsList');
            list.innerHTML = '';
            let first = true;
            for (const key in this.paymentMethods) {
                const method = this.paymentMethods[key];
                const optionDiv = document.createElement('div');
                optionDiv.className = 'payment-method-option';
                optionDiv.innerHTML = `
                    <input type="radio" name="paymentMethod" id="pm-${key}" value="${key}" ${first ? 'checked' : ''}>
                    <label class="payment-method-label" for="pm-${key}">
                        <span class="pm-emoji">${method.icon}</span>
                        <span>${method.label}</span>
                    </label>
                `;
                list.appendChild(optionDiv);
                if (first) {
                    this.renderMethodFields(key);
                    first = false;
                }
            }
        },

        renderMethodFields: function (methodKey) {
            const container = document.getElementById('paymentDynamicForm');
            const method = this.paymentMethods[methodKey];
            container.innerHTML = method ? method.fields : '';
        },

        processPayment: function () {
            this.feedbackEl.hidden = true;
            const selectedMethod = this.modal.querySelector('input[name="paymentMethod"]:checked');
            if (!selectedMethod) {
                this.showFeedback('Please select a payment method.', 'error');
                return;
            }
            const form = document.getElementById('paymentDynamicForm');
            const inputs = form.querySelectorAll('input[required], select[required]');
            let isValid = true;
            for (const input of inputs) {
                if (!input.value.trim()) {
                    isValid = false;
                    input.style.borderColor = '#dc2626';
                } else {
                    input.style.borderColor = '#cbd5e1';
                }
            }
            if (!isValid) {
                this.showFeedback('Please fill in all required fields.', 'error');
                return;
            }

            this.payBtn.disabled = true;
            this.payBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

            if (!window.API || !window.API.requireLogin('🔒 Please sign in to pay')) { this.reset(); return; }

            // Map the UI method to the backend's method enum.
            const key = selectedMethod.value;
            const network = (form.querySelector('[name="network"]') || {}).value;
            const phone = (form.querySelector('[name="phone"]') || {}).value;
            const method = key === 'mobile-money' ? String(network || 'mtn').toLowerCase()
                : key === 'bank-transfer' ? 'bank'
                : key; // 'card' | 'wallet'
            const details = {
                amount: this.currentAmount,
                description: this.currentDescription,
                method,
                currency: window.currencyManager ? window.currencyManager.getCurrencyCode() : 'ZMW'
            };

            // No real payment provider is connected yet: external payments are
            // recorded as PENDING and credited only after an admin confirms them.
            const call = this.mode === 'deposit'
                ? window.API.wallet.deposit(this.currentAmount, method, phone)
                : window.API.payments.pay({
                    amount: this.currentAmount,
                    method,
                    purpose: this.purpose || 'order',
                    relatedId: this.relatedId,
                    metadata: { description: this.currentDescription, phone }
                });

            call.then((r) => {
                const pending = !!(r.transaction ? r.transaction.status === 'pending' : r.payment && r.payment.status === 'pending');
                const result = Object.assign({}, details, {
                    pending,
                    reference: (r.payment && r.payment.reference) || (r.transaction && r.transaction.reference),
                    payment: r.payment, transaction: r.transaction, instructions: r.instructions
                });
                if (pending) {
                    this.showFeedback((r.instructions || 'Payment recorded.') + ' It will be confirmed shortly.', 'success');
                    setTimeout(() => {
                        const cb = this.onPending || this.onSuccess;
                        if (cb) cb(result);
                        this.close();
                    }, 2500);
                } else {
                    this.showFeedback('Payment successful!', 'success');
                    setTimeout(() => {
                        if (this.onSuccess) this.onSuccess(result);
                        this.close();
                    }, 1200);
                }
                if (window.wallet && typeof window.wallet.sync === 'function') window.wallet.sync();
            }).catch((err) => {
                this.showFeedback(window.API.errorMessage(err, 'Payment failed. Please try again.'), 'error');
                if (this.onFailure) this.onFailure(err);
                this.reset();
            });
        },

        showFeedback: function (message, type) {
            this.feedbackEl.textContent = message;
            this.feedbackEl.className = `payment-feedback ${type}`;
            this.feedbackEl.hidden = false;
        },

        reset: function () {
            this.feedbackEl.hidden = true;
            this.payBtn.disabled = false;
            this.updateCurrency();
            this.payBtn.innerHTML = `<i class="fas fa-shield-alt"></i> Pay <span id="paymentPayAmount">${window.currencyManager ? window.currencyManager.format(this.currentAmount) : this.currentAmount}</span>`;
            // Re-grab the payAmountEl reference since we just re-rendered
            this.payAmountEl = document.getElementById('paymentPayAmount');
        },

        /**
         * Opens the payment gateway.
         * @param {object} options - Payment details.
         * @param {number} options.amount - The amount to be paid.
         * @param {string} options.description - A description of the payment.
         * @param {function} options.onSuccess - Callback function to run on successful payment.
         * @param {function} [options.onFailure] - Optional callback for failed payments.
         * @param {function} [options.onPending] - Called when the payment is recorded but awaits confirmation.
         * @param {string} [options.mode] - 'deposit' for wallet top-ups, otherwise 'payment'.
         * @param {string} [options.purpose] - Backend payment purpose (order, rental, consultation, ...).
         */
        open: function (options) {
            if (!this.modal) this.init(); // Initialize on first open
            this.currentAmount = options.amount || 0;
            this.currentDescription = options.description || 'For your order';
            this.onSuccess = options.onSuccess;
            this.onFailure = options.onFailure;
            // onPending(details): called when the payment is recorded but awaits confirmation.
            this.onPending = options.onPending;
            // mode 'deposit' tops up the wallet; otherwise a payment for `purpose`.
            this.mode = options.mode || 'payment';
            this.purpose = options.purpose || 'order';
            this.relatedId = options.relatedId;

            this.descEl.textContent = this.currentDescription;
            this.updateCurrency();

            this.renderMethods();
            this.reset();
            this.modal.hidden = false;
            // Use requestAnimationFrame for smooth transition
            requestAnimationFrame(() => {
                this.modal.classList.add('visible');
            });
        },

        close: function () {
            if (!this.modal) return;
            this.modal.classList.remove('visible');
            setTimeout(() => {
                this.modal.hidden = true;
                this.modal.querySelectorAll('input, select').forEach(i => i.value = '');
                this.feedbackEl.hidden = true;
            }, 300); // Wait for transition to complete
        }
    };

    // Initialize the gateway when the page loads
    document.addEventListener('DOMContentLoaded', () => {
        window.paymentGateway.init();
    });

    /**
     * PaymentGateway: the name newer UI code uses. It's a thin adapter over the
     * gateway above, so every payment still goes through the API and stays pending
     * until an admin confirms it.
     *   PaymentGateway.pay({ hub, item, amount, purpose, relatedId, onSuccess, onPending, onFailure, onCancel })
     * onSuccess only runs for a confirmed payment, never for a pending one.
     */
    window.PaymentGateway = {
        open: (options) => window.paymentGateway.open(options),
        pay: (o) => window.paymentGateway.open({
            amount: Number(o.amount) || 0,
            description: o.item || o.hub || 'Payment',
            purpose: o.purpose || 'order',
            relatedId: o.relatedId,
            onSuccess: o.onSuccess,
            onPending: o.onPending || function () {},
            onFailure: o.onFailure || o.onCancel
        })
    };

    // The floating "ZBS Pay" button (payment-fab.js) announces what the user picked.
    // Deposits open the real deposit flow; withdrawals and payments open the wallet,
    // where withdrawals are requested and payments belong to a specific hub.
    document.addEventListener('zbs:fab-payment', (e) => {
        const d = e.detail || {};
        if (d.type === 'deposit') {
            window.paymentGateway.open({ mode: 'deposit', amount: d.amount, description: 'Wallet deposit' });
        } else if (window.wallet && typeof window.wallet.open === 'function') {
            window.wallet.open();
        }
    });

})();