/* ============================================================
   ZBS CHESS HUB — unified with standalone ZBS Chess
   Requires: chess.js (global `Chess`)
   Exposes: window.ZBSChess
   ============================================================ */
(function () {
'use strict';
if (typeof Chess === 'undefined') {
  console.warn('[ZBS Chess] chess.js not loaded — chess hub disabled.');
  window.ZBSChess = { HubState:null, openHub(){}, closeHub(){} };
  return;
}

/* ---------- helpers ---------- */
const $  = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const PIECES = { k:'\u265A', q:'\u265B', r:'\u265C', b:'\u265D', n:'\u265E', p:'\u265F' };
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;')
  .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function copyText(t){
  if (navigator.clipboard) return navigator.clipboard.writeText(t).catch(()=>{});
  const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta);
  ta.select(); try{document.execCommand('copy');}catch(e){} document.body.removeChild(ta);
  return Promise.resolve();
}

/* ============================================================
   BOARD RENDERER (identical to standalone ZBS Chess)
   ============================================================ */
function createBoard(container, game, opts = {}) {
  const state = {
    game, orientation: opts.orientation || 'w', selected: null,
    lastMove: null, onMove: opts.onMove || null, legalMoves: [],
    interactive: opts.interactive !== false
  };

  function getSquares() {
    const out = [];
    const ranks = state.orientation === 'w' ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8];
    const files = state.orientation === 'w' ? ['a','b','c','d','e','f','g','h']
                                            : ['h','g','f','e','d','c','b','a'];
    for (const r of ranks) for (const f of files) out.push(f + r);
    return out;
  }
  function findKingSquare() {
    const turn = state.game.turn(), b = state.game.board();
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = b[r][f];
      if (p && p.type === 'k' && p.color === turn)
        return String.fromCharCode(97+f) + (8-r);
    }
    return null;
  }
  function render() {
    container.innerHTML = '';
    const b = state.game.board();
    const checkedSq = state.game.in_check() ? findKingSquare() : null;
    getSquares().forEach(sq => {
      const file = sq[0], rank = +sq[1];
      const fIdx = file.charCodeAt(0) - 97, rIdx = 8 - rank;
      const piece = b[rIdx][fIdx];
      const isLight = (fIdx + rIdx) % 2 === 0;

      const div = document.createElement('div');
      div.className = 'sq ' + (isLight ? 'l' : 'd');
      div.dataset.sq = sq;
      if (state.selected === sq) div.classList.add('sel');
      if (state.lastMove && (state.lastMove.from === sq || state.lastMove.to === sq))
        div.classList.add('last');
      if (checkedSq === sq) div.classList.add('check');

      const legal = state.legalMoves.find(m => m.to === sq);
      if (legal) {
        div.classList.add('legal');
        if (legal.flags.includes('c') || legal.flags.includes('e'))
          div.classList.add('capture');
      }
      const fileLabel = document.createElement('span');
      fileLabel.className = 'coord file';
      fileLabel.textContent = (rank === (state.orientation === 'w' ? 1 : 8)) ? file : '';
      div.appendChild(fileLabel);
      const rankLabel = document.createElement('span');
      rankLabel.className = 'coord rank';
      rankLabel.textContent = (file === (state.orientation === 'w' ? 'a' : 'h')) ? rank : '';
      div.appendChild(rankLabel);

      if (piece) {
        const p = document.createElement('div');
        p.className = 'piece ' + piece.color;
        p.textContent = PIECES[piece.type] || '?';
        div.appendChild(p);
      }
      if (state.interactive) div.addEventListener('click', () => handleClick(sq));
      container.appendChild(div);
    });
  }
  function handleClick(sq) {
    if (state.selected) {
      const legal = state.legalMoves.find(m => m.to === sq);
      if (legal) {
        const move = state.game.move({ from: state.selected, to: sq, promotion: 'q' });
        if (move) {
          state.selected = null; state.legalMoves = [];
          state.lastMove = { from: move.from, to: move.to };
          render();
          if (state.onMove) state.onMove(move);
          return;
        }
      }
    }
    const piece = state.game.get(sq);
    if (piece && piece.color === state.game.turn()) {
      state.selected = sq;
      state.legalMoves = state.game.moves({ square: sq, verbose: true });
      render();
    } else {
      state.selected = null; state.legalMoves = []; render();
    }
  }
  render();
  return {
    render,
    flip(){ state.orientation = state.orientation === 'w' ? 'b' : 'w'; render(); },
    setGame(g){ state.game = g; state.selected = null; state.lastMove = null;
                state.legalMoves = []; render(); },
    setLastMove(m){ state.lastMove = m; },
    getState(){ return state; }
  };
}

