/* ═══════════════════════════════════════════════════════════════════════
   ZBS BET & GAMING HUB — UNIFIED MODULE
   Merges:  script.txt  +  bet-hub-extras.js
   Single source of truth for:
     • Betting companies  (localStorage: zbs_bet_companies_v1)
     • Hub state (wallet, slip, bets, history)  (localStorage: zbs_bet_hub_v1)
     • Chess tournaments, wallet & transaction log
   Single event delegation. Single render pipeline. No duplicate IDs.
   ═══════════════════════════════════════════════════════════════════════ */
(() => {
"use strict";

/* ═══ Helpers ═══════════════════════════════════════════════════════ */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fmt = n => "ZMW " + Number(n).toFixed(2);
const num = v => Number(String(v).replace(/[^\d.-]/g, "")) || 0;
const uid = (p = "id_") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ═══ Toast ═════════════════════════════════════════════════════════ */
function toast(msg) {
  if (typeof window.showToast === "function") { window.showToast(msg); return; }
  let el = document.getElementById("__zbsBetToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "__zbsBetToast";
    el.style.cssText =
      "position:fixed;left:50%;bottom:24px;transform:translate(-50%,0);z-index:99999;" +
      "padding:11px 20px;border-radius:10px;background:#1f7a3d;color:#fff;" +
      "font:600 14px/1.4 system-ui;box-shadow:0 12px 32px rgba(0,0,0,.3);" +
      "transition:.2s;opacity:0;pointer-events:none;max-width:80vw;text-align:center";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.opacity = "1";
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.style.opacity = "0"; }, 2400);
}

/* ═══ Status helper ═════════════════════════════════════════════════ */
function setStatus(el, msg, type = "err") {
  if (!el) return;
  if (!msg) { el.hidden = true; el.textContent = ""; el.className = "bet-place-status"; return; }
  el.hidden = false;
  el.textContent = msg;
  el.className = "bet-place-status " + type;
}
const openEl  = id => { const m = $(id); if (m) m.hidden = false; };
const closeEl = id => { const m = $(id); if (m) m.hidden = true; };

/* ═══════════════════════════════════════════════════════════════════
   COMPANIES — single source of truth
   ═══════════════════════════════════════════════════════════════════ */
const CO_KEY = "zbs_bet_companies_v1";
const SEED_COMPANIES = [
  { id:"zbs",       name:"ZBS Bet",   icon:"🏦", tagline:"Zambia's own",     logo:"" },
  { id:"betway",    name:"Betway",    icon:"🟢", tagline:"Live odds · 24/7", logo:"" },
  { id:"sportpesa", name:"SportPesa", icon:"⚡", tagline:"Fast payouts",     logo:"" },
  { id:"1xbet",     name:"1xBet",     icon:"1️⃣", tagline:"Global markets",   logo:"" },
];

const BetHubCompanies = {
  list() {
    try {
      const raw = localStorage.getItem(CO_KEY);
      const arr = raw ? JSON.parse(raw) : null;
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  },
  _save(list) {
    try { localStorage.setItem(CO_KEY, JSON.stringify(list.slice(0, 100))); } catch (_) {}
  },
  add(company) {
    if (!company || !company.name) { console.warn("[BetHubCompanies] name required"); return null; }
    const list = this.list();
    const entry = {
      id: company.id || uid("co_"),
      name: String(company.name).trim(),
      icon: company.icon || "🎯",
      logo: company.logo || "",
      tagline: company.tagline || "",
      events: Array.isArray(company.events) ? company.events : [],
      createdAt: Date.now(),
    };
    list.push(entry);
    this._save(list);
    return entry;
  },
  remove(id) { this._save(this.list().filter(c => c.id !== id)); },
  update(id, patch) {
    const list = this.list();
    const i = list.findIndex(c => c.id === id);
    if (i === -1) return null;
    list[i] = Object.assign({}, list[i], patch, { id });
    this._save(list);
    return list[i];
  },
  clear() { this._save([]); },
  merged() { return this.list(); },
  seed() {
    if (this.list().length === 0) {
      this._save(SEED_COMPANIES.map(c => Object.assign({}, c, {
        events: [{
          id: "evt_" + c.id, icon: "⚽",
          name: "Zambia vs Malawi",
          meta: "AFCON Qualifier · Sat 15:00",
          outcomes: [
            { label: "Home Win", odds: 1.90 },
            { label: "Draw",     odds: 3.10 },
            { label: "Away Win", odds: 2.30 }
          ]
        }]
      })));
    }
  }
};
BetHubCompanies.seed();
window.BetHubCompanies = BetHubCompanies;

/* ═══════════════════════════════════════════════════════════════════
   SEED DATA
   ═══════════════════════════════════════════════════════════════════ */
const EVENTS = [
  { id:"e1", icon:"⚽", name:"Zambia vs Malawi",   meta:"AFCON Qualifier · Sat 15:00",
    outcomes:[{key:"home",label:"Home",odds:1.90},{key:"draw",label:"Draw",odds:3.10},{key:"away",label:"Away",odds:2.30}] },
  { id:"e2", icon:"⚽", name:"Arsenal vs Chelsea", meta:"Premier League · Sun 18:30",
    outcomes:[{key:"home",label:"Home",odds:2.10},{key:"draw",label:"Draw",odds:3.40},{key:"away",label:"Away",odds:2.90}] },
  { id:"e3", icon:"🏀", name:"Lakers vs Celtics", meta:"NBA · Mon 03:00",
    outcomes:[{key:"home",label:"Lakers",odds:1.75},{key:"away",label:"Celtics",odds:2.05}] },
  { id:"e4", icon:"🎾", name:"Alcaraz vs Sinner", meta:"ATP Finals · Sun 16:00",
    outcomes:[{key:"home",label:"Alcaraz",odds:1.65},{key:"away",label:"Sinner",odds:2.20}] },
  { id:"e5", icon:"🏉", name:"Zebre vs Leopards", meta:"Currie Cup · Sat 17:00",
    outcomes:[{key:"home",label:"Zebre",odds:2.40},{key:"away",label:"Leopards",odds:1.55}] },
];

const GAMES = [
  { id:"checkers", icon:"⚪", name:"Checkers",    desc:"Classic 8×8 draughts. Fast 5-minute rounds." },
  { id:"ludo",     icon:"🎲", name:"Ludo",        desc:"Race your tokens home against up to three rivals." },
  { id:"words",    icon:"🔤", name:"Word Duel",   desc:"Head-to-head word building, 3-minute turns." },
  { id:"pool",     icon:"🎱", name:"8-Ball Pool", desc:"Sink the black last to take the pot." },
  { id:"ttt",      icon:"❌", name:"Tic-Tac-Toe", desc:"Best of five. Fast and brutal." },
];

const PRIZE_SPLITS = {
  "top3-50-30-20": [50, 30, 20],
  "top3-60-25-15": [60, 25, 15],
  "top5":          [40, 25, 15, 10, 10],
  "wta":           [100],
};

const SEED_TOURNAMENTS = [
  { id:"t1", name:"Lusaka Blitz Open",         format:"blitz",     max:16, players:11, fee:20,  prize:"top3-50-30-20", start:"2026-06-13T15:00", status:"registering" },
  { id:"t2", name:"Copperbelt Bullet Sprint",  format:"bullet",    max:32, players:24, fee:10,  prize:"top5",          start:"2026-06-13T16:30", status:"registering" },
  { id:"t3", name:"ZBS Classical Championship",format:"classical", max:8,  players:8,  fee:200, prize:"wta",           start:"2026-06-14T10:00", status:"active" },
  { id:"t4", name:"Free Friday Rapid",         format:"blitz",     max:64, players:64, fee:0,   prize:"top3-60-25-15", start:"2026-06-12T18:00", status:"finished" },
  { id:"t5", name:"Ndola Night Bullet",        format:"bullet",    max:16, players:6,  fee:50,  prize:"top3-50-30-20", start:"2026-06-13T20:00", status:"registering" },
];

/* ═══════════════════════════════════════════════════════════════════
   HUB STATE (persisted)
   ═══════════════════════════════════════════════════════════════════ */
const HUB_KEY = "zbs_bet_hub_v1";
const state = {
  wallet: 1250,
  totalWon: 0,
  slip: [],
  bets: [],
  history: [],
  chess: {
    wallet: 500,
    tournaments: SEED_TOURNAMENTS.map(t => Object.assign({}, t)),
    mine: [],
    tx: [],
  },
};
function saveHub() { try { localStorage.setItem(HUB_KEY, JSON.stringify(state)); } catch (_) {} }
function loadHub() {
  try {
    const raw = localStorage.getItem(HUB_KEY); if (!raw) return;
    const s = JSON.parse(raw);
    Object.assign(state, s);
    state.chess = Object.assign(state.chess, s.chess || {});
  } catch (_) {}
}

/* ═══════════════════════════════════════════════════════════════════
   RENDERING — BET HUB
   ═══════════════════════════════════════════════════════════════════ */
function renderWallet() {
  $("#betWalletBalance").textContent = fmt(state.wallet);
  $("#betTotalWon").textContent = fmt(state.totalWon);
  $("#betActiveCount").textContent = state.bets.length;
  $("#betMyBetsCount").textContent = state.bets.length;
  $("#betPvpCount").textContent = EVENTS.length;
}

function renderPvpEvents() {
  const el = $("#betPvpEventsList"); if (!el) return;
  el.innerHTML = EVENTS.map(ev => `
    <article class="bet-event-card" style="flex-direction:column;align-items:stretch">
      <div style="display:flex;align-items:center;gap:11px">
        <div class="bet-event-icon">${ev.icon}</div>
        <div class="bet-event-info">
          <div class="bet-event-name">${esc(ev.name)}</div>
          <div class="bet-event-meta">${esc(ev.meta)}</div>
        </div>
      </div>
      <div class="bet-outcomes">
        ${ev.outcomes.map(o => `
          <button class="bet-outcome-btn" data-bet-pvp-event="${ev.id}" data-bet-pvp-pick="${o.key}">
            <span class="bet-outcome-label">${esc(o.label)}</span>
            <span class="bet-outcome-odds">${o.odds.toFixed(2)}</span>
          </button>`).join("")}
      </div>
    </article>`).join("");
}

function getActiveCompanyId() {
  const sel = $("#betCompanySelect");
  return sel && sel.value && sel.value !== "all" ? sel.value : null;
}

function setActiveCompanyId(id) {
  const sel = $("#betCompanySelect");
  if (sel) sel.value = id || "all";
  renderCompanyChips();
  renderCompanyEvents();
}

function renderCompanyChips() {
  const el = $("#betCompanyChips"); if (!el) return;
  const list = BetHubCompanies.list();
  const active = getActiveCompanyId();
  el.innerHTML = list.map(c => `
    <button class="bet-chip ${c.id === active ? "on" : ""}"
            data-company="${esc(c.id)}" type="button">
      <span>${esc(c.icon)}</span> ${esc(c.name)}
      <span class="bet-chip-x" data-remove-company="${esc(c.id)}" title="Remove">&times;</span>
    </button>`).join("");
  const count = $("#betCompanySelectedCount");
  if (count) count.textContent = list.length;
  const empty = $("#betCompanyEmpty");
  if (empty) empty.hidden = list.length > 0;
}

function renderCompanyDropdown() {
  const sel = $("#betCompanySelect"); if (!sel) return;
  const list = BetHubCompanies.list();
  const prev = sel.value || "all";
  sel.innerHTML = '<option value="all">🏢 All Companies</option>' +
    list.map(c => `<option value="${esc(c.id)}">${esc(c.icon)} ${esc(c.name)}</option>`).join("");
  if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
  else sel.value = "all";
}

function renderCompanyEvents() {
  const el = $("#betCompanyEventsList"); if (!el) return;
  const list = BetHubCompanies.list();
  const filterId = getActiveCompanyId();
  const chosen = filterId ? list.filter(c => c.id === filterId) : list;

  if (!chosen.length) {
    el.innerHTML = "";
    const empty = $("#betCompanyEmpty");
    if (empty) empty.hidden = false;
    return;
  }

  el.innerHTML = chosen.map(company => {
    const events = (Array.isArray(company.events) && company.events.length)
      ? company.events
      : [{ id: uid("evt_"), icon: "⚽", name: "Featured Match",
           meta: "Add events via Manage",
           outcomes: [
             { label: "Home Win", odds: 1.90 },
             { label: "Draw",     odds: 3.20 },
             { label: "Away Win", odds: 2.10 }
           ] }];

    const logo = company.logo
      ? `<img src="${esc(company.logo)}" alt="" style="width:36px;height:36px;border-radius:8px;object-fit:contain;background:#f8fafc;" onerror="this.style.display='none'">`
      : `<div style="width:36px;height:36px;display:grid;place-items:center;font-size:22px;background:#f1f5f9;border-radius:8px;">${esc(company.icon || "🎯")}</div>`;

    return `
      <div class="bet-company-block" data-company-id="${esc(company.id)}">
        <div class="bet-company-block-head">
          ${logo}
          <div class="bet-company-block-info">
            <strong class="bet-company-block-name">${esc(company.name)}</strong>
            ${company.tagline ? `<small class="bet-company-block-tagline">${esc(company.tagline)}</small>` : ""}
          </div>
          <button type="button" class="bet-company-remove-btn"
                  data-action="removeBettingCompany" data-company-id="${esc(company.id)}"
                  title="Remove"><i class="fas fa-trash"></i></button>
        </div>
        <div class="bet-company-events">
          ${events.map(evt => `
            <div class="bet-event-card" style="flex-direction:column;align-items:stretch">
              <div style="display:flex;align-items:center;gap:10px">
                <div class="bet-event-icon">${esc(evt.icon || "⚽")}</div>
                <div class="bet-event-info">
                  <span class="bet-event-name">${esc(evt.name || "Event")}</span>
                  <span class="bet-event-meta">${esc(evt.meta || "")}</span>
                </div>
              </div>
              <div class="bet-company-outcomes">
                ${(evt.outcomes || []).map(o => `
                  <button type="button" class="bet-company-outcome-btn"
                          data-action="betCompanyPickOutcome"
                          data-company-id="${esc(company.id)}"
                          data-company-name="${esc(company.name)}"
                          data-event-id="${esc(evt.id || "")}"
                          data-event-name="${esc(evt.name || "")}"
                          data-label="${esc(o.label)}"
                          data-odds="${esc(String(o.odds))}">
                    <span class="bet-outcome-label">${esc(o.label)}</span>
                    <span class="bet-outcome-odds">${esc(String(o.odds))}</span>
                  </button>`).join("")}
              </div>
            </div>`).join("")}
        </div>
      </div>`;
  }).join("");
}

function renderSlip() {
  const box = $("#betSlipSummary"); if (!box) return;
  if (!state.slip.length) { box.hidden = true; return; }
  box.hidden = false;

  $("#betSlipItems").innerHTML = state.slip.map((s, i) => `
    <div class="bet-slip-item">
      <div>
        <div>${esc(s.label)} · <b>${s.odds.toFixed(2)}</b></div>
        <div class="bet-slip-meta">${esc(s.eventName)} · ${esc(s.companyName)}</div>
      </div>
      <button class="bet-slip-del" data-slip-del="${i}">&times;</button>
    </div>`).join("");

  const combined = state.slip.reduce((a, s) => a * s.odds, 1);
  const stake = num($("#betSlipStake").value);
  $("#betSlipTotals").innerHTML = `
    <span>${state.slip.length} selection${state.slip.length > 1 ? "s" : ""} · odds <b>${combined.toFixed(2)}</b></span>
    <span>Returns <b>${fmt(stake * combined)}</b></span>`;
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
        <div class="bet-bet-row-meta">${esc(b.detail)}</div>
      </div>
      <div class="bet-bet-row-amt">
        <b>${fmt(b.potential)}</b>
        <span class="bet-pill">${b.status}</span>
      </div>
    </div>`).join("");
}

function renderHistory() {
  $("#betHistoryStats").innerHTML = `
    <div><p>Settled</p><strong>${state.history.length}</strong></div>
    <div><p>Won</p><strong>${state.history.filter(h => h.status === "won").length}</strong></div>
    <div><p>Total won</p><strong>${fmt(state.totalWon)}</strong></div>`;

  const list = $("#betHistoryList"), empty = $("#betHistoryEmpty");
  if (!state.history.length) { list.innerHTML = ""; if (empty) empty.hidden = false; return; }
  if (empty) empty.hidden = true;
  list.innerHTML = state.history.map(h => `
    <div class="bet-bet-row">
      <div class="bet-bet-row-icon">${h.status === "won" ? "🏆" : "❌"}</div>
      <div>
        <div class="bet-bet-row-title">${esc(h.title)}</div>
        <div class="bet-bet-row-meta">${esc(h.detail)}</div>
      </div>
      <div class="bet-bet-row-amt">
        <b>${fmt(h.amount)}</b>
        <span class="bet-pill ${h.status}">${h.status}</span>
      </div>
    </div>`).join("");
}

function renderGames() {
  const el = $("#betGamesGrid"); if (!el) return;
  el.innerHTML = GAMES.map(g => `
    <button class="bet-game-card" data-bet-game="${g.id}" type="button">
      <span class="bet-game-card-icon">${g.icon}</span>
      <span class="bet-game-card-name">${esc(g.name)}</span>
      <span class="bet-game-card-desc">${esc(g.desc)}</span>
    </button>`).join("");
}

function renderBetHub() {
  renderWallet();
  renderPvpEvents();
  renderCompanyDropdown();
  renderCompanyChips();
  renderCompanyEvents();
  renderSlip();
  renderMyBets();
  renderGames();
  saveHub();
}

/* ═══════════════════════════════════════════════════════════════════
   COMPANY CRUD UI
   ═══════════════════════════════════════════════════════════════════ */
function openAddForm() {
  const form = $("#betCompanyAddForm"); if (!form) return;
  form.hidden = false;
  $("#bacName")?.focus();
}
function closeAddForm() {
  const form = $("#betCompanyAddForm"); if (!form) return;
  form.hidden = true;
  form.reset();
  if ($("#bacIcon"))     $("#bacIcon").value = "🎯";
  if ($("#bacHomeOdds")) $("#bacHomeOdds").value = "1.90";
  if ($("#bacDrawOdds")) $("#bacDrawOdds").value = "3.10";
  if ($("#bacAwayOdds")) $("#bacAwayOdds").value = "2.30";
  const st = $("#betCompanyAddStatus");
  if (st) { st.hidden = true; st.textContent = ""; st.className = "bet-company-addform-status"; }
}
function showFormStatus(msg, kind) {
  const el = $("#betCompanyAddStatus"); if (!el) return;
  el.textContent = msg;
  el.className = "bet-company-addform-status " + (kind || "");
  el.hidden = false;
  if (kind === "success") {
    clearTimeout(showFormStatus._t);
    showFormStatus._t = setTimeout(() => { el.hidden = true; }, 2600);
  }
}
function handleAddSubmit(e) {
  e.preventDefault();
  const val = id => ($("#" + id)?.value || "").trim();
  const name = val("bacName");
  if (!name) { showFormStatus("Company name is required", "error"); return; }
  if (BetHubCompanies.list().some(c => c.name.toLowerCase() === name.toLowerCase())) {
    showFormStatus(`"${name}" already exists`, "error");
    return;
  }
  const company = BetHubCompanies.add({
    name,
    icon: val("bacIcon") || "🎯",
    logo: val("bacLogo"),
    tagline: val("bacTagline"),
    events: [{
      id: uid("evt_"), icon: "⚽",
      name: val("bacEventName") || "Featured Match",
      meta: val("bacEventMeta"),
      outcomes: [
        { label: "Home Win", odds: Number(val("bacHomeOdds")) || 1.90 },
        { label: "Draw",     odds: Number(val("bacDrawOdds")) || 3.10 },
        { label: "Away Win", odds: Number(val("bacAwayOdds")) || 2.30 }
      ]
    }]
  });
  if (!company) return;
  showFormStatus(`✓ "${company.name}" added`, "success");
  const sel = $("#betCompanySelect");
  if (sel) sel.value = company.id;
  renderCompanyDropdown();
  renderCompanyChips();
  renderCompanyEvents();
  toast(`Added ${company.name}`);
  setTimeout(closeAddForm, 900);
}
function removeCompany(id) {
  const company = BetHubCompanies.list().find(c => c.id === id);
  if (!company) return toast("Company not found");
  if (!confirm(`Remove "${company.name}"?`)) return;
  BetHubCompanies.remove(id);
  const sel = $("#betCompanySelect");
  if (sel && sel.value === id) sel.value = "all";
  renderCompanyDropdown();
  renderCompanyChips();
  renderCompanyEvents();
  toast(`Removed ${company.name}`);
}
function openManagePanel() {
  const list = BetHubCompanies.list();
  if (!list.length) return toast("No companies yet. Use 'Add Company' first.");
  const names = list.map((c, i) => `${i + 1}. ${c.name}`).join("\n");
  const answer = prompt(
    `Manage betting companies:\n\n${names}\n\n` +
    `Type a number to remove it, or leave blank to cancel:`
  );
  if (!answer) return;
  const idx = parseInt(answer, 10) - 1;
  if (isNaN(idx) || !list[idx]) return toast("Invalid selection");
  removeCompany(list[idx].id);
}

/* ═══════════════════════════════════════════════════════════════════
   VS PEER
   ═══════════════════════════════════════════════════════════════════ */
const place = { eventId: null, pick: null, timer: null };

function openPlaceBet(eventId, pickKey) {
  const ev = EVENTS.find(e => e.id === eventId); if (!ev) return;
  place.eventId = ev.id;
  place.pick = pickKey || ev.outcomes[0].key;

  $("#betPlaceEventIcon").textContent = ev.icon;
  $("#betPlaceEventName").textContent = ev.name;
  $("#betPlaceEventMeta").textContent = ev.meta;
  $("#betPlacePicks").innerHTML = ev.outcomes.map(o => `
    <button class="bet-outcome-btn ${o.key === place.pick ? "on" : ""}"
            data-place-pick="${o.key}"
            style="${o.key === place.pick ? "border-color:var(--zbs-green);background:var(--zbs-green-l)" : ""}">
      <span class="bet-outcome-label">${o.label}</span>
      <span class="bet-outcome-odds">${o.odds.toFixed(2)}</span>
    </button>`).join("");

  $("#betPlaceAmount").value = "";
  $("#betMatchmakingSection").hidden = true;
  setStatus($("#betPlaceStatus"), "");
  openEl("#betPlaceModal");
}

function confirmPlace() {
  const ev = EVENTS.find(e => e.id === place.eventId); if (!ev) return;
  const amount = num($("#betPlaceAmount").value);
  if (amount < 10) return setStatus($("#betPlaceStatus"), "Minimum bet is ZMW 10.");
  if (amount > state.wallet) return setStatus($("#betPlaceStatus"), "Insufficient wallet balance.");

  setStatus($("#betPlaceStatus"), "");
  $("#betMatchmakingSection").hidden = false;
  let secs = 0;
  const timeEl = $("#betMatchmakingTime");
  timeEl.textContent = "0s elapsed";
  clearInterval(place.timer);
  place.timer = setInterval(() => { timeEl.textContent = (++secs) + "s elapsed"; }, 1000);

  setTimeout(() => {
    clearInterval(place.timer);
    const outcome = ev.outcomes.find(o => o.key === place.pick);
    state.wallet -= amount;
    state.bets.push({
      id: uid(),
      type: "pvp",
      title: `${ev.name} · ${outcome.label}`,
      detail: `Matched peer · stake ${fmt(amount)} · odds ${outcome.odds.toFixed(2)}`,
      potential: amount * outcome.odds * 0.95,
      status: "live",
    });
    $("#betMatchmakingSection").hidden = true;
    closeEl("#betPlaceModal");
    renderBetHub();
    toast(`Matched! Bet placed — ${fmt(amount)}`);
  }, 2400);
}

/* ═══════════════════════════════════════════════════════════════════
   SLIP
   ═══════════════════════════════════════════════════════════════════ */
function addToSlip({ companyId, companyName, eventId, eventName, label, odds }) {
  if (!label || !companyId) return;
  const exists = state.slip.some(s =>
    s.eventId === eventId && s.companyId === companyId && s.label === label);
  if (exists) return toast("Already in slip");
  state.slip.push({
    companyId, companyName, eventId, eventName,
    label, odds: Number(odds),
  });
  renderSlip();
  saveHub();
  toast(`Added: ${label}`);
}

function placeCombined() {
  const statusEl = $("#betCompanyStatus");
  const stake = num($("#betSlipStake").value);
  if (!state.slip.length) return setStatus(statusEl, "Your slip is empty.");
  if (stake < 10) return setStatus(statusEl, "Minimum stake is ZMW 10.");
  if (stake > state.wallet) return setStatus(statusEl, "Insufficient wallet balance.");

  const odds = state.slip.reduce((a, s) => a * s.odds, 1);
  state.wallet -= stake;
  state.bets.push({
    id: uid(),
    type: "multi",
    title: state.slip.length === 1
      ? state.slip[0].eventName
      : `${state.slip.length}-fold accumulator`,
    detail: state.slip.map(s => `${s.label} (${s.companyName})`).join(" · "),
    potential: stake * odds,
    status: "live",
  });
  state.slip = [];
  setStatus(statusEl, "");
  renderBetHub();
  toast(`Bet placed · ${fmt(stake)} at ${odds.toFixed(2)}`);
}

/* ═══════════════════════════════════════════════════════════════════
   GAMES
   ═══════════════════════════════════════════════════════════════════ */
const gameState = { id: null, opponent: "random" };

function openGame(gameId) {
  const g = GAMES.find(x => x.id === gameId); if (!g) return;
  gameState.id = g.id;
  gameState.opponent = "random";
  $("#betGameIcon").textContent = g.icon;
  $("#betGameName").textContent = g.name;
  $("#betGameDesc").textContent = g.desc;
  $("#betGameStake").value = "";
  $("#betGameLinkSection").hidden = true;
  $$(".bet-opponent-btn").forEach(c =>
    c.classList.toggle("active", c.dataset.opponent === "random"));
  setStatus($("#betGameStatus"), "");
  openEl("#betGameModal");
}

function startGame() {
  const stake = num($("#betGameStake").value);
  if (stake < 10) return setStatus($("#betGameStatus"), "Minimum stake is ZMW 10.");
  if (stake > state.wallet) return setStatus($("#betGameStatus"), "Insufficient wallet balance.");
  state.wallet -= stake;
  const g = GAMES.find(x => x.id === gameState.id);
  state.bets.push({
    id: uid(),
    type: "game",
    title: `${g.name} · ${gameState.opponent === "friend" ? "Friend challenge" : "Random opponent"}`,
    detail: `Stake ${fmt(stake)} · winner takes ${fmt(stake * 1.9)}`,
    potential: stake * 1.9,
    status: "live",
  });
  closeEl("#betGameModal");
  renderBetHub();
  toast(`Game lobby created · ${fmt(stake)}`);
}

/* ═══════════════════════════════════════════════════════════════════
   CHESS — tournaments
   ═══════════════════════════════════════════════════════════════════ */
function prizePool(t) { return t.fee * t.max; }

function tournamentCard(t, actionLabel, actionAttr) {
  const pct = Math.round((t.players / t.max) * 100);
  const start = t.start
    ? new Date(t.start).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
    : "TBC";
  return `
    <article class="chess-hub-card">
      <div class="chess-hub-card-top">
        <span class="chess-hub-card-fmt">${t.format}</span>
        <span class="bet-pill">${t.status}</span>
      </div>
      <div class="chess-hub-card-name">${esc(t.name)}</div>
      <div class="chess-hub-card-rows">
        <div><span>Entry fee</span><b>${t.fee ? fmt(t.fee) : "Free"}</b></div>
        <div><span>Prize pool</span><b>${fmt(prizePool(t))}</b></div>
        <div><span>Players</span><b>${t.players} / ${t.max}</b></div>
        <div><span>Starts</span><b>${start}</b></div>
      </div>
      <div class="chess-hub-card-bar"><span style="width:${pct}%"></span></div>
      ${actionLabel ? `<button class="chess-hub-btn primary" ${actionAttr}="${t.id}">
        <i class="fas fa-sign-in-alt"></i> ${actionLabel}</button>` : ""}
    </article>`;
}

function renderChessLobby() {
  const grid = $("#chessTournamentGrid"); if (!grid) return;
  const fmtF = $("#chessFilterFormat")?.value || "";
  const feeF = $("#chessFilterFee")?.value || "";
  const stF  = $("#chessFilterStatus")?.value || "all";
  const list = state.chess.tournaments.filter(t => {
    if (fmtF && t.format !== fmtF) return false;
    if (stF !== "all" && t.status !== stF) return false;
    if (feeF === "free" && t.fee !== 0) return false;
    if (feeF === "low"  && !(t.fee > 0 && t.fee <= 50)) return false;
    if (feeF === "mid"  && !(t.fee > 50 && t.fee <= 200)) return false;
    if (feeF === "high" && !(t.fee > 200)) return false;
    return true;
  });
  grid.innerHTML = list.map(t =>
    tournamentCard(t, t.status === "finished" ? null : "Join", "data-chess-join")
  ).join("");
  const empty = $("#chessLobbyEmpty");
  if (empty) empty.hidden = list.length > 0;
}

function renderChessMine() {
  const grid = $("#chessMyList"); if (!grid) return;
  const mine = state.chess.mine;
  $("#chessMyActive").textContent    = mine.filter(t => t.status !== "finished").length;
  $("#chessMyCompleted").textContent = mine.filter(t => t.status === "finished").length;
  $("#chessMyWinnings").textContent  = fmt(mine.reduce((s, t) => s + (t.winnings || 0), 0));
  grid.innerHTML = mine.map(t => tournamentCard(t, null, "")).join("");
  const empty = $("#chessMyEmpty");
  if (empty) empty.hidden = mine.length > 0;
}

function renderChessWallet() {
  $("#chessWalletBalance").textContent = fmt(state.chess.wallet);
  const tx = state.chess.tx;
  const empty = $("#chessTxEmpty");
  if (empty) empty.hidden = tx.length > 0;
  $("#chessTxBody").innerHTML = tx.map(t => `
    <tr>
      <td>${new Date(t.at).toLocaleDateString()}</td>
      <td>${t.type}</td>
      <td>${esc(t.desc)}</td>
      <td style="color:${t.amount < 0 ? "var(--zbs-red)" : "var(--zbs-green-d)"};font-weight:700">${fmt(t.amount)}</td>
      <td>${t.status}</td>
    </tr>`).join("");
}

function chessLogTx(type, desc, amount) {
  state.chess.tx.unshift({ at: Date.now(), type, desc, amount, status: "completed" });
}

function renderPrizePreview() {
  const fee = num($("#chessEntryFee")?.value);
  const max = num($("#chessMaxPlayers")?.value);
  const prize = $("#chessPrizeStructure")?.value || "wta";
  const pool = fee * max;
  const rows = (PRIZE_SPLITS[prize] || [100]).map((pct, i) => `
    <div><span>${i + 1}${["st","nd","rd"][i] || "th"} place · ${pct}%</span>
      <b>${fmt(pool * pct / 100)}</b></div>`).join("");
  $("#chessPrizePreview").innerHTML =
    `<div><span>Prize pool</span><b>${fmt(pool)}</b></div>${rows}`;
}

function renderChess() {
  renderChessLobby();
  renderChessMine();
  renderChessWallet();
  renderPrizePreview();
  saveHub();
}

function createTournament(e) {
  e.preventDefault();
  const statusEl = $("#chessCreateStatus");
  const name = $("#chessName").value.trim();
  if (!name) return setStatus(statusEl, "Please enter a tournament name.");

  const t = {
    id: "t" + uid(),
    name,
    format: $("#chessFormat").value,
    max: num($("#chessMaxPlayers").value),
    players: 1,
    fee: num($("#chessEntryFee").value),
    prize: $("#chessPrizeStructure").value,
    start: $("#chessStartTime").value || "",
    status: "registering",
  };
  state.chess.tournaments.unshift(t);
  state.chess.mine.unshift(Object.assign({}, t, { winnings: 0 }));
  if (t.fee > 0) {
    state.chess.wallet -= t.fee;
    chessLogTx("Entry fee", t.name, -t.fee);
  }
  $("#chessShareLink").value = `https://zbs.app/chess/join/${t.id.toUpperCase()}`;
  setStatus(statusEl, `Tournament created · invite link ready`, "ok");
  $("#chessCreateForm").reset();
  renderChess();
  toast(`Tournament created: ${t.name}`);
}

function joinTournament(id) {
  const t = state.chess.tournaments.find(x => x.id === id); if (!t) return;
  if (state.chess.mine.some(m => m.id === t.id)) return toast("Already joined");
  if (t.status === "finished") return toast("Tournament finished");
  if (t.players >= t.max) return toast("Tournament full");
  if (t.fee > state.chess.wallet)
    return setStatus($("#chessJoinStatus"), "Insufficient chess wallet balance.");
  t.players += 1;
  if (t.fee > 0) {
    state.chess.wallet -= t.fee;
    chessLogTx("Entry fee", t.name, -t.fee);
  }
  state.chess.mine.unshift(Object.assign({}, t, { winnings: 0 }));
  renderChess();
  toast(`Joined ${t.name}`);
}

function joinByCode() {
  const statusEl = $("#chessJoinStatus");
  const raw = $("#chessJoinCode").value.trim();
  if (!raw) return setStatus(statusEl, "Enter a code or invite link.");
  const token = raw.split("/").pop().toLowerCase();
  const match = state.chess.tournaments.find(t =>
    t.id.toLowerCase() === token || t.id.toUpperCase() === raw.toUpperCase());
  if (!match) return setStatus(statusEl, "No tournament found for that code.");
  setStatus(statusEl, "");
  joinTournament(match.id);
}
/* ════════════════════════════════════════════════════════════════
   REAL-TIME CHESS — BroadcastChannel + localStorage sync
   Works across browser tabs on the same origin.
   To go cross-device, swap `_broadcast()` for a WebSocket emit
   and `_poll()` for a socket "move" listener — same contract.
   ════════════════════════════════════════════════════════════════ */
const RealtimeChess = (() => {
  const CHANNEL_NAME = "zbs_chess_rt";
  const storageKey = (room) => `zbs_chess_room_${room}`;

  let channel = null;
  let roomId = null;
  let myColor = null;          // 'w' | 'b'
  let opponentConnected = false;
  let pollTimer = null;
  let lastPolledAt = 0;

  let onRemoteMove = null;
  let onRemoteJoin = null;
  let onRemoteLeave = null;

  function _ensureChannel() {
    if (channel) return;
    if (typeof BroadcastChannel === "undefined") return;
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (e) => {
      const { type, room, ...data } = e.data || {};
      if (room !== roomId) return;
      switch (type) {
        case "hello":
          // Opponent joined — reply so they know our colour
          _broadcast({ type: "hello-back", color: myColor });
          opponentConnected = true;
          if (onRemoteJoin) onRemoteJoin({ color: data.color });
          break;
        case "hello-back":
          opponentConnected = true;
          if (onRemoteJoin) onRemoteJoin({ color: data.color });
          break;
        case "move":
          if (onRemoteMove) onRemoteMove(data.move);
          break;
        case "leave":
        case "resign":
          opponentConnected = false;
          if (onRemoteLeave) onRemoteLeave({ reason: type });
          break;
      }
    };
  }

  function _broadcast(msg) {
    if (!roomId) return;
    if (channel) {
      try { channel.postMessage({ ...msg, room: roomId }); } catch (_) {}
    }
    if (msg.type === "move") {
      const key = storageKey(roomId);
      const s = JSON.parse(localStorage.getItem(key) || "{}");
      s.moves = [...(s.moves || []), msg.move];
      s.updatedAt = Date.now();
      try { localStorage.setItem(key, JSON.stringify(s)); } catch (_) {}
    }
  }

  function _poll() {
    if (!roomId) return;
    const s = JSON.parse(localStorage.getItem(storageKey(roomId)) || "{}");
    if (s.updatedAt && s.updatedAt > lastPolledAt) {
      lastPolledAt = s.updatedAt;
      const moves = s.moves || [];
      // Apply any moves we haven't seen yet
      const applied = board.history.length;
      for (let i = applied; i < moves.length; i++) {
        const mv = moves[i];
        if (mv.by && mv.by !== myColor && onRemoteMove) {
          onRemoteMove(mv);
        }
      }
    }
  }

  /**
   * Join or create a room. Returns { color, players } so the caller
   * can react to "I'm White, waiting for opponent" vs "I'm Black".
   */
  function join(room, preferredColor) {
    roomId = room;
    _ensureChannel();

    const key = storageKey(room);
    let s = {};
    try { s = JSON.parse(localStorage.getItem(key) || "{}"); } catch (_) {}
    s.players = s.players || {};
    s.moves = s.moves || [];

    let color;
    if (preferredColor === "w" && !s.players.w) {
      color = "w"; s.players.w = Date.now();
    } else if (preferredColor === "b" && !s.players.b) {
      color = "b"; s.players.b = Date.now();
    } else if (!s.players.w) {
      color = "w"; s.players.w = Date.now();
    } else if (!s.players.b) {
      color = "b"; s.players.b = Date.now();
    } else {
      color = "spectator";
    }
    myColor = color;
    s.updatedAt = Date.now();
    try { localStorage.setItem(key, JSON.stringify(s)); } catch (_) {}

    lastPolledAt = 0;
    _broadcast({ type: "hello", color });

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(_poll, 500);

    // If a peer was already here, greet after a short delay
    setTimeout(() => {
      if (!opponentConnected) {
        _broadcast({ type: "hello", color });
      }
    }, 300);

    return {
      color,
      players: s.players,
      waiting: color === "w" ? !s.players.b : color === "b" ? !s.players.w : false,
    };
  }

  function leave() {
    if (roomId) {
      _broadcast({ type: "leave" });
      const key = storageKey(roomId);
      try {
        const s = JSON.parse(localStorage.getItem(key) || "{}");
        if (s.players && myColor) delete s.players[myColor];
        s.updatedAt = Date.now();
        localStorage.setItem(key, JSON.stringify(s));
      } catch (_) {}
    }
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    roomId = null;
    myColor = null;
    opponentConnected = false;
    lastPolledAt = 0;
  }

  function sendMove(move) {
    if (!roomId) return;
    _broadcast({ type: "move", move: { ...move, by: myColor } });
  }

  function resign() {
    if (!roomId) return;
    _broadcast({ type: "resign" });
    try {
      const key = storageKey(roomId);
      const s = JSON.parse(localStorage.getItem(key) || "{}");
      s.resignedBy = myColor;
      s.updatedAt = Date.now();
      localStorage.setItem(key, JSON.stringify(s));
    } catch (_) {}
  }

  return {
    join, leave, sendMove, resign,
    isConnected: () => opponentConnected,
    getColor: () => myColor,
    getRoomId: () => roomId,
    setOnRemoteMove: (fn) => onRemoteMove = fn,
    setOnRemoteJoin: (fn) => onRemoteJoin = fn,
    setOnRemoteLeave: (fn) => onRemoteLeave = fn,
  };
})();
/* ═══════════════════════════════════════════════════════════════════
   CHESS — engine (compact, no castling / en-passant)
   ═══════════════════════════════════════════════════════════════════ */
const Chess = (() => {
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
          if (target && isWhite(target) !== isWhite(piece))
            out.push({ from: i, to: rr * 8 + cc });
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
  return { START, GLYPH, isWhite, other, fromFen, legal, apply, inCheck };
})();

/* ═══════════════════════════════════════════════════════════════════
   CHESS — board UI
   ═══════════════════════════════════════════════════════════════════ */
const board = {
  squares: null, turn: "w", selected: -1,
  moves: [], flipped: false, history: [], over: false,
};
const squareName = i => "abcdefgh"[i & 7] + (8 - (i >> 3));

function newChessGame(opts = {}) {
  board.squares = Chess.fromFen(Chess.START);
  board.turn = "w";
  board.selected = -1;
  board.moves = [];
  board.history = [];
  board.over = false;
  board.myColor = opts.myColor || board.myColor || "w";
  board.mode = opts.mode || board.mode || "local";   // "local" | "room" | "computer"
  board.clockW = opts.clock || 600;
  board.clockB = opts.clock || 600;

  const go = $("#chessGameOver");
  if (go) go.hidden = true;

  renderChessBoard();
  renderMoveHistory();
  updatePlayerStatuses();
  updateClocks();
  startClock();

  // Computer mode: if computer is White, move first
  if (board.mode === "computer" && board.myColor === "b") {
    setTimeout(() => computerMove(), 600);
  }
}

function renderChessBoard() {
  const el = $("#chessBoard"); if (!el) return;
  const order = [];
  for (let i = 0; i < 64; i++) order.push(board.flipped ? 63 - i : i);
  el.innerHTML = order.map(i => {
    const r = i >> 3, c = i & 7;
    const dark = (r + c) % 2 === 1;
    const piece = board.squares[i];
    const cls = ["chess-hub-sq", dark ? "dark" : "light"];
    if (i === board.selected) cls.push("sel");
    const target = board.moves.find(m => m.to === i);
    if (target) cls.push(piece ? "cap" : "mv");
    const glyph = piece
      ? `<span class="chess-hub-pc ${Chess.isWhite(piece) ? "w" : "b"}">${Chess.GLYPH[piece.toLowerCase()]}</span>`
      : "";
    return `<div class="${cls.join(" ")}" data-square="${i}">${glyph}</div>`;
  }).join("");

  $("#chessTurnLabel").textContent = board.over
    ? "Game over"
    : (board.turn === "w" ? "White's turn" : "Black's turn");

  $("#chessMoveHistory").innerHTML = board.history.length
    ? board.history.map(m => `<span class="mv">${m}</span>`).join("")
    : '<span class="chess-hub-muted">No moves yet</span>';
}

function onSquareClick(idx) {
  if (board.over) return;

  // In room mode, only allow moves on your own turn
  if (board.mode === "room" && board.turn !== board.myColor) return;

  if (board.selected >= 0) {
    const move = board.moves.find(m => m.to === idx);
    if (move) return playChessMove(move);
  }
  const piece = board.squares[idx];
  if (piece && Chess.isWhite(piece) === (board.turn === "w")) {
    // In room mode, don't let the player pick up opponent's pieces
    if (board.mode === "room" && board.turn !== board.myColor) return;
    board.selected = idx;
    board.moves = Chess.legal(board.squares, board.turn).filter(m => m.from === idx);
  } else {
    board.selected = -1;
    board.moves = [];
  }
  renderChessBoard();
}

function playChessMove(move, fromRemote = false) {
  // In room mode, only the active player may move
  if (board.mode === "room" && !fromRemote && board.turn !== board.myColor) {
    toast("It's not your turn");
    return;
  }

  const notation = squareName(move.from) + squareName(move.to);
  board.squares = Chess.apply(board.squares, move);
  board.turn = Chess.other(board.turn);
  board.selected = -1;
  board.moves = [];
  board.history.push(notation);
/* ─── Move history ────────────────────────────────────────── */
function renderMoveHistory() {
  const el = $("#chessMoveHistory");
  if (!el) return;
  el.innerHTML = board.history.length
    ? board.history.map(m => `<span class="mv">${m}</span>`).join("")
    : '<span class="chess-hub-muted">No moves yet</span>';
}

/* ─── Player cards status ─────────────────────────────────── */
function updatePlayerStatuses() {
  const you = board.mode === "local" ? "both"
            : board.mode === "computer" ? (board.myColor === "w" ? "white" : "black")
            : (board.myColor === "w" ? "white" : "black");

  const blackCard = $("#chessBlackCard");
  const whiteCard = $("#chessWhiteCard");
  const blackStat = $("#chessBlackStatus");
  const whiteStat = $("#chessWhiteStatus");

  // Clear turn highlight, then add to whoever is on turn
  [blackCard, whiteCard].forEach(c => c?.classList.remove("turn"));
  if (!board.over) {
    if (board.turn === "b") blackCard?.classList.add("turn");
    else whiteCard?.classList.add("turn");
  }

  // Black status text
  let blackText = "—";
  if (board.mode === "local") blackText = "Player 2";
  else if (board.mode === "computer") blackText = you === "black" ? "You" : "Computer";
  else if (board.mode === "room") {
    if (you === "black") blackText = "You";
    else if (RealtimeChess.isConnected()) blackText = "Opponent";
    else blackText = "Waiting…";
  }
  if (blackStat) {
    blackStat.textContent = blackText;
    blackStat.className = "chess-player-card-status " +
      (you === "black" ? "me" :
       blackText === "Waiting…" ? "waiting" :
       blackText === "Opponent" ? "connected" : "");
  }

  // White status text
  let whiteText = "—";
  if (board.mode === "local") whiteText = "Player 1";
  else if (board.mode === "computer") whiteText = you === "white" ? "You" : "Computer";
  else if (board.mode === "room") {
    if (you === "white") whiteText = "You";
    else if (RealtimeChess.isConnected()) whiteText = "Opponent";
    else whiteText = "Waiting…";
  }
  if (whiteStat) {
    whiteStat.textContent = whiteText;
    whiteStat.className = "chess-player-card-status " +
      (you === "white" ? "me" :
       whiteText === "Waiting…" ? "waiting" :
       whiteText === "Opponent" ? "connected" : "");
  }

  // Resign button visibility (only show when actively playing)
  const resignBtn = $("#chessResignBtn");
  if (resignBtn) {
    resignBtn.hidden = !(board.mode !== "local" && !board.over);
  }

  // Turn label
  const turnLabel = $("#chessTurnLabel");
  if (turnLabel) {
    if (board.over) turnLabel.textContent = "Game over";
    else if (board.mode === "room" && !RealtimeChess.isConnected())
      turnLabel.textContent = "Waiting for opponent…";
    else if (board.mode === "computer" && board.turn !== board.myColor)
      turnLabel.textContent = "Computer is thinking…";
    else if (board.mode === "computer")
      turnLabel.textContent = "Your turn";
    else
      turnLabel.textContent = board.turn === "w" ? "White's turn" : "Black's turn";
  }
}

/* ─── Clocks ──────────────────────────────────────────────── */
function updateClocks() {
  const w = $("#chessClockWhite");
  const b = $("#chessClockBlack");
  const fmtClock = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${String(sec).padStart(2, "0")}`;
  };
  if (w) { w.textContent = fmtClock(board.clockW); w.classList.toggle("low", board.clockW <= 60); }
  if (b) { b.textContent = fmtClock(board.clockB); b.classList.toggle("low", board.clockB <= 60); }
}

let _clockHandle = null;
function startClock() {
  if (_clockHandle) clearInterval(_clockHandle);
  _clockHandle = setInterval(() => {
    if (board.over) return;
    // Only tick in room/computer mode; local mode is untimed for practice
    if (board.mode === "local") return;
    if (board.turn === "w") board.clockW = Math.max(0, board.clockW - 1);
    else board.clockB = Math.max(0, board.clockB - 1);
    updateClocks();
    if (board.clockW === 0 || board.clockB === 0) {
      board.over = true;
      const winner = board.clockW === 0 ? "Black" : "White";
      $("#chessGameOverText").textContent = `${winner} wins`;
      $("#chessGameOverSub").textContent = "Time out";
      $("#chessGameOver").hidden = false;
      stopClock();
    }
  }, 1000);
}
function stopClock() {
  if (_clockHandle) clearInterval(_clockHandle);
  _clockHandle = null;
}

/* ─── Computer opponent (random legal + prefers captures) ── */
function computerMove() {
  if (board.over) return;
  const legal = Chess.legal(board.squares, board.turn);
  if (!legal.length) return;
  const captures = legal.filter(m => board.squares[m.to]);
  const pool = captures.length ? captures : legal;
  const move = pool[Math.floor(Math.random() * pool.length)];
  playChessMove(move, true);
}
  // Broadcast to opponent
  if (board.mode === "room" && !fromRemote) {
    RealtimeChess.sendMove(move);
  }

  // Game-over detection
  const replies = Chess.legal(board.squares, board.turn);
  if (!replies.length) {
    board.over = true;
    const mated = Chess.inCheck(board.squares, board.turn);
    const winner = board.turn === "w" ? "Black" : "White";
    $("#chessGameOverText").textContent = mated ? `${winner} wins` : "Draw";
    $("#chessGameOverSub").textContent = mated ? "Checkmate" : "Stalemate — no legal moves";
    $("#chessGameOver").hidden = false;
    stopClock();
  } else if (Chess.inCheck(board.squares, board.turn)) {
    toast("Check!");
  }

  renderChessBoard();
  renderMoveHistory();
  updatePlayerStatuses();

  // Computer replies if it's now its turn
  if (board.mode === "computer" && !board.over && board.turn !== board.myColor) {
    setTimeout(() => computerMove(), 500);
  }
}

/* ═══════════════════════════════════════════════════════════════════
   TAB WIRING
   ═══════════════════════════════════════════════════════════════════ */
function bindBetTabs() {
  $$("[data-bet-tab]").forEach(tab => {
    tab.addEventListener("click", () => {
      const key = tab.dataset.betTab;
      $$("[data-bet-tab]").forEach(t => {
        const on = t === tab;
        t.classList.toggle("active", on);
        t.setAttribute("aria-selected", String(on));
      });
      $$("[data-panel]").forEach(p => p.classList.toggle("active", p.dataset.panel === key));
    });
  });
}
function bindChessTabs() {
  $$("[data-chess-tab]").forEach(tab => {
    tab.addEventListener("click", () => {
      const key = tab.dataset.chessTab;
      $$("[data-chess-tab]").forEach(t => {
        const on = t === tab;
        t.classList.toggle("active", on);
        t.setAttribute("aria-selected", String(on));
      });
      $$("[data-chess-panel]").forEach(p =>
        p.classList.toggle("active", p.dataset.chessPanel === key));
      if (key === "play") renderChessBoard();
    });
  });
}

/* ═══════════════════════════════════════════════════════════════════
   SINGLE CLICK DELEGATION
   ═══════════════════════════════════════════════════════════════════ */
document.addEventListener("click", e => {
  /* AI chatbot suggestions */
  const aiMsg = e.target.closest("[data-msg]");
  if (aiMsg) {
    const m = aiMsg.dataset.msg.toLowerCase();
    if (m.includes("betting")) { renderBetHub(); openEl("#betModal"); return; }
    if (m.includes("chess"))   { renderChess(); openEl("#chessHubModal"); return; }
  }

  const el = e.target.closest(
    "[data-action],[data-bet-pvp-event],[data-place-pick],[data-quick]," +
    "[data-company],[data-remove-company],[data-slip-del]," +
    "[data-bet-game],[data-chess-join],[data-opponent],[data-square]"
  );
  if (!el) return;
  const d = el.dataset;
/* ─── Room create / join / copy ─────────────────────────── */
if (d.action === "createChessRoom") {
  const room = ($("#chessRoomInput").value.trim() || "zbs-" + uid().slice(0, 5))
    .toLowerCase().replace(/[^a-z0-9-]/g, "-");
  $("#chessRoomInput").value = room;
  const result = RealtimeChess.join(room, "w");
  board.mode = "room";
  board.myColor = result.color === "b" ? "b" : "w";
  newChessGame({ mode: "room", myColor: board.myColor });

  // Update side info
  $("#chessRoleLabel").textContent =
    board.myColor === "w" ? "White" : board.myColor === "b" ? "Black" : "Spectator";
  $("#chessRoomLabel").textContent = room;
  $("#chessOpponentLabel").textContent =
    RealtimeChess.isConnected() ? "Connected" : "Waiting…";

  // Show share link
  const linkRow = $("#chessRoomLinkRow");
  const linkInput = $("#chessRoomLink");
  if (linkRow && linkInput) {
    linkRow.hidden = false;
    const base = window.location.href.split("#")[0].split("?")[0];
    linkInput.value = `${base}?chessRoom=${encodeURIComponent(room)}`;
  }
  toast(`Room "${room}" created — you are ${result.color === "b" ? "Black" : "White"}`);
  return;
}

if (d.action === "joinChessRoom") {
  const room = ($("#chessRoomInput").value.trim() || "").toLowerCase().replace(/[^a-z0-9-]/g, "-");
  if (!room) return toast("Enter a room code first");
  const result = RealtimeChess.join(room, null);
  board.mode = "room";
  board.myColor = result.color === "spectator" ? "w" : result.color;
  newChessGame({ mode: "room", myColor: board.myColor });

  $("#chessRoleLabel").textContent =
    result.color === "w" ? "White" :
    result.color === "b" ? "Black" : "Spectator";
  $("#chessRoomLabel").textContent = room;
  $("#chessOpponentLabel").textContent =
    RealtimeChess.isConnected() ? "Connected" :
    result.waiting ? "Waiting…" : "—";

  if (result.color === "spectator") {
    toast("This room is full — you're spectating");
  } else {
    toast(`Joined as ${result.color === "w" ? "White" : "Black"}`);
  }
  return;
}

if (d.action === "copyChessRoomLink") {
  const inp = $("#chessRoomLink");
  if (!inp || !inp.value) return;
  navigator.clipboard?.writeText(inp.value).then(
    () => toast("Link copied"),
    () => toast("Copy failed")
  );
  return;
}

if (d.action === "playVsComputer") {
  RealtimeChess.leave();
  board.mode = "computer";
  board.myColor = "w";
  newChessGame({ mode: "computer", myColor: "w" });
  $("#chessRoleLabel").textContent = "White (vs Computer)";
  $("#chessRoomLabel").textContent = "—";
  $("#chessOpponentLabel").textContent = "Computer";
  toast("Playing vs Computer — you're White");
  return;
}

if (d.action === "resignChessGame") {
  if (board.over) return;
  board.over = true;
  if (board.mode === "room") RealtimeChess.resign();
  const winner = board.turn === "w" ? "Black" : "White";
  $("#chessGameOverText").textContent = `${winner} wins`;
  $("#chessGameOverSub").textContent = "You resigned";
  $("#chessGameOver").hidden = false;
  stopClock();
  updatePlayerStatuses();
  return;
}
  /* ═══ MODAL OPEN / CLOSE ═══ */
  if (d.action === "openBetting" || d.action === "openBet" || d.action === "openBetHub")
    { renderBetHub(); openEl("#betModal"); return; }
  if (d.action === "closeBet" || d.action === "closeBetHub")
    return closeEl("#betModal");
  if (d.action === "openBetHistory")
    { renderHistory(); openEl("#betHistoryModal"); return; }
  if (d.action === "closeBetHistory")
    return closeEl("#betHistoryModal");
  if (d.action === "closeBetPlace") { clearInterval(place.timer); return closeEl("#betPlaceModal"); }
  if (d.action === "closeBetGame") return closeEl("#betGameModal");
  if (d.action === "openChessHub" || d.action === "openChess")
    { renderChess(); openEl("#chessHubModal"); return; }
  if (d.action === "closeChessHub" || d.action === "closeChess")
    return closeEl("#chessHubModal");

  /* ═══ COMPANY FORM ═══ */
  if (d.action === "openAddBettingCompanyForm") return openAddForm();
  if (d.action === "closeAddBettingCompanyForm") return closeAddForm();
  if (d.action === "openManageBettingCompanies") return openManagePanel();
  if (d.action === "removeBettingCompany") return removeCompany(d.companyId);

  /* ═══ COMPANY OUTCOME → SLIP ═══ */
  if (d.action === "betCompanyPickOutcome") {
    addToSlip({
      companyId: d.companyId,
      companyName: d.companyName,
      eventId: d.eventId,
      eventName: d.eventName,
      label: d.label,
      odds: Number(d.odds),
    });
    return;
  }

  /* ═══ BETTING ═══ */
  if (d.action === "confirmBetPlace") return confirmPlace();
  if (d.action === "cancelBetMatch") {
    clearInterval(place.timer);
    $("#betMatchmakingSection").hidden = true;
    return setStatus($("#betPlaceStatus"), "Match cancelled.");
  }
  if (d.action === "placeCombinedBet") return placeCombined();
  if (d.action === "clearBetSlip") {
    state.slip = [];
    renderSlip();
    saveHub();
    return;
  }
  if (d.action === "startBetGame") return startGame();

  if (d.betPvpEvent) return openPlaceBet(d.betPvpEvent, d.betPvpPick);
  if (d.placePick) {
    place.pick = d.placePick;
    $$("#betPlacePicks .bet-outcome-btn").forEach(b => {
      const on = b.dataset.placePick === d.placePick;
      b.style.borderColor = on ? "var(--zbs-green)" : "";
      b.style.background  = on ? "var(--zbs-green-l)" : "";
    });
    return;
  }
  if (d.quick) { $("#betPlaceAmount").value = d.quick; return; }

  if (d.company) { setActiveCompanyId(d.company); return; }
  if (d.removeCompany) { e.stopPropagation(); return removeCompany(d.removeCompany); }
  if (d.slipDel !== undefined) {
    state.slip.splice(Number(d.slipDel), 1);
    renderSlip();
    saveHub();
    return;
  }
  if (d.betGame) return openGame(d.betGame);
  if (d.opponent) {
    gameState.opponent = d.opponent;
    $$(".bet-opponent-btn").forEach(c => c.classList.toggle("active", c === el));
    $("#betGameLinkSection").hidden = d.opponent !== "friend";
    if (d.opponent === "friend")
      $("#betGameLinkInput").value = `https://zbs.app/play/${gameState.id}/${uid()}`;
    return;
  }

  /* ═══ CHESS ═══ */
  if (d.chessJoin) return joinTournament(d.chessJoin);
  if (d.action === "refreshChess") return renderChessLobby();
  if (d.action === "joinChessTournament") return joinByCode();
  if (d.action === "copyChessLink") {
    const link = $("#chessShareLink").value;
    if (!link) return toast("Create a tournament first");
    return navigator.clipboard?.writeText(link).then(
      () => toast("Link copied"),
      () => toast("Copy failed")
    );
  }
  if (d.action === "chessDeposit") {
    state.chess.wallet += 100;
    chessLogTx("Deposit", "Wallet top-up", 100);
    renderChess();
    return toast("Deposited ZMW 100");
  }
  if (d.action === "flipChessBoard") {
    board.flipped = !board.flipped;
    return renderChessBoard();
  }
  if (d.action === "newChessGame") return newChessGame();
  if (d.action === "joinCasualRoom") {
    const room = $("#chessCasualRoom").value.trim() || "casual-" + uid().slice(0, 4);
    $("#chessRoomLabel").textContent = room;
    $("#chessRoleLabel").textContent = "Player";
    return toast(`Joined room ${room}`);
  }
  if (d.square !== undefined) return onSquareClick(Number(d.square));
});

/* ═══════════════════════════════════════════════════════════════════
   DIRECT LISTENERS
   ═══════════════════════════════════════════════════════════════════ */
$("#betCompanySelect")?.addEventListener("change", () => {
  renderCompanyChips();
  renderCompanyEvents();
});
$("#betCompanyAddForm")?.addEventListener("submit", handleAddSubmit);
$("#betSlipStake")?.addEventListener("input", renderSlip);
$("#betCompanyConfirmBtn")?.addEventListener("click", placeCombined);

["chessFilterFormat", "chessFilterFee", "chessFilterStatus"].forEach(id =>
  $("#" + id)?.addEventListener("change", renderChessLobby));

$("#chessCreateForm")?.addEventListener("submit", createTournament);
$("#chessCreateForm")?.addEventListener("reset", () => setTimeout(renderPrizePreview, 0));
$("#chessEntryFee")?.addEventListener("input", renderPrizePreview);
$("#chessMaxPlayers")?.addEventListener("input", renderPrizePreview);
$("#chessPrizeStructure")?.addEventListener("change", renderPrizePreview);

$("#betCopyLinkBtn")?.addEventListener("click", () => {
  const inp = $("#betGameLinkInput");
  if (!inp?.value) return;
  navigator.clipboard?.writeText(inp.value);
  toast("Link copied");
});

/* ESC closes topmost modal */
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const stack = ["#chessHubModal", "#betHistoryModal", "#betGameModal", "#betPlaceModal", "#betModal"];
  const top = stack.find(id => $(id) && !$(id).hidden);
  if (top) closeEl(top);
});

