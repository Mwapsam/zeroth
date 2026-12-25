/* ═══════════════════════════════════════════════════════════════════════
   ZBS BET HUB — js/bet-hub.js (v6.2 — Fully Responsive Games & Chess)
   ─────────────────────────────────────────────────────────────────────
   Fixes & Improvements:
   • Touch-friendly pointerdown + capture-phase click delegation
   • Responsive Online Games grid & Chess Hub layout support
   • Fixed dark-on-dark game card titles (readable contrast + hover)
   • Chess board responsive square scaling + touch-action optimization
   • Prevented mobile double-tap zoom / scroll conflicts on squares
   • All button IDs & data-* attributes preserved
   ─────────────────────────────────────────────────────────────────────
   Requires: css/bet-hub.css, css/chess-hub.css
   ═══════════════════════════════════════════════════════════════════════ */
(() => {
"use strict";

if (window.ZBSBetHub && window.ZBSBetHub.__v62) {
  console.log("[ZBSBetHub v6.2] already loaded");
  return;
}

/* ── Helpers ──────────────────────────────────────────────────── */
const $   = (s, r = document) => r.querySelector(s);
const $$  = (s, r = document) => Array.from(r.querySelectorAll(s));
const fmt = n => "ZMW " + Number(n || 0).toFixed(2);
const num = v => { const n = Number(String(v ?? "").replace(/[^\d.-]/g, "")); return Number.isFinite(n) ? n : 0; };
const uid = (p = "id_") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));

const openEl  = id => { const m = typeof id === "string" ? $(id) : id; if (m) { m.hidden = false; m.classList.add("is-open"); } };
const closeEl = id => { const m = typeof id === "string" ? $(id) : id; if (m) { m.hidden = true;  m.classList.remove("is-open"); } };

let toastTimer = null;
function toast(msg) {
  if (typeof window.showToast === "function") {
    try { return window.showToast(msg); } catch (_) {}
  }
  const el = $("#toast");
  if (!el) { console.log("[toast]", msg); return; }
  el.textContent = msg;
  el.classList.add("show", "on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show", "on"), 2600);
}

function setStatus(el, msg, type = "err") {
  if (!el) return;
  if (!msg) { el.hidden = true; el.textContent = ""; el.className = "bet-hub-status"; return; }
  el.hidden = false;
  el.textContent = msg;
  el.className = "bet-hub-status " + type;
}

/* ── Config ─────────────────────────────────────────────────── */
const CFG = {
  MIN_STAKE: 10,
  MAX_SLIP: 20,
  PLATFORM_FEE: 0.05,
  STORAGE_KEY: "zbs_hub_v62",
  CHESS_KEY: "zbs_chess_v62",
  COMPANIES_KEY: "zbs_companies_v62",
  SCHEMA: 8,
};

/* ── PVP Events ──────────────────────────────────────────────── */
const PVP_EVENTS = [
  { id:"e1", icon:"⚽", name:"Zambia vs Malawi",   meta:"AFCON Qualifier · Sat 15:00",
    outcomes:[{key:"home",label:"Home",odds:1.90},{key:"draw",label:"Draw",odds:3.10},{key:"away",label:"Away",odds:2.30}] },
  { id:"e2", icon:"⚽", name:"Arsenal vs Chelsea", meta:"Premier League · Sun 18:30",
    outcomes:[{key:"home",label:"Home",odds:2.10},{key:"draw",label:"Draw",odds:3.40},{key:"away",label:"Away",odds:2.90}] },
  { id:"e3", icon:"🏀", name:"Lakers vs Celtics", meta:"NBA · Mon 03:00",
    outcomes:[{key:"home",label:"Lakers",odds:1.75},{key:"away",label:"Celtics",odds:2.05}] },
];

/* ── Games ───────────────────────────────────────────────────── */
const GAMES = [
  { id:"checkers", icon:"⚪", name:"Checkers",    desc:"Classic 8×8 draughts. Fast 5-minute rounds." },
  { id:"ludo",     icon:"🎲", name:"Ludo",        desc:"Race your tokens home against up to three rivals." },
  { id:"words",    icon:"🔤", name:"Word Duel",   desc:"Head-to-head word building, 3-minute turns." },
  { id:"pool",     icon:"🎱", name:"8-Ball Pool", desc:"Sink the black last to take the pot." },
  { id:"ttt",      icon:"❌", name:"Tic-Tac-Toe", desc:"Best of five. Fast and brutal." },
  { id:"chess",    icon:"♟️", name:"Chess",       desc:"Casual or tournament play on the ZBS engine." },
];

/* ── Betting Companies ──────────────────────────────────────── */
const SEED_COMPANIES = [
  { id:"zbs",         name:"ZBS Bet",      icon:"🦁", tagline:"Local · Fast payout",  tags:["Local","Fast"],     events:[{ id:"zbs-e1", icon:"⚽", name:"Zambia vs Malawi", meta:"AFCON Qualifier", outcomes:[{label:"Home",odds:1.95},{label:"Draw",odds:3.20},{label:"Away",odds:2.40}] }] },
  { id:"betway",      name:"Betway",       icon:"🟢", tagline:"Premium · Aviator",    tags:["Premium","Aviator"], events:[{ id:"bw-e1",  icon:"⚽", name:"Arsenal vs Chelsea", meta:"Premier League", outcomes:[{label:"Home",odds:2.10},{label:"Draw",odds:3.40},{label:"Away",odds:2.90}] }] },
  { id:"sportpesa",   name:"SportPesa",    icon:"⚡", tagline:"Jackpot · Kenya",      tags:["Jackpot","Fast"],    events:[{ id:"sp-e1",  icon:"⚽", name:"Gor Mahia vs AFC Leopards", meta:"Kenyan Premier", outcomes:[{label:"Home",odds:1.85},{label:"Draw",odds:3.10},{label:"Away",odds:2.60}] }] },
  { id:"1xbet",       name:"1xBet",        icon:"1️⃣", tagline:"Global · Live",        tags:["Global","Live"],     events:[{ id:"1x-e1",  icon:"🏆", name:"Featured Match", meta:"Global markets", outcomes:[{label:"Home Win",odds:1.90},{label:"Draw",odds:3.10},{label:"Away Win",odds:2.30}] }] },
  { id:"bet9ja",      name:"Bet9ja",       icon:"🇳🇬", tagline:"Nigeria · Odds",       tags:["Nigeria","Odds"],    events:[{ id:"b9-e1",  icon:"⚽", name:"Enyimba vs Kano Pillars", meta:"NPFL", outcomes:[{label:"Home",odds:2.00},{label:"Draw",odds:3.00},{label:"Away",odds:2.80}] }] },
  { id:"premierbet",  name:"Premier Bet",  icon:"🏅", tagline:"Africa · Live",        tags:["Africa","Live"],     events:[{ id:"pb-e1",  icon:"⚽", name:"Big Bullets vs Silver Strikers", meta:"Malawi Super League", outcomes:[{label:"Home",odds:2.20},{label:"Draw",odds:3.10},{label:"Away",odds:2.70}] }] },
  { id:"betika",      name:"Betika",       icon:"🎯", tagline:"Jackpot · Fast",       tags:["Jackpot","Fast"],    events:[{ id:"bk-e1",  icon:"⚽", name:"Bandari vs Tusker", meta:"Kenyan Premier", outcomes:[{label:"Home",odds:2.30},{label:"Draw",odds:2.90},{label:"Away",odds:2.50}] }] },
  { id:"mozzart",     name:"Mozzart Bet",  icon:"🐐", tagline:"Bonus · Reliable",     tags:["Bonus","Reliable"],  events:[{ id:"mz-e1",  icon:"⚽", name:"Red Arrows vs ZESCO United", meta:"Zambia Super League", outcomes:[{label:"Home",odds:2.15},{label:"Draw",odds:3.05},{label:"Away",odds:2.85}] }] },
  { id:"parimatch",   name:"Parimatch",    icon:"🌍", tagline:"Global · eSports",     tags:["Global","eSports"],  events:[{ id:"pm-e1",  icon:"🎮", name:"Team A vs Team B", meta:"eSports · Dota 2", outcomes:[{label:"Team A",odds:1.80},{label:"Team B",odds:2.00}] }] },
  { id:"williamhill", name:"William Hill", icon:"👑", tagline:"UK · Trusted",         tags:["UK","Trusted"],      events:[{ id:"wh-e1",  icon:"⚽", name:"Man Utd vs Liverpool", meta:"Premier League", outcomes:[{label:"Home",odds:2.80},{label:"Draw",odds:3.50},{label:"Away",odds:2.20}] }] },
];

