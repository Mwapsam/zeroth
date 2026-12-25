/* ================================================================
   ZBS — Hub Responsive Behaviour  v1.1
   Load with <script defer src="js/hubs-responsive-extension.js"></script>
   ================================================================ */
(function () {
  'use strict';

  /* Full-screen modal roots — used for scroll-lock.
     (AI chatbot is excluded: it's a floating window on desktop.) */
  const MODAL_ROOTS = [
    '#entertainmentModal',
    '#entAddTvModal',
    '#advertHubModal',
    '#advertDetailModal',
    '#paymentGatewayModal',
    '#partnerModalOverlay',
    '#becomePartnerModalOverlay',
    '#loginModal',
    '#searchOverlay',
  ];

  /* 1. BODY SCROLL-LOCK ───────────────────────────────────────── */
  const root = document.documentElement;

  function anyModalOpen() {
    return MODAL_ROOTS.some(sel => {
      const el = document.querySelector(sel);
      return el && !el.hasAttribute('hidden') &&
             getComputedStyle(el).display !== 'none';
    });
  }

  function refreshScrollLock() {
    root.classList.toggle('zbs-scroll-locked', anyModalOpen());
  }

  /* 2. OBSERVE 'hidden' + 'class' + 'style' CHANGES ON MODALS ── */
  const mo = new MutationObserver(refreshScrollLock);
  function observeAll() {
    MODAL_ROOTS.forEach(sel => {
      document.querySelectorAll(sel).forEach(el => {
        mo.observe(el, {
          attributes: true,
          attributeFilter: ['hidden', 'class', 'style'],
        });
      });
    });
    refreshScrollLock();
  }
  document.addEventListener('DOMContentLoaded', observeAll);

  /* 3. KEEP ACTIVE TAB VISIBLE INSIDE SCROLLABLE TAB BARS ─────── */
  const TAB_BAR_SELECTOR =
    '.ent-tabs, .advert-hub-tabs, .pgw-method-tabs, .auth-mode-tabs';

  document.addEventListener('click', e => {
    const tab = e.target.closest(
      '.ent-tab, .advert-hub-tab, .pgw-method-tab, .auth-mode-tab'
    );
    if (!tab) return;
    const bar = tab.closest(TAB_BAR_SELECTOR);
    if (!bar) return;
    requestAnimationFrame(() => {
      tab.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    });
  }, { passive: true });

  /* 4. ESC KEY CLOSES TOP-MOST MODAL (mobile keyboard users) ──── */
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = MODAL_ROOTS
      .map(sel => document.querySelector(sel))
      .filter(el => el && !el.hasAttribute('hidden'));
    const top = open[open.length - 1];
    if (!top) return;
    // Try the standard close button first; fall back to hiding.
    const closeBtn = top.querySelector(
      '[data-action*="close" i], .window-close-btn, .close-modal, .close-chat, .advert-detail-close'
    );
    if (closeBtn) { closeBtn.click(); }
    else { top.setAttribute('hidden', ''); refreshScrollLock(); }
  });

  /* 5. iOS visual-viewport quirk: when the on-screen keyboard opens,
        scroll the focused input into view inside its dialog. */
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      const el = document.activeElement;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
        setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
      }
    }, { passive: true });
  }
  /* 6. RESET PARTNER-MODAL SCROLL WHEN REOPENING A DIFFERENT CARD ── */
document.addEventListener('click', e => {
  if (!e.target.closest('[data-slot]')) return;
  requestAnimationFrame(() => {
    document.querySelectorAll(
      '#partnerModal .partner-modal-body, #partnerApplyForm, #becomePartnerForm'
    ).forEach(el => { if (el) el.scrollTop = 0; });
  });
}, { passive: true });
})();