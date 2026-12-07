/* ============================================================
   PAYMENT FAB CONTROLLER (INTEGRATED)
   - Extracts exact names from clicks, hovers, and modals
   - Shows active hub/partner/service on the button
   - Lifts above the footer when visible
   - Lifts above the AI chatbot when they overlap
   ============================================================ */
(function () {
    'use strict';

    // --------------------------------------------------------
    // 1. CONFIGURATION & MAPPINGS
    // --------------------------------------------------------
    const HUB_NAMES = {
        marketHubModal:        'Market Hub',
        rentalHubModal:        'Rental Hub',
        financialHubModal:     'Financial Hub',
        agricultureHubModal:   'Agriculture Hub',
        etfHubModal:           'ETF Hub',
        educationHubModal:     'Education Hub',
        consultationHubModal:  'Consultation Hub',
        proHireHubModal:       'ProHire Hub',
        constructionHubModal:  'Construction Hub',
        chessHubModal:         'Chess Hub',
        betHubModal:           'Bet Hub',
        betHistoryModal:       'Bet Hub',
        entertainmentModal:    'Entertainment Hub',
        advertHubModal:        'Advert Hub',
        advertDetailModal:     'Advert Hub',
        socialHubModal:        'Social Hub',
        walletModal:           'Wallet',
        partnerModalOverlay:   'Partner Portal',
        becomePartnerModalOverlay: 'Partner Registration',
        loginModal:            'Account',
        shareApplicationWrapper:'ZBS Stocks'
    };

    const SECTION_NAMES = {
        services:   'Services Directory',
        about:      'About Zeroth',
        partners:   'Partners',
        management: 'Leadership',
        trustees:   'Trustees',
        statistics: 'Platform Statistics'
    };

    // --------------------------------------------------------
    // 2. HELPERS
    // --------------------------------------------------------
    function cleanText(text) {
        return text ? text.trim().replace(/\s+/g, ' ') : '';
    }

    function getExactName(el) {
        if (el.dataset.service) return cleanText(el.dataset.service);
        if (el.dataset.slot) return `Partner ${el.dataset.slot}`; 
        
        const titleEl = el.querySelector('.cat-title, .advert-text, .partner-modal-title, .advert-detail-title, .ent-header-title span, h3, h2');
        if (titleEl) return cleanText(titleEl.textContent);

        if (el.getAttribute('aria-label')) {
            return cleanText(el.getAttribute('aria-label').replace('View details and services for ', ''));
        }

        return cleanText(el.textContent);
    }

    // --------------------------------------------------------
    // 3. STRUCTURAL CONTEXT DETECTION (Scroll/Modals)
    // --------------------------------------------------------
    function detectActiveContext() {
        // Highest-z-index visible hub modal
        const candidates = Object.keys(HUB_NAMES).map(function (id) {
            const el = document.getElementById(id);
            if (!el) return null;
            if (el.hidden) return null;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' ||
                parseFloat(cs.opacity) === 0) return null;
            const z = parseInt(cs.zIndex || '0', 10) || 0;
            return { id: id, z: z };
        }).filter(Boolean);

        if (candidates.length) {
            candidates.sort(function (a, b) { return b.z - a.z; });
            const best = candidates[0];
            return { id: best.id, name: HUB_NAMES[best.id] };
        }

        // Fallback: any visible section
        let bestSection = null, bestDistance = Infinity;
        Object.keys(SECTION_NAMES).forEach(function (id) {
            const el = document.getElementById(id);
            if (!el) return;
            const rect = el.getBoundingClientRect();
            if (rect.bottom < 0 || rect.top > window.innerHeight) return;
            const dist = Math.abs(rect.top);
            if (dist < bestDistance) {
                bestDistance = dist;
                bestSection = id;
            }
        });
        if (bestSection) {
            return { id: bestSection, name: SECTION_NAMES[bestSection] };
        }
        return null;
    }

    // --------------------------------------------------------
    // 4. INITIALIZATION
    // --------------------------------------------------------
    function init() {
        const fab     = document.getElementById('paymentFab');
        const overlay = document.getElementById('paymentFabModal');
        if (!fab || !overlay) {
            console.warn('[payment-fab] FAB or modal not in DOM');
            return;
        }

        const fabHubLabel  = document.getElementById('fabHubLabel');
        const contextChip  = document.getElementById('pfContextChip');
        const contextHubEl = document.getElementById('pfContextHub');

        let currentContext = { id: null, name: 'Zeroth Platform' };

        // --- Core Label Update Function ---
        function updateFabLabel(name, id = null) {
            if (!name) return;
            
            // Truncate very long names for the 20px height FAB
            if (name.length > 25) {
                name = name.substring(0, 22) + '...';
            }
            
            currentContext = { id: id, name: name };
            if (fabHubLabel) fabHubLabel.textContent = name;

            if (contextChip && contextHubEl) {
                contextChip.hidden = false;
                contextChip.classList.remove('pf-context-chip--default');
                contextHubEl.textContent = name;
            }
        }

        // --- Structural Scroll/Mutation Refresh ---
        function refreshStructuralContext() {
            const detected = detectActiveContext();
            if (detected) {
                updateFabLabel(detected.name, detected.id);
            } else {
                updateFabLabel('Zeroth Platform', null);
                if (contextChip) contextChip.classList.add('pf-context-chip--default');
            }
        }

        // --------------------------------------------------------
        // 5. POSITIONING (Footer & Chatbot)
        // --------------------------------------------------------
        const footer  = document.querySelector('.footer-bottom');
        const chatbot = document.getElementById('aiChatbotContainer') || document.querySelector('.ai-chatbot-container');
        let rafPending = false;

        function adjustFabPosition() {
            if (rafPending) return;
            rafPending = true;

            requestAnimationFrame(function () {
                rafPending = false;
                const vh         = window.innerHeight;
                const isMobile   = window.matchMedia('(max-width: 600px)').matches;
                const baseOffset = isMobile ? 16 : 24;
                const fabHeight  = fab.offsetHeight || 56;
                let extraBottom = 0;

                if (chatbot) {
                    const cr = chatbot.getBoundingClientRect();
                    if (cr.height > 0 && cr.top < vh) {
                        const overlap = vh - cr.top;
                        if (overlap > 20 && overlap < 180) {
                            extraBottom = Math.max(extraBottom, overlap + 12);
                        }
                    }
                }

                if (footer) {
                    const fr = footer.getBoundingClientRect();
                    if (fr.top < vh && fr.bottom > 0) {
                        const overlap = vh - fr.top;
                        extraBottom = Math.max(extraBottom, overlap + 16);
                    }
                }

                const maxExtra = vh - fabHeight - baseOffset - 40;
                if (extraBottom > maxExtra) {
                    extraBottom = Math.max(0, maxExtra);
                }

                fab.style.setProperty('bottom', 'calc(' + (baseOffset + extraBottom) + 'px + env(safe-area-inset-bottom, 0px))', 'important');
            });
        }

        // --------------------------------------------------------
        // 6. EVENT LISTENERS (Dynamic Label Extraction)
        // --------------------------------------------------------
        
        // A. Click Listener
        document.addEventListener('click', (e) => {
            const target = e.target.closest('[data-service], [data-action], .category-card-header, .service-item, .partner-slot, .advert-item, .advert-hub-card');
            if (target) {
                const action = target.getAttribute('data-action');
                if (action && (action.includes('close') || action.includes('logout') || action.includes('Login'))) return;
                const name = getExactName(target);
                if (name) updateFabLabel(name);
            }
        });

        // B. Hover Listener
        document.addEventListener('mouseover', (e) => {
            const target = e.target.closest('.category-card, .partner-slot, .advert-item');
            if (target) {
                const name = getExactName(target);
                if (name) updateFabLabel(name);
            }
        });

        // C. Scroll Listener
        window.addEventListener('scroll', function () {
            requestAnimationFrame(refreshStructuralContext);
            adjustFabPosition();
        }, { passive: true });
        window.addEventListener('resize', adjustFabPosition);

        // D. Mutation Observer (Modals & Windows opening)
        const observer = new MutationObserver(function (mutations) {
            let structuralChange = false;

            for (const m of mutations) {
                const el = m.target;
                if (m.type === 'attributes' && m.attributeName === 'hidden') {
                    
                    // If a known structural hub changed
                    if (el.id && HUB_NAMES[el.id]) {
                        structuralChange = true;
                    }
                    
                    // If a generic modal just opened
                    if (!el.hasAttribute('hidden') && (
                        el.classList.contains('modal') || 
                        el.id.includes('Modal') || 
                        el.classList.contains('overlay')
                    )) {
                        const modalTitle = el.querySelector('.modal-title, .ent-header-title span, .advert-detail-title, .partner-modal-title, h2, h3');
                        if (modalTitle) {
                            const name = cleanText(modalTitle.textContent);
                            if (name && name !== 'Payment' && name !== 'Login') {
                                updateFabLabel(name, el.id);
                                structuralChange = false; // We handled it specifically
                            }
                        }
                    }
                }
            }

            if (structuralChange) {
                requestAnimationFrame(refreshStructuralContext);
            }
        });

        observer.observe(document.body, {
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'hidden', 'style', 'aria-hidden']
        });

        // --------------------------------------------------------
        // 7. FAB MODAL OPEN/CLOSE LOGIC
        // --------------------------------------------------------
        function openModal() {
            refreshStructuralContext(); // Catch context right before opening
            overlay.hidden = false;
            void overlay.offsetWidth;
            overlay.classList.add('show');
            document.body.style.overflow = 'hidden';
        }
        function closeModal() {
            overlay.classList.remove('show');
            document.body.style.overflow = '';
            setTimeout(function () { overlay.hidden = true; }, 250);
        }

        fab.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            openModal();
        });

        const closeBtn = document.getElementById('pfCloseBtn');
        if (closeBtn) closeBtn.addEventListener('click', function (e) { e.preventDefault(); closeModal(); });
        overlay.addEventListener('click', function (e) { if (e.target === overlay) closeModal(); });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && overlay.classList.contains('show')) closeModal();
        });

        // --------------------------------------------------------
        // 8. FORM LOGIC (Unchanged)
        // --------------------------------------------------------
        const typeBtns      = overlay.querySelectorAll('.pf-type-btn');
        const typeHidden    = document.getElementById('pfType');
        const providerLabel = document.getElementById('pfProviderLabel');
        const submitBtn     = document.getElementById('pfSubmitBtn');

        typeBtns.forEach(function (btn) {
            btn.addEventListener('click', function () {
                typeBtns.forEach(function (b) { b.classList.remove('active'); });
                btn.classList.add('active');
                const type = btn.getAttribute('data-type');
                typeHidden.value = type;
                if (type === 'deposit') {
                    providerLabel.innerText = 'Deposit Via';
                    submitBtn.innerText = 'Proceed to Deposit';
                } else if (type === 'withdraw') {
                    providerLabel.innerText = 'Withdraw To';
                    submitBtn.innerText = 'Proceed to Withdraw';
                } else {
                    providerLabel.innerText = 'Payment Method';
                    submitBtn.innerText = 'Proceed to Pay';
                }
            });
        });

        function setupDropdown(dropdownId, triggerId, optionsId, displayId, hiddenId, callback) {
            const dropdown    = document.getElementById(dropdownId);
            const trigger     = document.getElementById(triggerId);
            const optionsList = document.getElementById(optionsId);
            const display     = document.getElementById(displayId);
            const hidden      = document.getElementById(hiddenId);

            if (!dropdown || !trigger || !optionsList) return;

            trigger.addEventListener('click', function (e) {
                e.stopPropagation();
                overlay.querySelectorAll('.pf-dropdown-options').forEach(function (el) {
                    if (el !== optionsList) el.classList.remove('show');
                });
                overlay.querySelectorAll('.pf-dropdown-trigger').forEach(function (el) {
                    if (el !== trigger) el.classList.remove('active');
                });
                optionsList.classList.toggle('show');
                trigger.classList.toggle('active');
            });

            document.addEventListener('click', function (e) {
                if (!dropdown.contains(e.target)) {
                    optionsList.classList.remove('show');
                    trigger.classList.remove('active');
                }
            });

            optionsList.querySelectorAll('.pf-dropdown-item').forEach(function (item) {
                item.addEventListener('click', function () {
                    const value = item.getAttribute('data-value');
                    const text  = item.querySelector('span').innerText;
                    const logo  = item.querySelector('.pf-logo-container');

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

                    optionsList.querySelectorAll('.pf-dropdown-item')
                        .forEach(function (i) { i.classList.remove('selected'); });
                    item.classList.add('selected');

                    optionsList.classList.remove('show');
                    trigger.classList.remove('active');

                    if (callback) callback();
                });
            });
        }

        setupDropdown('pfFromDropdown', 'pfFromTrigger', 'pfFromOptions', 'pfFromDisplay', 'pfFromValue', convertCurrency);
        setupDropdown('pfToDropdown', 'pfToTrigger', 'pfToOptions', 'pfToDisplay', 'pfToValue', convertCurrency);
        setupDropdown('pfProviderDropdown', 'pfProviderTrigger', 'pfProviderOptions', 'pfProviderDisplay', 'pfProviderValue', null);

        const amountInput = document.getElementById('pfAmount');
        const convertedEl = document.getElementById('pfConvertedResult');
        const rateEl      = document.getElementById('pfConversionRate');
        const fromValue   = document.getElementById('pfFromValue');
        const toValue     = document.getElementById('pfToValue');

        if (amountInput) amountInput.addEventListener('input', convertCurrency);

        async function convertCurrency() {
            if (!amountInput || !convertedEl || !rateEl || !fromValue || !toValue) return;
            
            const amount = parseFloat(amountInput.value);
            const from   = fromValue.value;
            const to     = toValue.value;

            if (!amount || amount <= 0) {
                convertedEl.innerText = '';
                rateEl.innerText = '';
                return;
            }
            if (from === to) {
                convertedEl.innerText = amount.toFixed(2) + ' ' + to;
                rateEl.innerText = '1:1 Exchange Rate';
                return;
            }
            convertedEl.innerText = 'Fetching rate...';
            try {
                const res  = await fetch('https://open.er-api.com/v6/latest/' + from);
                const data = await res.json();
                if (data.result === 'success') {
                    const rate = data.rates[to];
                    convertedEl.innerText = (amount * rate).toFixed(2) + ' ' + to;
                    rateEl.innerText = '1 ' + from + ' = ' + rate.toFixed(4) + ' ' + to;
                } else {
                    convertedEl.innerText = 'Error fetching rates.';
                    rateEl.innerText = '';
                }
            } catch (err) {
                console.error('API Error:', err);
                convertedEl.innerText = 'Network error.';
                rateEl.innerText = 'Could not load rates.';
            }
        }

        const form = document.getElementById('pfForm');
        if (form) {
            form.addEventListener('submit', function (e) {
                e.preventDefault();

                const type     = typeHidden ? typeHidden.value : 'payment';
                const amount   = amountInput ? amountInput.value : 0;
                const fromCurr = fromValue ? fromValue.value : 'ZMW';
                const method   = document.getElementById('pfProviderValue') ? document.getElementById('pfProviderValue').value : '';

                if (!method) {
                    alert('Please select a provider/method.');
                    return;
                }

                const convertedText = convertedEl ? convertedEl.innerText : '';
                const actionText    = type.charAt(0).toUpperCase() + type.slice(1);

                alert(
                    'Transaction Summary:\n\n' +
                    'Service: ' + currentContext.name + '\n' +
                    'Type: ' + actionText + '\n' +
                    'Amount: ' + amount + ' ' + fromCurr + '\n' +
                    'Converted to: ' + convertedText + '\n' +
                    'Provider: ' + method.toUpperCase() + '\n\n' +
                    'Redirecting to ' + actionText + ' gateway...'
                );

                document.dispatchEvent(new CustomEvent('zbs:fab-payment', {
                    detail: {
                        hub: currentContext.name,
                        hubId: currentContext.id,
                        type: type,
                        amount: parseFloat(amount) || 0,
                        currency: fromCurr,
                        provider: method
                    }
                }));

                closeModal();
            });
        }

        // Initial runs
        adjustFabPosition();
        refreshStructuralContext();
        console.info('[payment-fab] ready — fully integrated dynamic label + structural awareness');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();