/* ═══════════════════════════════════════════════════════════════════
   BOOT
   ═══════════════════════════════════════════════════════════════════ */
loadHub();
bindBetTabs();
bindChessTabs();
renderBetHub();
renderChess();
newChessGame({ mode: "local", myColor: "w" });
RealtimeChess.setOnRemoteMove((remoteMove) => {
  // Validate + apply the remote move locally
  const legal = Chess.legal(board.squares, board.turn);
  const match = legal.find(m => m.from === remoteMove.from && m.to === remoteMove.to);
  if (match) playChessMove(match, true);
});

RealtimeChess.setOnRemoteJoin(() => {
  updatePlayerStatuses();
});

RealtimeChess.setOnRemoteLeave(({ reason }) => {
  updatePlayerStatuses();
  if (reason === "resign" && !board.over) {
    board.over = true;
    const winner = board.turn === "w" ? "White" : "Black";
    $("#chessGameOverText").textContent = `${winner} wins`;
    $("#chessGameOverSub").textContent = "Opponent resigned";
    $("#chessGameOver").hidden = false;
  } else {
    toast("Opponent disconnected");
  }
});
/* Public API */
window.ZBSBetHub = {
  open:        () => { renderBetHub(); openEl("#betModal"); },
  openChess:   () => { renderChess();   openEl("#chessHubModal"); },
  addToSlip,
  render:      renderBetHub,
  companies:   BetHubCompanies,
};
window.B// Auto-join if the URL has ?chessRoom=…
(function autoJoinFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const room = params.get("chessRoom");
  if (!room) return;
  const clean = room.toLowerCase().replace(/[^a-z0-9-]/g, "-");
  if (!clean) return;
  // Small delay so the hub DOM is ready
  setTimeout(() => {
    const input = $("#chessRoomInput");
    if (input) input.value = clean;
    document.querySelector('[data-action="joinChessRoom"]')?.click();
    // Also open the chess hub itself
    openEl("#chessHubModal");
    document.querySelector('[data-chess-tab="play"]')?.click();
  }, 250);
})();etHub = window.ZBSBetHub;

