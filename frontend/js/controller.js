/* ============================================================
   ZBS HUB CONTROLLER
   - Opens / closes every hub modal on the platform
   - Wires the shares form payment trigger
   - Keeps the sidebar wallet chip in sync
   Gracefully skips any modal that doesn't exist yet.
   ============================================================ */
(function () {
    'use strict';

    // ---------- 1. HUB OPEN/CLOSE MAPS ----------
    //   data-action value  →  modal element id
    const OPEN_MAP = {
        openAgricultureHub:   'agricultureHubModal',
        openFinancialHub:     'financialHubModal',
        openRentalHub:        'rentalHubModal',
        openEducation:        'educationHubModal',
        openETF:              'etfHubModal',
        openConstructionHub:  'constructionHubModal',
        openConsultationHub:  'consultationHubModal',
        openMarketHub:        'marketHubModal',
        openProHireHub:       'proHireHubModal',
        openChessHub:         'chessHubModal',
        openEntertainment:    'entertainmentModal',
        openAdvertHub:        'advertHubModal'
    };

    const CLOSE_MAP = {
        closeAgricultureHub:  'agricultureHubModal',
        closeFinancialHub:    'financialHubModal',
        closeRentalHub:       'rentalHubModal',
        closeEducation:       'educationHubModal',
        closeETF:             'etfHubModal',
        closeConstructionHub: 'constructionHubModal',
        closeConsultationHub: 'consultationHubModal',
        closeMarketHub:       'marketHubModal',
        closeProHireHub:      'proHireHubModal',
        closeChessHub:        'chessHubModal',
        closeEntertainment:   'entertainmentModal',
        closeAdvertHub:       'advertHubModal'
    };

    // Every hub modal id we should watch (used for ESC + backdrop + hide)
    const ALL_HUB_IDS = Array.from(new Set([
        ...Object.values(OPEN_MAP),
        ...Object.values(CLOSE_MAP)
    ]));

    // ---------- 2. OPEN / CLOSE HELPERS ----------
    function openHubModal(id) {
        const m = document.getElementById(id);
        if (!m) return false;
        m.hidden = false;
        // Force reflow so transition fires cleanly
        void m.offsetWidth;
        requestAnimationFrame(() => m.classList.add('show'));
        return true;
    }

    function closeHubModal(el) {
        if (!el) return;
        el.classList.remove('show');
        setTimeout(() => { el.hidden = true; }, 300);
    }

    function closeHubById(id) {
        const el = document.getElementById(id);
        if (el) closeHubModal(el);
    }

    // ---------- 3. CLICK DELEGATION ----------
    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-action]');
        if (!trigger) return;

        const action = trigger.getAttribute('data-action');

        if (OPEN_MAP[action]) {
            e.preventDefault();
            openHubModal(OPEN_MAP[action]);
            return;
        }

        if (CLOSE_MAP[action]) {
            e.preventDefault();
            closeHubById(CLOSE_MAP[action]);
            return;
        }
    });

    // ---------- 4. BACKDROP CLICK → CLOSE ----------
    document.addEventListener('DOMContentLoaded', () => {
        ALL_HUB_IDS.forEach((id) => {
            const el = document.getElementById(id);
            if (!el) return;
            // Only close when clicking the backdrop itself, not children
            el.addEventListener('click', (e) => {
                if (e.target === el) closeHubModal(el);
            });
        });

        // ---------- 5. ESC CLOSES THE TOPMOST HUB ----------
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;

            // If payment modal is open, let it close itself first
            const payOverlay = document.getElementById('paymentModalOverlay');
            if (payOverlay && !payOverlay.hidden && payOverlay.classList.contains('show')) {
                return; // payment-gateway.js handles its own ESC
            }

            // Close the topmost (highest z-index) visible hub
            const visibleHubs = ALL_HUB_IDS
                .map((id) => {
                    const el = document.getElementById(id);
                    if (!el) return null;
                    if (el.hidden || !el.classList.contains('show')) return null;
                    const z = parseInt(getComputedStyle(el).zIndex || '0', 10) || 0;
                    return { el, z };
                })
                .filter(Boolean)
                .sort((a, b) => b.z - a.z);

            if (visibleHubs.length) {
                closeHubModal(visibleHubs[0].el);
            }
        });
    });

    // ---------- 6. SHARES FORM PAYMENT TRIGGER ----------
    document.addEventListener('DOMContentLoaded', () => {
        const sharePayBtn = document.getElementById('sharePayTrigger');
        if (!sharePayBtn || !window.ZBSPayment) return;

        const qtyFld  = document.getElementById('shareQuantity');
        const compFld = document.getElementById('shareCompany');
        const amtFld  = document.getElementById('shareAmount');
        const payHid  = document.getElementById('sharePaymentMethod');
        const payText = document.getElementById('sharePayText');

        const PRICES = {
            'ZBS Limited':               5.00,
            'ZBS Agriculture Solutions': 3.50,
            'ZBS Financial Partners':    8.00,
            'ZBS Brokerage Solutions':   6.50,
            'ZBS Energy Resources':      4.00
        };

        function recalcShare() {
            const price = PRICES[compFld && compFld.value] || 0;
            const qty   = parseInt(qtyFld && qtyFld.value, 10) || 0;
            const total = price * qty;

            if (amtFld) amtFld.value = total > 0 ? total.toFixed(2) : '';

            sharePayBtn.setAttribute('data-amount', total > 0 ? total : '');
            sharePayBtn.setAttribute(
                'data-context',
                total > 0
                    ? `ZBS Shares — ${compFld.value} (${qty} shares)`
                    : 'ZBS Shares purchase'
            );
        }

        if (compFld) compFld.addEventListener('change', recalcShare);
        if (qtyFld)  qtyFld.addEventListener('input', recalcShare);

        sharePayBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const amount = parseFloat(sharePayBtn.getAttribute('data-amount')) || 0;
            if (amount <= 0) {
                alert('Select a company and quantity first.');
                return;
            }
            window.ZBSPayment.open({
                type: 'payment',
                amount,
                currency: 'ZMW',
                provider: 'wallet',
                context: sharePayBtn.getAttribute('data-context'),
                allowWithdraw: false,
                onSuccess: (info) => {
                    if (payHid) payHid.value = info.provider;
                    if (payText) {
                        payText.textContent = 'Paid via ' + ({
                            airtel: 'Airtel Money',
                            mtn:    'MTN Mobile Money',
                            zamtel: 'Zamtel Money',
                            card:   'Card',
                            wallet: 'ZBS Wallet'
                        }[info.provider] || info.provider);
                    }
                }
            });
        });
    });

    // ---------- 7. SIDEBAR WALLET CHIP SYNC ----------
    function syncSidebarChip(balance, currency) {
        const amt = document.getElementById('sidebarWalletChipAmount');
        const cur = document.getElementById('sidebarWalletChipCurrency');
        if (amt) amt.textContent = Number(balance || 0).toFixed(2);
        if (cur) cur.textContent = currency || 'ZMW';
    }

    document.addEventListener('zbs:wallet-updated', (e) => {
        const d = e.detail || {};
        syncSidebarChip(d.balance, d.currency);
    });

    document.addEventListener('DOMContentLoaded', () => {
        const bal  = parseFloat(localStorage.getItem('zbs_wallet_balance') || '0');
        const curr = localStorage.getItem('zbs_wallet_currency') || 'ZMW';
        syncSidebarChip(bal, curr);
    });

    // ---------- 8. READY ----------
    console.info('[hub-controller] ready');
})();