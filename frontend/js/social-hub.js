/* ================================================================
   SOCIAL MEDIA HUB — Real user-to-user messaging
   ----------------------------------------------------------------
   - Real conversations from /api/messages
   - Live delivery via Socket.IO
   - Image / file / audio / video / location attachments
   - Read receipts and unread counters
   - Draggable + resizable panel (desktop), full-bleed (mobile)
   ================================================================ */
(function () {
  'use strict';

  if (window.__ZBS_SOCIAL_HUB__) return;
  window.__ZBS_SOCIAL_HUB__ = true;

  /* ---------------- CONFIG ---------------- */
  const API_BASE = (function () {
    const meta = document.querySelector('meta[name="api-base"]');
    if (meta && meta.content) return meta.content.replace(/\/+$/, '');
    if (window.ZBS_API_BASE) return String(window.ZBS_API_BASE).replace(/\/+$/, '');
    return (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
      ? 'http://localhost:5000/api'
      : 'https://api.zeroth.co.zm/api';
  })();

  const SOCKET_BASE = API_BASE.replace(/\/api$/, '');
  const TOKEN_KEY = 'zbs_jwt';
  const USER_KEY  = 'zbs_user';

  /* ---------------- DOM HELPERS ---------------- */
  const $  = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2)
    .map(w => w[0]).join('').toUpperCase() || '?';

  const fmtBytes = (b) => !b ? '0 B'
    : b < 1024 ? b + ' B'
    : b < 1048576 ? (b / 1024).toFixed(1) + ' KB'
    : (b / 1048576).toFixed(1) + ' MB';

  const fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const fmtRelTime = (ts) => {
    const s = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    if (s < 604800) return Math.floor(s / 86400) + 'd';
    return new Date(ts).toLocaleDateString();
  };

  /* ---------------- TOKEN ---------------- */
  function token() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
  function currentUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); }
    catch { return null; }
  }
  function authHeaders(extra = {}) {
    const t = token();
    return t ? { ...extra, Authorization: 'Bearer ' + t } : extra;
  }

  async function apiFetch(path, opts = {}) {
    const res = await fetch(API_BASE + path, {
      ...opts,
      headers: authHeaders(opts.headers || {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
    return data;
  }

  /* ---------------- TOAST ---------------- */
  function toast(msg, type = '') {
    const wrap = $('#shubToastWrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'shub-toast ' + type;
    el.innerHTML = `<span class="shub-tdot"></span><span>${esc(msg)}</span>`;
    wrap.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 320);
    }, 2600);
  }

  /* ---------------- STATE ---------------- */
  const state = {
    open: false,
    tab: 'inbox',
    activeOtherId: null,
    activeOther: null,
    conversations: [],
    messages: [],
    unread: 0,
    socket: null,
    attachments: [],
    uploading: 0,
    search: '',
    locationWatchId: null,
    locationTimeoutId: null
  };

  /* ---------------- SOCKET.IO ---------------- */
  function connectSocket() {
    if (!window.io || !token()) return;
    if (state.socket && state.socket.connected) return;

    state.socket = window.io(SOCKET_BASE, {
      auth: { token: token() },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000
    });

    state.socket.on('connect', () => console.log('🔌 Social Hub socket connected'));

    state.socket.on('message:new', (msg) => {
      const otherId = msg.from?.id || msg.from?._id || msg.from;
      const meId = currentUser()?.id;

      if (String(otherId) !== String(state.activeOtherId)) {
        if (String(msg.from?.id || msg.from?._id) !== String(meId)) {
          toast(`💬 New message from ${msg.from?.name || 'someone'}`);
        }
      } else {
        state.messages.push(msg);
        renderThread();
        if (String(msg.to?.id || msg.to?._id) === String(meId)) {
          apiFetch(`/messages/${msg.id || msg._id}/read`, { method: 'POST' }).catch(() => {});
        }
      }
      refreshConversations();
    });

    state.socket.on('message:read', ({ messageId }) => {
      const m = state.messages.find(x => String(x.id || x._id) === String(messageId));
      if (m) { m.isRead = true; renderThread(); }
    });

    state.socket.on('disconnect', () => console.log('🔌 Social Hub socket disconnected'));
  }

  /* ================================================================
     RENDER — META
     ================================================================ */
  function renderMeta() {
    const sub = $('#shubSubtitle');
    if (sub) {
      sub.textContent = state.activeOther
        ? `Chat with ${state.activeOther.name}`
        : `${state.conversations.length} conversation${state.conversations.length === 1 ? '' : 's'} · ${state.unread} unread`;
    }
    const pill = $('#shubInboxPill');
    if (pill) {
      pill.textContent = state.unread;
      pill.style.display = state.unread ? '' : 'none';
    }
    const badge = $('#shubFabBadge');
    if (badge) {
      badge.textContent = state.unread > 99 ? '99+' : state.unread;
      badge.classList.toggle('show', state.unread > 0);
    }
  }

  /* ================================================================
     RENDER — CONVERSATIONS LIST
     ================================================================ */
  async function refreshConversations() {
    if (!token()) return;
    try {
      const r = await apiFetch('/messages/conversations');
      state.conversations = r.conversations || [];
      state.unread = state.conversations.reduce((s, c) => s + (c.unread || 0), 0);
      renderInbox();
      renderMeta();
    } catch (e) {
      console.warn('[SocialHub] refresh conversations failed:', e.message);
    }
  }

  function renderInbox() {
    const list = $('#shubMsgList');
    if (!list) return;

    if (!state.conversations.length) {
      list.innerHTML = `
        <div class="shub-empty">
          <div class="shub-big">💬</div>
          <p>No conversations yet.</p>
          <small>Click "New chat" above to start one.</small>
        </div>`;
      return;
    }

    list.innerHTML = `
      <div class="shub-inbox-actions">
        <button class="shub-btn primary" id="shubNewChatBtn">＋ New chat</button>
        <button class="shub-btn" id="shubMarkAllReadBtn">Mark all read</button>
      </div>
      <div class="shub-inbox-rows">
        ${state.conversations.map(c => {
          const other = c.other || {};
          const last  = c.lastMessage || {};
          const preview = (last.text || (last.attachments && last.attachments.length ? '📎 Attachment' : '—')).slice(0, 80);
          const time = last.createdAt ? fmtRelTime(last.createdAt) : '';

          return `
            <article class="shub-msg ${c.unread ? 'unread' : ''}" data-shub-other="${esc(other.id)}">
              <div class="shub-msg-main">
                <div class="shub-msg-top">
                  <span class="shub-avatar">${esc(initials(other.name))}</span>
                  <div class="shub-who">
                    <b>${esc(other.name || 'Unknown')}</b>
                    <span>${esc(other.email || '')}</span>
                  </div>
                  <span class="shub-time">${esc(time)}</span>
                </div>
                <p class="shub-text">${esc(preview)}</p>
                ${c.unread > 0 ? `<span class="shub-unread-pill">${c.unread}</span>` : ''}
              </div>
            </article>`;
        }).join('')}
      </div>
    `;

    $$('.shub-msg[data-shub-other]').forEach(el => {
      el.addEventListener('click', () => openConversation(el.dataset.shubOther));
    });
    const newBtn = $('#shubNewChatBtn');
    if (newBtn) newBtn.addEventListener('click', openNewChatModal);
    const markBtn = $('#shubMarkAllReadBtn');
    if (markBtn) markBtn.addEventListener('click', () => {
      apiFetch('/messages/mark-all-read', { method: 'POST' })
        .then(refreshConversations)
        .catch(e => toast(e.message, 'err'));
    });
  }

  /* ================================================================
     RENDER — OPEN THREAD
     ================================================================ */
  async function openConversation(otherId) {
    if (!otherId) return;
    stopLocationWatch();
    state.activeOtherId = otherId;
    state.messages = [];
    state.attachments = [];

    try {
      const r = await apiFetch(`/messages/${otherId}`);
      state.activeOther = r.other;
      state.messages = r.messages || [];
      renderThread();
      renderMeta();
      refreshConversations();
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  function backToInbox() {
    stopLocationWatch();
    state.activeOtherId = null;
    state.activeOther = null;
    state.messages = [];
    state.attachments = [];
    renderInbox();
    renderMeta();
  }

  function renderThread() {
    const list = $('#shubMsgList');
    if (!list) return;

    if (!state.activeOtherId) { renderInbox(); return; }

    const meId = String(currentUser()?.id || '');

    list.innerHTML = `
      <div class="shub-thread-head">
        <button class="shub-back-btn" id="shubBackBtn">← Inbox</button>
        <strong>${esc(state.activeOther?.name || '')}</strong>
        <span class="shub-thread-status" id="shubThreadStatus">${state.activeOther?.lastLoginAt ? 'online recently' : ''}</span>
      </div>

      <div class="shub-thread" id="shubThread">
        ${state.messages.length === 0 ? `
          <div class="shub-empty">
            <div class="shub-big">👋</div>
            <p>Say hello to ${esc(state.activeOther?.name || 'them')}.</p>
          </div>` : ''}
        ${state.messages.map(m => {
          const fromId = String(m.from?.id || m.from?._id || m.from || '');
          const mine = fromId === meId;
          const atts = (m.attachments || []).map(a => {
            if (a.kind === 'image') {
              return `<a href="${esc(a.url)}" target="_blank" rel="noopener"><img class="shub-att-img" src="${esc(a.url)}" alt=""></a>`;
            }
            if (a.kind === 'location') {
              const lat = Number(a.meta?.lat);
              const lng = Number(a.meta?.lng);
              if (Number.isFinite(lat) && Number.isFinite(lng)) {
                const mapUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
                const accuracy = Number(a.meta?.accuracy);
                return `<a class="shub-att-location" href="${esc(mapUrl)}" target="_blank" rel="noopener">
                  <span class="shub-att-location-icon">📍</span>
                  <span>
                    <b>${a.meta?.live === false ? 'Shared location' : 'Live location'}</b>
                    <small>${lat.toFixed(6)}, ${lng.toFixed(6)}${Number.isFinite(accuracy) ? ` · ±${Math.round(accuracy)} m` : ''}</small>
                  </span>
                </a>`;
              }
            }
            if (a.kind === 'audio' || a.kind === 'video') {
              const tag = a.kind === 'audio' ? 'audio' : 'video';
              return `<${tag} class="shub-att-${tag}" src="${esc(a.url)}" controls></${tag}>`;
            }
            return `<a class="shub-att-file" href="${esc(a.url)}" target="_blank" rel="noopener">
              📎 ${esc(a.name || 'File')} <small>(${fmtBytes(a.size)})</small>
            </a>`;
          }).join('');

          return `
            <div class="shub-message ${mine ? 'mine' : 'theirs'}" data-msg-id="${esc(m.id || m._id || '')}">
              ${m.text ? `<div class="shub-message-bubble">${esc(m.text)}</div>` : ''}
              ${atts ? `<div class="shub-message-atts">${atts}</div>` : ''}
              <div class="shub-message-time">
                ${esc(fmtTime(m.createdAt))}
                ${mine && m.isRead ? ' ✓✓' : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    const back = $('#shubBackBtn');
    if (back) back.addEventListener('click', backToInbox);

    renderComposer();

    const threadEl = $('#shubThread');
    if (threadEl) setTimeout(() => { threadEl.scrollTop = threadEl.scrollHeight; }, 40);
  }

  /* ================================================================
     COMPOSER
     ================================================================ */
  function renderComposer() {
    const targetsRow = $('.shub-targets-row');
    if (targetsRow) targetsRow.style.display = state.activeOtherId ? '' : 'none';

    const targets = $('#shubTargetChips');
    if (targets) {
      if (state.activeOtherId) {
        targets.innerHTML = `<span class="shub-target-static">To: <b>${esc(state.activeOther?.name || '')}</b></span>`;
      } else {
        targets.innerHTML = '<span class="shub-no-target">Select a conversation to reply</span>';
      }
    }

    const attRow = $('#shubAttachRow');
    if (attRow) {
      attRow.innerHTML = state.attachments.map((a, i) => `
        <div class="shub-attach">
          ${a.kind === 'image'
            ? `<img class="shub-attach-thumb" src="${esc(a.url)}" alt="">`
            : `<span class="shub-attach-ico">${a.kind === 'audio' ? '🎵' : a.kind === 'video' ? '🎬' : a.kind === 'location' ? '📍' : '📎'}</span>`}
          <div class="shub-attach-meta">
            <b>${esc(a.name || (a.kind === 'location' ? 'Live location' : 'Attachment'))}</b>
            <small>${a.kind === 'location'
              ? `${Number(a.meta?.lat).toFixed(6)}, ${Number(a.meta?.lng).toFixed(6)}`
              : fmtBytes(a.size)}</small>
          </div>
          <button class="shub-attach-x" data-shub-att="${i}" title="Remove">✕</button>
        </div>
      `).join('');
    }

    const ta = $('#shubComposerInput');
    const sendBtn = $('#shubSendBtn');
    if (ta && sendBtn) {
      const empty = !ta.value.trim() && !state.attachments.length;
      sendBtn.disabled = empty || !state.activeOtherId;
    }
  }

  /* ================================================================
     SEND MESSAGE
     ================================================================ */
  async function sendMessage() {
    if (!state.activeOtherId) { toast('Open a conversation first', 'err'); return; }
    const ta = $('#shubComposerInput');
    if (!ta) return;

    const text = ta.value.trim();
    if (!text && !state.attachments.length) return;

    const sendBtn = $('#shubSendBtn');
    if (sendBtn) { sendBtn.disabled = true; sendBtn.classList.add('sending'); }

    try {
      stopLocationWatch();
      const attachments = state.attachments.map(a => a.kind === 'location'
        ? { ...a, meta: { ...a.meta, live: false } }
        : a);
      await apiFetch(`/messages/${state.activeOtherId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, attachments })
      });

      ta.value = '';
      ta.style.height = 'auto';
      state.attachments = [];

      const r = await apiFetch(`/messages/${state.activeOtherId}`);
      state.messages = r.messages;
      renderThread();
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      if (sendBtn) { sendBtn.disabled = false; sendBtn.classList.remove('sending'); }
      renderComposer();
    }
  }

  /* ================================================================
     FILE UPLOAD
     ================================================================ */
  async function uploadFile(file) {
    if (!state.activeOtherId) {
      toast('Open a conversation first', 'err');
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      toast('File too large (max 100 MB)', 'err');
      return;
    }

    state.uploading++;
    renderUploadProgress();

    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${API_BASE}/messages/upload`, {
        method: 'POST',
        headers: authHeaders(),
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Upload failed');

      state.attachments.push(data.attachment);
      renderComposer();
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      state.uploading = Math.max(0, state.uploading - 1);
      renderUploadProgress();
    }
  }

  function renderUploadProgress() {
    let el = document.getElementById('shubUploadProgress');
    if (state.uploading === 0) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'shubUploadProgress';
      el.className = 'shub-uploading';
      el.innerHTML = '<span class="shub-spinner"></span> Uploading…';
      $('#shubAttachRow')?.after(el);
    }
  }

  /* ================================================================
     NEW CHAT MODAL
     ================================================================ */
  function openNewChatModal() {
    const wrap = $('#shubModalWrap');
    if (!wrap) return;

    wrap.innerHTML = `
      <div class="shub-modal">
        <h3>New chat</h3>
        <label>Search users by name or email
          <input id="shubUserSearch" placeholder="Type to search…" autocomplete="off">
        </label>
        <div id="shubUserResults" class="shub-user-results">
          <div class="shub-empty small">
            <small>Type at least 2 characters</small>
          </div>
        </div>
        <div class="shub-modal-actions">
          <button type="button" class="shub-btn" id="shubNewChatCancel">Cancel</button>
        </div>
      </div>`;
    wrap.classList.add('on');

    const input = document.getElementById('shubUserSearch');
    const results = document.getElementById('shubUserResults');
    const cancel = document.getElementById('shubNewChatCancel');
    cancel.addEventListener('click', () => {
      wrap.classList.remove('on');
      wrap.innerHTML = '';
    });

    let timer = null;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) {
        results.innerHTML = '<div class="shub-empty small"><small>Type at least 2 characters</small></div>';
        return;
      }
      timer = setTimeout(async () => {
        try {
          const r = await apiFetch('/users/search?q=' + encodeURIComponent(q));
          const users = (r.users || []).filter(u => String(u.id) !== String(currentUser()?.id));
          if (!users.length) {
            results.innerHTML = '<div class="shub-empty small"><small>No users found</small></div>';
            return;
          }
          results.innerHTML = users.map(u => `
            <button type="button" class="shub-user-row" data-user-id="${esc(u.id)}">
              <span class="shub-avatar">${esc(initials(u.name))}</span>
              <span class="shub-user-info">
                <b>${esc(u.name)}</b>
                <small>${esc(u.email)}</small>
              </span>
            </button>
          `).join('');
          results.querySelectorAll('[data-user-id]').forEach(btn => {
            btn.addEventListener('click', () => {
              wrap.classList.remove('on');
              wrap.innerHTML = '';
              openConversation(btn.dataset.userId);
            });
          });
        } catch (e) {
          results.innerHTML = `<div class="shub-empty small"><small>${esc(e.message)}</small></div>`;
        }
      }, 250);
    });

    setTimeout(() => input.focus(), 80);
  }

  /* ================================================================
     PANEL OPEN / CLOSE
     ================================================================ */
  function setOpen(v) {
    state.open = v;
    const panel = $('#shubPanel');
    const fab = $('#shubFab');
    if (panel) {
      panel.classList.toggle('open', v);
      panel.setAttribute('aria-hidden', String(!v));
    }
    if (fab) {
      fab.classList.toggle('open', v);
      fab.setAttribute('aria-expanded', String(v));
    }
    if (v) {
      if (!token()) {
        const body = $('#shubBody');
        if (body) body.innerHTML = `
          <div class="shub-empty">
            <div class="shub-big">🔒</div>
            <p>Please login to use messaging.</p>
            <button class="shub-btn primary" id="shubLoginFromHub">Login</button>
          </div>`;
        const btn = document.getElementById('shubLoginFromHub');
        if (btn) btn.addEventListener('click', () => {
          if (typeof window.openLoginModal === 'function') window.openLoginModal();
        });
        return;
      }
      connectSocket();
      if (state.activeOtherId) {
        openConversation(state.activeOtherId);
      } else {
        refreshConversations();
        renderInbox();
        renderComposer();
      }
    }
  }

  /* ================================================================
     EVENT BINDING
     ================================================================ */
  function bindEvents() {
    const fab = $('#shubFab');
    if (fab) fab.addEventListener('click', () => setOpen(!state.open));

    const closeBtn = $('#shubCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', () => setOpen(false));

    $$('.shub-tabs button').forEach(btn => {
      btn.addEventListener('click', () => {
        state.tab = btn.dataset.shubTab;
        $$('.shub-tabs button').forEach(b => b.classList.toggle('active', b === btn));
        $$('.shub-view').forEach(v =>
          v.classList.toggle('active', v.id === 'shub-view-' + state.tab));
        const body = $('#shubBody');
        if (body) body.scrollTop = 0;

        if (state.tab === 'accounts') {
          renderAccountsTab();
        } else {
          if (state.activeOtherId) renderThread(); else renderInbox();
        }
      });
    });

    const ta = $('#shubComposerInput');
    if (ta) {
      ta.addEventListener('input', () => {
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 118) + 'px';
        const cc = $('#shubCharcount');
        if (cc) cc.textContent = ta.value.length;
        renderComposer();
      });
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendMessage();
        }
      });
      ta.addEventListener('paste', (e) => {
        const items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        for (const it of items) {
          if (it.type.startsWith('image/')) {
            const f = it.getAsFile();
            if (f) uploadFile(f);
          }
        }
      });
    }

    const sendBtn = $('#shubSendBtn');
    if (sendBtn) sendBtn.addEventListener('click', sendMessage);

    const attRow = $('#shubAttachRow');
    if (attRow) {
      attRow.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-shub-att]');
        if (!btn) return;
        const removed = state.attachments[Number(btn.dataset.shubAtt)];
        state.attachments.splice(Number(btn.dataset.shubAtt), 1);
        if (removed?.kind === 'location') stopLocationWatch();
        renderComposer();
      });
    }

    const composer = $('#shubComposer');
    if (composer) {
      ['dragover', 'drop'].forEach(ev => {
        composer.addEventListener(ev, (e) => {
          e.preventDefault();
          if (ev === 'drop') {
            const files = e.dataTransfer && e.dataTransfer.files;
            Array.from(files || []).forEach(uploadFile);
          }
        });
      });
    }

    const fileInput = $('#shubFileInput');
    if (fileInput) {
      fileInput.addEventListener('change', (e) => {
        Array.from(e.target.files || []).forEach(uploadFile);
        e.target.value = '';
      });
    }

    if (composer) {
      composer.addEventListener('click', (e) => {
        const tool = e.target.closest('[data-shub-tool]');
        if (!tool) return;
        const kind = tool.dataset.shubTool;

        if (kind === 'file') {
          fileInput?.click();
        } else if (kind === 'camera') {
          fileInput?.click();
        } else if (kind === 'mic') {
          startVoiceRecorder();
        } else if (kind === 'emoji') {
          toggleEmoji();
        } else if (kind === 'location') {
          startLiveLocation();
        } else if (kind === 'gif') {
          fileInput?.click();
        } else {
          toast('This tool is coming soon', 'err');
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.open) setOpen(false);
    });

    document.addEventListener('click', (e) => {
      if (!state.open) return;
      if (window.innerWidth < 600) return;
      if (e.target.closest('#shubPanel') ||
          e.target.closest('#shubFab') ||
          e.target.closest('.shub-modal-wrap')) return;
      setOpen(false);
    });

    document.addEventListener('zbs:login', () => {
      if (state.open) connectSocket();
      refreshConversations();
    });
  }

  /* ================================================================
     LIVE LOCATION
     ================================================================ */
  function stopLocationWatch() {
    if (state.locationWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(state.locationWatchId);
    }
    if (state.locationTimeoutId !== null) {
      clearTimeout(state.locationTimeoutId);
    }
    state.locationWatchId = null;
    state.locationTimeoutId = null;
  }

  function startLiveLocation() {
    if (!state.activeOtherId) {
      toast('Open a conversation first', 'err');
      return;
    }
    if (!navigator.geolocation) {
      toast('Live location is not supported by this browser', 'err');
      return;
    }
    if (state.locationWatchId !== null) {
      stopLocationWatch();
      toast('Live location tracking stopped', 'info');
      return;
    }

    let firstFix = true;
    state.locationWatchId = navigator.geolocation.watchPosition(
      (position) => {
        const lat = Number(position.coords.latitude);
        const lng = Number(position.coords.longitude);
        const accuracy = Number(position.coords.accuracy);

        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        const attachment = {
          kind: 'location',
          url: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}`,
          name: 'Live location',
          mime: 'geo/location',
          size: 0,
          meta: {
            lat, lng, accuracy,
            updatedAt: new Date(position.timestamp || Date.now()).toISOString(),
            live: true
          }
        };

        const existing = state.attachments.findIndex(a => a.kind === 'location');
        if (existing >= 0) state.attachments.splice(existing, 1, attachment);
        else state.attachments.push(attachment);

        renderComposer();
        if (firstFix) {
          firstFix = false;
          toast('Live location ready to send', 'success');
        }
      },
      (error) => {
        stopLocationWatch();
        const messages = {
          1: 'Location permission was denied',
          2: 'Your location is unavailable',
          3: 'Location request timed out'
        };
        toast(messages[error.code] || 'Could not get your location', 'err');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );

    state.locationTimeoutId = setTimeout(() => {
      stopLocationWatch();
      toast('Live location tracking stopped after 30 minutes', 'info');
      renderComposer();
    }, 30 * 60 * 1000);

    toast('Requesting live location...', 'info');
  }

  /* ================================================================
     VOICE RECORDER
     ================================================================ */
  let voiceRecorder = null;
  let voiceChunks = [];
  let voiceStart = 0;
  let voiceTimer = null;

  async function startVoiceRecorder() {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('Microphone not supported', 'err');
      return;
    }
    if (voiceRecorder && voiceRecorder.state === 'recording') {
      voiceRecorder.stop();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      voiceRecorder = rec;
      voiceChunks = [];
      voiceStart = Date.now();

      rec.ondataavailable = (e) => { if (e.data.size) voiceChunks.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        clearInterval(voiceTimer);
        $('#shubRecStrip')?.classList.remove('on');
        const blob = new Blob(voiceChunks, { type: mime || 'audio/webm' });
        const file = new File([blob], `voice-${Date.now()}.webm`, { type: mime || 'audio/webm' });
        await uploadFile(file);
      };

      rec.start();
      $('#shubRecStrip')?.classList.add('on');
      const label = $('#shubRecLabel');
      voiceTimer = setInterval(() => {
        const sec = Math.floor((Date.now() - voiceStart) / 1000);
        if (label) label.textContent = `Recording… ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      }, 250);
    } catch (err) {
      toast('Microphone access denied', 'err');
    }
  }

  function stopVoiceRecorder() {
    if (voiceRecorder && voiceRecorder.state === 'recording') voiceRecorder.stop();
  }

  /* ================================================================
     EMOJI POPOVER
     ================================================================ */
  const EMOJIS = ['😀','😁','😂','🤣','😊','😍','😎','🤩','🥳','😇','🙃','😉','🤝','👍','👏','🙌',
    '🔥','✨','💡','🚀','🎉','🎯','💜','❤️','🧡','💙','✅','⚡','📈','📌','💬','📎',
    '🎤','📷','📍','🗓️','⏰','🌟','😅','🤔','🙏','💪','👀','🫶','🥂','🍀'];

  function toggleEmoji() {
    const pop = $('#shubEmojiPop');
    if (!pop) return;
    if (!pop.classList.contains('on')) {
      pop.innerHTML = EMOJIS.map(e => `<button type="button">${e}</button>`).join('');
      pop.classList.add('on');
      pop.addEventListener('click', (ev) => {
        const b = ev.target.closest('button');
        if (!b) return;
        const ta = $('#shubComposerInput');
        if (!ta) return;
        const s = ta.selectionStart, en = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + b.textContent + ta.value.slice(en);
        ta.selectionStart = ta.selectionEnd = s + b.textContent.length;
        ta.focus();
        renderComposer();
      }, { once: true });
    } else {
      pop.classList.remove('on');
    }
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#shubEmojiPop') &&
        !e.target.closest('[data-shub-tool="emoji"]')) {
      $('#shubEmojiPop')?.classList.remove('on');
    }
  });

  /* ================================================================
     ACCOUNTS TAB
     ================================================================ */
  function renderAccountsTab() {
    const box = $('#shubAccList');
    if (!box) return;

    const me = currentUser();
    if (!me) {
      box.innerHTML = '<div class="shub-empty small"><small>Login required</small></div>';
      return;
    }

    box.innerHTML = `
      <div class="shub-acc">
        <span class="shub-avatar">${esc(initials(me.name))}</span>
        <div class="shub-acc-info">
          <b>${esc(me.name)}</b>
          <span>${esc(me.email)}</span>
          <div class="shub-acc-live"><i></i>Signed in</div>
        </div>
      </div>
      <p class="shub-hint" style="font-size:12px;color:#8b95ad;padding:12px 8px;line-height:1.6">
        Your account is signed in. Use "New chat" in the Inbox tab to start a conversation with any other user.
      </p>
    `;
  }

  /* ================================================================
     DRAG + RESIZE — hardened (all screens, all states)
     ================================================================ */
  function initDragResize() {
    if (window.__ZBS_SHUB_DRAG__) return;
    window.__ZBS_SHUB_DRAG__ = true;

    const PANEL_ID = 'shubPanel';
    const MIN_W = 320, MIN_H = 420;
    const MOBILE_BP = 600; /* matches social-hub.css */
    const RESIZE_DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

    const panel = document.getElementById(PANEL_ID);
    if (!panel) {
      console.warn('[SocialHub] #shubPanel not found — drag disabled');
      return;
    }

    panel.style.position = 'fixed';

    /* ---- Create resize handles if missing ---- */
    RESIZE_DIRS.forEach(dir => {
      if (!panel.querySelector(`.shub-resize-${dir}`)) {
        const h = document.createElement('div');
        h.className = `shub-resize-handle shub-resize-${dir}`;
        h.dataset.dir = dir;
        panel.appendChild(h);
      }
    });

    /* ---- Find drag handle (robust selector fallback) ---- */
    const handle =
      panel.querySelector('.shub-head') ||
      panel.querySelector('.shub-header') ||
      panel.querySelector('header');
    if (!handle) {
      console.warn('[SocialHub] drag handle (.shub-head) not found — drag disabled');
      return;
    }
    handle.style.cursor = 'grab';
    handle.style.touchAction = 'none';

    /* ---- Helpers ---- */
    function getRect() { return panel.getBoundingClientRect(); }

    function clamp(left, top) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const pw = panel.offsetWidth;
      const ph = panel.offsetHeight;
      return {
        left: Math.max(0, Math.min(left, vw - pw)),
        top:  Math.max(0, Math.min(top,  vh - ph))
      };
    }

    function setPos(left, top) {
      const c = clamp(left, top);
      panel.style.left   = c.left + 'px';
      panel.style.top    = c.top  + 'px';
      panel.style.bottom = 'auto';
      panel.style.right  = 'auto';
    }

    /* ---- Initialize left/top from current rect (fixes first-drag jump) ---- */
    function initPosition() {
      const r = getRect();
      if (panel.style.left === '' || panel.style.top === '') {
        panel.style.left   = r.left + 'px';
        panel.style.top    = r.top  + 'px';
        panel.style.bottom = 'auto';
        panel.style.right  = 'auto';
      }
    }

    /* ---- Drag state ---- */
    let dragging = false;
    let startX = 0, startY = 0, startLeft = 0, startTop = 0;

    function startDrag(clientX, clientY, target) {
      if (target.closest('button, input, textarea, select, a, .shub-icon-btn')) return;
      if (window.innerWidth <= MOBILE_BP) return;

      initPosition();
      dragging = true;
      const r = getRect();
      startX = clientX;
      startY = clientY;
      startLeft = r.left;
      startTop = r.top;

      panel.style.zIndex = '3000';
      panel.classList.add('dragging');
      handle.style.cursor = 'grabbing';
      document.body.style.userSelect = 'none';
      document.body.style.webkitUserSelect = 'none';
    }

    function moveDrag(clientX, clientY) {
      if (!dragging) return;
      setPos(startLeft + (clientX - startX), startTop + (clientY - startY));
    }

    function endDrag() {
      if (!dragging) return;
      dragging = false;
      panel.classList.remove('dragging');
      handle.style.cursor = 'grab';
      document.body.style.userSelect = '';
      document.body.style.webkitUserSelect = '';
    }

    /* ---- Mouse events ---- */
    handle.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      startDrag(e.clientX, e.clientY, e.target);
    });
    window.addEventListener('mousemove', e => {
      if (dragging) { e.preventDefault(); moveDrag(e.clientX, e.clientY); }
    });
    window.addEventListener('mouseup', endDrag);

    /* ---- Touch events (tablet >600px) ---- */
    handle.addEventListener('touchstart', e => {
      const t = e.touches[0];
      if (!t) return;
      startDrag(t.clientX, t.clientY, e.target);
    }, { passive: false });
    window.addEventListener('touchmove', e => {
      if (!dragging) return;
      const t = e.touches[0];
      if (!t) return;
      e.preventDefault();
      moveDrag(t.clientX, t.clientY);
    }, { passive: false });
    window.addEventListener('touchend', endDrag);
    window.addEventListener('touchcancel', endDrag);

    /* ---- Resize state ---- */
    let resizing = false;
    let rStartX = 0, rStartY = 0, rStartW = 0, rStartH = 0, rStartL = 0, rStartT = 0, rDir = '';

    panel.addEventListener('mousedown', e => {
      const h = e.target.closest('.shub-resize-handle');
      if (!h || window.innerWidth <= MOBILE_BP) return;
      e.preventDefault();
      e.stopPropagation();
      initPosition();
      resizing = true;
      rDir = h.dataset.dir;
      const r = getRect();
      rStartX = e.clientX; rStartY = e.clientY;
      rStartW = r.width;   rStartH = r.height;
      rStartL = r.left;    rStartT = r.top;
      panel.style.zIndex = '3000';
      panel.classList.add('resizing');
      document.body.style.userSelect = 'none';
    });

    window.addEventListener('mousemove', e => {
      if (!resizing) return;
      e.preventDefault();
      const dx = e.clientX - rStartX;
      const dy = e.clientY - rStartY;
      let w = rStartW, h = rStartH, l = rStartL, t = rStartT;

      if (rDir.includes('e')) w = Math.max(MIN_W, rStartW + dx);
      if (rDir.includes('w')) { w = Math.max(MIN_W, rStartW - dx); l = rStartL + (rStartW - w); }
      if (rDir.includes('s')) h = Math.max(MIN_H, rStartH + dy);
      if (rDir.includes('n')) { h = Math.max(MIN_H, rStartH - dy); t = rStartT + (rStartH - h); }

      panel.style.width  = w + 'px';
      panel.style.height = h + 'px';
      panel.style.left   = l + 'px';
      panel.style.top    = t + 'px';
      panel.style.bottom = 'auto';
      panel.style.right  = 'auto';
    });

    window.addEventListener('mouseup', () => {
      if (!resizing) return;
      resizing = false;
      panel.classList.remove('resizing');
      document.body.style.userSelect = '';
    });

    /* ---- Re-clamp on open / resize / orientation ---- */
    function reclamp() {
      if (!panel.classList.contains('open')) return;
      const r = getRect();
      setPos(r.left, r.top);
    }
    window.addEventListener('resize', reclamp);
    window.addEventListener('orientationchange', () => setTimeout(reclamp, 100));

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.attributeName === 'class' && panel.classList.contains('open')) {
          panel.style.zIndex = '';
          setTimeout(reclamp, 0);
        }
      }
    });
    observer.observe(panel, { attributes: true, attributeFilter: ['class'] });

    console.log('✅ Social Hub drag + resize ready (handle:', handle.className, ')');
  }

  /* ================================================================
     BOOT
     ================================================================ */
  function boot() {
    if (!$('#shubFab') || !$('#shubPanel')) {
      console.warn('[Social Hub] DOM not found. Aborting.');
      return;
    }

    bindEvents();
    initDragResize();

    document.addEventListener('click', (e) => {
      if (e.target.closest('#shubRecStop')) stopVoiceRecorder();
    });

    if (token()) {
      connectSocket();
      refreshConversations();
    } else {
      renderMeta();
    }

    console.log('✅ Social Hub v2 ready — real messaging enabled');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* Public API */
  window.SocialHub = {
    open: () => setOpen(true),
    close: () => setOpen(false),
    refresh: refreshConversations,
    openConversation,
    send: sendMessage,
    getState: () => state
  };

})();