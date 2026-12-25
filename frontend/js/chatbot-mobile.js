/* ============================================================================
   ZBS AI CHATBOT — Mobile/Tablet Extension
   Enhances the existing #aiChatModal on small screens (≤ 900px).
   ============================================================================ */
(function () {
  'use strict';

  const BREAKPOINT = 900;
  const isTouch = () => window.matchMedia(`(max-width: ${BREAKPOINT}px)`).matches;

  const $ = (sel) => document.querySelector(sel);
  const modal = () => $('#aiChatModal');
  const container = () => $('#aiChatbotContainer');

  /* ---------- State ---------- */
  let open = false;
  let dragStartY = 0;
  let dragCurrentY = 0;
  let dragging = false;

  /* ---------- Full-screen sheet class ---------- */
  function applyResponsiveMode() {
    const m = modal();
    if (!m) return;
    if (isTouch()) {
      m.classList.add('chat-mobile');
    } else {
      m.classList.remove('chat-mobile');
    }
  }

  /* ---------- Open / Close ---------- */
  function openChat() {
    const m = modal();
    if (!m) return;
    m.hidden = false;
    requestAnimationFrame(() => {
      m.classList.add('is-open');
      m.setAttribute('aria-hidden', 'false');
    });
    document.body.classList.add('chat-lock');
    open = true;
    scrollToBottom();
    setTimeout(() => {
      const input = $('#chatInput');
      if (input && !isTouch()) input.focus();
    }, 200);
  }

  function closeChat() {
    const m = modal();
    if (!m) return;
    m.classList.remove('is-open');
    m.setAttribute('aria-hidden', 'true');
    setTimeout(() => {
      m.hidden = true;
      document.body.classList.remove('chat-lock');
      open = false;
    }, 260);
  }

  function toggleChat() {
    open ? closeChat() : openChat();
  }

  /* ---------- Auto-scroll messages ---------- */
  function scrollToBottom() {
    const box = $('#chatMessages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  /* Observe message additions */
  function observeMessages() {
    const box = $('#chatMessages');
    if (!box) return;
    const mo = new MutationObserver(() => {
      if (open) scrollToBottom();
    });
    mo.observe(box, { childList: true, subtree: true });
  }

  /* ---------- Swipe-to-dismiss (mobile) ---------- */
  function enableSwipeDismiss() {
    const m = modal();
    if (!m) return;

    const header = m.querySelector('.chat-header');
    if (!header) return;

    header.addEventListener('touchstart', (e) => {
      if (!isTouch()) return;
      dragging = true;
      dragStartY = e.touches[0].clientY;
      dragCurrentY = dragStartY;
      m.classList.add('chat-dragging');
    }, { passive: true });

    header.addEventListener('touchmove', (e) => {
      if (!dragging) return;
      dragCurrentY = e.touches[0].clientY;
      const delta = Math.max(0, dragCurrentY - dragStartY);
      m.style.transform = `translateY(${delta}px)`;
      const sheet = m.querySelector('.chat-sheet') || m;
      if (sheet) sheet.style.transform = `translateY(${delta}px)`;
    }, { passive: true });

    header.addEventListener('touchend', () => {
      if (!dragging) return;
      dragging = false;
      const delta = dragCurrentY - dragStartY;
      m.classList.remove('chat-dragging');
      m.style.transform = '';
      const sheet = m.querySelector('.chat-sheet') || m;
      if (sheet) sheet.style.transform = '';
      if (delta > 110) closeChat();
    });
  }

  /* ---------- Delegate all existing chat actions ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const action = t.dataset.action;

    if (action === 'toggleAIChat') {
      e.preventDefault();
      toggleChat();
    }
    if (action === 'closeAIChat') {
      e.preventDefault();
      closeChat();
    }
    if (action === 'sendAIMessage') {
      // existing handler may also run — let it, just scroll
      setTimeout(scrollToBottom, 50);
    }
  });

  /* ---------- Suggestions: tap on mobile ---------- */
  document.addEventListener('click', (e) => {
    const s = e.target.closest('.ai-suggestions .suggestion');
    if (!s) return;
    const input = $('#chatInput');
    const msg = s.dataset.msg || s.textContent.trim();
    if (input && !input.value) {
      input.value = msg;
    }
    // Existing handler sends the message — we just ensure input is populated
    setTimeout(() => {
      if (input && input.value === msg) {
        const send = document.querySelector('[data-action="sendAIMessage"]');
        if (send && !send.dataset._zbsHandled) {
          // trigger native send if the app hasn't
          const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
          input.dispatchEvent(ev);
        }
      }
    }, 60);
  });

  /* ---------- Keyboard: ESC + Enter ---------- */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) { closeChat(); return; }
    if (e.key === 'Enter' && e.target?.id === 'chatInput') {
      const send = document.querySelector('[data-action="sendAIMessage"]');
      if (send) send.click();
    }
  });

  /* ---------- Reposition FAB above mobile keyboards ---------- */
  function handleViewport() {
    const vv = window.visualViewport;
    if (!vv) return;
    const fab = container();
    if (!fab) return;
    if (isTouch() && open) {
      // Keep FAB out of the way while chat is open
      fab.style.opacity = '0';
      fab.style.pointerEvents = 'none';
    } else {
      fab.style.opacity = '';
      fab.style.pointerEvents = '';
    }
  }

  /* ---------- Init ---------- */
  function init() {
    applyResponsiveMode();
    observeMessages();
    enableSwipeDismiss();
    handleViewport();

    window.addEventListener('resize', () => {
      applyResponsiveMode();
      handleViewport();
    });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleViewport);
    }

    // Expose API
    window.ZBSChat = { open: openChat, close: closeChat, toggle: toggleChat, isOpen: () => open };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();