/* ── Prize splits ───────────────────────────────────────────── */
const PRIZE_SPLITS = {
  "top3-50-30-20": [50, 30, 20],
  "top3-60-25-15": [60, 25, 15],
  "top5":          [40, 25, 15, 10, 10],
  "wta":           [100],
};

/* ── Seed tournaments ───────────────────────────────────────── */
const SEED_TOURNAMENTS = [
  { id:"t1", name:"Lusaka Blitz Open",          format:"blitz",     max:16, players:11, fee:20,  prize:"top3-50-30-20", start:"2026-06-13T15:00", status:"registering" },
  { id:"t2", name:"Copperbelt Bullet Sprint",   format:"bullet",    max:32, players:24, fee:10,  prize:"top5",          start:"2026-06-13T16:30", status:"registering" },
  { id:"t3", name:"ZBS Classical Championship", format:"classical", max:8,  players:8,  fee:200, prize:"wta",           start:"2026-06-14T10:00", status:"active" },
];

/* ── STATE ─────────────────────────────────────────────────── */
const defaultState = () => ({
  schema: CFG.SCHEMA,
  wallet: 1250,
  totalWon: 0,
  selectedCompanies: ["zbs", "betway", "sportpesa", "1xbet"],
  activeCompanyId: "1xbet",
  slip: [],
  bets: [],
  history: [],
});

const defaultChess = () => ({
  tournaments: SEED_TOURNAMENTS.map(t => ({ ...t })),
  mine: [],
  tx: [],
});

let state = defaultState();
let chessState = defaultChess();
let companies = [];

function loadAll() {
  try {
    const raw = localStorage.getItem(CFG.STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      state = { ...defaultState(), ...s };
      state.schema = CFG.SCHEMA;
      state.slip = Array.isArray(state.slip) ? state.slip.filter(s => Number(s.odds) > 0) : [];
      state.bets = Array.isArray(state.bets) ? state.bets : [];
      state.history = Array.isArray(state.history) ? state.history : [];
      state.selectedCompanies = Array.isArray(state.selectedCompanies) && state.selectedCompanies.length
        ? state.selectedCompanies
        : ["zbs", "betway", "sportpesa", "1xbet"];
    }
  } catch (_) {}
  try {
    const raw = localStorage.getItem(CFG.CHESS_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      chessState = { ...defaultChess(), ...c };
    }
  } catch (_) {}
  try {
    const raw = localStorage.getItem(CFG.COMPANIES_KEY);
    companies = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(companies) || !companies.length) companies = SEED_COMPANIES.map(c => ({ ...c }));
  } catch (_) {
    companies = SEED_COMPANIES.map(c => ({ ...c }));
  }
}

let _saveT1, _saveT2, _saveT3;
function saveState()     { clearTimeout(_saveT1); _saveT1 = setTimeout(() => { try { localStorage.setItem(CFG.STORAGE_KEY, JSON.stringify(state)); } catch(_){} }, 180); }
function saveChess()     { clearTimeout(_saveT2); _saveT2 = setTimeout(() => { try { localStorage.setItem(CFG.CHESS_KEY, JSON.stringify(chessState)); } catch(_){} }, 180); }
function saveCompanies() { clearTimeout(_saveT3); _saveT3 = setTimeout(() => { try { localStorage.setItem(CFG.COMPANIES_KEY, JSON.stringify(companies)); } catch(_){} }, 180); }

/* ── WALLET ─────────────────────────────────────────────────── */
function debit(amount, meta = {}) {
  amount = Number(amount);
  if (!Number.isFinite(amount) || amount <= 0) return { ok:false, reason:"Invalid amount" };
  if (amount > state.wallet) return { ok:false, reason:"Insufficient balance" };
  state.wallet = +(state.wallet - amount).toFixed(2);
  saveState();
  renderWallet();
  syncChessWallet();
  try { window.dispatchEvent(new CustomEvent("zbs:wallet", { detail:{ action:"debit", amount, balance:state.wallet, meta } })); } catch(_){}
  return { ok:true, balance:state.wallet };
}
function credit(amount, meta = {}) {
  amount = Number(amount);
  if (!Number.isFinite(amount) || amount <= 0) return { ok:false };
  state.wallet = +(state.wallet + amount).toFixed(2);
  saveState();
  renderWallet();
  syncChessWallet();
  try { window.dispatchEvent(new CustomEvent("zbs:wallet", { detail:{ action:"credit", amount, balance:state.wallet, meta } })); } catch(_){}
  return { ok:true, balance:state.wallet };
}
function syncChessWallet() {
  const el = $("#chessWalletBalance");
  if (el) el.textContent = fmt(state.wallet);
}

/* ═══════════════════════════════════════════════════════════════
   BET HUB RENDERING
   ═══════════════════════════════════════════════════════════════ */
