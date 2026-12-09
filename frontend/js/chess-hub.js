/* ================================================================
   CHESS TOURNAMENTS (#chessHubModal)
   - All data comes from /api/chess; nothing is kept in localStorage.
   - Entry fees are paid from the main wallet and refunded if the
     player withdraws before the start or the tournament is cancelled.
   - Prizes are paid to the wallet once an admin records the placings.
   ================================================================ */
(function () {
    'use strict';

    const $ = (sel, ctx = document) => ctx.querySelector(sel);
    const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = (n, cur) => `${cur || 'ZMW'} ${Number(n || 0).toFixed(2)}`;
    const api = () => window.API;
    const errText = (e, fb) => (api() && api().errorMessage ? api().errorMessage(e, fb) : (e && e.message) || fb);

    const FORMAT_LABEL = { bullet: '⚡ Bullet', blitz: '🔥 Blitz', classical: '♟️ Classical' };
    const STATUS_LABEL = { registering: 'Registering', active: 'In progress', finished: 'Finished', cancelled: 'Cancelled' };
    const STATUS_PILL = { registering: 'open', active: 'live', finished: 'done', cancelled: 'done' };
    const SPLITS = { 'top3-50-30-20': [50, 30, 20], 'top3-60-25-15': [60, 25, 15], top5: [40, 25, 15, 10, 10], wta: [100] };
    const PLATFORM_FEE_PCT = 10;
    const PLACE = ['🥇 1st', '🥈 2nd', '🥉 3rd', '4th', '5th'];

    const state = { lobby: [], mine: [], expanded: new Set(), lastCreated: null };

    function toast(msg) {
        if (typeof window.showToast === 'function') return window.showToast(msg);
        if (api() && api().toast) return api().toast(msg);
        alert(msg); // eslint-disable-line no-alert
    }

    function status(el, msg, ok) {
        if (!el) return;
        el.hidden = !msg;
        el.textContent = msg || '';
        el.classList.toggle('ok', !!ok);
        el.classList.toggle('error', ok === false);
    }

    function signedIn() {
        if (api() && api().isLoggedIn()) return true;
        toast('Please sign in first.');
        if (typeof window.openLoginModal === 'function') window.openLoginModal();
        return false;
    }

    /* ---------------- modal + tabs ---------------- */
    function showTab(name) {
        $$('#chessHubModal .chess-hub-tab').forEach((t) => {
            const on = t.dataset.chessTab === name;
            t.classList.toggle('active', on);
            t.setAttribute('aria-selected', String(on));
        });
        $$('#chessHubModal .chess-hub-panel').forEach((p) => p.classList.toggle('active', p.dataset.chessPanel === name));
        if (name === 'lobby') loadLobby();
        if (name === 'mine') loadMine();
        if (name === 'wallet') loadWallet();
        if (name === 'create') renderPrizePreview();
    }

    function open(joinCode) {
        const modal = $('#chessHubModal');
        if (!modal) return;
        modal.hidden = false;
        modal.removeAttribute('hidden');
        modal.classList.add('open');
        document.body.style.overflow = 'hidden';
        if (joinCode) {
            showTab('join');
            $('#chessJoinCode').value = joinCode;
        } else {
            showTab('lobby');
        }
    }

    function close() {
        const modal = $('#chessHubModal');
        if (!modal) return;
        modal.classList.remove('open');
        modal.hidden = true;
        document.body.style.overflow = '';
    }

    /* ---------------- lobby ---------------- */
    async function loadLobby() {
        const grid = $('#chessTournamentGrid');
        if (!grid) return;
        grid.innerHTML = '<p class="chess-hub-loading">Loading tournaments…</p>';
        try {
            const r = await api().request('/chess/tournaments', {
                auth: api().isLoggedIn(),
                query: { status: $('#chessFilterStatus')?.value || 'registering', format: $('#chessFilterFormat')?.value || undefined }
            });
            state.lobby = r.items || [];
        } catch (e) {
            grid.innerHTML = '';
            state.lobby = [];
            toast('Could not load tournaments: ' + errText(e, 'network error'));
        }
        renderLobby();
    }

    function feeMatches(t) {
        const f = $('#chessFilterFee')?.value;
        if (f === 'free') return t.entryFee === 0;
        if (f === 'low') return t.entryFee > 0 && t.entryFee <= 50;
        if (f === 'mid') return t.entryFee > 50 && t.entryFee <= 200;
        if (f === 'high') return t.entryFee > 200;
        return true;
    }

    function renderLobby() {
        const grid = $('#chessTournamentGrid');
        const list = state.lobby.filter(feeMatches);
        grid.innerHTML = list.map((t) => card(t)).join('');
        $('#chessLobbyEmpty').hidden = list.length > 0;
    }

    function prizeRows(t) {
        const prizes = t.prizes && t.prizes.length ? t.prizes : [];
        if (!t.entryFee) return '<div><span>Prizes</span><b>Free entry, no cash prizes</b></div>';
        if (!prizes.length) return `<div><span>Prize pool if full</span><b>${money(t.maxPrizePool, t.currency)}</b></div>`;
        return prizes.map((p) => `<div><span>${PLACE[p.place - 1] || p.place + 'th'}</span><b>${money(p.amount, t.currency)}</b></div>`).join('');
    }

    function card(t) {
        const pct = Math.round((t.playerCount / t.maxPlayers) * 100);
        const full = t.playerCount >= t.maxPlayers;
        const open = t.status === 'registering' && new Date(t.startTime) > new Date();
        const expanded = state.expanded.has(t.id);
        const actions = [];
        if (open && !t.joined) {
            actions.push(`<button type="button" class="chess-hub-btn primary" data-action="chessJoin" data-code="${esc(t.code)}" ${full ? 'disabled' : ''}>
                <i class="fas fa-sign-in-alt"></i> ${full ? 'Full' : t.entryFee > 0 ? `Join — ${money(t.entryFee, t.currency)}` : 'Join free'}</button>`);
        }
        if (open && t.joined) {
            actions.push(`<button type="button" class="chess-hub-btn ghost" data-action="chessLeave" data-code="${esc(t.code)}"><i class="fas fa-sign-out-alt"></i> Withdraw${t.entryFee > 0 ? ' & refund' : ''}</button>`);
        }
        if (t.isOrganizer && t.status === 'registering') {
            actions.push(`<button type="button" class="chess-hub-btn primary" data-action="chessStart" data-code="${esc(t.code)}" ${t.playerCount < 2 ? 'disabled title="Needs at least 2 players"' : ''}><i class="fas fa-play"></i> Start</button>`);
            actions.push(`<button type="button" class="chess-hub-btn ghost" data-action="chessCancel" data-code="${esc(t.code)}"><i class="fas fa-ban"></i> Cancel</button>`);
        }
        actions.push(`<button type="button" class="chess-hub-btn ghost" data-action="chessDetails" data-id="${esc(t.id)}" aria-expanded="${expanded}"><i class="fas fa-info-circle"></i> ${expanded ? 'Hide' : 'Details'}</button>`);

        const results = (t.results || []).length
            ? `<div class="chess-hub-prize">${t.results.map((r) => `<div><span>${PLACE[r.place - 1] || r.place + 'th'} ${esc(r.name)}${r.me ? ' (you)' : ''}</span><b>${r.amount ? money(r.amount, t.currency) : '—'}</b></div>`).join('')}</div>`
            : '';
        const details = expanded ? `
            <div class="chess-hub-prize">
                <div><span>Join code</span><b>${esc(t.code)}</b></div>
                <div><span>Entry fees collected</span><b>${money(t.pot, t.currency)}</b></div>
                <div><span>Platform fee</span><b>${t.platformFeePct}%</b></div>
                ${prizeRows(t)}
            </div>
            <div class="chess-hub-card-rows"><div><span>Players</span><b>${t.players.length ? t.players.map((p) => esc(p.name) + (p.me ? ' (you)' : '')).join(', ') : 'None yet'}</b></div></div>` : '';

        return `
        <article class="chess-hub-card" data-id="${esc(t.id)}">
            <div class="chess-hub-card-top">
                <span class="chess-hub-card-fmt">${esc(FORMAT_LABEL[t.format] || t.format)}</span>
                <span class="chess-hub-badge-pill ${STATUS_PILL[t.status] || ''}">${esc(STATUS_LABEL[t.status] || t.status)}</span>
            </div>
            <div class="chess-hub-card-name">${esc(t.name)}${t.joined ? ' <small>· joined</small>' : ''}</div>
            <div class="chess-hub-card-rows">
                <div><span>Starts</span><b>${esc(new Date(t.startTime).toLocaleString())}</b></div>
                <div><span>Players</span><b>${t.playerCount}/${t.maxPlayers}</b></div>
                <div><span>Entry</span><b>${t.entryFee > 0 ? money(t.entryFee, t.currency) : 'Free'}</b></div>
                <div><span>Prize pool</span><b>${money(t.prizePool, t.currency)}${t.status === 'registering' && t.entryFee > 0 ? ` <small>(up to ${money(t.maxPrizePool, t.currency)})</small>` : ''}</b></div>
            </div>
            <div class="chess-hub-card-bar" aria-hidden="true"><span style="width:${pct}%"></span></div>
            ${results}
            ${details}
            <div class="chess-hub-form-actions">${actions.join('')}</div>
        </article>`;
    }

    /* ---------------- actions ---------------- */
    async function act(path, okMsg, btn) {
        if (!signedIn()) return null;
        if (btn) btn.disabled = true;
        try {
            const r = await api().request(path, { method: 'POST' });
            toast(r.message || okMsg);
            window.dispatchEvent(new CustomEvent('zbs:wallet-changed'));
            return r;
        } catch (e) {
            toast(errText(e, 'Something went wrong'));
            return null;
        } finally {
            if (btn) btn.disabled = false;
            refreshVisible();
        }
    }

    function refreshVisible() {
        const tab = $('#chessHubModal .chess-hub-tab.active')?.dataset.chessTab;
        if (tab === 'mine') loadMine(); else if (tab === 'lobby') loadLobby();
    }

    function findTournament(code) {
        return [...state.lobby, ...state.mine].find((t) => t.code === code);
    }

    function join(code, btn) {
        const t = findTournament(code);
        if (t && t.entryFee > 0 && !window.confirm(`Join "${t.name}"? ${money(t.entryFee, t.currency)} will be taken from your wallet. You can withdraw for a full refund until it starts.`)) return null;
        return act(`/chess/tournaments/${encodeURIComponent(code)}/join`, 'Joined', btn);
    }

    /* ---------------- create ---------------- */
    function renderPrizePreview() {
        const box = $('#chessPrizePreview');
        if (!box) return;
        const fee = Math.max(0, parseFloat($('#chessEntryFee')?.value) || 0);
        const max = parseInt($('#chessMaxPlayers')?.value || '16', 10);
        const splits = SPLITS[$('#chessPrizeStructure')?.value] || SPLITS['top3-50-30-20'];
        const pot = fee * max;
        const pool = pot * (1 - PLATFORM_FEE_PCT / 100);
        box.innerHTML = fee > 0 ? `
            <div><span>Prize pool if all ${max} places fill</span><b>${money(pool)}</b></div>
            ${splits.map((pct, i) => `<div><span>${PLACE[i]} (${pct}%)</span><b>${money(Math.floor(pool * pct) / 100)}</b></div>`).join('')}
            <div><span>Platform fee (${PLATFORM_FEE_PCT}%)</span><span>${money(pot - pool)}</span></div>
            <div><small>The real pool is the fees actually paid, so it is smaller if the tournament doesn't fill.</small></div>`
            : '<div><span>Free tournament: no entry fee and no cash prizes.</span></div>';
    }

    async function create(e) {
        e.preventDefault();
        const out = $('#chessCreateStatus');
        if (!signedIn()) return;
        const name = $('#chessName').value.trim();
        const start = $('#chessStartTime').value;
        if (!name) return status(out, 'Give the tournament a name.', false);
        if (!start || new Date(start).getTime() < Date.now() + 5 * 60 * 1000) return status(out, 'Pick a start time at least 5 minutes from now.', false);
        const btn = e.target.querySelector('[type="submit"]');
        btn.disabled = true;
        try {
            const r = await api().request('/chess/tournaments', {
                method: 'POST',
                body: {
                    name,
                    format: $('#chessFormat').value,
                    maxPlayers: Number($('#chessMaxPlayers').value),
                    entryFee: Math.max(0, parseFloat($('#chessEntryFee').value) || 0),
                    prizeStructure: $('#chessPrizeStructure').value,
                    startTime: new Date(start).toISOString()
                }
            });
            state.lastCreated = r.tournament;
            status(out, `Created. Join code ${r.tournament.code}. Share the link so players can join.`, true);
            $('#chessShareLink').value = shareLink(r.tournament.code);
            e.target.reset();
            renderPrizePreview();
            setTimeout(() => showTab('join'), 900);
        } catch (err) {
            status(out, errText(err, 'Could not create the tournament.'), false);
        } finally {
            btn.disabled = false;
        }
    }

    function shareLink(code) {
        return `${location.origin}${location.pathname}?chess=${encodeURIComponent(code)}`;
    }

    function codeFrom(value) {
        const v = String(value || '').trim();
        if (!v) return '';
        try {
            if (/^https?:\/\//i.test(v)) return new URL(v).searchParams.get('chess') || '';
        } catch (_) { /* not a URL */ }
        return v.toUpperCase();
    }

    /* ---------------- mine ---------------- */
    async function loadMine() {
        const list = $('#chessMyList');
        if (!list) return;
        if (!api().isLoggedIn()) {
            list.innerHTML = '';
            $('#chessMyEmpty').hidden = false;
            return;
        }
        try {
            const r = await api().request('/chess/tournaments/mine');
            state.mine = r.items || [];
            list.innerHTML = state.mine.map((t) => card(t)).join('');
            $('#chessMyEmpty').hidden = state.mine.length > 0;
            $('#chessMyActive').textContent = state.mine.filter((t) => ['registering', 'active'].includes(t.status)).length;
            $('#chessMyCompleted').textContent = state.mine.filter((t) => t.status === 'finished').length;
            $('#chessMyWinnings').textContent = money(r.winnings);
        } catch (e) {
            toast('Could not load your tournaments: ' + errText(e, 'network error'));
        }
    }

    /* ---------------- wallet (the main wallet) ---------------- */
    async function loadWallet() {
        const body = $('#chessTxBody');
        if (!body) return;
        if (!api().isLoggedIn()) {
            $('#chessWalletBalance').textContent = 'Sign in to see your balance';
            body.innerHTML = '';
            $('#chessTxEmpty').hidden = false;
            return;
        }
        try {
            const [w, txs] = await Promise.all([api().wallet.get(), api().wallet.transactions({ kind: 'chess', limit: 100 })]);
            const wallet = w.wallet || w;
            $('#chessWalletBalance').textContent = money(wallet.balance, wallet.currency);
            const items = (txs.items || []).filter((t) => t.metadata && String(t.metadata.kind || '').startsWith('chess-'));
            const kind = { 'chess-entry': 'Entry fee', 'chess-refund': 'Refund', 'chess-prize': 'Prize' };
            body.innerHTML = items.map((t) => {
                const k = t.metadata.kind;
                const out = k === 'chess-entry';
                return `<tr>
                    <td>${esc(new Date(t.createdAt).toLocaleDateString())}</td>
                    <td>${esc(kind[k] || k)}</td>
                    <td>${esc(t.description)}</td>
                    <td class="${out ? 'neg' : 'pos'}">${out ? '−' : '+'}${esc(money(t.amount, t.currency))}</td>
                    <td>${esc(t.status)}</td>
                </tr>`;
            }).join('');
            $('#chessTxEmpty').hidden = items.length > 0;
        } catch (e) {
            toast('Could not load your wallet: ' + errText(e, 'network error'));
        }
    }

    function topUp() {
        if (!signedIn()) return;
        if (window.paymentGateway && typeof window.paymentGateway.open === 'function') {
            window.paymentGateway.open({ mode: 'deposit', amount: 100, description: 'Wallet deposit' });
        } else if (window.wallet && typeof window.wallet.open === 'function') {
            window.wallet.open();
        }
    }

    /* ---------------- wiring ---------------- */
    function bind() {
        const modal = $('#chessHubModal');
        if (!modal) return;

        $$('.chess-hub-tab', modal).forEach((t) => t.addEventListener('click', () => showTab(t.dataset.chessTab)));
        ['#chessFilterFormat', '#chessFilterStatus'].forEach((s) => $(s)?.addEventListener('change', loadLobby));
        $('#chessFilterFee')?.addEventListener('change', renderLobby);
        $('#chessCreateForm')?.addEventListener('submit', create);
        $('#chessCreateForm')?.addEventListener('reset', () => setTimeout(renderPrizePreview, 0));
        ['#chessEntryFee', '#chessMaxPlayers', '#chessPrizeStructure'].forEach((s) => {
            $(s)?.addEventListener('input', renderPrizePreview);
            $(s)?.addEventListener('change', renderPrizePreview);
        });

        // Clicks inside the modal only, so other hubs' data-action handlers are unaffected.
        modal.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-action]');
            if (!btn || !modal.contains(btn)) return;
            const code = btn.dataset.code;
            switch (btn.dataset.action) {
                case 'refreshChess': loadLobby(); break;
                case 'chessJoin': join(code, btn); break;
                case 'chessLeave':
                    if (window.confirm('Withdraw from this tournament? Any entry fee is refunded to your wallet.')) act(`/chess/tournaments/${encodeURIComponent(code)}/leave`, 'Withdrawn', btn);
                    break;
                case 'chessStart':
                    if (window.confirm('Start the tournament now? Registration closes and players can no longer withdraw.')) act(`/chess/tournaments/${encodeURIComponent(code)}/start`, 'Started', btn);
                    break;
                case 'chessCancel':
                    if (window.confirm('Cancel this tournament? Every entry fee is refunded.')) act(`/chess/tournaments/${encodeURIComponent(code)}/cancel`, 'Cancelled', btn);
                    break;
                case 'chessDetails': {
                    const id = btn.dataset.id;
                    if (state.expanded.has(id)) state.expanded.delete(id); else state.expanded.add(id);
                    const tab = $('#chessHubModal .chess-hub-tab.active')?.dataset.chessTab;
                    if (tab === 'mine') $('#chessMyList').innerHTML = state.mine.map((t) => card(t)).join('');
                    else renderLobby();
                    break;
                }
                case 'joinChessTournament': {
                    const out = $('#chessJoinStatus');
                    const c = codeFrom($('#chessJoinCode').value);
                    if (!c) return status(out, 'Enter a join code like T-1A2B3C, or paste the invite link.', false);
                    if (!signedIn()) return;
                    try {
                        const r = await api().request(`/chess/tournaments/${encodeURIComponent(c)}`);
                        state.lobby = [r.tournament, ...state.lobby.filter((t) => t.code !== r.tournament.code)];
                        if (r.tournament.joined) return status(out, `You're already in "${r.tournament.name}".`, true);
                        const res = await join(c, btn);
                        if (res) status(out, res.message || 'Joined', true);
                    } catch (err) {
                        status(out, errText(err, 'Tournament not found'), false);
                    }
                    break;
                }
                case 'copyChessLink': {
                    const v = $('#chessShareLink').value;
                    if (!v) return toast('Create a tournament first to get a link.');
                    try { await navigator.clipboard.writeText(v); toast('Link copied'); } catch (_) { $('#chessShareLink').select(); toast('Press Ctrl+C to copy'); }
                    break;
                }
                case 'chessDeposit': topUp(); break;
                default: break;
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modal.classList.contains('open')) close();
        });

        // Invite links: ?chess=T-XXXXXX opens the Join tab with the code filled in.
        const code = new URLSearchParams(location.search).get('chess');
        if (code) setTimeout(() => open(codeFrom(code)), 600);
    }

    window.openChessHub = open;
    window.closeChessHub = close;
    window.ZBSChess = { open, close, reload: refreshVisible };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
    else bind();
})();
