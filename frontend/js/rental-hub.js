/* ==========================================================================
   RENTAL PROPERTY HUB — Zeroth Business Solutions
   Self-contained module: seeds demo data, renders the modal, handles
   filters, favorites, applications, and landlord listing creation.
   Data comes from the /api/rentals endpoints; localStorage only keeps
   the last listings for offline display.

   v2 — exposes window.RentalHub so app.js's MODULE_FALLBACKS can
        resolve it via window[name] / resolveModule(). Previously the
        module only set window.openRentalHub / window.closeRentalHub,
        so app.js's fallback thought the module was missing and its
        capture-phase listener blocked the real handler.
   ========================================================================== */
(function () {
    'use strict';

    /* ==============================================================
       STORAGE
       ============================================================== */
    const LS_KEY = 'zbs_rental_cache_v2';
    try { localStorage.removeItem('zbs_rental_hub_v1'); } catch (e) { /* old demo store */ }

    const refId = (v) => (v && typeof v === 'object' ? String(v._id || v.id || '') : String(v || ''));
    const fileUrl = (u) => (u && window.API ? window.API.fileUrl(u) : (u || ''));

    function normalize(r) {
        const am = r.amenities || {};
        const landlord = r.landlord && typeof r.landlord === 'object' ? r.landlord : null;
        return {
            id: String(r.id || r._id),
            landlordId: refId(r.landlord),
            landlordName: (landlord && landlord.fullName) || 'Landlord',
            landlordPhone: r.landlordPhone || (r.contact && r.contact.phone) || '',
            landlordEmail: '',
            title: r.title || '',
            type: r.type || '',
            address: r.address || '',
            city: r.city || '',
            province: r.province || '',
            area: r.area || '',
            description: r.description || '',
            rent: Number(r.rent) || 0,
            deposit: Number(r.deposit) || 0,
            bedrooms: Number(r.bedrooms) || 0,
            bathrooms: Number(r.bathrooms) || 0,
            sqm: r.squareMeters || null,
            availableFrom: r.availableFrom || r.createdAt,
            pets: !!am.pets, furnished: !!am.furnished, parking: !!am.parking, laundry: !!am.laundry,
            water: !!am.water, power: !!am.power, security: !!am.security,
            image: fileUrl(r.image || (r.images && r.images[0])),
            status: r.status || 'available',
            createdAt: r.createdAt
        };
    }

    function normalizeApp(a) {
        const d = a.data || {};
        return {
            id: String(a._id || a.id),
            listingId: refId(d.rentalId),
            rentalTitle: d.rentalTitle || 'Rental',
            fullName: a.applicantName || '',
            phone: a.applicantPhone || '',
            status: a.status || 'pending',
            reference: a.reference,
            createdAt: a.createdAt
        };
    }

    function emptyData() {
        return { listings: [], favorites: {}, applications: [], mine: [], offline: false };
    }

    function cachedListings() {
        try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (e) { return []; }
    }

    let loading = null;
    /** Reload everything from the API. Signed-in data only when signed in. */
    function refresh() {
        if (loading) return loading;
        loading = (async () => {
            const next = emptyData();
            try {
                const r = await window.API.rentals.list({ limit: 100 });
                next.listings = (r.items || []).map(normalize);
                try { localStorage.setItem(LS_KEY, JSON.stringify(next.listings)); } catch (e) { /* cache only */ }
            } catch (err) {
                console.warn('[RentalHub] backend unavailable, showing cached listings:', err.message);
                next.listings = cachedListings();
                next.offline = true;
            }
            if (window.API.Auth.isLoggedIn()) {
                const [favs, apps, mine] = await Promise.allSettled([
                    window.API.rentals.favorites(),
                    window.API.rentals.myApplications(),
                    window.API.rentals.mine()
                ]);
                if (favs.status === 'fulfilled') {
                    (favs.value.items || []).forEach(x => {
                        const l = normalize(x);
                        next.favorites[l.id] = true;
                        if (!next.listings.some(y => y.id === l.id)) next.listings.push(l);
                    });
                }
                if (apps.status === 'fulfilled') next.applications = (apps.value.applications || []).map(normalizeApp);
                if (mine.status === 'fulfilled') next.mine = (mine.value.items || []).map(normalize);
            }
            data = next;
            renderAll();
        })().finally(() => { loading = null; });
        return loading;
    }

    /* ==============================================================
       STATE
       ============================================================== */
    let data = emptyData();
    let activeDetailId = null;

    /* ==============================================================
       UTILS
       ============================================================== */
    const $  = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

    const fmtZMW = (n) => 'ZMW ' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });

    const fmtDate = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));

    function listingById(id) {
        return data.listings.find(l => l.id === id) || data.mine.find(l => l.id === id);
    }

    function isFav(id) { return !!data.favorites[id]; }

    /** Saved on the server; resolves to the new state (or the old one on failure). */
    async function toggleFav(id) {
        if (!window.API.requireLogin('🔒 Sign in to save favourites')) return isFav(id);
        try {
            const r = await window.API.rentals.favorite(id);
            if (r.favorited) data.favorites[id] = true;
            else delete data.favorites[id];
        } catch (err) {
            toast(window.API.errorMessage(err, 'Could not update favourites'), 'error');
        }
        return isFav(id);
    }

    /* ==============================================================
       OPEN / CLOSE MODAL
       ============================================================== */
    const modal = () => document.getElementById('rentalModal');

    function openModal(tab) {
        const m = modal();
        if (!m) return;
        m.hidden = false;
        document.body.style.overflow = 'hidden';
        if (tab) activateTab(tab);
        else renderAll();
        refresh();
    }
    function closeModal() {
        const m = modal();
        if (!m) return;
        m.hidden = true;
        document.body.style.overflow = '';
    }

    function activateTab(name) {
        const m = modal();
        if (!m) return;
        $$('.rental-tab', m).forEach(t => {
            const active = t.dataset.rentalTab === name;
            t.classList.toggle('active', active);
            t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        $$('.rental-panel', m).forEach(p => {
            p.classList.toggle('active', p.dataset.rentalPanel === name);
        });
        if (name === 'favorites') renderFavorites();
        if (name === 'myapplications') renderApplications();
        if (name === 'landlord') renderLandlordPanel();
    }

    /* ==============================================================
       RENDER: ALL
       ============================================================== */
    function renderAll() {
        renderCityFilter();
        renderBrowse();
        renderFavorites();
        renderApplications();
        renderLandlordPanel();
        updateCounts();
    }

    function updateCounts() {
        const favEl = document.getElementById('rentalFavCount');
        const appsEl = document.getElementById('rentalAppsCount');
        if (favEl) favEl.textContent = Object.keys(data.favorites).length;
        if (appsEl) appsEl.textContent = data.applications.length;
    }

    /* ==============================================================
       RENDER: CITY FILTER
       ============================================================== */
    function renderCityFilter() {
        const sel = document.getElementById('rentalCityFilter');
        if (!sel) return;
        const cities = [...new Set(data.listings.map(l => l.city))].sort();
        const current = sel.value;
        sel.innerHTML = '<option value="">All Cities</option>' +
            cities.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
        sel.value = current;
    }

    /* ==============================================================
       RENDER: BROWSE GRID
       ============================================================== */
    function getFilters() {
        const m = modal();
        if (!m) return {};
        return {
            q: (document.getElementById('rentalSearchInput') || {}).value?.trim().toLowerCase() || '',
            type: (document.getElementById('rentalTypeFilter') || {}).value || '',
            beds: (document.getElementById('rentalBedsFilter') || {}).value ?? '',
            city: (document.getElementById('rentalCityFilter') || {}).value || '',
            sort: (document.getElementById('rentalSortFilter') || {}).value || 'newest',
            maxPrice: Number((document.getElementById('rentalMaxPrice') || {}).value || 50000),
            pets: (document.getElementById('rentalPetsFilter') || {}).checked || false,
            furnished: (document.getElementById('rentalFurnishedFilter') || {}).checked || false
        };
    }

    function applyFilters(list) {
        const f = getFilters();
        let out = list.filter(l => {
            if (f.q) {
                const hay = (l.title + ' ' + l.address + ' ' + l.city + ' ' + (l.area || '') + ' ' + l.description).toLowerCase();
                if (!hay.includes(f.q)) return false;
            }
            if (f.type && l.type !== f.type) return false;
            if (f.beds !== '' && l.bedrooms < Number(f.beds)) return false;
            if (f.city && l.city !== f.city) return false;
            if (l.rent > f.maxPrice) return false;
            if (f.pets && !l.pets) return false;
            if (f.furnished && !l.furnished) return false;
            return true;
        });

        if (f.sort === 'price-asc') out.sort((a, b) => a.rent - b.rent);
        else if (f.sort === 'price-desc') out.sort((a, b) => b.rent - a.rent);
        else out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        return out;
    }

    function renderBrowse() {
        const grid = document.getElementById('rentalGrid');
        const empty = document.getElementById('rentalEmpty');
        const count = document.getElementById('rentalResultsCount');
        if (!grid) return;

        const results = applyFilters(data.listings);
        if (count) count.textContent = results.length;

        if (!results.length) {
            grid.innerHTML = '';
            if (empty) empty.style.display = 'block';
            return;
        }
        if (empty) empty.style.display = 'none';
        grid.innerHTML = results.map(cardHTML).join('');
        wireCardButtons(grid);
    }

    /* ==============================================================
       LISTING CARD
       ============================================================== */
    function cardHTML(l) {
        const fav = isFav(l.id);
        const media = l.image
            ? `<img src="${esc(l.image)}" alt="${esc(l.title)}" loading="lazy" />`
            : `<div class="rental-card-media-placeholder"><i class="fas fa-house"></i></div>`;
        const typeLabel = (l.type || '').charAt(0).toUpperCase() + (l.type || '').slice(1);
        const beds = l.bedrooms === 0 ? 'Studio' : l.bedrooms + ' bed';
        const pill = l.pets ? '<span class="rental-card-pill">🐾 Pets</span>'
                   : l.furnished ? '<span class="rental-card-pill furnished">🛋️ Furnished</span>'
                   : '';
        return `
            <article class="rental-card-listing" data-listing-id="${esc(l.id)}">
                <div class="rental-card-media">
                    <span class="rental-card-type-badge">${esc(typeLabel)}</span>
                    <button class="rental-card-fav ${fav ? 'active' : ''}" data-fav-id="${esc(l.id)}" aria-label="Save">
                        <i class="${fav ? 'fas' : 'far'} fa-heart"></i>
                    </button>
                    ${media}
                </div>
                <div class="rental-card-body">
                    <div class="rental-card-title">${esc(l.title)}</div>
                    <div class="rental-card-loc"><i class="fas fa-location-dot"></i> ${esc(l.area ? l.area + ', ' : '')}${esc(l.city)}</div>
                    <div class="rental-card-meta">
                        <span><i class="fas fa-bed"></i> ${esc(beds)}</span>
                        <span><i class="fas fa-bath"></i> ${esc(l.bathrooms)}</span>
                        ${l.sqm ? `<span><i class="fas fa-ruler-combined"></i> ${esc(l.sqm)} m²</span>` : ''}
                    </div>
                    <div class="rental-card-foot">
                        <div class="rental-card-price">${fmtZMW(l.rent)}<small> /mo</small></div>
                        ${pill}
                    </div>
                </div>
            </article>
        `;
    }

    function wireCardButtons(root) {
        $$('[data-fav-id]', root).forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const id = btn.dataset.favId;
                const active = await toggleFav(id);
                btn.classList.toggle('active', active);
                btn.innerHTML = `<i class="${active ? 'fas' : 'far'} fa-heart"></i>`;
                updateCounts();
                renderFavorites();
                toast(active ? '♥ Saved to favorites' : 'Removed from favorites');
            });
        });

        $$('.rental-card-listing', root).forEach(card => {
            card.addEventListener('click', () => openDetail(card.dataset.listingId));
        });
    }

    /* ==============================================================
       FAVORITES
       ============================================================== */
    function renderFavorites() {
        const grid = document.getElementById('rentalFavGrid');
        const empty = document.getElementById('rentalFavEmpty');
        const count = document.getElementById('rentalFavResultsCount');
        if (!grid) return;

        const favs = data.listings.filter(l => isFav(l.id));
        if (count) count.textContent = favs.length;

        if (!favs.length) {
            grid.innerHTML = '';
            if (empty) empty.style.display = 'block';
            return;
        }
        if (empty) empty.style.display = 'none';
        grid.innerHTML = favs.map(cardHTML).join('');
        wireCardButtons(grid);
    }

    /* ==============================================================
       APPLICATIONS
       ============================================================== */
    function renderApplications() {
        const list = document.getElementById('rentalAppsList');
        const empty = document.getElementById('rentalAppsEmpty');
        const count = document.getElementById('rentalAppsResultsCount');
        if (!list) return;

        const apps = [...data.applications].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        if (count) count.textContent = apps.length;

        if (!apps.length) {
            list.innerHTML = '';
            if (empty) empty.style.display = 'block';
            return;
        }
        if (empty) empty.style.display = 'none';

        list.innerHTML = apps.map(a => {
            const l = listingById(a.listingId) || { title: a.rentalTitle, city: '', area: '', rent: 0 };
            const statusClass = (a.status || 'pending').toLowerCase();
            const statusLabel = (a.status || 'pending').charAt(0).toUpperCase() + (a.status || 'pending').slice(1);
            return `
                <div class="rental-app-row">
                    <div>
                        <h4>${esc(l.title)}</h4>
                        ${l.city ? `<p><i class="fas fa-location-dot"></i> ${esc(l.area ? l.area + ', ' : '')}${esc(l.city)} · ${fmtZMW(l.rent)}/mo</p>` : ''}
                        ${a.reference ? `<p>Ref ${esc(a.reference)}</p>` : ''}
                        <p style="margin-top:4px;"><i class="fas fa-calendar"></i> Applied ${esc(fmtDate(a.createdAt))}</p>
                        <p><i class="fas fa-user"></i> ${esc(a.fullName || '—')} · ${esc(a.phone || '—')}</p>
                    </div>
                    <span class="rental-app-badge ${esc(statusClass)}">${esc(statusLabel)}</span>
                </div>
            `;
        }).join('');
    }

    /* ==============================================================
       LANDLORD PANEL
       ============================================================== */
    function renderLandlordPanel() {
        const authWrap = document.getElementById('rentalLandlordAuth');
        const dashWrap = document.getElementById('rentalLandlordDashboard');
        const nameEl = document.getElementById('rentalLandlordName');
        if (!authWrap || !dashWrap) return;

        const me = window.API.Auth.isLoggedIn() ? (window.API.getUser() || {}) : null;
        if (me) {
            authWrap.hidden = true;
            dashWrap.hidden = false;
            if (nameEl) nameEl.textContent = me.fullName || me.name || 'Landlord';
            renderMyListings();
        } else {
            authWrap.hidden = false;
            dashWrap.hidden = true;
        }
    }

    function renderMyListings() {
        const wrap = document.getElementById('rentalMyListings');
        const empty = document.getElementById('rentalMyListingsEmpty');
        if (!wrap) return;

        const mine = data.mine;

        if (!mine.length) {
            wrap.innerHTML = '';
            if (empty) empty.style.display = 'block';
            return;
        }
        if (empty) empty.style.display = 'none';

        wrap.innerHTML = mine.map(l => `
            <div class="rental-app-row" style="margin-bottom:8px;">
                <div>
                    <h4>${esc(l.title)}</h4>
                    <p>${esc(l.city)} · ${fmtZMW(l.rent)}/mo · ${l.bedrooms} bed · ${l.bathrooms} bath</p>
                    <p style="margin-top:4px;">Listed ${esc(fmtDate(l.createdAt))} · ${esc(l.status)}</p>
                </div>
                <button class="rental-btn rental-btn-outline" data-delete-listing="${esc(l.id)}" style="align-self:flex-start;">
                    <i class="fas fa-trash"></i> Remove
                </button>
            </div>
        `).join('');

        $$('[data-delete-listing]', wrap).forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.dataset.deleteListing;
                if (!confirm('Remove this listing?')) return;
                btn.disabled = true;
                try {
                    await window.API.rentals.remove(id);
                } catch (err) {
                    btn.disabled = false;
                    return toast(window.API.errorMessage(err, 'Could not remove the listing'), 'error');
                }
                toast('Listing removed');
                await refresh();
            });
        });
    }

    /** Landlords use their normal ZBS account. */
    function promptLandlordAuth() {
        if (window.API.requireLogin('🔒 Sign in (or register) to list properties')) refresh();
    }

    /* ==============================================================
       PROPERTY DETAIL
       ============================================================== */
    function openDetail(id) {
        const l = listingById(id);
        if (!l) return;
        activeDetailId = id;

        const m = document.getElementById('rentalDetailModal');
        if (!m) return;

        // Hero
        const hero = document.getElementById('rentalDetailHero');
        hero.innerHTML = l.image
            ? `<img src="${esc(l.image)}" alt="${esc(l.title)}" />`
            : `<div class="rental-detail-hero-placeholder"><i class="fas fa-image"></i></div>`;

        // Header
        $('#rentalDetailType').textContent = (l.type || 'Property').toUpperCase();
        $('#rentalDetailTitle').textContent = l.title;

        // Price + fav
        $('#rentalDetailPrice').textContent = fmtZMW(l.rent);
        const favBtn = $('#rentalDetailFavBtn');
        const fav = isFav(l.id);
        favBtn.classList.toggle('active', fav);
        favBtn.innerHTML = `<i class="${fav ? 'fas' : 'far'} fa-heart"></i> <span>${fav ? 'Saved' : 'Save'}</span>`;
        favBtn.dataset.favId = l.id;

        // Chips
        const chips = [];
        chips.push(`<span class="rental-chip"><i class="fas fa-bed"></i> ${l.bedrooms === 0 ? 'Studio' : l.bedrooms + ' bed'}</span>`);
        chips.push(`<span class="rental-chip"><i class="fas fa-bath"></i> ${esc(l.bathrooms)} bath</span>`);
        if (l.sqm) chips.push(`<span class="rental-chip"><i class="fas fa-ruler-combined"></i> ${esc(l.sqm)} m²</span>`);
        chips.push(`<span class="rental-chip"><i class="fas fa-calendar"></i> Available ${esc(fmtDate(l.availableFrom))}</span>`);
        $('#rentalDetailChips').innerHTML = chips.join('');

        // Address / description
        $('#rentalDetailAddress').textContent = `${l.address}, ${l.area ? l.area + ', ' : ''}${l.city}${l.province ? ', ' + l.province : ''}`;
        $('#rentalDetailDesc').textContent = l.description || 'No description provided.';

        // Amenities
        const amen = [];
        if (l.pets) amen.push(['🐾', 'Pets Allowed']);
        if (l.furnished) amen.push(['🛋️', 'Furnished']);
        if (l.parking) amen.push(['🚗', 'Parking']);
        if (l.laundry) amen.push(['🧺', 'Laundry']);
        if (l.water) amen.push(['💧', 'Water Included']);
        if (l.power) amen.push(['⚡', 'Power Backup']);
        if (l.security) amen.push(['🔒', '24/7 Security']);
        $('#rentalDetailAmenities').innerHTML = amen.length
            ? amen.map(([e, t]) => `<div class="rental-amenity">${e} ${esc(t)}</div>`).join('')
            : '<p style="color:#94a3b8;font-size:0.85rem;">No amenities listed.</p>';

        // Landlord
        const initials = (l.landlordName || 'L').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
        $('#rentalDetailLandlord').innerHTML = `
            <div class="rental-landlord-avatar">${esc(initials)}</div>
            <div class="rental-landlord-info">
                <strong>${esc(l.landlordName || 'Landlord')}</strong>
                <span><i class="fas fa-phone"></i> ${esc(l.landlordPhone || '—')}</span>
                <span><i class="fas fa-envelope"></i> ${esc(l.landlordEmail || '—')}</span>
            </div>
        `;

        // Costs
        $('#rentalDetailCosts').innerHTML = `
            <div class="rental-cost-row"><span>Monthly Rent</span><span>${fmtZMW(l.rent)}</span></div>
            <div class="rental-cost-row"><span>Deposit</span><span>${fmtZMW(l.deposit || 0)}</span></div>
            <div class="rental-cost-row"><span>Total Move-in</span><span>${fmtZMW((l.rent || 0) + (l.deposit || 0))}</span></div>
            <div class="rental-cost-row"><span>Lease Term</span><span>12 months</span></div>
        `;

        // Call button
        const callBtn = $('#rentalDetailCallBtn');
        callBtn.onclick = () => {
            if (l.landlordPhone) window.location.href = 'tel:' + l.landlordPhone.replace(/\s+/g, '');
            else toast('No phone number available');
        };

        // Apply button — carry the listing id
        const applyBtn = $('#rentalDetailApplyBtn');
        applyBtn.dataset.listingId = l.id;

        m.hidden = false;
    }

    function closeDetail() {
        const m = document.getElementById('rentalDetailModal');
        if (m) m.hidden = true;
        activeDetailId = null;
    }

    /* ==============================================================
       APPLY FORM
       ============================================================== */
    function openApplyForm(listingId) {
        const l = listingById(listingId);
        if (!l) return;

        const m = document.getElementById('rentalApplyModal');
        if (!m) return;

        $('#rentalApplyProperty').textContent = l.title + ' · ' + fmtZMW(l.rent) + '/mo';
        const form = $('#rentalApplyForm');
        form.reset();
        form.dataset.listingId = listingId;
        $('#rentalApplyStatus').hidden = true;

        m.hidden = false;
    }

    function closeApplyForm() {
        const m = document.getElementById('rentalApplyModal');
        if (m) m.hidden = true;
    }

    async function handleApplySubmit(e) {
        e.preventDefault();
        const form = e.target;
        const listingId = form.dataset.listingId;
        if (!listingId) return;

        const fd = new FormData(form);
        const status = $('#rentalApplyStatus');
        const str = (k) => (fd.get(k) || '').toString().trim();
        const body = {
            fullName: str('fullName'),
            phone: str('phone'),
            email: str('email'),
            idNumber: str('idNumber'),
            employment: str('employment') || undefined,
            employer: str('employer') || undefined,
            income: str('income') ? Number(str('income')) : undefined,
            moveIn: str('moveIn') || undefined,
            occupants: str('occupants') ? Number(str('occupants')) : undefined,
            pets: str('pets') || undefined,
            refName: str('refName') || undefined,
            refPhone: str('refPhone') || undefined,
            message: str('message') || undefined
        };
        const submitBtn = form.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;

        let r;
        try {
            r = await window.API.rentals.apply(listingId, body);
        } catch (err) {
            if (submitBtn) submitBtn.disabled = false;
            if (status) {
                status.classList.add('error');
                status.textContent = '❌ ' + window.API.errorMessage(err, 'Could not submit the application.');
                status.hidden = false;
            }
            return;
        }
        if (submitBtn) submitBtn.disabled = false;

        if (status) {
            status.classList.remove('error');
            status.textContent = `✅ Application submitted${r.reference ? ' (ref ' + r.reference + ')' : ''}. The landlord will contact you.`;
            status.hidden = false;
        }

        setTimeout(async () => {
            closeApplyForm();
            await refresh();
            activateTab('myapplications');
            toast('Application submitted ✓');
        }, 1200);
    }

    /* ==============================================================
       NEW LISTING (LANDLORD)
       ============================================================== */
    async function handleNewListing(e) {
        e.preventDefault();
        if (!window.API.requireLogin('🔒 Sign in to list a property')) return;

        const status = $('#rentalListingStatus');
        const v = (id) => (document.getElementById(id) || {}).value || '';
        const c = (id) => !!(document.getElementById(id) || {}).checked;
        const fields = {
            title: v('rentalListingTitle').trim(),
            type: v('rentalListingType'),
            address: v('rentalListingAddress').trim(),
            city: v('rentalListingCity').trim(),
            province: v('rentalListingProvince'),
            area: v('rentalListingZip').trim(),
            description: v('rentalListingDesc').trim(),
            rent: Number(v('rentalListingRent')),
            deposit: Number(v('rentalListingDeposit') || 0),
            bedrooms: Number(v('rentalListingBeds')),
            bathrooms: Number(v('rentalListingBaths')),
            squareMeters: Number(v('rentalListingSqft') || 0) || undefined,
            availableFrom: v('rentalListingAvail') || undefined,
            contactPhone: v('rentalListingPhone').trim(),
            pets: c('rentalListingPets'),
            furnished: c('rentalListingFurnished'),
            parking: c('rentalListingParking'),
            laundry: c('rentalListingLaundry'),
            water: c('rentalListingWater'),
            power: c('rentalListingPower'),
            security: c('rentalListingSecurity'),
            imageUrl: v('rentalListingImage').trim() || undefined
        };
        const submitBtn = e.target.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;

        try {
            await window.API.rentals.createListing(fields, []);
        } catch (err) {
            if (submitBtn) submitBtn.disabled = false;
            if (status) {
                status.classList.add('error');
                status.textContent = '❌ ' + window.API.errorMessage(err, 'Could not publish the listing.');
                status.hidden = false;
            }
            return;
        }
        if (submitBtn) submitBtn.disabled = false;

        if (status) {
            status.classList.remove('error');
            status.textContent = '✅ Listing published!';
            status.hidden = false;
        }

        e.target.reset();
        await refresh();
        activateTab('landlord');

        setTimeout(() => {
            if (status) status.hidden = true;
            toast('Listing published ✓');
        }, 1400);
    }

    /* ==============================================================
       OVERLAY HELPER (for landlord auth modal)
       ============================================================== */
    let overlayEl = null;
    function openOverlay(innerHTML, onMount) {
        closeOverlay();
        overlayEl = document.createElement('div');
        overlayEl.className = 'rental-apply-modal';
        overlayEl.style.zIndex = '10060';
        overlayEl.innerHTML = innerHTML;
        document.body.appendChild(overlayEl);
        overlayEl.addEventListener('click', (e) => {
            if (e.target === overlayEl) closeOverlay();
        });
        onMount && onMount(overlayEl);
    }
    function closeOverlay(root) {
        if (root && root.parentNode) root.parentNode.removeChild(root);
        else if (overlayEl && overlayEl.parentNode) overlayEl.parentNode.removeChild(overlayEl);
        overlayEl = null;
    }

    /* ==============================================================
       TOAST HELPER
       ============================================================== */
    function toast(msg, type) {
        let el = document.getElementById('rental-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'rental-toast';
            el.style.cssText =
                'position:fixed;bottom:24px;left:50%;transform:translateX(-50%) translateY(12px);' +
                'padding:12px 20px;background:#1e293b;color:#fff;border-radius:10px;' +
                'font-size:0.85rem;font-family:system-ui,sans-serif;z-index:100070;' +
                'box-shadow:0 8px 24px rgba(0,0,0,0.3);opacity:0;' +
                'transition:opacity 0.25s ease, transform 0.25s ease;' +
                'pointer-events:none;max-width:90vw;text-align:center;';
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.style.background = type === 'error' ? '#ef4444' : (type === 'success' ? '#10b981' : '#1e293b');
        requestAnimationFrame(() => {
            el.style.opacity = '1';
            el.style.transform = 'translateX(-50%) translateY(0)';
        });
        clearTimeout(el._t);
        el._t = setTimeout(() => {
            el.style.opacity = '0';
            el.style.transform = 'translateX(-50%) translateY(10px)';
        }, 2400);
    }

    /* ==============================================================
       WIRE EVENTS
       ============================================================== */
    function wireEvents() {
        const m = modal();
        if (!m) return;

        // Tabs
        $$('.rental-tab', m).forEach(t => {
            t.addEventListener('click', () => activateTab(t.dataset.rentalTab));
        });

        // Filters
        ['rentalSearchInput', 'rentalTypeFilter', 'rentalBedsFilter', 'rentalCityFilter', 'rentalSortFilter']
            .forEach(id => {
                const el = document.getElementById(id);
                if (el) el.addEventListener('input', renderBrowse);
                if (el) el.addEventListener('change', renderBrowse);
            });
        ['rentalPetsFilter', 'rentalFurnishedFilter'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('change', renderBrowse);
        });
        const maxPrice = document.getElementById('rentalMaxPrice');
        if (maxPrice) {
            maxPrice.addEventListener('input', () => {
                const label = document.getElementById('rentalMaxPriceLabel');
                if (label) label.textContent = fmtZMW(maxPrice.value);
                renderBrowse();
            });
        }

        // Clear
        const clearBtn = m.querySelector('[data-action="rentalClearFilters"]');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                ['rentalSearchInput','rentalTypeFilter','rentalBedsFilter','rentalCityFilter','rentalSortFilter'].forEach(id => {
                    const el = document.getElementById(id);
                    if (el) el.value = '';
                });
                if (maxPrice) { maxPrice.value = 50000; }
                const label = document.getElementById('rentalMaxPriceLabel');
                if (label) label.textContent = fmtZMW(50000);
                const pets = document.getElementById('rentalPetsFilter');
                const furn = document.getElementById('rentalFurnishedFilter');
                if (pets) pets.checked = false;
                if (furn) furn.checked = false;
                renderBrowse();
            });
        }

        // Landlord auth buttons
        const loginBtn = m.querySelector('[data-action="rentalLandlordLogin"]');
        const registerBtn = m.querySelector('[data-action="rentalLandlordRegister"]');
        const logoutBtn = m.querySelector('[data-action="rentalLandlordLogout"]');
        if (loginBtn) loginBtn.addEventListener('click', () => promptLandlordAuth('login'));
        if (registerBtn) registerBtn.addEventListener('click', () => promptLandlordAuth('register'));
        if (logoutBtn) logoutBtn.addEventListener('click', async () => {
            await window.API.Auth.logout();
            toast('Signed out');
        });

        // New listing form
        const listingForm = document.getElementById('rentalListingForm');
        if (listingForm) listingForm.addEventListener('submit', handleNewListing);

        // Close rental modal
        const closeBtn = m.querySelector('[data-action="closeRentalHub"]');
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        m.addEventListener('mousedown', (e) => {
            if (e.target === m) closeModal();
        });

        // Detail modal
        const detailModal = document.getElementById('rentalDetailModal');
        if (detailModal) {
            detailModal.querySelectorAll('[data-action="closeRentalDetail"]').forEach(b => {
                b.addEventListener('click', closeDetail);
            });
            detailModal.addEventListener('mousedown', (e) => {
                if (e.target === detailModal) closeDetail();
            });

            const favBtn = document.getElementById('rentalDetailFavBtn');
            if (favBtn) {
                favBtn.addEventListener('click', async () => {
                    const id = favBtn.dataset.favId;
                    if (!id) return;
                    const active = await toggleFav(id);
                    favBtn.classList.toggle('active', active);
                    favBtn.innerHTML = `<i class="${active ? 'fas' : 'far'} fa-heart"></i> <span>${active ? 'Saved' : 'Save'}</span>`;
                    updateCounts();
                    renderBrowse();
                    renderFavorites();
                    toast(active ? '♥ Saved' : 'Removed from favorites');
                });
            }

            const applyBtn = document.getElementById('rentalDetailApplyBtn');
            if (applyBtn) {
                applyBtn.addEventListener('click', () => {
                    const id = applyBtn.dataset.listingId;
                    if (id) openApplyForm(id);
                });
            }
        }

        // Apply modal
        const applyModal = document.getElementById('rentalApplyModal');
        if (applyModal) {
            applyModal.querySelectorAll('[data-action="closeRentalApply"]').forEach(b => {
                b.addEventListener('click', closeApplyForm);
            });
            applyModal.addEventListener('mousedown', (e) => {
                if (e.target === applyModal) closeApplyForm();
            });
            const applyForm = document.getElementById('rentalApplyForm');
            if (applyForm) applyForm.addEventListener('submit', handleApplySubmit);
        }

        // ESC to close
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (overlayEl) return closeOverlay();
            const applyModal = document.getElementById('rentalApplyModal');
            if (applyModal && !applyModal.hidden) return closeApplyForm();
            const detailModal = document.getElementById('rentalDetailModal');
            if (detailModal && !detailModal.hidden) return closeDetail();
            const m = modal();
            if (m && !m.hidden) return closeModal();
        });
    }

    /* ==============================================================
       PUBLIC API (used by data-action in the rest of the page)
       --------------------------------------------------------------
       Both forms are exposed:
         • window.RentalHub = { open, close }  ← app.js MODULE_FALLBACKS
                                                  checks this via
                                                  resolveModule('RentalHub')
         • window.openRentalHub / closeRentalHub  ← legacy callers and
                                                     ad-hoc scripts
       ============================================================== */
    window.RentalHub = {
        open: openModal,
        close: closeModal
    };

    window.openRentalHub = function (tab) { openModal(tab); };
    window.closeRentalHub = closeModal;

    // Hook into global click delegation for data-action="openRentalHub"
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action="openRentalHub"]');
        if (btn) {
            e.preventDefault();
            openModal();
        }
    });

    /* ==============================================================
       INIT
       ============================================================== */
    document.addEventListener('DOMContentLoaded', () => {
        wireEvents();
        // Set default max price label
        const label = document.getElementById('rentalMaxPriceLabel');
        if (label) label.textContent = fmtZMW(50000);
        // Re-render in case the modal was opened before listeners were wired
        updateCounts();
    });

    // Account changes: reload what the signed-in user can see.
    window.addEventListener('zbs:login', () => { const m = modal(); if (m && !m.hidden) refresh(); });
    window.addEventListener('zbs:logout', () => {
        data.favorites = {}; data.applications = []; data.mine = [];
        renderAll();
    });

})();