function renderWallet() {
  const b = $("#betWalletBalance");
  if (b) {
    const inner = b.querySelector(".bet-hub-wallet-value, .bet-wallet-amount");
    if (inner) inner.textContent = fmt(state.wallet);
    else b.textContent = fmt(state.wallet);
  }
  const a = $("#betActiveCount"); if (a) a.textContent = state.bets.filter(x => x.status === "pending" || x.status === "live").length;
  const t = $("#betTotalWon");    if (t) t.textContent = fmt(state.totalWon);
  const p = $("#betPvpCount");    if (p) p.textContent = PVP_EVENTS.length;
  const m = $("#betMyBetsCount"); if (m) m.textContent = state.bets.length;
  syncChessWallet();
}

function renderPvp() {
  const el = $("#betPvpEventsList"); if (!el) return;
  el.innerHTML = PVP_EVENTS.map(ev => `
    <div class="bet-event-card bet-pvp-event">
      <div class="bet-event-head">
        <div class="bet-event-icon">${esc(ev.icon)}</div>
        <div class="bet-event-info">
          <span class="bet-event-name">${esc(ev.name)}</span>
          <span class="bet-event-meta">${esc(ev.meta)}</span>
        </div>
      </div>
      <div class="bet-outcomes">
        ${ev.outcomes.map(o => `
          <button type="button" class="bet-outcome-btn"
                  data-pvp-event="${esc(ev.id)}"
                  data-pvp-pick="${esc(o.key)}"
                  data-pvp-label="${esc(o.label)}"
                  data-pvp-odds="${o.odds}"
                  data-pvp-name="${esc(ev.name)}"
                  data-pvp-icon="${esc(ev.icon)}"
                  data-pvp-meta="${esc(ev.meta)}">
            <span class="bet-outcome-label">${esc(o.label)}</span>
            <span class="bet-outcome-odds">${Number(o.odds).toFixed(2)}</span>
          </button>`).join("")}
      </div>
    </div>`).join("");
}

function renderCompanySelect() {
  const sel = $("#betCompanySelect"); if (!sel) return;
  const selected = state.selectedCompanies || [];
  sel.innerHTML = '<option value="">Add a betting company…</option>' +
    companies.map(c => `<option value="${esc(c.id)}" ${selected.includes(c.id) ? "disabled" : ""}>${esc(c.icon || "🎯")} ${esc(c.name)}${selected.includes(c.id) ? " ✓" : ""}</option>`).join("");
}

function renderCompanyChips() {
  const wrap = $("#betCompanyChips") || $("#betSelectedChips"); if (!wrap) return;
  const selected = state.selectedCompanies || [];
  wrap.innerHTML = selected.map(id => {
    const c = companies.find(x => x.id === id);
    if (!c) return "";
    return `<button type="button"
              class="bet-company-chip ${state.activeCompanyId === c.id ? "is-active" : ""}"
              data-company-chip="${esc(c.id)}"
              aria-pressed="${state.activeCompanyId === c.id}">
      <span class="bet-company-icon">${esc(c.icon || "🎯")}</span>
      <span class="bet-company-chip-name">${esc(c.name)}</span>
      <span class="chip-remove" data-remove-company="${esc(c.id)}" title="Remove" role="button">&times;</span>
    </button>`;
  }).join("");
  const countEl = $("#betCompanySelectedCount");
  if (countEl) countEl.textContent = selected.length;
}

function renderCompanyEvents() {
  const wrap = $("#betCompanyEventsList"); if (!wrap) return;
  const selected = state.selectedCompanies || [];
  const active = state.activeCompanyId;
  const list = selected.length
    ? companies.filter(c => selected.includes(c.id) && (active === "all" || !active || c.id === active))
    : [];

  if (!list.length) {
    wrap.innerHTML = `<div class="bet-hub-empty"><i class="fas fa-building"></i><p>Add a betting company to see events.</p></div>`;
    return;
  }

  wrap.innerHTML = list.map(company => {
    const events = company.events?.length ? company.events : [{
      id: uid("evt_"), icon: "⚽", name: "Featured Match", meta: company.tagline || "",
      outcomes: [
        { label: "Home Win", odds: 1.90 },
        { label: "Draw",     odds: 3.10 },
        { label: "Away Win", odds: 2.30 },
      ],
    }];
    return `
      <div class="bet-company-block" data-company-block="${esc(company.id)}">
        <div class="bet-company-block-head">
          <div class="bet-company-block-icon">${esc(company.icon || "🎯")}</div>
          <div class="bet-company-block-info">
            <strong>${esc(company.name)}</strong>
            ${company.tagline ? `<small>${esc(company.tagline)}</small>` : ""}
          </div>
        </div>
        ${events.map(evt => `
          <div class="bet-event-card">
            <div class="bet-event-head">
              <div class="bet-event-icon">${esc(evt.icon || "⚽")}</div>
              <div class="bet-event-info">
                <span class="bet-event-name">${esc(evt.name)}</span>
                <span class="bet-event-meta">${esc(evt.meta || "")}</span>
              </div>
            </div>
            <div class="bet-outcomes">
              ${(evt.outcomes || []).map(o => `
                <button type="button" class="bet-outcome-btn"
                        data-add-event="${esc(evt.id || "")}"
                        data-add-event-name="${esc(evt.name || "")}"
                        data-add-company="${esc(company.id)}"
                        data-add-label="${esc(o.label)}"
                        data-add-odds="${o.odds}">
                  <span class="bet-outcome-label">${esc(o.label)}</span>
                  <span class="bet-outcome-odds">${Number(o.odds).toFixed(2)}</span>
                </button>`).join("")}
            </div>
          </div>`).join("")}
      </div>`;
  }).join("");
}

function renderSlip() {
  const summary = $("#betSlipSummary");
  const itemsEl = $("#betSlipItems");
  const totalsEl = $("#betSlipTotals");
  if (!summary || !itemsEl || !totalsEl) return;
  if (!state.slip.length) { summary.hidden = true; return; }
  summary.hidden = false;
  itemsEl.innerHTML = state.slip.map((s, i) => `
    <div class="bet-slip-item">
      <div class="bet-slip-item-info">
        <span class="bet-slip-item-name">${esc(s.label)} · <b>${Number(s.odds).toFixed(2)}</b></span>
        <span class="bet-slip-item-meta">${esc(s.eventName)} · ${esc(s.companyName)}</span>
      </div>
      <button class="bet-slip-item-remove" type="button" data-slip-remove="${i}" aria-label="Remove">&times;</button>
    </div>`).join("");
  const combined = state.slip.reduce((a, s) => a * Number(s.odds || 1), 1);
  const stake = CFG.MIN_STAKE;
  const potential = stake * combined;
  totalsEl.innerHTML = `
    <div class="bet-slip-total-row">
      <span>${state.slip.length} selection${state.slip.length > 1 ? "s" : ""}</span>
      <strong>${combined.toFixed(2)}</strong>
    </div>
    <div class="bet-slip-total-row">
      <span>Stake (min)</span>
      <strong>${fmt(stake)}</strong>
    </div>
    <div class="bet-slip-total-row bet-slip-total-potential">
      <span>Potential win</span>
      <strong>${fmt(potential)}</strong>
    </div>`;
}