console.log("[ZBSBetHub] ready ·", BetHubCompanies.list().length, "companies");

/* ============================================================
   ZBS BET HUB CONTROLLER
   ============================================================ */
(function () {
    'use strict';

    const $ = (s, r) => (r || document).querySelector(s);
    const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

    const betModal = $('#betHubModal');
    const historyModal = $('#betHistoryModal');
    if (!betModal) return;

    // ---------- SAMPLE EVENTS ----------
    const EVENTS = {
        sports: [
            { id: 's1', league: 'Premier League', title: 'Arsenal vs Chelsea', time: 'Sat 15:00',
              picks: [
                { label: '1', odds: 2.10, name: 'Arsenal win' },
                { label: 'X', odds: 3.40, name: 'Draw' },
                { label: '2', odds: 3.20, name: 'Chelsea win' } ] },
            { id: 's2', league: 'La Liga', title: 'Real Madrid vs Barcelona', time: 'Sun 20:00',
              picks: [
                { label: '1', odds: 1.95, name: 'Real Madrid win' },
                { label: 'X', odds: 3.60, name: 'Draw' },
                { label: '2', odds: 3.80, name: 'Barcelona win' } ] },
            { id: 's3', league: 'Serie A', title: 'Juventus vs Inter', time: 'Sun 18:00',
              picks: [
                { label: '1', odds: 2.50, name: 'Juventus win' },
                { label: 'X', odds: 3.10, name: 'Draw' },
                { label: '2', odds: 2.80, name: 'Inter win' } ] },
        ],
        casino: [
            { id: 'c1', league: 'Blackjack', title: 'Classic Blackjack Table', time: 'Live now',
              picks: [ { label: 'Play', odds: 1.90, name: 'Enter table' } ] },
            { id: 'c2', league: 'Roulette', title: 'European Roulette', time: 'Live now',
              picks: [
                { label: 'Red',   odds: 2.00, name: 'Bet on Red' },
                { label: 'Black', odds: 2.00, name: 'Bet on Black' },
                { label: 'Green', odds: 36.0, name: 'Bet on 0' } ] },
        ],
        virtual: [
            { id: 'v1', league: 'Virtual Football', title: 'Virtual League Round 42', time: 'Next in 3 min',
              picks: [
                { label: '1', odds: 2.30, name: 'Home win' },
                { label: 'X', odds: 3.00, name: 'Draw' },
                { label: '2', odds: 2.70, name: 'Away win' } ] },
            { id: 'v2', league: 'Virtual Horse Racing', title: 'Race 7 — Ascot', time: 'Next in 5 min',
              picks: [
                { label: '#2', odds: 4.50, name: 'Thunderbolt' },
                { label: '#5', odds: 3.20, name: 'Silver Arrow' },
                { label: '#8', odds: 6.00, name: 'Midnight Fury' } ] },
        ],
        lottery: [
            { id: 'l1', league: 'Daily Jackpot', title: 'ZBS Daily Jackpot — 1M', time: 'Draw at 20:00',
              picks: [ { label: 'Ticket', odds: 0.0, name: 'Buy ticket' } ] },
            { id: 'l2', league: 'Pick 6', title: 'Pick 6 Weekly Draw', time: 'Sat 19:00',
              picks: [ { label: 'Ticket', odds: 0.0, name: 'Buy ticket' } ] },
        ],
    };

    // ---------- STATE ----------
    const state = {
        activeCategory: 'sports',
        slip: [],
        historyFilter: 'all',
    };

    // ---------- OPEN / CLOSE ----------
    function openBetHub() {
        syncWalletChip();
        renderCategory(state.activeCategory);
        renderSlip();
        betModal.hidden = false;
        requestAnimationFrame(() => betModal.classList.add('show'));
    }
    function closeBetHub() {
        betModal.classList.remove('show');
        setTimeout(() => { betModal.hidden = true; }, 250);
    }
    function openHistory() {
        renderHistory();
        historyModal.hidden = false;
        requestAnimationFrame(() => historyModal.classList.add('show'));
    }
    function closeHistory() {
        historyModal.classList.remove('show');
        setTimeout(() => { historyModal.hidden = true; }, 250);
    }

    window.ZBSBetHub = { open: openBetHub, close: closeBetHub };

    // ---------- DELEGATION ----------
    document.addEventListener('click', (e) => {
        const t = e.target.closest('[data-action]');
        if (!t) return;
        const action = t.getAttribute('data-action');
        if (action === 'openBetHub' || action === 'openBetting') {
            e.preventDefault(); openBetHub();
        } else if (action === 'closeBetHub') {
            e.preventDefault(); closeBetHub();
        } else if (action === 'betViewHistory') {
            e.preventDefault(); openHistory();
        } else if (action === 'closeBetHistory') {
            e.preventDefault(); closeHistory();
        }
    });

    betModal.addEventListener('click', (e) => { if (e.target === betModal) closeBetHub(); });
    historyModal.addEventListener('click', (e) => { if (e.target === historyModal) closeHistory(); });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (!historyModal.hidden) return closeHistory();
        if (!betModal.hidden) return closeBetHub();
    });

    // ---------- WALLET CHIP ----------
   function syncWalletChip() {
    const bal  = parseFloat(localStorage.getItem('zbs_wallet_balance') || '0');
    const curr = localStorage.getItem('zbs_wallet_currency') || 'ZMW';

    const btn = document.getElementById('betWalletBalance');
    if (btn) {
        const amtEl = btn.querySelector('.bet-wallet-amount');
        if (amtEl) {
            amtEl.textContent = curr + ' ' + bal.toFixed(2);
        } else {
            // Fallback for older markup — full text replace
            btn.textContent = curr + ' ' + bal.toFixed(2);
        }
    }

    // Keep the other bet hub wallet chip (in the header) in sync too
    const chipBal = document.getElementById('betWalletCurrency');
    const chipCur = document.getElementById('betWalletCurrency');
    // (adjust IDs if your bet hub header uses different ones)
}

    // ---------- CATEGORY TABS ----------
    $$('.bet-category-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            const cat = tab.getAttribute('data-bet-category');
            state.activeCategory = cat;
            $$('.bet-category-tab').forEach(t => {
                const on = t === tab;
                t.classList.toggle('active', on);
                t.setAttribute('aria-selected', String(on));
            });
            renderCategory(cat);
        });
    });

    function renderCategory(cat) {
        $$('[data-bet-panel]').forEach(p => {
            p.hidden = p.getAttribute('data-bet-panel') !== cat;
        });
        const panel = document.querySelector(`[data-bet-panel="${cat}"]`);
        if (!panel) return;

        const events = EVENTS[cat] || [];
        panel.innerHTML = events.map(ev => `
            <div class="bet-event-card" data-event-id="${ev.id}">
                <div class="bet-event-head">
                    <div class="bet-event-meta">
                        <span class="bet-event-league">${escapeHtml(ev.league)}</span>
                        <span class="bet-event-title">${escapeHtml(ev.title)}</span>
                    </div>
                    <span class="bet-event-time">${escapeHtml(ev.time)}</span>
                </div>
                <div class="bet-odds-row">
                    ${ev.picks.map(p => `
                        <button class="bet-odds-btn" type="button"
                                data-event-id="${ev.id}"
                                data-event-title="${escapeHtml(ev.title)}"
                                data-pick-label="${escapeHtml(p.label)}"
                                data-pick-name="${escapeHtml(p.name)}"
                                data-odds="${p.odds}">
                            <span class="bet-odds-label">${escapeHtml(p.label)}</span>
                            <span class="bet-odds-value">${p.odds > 0 ? p.odds.toFixed(2) : '—'}</span>
                        </button>
                    `).join('')}
                </div>
            </div>
        `).join('');

        panel.querySelectorAll('.bet-odds-btn').forEach(btn => {
            if (isPickInSlip(btn.dataset.eventId, btn.dataset.pickLabel)) {
                btn.classList.add('active');
            }
            btn.addEventListener('click', () => {
                const odds = parseFloat(btn.dataset.odds);
                if (odds <= 0) { alert('This item requires direct purchase.'); return; }
                togglePick({
                    eventId: btn.dataset.eventId,
                    eventTitle: btn.dataset.eventTitle,
                    pick: btn.dataset.pickName,
                    label: btn.dataset.pickLabel,
                    odds,
                });
                btn.classList.toggle('active', isPickInSlip(btn.dataset.eventId, btn.dataset.pickLabel));
            });
        });
    }

    // ---------- SLIP ----------
    function isPickInSlip(eventId, pickLabel) {
        return state.slip.some(s => s.eventId === eventId && s.label === pickLabel);
    }

    function togglePick(pick) {
        const idx = state.slip.findIndex(s =>
            s.eventId === pick.eventId && s.label === pick.label);
        if (idx >= 0) state.slip.splice(idx, 1);
        else {
            state.slip = state.slip.filter(s => s.eventId !== pick.eventId);
            state.slip.push(pick);
        }
        renderSlip();
    }

    function renderSlip() {
        const items = $('#betSlipItems');
        const empty = $('#betSlipEmpty');
        const summary = $('#betSlipSummary');
        const count = $('#betSlipCount');
        if (count) count.textContent = String(state.slip.length);

        if (!state.slip.length) {
            if (empty) empty.style.display = '';
            if (summary) summary.hidden = true;
            items.innerHTML = '';
            return;
        }
        if (empty) empty.style.display = 'none';
        if (summary) summary.hidden = false;

        items.innerHTML = state.slip.map(s => `
            <li class="bet-slip-item" data-event-id="${s.eventId}" data-pick-label="${escapeHtml(s.label)}">
                <div class="bet-slip-item-info">
                    <div class="bet-slip-item-title">${escapeHtml(s.eventTitle)}</div>
                    <div class="bet-slip-item-pick">${escapeHtml(s.pick)}</div>
                </div>
                <div class="bet-slip-item-right">
                    <span class="bet-slip-item-odds">${s.odds.toFixed(2)}</span>
                    <button class="bet-slip-remove" aria-label="Remove">&times;</button>
                </div>
            </li>
        `).join('');

        items.querySelectorAll('.bet-slip-remove').forEach(btn => {
            btn.addEventListener('click', () => {
                const li = btn.closest('.bet-slip-item');
                const eventId = li.dataset.eventId;
                const pickLabel = li.dataset.pickLabel;
                state.slip = state.slip.filter(s =>
                    !(s.eventId === eventId && s.label === pickLabel));
                renderSlip();
                const eb = document.querySelector(
                    `.bet-odds-btn[data-event-id="${eventId}"][data-pick-label="${pickLabel}"]`);
                if (eb) eb.classList.remove('active');
            });
        });

        updateSlipTotals();
    }

    function updateSlipTotals() {
        const totalOdds = state.slip.reduce((acc, s) => acc * s.odds, 1);
        const stake = parseFloat($('#betSlipStake').value) || 0;
        const potential = totalOdds * stake;
        const curr = localStorage.getItem('zbs_wallet_currency') || 'ZMW';

        const oddsEl = $('#betSlipOdds'); if (oddsEl) oddsEl.textContent = totalOdds.toFixed(2);
        const potEl = $('#betSlipPotential'); if (potEl) potEl.textContent = `${curr} ${potential.toFixed(2)}`;
        const placeAmt = $('#betPlaceAmount'); if (placeAmt) placeAmt.textContent = `${curr} ${stake.toFixed(2)}`;
        validateBet();
    }

    $('#betSlipStake')?.addEventListener('input', updateSlipTotals);
    $$('.bet-quick-stakes button').forEach(b => {
        b.addEventListener('click', () => {
            const inp = $('#betSlipStake');
            if (inp) inp.value = b.dataset.stake;
            updateSlipTotals();
        });
    });
    $('#betSlipClear')?.addEventListener('click', () => {
        state.slip = [];
        $$('.bet-odds-btn.active').forEach(b => b.classList.remove('active'));
        renderSlip();
    });

    function validateBet() {
        const warning = $('#betSlipWarning');
        const placeBtn = $('#betPlaceBtn');
        if (!warning || !placeBtn) return;
        warning.hidden = true;
        placeBtn.disabled = false;
        if (!state.slip.length) return;
        const stake = parseFloat($('#betSlipStake').value) || 0;
        if (stake < 1) {
            warning.hidden = false;
            warning.innerHTML = '<i class="fas fa-exclamation-triangle"></i><span>Minimum stake is 1.</span>';
            placeBtn.disabled = true;
            return;
        }
        const bal = parseFloat(localStorage.getItem('zbs_wallet_balance') || '0');
        if (stake > bal) {
            warning.hidden = false;
            warning.innerHTML =
                '<i class="fas fa-exclamation-triangle"></i><span>Insufficient balance — deposit inside the payment window.</span>';
        }
    }

    // ---------- PLACE BET ----------
    $('#betPlaceBtn')?.addEventListener('click', () => {
        if (!state.slip.length) { alert('Add at least one selection.'); return; }
        const stake = parseFloat($('#betSlipStake').value) || 0;
        if (stake < 1) { alert('Minimum stake is 1.'); return; }
        const curr = localStorage.getItem('zbs_wallet_currency') || 'ZMW';
        const totalOdds = state.slip.reduce((acc, s) => acc * s.odds, 1);
        const potential = stake * totalOdds;
        const description = state.slip.length === 1
            ? `Bet — ${state.slip[0].eventTitle} (${state.slip[0].pick})`
            : `Accumulator — ${state.slip.length} selections @ ${totalOdds.toFixed(2)}`;

        if (!window.ZBSPayment) { alert('Payment system not loaded.'); return; }

        window.ZBSPayment.open({
            type: 'payment',
            amount: stake,
            currency: curr,
            provider: 'wallet',
            context: description,
            allowWithdraw: false,
            onSuccess: ({ provider }) => {
                recordBet({
                    stake, currency: curr, totalOdds, potential,
                    description, provider, picks: state.slip.slice(),
                });
                state.slip = [];
                $$('.bet-odds-btn.active').forEach(b => b.classList.remove('active'));
                renderSlip();
                syncWalletChip();
            },
        });
    });

    // ---------- HISTORY ----------
    function recordBet(bet) {
        const all = JSON.parse(localStorage.getItem('zbs_bets') || '[]');
        all.unshift({ id: 'BET-' + Date.now(), ts: Date.now(), status: 'pending', ...bet });
        localStorage.setItem('zbs_bets', JSON.stringify(all.slice(0, 100)));
        document.dispatchEvent(new CustomEvent('zbs:wallet-transaction', {
            detail: {
                type: 'payment', amount: bet.stake, currency: bet.currency,
                provider: bet.provider || 'wallet', context: bet.description, ts: Date.now(),
            },
        }));
    }

    $$('.bet-history-filter').forEach(f => {
        f.addEventListener('click', () => {
            $$('.bet-history-filter').forEach(x => x.classList.remove('active'));
            f.classList.add('active');
            state.historyFilter = f.dataset.historyFilter;
            renderHistory();
        });
    });

    function renderHistory() {
        const list = $('#betHistoryList');
        const empty = $('#betHistoryEmpty');
        if (!list) return;
        const all = JSON.parse(localStorage.getItem('zbs_bets') || '[]');
        const filtered = all.filter(b =>
            state.historyFilter === 'all' ? true : b.status === state.historyFilter);

        if (!filtered.length) {
            list.innerHTML = '';
            if (empty) empty.style.display = 'flex';
            return;
        }
        if (empty) empty.style.display = 'none';

        const icons = { pending: 'fa-clock', won: 'fa-trophy', lost: 'fa-times-circle' };
        list.innerHTML = filtered.map(b => `
            <li class="bet-history-item">
                <div class="bet-history-status ${b.status}">
                    <i class="fas ${icons[b.status] || 'fa-circle'}"></i>
                </div>
                <div class="bet-history-info">
                    <strong>${escapeHtml(b.description)}</strong>
                    <small>${new Date(b.ts).toLocaleString()} · Stake ${b.currency} ${b.stake.toFixed(2)}</small>
                </div>
                <div class="bet-history-amount ${b.status}">
                    ${b.status === 'won'
                        ? '+' + b.currency + ' ' + b.potential.toFixed(2)
                        : b.status === 'lost'
                            ? '−' + b.currency + ' ' + b.stake.toFixed(2)
                            : b.currency + ' ' + b.potential.toFixed(2)}
                </div>
            </li>
        `).join('');
    }

    function escapeHtml(str) {
        return String(str ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[c]));
    }

    document.addEventListener('DOMContentLoaded', syncWalletChip);
    setTimeout(syncWalletChip, 300);
    console.info('[bet-hub] ready');
})();
})();