/* ============================================================
   AI (minimax with alpha-beta — same as standalone)
   ============================================================ */
const PIECE_VAL = { p:100, n:320, b:330, r:500, q:900, k:20000 };
function evaluate(game) {
  if (game.game_over()) {
    if (game.in_checkmate()) return game.turn() === 'w' ? -99999 : 99999;
    return 0;
  }
  let s = 0;
  const b = game.board();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = b[r][f]; if (!p) continue;
    let v = PIECE_VAL[p.type] || 0;
    v += (4 - (Math.abs(3.5 - r) + Math.abs(3.5 - f))) * 3;
    s += p.color === 'w' ? v : -v;
  }
  return s;
}
function minimax(game, depth, alpha, beta) {
  if (depth === 0 || game.game_over()) {
    const s = evaluate(game); return game.turn() === 'w' ? s : -s;
  }
  const moves = game.moves({ verbose: true });
  moves.sort((a, b) => {
    const av = a.flags.includes('c') ? (PIECE_VAL[a.captured] || 0) : 0;
    const bv = b.flags.includes('c') ? (PIECE_VAL[b.captured] || 0) : 0;
    return bv - av;
  });
  const max = game.turn() === 'w';
  let best = max ? -Infinity : Infinity;
  for (const m of moves) {
    game.move(m);
    const s = minimax(game, depth - 1, alpha, beta);
    game.undo();
    if (max) { if (s > best) best = s; if (s > alpha) alpha = s; }
    else     { if (s < best) best = s; if (s < beta) beta = s; }
    if (beta <= alpha) break;
  }
  return best;
}
function findBestMove(game, difficulty) {
  const depth = { easy: 1, medium: 2, hard: 3 }[difficulty] || 2;
  const moves = game.moves({ verbose: true });
  if (moves.length === 0) return null;
  if (difficulty === 'easy') {
    if (Math.random() < 0.4) return moves[Math.floor(Math.random() * moves.length)];
    moves.sort((a, b) => {
      const av = a.flags.includes('c') ? (PIECE_VAL[a.captured] || 0) : 0;
      const bv = b.flags.includes('c') ? (PIECE_VAL[b.captured] || 0) : 0;
      return bv - av;
    });
    return moves[Math.floor(Math.random() * Math.min(3, moves.length))];
  }
  let best = null, bestS = -Infinity;
  for (const m of moves) {
    game.move(m);
    const s = minimax(game, depth - 1, -Infinity, Infinity);
    game.undo();
    if (s > bestS) { bestS = s; best = m; }
  }
  return best;
}

/* ============================================================
   HUB STATE
   ============================================================ */
const HubState = {
  tournaments: [
    { id:'T-LSK01', name:'Lusaka Blitz Open', format:'blitz', players:8, max:16,
      fee:20, prize:'top3-50-30-20', rounds:5, status:'registering', privacy:'public', mine:true },
    { id:'T-ZMB02', name:'Zambia Bullet Championship', format:'bullet', players:20, max:32,
      fee:0, prize:'winner-takes-all', rounds:9, status:'registering', privacy:'public', mine:false },
    { id:'T-CLS03', name:'Classical Masters', format:'classical', players:6, max:8,
      fee:100, prize:'top3-60-25-15', rounds:3, status:'active', privacy:'private', mine:true },
    { id:'T-ARB04', name:'Weekly Arena Blitz', format:'blitz', players:24, max:50,
      fee:0, prize:'top5', rounds:0, status:'registering', privacy:'public', mine:false },
    { id:'T-BLT05', name:'Midnight Bullet Arena', format:'bullet', players:20, max:20,
      fee:5, prize:'winner-takes-all', rounds:7, status:'finished', privacy:'public', mine:false }
  ],
  wallet: {
    balance: 80,
    transactions: [
      { date: Date.now() - 86400000, type:'deposit', desc:'Initial deposit', amount:100, status:'completed' },
      { date: Date.now() - 43200000, type:'entry', desc:'Lusaka Blitz Open', amount:-20, status:'completed' }
    ]
  },
  playGame: new Chess(),
  playBoard: null,
  boardGame: new Chess(),
  boardBoard: null,
  computerEnabled: false,
  computerColor: 'b',
  computerDifficulty: 'medium',
  currentMatch: { opponent:'Challenger', color:'w', round:1 },
  puzzleIndex: 0,
  puzzleGame: null,
  puzzleBoard: null,
  puzzleSolved: 0,
  puzzleRating: 1200,
  toolGame: new Chess(),
  toolBoard: null
};