function renderMyBets() {
  const list = $("#betMyBetsList"), empty = $("#betMyBetsEmpty");
  if (!list) return;
  if (!state.bets.length) { list.innerHTML = ""; if (empty) empty.hidden = false; return; }
  if (empty) empty.hidden = true;
  list.innerHTML = state.bets.map(b => `
    <div class="bet-bet-row">
      <div class="bet-bet-row-icon">${b.type === "pvp" ? "🤝" : b.type === "game" ? "🎮" : "🧾"}</div>
      <div>
        <div class="bet-bet-row-title">${esc(b.title)}</div>
        <div class="bet-bet-row-meta">${esc(b.detail || "")}</div>
      </div>
      <div class="bet-bet-row-amt">
        <b>${fmt(b.potential)}</b>
        <span class="bet-pill ${esc(b.status)}">${esc(b.status)}</span>
      </div>
    </div>`).join("");
}

/* ── RESPONSIVE GAMES GRID RENDERER ── */
function renderGames() {
  const el = $("#betGamesGrid"); if (!el) return;
  el.innerHTML = GAMES.map(g => `
    <button type="button" class="bet-game-card" data-game="${esc(g.id)}" role="button" tabindex="0" aria-label="Play ${esc(g.name)}">
      <span class="bet-game-card-icon" aria-hidden="true">${esc(g.icon)}</span>
      <span class="bet-game-card-name">${esc(g.name)}</span>
      <span class="bet-game-card-desc">${esc(g.desc)}</span>
    </button>`).join("");
}

function renderHistory() {
  const stats = $("#betHistoryStats"), list = $("#betHistoryList"), empty = $("#betHistoryEmpty");
  if (stats) {
    stats.innerHTML = `
      <div class="bet-hub-stat-card"><span>Settled</span><strong>${state.history.length}</strong></div>
      <div class="bet-hub-stat-card"><span>Won</span><strong>${state.history.filter(h => h.status === "won").length}</strong></div>
      <div class="bet-hub-stat-card"><span>Total Won</span><strong>${fmt(state.totalWon)}</strong></div>`;
  }
  if (!list) return;
  if (!state.history.length) { list.innerHTML = ""; if (empty) empty.hidden = false; return; }
  if (empty) empty.hidden = true;
  list.innerHTML = state.history.map(h => `
    <div class="bet-bet-row">
      <div class="bet-bet-row-icon">${h.status === "won" ? "🏆" : h.status === "pending" ? "⏳" : "❌"}</div>
      <div>
        <div class="bet-bet-row-title">${esc(h.title)}</div>
        <div class="bet-bet-row-meta">${esc(h.detail || "")}</div>
      </div>
      <div class="bet-bet-row-amt">
        <b>${fmt(h.amount)}</b>
        <span class="bet-pill ${esc(h.status)}">${esc(h.status)}</span>
      </div>
    </div>`).join("");
}

function renderAll() {
  renderWallet();
  renderPvp();
  renderCompanySelect();
  renderCompanyChips();
  renderCompanyEvents();
  renderSlip();
  renderMyBets();
  renderGames();
  saveState();
}

/* ═══════════════════════════════════════════════════════════════
   CHESS ENGINE
   ═══════════════════════════════════════════════════════════════ */
const ChessRules = (() => {
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
  const GLYPH = { p:"♟", n:"♞", b:"♝", r:"♜", q:"♛", k:"♚" };
  const KNIGHT = [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
  const KING   = [[0,1],[1,0],[0,-1],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]];
  const ROOK   = [[0,1],[1,0],[0,-1],[-1,0]];
  const BISHOP = [[1,1],[1,-1],[-1,1],[-1,-1]];
  const QUEEN  = [...ROOK, ...BISHOP];
  const isWhite = p => p === p.toUpperCase();
  const other   = t => (t === "w" ? "b" : "w");
  const inside  = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

  function fromFen(fen) {
    const b = new Array(64).fill(null); let i = 0;
    for (const ch of fen.split(" ")[0]) {
      if (ch === "/") continue;
      if (ch >= "1" && ch <= "8") i += Number(ch);
      else b[i++] = ch;
    }
    return b;
  }
  function toFen(board, turn) {
    let fen = "";
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let c = 0; c < 8; c++) {
        const p = board[r * 8 + c];
        if (!p) { empty++; continue; }
        if (empty) { fen += empty; empty = 0; }
        fen += isWhite(p) ? p.toUpperCase() : p.toLowerCase();
      }
      if (empty) fen += empty;
      if (r < 7) fen += "/";
    }
    return fen + " " + turn + " - - 0 1";
  }
  function pseudo(board, turn) {
    const out = [];
    for (let i = 0; i < 64; i++) {
      const piece = board[i];
      if (!piece || isWhite(piece) !== (turn === "w")) continue;
      const type = piece.toLowerCase(), r = i >> 3, c = i & 7;
      const push = (rr, cc) => {
        if (!inside(rr, cc)) return false;
        const to = rr * 8 + cc, target = board[to];
        if (target && isWhite(target) === isWhite(piece)) return false;
        out.push({ from: i, to });
        return !target;
      };
      if (type === "p") {
        const dir = isWhite(piece) ? -1 : 1;
        const one = r + dir;
        if (inside(one, c) && !board[one * 8 + c]) out.push({ from: i, to: one * 8 + c });
        for (const dc of [-1, 1]) {
          const rr = r + dir, cc = c + dc;
          if (!inside(rr, cc)) continue;
          const target = board[rr * 8 + cc];
          if (target && isWhite(target) !== isWhite(piece)) out.push({ from: i, to: rr * 8 + cc });
        }
      } else if (type === "n" || type === "k") {
        for (const [dr, dc] of (type === "n" ? KNIGHT : KING)) push(r + dr, c + dc);
      } else {
        const dirs = type === "r" ? ROOK : type === "b" ? BISHOP : QUEEN;
        for (const [dr, dc] of dirs) {
          let rr = r + dr, cc = c + dc;
          while (push(rr, cc)) { rr += dr; cc += dc; }
        }
      }
    }
    return out;
  }
  function apply(board, move) {
    const n = board.slice();
    n[move.to] = n[move.from];
    n[move.from] = null;
    return n;
  }
  function inCheck(board, turn) {
    const king = board.indexOf(turn === "w" ? "K" : "k");
    if (king < 0) return false;
    return pseudo(board, other(turn)).some(m => m.to === king);
  }
  function legal(board, turn) {
    return pseudo(board, turn).filter(m => !inCheck(apply(board, m), turn));
  }
  return { START, GLYPH, isWhite, other, fromFen, toFen, legal, apply, inCheck };
})();

const boardState = {
  squares: null, turn: "w", selected: -1, moves: [], history: [], over: false,
  flipped: false, mode: "ai", aiLevel: 2,
  whiteTime: 600, blackTime: 600, activeClock: "w", clockInterval: null,
};

