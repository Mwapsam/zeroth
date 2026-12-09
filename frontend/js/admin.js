/* ============================================================
   Zeroth admin console (admin.html)
   - Uses window.API from api.js (same session, refresh and base URL).
   - Every value from the API is rendered with textContent, never innerHTML.
   - The backend enforces the admin role; this page only hides itself
     from accounts that don't have it.
   ============================================================ */
(function () {
  'use strict';

  const API = window.API;
  const $ = (id) => document.getElementById(id);

  /* ---------- small helpers ---------- */
  function el(tag, props, children) {
    const n = document.createElement(tag);
    if (props) Object.entries(props).forEach(([k, v]) => {
      if (k === 'text') n.textContent = v == null ? '' : String(v);
      else if (k === 'class') n.className = v;
      else if (k === 'on') Object.entries(v).forEach(([ev, fn]) => n.addEventListener(ev, fn));
      else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
    });
    (children || []).forEach((c) => c && n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
    return n;
  }
  const money = (n, cur) => `${cur || 'ZMW'} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const when = (d) => (d ? new Date(d).toLocaleString() : '');
  const person = (u) => (u && typeof u === 'object') ? [u.fullName, u.phone || u.email].filter(Boolean).join(' · ') : '';
  const id = (x) => x && (x.id || x._id);

  let toastTimer;
  function toast(msg, bad) {
    const t = $('admToast');
    t.textContent = msg;
    t.className = 'adm-toast show' + (bad ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'adm-toast'; }, 3500);
  }

  const call = (path, method, body) => API.request(path, { method: method || 'GET', body });

  /** Asks for an optional note; returns null if the admin cancels. */
  function askNote(question) {
    const v = window.prompt(question + '\n\nOptional note (leave blank for none):', '');
    return v === null ? null : v.trim();
  }

  /** Opens a protected file (e.g. KYC document) using the bearer token. */
  async function openProtected(path) {
    const res = await API.request(path, { raw: true });
    if (!res.ok) throw new Error(`Could not open document (HTTP ${res.status})`);
    const url = URL.createObjectURL(await res.blob());
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /* ---------- sections ----------
     Each section: title, hint, load(filter, q) -> items, columns, actions(item) -> [{label, kind, run}]
     run() returns a promise; the list reloads after it succeeds. */
  const SECTIONS = {
    wallet: {
      title: 'Wallet deposits & withdrawals',
      hint: 'Approve a deposit only after the money has arrived. Approving a withdrawal means you have paid it out; rejecting it refunds the user.',
      filters: [['', 'All pending'], ['deposit', 'Deposits'], ['withdrawal', 'Withdrawals']],
      load: (f) => call('/wallet/admin/transactions' + (f ? `?type=${encodeURIComponent(f)}` : '')).then((r) => r.items),
      columns: [
        ['Date', (t) => when(t.createdAt)],
        ['User', (t) => person(t.user)],
        ['Type', (t) => t.type],
        ['Amount', (t) => money(t.amount, t.currency)],
        ['Provider / destination', (t) => [t.provider, t.metadata && t.metadata.destination].filter(Boolean).join(' → ')],
        ['Reference', (t) => t.reference]
      ],
      actions: (t) => [
        { label: 'Approve', kind: 'ok', confirm: `Approve ${t.type} of ${money(t.amount, t.currency)}?`,
          run: (note) => call(`/wallet/admin/transactions/${id(t)}/approve`, 'POST', { note }) },
        { label: 'Reject', kind: 'bad', confirm: `Reject ${t.type} ${t.reference}?`,
          run: (note) => call(`/wallet/admin/transactions/${id(t)}/reject`, 'POST', { note }) }
      ]
    },

    payments: {
      title: 'Payments',
      hint: 'Mobile money, bank and card payments wait here until you confirm the money arrived. Confirming a wallet top-up credits the wallet.',
      filters: [['pending', 'Pending'], ['completed', 'Completed'], ['failed', 'Failed'], ['refunded', 'Refunded']],
      load: (f) => call('/payments/admin?status=' + encodeURIComponent(f || 'pending')).then((r) => r.items),
      columns: [
        ['Date', (p) => when(p.createdAt)],
        ['User', (p) => person(p.user)],
        ['Method', (p) => p.method],
        ['Purpose', (p) => p.purpose],
        ['Amount', (p) => money(p.amount, p.currency)],
        ['Reference', (p) => p.reference],
        ['Status', (p) => p.status]
      ],
      actions: (p) => p.status === 'pending' ? [
        { label: 'Confirm', kind: 'ok', confirm: `Confirm ${money(p.amount, p.currency)} via ${p.method}?`,
          run: () => call(`/payments/${id(p)}/confirm`, 'POST') },
        { label: 'Reject', kind: 'bad', confirm: `Reject payment ${p.reference}?`,
          run: () => call(`/payments/${id(p)}/reject`, 'POST') }
      ] : p.status === 'completed' ? [
        { label: 'Refund', kind: 'bad', confirm: `Refund ${money(p.amount, p.currency)} to the user's wallet?`,
          run: () => call(`/payments/${id(p)}/refund`, 'POST') }
      ] : []
    },

    vendors: {
      title: 'Vendor applications',
      hint: 'Check the KYC documents before approving. Approval gives the account the vendor role.',
      load: () => call('/market/vendor/requests').then((r) => r.items),
      columns: [
        ['Applicant', (u) => person(u)],
        ['Business', (u) => (u.vendorRequest && ([u.vendorRequest.businessName, u.vendorRequest.category].filter(Boolean).join(' · '))) || ''],
        ['Address', (u) => (u.vendorRequest && u.vendorRequest.address) || ''],
        ['Submitted', (u) => when(u.vendorRequest && (u.vendorRequest.requestedAt))],
        ['Documents', (u) => {
          const docs = (u.vendorRequest && u.vendorRequest.documents) || {};
          const keys = Object.keys(docs).filter((k) => docs[k]);
          if (!keys.length) return 'None';
          return el('span', { class: 'adm-links' }, keys.map((k) => el('button', {
            type: 'button', class: 'adm-link', text: k,
            on: { click: () => openProtected(`/market/vendor/${id(u)}/documents/${k}`).catch((e) => toast(e.message, true)) }
          })));
        }]
      ],
      actions: (u) => [
        { label: 'Approve', kind: 'ok', confirm: `Approve ${u.fullName || 'this applicant'} as a vendor?`, noNote: true,
          run: () => call(`/market/vendor/${id(u)}/approve`, 'POST') },
        { label: 'Reject', kind: 'bad', confirm: `Reject ${u.fullName || 'this applicant'}?`, noNote: true,
          run: () => call(`/market/vendor/${id(u)}/reject`, 'POST') }
      ]
    },

    shares: {
      title: 'Share applications',
      hint: 'Completing an application debits the buyer\'s wallet and issues the shares. If the wallet balance is too low it fails and nothing changes.',
      filters: [['', 'Open'], ['pending', 'Pending'], ['approved', 'Approved'], ['paid', 'Paid'], ['completed', 'Completed'], ['rejected', 'Rejected']],
      load: (f) => call('/shares/applications' + (f ? `?status=${f}` : '')).then((r) => r.items),
      columns: [
        ['Date', (a) => when(a.createdAt)],
        ['Applicant', (a) => [a.fullName, a.phone].filter(Boolean).join(' · ') || person(a.user)],
        ['Company', (a) => a.company],
        ['Qty', (a) => a.quantity],
        ['Total', (a) => money(a.totalAmount)],
        ['Pay by', (a) => a.paymentMethod],
        ['Status', (a) => a.status]
      ],
      actions: (a) => {
        const go = (status, label, kind) => ({ label, kind, confirm: `Set application to "${status}"?`,
          run: (adminNote) => call(`/shares/applications/${id(a)}`, 'PATCH', { status, adminNote: adminNote || undefined }) });
        const T = { pending: ['approved', 'completed', 'rejected'], approved: ['paid', 'completed', 'rejected'], paid: ['completed', 'rejected'] };
        return (T[a.status] || []).map((s) => go(s, s[0].toUpperCase() + s.slice(1), s === 'rejected' ? 'bad' : 'ok'));
      }
    },

    loans: {
      title: 'Loans',
      hint: 'Disbursing credits the borrower\'s wallet once. Mark a loan repaid or defaulted when it closes.',
      filters: [['', 'Open'], ['pending', 'Pending'], ['approved', 'Approved'], ['disbursed', 'Disbursed'], ['defaulted', 'Defaulted'], ['repaid', 'Repaid'], ['rejected', 'Rejected']],
      load: (f) => call('/finance/loans' + (f ? `?status=${f}` : '')).then((r) => r.items),
      columns: [
        ['Date', (l) => when(l.createdAt)],
        ['Borrower', (l) => person(l.user) || [l.applicant && l.applicant.firstName, l.applicant && l.applicant.surname].filter(Boolean).join(' ')],
        ['Amount', (l) => money(l.amount)],
        ['Term', (l) => `${l.termMonths} mo @ ${l.interestRate}%`],
        ['Monthly', (l) => money(l.monthlyPayment)],
        ['Purpose', (l) => l.purpose],
        ['Status', (l) => l.status]
      ],
      actions: (l) => {
        const T = { pending: ['approved', 'rejected'], approved: ['disbursed', 'rejected'], disbursed: ['repaid', 'defaulted'], defaulted: ['repaid'] };
        return (T[l.status] || []).map((s) => ({
          label: s[0].toUpperCase() + s.slice(1), kind: ['rejected', 'defaulted'].includes(s) ? 'bad' : 'ok',
          confirm: s === 'disbursed' ? `Disburse ${money(l.amount)} to the borrower's wallet?` : `Set loan to "${s}"?`,
          run: (adminNote) => call(`/finance/loans/${id(l)}/review`, 'PATCH', { status: s, adminNote: adminNote || undefined })
        }));
      }
    },

    adverts: {
      title: 'Adverts',
      hint: 'Paid-tier adverts can only be activated after payment.',
      filters: [['pending', 'Pending'], ['active', 'Active'], ['rejected', 'Rejected'], ['expired', 'Expired']],
      load: (f) => call('/adverts/admin?status=' + (f || 'pending')).then((r) => r.items),
      columns: [
        ['Date', (a) => when(a.createdAt)],
        ['Owner', (a) => person(a.user)],
        ['Title', (a) => a.title],
        ['Category', (a) => a.category],
        ['Tier', (a) => a.tier],
        ['Paid', (a) => (a.tier === 'free' ? 'n/a' : (a.paidAt ? when(a.paidAt) : 'No'))],
        ['Image', (a) => a.imageUrl ? el('a', { href: API.fileUrl ? API.fileUrl(a.imageUrl) : a.imageUrl, target: '_blank', rel: 'noopener', text: 'View' }) : '']
      ],
      actions: (a) => {
        const out = [];
        if (a.status !== 'active') out.push({ label: 'Activate', kind: 'ok', confirm: `Publish "${a.title}"?`, noNote: true,
          run: () => call(`/adverts/${id(a)}`, 'PATCH', { status: 'active' }) });
        if (a.status === 'pending' || a.status === 'active') out.push({ label: a.status === 'active' ? 'Take down' : 'Reject', kind: 'bad',
          confirm: `${a.status === 'active' ? 'Take down' : 'Reject'} "${a.title}"?`, noNote: true,
          run: () => call(`/adverts/${id(a)}`, 'PATCH', { status: a.status === 'active' ? 'expired' : 'rejected' }) });
        return out;
      }
    },

    entertainment: {
      title: 'Entertainment uploads',
      hint: 'New uploads stay hidden until approved.',
      load: () => call('/entertainment/items/pending').then((r) => r.items),
      columns: [
        ['Date', (i) => when(i.createdAt)],
        ['Title', (i) => i.title],
        ['Category', (i) => i.category],
        ['Media', (i) => i.mediaUrl ? el('a', { href: API.fileUrl ? API.fileUrl(i.mediaUrl) : i.mediaUrl, target: '_blank', rel: 'noopener', text: 'Open' }) : '']
      ],
      actions: (i) => [
        { label: 'Approve', kind: 'ok', confirm: `Publish "${i.title}"?`, noNote: true,
          run: () => call(`/entertainment/items/${id(i)}/approve`, 'PATCH') },
        { label: 'Delete', kind: 'bad', confirm: `Delete "${i.title}"? This cannot be undone.`, noNote: true,
          run: () => call(`/entertainment/items/${id(i)}`, 'DELETE') }
      ]
    },

    applications: {
      title: 'Applications',
      hint: 'Tutor, ProHire, partner, consultation and other forms submitted from the site.',
      filters: [['pending', 'Pending'], ['under-review', 'Under review'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled'], ['', 'All']],
      load: (f) => call('/applications?limit=100' + (f ? `&status=${f}` : '')).then((r) => r.applications),
      columns: [
        ['Date', (a) => when(a.createdAt)],
        ['Type', (a) => a.type],
        ['Applicant', (a) => [a.applicantName, a.applicantPhone || a.applicantEmail].filter(Boolean).join(' · ')],
        ['Details', (a) => {
          const d = a.data || {};
          const s = Object.entries(d).filter(([, v]) => v !== '' && v != null && typeof v !== 'object')
            .slice(0, 6).map(([k, v]) => `${k}: ${v}`).join('; ');
          return [s, a.notes].filter(Boolean).join(' — ');
        }],
        ['Status', (a) => a.status]
      ],
      actions: (a) => ['under-review', 'approved', 'rejected'].filter((s) => s !== a.status).map((s) => ({
        label: s === 'under-review' ? 'Review' : s[0].toUpperCase() + s.slice(1),
        kind: s === 'rejected' ? 'bad' : 'ok', confirm: `Set application to "${s}"?`,
        run: (adminNotes) => call(`/applications/${id(a)}/status`, 'PATCH', { status: s, adminNotes: adminNotes || undefined })
      }))
    },

    bets: {
      title: 'Bet events',
      hint: 'Settling pays out winning bets from the event outcome you choose. Cancelling refunds every open bet.',
      filters: [['upcoming', 'Upcoming'], ['live', 'Live'], ['finished', 'Finished'], ['cancelled', 'Cancelled']],
      extra: renderEventForm,
      load: (f) => call('/bets/events?status=' + (f || 'upcoming')).then((r) => r.events),
      columns: [
        ['Starts', (e) => when(e.startTime)],
        ['Event', (e) => e.eventName],
        ['Sport', (e) => [e.sport, e.league].filter(Boolean).join(' · ')],
        ['Outcomes', (e) => (e.outcomes || []).map((o) => `${o.label || o.key} @ ${o.odds}`).join(', ')],
        ['Status', (e) => e.status + (e.result ? ` (${e.result})` : '')]
      ],
      actions: (e) => {
        if (!['upcoming', 'live'].includes(e.status)) return [];
        const out = [];
        if (e.status === 'upcoming') out.push({ label: 'Go live', kind: 'ok', noNote: true, confirm: `Mark "${e.eventName}" live? No new company bets after this.`,
          run: () => call(`/bets/events/${id(e)}/status`, 'PATCH', { status: 'live' }) });
        (e.outcomes || []).forEach((o) => out.push({ label: `Result: ${o.label || o.key}`, kind: 'ok', noNote: true,
          confirm: `Settle "${e.eventName}" with result "${o.label || o.key}"? Winners are paid immediately.`,
          run: () => call(`/bets/events/${id(e)}/settle`, 'POST', { result: o.key }) }));
        out.push({ label: 'Cancel', kind: 'bad', noNote: true, confirm: `Cancel "${e.eventName}" and refund all open bets?`,
          run: () => call(`/bets/events/${id(e)}/cancel`, 'POST') });
        return out;
      }
    },

    games: {
      title: 'Game challenges',
      hint: 'Record the result of a game challenge. "Won" pays the challenger; "Refund" returns the stakes.',
      load: () => call('/bets/admin/open-games').then((r) => r.items),
      columns: [
        ['Date', (b) => when(b.createdAt)],
        ['Game', (b) => b.gameType],
        ['Challenger', (b) => person(b.user)],
        ['Opponent', (b) => person(b.opponent) || 'Waiting'],
        ['Stake', (b) => money(b.stake, b.currency)],
        ['Status', (b) => b.status]
      ],
      actions: (b) => [['won', 'Challenger won', 'ok'], ['lost', 'Challenger lost', 'ok'], ['refund', 'Refund', 'bad']].map(([outcome, label, kind]) => ({
        label, kind, noNote: true, confirm: `${label} for ${b.reference}?`,
        run: () => call(`/bets/games/${id(b)}/settle`, 'POST', { outcome })
      }))
    },

    chess: {
      title: 'Chess tournaments',
      hint: 'Games are played off the site, so you record the final placings here. Prizes go to the winners’ wallets once; cancelling refunds every entry fee.',
      filters: [['', 'Needs action'], ['registering', 'Registering'], ['active', 'In progress'], ['finished', 'Finished'], ['cancelled', 'Cancelled']],
      load: (f) => call('/chess/admin/tournaments' + (f ? `?status=${f}` : '')).then((r) => r.items),
      columns: [
        ['Starts', (t) => when(t.startTime)],
        ['Tournament', (t) => `${t.name} (${t.code})`],
        ['Organiser', (t) => person(t.organizer)],
        ['Players', (t) => `${t.playerCount}/${t.maxPlayers}`],
        ['Entry', (t) => (t.entryFee ? money(t.entryFee, t.currency) : 'Free')],
        ['Fees paid / prize pool', (t) => `${money(t.pot, t.currency)} / ${money(t.prizePool, t.currency)}`],
        ['Status', (t) => t.status + (t.unpaidPayouts ? ` (${t.unpaidPayouts} payout(s) failed)` : '')],
        ['Results', (t) => (t.results || []).map((r) => `${r.place}. ${r.name}${r.amount ? ' ' + money(r.amount, t.currency) : ''}`).join(', ')]
      ],
      actions: (t) => {
        const out = [];
        const key = encodeURIComponent(t.code);
        if (t.status === 'registering') out.push({ label: 'Start', kind: 'ok', noNote: true, confirm: `Start "${t.name}" now? Players can no longer withdraw.`,
          run: () => call(`/chess/tournaments/${key}/start`, 'POST') });
        if (t.status === 'active') out.push({ label: 'Record results', kind: 'ok', custom: () => chessResultsForm(t) });
        if (t.status === 'finished' && t.unpaidPayouts) out.push({ label: 'Retry payouts', kind: 'ok', noNote: true, confirm: 'Retry the failed prize payouts?',
          run: () => call(`/chess/tournaments/${key}/finish`, 'POST', {}) });
        if (t.status === 'registering' || t.status === 'active') out.push({ label: 'Cancel & refund', kind: 'bad', noNote: true,
          confirm: `Cancel "${t.name}" and refund ${money(t.pot, t.currency)} of entry fees?`,
          run: () => call(`/chess/tournaments/${key}/cancel`, 'POST') });
        return out;
      }
    },

    users: {
      title: 'Users',
      hint: 'Deactivating an account signs it out everywhere.',
      search: true,
      filters: [['', 'All roles'], ['user', 'Users'], ['vendor', 'Vendors'], ['partner', 'Partners'], ['admin', 'Admins'], ['landlord', 'Landlords'], ['consultant', 'Consultants']],
      load: (f, q) => {
        const qs = new URLSearchParams({ limit: '100' });
        if (f) qs.set('role', f);
        if (q) qs.set('q', q);
        return call('/users/admin/users?' + qs).then((r) => r.items);
      },
      columns: [
        ['Name', (u) => u.fullName],
        ['Contact', (u) => [u.email, u.phone].filter(Boolean).join(' · ')],
        ['Role', (u) => {
          const sel = el('select', { 'aria-label': 'Role' },
            ['user', 'vendor', 'partner', 'landlord', 'consultant', 'admin'].map((r) => el('option', { value: r, text: r, selected: r === u.role })));
          sel.addEventListener('change', async () => {
            if (!window.confirm(`Change ${u.fullName || 'this user'}'s role to ${sel.value}?`)) { sel.value = u.role; return; }
            try { await call(`/users/admin/users/${id(u)}/role`, 'PATCH', { role: sel.value }); u.role = sel.value; toast('Role updated'); }
            catch (e) { sel.value = u.role; toast(e.message, true); }
          });
          return sel;
        }],
        ['Joined', (u) => when(u.createdAt)],
        ['Active', (u) => (u.isActive === false ? 'No' : 'Yes')]
      ],
      actions: (u) => [u.isActive === false
        ? { label: 'Reactivate', kind: 'ok', noNote: true, confirm: `Reactivate ${u.fullName || 'this user'}?`,
          run: () => call(`/users/admin/users/${id(u)}/active`, 'PATCH', { active: true }) }
        : { label: 'Deactivate', kind: 'bad', noNote: true, confirm: `Deactivate ${u.fullName || 'this user'} and sign them out everywhere?`,
          run: () => call(`/users/admin/users/${id(u)}/active`, 'PATCH', { active: false }) }]
    }
  };

  /* ---------- chess results form ---------- */
  function chessResultsForm(t) {
    const host = $('admExtra');
    host.replaceChildren();
    const places = Math.max(1, (t.prizes || []).length);
    const options = () => [el('option', { value: '', text: 'Choose player…' }), ...t.playerList.map((p) => el('option', { value: p.id, text: p.name }))];
    const rows = Array.from({ length: places }, (_, i) => {
      const prize = t.prizes && t.prizes[i];
      return el('label', {}, [`Place ${i + 1}${prize ? ` — ${money(prize.amount, t.currency)}` : ''} `, el('select', { name: `p${i}`, required: true }, options())]);
    });
    const form = el('form', { class: 'adm-card adm-inline-form' }, [
      el('h3', { text: `Results: ${t.name} (${t.code})` }),
      ...rows,
      el('button', { type: 'submit', class: 'adm-btn', text: 'Record results & pay prizes' }),
      el('button', { type: 'button', class: 'adm-btn adm-btn-ghost', text: 'Close', on: { click: () => host.replaceChildren() } })
    ]);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const standings = rows.map((r) => r.querySelector('select').value);
      if (standings.some((v) => !v)) return toast('Choose a player for every place', true);
      if (new Set(standings).size !== standings.length) return toast('Each player can only take one place', true);
      const names = standings.map((id, i) => `${i + 1}. ${t.playerList.find((p) => p.id === id).name}`).join('\n');
      if (!window.confirm(`Record these results and pay the prizes? This cannot be undone.\n\n${names}`)) return;
      try {
        const r = await call(`/chess/tournaments/${encodeURIComponent(t.code)}/finish`, 'POST', { standings });
        toast(r.message || 'Results recorded');
        host.replaceChildren();
        load();
      } catch (e) { toast(e.message, true); }
    });
    host.appendChild(form);
    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ---------- bet event creation form ---------- */
  function renderEventForm(host, reload) {
    const form = el('form', { class: 'adm-card adm-inline-form' }, [
      el('h3', { text: 'New event' }),
      el('label', {}, ['Sport ', el('input', { name: 'sport', required: true, placeholder: 'Football' })]),
      el('label', {}, ['League ', el('input', { name: 'league', placeholder: 'Super League' })]),
      el('label', {}, ['Event ', el('input', { name: 'eventName', required: true, placeholder: 'Team A vs Team B' })]),
      el('label', {}, ['Starts ', el('input', { name: 'startTime', type: 'datetime-local', required: true })]),
      el('label', { class: 'adm-wide' }, ['Outcomes ', el('input', { name: 'outcomes', required: true,
        placeholder: 'home:Team A:1.8, draw:Draw:3.2, away:Team B:2.4' })]),
      el('label', { class: 'adm-check' }, [el('input', { name: 'pvpEnabled', type: 'checkbox' }), ' Allow player-vs-player']),
      el('button', { type: 'submit', class: 'adm-btn', text: 'Create event' })
    ]);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fd = new FormData(form);
      const outcomes = String(fd.get('outcomes')).split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
        const [key, label, odds] = s.split(':').map((x) => x.trim());
        return { key, label: label || key, odds: Number(odds) };
      });
      if (outcomes.length < 2 || outcomes.some((o) => !o.key || !(o.odds >= 1))) {
        return toast('Give at least two outcomes as key:label:odds, odds 1 or more', true);
      }
      try {
        await call('/bets/events', 'POST', {
          sport: fd.get('sport'), league: fd.get('league') || undefined, eventName: fd.get('eventName'),
          startTime: new Date(String(fd.get('startTime'))).toISOString(), outcomes, pvpEnabled: fd.get('pvpEnabled') === 'on'
        });
        form.reset();
        toast('Event created');
        reload();
      } catch (e) { toast(e.message, true); }
    });
    host.appendChild(form);
  }

  /* ---------- rendering ---------- */
  let current = 'wallet';
  let loadSeq = 0;

  function renderNav() {
    const nav = $('admNav');
    nav.replaceChildren(...Object.entries(SECTIONS).map(([key, s]) => el('button', {
      type: 'button', class: 'adm-nav-item' + (key === current ? ' active' : ''), text: s.title,
      'aria-current': key === current ? 'page' : null,
      on: { click: () => { current = key; location.hash = key; open(); } }
    })));
  }

  function open() {
    const s = SECTIONS[current];
    renderNav();
    $('admTitle').textContent = s.title;
    $('admHint').textContent = s.hint || '';
    const filter = $('admFilter');
    filter.hidden = !s.filters;
    filter.replaceChildren(...(s.filters || []).map(([v, t]) => el('option', { value: v, text: t })));
    const search = $('admSearch');
    search.hidden = !s.search;
    search.value = '';
    const extra = $('admExtra');
    extra.replaceChildren();
    if (s.extra) s.extra(extra, load);
    load();
  }

  async function load() {
    const s = SECTIONS[current];
    const seq = ++loadSeq;
    const table = $('admTable');
    table.replaceChildren(el('tbody', {}, [el('tr', {}, [el('td', { class: 'adm-muted', text: 'Loading…' })])]));
    $('admEmpty').hidden = true;
    let items;
    try {
      items = (await s.load($('admFilter').value, $('admSearch').value.trim())) || [];
    } catch (e) {
      if (seq !== loadSeq) return;
      table.replaceChildren();
      if (e.status === 401 || e.status === 403) return showLogin(e.status === 403 ? 'This account is not an admin.' : 'Your session expired. Sign in again.');
      return toast(e.message || 'Could not load', true);
    }
    if (seq !== loadSeq) return;
    const head = el('thead', {}, [el('tr', {}, [...s.columns.map(([h]) => el('th', { text: h })), el('th', { text: '' })])]);
    const body = el('tbody', {}, items.map((item) => {
      const tr = el('tr');
      s.columns.forEach(([h, fn]) => {
        let v;
        try { v = fn(item); } catch { v = ''; }
        const td = el('td', { 'data-label': h });
        if (v instanceof Node) td.appendChild(v); else td.textContent = v == null ? '' : String(v);
        tr.appendChild(td);
      });
      const acts = el('td', { class: 'adm-actions' });
      (s.actions ? s.actions(item) : []).forEach((a) => acts.appendChild(el('button', {
        type: 'button', class: 'adm-btn adm-btn-sm ' + (a.kind === 'bad' ? 'adm-btn-bad' : ''), text: a.label,
        on: { click: (ev) => runAction(a, ev.currentTarget) }
      })));
      tr.appendChild(acts);
      return tr;
    }));
    table.replaceChildren(head, body);
    $('admEmpty').hidden = items.length > 0;
  }

  async function runAction(action, btn) {
    if (action.custom) return action.custom();
    let note;
    if (action.noNote) {
      if (action.confirm && !window.confirm(action.confirm)) return;
    } else {
      note = askNote(action.confirm || action.label);
      if (note === null) return;
    }
    const row = btn.closest('tr');
    row.querySelectorAll('button, select').forEach((b) => { b.disabled = true; });
    try {
      const r = await action.run(note || undefined);
      toast((r && r.message) || 'Done');
      load();
    } catch (e) {
      toast(e.message || 'Action failed', true);
      row.querySelectorAll('button, select').forEach((b) => { b.disabled = false; });
    }
  }

  /* ---------- auth ---------- */
  function showLogin(note) {
    $('admApp').hidden = true;
    $('admWho').hidden = true;
    $('admLogin').hidden = false;
    $('admLoginNote').textContent = note || 'Use an account with the admin role.';
  }

  function showApp(user) {
    $('admLogin').hidden = true;
    $('admApp').hidden = false;
    $('admWho').hidden = false;
    $('admName').textContent = user.fullName || user.email || user.phone || 'Admin';
    const fromHash = location.hash.replace('#', '');
    if (SECTIONS[fromHash]) current = fromHash;
    open();
  }

  async function boot() {
    if (!API.isLoggedIn()) return showLogin();
    try {
      const r = await API.Auth.me();
      const user = r && r.user;
      if (!user || user.role !== 'admin') return showLogin('This account is not an admin. Sign in with an admin account.');
      showApp(user);
    } catch (e) {
      showLogin(e.status === 401 ? 'Your session expired. Sign in again.' : (e.message || 'Could not reach the server.'));
    }
  }

  $('admLoginForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const fd = new FormData(form);
    $('admLoginError').textContent = '';
    try {
      await API.Auth.login(String(fd.get('identifier')).trim(), String(fd.get('password')));
      form.reset();
      boot();
    } catch (e) {
      $('admLoginError').textContent = e.message || 'Sign in failed';
    }
  });
  $('admLogout').addEventListener('click', async () => { await API.Auth.logout(); showLogin(); });
  $('admRefresh').addEventListener('click', () => load());
  $('admFilter').addEventListener('change', () => load());
  let searchTimer;
  $('admSearch').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(load, 300); });
  window.addEventListener('zbs:logout', () => showLogin('You were signed out.'));

  boot();
})();