/* ============================================================
   PUZZLES (same set as standalone)
   ============================================================ */
const PUZZLES = [
  { fen:'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', solution:'Bxf7+', hint:'Sacrifice on f7.' },
  { fen:'6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', solution:'Rd8+', hint:'Back-rank check.' },
  { fen:'r1b1k2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 6', solution:'Bxf7+', hint:'f7 is vulnerable.' },
  { fen:'2r3k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 1', solution:'Rc8+', hint:'Trade rooks.' },
  { fen:'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', solution:'Nf3', hint:'Develop.' },
  { fen:'8/8/8/8/8/6k1/6p1/6K1 w - - 0 1', solution:'Kf1', hint:'Defend promotion.' },
  { fen:'3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', solution:'Rxd8+', hint:'Trade into draw.' },
  { fen:'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 6', solution:'Bxf7+', hint:'Sacrifice.' },
  { fen:'6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', solution:'Ra8+', hint:'Back-rank mate.' },
  { fen:'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', solution:'e4', hint:'Best first move.' }
];

/* ============================================================
   MODAL OPEN / CLOSE
   ============================================================ */
function openHub() {
  const m = $('#chessHubModal'); if (!m) return;
  m.hidden = false; m.classList.add('open');
  document.body.style.overflow = 'hidden';
  renderHubLobby(); renderHubMine(); renderHubWallet(); updateHubBanner();
}
function closeHub() {
  const m = $('#chessHubModal'); if (!m) return;
  m.hidden = true; m.classList.remove('open');
  document.body.style.overflow = '';
}
function openBoardModal() {
  const m = $('#chessBoardModal'); if (!m) return;
  m.hidden = false; m.classList.add('open');
  document.body.style.overflow = 'hidden';
  initBoardModal();
}
function closeBoardModal() {
  const m = $('#chessBoardModal'); if (!m) return;
  m.hidden = true; m.classList.remove('open');
  document.body.style.overflow = '';
}

/* ============================================================
   BANNER
   ============================================================ */
function updateHubBanner() {
  const banner = $('#chessTournamentBanner'); if (!banner) return;
  const mine = HubState.tournaments.find(t => t.mine && t.status === 'active');
  if (mine) {
    banner.hidden = false;
    banner.querySelector('.tb-opponent').textContent = 'Challenger';
    banner.querySelector('.tb-color').textContent = 'White';
    banner.querySelector('.tb-round').textContent = '2';
  } else banner.hidden = true;
}

/* ============================================================
   TABS
   ============================================================ */
function bindTabs() {
  $$('.chess-hub-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      $$('.chess-hub-tab').forEach(t => {
        t.classList.remove('active'); t.setAttribute('aria-selected','false');
      });
      tab.classList.add('active'); tab.setAttribute('aria-selected','true');
      const target = tab.dataset.chessTab;
      $$('.chess-hub-panel').forEach(p =>
        p.classList.toggle('active', p.dataset.chessPanel === target));
      if (target === 'mine') renderHubMine();
      if (target === 'wallet') renderHubWallet();
      if (target === 'play') ensurePlayBoard();
    });
  });
}

/* ============================================================
   LOBBY
   ============================================================ */