function initChessBoard() {
  boardState.squares = ChessRules.fromFen(ChessRules.START);
  boardState.turn = "w";
  boardState.selected = -1;
  boardState.moves = [];
  boardState.history = [];
  boardState.over = false;
  boardState.whiteTime = 600;
  boardState.blackTime = 600;
  boardState.activeClock = "w";
  renderChessBoard();
  updateChessClocks();
  updateChessStatus("White to move");
  startChessClock();
  const over = $("#chessGameOver"); if (over) over.hidden = true;
}

function renderChessBoard() {
  const el = $("#chessBoard"); if (!el) return;
  if (!boardState.squares) initChessBoard();
  const rows = boardState.flipped ? [7,6,5,4,3,2,1,0] : [0,1,2,3,4,5,6,7];
  const cols = boardState.flipped ? [7,6,5,4,3,2,1,0] : [0,1,2,3,4,5,6,7];

  el.innerHTML = "";
  for (const r of rows) {
    for (const c of cols) {
      const i = r * 8 + c;
      const dark = (r + c) % 2 === 1;
      const sq = document.createElement("div");
      sq.className = "chess-square " + (dark ? "dark" : "light");
      sq.dataset.square = i;
      sq.dataset.r = r;
      sq.dataset.c = c;
      sq.setAttribute("role", "button");
      sq.setAttribute("tabindex", "-1");

      if (i === boardState.selected) sq.classList.add("selected");
      const target = boardState.moves.find(m => m.to === i);
      if (target) sq.classList.add(boardState.squares[i] ? "capture" : "move");

      const piece = boardState.squares[i];
      if (piece) {
        const span = document.createElement("span");
        span.className = "chess-piece " + (ChessRules.isWhite(piece) ? "white" : "black");
        span.textContent = ChessRules.GLYPH[piece.toLowerCase()];
        sq.appendChild(span);
      }
      el.appendChild(sq);
    }
  }

  const log = $("#chessMoveList") || $("#chessHistory");
  if (log) {
    log.innerHTML = boardState.history.length
      ? boardState.history.map(m => `<span class="chess-log-mv">${esc(m)}</span>`).join("")
      : `<span style="color:var(--muted)">No moves yet</span>`;
  }
}

const squareName = i => "abcdefgh"[i & 7] + (8 - (i >> 3));

function onSquareClick(idx) {
  if (boardState.over) return;
  if (boardState.mode === "ai" && boardState.turn === "b") return;
  if (boardState.selected >= 0) {
    const move = boardState.moves.find(m => m.to === idx);
    if (move) { playChessMove(move); return; }
  }
  const piece = boardState.squares[idx];
  if (piece && ChessRules.isWhite(piece) === (boardState.turn === "w")) {
    boardState.selected = idx;
    boardState.moves = ChessRules.legal(boardState.squares, boardState.turn).filter(m => m.from === idx);
  } else {
    boardState.selected = -1;
    boardState.moves = [];
  }
  renderChessBoard();
}

function playChessMove(move) {
  boardState.history.push(squareName(move.from) + squareName(move.to));
  boardState.squares = ChessRules.apply(boardState.squares, move);
  const movedPiece = boardState.squares[move.to];
  if (movedPiece && movedPiece.toLowerCase() === "p") {
    const row = move.to >> 3;
    if ((movedPiece === "P" && row === 0) || (movedPiece === "p" && row === 7)) {
      boardState.squares[move.to] = ChessRules.isWhite(movedPiece) ? "Q" : "q";
    }
  }
  boardState.turn = ChessRules.other(boardState.turn);
  boardState.activeClock = boardState.turn;
  boardState.selected = -1;
  boardState.moves = [];

  const replies = ChessRules.legal(boardState.squares, boardState.turn);
  if (!replies.length) {
    boardState.over = true;
    const msg = ChessRules.inCheck(boardState.squares, boardState.turn) ? "Checkmate!" : "Stalemate — draw";
    updateChessStatus(msg);
    toast(msg);
  } else if (ChessRules.inCheck(boardState.squares, boardState.turn)) {
    updateChessStatus((boardState.turn === "w" ? "White" : "Black") + " is in CHECK!");
  } else {
    updateChessStatus((boardState.turn === "w" ? "White" : "Black") + " to move");
  }
  renderChessBoard();

  if (boardState.mode === "ai" && boardState.turn === "b" && !boardState.over) {
    setTimeout(aiChessMove, 450);
  }
}

function aiChessMove() {
  if (boardState.over) return;
  const all = ChessRules.legal(boardState.squares, "b");
  if (!all.length) return;
  const captures = all.filter(m => boardState.squares[m.to]);
  const pool = captures.length && boardState.aiLevel >= 2 ? captures : all;
  const move = pool[Math.floor(Math.random() * pool.length)];
  playChessMove(move);
}

function updateChessStatus(msg) {
  const el = $("#chessStatusMsg");
  if (el) el.textContent = msg;
}

function formatClock(s) {
  const m = Math.floor(s / 60), sec = s % 60;
  return m + ":" + (sec < 10 ? "0" : "") + sec;
}
function updateChessClocks() {
  const wEl = $("#chessWhiteClock"), bEl = $("#chessBlackClock");
  if (wEl) wEl.textContent = formatClock(boardState.whiteTime);
  if (bEl) bEl.textContent = formatClock(boardState.blackTime);
  wEl?.classList.toggle("active-clock", boardState.activeClock === "w");
  bEl?.classList.toggle("active-clock", boardState.activeClock === "b");
}
function startChessClock() {
  clearInterval(boardState.clockInterval);
  boardState.clockInterval = setInterval(() => {
    if (boardState.over) return;
    if (boardState.activeClock === "w") boardState.whiteTime = Math.max(0, boardState.whiteTime - 1);
    else boardState.blackTime = Math.max(0, boardState.blackTime - 1);
    updateChessClocks();
    if (boardState.whiteTime === 0) { boardState.over = true; updateChessStatus("Black wins on time"); }
    if (boardState.blackTime === 0) { boardState.over = true; updateChessStatus("White wins on time"); }
  }, 1000);
}

/* ═══════════════════════════════════════════════════════════════
   CHESS HUB TOURNAMENTS / WALLET
   ═══════════════════════════════════════════════════════════════ */
