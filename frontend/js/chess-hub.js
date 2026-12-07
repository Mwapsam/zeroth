/* ================================================================
   CHESS TOURNAMENT HUB
   - Formats: bullet, blitz, classical
   - Equal entry fee per player
   - Auto prize distribution (top N)
   - Shareable join links
   ================================================================ */
(function () {
    'use strict';

    const CHESS = {
        tournaments: [],
        myTournaments: [],
        wallet: { balance: 0, transactions: [] },
        currentUser: null,
        apiBase: document.querySelector('meta[name="api-base"]')?.content || '',
        pollTimer: null
    };

    /* ---------- Helpers ---------- */
    const $ = (sel, ctx = document) => ctx.querySelector(sel);
    const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
    const fmt = (n) => `ZMW ${Number(n || 0).toFixed(2)}`;
    const uid = (p = 'ZBS-CHESS') =>
        `${p}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    function toast(msg, type = 'info') {
        const el = $('#advert-hub-toast') || document.body.appendChild(
            Object.assign(document.createElement('div'), { id: 'advert-hub-toast' })
        );
        el.textContent = msg;
        el.className = `chess-toast chess-toast--${type} show`;
        el.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);' +
            'background:#143d24;color:#fff;padding:12px 22px;border-radius:10px;' +
            'font:600 .85rem system-ui;z-index:100000;box-shadow:0 8px 24px rgba(0,0,0,.3);';
        clearTimeout(toast._t);
        toast._t = setTimeout(() => { el.style.opacity = '0'; }, 2600);
    }

    /* ---------- Prize calculation ---------- */
    function calcPrizes(entryFee, maxPlayers, structure) {
        const pool = Number(entryFee) * Number(maxPlayers);
        const splits = {
            'top3-50-30-20': [0.5, 0.3, 0.2],
            'top3-60-25-15': [0.6, 0.25, 0.15],
            'top5': [0.4, 0.25, 0.15, 0.1, 0.1],
            'winner-takes-all': [1]
        }[structure] || [0.5, 0.3, 0.2];

        return splits.map((pct, i) => ({
            place: i + 1,
            pct: Math.round(pct * 100),
            amount: +(pool * pct).toFixed(2)
        }));
    }

    function renderPrizePreview() {
        const fee = parseFloat($('#chessEntryFee')?.value || 0);
        const max = parseInt($('#chessMaxPlayers')?.value || 16, 10);
        const structure = $('#chessPrizeStructure')?.value || 'top3-50-30-20';
        const preview = $('#chessPrizePreview');
        if (!preview) return;

        const pool = fee * max;
        const prizes = calcPrizes(fee, max, structure);
        preview.innerHTML = `
            <div class="cpp-row"><span>💰 Total prize pool</span><strong>${fmt(pool)}</strong></div>
            ${prizes.map(p => `
                <div class="cpp-row">
                    <span>${['🥇 1st', '🥈 2nd', '🥉 3rd', '4th', '5th'][p.place - 1] || p.place + 'th'} (${p.pct}%)</span>
                    <strong>${fmt(p.amount)}</strong>
                </div>`).join('')}
            <div class="cpp-row" style="border-top:1px solid #cfe8d8;margin-top:6px;padding-top:6px;font-size:.78rem;color:#667;">
                <span>Platform fee (10%)</span><span>${fmt(pool * 0.1)}</span>
            </div>`;
    }

    /* ---------- Tournament card ---------- */
    function tournamentCard(t) {
        const fmtLabel = { bullet: '⚡ Bullet', blitz: '🔥 Blitz', classical: '♟️ Classical' }[t.format] || t.format;
        const start = new Date(t.startTime).toLocaleString();
        const spotsLeft = t.maxPlayers - (t.players?.length || 0);
        return `
        <div class="chess-tournament-card" data-id="${t.id}">
            <div class="ctc-header">
                <h4>${t.name}</h4>
                <span class="ctc-format ${t.format}">${fmtLabel}</span>
            </div>
            <div class="ctc-meta">
                <span><i class="fas fa-clock"></i> ${start}</span>
                <span><i class="fas fa-users"></i> ${t.players?.length || 0}/${t.maxPlayers} players</span>
                <span><i class="fas fa-trophy"></i> ${t.rounds} rounds</span>
                <span><i class="fas fa-coins"></i> Entry: ${fmt(t.entryFee)}</span>
            </div>
            <div class="ctc-prize">🏆 Prize Pool: ${fmt(t.prizePool)}</div>
            <div class="ctc-actions">
                <button class="chess-btn chess-btn-primary" data-action="chessJoinTournament" data-id="${t.id}"
                    ${spotsLeft <= 0 ? 'disabled' : ''}>
                    <i class="fas fa-sign-in-alt"></i> ${t.entryFee > 0 ? `Join — ${fmt(t.entryFee)}` : 'Join Free'}
                </button>
                <button class="chess-btn chess-btn-outline" data-action="chessViewTournament" data-id="${t.id}">
                    <i class="fas fa-info-circle"></i> Details
                </button>
            </div>
        </div>`;
    }

    function renderLobby() {
        const grid = $('#chessTournamentGrid');
        const empty = $('#chessLobbyEmpty');
        if (!grid) return;

        const format = $('#chessFilterFormat')?.value;
        const feeRange = $('#chessFilterFee')?.value;
        const status = $('#chessFilterStatus')?.value || 'upcoming';

        let list = CHESS.tournaments.filter(t => {
            if (format && t.format !== format) return false;
            if (status === 'upcoming' && t.status !== 'upcoming') return false;
            if (status === 'live' && t.status !== 'live') return false;
            if (status === 'finished' && t.status !== 'finished') return false;
            if (feeRange === 'free' && t.entryFee !== 0) return false;
            if (feeRange === 'low' && !(t.entryFee > 0 && t.entryFee <= 50)) return false;
            if (feeRange === 'mid' && !(t.entryFee > 50 && t.entryFee <= 200)) return false;
            if (feeRange === 'high' && !(t.entryFee > 200)) return false;
            return true;
        });

        grid.innerHTML = list.map(tournamentCard).join('');
        empty.hidden = list.length > 0;
    }

    /* ---------- Create tournament ---------- */
    function handleCreate(e) {
        e.preventDefault();
        const status = $('#chessCreateStatus');
        const show = (msg, ok = true) => {
            status.hidden = false;
            status.textContent = msg;
            status.style.cssText = `padding:10px 14px;border-radius:9px;margin-top:12px;font-size:.85rem;
                background:${ok ? '#e6f7ec' : '#fde8e8'};color:${ok ? '#145c2e' : '#a12828'};`;
        };

        const name = $('#chessName').value.trim();
        const format = $('#chessFormat').value;
        const maxPlayers = parseInt($('#chessMaxPlayers').value, 10);
        const startTime = $('#chessStartTime').value;
        const entryFee = parseFloat($('#chessEntryFee').value) || 0;
        const prizeStructure = $('#chessPrizeStructure').value;
        const rounds = $('#chessRounds').value;
        const privacy = $('#chessPrivacy').value;
        const password = $('#chessPassword').value;

        if (!name || !format || !startTime) {
            return show('Please fill in all required fields.', false);
        }
        if (new Date(startTime) <= new Date()) {
            return show('Start time must be in the future.', false);
        }

        const t = {
            id: uid(),
            name,
            format: format.replace(/\d+$/, ''), // bullet / blitz / classical
            timeControl: format,
            maxPlayers,
            startTime,
            entryFee,
            prizeStructure,
            rounds: rounds === 'knockout' ? 'knockout' : parseInt(rounds, 10),
            privacy,
            password: privacy === 'private' ? password : null,
            status: 'upcoming',
            players: [],
            prizePool: +(entryFee * maxPlayers).toFixed(2),
            prizes: calcPrizes(entryFee, maxPlayers, prizeStructure),
            createdBy: CHESS.currentUser?.id || 'guest',
            createdAt: new Date().toISOString()
        };

        CHESS.tournaments.unshift(t);
        saveState();
        renderLobby();
        show('✅ Tournament created! Share the link below.', true);

        // Show share link
        const link = `${location.origin}${location.pathname}?chess=${t.id}`;
        $('#chessShareLink').value = link;
        $('#chessJoinCode').value = t.id;
        setTimeout(() => $$('.chess-tab').find(b => b.dataset.chessTab === 'join')?.click(), 800);
    }

    /* ---------- Join tournament ---------- */
    function joinTournament(id, password) {
        const t = CHESS.tournaments.find(x => x.id === id);
        if (!t) return toast('Tournament not found.', 'error');
        if (t.status !== 'upcoming') return toast('Tournament has already started or finished.', 'error');
        if (t.players.length >= t.maxPlayers) return toast('Tournament is full.', 'error');
        if (t.password && t.password !== password) return toast('Incorrect password.', 'error');

        const user = CHESS.currentUser || { id: 'guest', name: 'Guest' };
        if (t.players.some(p => p.id === user.id)) return toast('You already joined.', 'info');

        // Check wallet
        if (t.entryFee > 0) {
            if (CHESS.wallet.balance < t.entryFee) {
                return toast(`Insufficient chess wallet balance. Need ${fmt(t.entryFee)}.`, 'error');
            }
            CHESS.wallet.balance -= t.entryFee;
            CHESS.wallet.transactions.unshift({
                date: new Date().toISOString(),
                type: 'entry_fee',
                description: `Entry fee — ${t.name}`,
                amount: -t.entryFee,
                status: 'completed'
            });
        }

        t.players.push({ id: user.id, name: user.name, joinedAt: new Date().toISOString() });
        if (!CHESS.myTournaments.includes(t.id)) CHESS.myTournaments.push(t.id);

        saveState();
        renderLobby();
        renderMyTournaments();
        renderWallet();
        toast(`✅ Joined "${t.name}"!`, 'success');
    }

    /* ---------- Auto prize distribution ---------- */
    function finishTournament(id, standings) {
        // standings: [{ playerId, playerName, place }]
        const t = CHESS.tournaments.find(x => x.id === id);
        if (!t || t.status === 'finished') return;

        t.status = 'finished';
        t.finishedAt = new Date().toISOString();
        t.standings = standings;

        const pool = t.prizePool;
        const platformFee = pool * 0.1;
        const distributable = pool - platformFee;

        standings.forEach(s => {
            const prize = t.prizes.find(p => p.place === s.place);
            if (!prize) return;
            const amount = +(distributable * (prize.pct / 100)).toFixed(2);

            // Credit winner's chess wallet (if current user is the winner, update live)
            const me = CHESS.currentUser || { id: 'guest', name: 'Guest' };
            if (s.playerId === me.id) {
                CHESS.wallet.balance += amount;
                CHESS.wallet.transactions.unshift({
                    date: new Date().toISOString(),
                    type: 'prize',
                    description: `Prize — ${t.name} (${s.place}${['st','nd','rd'][s.place-1]||'th'} place)`,
                    amount: +amount,
                    status: 'completed'
                });
            }
            s.prizeAmount = amount;
        });

        saveState();
        renderLobby();
        renderMyTournaments();
        renderWallet();
        toast(`🏆 Tournament "${t.name}" finished. Prizes distributed!`, 'success');
    }

    /* ---------- Render My Tournaments ---------- */
    function renderMyTournaments() {
        const list = $('#chessMyList');
        const empty = $('#chessMyEmpty');
        if (!list) return;

        const my = CHESS.tournaments.filter(t => CHESS.myTournaments.includes(t.id));
        list.innerHTML = my.map(t => `
            <div class="chess-tournament-card" data-id="${t.id}">
                <div class="ctc-header">
                    <h4>${t.name}</h4>
                    <span class="ctc-format ${t.format}">${t.format}</span>
                </div>
                <div class="ctc-meta">
                    <span><i class="fas fa-clock"></i> ${new Date(t.startTime).toLocaleString()}</span>
                    <span><i class="fas fa-flag-checkered"></i> Status: ${t.status}</span>
                    ${t.standings ? `<span><i class="fas fa-trophy"></i> You placed #${(t.standings.find(s => s.playerId === (CHESS.currentUser?.id || 'guest'))?.place) || '—'}</span>` : ''}
                </div>
                ${t.status === 'live' ? `<button class="chess-btn chess-btn-primary" data-action="chessOpenBoard" data-id="${t.id}"><i class="fas fa-chess-board"></i> Play</button>` : ''}
                ${t.status === 'finished' ? `<div class="ctc-prize">🏆 Prize pool was ${fmt(t.prizePool)}</div>` : ''}
            </div>`).join('');

        empty.hidden = my.length > 0;

        const active = my.filter(t => t.status === 'live' || t.status === 'upcoming').length;
        const completed = my.filter(t => t.status === 'finished').length;
        const winnings = CHESS.wallet.transactions
            .filter(tx => tx.type === 'prize')
            .reduce((s, tx) => s + tx.amount, 0);
        $('#chessMyActive').textContent = active;
        $('#chessMyCompleted').textContent = completed;
        $('#chessMyWinnings').textContent = fmt(winnings);
    }

    /* ---------- Render Wallet ---------- */
    function renderWallet() {
        $('#chessWalletBalance').textContent = fmt(CHESS.wallet.balance);
        const tbody = $('#chessTxBody');
        const empty = $('#chessTxEmpty');
        if (!tbody) return;

        tbody.innerHTML = CHESS.wallet.transactions.slice(0, 20).map(tx => `
            <tr>
                <td>${new Date(tx.date).toLocaleDateString()}</td>
                <td>${tx.type.replace('_', ' ')}</td>
                <td>${tx.description}</td>
                <td style="color:${tx.amount >= 0 ? '#1f7a3d' : '#a12828'};font-weight:700;">
                    ${tx.amount >= 0 ? '+' : ''}${fmt(tx.amount)}
                </td>
                <td>${tx.status}</td>
            </tr>`).join('');
        empty.hidden = CHESS.wallet.transactions.length > 0;
    }

    /* ---------- Persistence ---------- */
    function saveState() {
        try {
            localStorage.setItem('zbs-chess-state', JSON.stringify({
                tournaments: CHESS.tournaments,
                myTournaments: CHESS.myTournaments,
                wallet: CHESS.wallet
            }));
        } catch (_) {}
    }
    function loadState() {
        try {
            const raw = localStorage.getItem('zbs-chess-state');
            if (raw) {
                const s = JSON.parse(raw);
                CHESS.tournaments = s.tournaments || [];
                CHESS.myTournaments = s.myTournaments || [];
                CHESS.wallet = s.wallet || { balance: 0, transactions: [] };
            }
        } catch (_) {}
    }

    /* ---------- Wire up events ---------- */
    function bind() {
        // Tabs
        $$('.chess-tab').forEach(tab => tab.addEventListener('click', () => {
            $$('.chess-tab').forEach(t => { t.classList.remove('active'); t.setAttribute('aria-selected', 'false'); });
            tab.classList.add('active'); tab.setAttribute('aria-selected', 'true');
            $$('.chess-panel').forEach(p => p.classList.remove('active'));
            $(`.chess-panel[data-chess-panel="${tab.dataset.chessTab}"]`)?.classList.add('active');
        }));

        // Create form
        $('#chessCreateForm')?.addEventListener('submit', handleCreate);
        ['#chessEntryFee', '#chessMaxPlayers', '#chessPrizeStructure'].forEach(sel => {
            $(sel)?.addEventListener('input', renderPrizePreview);
            $(sel)?.addEventListener('change', renderPrizePreview);
        });

        // Privacy toggle
        $('#chessPrivacy')?.addEventListener('change', e => {
            $('#chessPasswordRow').hidden = e.target.value !== 'private';
        });

        // Filters
        ['#chessFilterFormat', '#chessFilterFee', '#chessFilterStatus'].forEach(sel => {
            $(sel)?.addEventListener('change', renderLobby);
        });
        $('#chessRefreshBtn')?.addEventListener('click', () => { loadState(); renderLobby(); toast('Refreshed.', 'info'); });

        // Join by link
        $('#chessJoinBtn')?.addEventListener('click', () => {
            const val = $('#chessJoinCode').value.trim();
            const id = val.includes('chess=') ? new URL(val).searchParams.get('chess') : val;
            const password = prompt('Enter tournament password (if required):') || undefined;
            joinTournament(id, password);
        });

        // Copy link
        $('#chessCopyLinkBtn')?.addEventListener('click', () => {
            const input = $('#chessShareLink');
            input.select();
            document.execCommand('copy');
            toast('Link copied!', 'success');
        });

        // Delegated buttons
        document.addEventListener('click', e => {
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const a = btn.dataset.action;
            if (a === 'closeChess') {
                $('#chessModal').hidden = true;
                document.body.style.overflow = '';
            }
            if (a === 'chessJoinTournament') {
                const t = CHESS.tournaments.find(x => x.id === btn.dataset.id);
                if (t?.password) {
                    const pw = prompt('Enter tournament password:');
                    joinTournament(btn.dataset.id, pw);
                } else {
                    joinTournament(btn.dataset.id);
                }
            }
            if (a === 'chessViewTournament') {
                const t = CHESS.tournaments.find(x => x.id === btn.dataset.id);
                if (t) alert(`${t.name}\nFormat: ${t.format}\nEntry: ${fmt(t.entryFee)}\nPrize pool: ${fmt(t.prizePool)}\nPlayers: ${t.players.length}/${t.maxPlayers}\nStart: ${new Date(t.startTime).toLocaleString()}`);
            }
            if (a === 'closeChessBoard') {
                $('#chessBoardModal').hidden = true;
            }
        });

        // Auto-open from URL (?chess=ZBS-CHESS-XXXX)
        const params = new URLSearchParams(location.search);
        if (params.get('chess')) {
            setTimeout(() => openChessModal(params.get('chess')), 600);
        }
    }

    function openChessModal(joinId) {
        const modal = $('#chessModal');
        if (!modal) return;
        modal.hidden = false;
        document.body.style.overflow = 'hidden';
        loadState();
        renderLobby();
        renderMyTournaments();
        renderWallet();
        renderPrizePreview();
        if (joinId) {
            $$('.chess-tab').find(b => b.dataset.chessTab === 'join')?.click();
            $('#chessJoinCode').value = joinId;
        }
    }

    /* ---------- Public API ---------- */
    window.ZBSChess = {
        open: openChessModal,
        createTournament: (opts) => {
            const t = Object.assign({
                id: uid(), name: 'Quick Tournament', format: 'blitz', maxPlayers: 16,
                startTime: new Date(Date.now() + 3600000).toISOString(),
                entryFee: 10, prizeStructure: 'top3-50-30-20', rounds: 5,
                privacy: 'public', players: [], status: 'upcoming',
                prizePool: 160, prizes: calcPrizes(10, 16, 'top3-50-30-20'),
                createdAt: new Date().toISOString()
            }, opts);
            CHESS.tournaments.unshift(t);
            saveState();
            renderLobby();
            return t;
        },
        finishTournament,
        joinTournament,
        getState: () => CHESS
    };

    document.addEventListener('DOMContentLoaded', () => {
        loadState();
        bind();
        // Seed demo data if empty
        if (!CHESS.tournaments.length) {
            CHESS.tournaments.push(
                {
                    id: uid(), name: 'Lusaka Blitz Open', format: 'blitz', timeControl: 'blitz',
                    maxPlayers: 16, startTime: new Date(Date.now() + 3600000).toISOString(),
                    entryFee: 20, prizeStructure: 'top3-50-30-20', rounds: 5, privacy: 'public',
                    status: 'upcoming', players: [], prizePool: 320,
                    prizes: calcPrizes(20, 16, 'top3-50-30-20'),
                    createdBy: 'system', createdAt: new Date().toISOString()
                },
                {
                    id: uid(), name: 'Bullet Friday Night', format: 'bullet', timeControl: 'bullet',
                    maxPlayers: 32, startTime: new Date(Date.now() + 7200000).toISOString(),
                    entryFee: 5, prizeStructure: 'winner-takes-all', rounds: 7, privacy: 'public',
                    status: 'upcoming', players: [], prizePool: 160,
                    prizes: calcPrizes(5, 32, 'winner-takes-all'),
                    createdBy: 'system', createdAt: new Date().toISOString()
                },
                {
                    id: uid(), name: 'Classical Masters', format: 'classical', timeControl: 'classical',
                    maxPlayers: 8, startTime: new Date(Date.now() + 86400000).toISOString(),
                    entryFee: 100, prizeStructure: 'top3-60-25-15', rounds: 3, privacy: 'public',
                    status: 'upcoming', players: [], prizePool: 800,
                    prizes: calcPrizes(100, 8, 'top3-60-25-15'),
                    createdBy: 'system', createdAt: new Date().toISOString()
                }
            );
            CHESS.wallet.balance = 500;
            CHESS.wallet.transactions.push({
                date: new Date().toISOString(), type: 'deposit',
                description: 'Demo wallet top-up', amount: 500, status: 'completed'
            });
            saveState();
        }
    });
})();