function renderHubLobby() {
  const grid = $('#chessTournamentGrid'); if (!grid) return;
  const empty = $('#chessLobbyEmpty');
  const ff = ($('#chessFilterFormat') || {}).value || '';
  const fe = ($('#chessFilterFee') || {}).value || '';
  const fs = ($('#chessFilterStatus') || {}).value || 'all';
  const list = HubState.tournaments.filter(t => {
    if (ff && t.format !== ff) return false;
    if (fe === 'free' && t.fee !== 0) return false;
    if (fe === 'low'  && (t.fee === 0 || t.fee > 50)) return false;
    if (fe === 'mid'  && (t.fee <= 50 || t.fee > 200)) return false;
    if (fe === 'high' && t.fee <= 200) return false;
    if (fs !== 'all' && t.status !== fs) return false;
    return true;
  });
  grid.innerHTML = '';
  if (empty) empty.hidden = list.length > 0;
  list.forEach(t => {
    const card = document.createElement('div');
    card.className = 'tcard';
    const badge = t.status === 'active' ? 'badge-live'
      : t.status === 'registering' ? 'badge-open' : 'badge-soon';
    const statusLabel = t.status.charAt(0).toUpperCase() + t.status.slice(1);
    card.innerHTML = `
      <div class="title">${esc(t.name)}</div>
      <div class="meta">${t.format} · ${t.rounds || '—'} rounds</div>
      <div class="meta">${t.players}/${t.max} players · ${t.fee === 0 ? 'Free' : 'ZMW ' + t.fee}</div>
      <div class="meta"><span class="badge ${badge}">${statusLabel}</span></div>
      <button class="chess-hub-btn primary mt" style="width:100%" data-join="${t.id}">
        ${t.status === 'finished' ? 'View' : 'Join'}</button>`;
    grid.appendChild(card);
  });
  grid.querySelectorAll('[data-join]').forEach(btn =>
    btn.addEventListener('click', () => joinTournament(btn.dataset.join)));
}
function joinTournament(id) {
  const t = HubState.tournaments.find(x => x.id === id); if (!t) return;
  if (t.status === 'finished') { alert('This tournament is already finished.'); return; }
  if (t.players >= t.max) { alert('Tournament is full.'); return; }
  t.players++; t.mine = true;
  HubState.wallet.transactions.unshift({
    date: Date.now(), type:'entry', desc:t.name, amount:-t.fee, status:'completed' });
  HubState.wallet.balance -= t.fee;
  renderHubLobby(); renderHubMine(); renderHubWallet();
  alert(`Joined "${t.name}"!`);
}

/* ============================================================
   CREATE FORM
   ============================================================ */
function updatePrizePreview() {
  const el = $('#chessPrizePreview'); if (!el) return;
  const fee = parseFloat(($('#chessEntryFee') || {}).value) || 0;
  const max = parseInt(($('#chessMaxPlayers') || {}).value, 10) || 2;
  const pool = fee * max;
  const structure = ($('#chessPrizeStructure') || {}).value || 'top3-50-30-20';
  if (pool <= 0) { el.textContent = 'Prize pool: ZMW 0.00 (free tournament)'; return; }
  const splits = {
    'top3-50-30-20': [.5,.3,.2], 'top3-60-25-15': [.6,.25,.15],
    'top5': [.4,.25,.15,.1,.1], 'winner-takes-all': [1]
  }[structure] || [];
  el.innerHTML = `<strong>Prize pool: ZMW ${pool.toFixed(2)}</strong><br>` +
    splits.map((p,i) => `#${i+1}: ZMW ${(pool*p).toFixed(2)}`).join(' · ');
}
function showHubStatus(msg, type) {
  const el = $('#chessCreateStatus'); if (!el) return;
  el.hidden = false; el.textContent = msg;
  el.className = 'chess-hub-status ' + type;
}
function bindCreateForm() {
  const form = $('#chessCreateForm'); if (!form) return;
  ['chessEntryFee','chessMaxPlayers','chessPrizeStructure'].forEach(id => {
    const el = document.getElementById(id); if (el) el.addEventListener('input', updatePrizePreview);
  });
  updatePrizePreview();
  const priv = $('#chessPrivacy');
  if (priv) priv.addEventListener('change', e => {
    const row = $('#chessPasswordRow'); if (row) row.hidden = e.target.value !== 'private';
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = ($('#chessName').value || '').trim();
    if (!name) { showHubStatus('Name is required.', 'err'); return; }
    const t = {
      id: 'T-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
      name,
      format: $('#chessFormat').value,
      max: parseInt($('#chessMaxPlayers').value, 10) || 16,
      fee: parseFloat($('#chessEntryFee').value) || 0,
      prize: $('#chessPrizeStructure').value,
      rounds: parseInt($('#chessRounds').value, 10) || 5,
      startTime: $('#chessStartTime').value,
      privacy: $('#chessPrivacy').value,
      status: 'registering', players: 1, mine: true
    };
    HubState.tournaments.unshift(t);
    renderHubLobby(); renderHubMine();
    const share = $('#chessShareLink');
    if (share) share.value = location.origin + location.pathname + '?t=' + t.id;
    showHubStatus(`Tournament "${t.name}" created! Share code: ${t.id}`, 'ok');
    form.reset(); $('#chessPasswordRow').hidden = true; updatePrizePreview();
  });
}