function renderChessTournaments() {
  const grid = $("#chessTournamentGrid") || $("#chessLobbyGrid"); if (!grid) return;
  const fmtF = $("#chessFilterFormat")?.value || "";
  const feeF = $("#chessFilterFee")?.value || "";
  const stF  = $("#chessFilterStatus")?.value || "all";
  const list = chessState.tournaments.filter(t => {
    if (fmtF && t.format !== fmtF) return false;
    if (stF !== "all" && t.status !== stF) return false;
    if (feeF === "free" && t.fee !== 0) return false;
    if (feeF === "low"  && !(t.fee > 0 && t.fee <= 50)) return false;
    if (feeF === "mid"  && !(t.fee > 50 && t.fee <= 200)) return false;
    if (feeF === "high" && !(t.fee > 200)) return false;
    return true;
  });
  grid.innerHTML = list.map(t => {
    const pct = Math.round((t.players / t.max) * 100);
    const start = t.start ? new Date(t.start).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "TBC";
    return `
      <div class="chess-tournament-card">
        <div class="chess-tournament-top">
          <span class="chess-tournament-format">${esc(t.format)}</span>
          <span class="chess-tournament-status ${esc(t.status)}">${esc(t.status)}</span>
        </div>
        <h4 class="chess-tournament-name">${esc(t.name)}</h4>
        <div class="chess-tournament-rows">
          <div><span>Entry</span><b>${t.fee ? fmt(t.fee) : "Free"}</b></div>
          <div><span>Prize</span><b>${fmt(t.fee * t.max)}</b></div>
          <div><span>Players</span><b>${t.players}/${t.max}</b></div>
          <div><span>Starts</span><b>${esc(start)}</b></div>
        </div>
        <div class="chess-tournament-bar"><span style="width:${pct}%"></span></div>
        <button type="button" class="chess-hub-btn chess-hub-btn--primary" data-chess-join="${esc(t.id)}">
          <i class="fas fa-sign-in-alt"></i> Join Tournament
        </button>
      </div>`;
  }).join("");
  const empty = $("#chessLobbyEmpty");
  if (empty) empty.hidden = list.length > 0;
}

function renderChessMine() {
  const grid = $("#chessMyList") || $("#chessMyGrid"); if (!grid) return;
  const mine = chessState.mine;
  const a = $("#chessMyActive");    if (a) a.textContent = mine.filter(t => t.status !== "finished").length;
  const c = $("#chessMyCompleted"); if (c) c.textContent = mine.filter(t => t.status === "finished").length;
  const w = $("#chessMyWinnings");  if (w) w.textContent = fmt(mine.reduce((s, t) => s + (t.winnings || 0), 0));
  grid.innerHTML = mine.map(t => `
    <div class="chess-tournament-card">
      <h4 class="chess-tournament-name">${esc(t.name)}</h4>
      <div class="chess-tournament-rows">
        <div><span>Entry</span><b>${t.fee ? fmt(t.fee) : "Free"}</b></div>
        <div><span>Status</span><b>${esc(t.status)}</b></div>
      </div>
    </div>`).join("");
  const empty = $("#chessMyEmpty"); if (empty) empty.hidden = mine.length > 0;
}

function renderChessWallet() {
  const bal = $("#chessWalletBalance"); if (bal) bal.textContent = fmt(state.wallet);
  const tx = chessState.tx;
  const empty = $("#chessTxEmpty"); if (empty) empty.hidden = tx.length > 0;
  const body = $("#chessTxBody");
  if (body) body.innerHTML = tx.map(t => `
    <tr>
      <td>${new Date(t.at).toLocaleDateString()}</td>
      <td>${esc(t.type)}</td>
      <td>${esc(t.desc)}</td>
      <td style="color:${t.amount < 0 ? "#c0392b" : "#1f7a3d"};font-weight:700">${fmt(t.amount)}</td>
      <td>${esc(t.status)}</td>
    </tr>`).join("");
}

function renderChessPrizePreview() {
  const fee = num($("#chessEntryFee")?.value);
  const max = num($("#chessMaxPlayers")?.value);
  const prize = $("#chessPrizeStructure")?.value || "wta";
  const pool = fee * max;
  const el = $("#chessPrizePreview");
  if (!el) return;
  const rows = (PRIZE_SPLITS[prize] || [100]).map((pct, i) => `
    <div><span>${i + 1}${["st","nd","rd"][i] || "th"} · ${pct}%</span><b>${fmt(pool * pct / 100)}</b></div>`).join("");
  el.innerHTML = `<div><span>Prize Pool</span><b>${fmt(pool)}</b></div>${rows}`;
}

function renderChessAll() {
  renderChessTournaments();
  renderChessMine();
  renderChessWallet();
  renderChessPrizePreview();
  saveChess();
}

function createTournament(e) {
  e.preventDefault();
  const statusEl = $("#chessCreateStatus");
  const name = $("#chessName")?.value.trim();
  if (!name) return setStatus(statusEl, "Tournament name required.");
  const fee = num($("#chessEntryFee")?.value);
  if (fee > state.wallet) return setStatus(statusEl, "Insufficient wallet balance.");

  const t = {
    id: "T-" + uid("").slice(0, 6).toUpperCase(),
    name,
    format: $("#chessFormat")?.value || "blitz",
    max: num($("#chessMaxPlayers")?.value) || 16,
    players: 1,
    fee,
    prize: $("#chessPrizeStructure")?.value || "wta",
    start: $("#chessStartTime")?.value || "",
    status: "registering",
  };
  chessState.tournaments.unshift(t);
  chessState.mine.unshift({ ...t, winnings: 0 });
  if (fee > 0) {
    debit(fee, { kind: "chess-entry", tournament: t.id });
    chessState.tx.unshift({ at: Date.now(), type: "Entry fee", desc: t.name, amount: -fee, status: "completed" });
  }
  const share = $("#chessShareLink");
  if (share) share.value = `https://zbs.app/chess/join/${t.id}`;
  setStatus(statusEl, "Tournament created · invite link ready", "ok");
  $("#chessCreateForm")?.reset();
  renderChessAll();
  toast(`Created: ${t.name}`);
}

function joinTournament(id) {
  const t = chessState.tournaments.find(x => x.id === id);
  if (!t) return;
  if (chessState.mine.some(m => m.id === t.id)) return toast("Already joined");
  if (t.players >= t.max) return toast("Tournament full");
  if (t.fee > state.wallet) return toast("Insufficient balance.");

  t.players += 1;
  if (t.fee > 0) {
    debit(t.fee, { kind: "chess-entry", tournament: t.id });
    chessState.tx.unshift({ at: Date.now(), type: "Entry fee", desc: t.name, amount: -t.fee, status: "completed" });
  }
  chessState.mine.unshift({ ...t, winnings: 0 });
  renderChessAll();
  toast(`Joined ${t.name}`);
}

function joinByCode() {
  const raw = $("#chessJoinCode")?.value.trim();
  if (!raw) return setStatus($("#chessJoinStatus"), "Enter a code or link.");
  const token = raw.split("/").pop().toLowerCase();
  const match = chessState.tournaments.find(t =>
    t.id.toLowerCase() === token || t.id.toUpperCase() === raw.toUpperCase());
  if (!match) return setStatus($("#chessJoinStatus"), "No tournament found.");
  setStatus($("#chessJoinStatus"), "");
  joinTournament(match.id);
}

/* ═══════════════════════════════════════════════════════════════
   MODAL OPENERS
   ═══════════════════════════════════════════════════════════════ */
function openBetHub() {
  renderAll();
  openEl("#betHubModal");
  openEl("#betModal");
  // Ensure active tab panel is visible on mobile
  const activeTab = $("[data-bet-tab].active");
  if (!activeTab) {
    const firstTab = $("[data-bet-tab]");
    if (firstTab) firstTab.click();
  }
}
function closeBetHub() {
  closeEl("#betHubModal");
  closeEl("#betModal");
}
function openChessHub() {
  renderChessAll();
  initChessBoard();
  openEl("#chessHubModal");
}
function closeChessHub() {
  closeEl("#chessHubModal");
  clearInterval(boardState.clockInterval);
}

/* ═══════════════════════════════════════════════════════════════
   CORE CLICK HANDLER (called from capture and bubble)
   ═══════════════════════════════════════════════════════════════ */
function handleClick(e) {
  const el = e.target.closest(
    "[data-action]," +
    "[data-pvp-event]," +
    "[data-add-event]," +
    "[data-slip-remove]," +
    "[data-game]," +
    "[data-bet-tab]," +
    "[data-chess-tab]," +
    "[data-chess-join]," +
    "[data-square]," +
    "[data-company-chip]," +
    "[data-remove-company]," +
    "[data-add-company]," +
    "[data-chess-time]," +
    "button"
  );
  if (!el) return;

  /* Ignore disabled */
  if (el.disabled) return;

  const d = el.dataset;
  const id = el.id;

  /* ── OPEN / CLOSE MODALS ── */
  if (d.action === "openBetHub" || d.action === "openBet" || d.action === "openBetting") { openBetHub(); return; }
  if (d.action === "closeBetHub" || d.action === "closeBet") { closeBetHub(); return; }
  if (d.action === "openBetHistory" || id === "betHistoryBtn") { renderHistory(); openEl("#betHistoryModal"); return; }
  if (d.action === "closeBetHistory") { closeEl("#betHistoryModal"); return; }
  if (d.action === "openChessHub" || d.action === "openChess" || id === "openChessFromBet") { openChessHub(); return; }
  if (d.action === "closeChessHub" || d.action === "closeChess") { closeChessHub(); return; }

  /* ── TABS ── */
  if (d.betTab) {
    $$("[data-bet-tab]").forEach(t => {
      const on = t === el;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", String(on));
    });
    $$("[data-panel], [data-bet-panel]").forEach(p => {
      const key = p.dataset.panel || p.dataset.betPanel;
      p.classList.toggle("active", key === d.betTab);
    });
    return;
  }
  if (d.chessTab) {
    $$("[data-chess-tab]").forEach(t => {
      const on = t === el;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", String(on));
    });
    $$("[data-chess-panel]").forEach(p =>
      p.classList.toggle("active", p.dataset.chessPanel === d.chessTab));
    if (d.chessTab === "play") renderChessBoard();
    return;
  }

  /* ── WALLET ── */
  if (d.action === "openWallet") {
    if (window.ZBSPayment && typeof window.ZBSPayment.open === "function") {
      window.ZBSPayment.open({ type: "deposit", context: "Bet Hub" });
    } else {
      toast("Payment gateway loading...");
    }
    return;
  }

  /* ── PVP ODDS ── */
  if (d.pvpEvent) {
    const ev = PVP_EVENTS.find(x => x.id === d.pvpEvent);
    if (!ev) return;
    const amount = 50;
    if (amount > state.wallet) return toast("Insufficient balance");
    debit(amount, { kind: "pvp", event: ev.id });
    state.bets.push({
      id: uid("bet_"),
      type: "pvp",
      title: `${ev.name} · ${d.pvpLabel}`,
      detail: `Stake ${fmt(amount)} · odds ${Number(d.pvpOdds).toFixed(2)}`,
      potential: amount * Number(d.pvpOdds) * (1 - CFG.PLATFORM_FEE),
      status: "live",
    });
    renderAll();
    toast(`Bet placed: ${ev.name}`);
    return;
  }

  /* ── MULTI-COMPANY ── */
  if (d.addEvent) {
    const company = companies.find(c => c.id === d.addCompany);
    if (!company) return;
    if (state.slip.length >= CFG.MAX_SLIP) return toast("Slip full");
    state.slip.push({
      eventId: d.addEvent,
      eventName: d.addEventName,
      companyId: company.id,
      companyName: company.name,
      label: d.addLabel,
      odds: Number(d.addOdds),
    });
    renderSlip();
    saveState();
    toast(`Added: ${d.addLabel}`);
    return;
  }
  if (d.slipRemove !== undefined) {
    state.slip.splice(Number(d.slipRemove), 1);
    renderSlip();
    saveState();
    return;
  }
  if (d.action === "clearBetSlip") {
    state.slip = [];
    renderSlip();
    saveState();
    return;
  }
  if (d.action === "placeCombinedBet" || id === "betCompanyConfirmBtn") {
    if (!state.slip.length) return toast("Slip is empty");
    const stake = CFG.MIN_STAKE;
    if (stake > state.wallet) return toast("Insufficient balance");
    const odds = state.slip.reduce((a, s) => a * Number(s.odds), 1);
    debit(stake, { kind: "multi", legs: state.slip.length });
    state.bets.push({
      id: uid("bet_"),
      type: "multi",
      title: `${state.slip.length}-fold accumulator`,
      detail: state.slip.map(s => s.label).join(" · "),
      potential: stake * odds,
      status: "live",
    });
    state.slip = [];
    renderAll();
    toast(`Combined bet placed at ${odds.toFixed(2)}`);
    return;
  }

  /* ── COMPANIES ── */
  if (d.companyChip && !d.removeCompany) {
    state.activeCompanyId = d.companyChip;
    saveState();
    renderCompanyChips();
    renderCompanyEvents();
    return;
  }
  if (d.removeCompany) {
    e.stopPropagation();
    state.selectedCompanies = (state.selectedCompanies || []).filter(id => id !== d.removeCompany);
    if (state.activeCompanyId === d.removeCompany) state.activeCompanyId = state.selectedCompanies[0] || null;
    saveState();
    renderCompanySelect();
    renderCompanyChips();
    renderCompanyEvents();
    return;
  }
  if (d.addCompany) {
    if (!state.selectedCompanies.includes(d.addCompany)) {
      state.selectedCompanies.push(d.addCompany);
      state.activeCompanyId = d.addCompany;
      saveState();
      renderCompanySelect();
      renderCompanyChips();
      renderCompanyEvents();
      toast("Company added to accumulator");
    }
    return;
  }
  if (id === "betAddCompanyBtn") {
    const sel = $("#betCompanySelect");
    const val = sel?.value;
    if (!val) return;
    if (!state.selectedCompanies.includes(val)) {
      state.selectedCompanies.push(val);
      state.activeCompanyId = val;
      saveState();
      renderCompanySelect();
      renderCompanyChips();
      renderCompanyEvents();
      toast("Company added");
    }
    if (sel) sel.value = "";
    return;
  }

  /* ── GAMES ── */
  if (d.game) {
    const g = GAMES.find(x => x.id === d.game);
    if (!g) return;
    if (g.id === "chess") { openChessHub(); return; }
    toast(`Opening ${g.name}...`);
    // Optional: dispatch custom event for other games to hook into
    try { window.dispatchEvent(new CustomEvent("zbs:openGame", { detail: { id: g.id, name: g.name } })); } catch(_) {}
    return;
  }

  /* ── CHESS TOURNAMENTS ── */
  if (d.chessJoin) { joinTournament(d.chessJoin); return; }
  if (d.action === "refreshChess") { renderChessTournaments(); toast("Refreshed"); return; }
  if (d.action === "joinChessTournament") { joinByCode(); return; }
  if (d.action === "copyChessLink") {
    const inp = $("#chessShareLink");
    if (!inp?.value) return toast("Create a tournament first");
    navigator.clipboard?.writeText(inp.value).then(
      () => toast("Link copied"), () => toast("Copy failed"));
    return;
  }
  if (d.action === "chessDeposit") {
    credit(100, { kind: "chess-deposit" });
    chessState.tx.unshift({ at: Date.now(), type: "Deposit", desc: "Wallet top-up", amount: 100, status: "completed" });
    saveChess();
    renderChessWallet();
    toast("Deposited ZMW 100");
    return;
  }
  if (d.action === "flipChessBoard" || id === "chessFlipBtn") {
    boardState.flipped = !boardState.flipped;
    renderChessBoard();
    return;
  }
  if (d.action === "newChessGame" || id === "chessNewBtn") { initChessBoard(); return; }
  if (d.action === "resignChessGame" || id === "chessResignBtn") {
    boardState.over = true;
    updateChessStatus("You resigned — AI wins");
    const over = $("#chessGameOver");
    if (over) { over.hidden = false; $("#chessGameOverText").textContent = "You resigned"; }
    return;
  }
  if (id === "chessDrawBtn") {
    boardState.over = true;
    updateChessStatus("Draw agreed");
    return;
  }
  if (id === "chessUndoBtn") {
    if (!boardState.history.length) return;
    boardState.history.pop();
    boardState.squares = ChessRules.fromFen(ChessRules.START);
    boardState.turn = "w";
    boardState.selected = -1;
    boardState.moves = [];
    boardState.over = false;
    renderChessBoard();
    return;
  }
  if (id === "chessLoadFenBtn") {
    const fen = $("#chessFenInput")?.value.trim();
    if (!fen) return;
    boardState.squares = ChessRules.fromFen(fen);
    boardState.turn = fen.split(" ")[1] || "w";
    boardState.selected = -1;
    boardState.moves = [];
    renderChessBoard();
    return;
  }
  if (id === "chessCopyFenBtn") {
    const fen = ChessRules.toFen(boardState.squares, boardState.turn);
    navigator.clipboard?.writeText(fen);
    toast("FEN copied");
    return;
  }

  /* ── CHESS BOARD SQUARES ── */
  if (d.square !== undefined) { onSquareClick(Number(d.square)); return; }
  if (d.r !== undefined && d.c !== undefined && el.classList.contains("chess-square")) {
    onSquareClick(Number(d.r) * 8 + Number(d.c));
    return;
  }

  /* ── CHESS CLOCK PRESETS ── */
  if (d.chessTime) {
    const min = Number(d.chessTime);
    boardState.whiteTime = min * 60;
    boardState.blackTime = min * 60;
    updateChessClocks();
    return;
  }
}