/* ============================================================
   MINE / WALLET
   ============================================================ */
function renderHubMine() {
  const list = $('#chessMyList'); if (!list) return;
  const empty = $('#chessMyEmpty');
  const mine = HubState.tournaments.filter(t => t.mine);
  list.innerHTML = '';
  if (empty) empty.hidden = mine.length > 0;
  mine.forEach(t => {
    const card = document.createElement('div');
    card.className = 'tcard';
    card.innerHTML = `
      <div class="title">${esc(t.name)}</div>
      <div class="meta">${t.format} · Round ${t.rounds}</div>
      <div class="meta">${t.players}/${t.max} players</div>
      <div class="meta"><span class="badge ${
        t.status === 'active' ? 'badge-live' :
        t.status === 'registering' ? 'badge-open' : 'badge-soon'
      }">${t.status}</span></div>`;
    list.appendChild(card);
  });
  const active = mine.filter(t => t.status === 'active' || t.status === 'registering').length;
  const completed = mine.filter(t => t.status === 'finished').length;
  if ($('#chessMyActive')) $('#chessMyActive').textContent = active;
  if ($('#chessMyCompleted')) $('#chessMyCompleted').textContent = completed;
  if ($('#chessMyWinnings')) $('#chessMyWinnings').textContent = 'ZMW 0.00';
}
function renderHubWallet() {
  if ($('#chessWalletBalance'))
    $('#chessWalletBalance').textContent = 'ZMW ' + HubState.wallet.balance.toFixed(2);
  const body = $('#chessTxBody'); if (!body) return;
  const empty = $('#chessTxEmpty');
  body.innerHTML = '';
  if (empty) empty.hidden = HubState.wallet.transactions.length > 0;
  HubState.wallet.transactions.forEach(tx => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${new Date(tx.date).toLocaleDateString()}</td>
      <td>${esc(tx.type)}</td>
      <td>${esc(tx.desc)}</td>
      <td style="color:${tx.amount >= 0 ? 'var(--ch-ok)' : '#ff8888'}">
        ${tx.amount >= 0 ? '+' : ''}${tx.amount.toFixed(2)}</td>
      <td>${esc(tx.status)}</td>`;
    body.appendChild(tr);
  });
}

/* ============================================================
   PLAY TAB — with AI, clock, undo, flip, copy FEN/PGN
   ============================================================ */
function ensurePlayBoard() {
  if (HubState.playBoard) { HubState.playBoard.render(); return; }
  HubState.playGame = new Chess();
  HubState.playBoard = createBoard($('#chessBoard'), HubState.playGame, {
    onMove: () => {
      updateHubTurnLabel(); renderHubMoveHistory();
      if (HubState.computerEnabled &&
          HubState.playGame.turn() === HubState.computerColor &&
          !HubState.playGame.game_over()) {
        setTimeout(playHubComputerMove, 300);
      }
    }
  });
  updateHubTurnLabel(); renderHubMoveHistory(); updateHubClock(600);
}
function playHubComputerMove() {
  if (HubState.playGame.game_over()) return;
  const m = findBestMove(HubState.playGame, HubState.computerDifficulty);
  if (m) {
    HubState.playGame.move(m);
    HubState.playBoard.setLastMove({ from:m.from, to:m.to });
    HubState.playBoard.render();
    updateHubTurnLabel(); renderHubMoveHistory();
  }
}
function updateHubTurnLabel() {
  const el = $('#chessTurnLabel'); if (!el) return;
  if (HubState.playGame.game_over()) {
    let msg = 'Game over';
    if (HubState.playGame.in_checkmate())
      msg = (HubState.playGame.turn() === 'w' ? 'Black' : 'White') + ' wins';
    else if (HubState.playGame.in_draw()) msg = 'Draw';
    el.textContent = msg; el.className = 'chess-hub-turn over';
    const go = $('#chessGameOver'); if (go) {
      go.hidden = false;
      $('#chessGameOverText').textContent = msg;
      $('#chessGameOverSub').textContent = 'Reset the board or start a new game.';
    }
  } else {
    el.textContent = (HubState.playGame.turn() === 'w' ? 'White' : 'Black') +
      "'s Turn" + (HubState.playGame.in_check() ? ' — Check!' : '');
    el.className = 'chess-hub-turn' + (HubState.playGame.in_check() ? ' check' : '');
    const go = $('#chessGameOver'); if (go) go.hidden = true;
  }
}
function renderHubMoveHistory() {
  const box = $('#chessMoveHistory'); if (!box) return;
  const h = HubState.playGame.history();
  if (h.length === 0) { box.innerHTML = '<span class="chess-hub-muted">No moves yet</span>'; return; }
  box.innerHTML = h.map((m,i) => (i % 2 === 0 ? `<span style="color:#666">${i/2+1}.</span> ` : '') + m).join(' ');
  box.scrollTop = box.scrollHeight;
}
function updateHubClock(seconds) {
  const b = $('#chessClockBlack'), w = $('#chessClockWhite'); if (!b || !w) return;
  const mm = String(Math.floor(seconds/60)).padStart(2,'0');
  const ss = String(seconds % 60).padStart(2,'0');
  b.textContent = `${mm}:${ss}`; w.textContent = `${mm}:${ss}`;
}

/* ============================================================
   LIVE BOARD MODAL
   ============================================================ */
function initBoardModal() {
  const el = $('#chessBoardEl'); if (!el) return;
  if (HubState.boardBoard) { HubState.boardBoard.render(); return; }
  HubState.boardGame = new Chess();
  HubState.boardBoard = createBoard(el, HubState.boardGame, {
    onMove: () => {
      const log = $('#chessBoardLog'); if (!log) return;
      const h = HubState.boardGame.history();
      log.textContent = h.map((m,i) => (i%2===0 ? (i/2+1)+'. ' : '') + m).join(' ');
      log.scrollTop = log.scrollHeight;
    }
  });
  const log = $('#chessBoardLog'); if (log) log.textContent = 'Game started. White to move.';
  if ($('#chessWhitePlayer')) $('#chessWhitePlayer').textContent = 'You';
  if ($('#chessBlackPlayer')) $('#chessBlackPlayer').textContent = HubState.currentMatch.opponent;
  if ($('#chessWhiteRating')) $('#chessWhiteRating').textContent = '1500';
  if ($('#chessBlackRating')) $('#chessBlackRating').textContent = '1480';
}

/* ============================================================
   PUZZLES (embedded in hub — new "Puzzles" tab)
   ============================================================ */
function ensurePuzzleBoard() {
  if (HubState.puzzleBoard) { HubState.puzzleBoard.render(); return; }
  HubState.puzzleGame = new Chess(PUZZLES[0].fen);
  HubState.puzzleBoard = createBoard($('#chessPuzzleBoard'), HubState.puzzleGame, {
    onMove: handlePuzzleMove
  });
  loadPuzzle(0);
}
function loadPuzzle(i) {
  HubState.puzzleIndex = i;
  const p = PUZZLES[i];
  HubState.puzzleGame = new Chess(p.fen);
  HubState.puzzleBoard.setGame(HubState.puzzleGame);
  if ($('#chessPuzzleProgress'))
    $('#chessPuzzleProgress').textContent = (i+1) + ' / ' + PUZZLES.length;
  if ($('#chessPuzzlePrompt'))
    $('#chessPuzzlePrompt').textContent = 'Find the best move for ' +
      (HubState.puzzleGame.turn() === 'w' ? 'White' : 'Black') + '.';
  if ($('#chessPuzzleFeedback')) $('#chessPuzzleFeedback').innerHTML = '';
  if ($('#chessPuzzleRating')) $('#chessPuzzleRating').textContent = HubState.puzzleRating;
  if ($('#chessPuzzleSolved')) $('#chessPuzzleSolved').textContent = HubState.puzzleSolved;
}
function handlePuzzleMove(move) {
  const exp = PUZZLES[HubState.puzzleIndex].solution;
  const fb = $('#chessPuzzleFeedback');
  if (move.san === exp) {
    if (fb) fb.innerHTML = '<div class="alert alert-ok">✅ Correct!</div>';
    HubState.puzzleSolved++; HubState.puzzleRating += 15;
    if ($('#chessPuzzleSolved')) $('#chessPuzzleSolved').textContent = HubState.puzzleSolved;
    if ($('#chessPuzzleRating')) $('#chessPuzzleRating').textContent = HubState.puzzleRating;
    setTimeout(() => {
      if (HubState.puzzleIndex < PUZZLES.length - 1)
        loadPuzzle(HubState.puzzleIndex + 1);
    }, 1200);
  } else {
    if (fb) fb.innerHTML = '<div class="alert alert-err">❌ Not quite.</div>';
    HubState.puzzleGame.undo();
    HubState.puzzleBoard.setGame(HubState.puzzleGame);
  }
}

/* ============================================================
   ANALYSIS / TOOLS TAB (embedded in hub)
   ============================================================ */
function ensureToolBoard() {
  if (HubState.toolBoard) { HubState.toolBoard.render(); return; }
  HubState.toolGame = new Chess();
  HubState.toolBoard = createBoard($('#chessToolBoard'), HubState.toolGame, {
    onMove: () => renderToolMoves()
  });
  renderToolMoves();
}
function renderToolMoves() {
  const box = $('#chessToolMoves'); if (!box) return;
  const h = HubState.toolGame.history();
  if (h.length === 0) { box.innerHTML = '<span class="chess-hub-muted">No moves</span>'; return; }
  box.innerHTML = h.map((m,i) => (i%2===0 ? (i/2+1)+'. ' : '') + m).join(' ');
}

/* ============================================================
   BINDINGS
   ============================================================ */
function bindControls() {
  /* open/close */
  ['openHubBtn','heroOpenHub','homeHubCard','pageOpenHubBtn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', openHub);
  });
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-action]'); if (!t) return;
    const a = t.dataset.action;
    if (a === 'closeChessHub') closeHub();
    if (a === 'closeChessBoard') closeBoardModal();
    if (a === 'openWalletDeposit') {
      const v = parseFloat(prompt('Deposit amount (ZMW):', '50'));
      if (v > 0) {
        HubState.wallet.balance += v;
        HubState.wallet.transactions.unshift({
          date: Date.now(), type:'deposit', desc:'Wallet top-up',
          amount: v, status:'completed' });
        renderHubWallet();
      }
    }
  });
  $$('.chess-hub-modal, .chess-board-modal').forEach(m => {
    m.addEventListener('click', e => {
      if (e.target === m) { m.classList.remove('open'); m.hidden = true;
        document.body.style.overflow = ''; }
    });
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeHub(); closeBoardModal();
    }
  });

  /* filters */
  ['chessFilterFormat','chessFilterFee','chessFilterStatus'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', renderHubLobby);
  });
  const refresh = $('#chessRefreshBtn');
  if (refresh) refresh.addEventListener('click', renderHubLobby);

  /* join */
  const joinBtn = $('#chessJoinBtn');
  if (joinBtn) joinBtn.addEventListener('click', () => {
    const code = ($('#chessJoinCode').value || '').trim();
    if (!code) { alert('Enter a code.'); return; }
    const id = code.replace(/^.*[?&]t=/, '').replace(/^T-/, 'T-');
    const t = HubState.tournaments.find(x =>
      x.id.toLowerCase() === id.toLowerCase() ||
      x.id.toLowerCase() === ('T-' + id).toLowerCase());
    if (!t) { alert('Tournament not found. Check the code.'); return; }
    joinTournament(t.id);
  });
  const copyLink = $('#chessCopyLinkBtn');
  if (copyLink) copyLink.addEventListener('click', () => {
    const v = ($('#chessShareLink').value || '');
    if (!v) { alert('Create a tournament first.'); return; }
    copyText(v).then(() => alert('Link copied!'));
  });

  /* play tab controls */
  const flip = $('#chessFlipBtn');
  if (flip) flip.addEventListener('click', () =>
    HubState.playBoard && HubState.playBoard.flip());
  const copyFen = $('#chessCopyFenBtn');
  if (copyFen) copyFen.addEventListener('click', () =>
    copyText(HubState.playGame.fen()));
  const copyPgn = $('#chessCopyPgnBtn');
  if (copyPgn) copyPgn.addEventListener('click', () =>
    copyText(HubState.playGame.pgn()));
  const joinCasual = $('#chessJoinCasualBtn');
  if (joinCasual) joinCasual.addEventListener('click', () => {
    const room = ($('#chessCasualRoom').value || '').trim();
    if (!room) { alert('Enter a room name.'); return; }
    if ($('#chessRoomLabel')) $('#chessRoomLabel').textContent = room;
    if ($('#chessRoleLabel')) $('#chessRoleLabel').textContent = 'White';
    alert('Joined room "' + room + '" (local demo).');
  });
  const bannerPlay = $('#chessBannerPlayBtn');
  if (bannerPlay) bannerPlay.addEventListener('click', () => {
    $$('.chess-hub-tab').forEach(t => {
      const on = t.dataset.chessTab === 'play';
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.chess-hub-panel').forEach(p =>
      p.classList.toggle('active', p.dataset.chessPanel === 'play'));
    ensurePlayBoard();
  });

  /* live board modal controls */
  const resign = $('#chessResignBtn');
  if (resign) resign.addEventListener('click', () => {
    if (!confirm('Resign this game?')) return;
    if ($('#chessBoardLog')) $('#chessBoardLog').textContent =
      'You resigned. Black wins.';
  });
  const draw = $('#chessOfferDrawBtn');
  if (draw) draw.addEventListener('click', () => {
    if ($('#chessBoardLog')) $('#chessBoardLog').textContent =
      'Draw offer sent… (demo)';
  });

  /* puzzle controls */
  const next = $('#chessPuzzleNextBtn');
  if (next) next.addEventListener('click', () =>
    loadPuzzle((HubState.puzzleIndex + 1) % PUZZLES.length));
  const hint = $('#chessPuzzleHintBtn');
  if (hint) hint.addEventListener('click', () => {
    const fb = $('#chessPuzzleFeedback');
    if (fb) fb.innerHTML = '<div class="alert alert-info">💡 ' +
      PUZZLES[HubState.puzzleIndex].hint + '</div>';
  });
  const sol = $('#chessPuzzleSolutionBtn');
  if (sol) sol.addEventListener('click', () => {
    const fb = $('#chessPuzzleFeedback');
    if (fb) fb.innerHTML = '<div class="alert alert-info">Solution: ' +
      PUZZLES[HubState.puzzleIndex].solution + '</div>';
  });

  /* tools controls */
  const loadFen = $('#chessLoadFenBtn');
  if (loadFen) loadFen.addEventListener('click', () => {
    const f = ($('#chessFenInput').value || '').trim(); if (!f) return;
    try {
      HubState.toolGame.load(f);
      HubState.toolBoard.setGame(HubState.toolGame);
      renderToolMoves();
    } catch (e) { alert('Invalid FEN: ' + e.message); }
  });
  const copyFenTool = $('#chessCopyFenToolBtn');
  if (copyFenTool) copyFenTool.addEventListener('click', () => {
    if ($('#chessFenInput')) $('#chessFenInput').value = HubState.toolGame.fen();
    copyText(HubState.toolGame.fen());
  });
  const loadPgn = $('#chessLoadPgnBtn');
  if (loadPgn) loadPgn.addEventListener('click', () => {
    const p = ($('#chessPgnInput').value || '').trim(); if (!p) return;
    try {
      HubState.toolGame.load_pgn(p);
      HubState.toolBoard.setGame(HubState.toolGame);
      renderToolMoves();
    } catch (e) { alert('Invalid PGN: ' + e.message); }
  });
  const toolReset = $('#chessToolResetBtn');
  if (toolReset) toolReset.addEventListener('click', () => {
    HubState.toolGame.reset();
    HubState.toolBoard.setGame(HubState.toolGame);
    renderToolMoves();
  });
}

/* ============================================================
   INIT
   ============================================================ */
function init() {
  bindTabs();
  bindCreateForm();
  bindControls();
  updateHubBanner();
  if ($('#chessHubModal')) renderHubLobby();
}
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', init);
else init();

window.ZBSChess = {
  HubState, openHub, closeHub, openBoardModal, closeBoardModal,
  createBoard, findBestMove, PUZZLES
};
})();