/* Capture-phase listener so nothing swallows the click */
document.addEventListener("click", handleClick, true);

/* Touch-friendly immediate feedback on game cards & chess squares */
document.addEventListener("pointerdown", (e) => {
  const card = e.target.closest("[data-game], .chess-square");
  if (card) card.classList.add("is-pressed");
}, { passive: true });

document.addEventListener("pointerup", (e) => {
  const card = e.target.closest("[data-game], .chess-square");
  if (card) card.classList.remove("is-pressed");
}, { passive: true });

document.addEventListener("pointercancel", (e) => {
  const card = e.target.closest("[data-game], .chess-square");
  if (card) card.classList.remove("is-pressed");
}, { passive: true });

/* ═══════════════════════════════════════════════════════════════
   DIRECT LISTENERS
   ═══════════════════════════════════════════════════════════════ */
document.addEventListener("change", e => {
  const t = e.target;
  if (!t) return;
  if (t.id === "chessFilterFormat" || t.id === "chessFilterFee" || t.id === "chessFilterStatus") {
    renderChessTournaments();
  }
  if (t.id === "chessModeSelect") boardState.mode = t.value;
  if (t.id === "chessDifficulty") boardState.aiLevel = Number(t.value) || 2;
});

document.addEventListener("input", e => {
  const t = e.target;
  if (!t) return;
  if (t.id === "chessEntryFee" || t.id === "chessMaxPlayers" || t.id === "chessPrizeStructure") {
    renderChessPrizePreview();
  }
});

$("#chessCreateForm")?.addEventListener("submit", createTournament);
$("#chessCreateForm")?.addEventListener("reset", () => setTimeout(renderChessPrizePreview, 0));

document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const stack = ["#chessHubModal", "#betHistoryModal", "#betHubModal", "#betModal"];
  const top = stack.find(id => $(id) && !$(id).hidden);
  if (top) closeEl(top);
});

/* ═══════════════════════════════════════════════════════════════
   BOOT
   ═══════════════════════════════════════════════════════════════ */
function boot() {
  loadAll();
  renderAll();
  renderHistory();
  renderChessAll();
  initChessBoard();
  console.log("[ZBSBetHub v6.2] ready · wallet:", fmt(state.wallet));
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}

/* ═══════════════════════════════════════════════════════════════
   PUBLIC API
   ═══════════════════════════════════════════════════════════════ */
window.ZBSBetHub = {
  __v62: true,
  open: openBetHub,
  close: closeBetHub,
  openChess: openChessHub,
  closeChess: closeChessHub,
  openHistory: () => { renderHistory(); openEl("#betHistoryModal"); },
  wallet: { get balance() { return state.wallet; }, debit, credit },
  getState: () => JSON.parse(JSON.stringify(state)),
  companies: {
    list: () => companies.slice(),
    add: (c) => { companies.push({ ...c, id: c.id || uid("co_") }); saveCompanies(); renderAll(); },
    remove: (id) => { companies = companies.filter(x => x.id !== id); saveCompanies(); renderAll(); },
  },
};
window.BetHub = window.ZBSBetHub;

})();