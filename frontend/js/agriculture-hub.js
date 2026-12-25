/* ============================================================
   AGRICULTURE HUB — Zeroth Business Solutions
   Full modal controller + AgriPay wallet integration (v4)
   Exposes: window.AgricultureHub
   ============================================================ */
(function () {
    'use strict';

    /* ==========================================================
       CONFIG
       ========================================================== */
    const CONFIG = {
        modalId:             'agricultureModal',
        gridId:              'agriLiveGrid',
        staticGridId:        'agriCategoriesGrid',
        emptyId:             'agriLiveEmpty',
        countId:             'agriLiveCount',
        searchInputId:       'agriSearchInput',
        searchClearId:       'agriSearchClear',
        locationTextId:      'agriLocationText',
        locationBtnId:       'agriLocationBtn',
        postModalId:         'agriPostModal',
        postFormId:          'agriPostForm',
        itemModalId:         'agriItemModal',
        cartModalId:         'agriCartModal',
        listingModalId:      'agriListingModal',
        permitModalId:       'agriPermitModal',
        permitFormId:        'agriPermitForm',
        permitSellerBodyId:  'permitSellerBody',
        permitStatusId:      'agriPermitStatus',
        permitAddRowId:      'permitAddSellerRow',
        cartBadgeId:         'agriCartBadge',
        walletBalanceId:     'agriWalletBalance',
        cartWalletBalanceId: 'agriCartWalletBalance',
        sortFilterId:        'agriSortFilter',
        // AgriPay wallet modal
        walletModalId:        'agriWalletModal',
        walletModalBalanceId: 'agriWalletModalBalance'
    };

    const ADMIN_KEY       = 'ZBS-ADMIN';
    const STORAGE_KEY     = 'zbs_agri_listings';
    const LOCATION_KEY    = 'zbs_agri_location';
    const CART_KEY        = 'zbs_agri_cart';
    const PERMIT_KEY      = 'zbs_agri_permits';
    const ORDERS_KEY      = 'zbs_agri_orders';
    const WALLET_KEY      = 'zbs_agri_wallet';
    const TAX_RATE        = 0.16;
    const CURRENCY        = 'ZMW';
    const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
    const RATE_CACHE_MS   = 5 * 60 * 1000; // 5 minutes

    /* ==========================================================
       CATEGORY ICONS + IMAGES
       ========================================================== */
    const CAT_ICONS = {
        'meat': '🥩', 'eggs-dairy': '🥚', 'dried-foods': '🍲',
        'livestock': '🐄', 'farm-produce': '🌾', 'agro-chemicals': '🧪',
        'farm-services': '🚜', 'other': '📦'
    };

    const CAT_IMAGES = {
        'meat':           'https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=800&q=70',
        'eggs-dairy':     'https://images.unsplash.com/photo-1518569656558-1f25e69d93d7?auto=format&fit=crop&w=800&q=70',
        'dried-foods':    'https://images.unsplash.com/photo-1551754655-cd27e38d2076?auto=format&fit=crop&w=800&q=70',
        'livestock':      'https://images.unsplash.com/photo-1546445317-29f4545e9d53?auto=format&fit=crop&w=800&q=70',
        'farm-produce':   'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=800&q=70',
        'agro-chemicals': 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=800&q=70',
        'farm-services':  'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=800&q=70',
        'other':          'https://images.unsplash.com/photo-1500595046743-cd271d694d30?auto=format&fit=crop&w=800&q=70',
        'fallback':       'https://images.unsplash.com/photo-1500595046743-cd271d694d30?auto=format&fit=crop&w=800&q=70'
    };

    const SUBCATEGORY_IMAGES = {
        'beef':       'https://images.unsplash.com/photo-1603048297172-c92544798d5a?auto=format&fit=crop&w=800&q=70',
        'pork':       'https://images.unsplash.com/photo-1602470520998-f4a52199a3d6?auto=format&fit=crop&w=800&q=70',
        'mutton':     'https://images.unsplash.com/photo-1588347818036-558601350947?auto=format&fit=crop&w=800&q=70',
        'chicken':    'https://images.unsplash.com/photo-1587593810167-a84920ea0781?auto=format&fit=crop&w=800&q=70',
        'fish':       'https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=800&q=70',
        'eggs':       'https://images.unsplash.com/photo-1518569656558-1f25e69d93d7?auto=format&fit=crop&w=800&q=70',
        'milk':       'https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=800&q=70',
        'cheese':     'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?auto=format&fit=crop&w=800&q=70',
        'yoghurt':    'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=800&q=70',
        'maize':      'https://images.unsplash.com/photo-1551754655-cd27e38d2076?auto=format&fit=crop&w=800&q=70',
        'rice':       'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=70',
        'beans':      'https://images.unsplash.com/photo-1551462147-ff29053bfc14?auto=format&fit=crop&w=800&q=70',
        'cattle':     'https://images.unsplash.com/photo-1546445317-29f4545e9d53?auto=format&fit=crop&w=800&q=70',
        'goats':      'https://images.unsplash.com/photo-1533318087102-b3cd3d4a9b1e?auto=format&fit=crop&w=800&q=70',
        'pigs':       'https://images.unsplash.com/photo-1516467508483-a7212febe31a?auto=format&fit=crop&w=800&q=70',
        'sheep':      'https://images.unsplash.com/photo-1484557985045-edf25e08da73?auto=format&fit=crop&w=800&q=70',
        'tomatoes':   'https://images.unsplash.com/photo-1546094096-0df4bcaaa337?auto=format&fit=crop&w=800&q=70',
        'onions':     'https://images.unsplash.com/photo-1508747703725-719777637510?auto=format&fit=crop&w=800&q=70',
        'potatoes':   'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=800&q=70',
        'cabbage':    'https://images.unsplash.com/photo-1594282486552-05b4d80fbb9f?auto=format&fit=crop&w=800&q=70',
        'carrots':    'https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?auto=format&fit=crop&w=800&q=70',
        'bananas':    'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=800&q=70',
        'fertilizer': 'https://images.unsplash.com/photo-1620207418302-439b387441b0?auto=format&fit=crop&w=800&q=70',
        'tractor':    'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=800&q=70'
    };

    const STATIC_CATEGORIES = [
        { slug: 'meat',           name: 'Meat',           icon: '🥩', desc: 'Beef, pork, mutton, poultry.' },
        { slug: 'eggs-dairy',     name: 'Eggs & Dairy',   icon: '🥚', desc: 'Eggs, milk, cheese, yoghurt.' },
        { slug: 'dried-foods',    name: 'Dried Foods',    icon: '🍲', desc: 'Grains, legumes, spices, nuts.' },
        { slug: 'livestock',      name: 'Livestock',      icon: '🐄', desc: 'Cattle, goats, pigs, poultry.' },
        { slug: 'farm-produce',   name: 'Farm Produce',   icon: '🌾', desc: 'Vegetables, fruits, flowers.' },
        { slug: 'agro-chemicals', name: 'Agro-Chemicals', icon: '🧪', desc: 'Fertilizers, pesticides, seeds.' },
        { slug: 'farm-services',  name: 'Farm Services',  icon: '🚜', desc: 'Tractor hire, irrigation.' },
        { slug: 'other',          name: 'Other',          icon: '📦', desc: 'Other agri products.' }
    ];

    /* ==========================================================
       STATE
       ========================================================== */
    const state = {
        listings: [],
        userLocation: null,
        searchQuery: '',
        filterCategory: '',
        sortMode: 'newest',
        cart: [],
        walletBalance: 0,
        postMode: 'user',
        selectedListingId: null,
        postPhotos: [],
        bound: false
    };

    /* ==========================================================
       HELPERS
       ========================================================== */
    const $  = (sel, ctx = document) => ctx.querySelector(sel);
    const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

    function escapeHtml(str) {
        return String(str ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }
    function money(n) { return 'K' + (Number(n) || 0).toFixed(2); }

    function toast(msg) {
        if (typeof window.showToast === 'function') window.showToast(msg);
        else console.log('[AgricultureHub]', msg);
    }

    function safe(fn, label) {
        try { return fn(); }
        catch (err) { console.error('[AgricultureHub] ' + (label || 'error'), err); }
    }

    function haversine(lat1, lng1, lat2, lng2) {
        const R = 6371;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLng = (lng2 - lng1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 +
                  Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                  Math.sin(dLng / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function normalizeSubcat(s) { return String(s || '').toLowerCase().trim(); }

    function getListingImage(listing) {
        if (!listing) return CAT_IMAGES.fallback;
        return listing.image ||
               SUBCATEGORY_IMAGES[normalizeSubcat(listing.subcategory)] ||
               CAT_IMAGES[listing.category] ||
               CAT_IMAGES.fallback;
    }

    /* ==========================================================
       PERSISTENCE
       ========================================================== */
    function saveListingsLocal() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.listings)); } catch (e) {}
    }
    function saveCart() {
        try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (e) {}
        updateCartBadge();
    }
    function saveLocation() {
        try { localStorage.setItem(LOCATION_KEY, JSON.stringify(state.userLocation)); } catch (e) {}
    }
    function saveWallet() {
        try { localStorage.setItem(WALLET_KEY, String(state.walletBalance)); } catch (e) {}
        updateWalletDisplays();
        const balEl = document.getElementById(CONFIG.walletModalBalanceId);
        if (balEl) balEl.textContent = money(state.walletBalance);
    }
    function saveOrderLocal(order) {
        try {
            const list = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
            list.unshift(order);
            localStorage.setItem(ORDERS_KEY, JSON.stringify(list.slice(0, 200)));
        } catch (e) {}
    }

    function load() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) state.listings = JSON.parse(raw).map(normalizeListing);
        } catch (e) { state.listings = []; }

        try { state.userLocation = JSON.parse(localStorage.getItem(LOCATION_KEY) || 'null'); }
        catch (e) { state.userLocation = null; }

        try { state.cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); }
        catch (e) { state.cart = []; }

        state.walletBalance = Number(localStorage.getItem(WALLET_KEY)) || 0;
    }

    function normalizeListing(raw) {
        if (!raw || typeof raw !== 'object') return raw;
        return {
            id:          raw.id || raw._id || ('agri_' + Math.random().toString(36).slice(2, 8)),
            type:        raw.type || 'user',
            category:    raw.category || 'other',
            subcategory: raw.subcategory || '',
            name:        raw.name || raw.title || '',
            desc:        raw.desc || raw.description || '',
            price:       Number(raw.price) || 0,
            unit:        raw.unit || 'unit',
            qty:         Number(raw.qty || raw.quantity) || 0,
            region:      raw.region || '',
            city:        raw.city || '',
            lat:         raw.lat != null ? Number(raw.lat) : null,
            lng:         raw.lng != null ? Number(raw.lng) : null,
            seller:      raw.seller || raw.sellerName || '',
            phone:       raw.phone || raw.sellerPhone || '',
            image:       raw.image || '',
            createdAt:   raw.createdAt ? new Date(raw.createdAt).getTime() : Date.now()
        };
    }

    /* ==========================================================
       DEMO SEED
       ========================================================== */
    function seedIfEmpty() {
        if (state.listings.length > 0) return;
        const now = Date.now();
        state.listings = [
            { id:'agri_seed_1', type:'admin', category:'livestock', subcategory:'goats',
              name:'Boer Goats — 30 head available',
              desc:'Healthy Boer goats, vaccinated, 25–40 kg live weight. Ready for transport.',
              price:180, unit:'head', qty:30, region:'Central', city:'Choma',
              lat:-14.4469, lng:28.4464, seller:'ZBS Farm', phone:'+260 97 111 2222',
              image:'', createdAt: now - 100000 },
            { id:'agri_seed_2', type:'user', category:'farm-produce', subcategory:'tomatoes',
              name:'Fresh Tomatoes — 500 kg',
              desc:'Vine-ripened Roma tomatoes, packed in 20 kg crates. Harvested this week.',
              price:0.90, unit:'kg', qty:500, region:'Mazabuka', city:'Mazabuka',
              lat:-15.3875, lng:28.3228, seller:'Nakeeya Farm', phone:'+260 96 333 4444',
              image:'', createdAt: now - 200000 },
            { id:'agri_seed_3', type:'user', category:'dried-foods', subcategory:'maize',
              name:'Cleaned Dry Maize — 20 tonnes',
              desc:'Moisture ≤ 13%, aflatoxin tested. Delivered in 50 kg bags.',
              price:0.32, unit:'kg', qty:20000, region:'Eastern', city:'Chipata',
              lat:-13.6333, lng:32.6500, seller:'Chipata Grain Traders', phone:'+260 95 555 6666',
              image:'', createdAt: now - 300000 },
            { id:'agri_seed_4', type:'user', category:'eggs-dairy', subcategory:'milk',
              name:'Fresh Cow Milk — 200 L daily',
              desc:'Pasteurised whole milk, delivered in 20 L churns. Consistent supply available.',
              price:1.10, unit:'L', qty:200, region:'Lusaka', city:'Lusaka',
              lat:-15.4167, lng:28.2833, seller:'Lilayi Dairy', phone:'+260 97 777 8888',
              image:'', createdAt: now - 400000 },
            { id:'agri_seed_5', type:'admin', category:'agro-chemicals', subcategory:'fertilizer',
              name:'Compound D Fertilizer — 50 kg bags',
              desc:'Basal dressing fertilizer, 50 kg bags. Bulk pricing available on 20+ bags.',
              price:28.50, unit:'bag', qty:400, region:'Central', city:'Kabwe',
              lat:-14.4469, lng:28.4464, seller:'ZBS Agro Supply', phone:'+260 95 222 3333',
              image:'', createdAt: now - 500000 },
            { id:'agri_seed_6', type:'user', category:'farm-services', subcategory:'tractor',
              name:'Tractor Hire — Ploughing & Discing',
              desc:'65 HP tractor with operator. Ploughing, discing and harrowing. Daily and hourly rates.',
              price:120, unit:'day', qty:3, region:'Southern', city:'Choma',
              lat:-16.8000, lng:26.9833, seller:'Mukuni Agri Services', phone:'+260 96 444 5555',
              image:'', createdAt: now - 600000 }
        ];
        saveListingsLocal();
    }

    /* ==========================================================
       RENDER — LISTINGS
       ========================================================== */
    function renderGrid() {
        safe(() => {
            const grid  = $('#' + CONFIG.gridId);
            const empty = $('#' + CONFIG.emptyId);
            const count = $('#' + CONFIG.countId);
            if (!grid) return;

            const q = state.searchQuery.toLowerCase().trim();
            let list = state.listings.slice();

            if (q) {
                list = list.filter(l =>
                    (l.name || '').toLowerCase().includes(q) ||
                    (l.desc || '').toLowerCase().includes(q) ||
                    (l.category || '').toLowerCase().includes(q) ||
                    (l.subcategory || '').toLowerCase().includes(q) ||
                    (l.seller || '').toLowerCase().includes(q) ||
                    (l.region || '').toLowerCase().includes(q) ||
                    (l.city || '').toLowerCase().includes(q)
                );
            }
            if (state.filterCategory) list = list.filter(l => l.category === state.filterCategory);

            if (state.userLocation) {
                list = list.map(l => Object.assign({}, l, {
                    _distance: (l.lat && l.lng)
                        ? haversine(state.userLocation.lat, state.userLocation.lng, l.lat, l.lng)
                        : null
                }));
            }

            switch (state.sortMode) {
                case 'price-asc':  list.sort((a,b) => (a.price||0) - (b.price||0)); break;
                case 'price-desc': list.sort((a,b) => (b.price||0) - (a.price||0)); break;
                case 'distance':
                    if (state.userLocation) {
                        list.sort((a,b) => {
                            if (a._distance == null && b._distance == null) return 0;
                            if (a._distance == null) return 1;
                            if (b._distance == null) return -1;
                            return a._distance - b._distance;
                        });
                    } else {
                        list.sort((a,b) => (b.createdAt||0) - (a.createdAt||0));
                    }
                    break;
                default: list.sort((a,b) => (b.createdAt||0) - (a.createdAt||0));
            }

            if (count) count.textContent = list.length;

            if (list.length === 0) {
                grid.innerHTML = '';
                if (empty) empty.classList.add('show');
                return;
            }
            if (empty) empty.classList.remove('show');

            grid.innerHTML = list.map(l => {
                const icon = CAT_ICONS[l.category] || '📦';
                const img  = getListingImage(l);
                const distanceHtml = (l._distance != null)
                    ? `<span class="agri-listing-distance"><i class="fas fa-location-arrow"></i> ${l._distance.toFixed(1)} km</span>`
                    : '';

                /* ---- Poster badge: bottom-right, shows seller / company name ---- */
                const posterType = l.type === 'admin' ? 'admin' : 'user';
                const posterName = (l.seller && String(l.seller).trim())
                    ? String(l.seller).trim()
                    : (posterType === 'admin' ? 'ZBS Admin' : 'Unknown Seller');
                const typeBadge = `<span class="agri-listing-source ${posterType}" title="Posted by ${escapeHtml(posterName)}">${escapeHtml(posterName)}</span>`;

                return `
                    <div class="agri-listing-card" data-action="openAgriListing" data-id="${l.id}">
                        <div class="agri-listing-thumb">
                            <img src="${escapeHtml(img)}" alt="${escapeHtml(l.name)}" class="agri-listing-img"
                                 loading="lazy" onerror="this.onerror=null;this.src='${CAT_IMAGES.fallback}'">
                            ${typeBadge}
                            ${distanceHtml}
                        </div>
                        <div class="agri-listing-body">
                            <div class="agri-listing-name">${escapeHtml(l.name)}</div>
                            <div class="agri-listing-meta">
                                <span class="agri-listing-cat">${icon} ${escapeHtml(l.category)}</span>
                            </div>
                            <div class="agri-listing-loc">
                                <i class="fas fa-map-marker-alt"></i>
                                ${escapeHtml(l.city || l.region || '—')} · ${escapeHtml(l.seller || '—')}
                            </div>
                            <div class="agri-listing-footer">
                                <span class="agri-listing-price">${money(l.price)}<small> /${escapeHtml(l.unit)}</small></span>
                                <span class="agri-listing-qty">${escapeHtml(String(l.qty || '—'))} avail.</span>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');
        }, 'renderGrid');
    }

    function renderStaticCategories() {
        safe(() => {
            const grid = $('#' + CONFIG.staticGridId);
            if (!grid) return;
            grid.innerHTML = STATIC_CATEGORIES.map(cat => {
                const count = state.listings.filter(l => l.category === cat.slug).length;
                const img = CAT_IMAGES[cat.slug] || CAT_IMAGES.fallback;
                return `
                    <div class="agri-category-card" data-action="agriFilterCategory" data-category="${cat.slug}">
                        <div class="agri-category-thumb">
                            <img src="${escapeHtml(img)}" alt="${escapeHtml(cat.name)}" loading="lazy"
                                 onerror="this.onerror=null;this.src='${CAT_IMAGES.fallback}'">
                        </div>
                        <div class="agri-category-name">${escapeHtml(cat.name)}</div>
                        <div class="agri-category-desc">${escapeHtml(cat.desc)}</div>
                        <div class="agri-category-count">${count} listing${count !== 1 ? 's' : ''}</div>
                    </div>
                `;
            }).join('');
        }, 'renderStaticCategories');
    }

    /* ==========================================================
       MODAL OPEN/CLOSE
       ========================================================== */
    function openModal(id) {
        const m = document.getElementById(id);
        if (!m) return;
        m.hidden = false;
        m.removeAttribute('hidden');
        requestAnimationFrame(() => m.classList.add('active'));
    }
    function closeModal(id) {
        const m = document.getElementById(id);
        if (!m) return;
        m.classList.remove('active');
        setTimeout(() => {
            m.hidden = true;
            m.setAttribute('hidden', '');
        }, 200);
    }

    function open() {
        updateLocationText();
        updateCartBadge();
        updateWalletDisplays();
        renderGrid();
        renderStaticCategories();
        openModal(CONFIG.modalId);
    }
    function close() { closeModal(CONFIG.modalId); }

    /* ==========================================================
       GEOLOCATION
       ========================================================== */
    function useLocation() {
        if (!navigator.geolocation) { toast('❌ Geolocation not supported'); return; }
        const btn = $('#' + CONFIG.locationBtnId);
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Locating...'; }

        navigator.geolocation.getCurrentPosition(
            pos => {
                state.userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                saveLocation();
                updateLocationText();
                renderGrid();
                if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-crosshairs"></i> Update'; }
                toast('✅ Location set — nearest listings first');
            },
            err => {
                toast('❌ ' + err.message);
                if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-crosshairs"></i> Use My Location'; }
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
        );
    }

    function updateLocationText() {
        const el = $('#' + CONFIG.locationTextId);
        if (!el) return;
        el.textContent = state.userLocation
            ? `Near ${state.userLocation.lat.toFixed(3)}, ${state.userLocation.lng.toFixed(3)}`
            : 'Location not set — enable to sort by distance';
    }

    function fillPostGeo() {
        if (!navigator.geolocation) { toast('❌ Geolocation not supported'); return; }
        navigator.geolocation.getCurrentPosition(
            pos => {
                const lat = $('#agriPostLat');
                const lng = $('#agriPostLng');
                if (lat) lat.value = pos.coords.latitude.toFixed(6);
                if (lng) lng.value = pos.coords.longitude.toFixed(6);
                toast('✅ Coordinates filled');
            },
            err => toast('❌ ' + err.message),
            { enableHighAccuracy: true, timeout: 10000 }
        );
    }

    /* ==========================================================
       POST FORM
       ========================================================== */
    function openPost(mode) {
        state.postMode = (mode === 'admin') ? 'admin' : 'user';
        state.postPhotos = [];

        const titleEl = $('#agriPostTitle');
        const badgeEl = $('#agriPostBadge');
        const iconEl  = $('#agriPostIcon');
        if (titleEl) titleEl.textContent = state.postMode === 'admin' ? 'Admin Post' : 'Post Listing';
        if (badgeEl) { badgeEl.textContent = state.postMode.toUpperCase(); badgeEl.className = 'agri-post-badge ' + state.postMode; }
        if (iconEl) iconEl.className = state.postMode === 'admin' ? 'fas fa-lock' : 'fas fa-plus-circle';

        const adminGroup = $('#agriAdminKeyGroup');
        if (adminGroup) {
            if (state.postMode === 'admin') adminGroup.removeAttribute('hidden');
            else adminGroup.setAttribute('hidden', '');
        }

        if (state.userLocation) {
            const lat = $('#agriPostLat');
            const lng = $('#agriPostLng');
            if (lat && !lat.value) lat.value = state.userLocation.lat.toFixed(6);
            if (lng && !lng.value) lng.value = state.userLocation.lng.toFixed(6);
        }

        const photoGrid = $('#agriPhotoGrid');
        if (photoGrid) photoGrid.innerHTML = '';
        const photoCount = $('#agriPhotoCount');
        if (photoCount) photoCount.textContent = '0';

        openModal(CONFIG.postModalId);
        setTimeout(() => { const c = $('#agriPostCategory'); if (c) c.focus(); }, 200);
    }

    function closePost() { closeModal(CONFIG.postModalId); }

    async function submitPost(e) {
        e.preventDefault();
        const statusEl = $('#agriPostStatus');

        if (state.postMode === 'admin') {
            const key = $('#agriAdminKey')?.value.trim();
            if (key !== ADMIN_KEY) { showPostStatus(statusEl, '❌ Invalid admin key.', 'error'); return; }
        }

        const required = ['agriPostCategory','agriPostName','agriPostDesc','agriPostPrice','agriPostRegion','agriPostSeller','agriPostPhone'];
        for (const id of required) {
            const el = $('#' + id);
            if (!el || !el.value.trim()) {
                showPostStatus(statusEl, '❌ Please fill all required fields.', 'error');
                return;
            }
        }
        const terms = $('#agriPostTerms');
        if (!terms || !terms.checked) {
            showPostStatus(statusEl, '❌ Please confirm the listing is accurate.', 'error');
            return;
        }

        const submitBtn = $('#agriPostForm button[type="submit"]');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Publishing…'; }

        let imageUrl = $('#agriPostImage')?.value.trim() || '';
        if (state.postPhotos.length > 0 && !imageUrl) imageUrl = state.postPhotos[0];

        const listing = {
            id: 'agri_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            type: state.postMode,
            category: $('#agriPostCategory').value,
            subcategory: $('#agriPostSubcategory')?.value.trim() || '',
            name: $('#agriPostName').value.trim(),
            desc: $('#agriPostDesc').value.trim(),
            price: parseFloat($('#agriPostPrice').value) || 0,
            unit: $('#agriPostUnit')?.value || 'unit',
            qty: parseInt($('#agriPostQty')?.value) || 0,
            region: $('#agriPostRegion').value,
            city: $('#agriPostCity')?.value.trim() || '',
            lat: parseFloat($('#agriPostLat')?.value) || null,
            lng: parseFloat($('#agriPostLng')?.value) || null,
            seller: $('#agriPostSeller').value.trim(),
            phone: $('#agriPostPhone').value.trim(),
            image: imageUrl,
            createdAt: Date.now()
        };

        state.listings.unshift(listing);
        saveListingsLocal();
        renderGrid();
        renderStaticCategories();

        showPostStatus(statusEl, '✅ Listing published successfully!', 'success');
        toast('🌾 Listing published!');

        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Publish Listing'; }

        setTimeout(() => {
            closePost();
            const form = $('#agriPostForm');
            if (form) form.reset();
            showPostStatus(statusEl, '', '');
            state.postPhotos = [];
            if (state.postMode === 'admin') {
                const g = $('#agriAdminKeyGroup');
                if (g) g.setAttribute('hidden', '');
            }
        }, 1400);
    }

    function showPostStatus(el, msg, type) {
        if (!el) return;
        if (!msg) { el.hidden = true; el.setAttribute('hidden', ''); return; }
        el.textContent = msg;
        el.className = 'agri-post-status ' + type;
        el.hidden = false;
        el.removeAttribute('hidden');
    }

    /* ==========================================================
       PHOTO UPLOAD (post form)
       ========================================================== */
    function handlePhotoInput(e) {
        const files = e.target.files;
        if (!files || !files.length) return;
        for (const file of files) {
            if (file.size > PHOTO_MAX_BYTES) { toast('Photo must be under 5 MB.'); continue; }
            const reader = new FileReader();
            reader.onload = ev => {
                state.postPhotos.push(ev.target.result);
                renderPostPhotos();
            };
            reader.readAsDataURL(file);
        }
        e.target.value = '';
    }

    function renderPostPhotos() {
        const grid = $('#agriPhotoGrid');
        const count = $('#agriPhotoCount');
        if (!grid) return;
        if (count) count.textContent = String(state.postPhotos.length);
        grid.innerHTML = state.postPhotos.map((src, i) => `
            <div style="position:relative;">
                <img src="${src}" alt="" style="width:100%;height:90px;object-fit:cover;border-radius:8px;border:1px solid #e2e8f0;">
                <button type="button" data-remove-photo="${i}" style="position:absolute;top:4px;right:4px;background:rgba(0,0,0,0.7);color:#fff;border:none;border-radius:50%;width:24px;height:24px;cursor:pointer;font-size:0.8rem;">&times;</button>
            </div>
        `).join('');
    }

    /* ==========================================================
       LISTING DETAIL
       ========================================================== */
    function openListing(id) {
        const l = state.listings.find(x => x.id === id);
        if (!l) { toast('⚠️ Listing not found'); return; }
        state.selectedListingId = id;

        const icon = CAT_ICONS[l.category] || '📦';
        const imgSrc = getListingImage(l);
        const iconEl = $('#agriListingIcon');
        const titleEl = $('#agriListingTitle');
        const bodyEl = $('#agriListingBody');
        const callBtn = $('#agriListingCall');
        const buyBtn = $('#agriListingBuy');

        if (iconEl) iconEl.textContent = icon;
        if (titleEl) titleEl.textContent = l.name;

        const dist = (state.userLocation && l.lat && l.lng)
            ? `${haversine(state.userLocation.lat, state.userLocation.lng, l.lat, l.lng).toFixed(1)} km from you`
            : '—';

        if (bodyEl) {
            bodyEl.innerHTML = `
                <div class="agri-listing-detail">
                    <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(l.name)}"
                         onerror="this.onerror=null;this.src='${CAT_IMAGES.fallback}'">
                    <div class="agri-listing-price-lg">${money(l.price)} <small>/${escapeHtml(l.unit)}</small></div>
                    <div class="agri-listing-tags">
                        <span class="agri-tag">${icon} ${escapeHtml(l.category)}</span>
                        ${l.subcategory ? `<span class="agri-tag">${escapeHtml(l.subcategory)}</span>` : ''}
                        <span class="agri-tag ${l.type}">${l.type === 'admin' ? '🏢 Admin' : '👤 User'}</span>
                    </div>
                    <p class="agri-listing-desc">${escapeHtml(l.desc)}</p>
                    <div class="agri-listing-fields">
                        <div><i class="fas fa-cubes"></i> <strong>${escapeHtml(String(l.qty || '—'))}</strong> ${escapeHtml(l.unit)} available</div>
                        <div><i class="fas fa-map-marker-alt"></i> ${escapeHtml(l.city || '—')}, ${escapeHtml(l.region)} · ${escapeHtml(dist)}</div>
                        <div><i class="fas fa-user"></i> ${escapeHtml(l.seller)}</div>
                        <div><i class="fas fa-phone"></i> ${escapeHtml(l.phone)}</div>
                        <div><i class="fas fa-clock"></i> Posted ${new Date(l.createdAt).toLocaleString()}</div>
                    </div>
                </div>
            `;
        }
        if (callBtn) callBtn.href = 'tel:' + (l.phone || '').replace(/\s+/g, '');
        if (buyBtn) buyBtn.dataset.id = l.id;

        openModal(CONFIG.listingModalId);
    }

    function closeListing() { closeModal(CONFIG.listingModalId); state.selectedListingId = null; }

    /* ==========================================================
       CART
       ========================================================== */
    function openCart() {
        renderCart();
        updateWalletDisplays();
        openModal(CONFIG.cartModalId);
    }
    function closeCart() { closeModal(CONFIG.cartModalId); }

    function renderCart() {
        const body = $('#agriCartBody');
        const footer = $('#agriCartFooter');
        if (!body) return;

        if (state.cart.length === 0) {
            body.innerHTML = `
                <div style="text-align:center;padding:40px 20px;color:#64748b;">
                    <i class="fas fa-shopping-cart" style="font-size:2.4rem;opacity:0.3;display:block;margin-bottom:12px;"></i>
                    <p style="font-size:0.9rem;font-weight:700;margin:0;">Your cart is empty</p>
                    <small style="font-size:0.75rem;opacity:0.75;">Browse listings and add items to get started.</small>
                </div>
            `;
            if (footer) footer.style.display = 'none';
            return;
        }
        if (footer) footer.style.display = 'block';

        body.innerHTML = state.cart.map(item => `
            <div class="agri-cart-item">
                <div class="agri-cart-item-info">
                    <span class="agri-cart-item-name">${escapeHtml(item.name)}</span>
                    <span class="agri-cart-item-price">${money(item.price)} × ${item.qty} ${escapeHtml(item.unit || '')}</span>
                </div>
                <div class="agri-cart-item-qty">
                    <button type="button" data-action="agriCartQty" data-id="${item.id}" data-delta="-1">−</button>
                    <span>${item.qty}</span>
                    <button type="button" data-action="agriCartQty" data-id="${item.id}" data-delta="1">+</button>
                </div>
                <button type="button" class="agri-cart-item-remove" data-action="agriCartRemove" data-id="${item.id}">&times;</button>
            </div>
        `).join('');

        const subtotal = state.cart.reduce((s,i) => s + i.price * i.qty, 0);
        const tax = subtotal * TAX_RATE;
        const total = subtotal + tax;

        const subEl = $('#agriCartSubtotal');
        const taxEl = $('#agriCartTax');
        const grandEl = $('#agriCartGrand');
        if (subEl)   subEl.textContent   = money(subtotal);
        if (taxEl)   taxEl.textContent   = money(tax);
        if (grandEl) grandEl.textContent = money(total);
        const checkoutBtn = $('#agriCheckoutBtn');
        if (checkoutBtn) checkoutBtn.disabled = state.cart.length === 0;
    }

    function addToCart(listing) {
        const existing = state.cart.find(i => i.id === listing.id);
        if (existing) existing.qty += 1;
        else state.cart.push({
            id: listing.id, name: listing.name, price: listing.price, unit: listing.unit, qty: 1
        });
        saveCart();
        toast('✅ Added to cart');
    }

    function updateCartBadge() {
        const badge = $('#' + CONFIG.cartBadgeId);
        if (badge) badge.textContent = state.cart.reduce((s,i) => s + i.qty, 0);
    }

    /* ==========================================================
       WALLET DISPLAY + PAYMENT
       ========================================================== */
    function updateWalletDisplays() {
        const wb = $('#' + CONFIG.walletBalanceId);
        if (wb) wb.textContent = money(state.walletBalance);
        const cwb = $('#' + CONFIG.cartWalletBalanceId);
        if (cwb) cwb.textContent = money(state.walletBalance);
        const mb = $('#' + CONFIG.walletModalBalanceId);
        if (mb) mb.textContent = money(state.walletBalance);
    }

    function payWithWallet(amount, description, onSuccess) {
        if (state.walletBalance < amount) {
            toast('⚠️ Insufficient wallet balance. Opening AgriPay…');
            AgriPay.open();
            return false;
        }
        state.walletBalance -= amount;
        saveWallet();
        toast(`✅ ${description} — paid ${money(amount)}`);
        if (onSuccess) onSuccess();
        return true;
    }

    function checkoutCart() {
        if (state.cart.length === 0) { toast('⚠️ Cart is empty'); return; }
        const subtotal = state.cart.reduce((s,i) => s + i.price * i.qty, 0);
        const tax = +(subtotal * TAX_RATE).toFixed(2);
        const total = +(subtotal + tax).toFixed(2);

        if (!payWithWallet(total, 'Cart checkout')) return;

        const order = {
            id: 'agri_order_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            type: 'agriculture-order',
            items: state.cart.map(i => ({
                listingId: i.id, name: i.name, price: i.price, unit: i.unit,
                quantity: i.qty, subtotal: i.price * i.qty
            })),
            subtotal, tax, total,
            currency: CURRENCY,
            status: 'paid',
            method: 'wallet',
            placedAt: new Date().toISOString()
        };
        saveOrderLocal(order);
        state.cart = [];
        saveCart();
        renderCart();
        closeCart();
        toast(`✅ Order confirmed — ref ${order.id}`);
    }

    /* ==========================================================
       BUY NOW
       ========================================================== */
    function buyListing(id) {
        const l = state.listings.find(x => x.id === id || x.id === state.selectedListingId);
        if (!l) { toast('⚠️ Listing not found'); return; }
        if (!l.price || Number(l.price) <= 0) { toast('⚠️ This listing has no price.'); return; }

        if (!payWithWallet(Number(l.price), `Bought ${l.name}`)) return;

        const order = {
            id: 'agri_order_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            type: 'agriculture-order',
            items: [{ listingId: l.id, name: l.name, price: Number(l.price), unit: l.unit, quantity: 1, subtotal: Number(l.price) }],
            subtotal: Number(l.price),
            tax: 0,
            total: Number(l.price),
            currency: CURRENCY,
            status: 'paid',
            method: 'wallet',
            placedAt: new Date().toISOString()
        };
        saveOrderLocal(order);
        closeListing();
        toast(`✅ Order confirmed — ref ${order.id}`);
    }

    /* ==========================================================
       PERMIT
       ========================================================== */
    function openPermit() {
        const dateInput = document.getElementById('permitRepDate');
        if (dateInput && !dateInput.value) dateInput.value = new Date().toISOString().slice(0, 10);
        const sellerDate = document.querySelector('[data-field="seller_date"]');
        if (sellerDate && !sellerDate.value) sellerDate.value = new Date().toISOString().slice(0, 10);
        openModal(CONFIG.permitModalId);
    }
    function closePermit() { closeModal(CONFIG.permitModalId); }

    function addPermitSellerRow() {
        const tbody = document.getElementById(CONFIG.permitSellerBodyId);
        if (!tbody) return;
        const rowCount = tbody.querySelectorAll('tr').length + 1;
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td class="agri-permit-sn">${rowCount}</td>
            <td><input type="text" data-field="seller_name" required /></td>
            <td><input type="text" data-field="seller_nrc" required /></td>
            <td><input type="tel" data-field="seller_phone" required /></td>
            <td><input type="text" data-field="animal_desc" required /></td>
            <td><input type="text" data-field="animal_brand" /></td>
            <td><input type="text" data-field="animal_colour" /></td>
            <td><input type="text" data-field="village" required /></td>
            <td><input type="text" data-field="district" required /></td>
            <td><input type="text" data-field="province" required /></td>
            <td class="agri-permit-code-cell"><span class="agri-permit-code-badge pending">Auto</span></td>
            <td>
                <input type="text" data-field="seller_sign" />
                <input type="date" data-field="seller_date" />
            </td>
        `;
        tbody.appendChild(tr);
        if (window.AgriPermit && typeof window.AgriPermit.refresh === 'function') window.AgriPermit.refresh();
    }

    function submitPermit(e) {
        e.preventDefault();
        const statusEl = document.getElementById(CONFIG.permitStatusId);
        const fromEl = document.getElementById('permitFrom');
        const toEl   = document.getElementById('permitTo');
        const repEl  = document.getElementById('permitRepName');

        if (!fromEl?.value.trim() || !toEl?.value.trim() || !repEl?.value.trim()) {
            showPermitStatus(statusEl, '❌ Please fill Origin, Destination and ZBS Rep Name.', 'error');
            return;
        }

        const firstRow = document.querySelector('#' + CONFIG.permitSellerBodyId + ' tr');
        const requiredFields = ['seller_name','seller_nrc','seller_phone','animal_desc','village','district','province'];
        for (const field of requiredFields) {
            const input = firstRow?.querySelector(`[data-field="${field}"]`);
            if (!input?.value.trim()) {
                showPermitStatus(statusEl, '❌ Please complete all required fields in the seller table.', 'error');
                return;
            }
        }

        const permitData = {
            id: 'permit_' + Date.now().toString(36),
            type: 'permit',
            createdAt: Date.now(),
            status: 'pending',
            from: fromEl.value.trim(),
            to: toEl.value.trim(),
            zbsRep: repEl.value.trim(),
            zbsRepDate: document.getElementById('permitRepDate')?.value || '',
            sellers: Array.from(document.querySelectorAll('#' + CONFIG.permitSellerBodyId + ' tr')).map(row => ({
                name:    row.querySelector('[data-field="seller_name"]')?.value || '',
                nrc:     row.querySelector('[data-field="seller_nrc"]')?.value || '',
                phone:   row.querySelector('[data-field="seller_phone"]')?.value || '',
                desc:    row.querySelector('[data-field="animal_desc"]')?.value || '',
                brand:   row.querySelector('[data-field="animal_brand"]')?.value || '',
                colour:  row.querySelector('[data-field="animal_colour"]')?.value || '',
                village: row.querySelector('[data-field="village"]')?.value || '',
                district:row.querySelector('[data-field="district"]')?.value || '',
                province:row.querySelector('[data-field="province"]')?.value || '',
                code:    row.dataset.animalCode || '',
                sign:    row.querySelector('[data-field="seller_sign"]')?.value || '',
                date:    row.querySelector('[data-field="seller_date"]')?.value || ''
            }))
        };

        try {
            const existing = JSON.parse(localStorage.getItem(PERMIT_KEY) || '[]');
            existing.unshift(permitData);
            localStorage.setItem(PERMIT_KEY, JSON.stringify(existing.slice(0, 200)));
        } catch (err) {}

        showPermitStatus(statusEl, '✅ Permit application submitted successfully! Our team will contact you within 24 hours.', 'success');

        setTimeout(() => {
            closePermit();
            const form = document.getElementById(CONFIG.permitFormId);
            if (form) form.reset();
            const st = document.getElementById(CONFIG.permitStatusId);
            if (st) st.setAttribute('hidden', '');
        }, 2200);
    }

    function showPermitStatus(el, msg, type) {
        if (!el) return;
        el.textContent = msg;
        el.className = 'agri-permit-status ' + type;
        el.hidden = false;
        el.removeAttribute('hidden');
    }

    /* ==========================================================
       AGRIPAY WALLET MODULE
       ========================================================== */
    const AgriPay = (function () {
        const ratesCache = {};

        function setStatus(msg, kind) {
            const el = document.getElementById('agriPayStatus');
            if (!el) return;
            if (!msg) {
                el.hidden = true;
                el.setAttribute('hidden', '');
                el.textContent = '';
                el.className = 'agri-pay-status';
                return;
            }
            el.textContent = msg;
            el.className = 'agri-pay-status ' + kind;
            el.hidden = false;
            el.removeAttribute('hidden');
        }

        function setType(type) {
            const hidden = document.getElementById('agriPayType');
            if (hidden) hidden.value = type;

            document.querySelectorAll('.agri-pay-type-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.payType === type);
            });

            const label = document.getElementById('agriPayProviderLabel');
            const submit = document.getElementById('agriPaySubmit');

            if (type === 'withdraw') {
                if (label)  label.innerHTML = '<i class="fas fa-mobile-alt"></i> Withdraw To';
                if (submit) submit.innerHTML = '<i class="fas fa-arrow-up"></i> Proceed to Withdraw';
            } else if (type === 'payment') {
                if (label)  label.innerHTML = '<i class="fas fa-credit-card"></i> Payment Method';
                if (submit) submit.innerHTML = '<i class="fas fa-lock"></i> Proceed to Pay';
            } else {
                if (label)  label.innerHTML = '<i class="fas fa-mobile-alt"></i> Deposit Via';
                if (submit) submit.innerHTML = '<i class="fas fa-lock"></i> Proceed to Deposit';
            }
        }

        async function convert() {
            const amtEl  = document.getElementById('agriPayAmount');
            const fromEl = document.getElementById('agriPayFromCurrency');
            const toEl   = document.getElementById('agriPayToCurrency');
            const outEl  = document.getElementById('agriPayConverted');
            const rateEl = document.getElementById('agriPayRate');
            if (!amtEl || !fromEl || !toEl || !outEl || !rateEl) return;

            const amount = parseFloat(amtEl.value);
            const from = fromEl.value;
            const to   = toEl.value;

            if (!amount || amount <= 0) {
                outEl.textContent = '';
                rateEl.textContent = '';
                return;
            }
            if (from === to) {
                outEl.textContent = `${amount.toFixed(2)} ${to}`;
                rateEl.textContent = '1:1 Exchange Rate';
                return;
            }

            outEl.textContent = 'Fetching rate...';
            rateEl.textContent = '';

            try {
                const now = Date.now();
                let data = ratesCache[from];
                if (!data || (now - data._ts) > RATE_CACHE_MS) {
                    const res = await fetch(`https://open.er-api.com/v6/latest/${from}`);
                    const json = await res.json();
                    if (json.result === 'success') {
                        json._ts = now;
                        ratesCache[from] = json;
                        data = json;
                    } else {
                        throw new Error('API error');
                    }
                }
                const rate = data.rates[to];
                if (rate === undefined) {
                    outEl.textContent = `Rate not available for ${to}.`;
                    return;
                }
                outEl.textContent = `${(amount * rate).toFixed(2)} ${to}`;
                rateEl.textContent = `1 ${from} = ${rate.toFixed(4)} ${to}`;
            } catch (err) {
                console.error('[AgriPay] convert error', err);
                outEl.textContent = 'Network error.';
                rateEl.textContent = 'Could not load rates.';
            }
        }

        function finalize(type, amount, provider, receipt) {
            if (type === 'deposit') {
                state.walletBalance += Number(amount) || 0;
                saveWallet();
            } else {
                if (state.walletBalance < amount) {
                    setStatus('❌ Insufficient wallet balance.', 'error');
                    return;
                }
                state.walletBalance -= Number(amount) || 0;
                saveWallet();
            }

            const ref = receipt?.reference || 'PAID';
            setStatus(`✅ ${type.charAt(0).toUpperCase() + type.slice(1)} successful — ref ${ref}`, 'success');
            toast(`💳 ${type} OK — ${money(amount)} (ref ${ref})`);

            setTimeout(() => {
                close();
                if (type === 'payment') closeCart();
            }, 1200);
        }

        function submit(e) {
            e.preventDefault();
            const type = document.getElementById('agriPayType')?.value || 'deposit';
            const amount = parseFloat(document.getElementById('agriPayAmount')?.value);
            const provider = document.getElementById('agriPayProvider')?.value;
            const toCurrency = document.getElementById('agriPayToCurrency')?.value || CURRENCY;

            if (!amount || amount <= 0) {
                setStatus('❌ Please enter a valid amount.', 'error');
                return;
            }
            if (!provider) {
                setStatus('❌ Please choose a payment provider.', 'error');
                return;
            }

            if (window.PaymentGateway && typeof window.PaymentGateway.pay === 'function') {
                window.PaymentGateway.pay({
                    hub: 'AgriPay · Agriculture Hub',
                    item: `${type} via ${provider.toUpperCase()}`,
                    amount: amount,
                    currency: toCurrency,
                    onSuccess: receipt => finalize(type, amount, provider, receipt),
                    onCancel: () => setStatus('Payment cancelled.', 'error')
                });
                return;
            }

            // Demo fallback
            finalize(type, amount, provider, {
                reference: 'LOCAL-' + Date.now().toString(36).toUpperCase()
            });
        }

        function open() {
            const balEl = document.getElementById(CONFIG.walletModalBalanceId);
            if (balEl) balEl.textContent = money(state.walletBalance);
            setStatus('', '');
            convert();
            openModal(CONFIG.walletModalId);
            setTimeout(() => {
                const amt = document.getElementById('agriPayAmount');
                if (amt) amt.focus();
            }, 200);
        }

        function close() { closeModal(CONFIG.walletModalId); }

        function bind() {
            document.querySelectorAll('.agri-pay-type-btn').forEach(btn => {
                btn.addEventListener('click', () => setType(btn.dataset.payType));
            });

            ['agriPayAmount', 'agriPayFromCurrency', 'agriPayToCurrency'].forEach(id => {
                const el = document.getElementById(id);
                if (el) {
                    el.addEventListener('input', convert);
                    el.addEventListener('change', convert);
                }
            });

            const form = document.getElementById('agriPayForm');
            if (form) form.addEventListener('submit', submit);
        }

        return { open, close, bind, setType, convert };
    })();

    /* ==========================================================
       EVENT BINDINGS
       ========================================================== */
    function bindEvents() {
        if (state.bound) return;
        state.bound = true;

        // Search
        const search = $('#' + CONFIG.searchInputId);
        const searchClear = $('#' + CONFIG.searchClearId);
        if (search) {
            search.addEventListener('input', e => {
                state.searchQuery = e.target.value;
                if (searchClear) searchClear.hidden = !e.target.value;
                renderGrid();
            });
        }
        if (searchClear) {
            searchClear.addEventListener('click', () => {
                if (search) search.value = '';
                state.searchQuery = '';
                searchClear.hidden = true;
                renderGrid();
            });
        }

        // Sort
        const sortSel = $('#' + CONFIG.sortFilterId);
        if (sortSel) {
            sortSel.addEventListener('change', e => {
                state.sortMode = e.target.value;
                renderGrid();
            });
        }

        // Post form
        const postForm = $('#' + CONFIG.postFormId);
        if (postForm) postForm.addEventListener('submit', submitPost);

        // Photo input
        const photoInput = $('#agriPostImagesInput');
        if (photoInput) photoInput.addEventListener('change', handlePhotoInput);
        const photoAddBtn = $('#agriPhotoAddBtn');
        if (photoAddBtn) photoAddBtn.addEventListener('click', () => { if (photoInput) photoInput.click(); });
        const photoClear = $('#agriPhotoClearBtn');
        if (photoClear) photoClear.addEventListener('click', () => { state.postPhotos = []; renderPostPhotos(); });
        const photoGrid = $('#agriPhotoGrid');
        if (photoGrid) {
            photoGrid.addEventListener('click', e => {
                const btn = e.target.closest('[data-remove-photo]');
                if (btn) {
                    const i = Number(btn.getAttribute('data-remove-photo'));
                    state.postPhotos.splice(i, 1);
                    renderPostPhotos();
                }
            });
        }

        const priceInput = $('#agriPostPrice');
        if (priceInput) {
            priceInput.addEventListener('input', () => {
                const p = parseFloat(priceInput.value) || 0;
                const prev = $('#agriPricePreview');
                if (prev) prev.textContent = money(p) + ' per unit';
            });
        }

        // Permit form
        const permitForm = document.getElementById(CONFIG.permitFormId);
        if (permitForm) permitForm.addEventListener('submit', submitPermit);
        const permitAddRow = document.getElementById(CONFIG.permitAddRowId);
        if (permitAddRow) permitAddRow.addEventListener('click', addPermitSellerRow);

        // Checkout
        const checkoutBtn = $('#agriCheckoutBtn');
        if (checkoutBtn) checkoutBtn.addEventListener('click', checkoutCart);

        // Backdrop clicks
        [
            'agricultureModal', 'agriPostModal', 'agriListingModal',
            'agriCartModal', 'agriItemModal', 'agriPermitModal',
            'agriWalletModal'
        ].forEach(id => {
            const m = document.getElementById(id);
            if (m) m.addEventListener('click', e => {
                if (e.target.id === id) {
                    if (id === 'agricultureModal') close();
                    else if (id === 'agriPostModal') closePost();
                    else if (id === 'agriListingModal') closeListing();
                    else if (id === 'agriCartModal') closeCart();
                    else if (id === 'agriItemModal') closeModal('agriItemModal');
                    else if (id === 'agriPermitModal') closePermit();
                    else if (id === 'agriWalletModal') AgriPay.close();
                }
            });
        });

        // Delegated actions
        document.addEventListener('click', e => {
            const el = e.target.closest('[data-action]');
            if (!el) return;
            const action = el.dataset.action;

            switch (action) {
                case 'agriFilterCategory': {
                    const cat = el.dataset.category;
                    state.filterCategory = (state.filterCategory === cat) ? '' : cat;
                    renderGrid();
                    renderStaticCategories();
                    break;
                }
                case 'agriCartQty': {
                    const id = el.dataset.id;
                    const delta = Number(el.dataset.delta);
                    const item = state.cart.find(i => i.id === id);
                    if (item) { item.qty = Math.max(1, item.qty + delta); saveCart(); renderCart(); }
                    break;
                }
                case 'agriCartRemove': {
                    const id = el.dataset.id;
                    state.cart = state.cart.filter(i => i.id !== id);
                    saveCart();
                    renderCart();
                    break;
                }
                case 'agriAddToCart': {
                    const id = el.dataset.id || state.selectedListingId;
                    const listing = state.listings.find(l => l.id === id);
                    if (listing) { addToCart(listing); closeListing(); }
                    break;
                }
                case 'agriBuyNow': {
                    const id = el.dataset.id || state.selectedListingId;
                    if (id) buyListing(id);
                    break;
                }
                case 'openAgricultureHub': open(); break;
                case 'closeAgricultureHub': close(); break;
                case 'openAgriPost': openPost(el.dataset.postType || 'user'); break;
                case 'closeAgriPost': closePost(); break;
                case 'openAgriListing': openListing(el.dataset.id); break;
                case 'closeAgriListing': closeListing(); break;
                case 'openAgricultureCart': openCart(); break;
                case 'closeAgricultureCart': closeCart(); break;
                case 'closeAgricultureItem': closeModal('agriItemModal'); break;
                case 'agriUseLocation': useLocation(); break;
                case 'agriFillPostGeo': fillPostGeo(); break;
                case 'openAgriPermit': openPermit(); break;
                case 'closeAgriPermit': closePermit(); break;
                case 'printAgriPermit': window.print(); break;
                case 'openWalletPayment': AgriPay.open(); break;
                case 'closeAgriWallet':   AgriPay.close(); break;
            }
        });

        // ESC
        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            if (document.getElementById('agriWalletModal')?.classList.contains('active')) { AgriPay.close(); return; }
            if (document.getElementById('agriPermitModal')?.classList.contains('active')) { closePermit(); return; }
            if (document.getElementById('agriListingModal')?.classList.contains('active')) { closeListing(); return; }
            if (document.getElementById('agriPostModal')?.classList.contains('active')) { closePost(); return; }
            if (document.getElementById('agriCartModal')?.classList.contains('active')) { closeCart(); return; }
            if (document.getElementById('agriItemModal')?.classList.contains('active')) { closeModal('agriItemModal'); return; }
            if (document.getElementById('agricultureModal')?.classList.contains('active')) { close(); return; }
        });

        console.log('[AgricultureHub] bindEvents complete');
    }

    /* ==========================================================
       PUBLIC API
       ========================================================== */
    window.AgricultureHub = {
        open, close,
        openPost, closePost,
        openListing, closeListing,
        openCart, closeCart,
        openPermit, closePermit,
        useLocation, fillPostGeo,
        buyListing,
        checkout: checkoutCart,
        addListing(listing) {
            state.listings.unshift(normalizeListing(Object.assign({
                id: 'agri_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                type: 'user',
                createdAt: Date.now()
            }, listing)));
            saveListingsLocal();
            renderGrid();
            renderStaticCategories();
        },
        getListings() { return state.listings.slice(); },
        getOrders() {
            try { return JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]'); }
            catch (e) { return []; }
        },
        getWalletBalance() { return state.walletBalance; },
        setWalletBalance(amount) { state.walletBalance = Number(amount) || 0; saveWallet(); },
        wallet: {
            open:  () => AgriPay.open(),
            close: () => AgriPay.close()
        },
        images: {
            categories: CAT_IMAGES,
            subcategories: SUBCATEGORY_IMAGES,
            resolve: getListingImage
        },
        init() {
            load();
            if (state.listings.length === 0) seedIfEmpty();
            bindEvents();
            AgriPay.bind();
            updateLocationText();
            updateCartBadge();
            updateWalletDisplays();
            renderGrid();
            renderStaticCategories();
            console.log('[AgricultureHub] Initialized with', state.listings.length, 'listings');
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => window.AgricultureHub.init());
    } else {
        window.AgricultureHub.init();
    }
})();
/* ================================================================
   PART B — CLEARANCE: Vet / EHO modal controller
   ================================================================ */
(function () {
    'use strict';

    var modal, openBtn, closeBtn, lastFocused;

    function openModal() {
        if (!modal) return;
        lastFocused = document.activeElement;
        modal.hidden = false;
        modal.classList.add('active');
        document.body.classList.add('vet-eho-modal-open');
        if (closeBtn) closeBtn.focus();
    }

    function closeModal() {
        if (!modal) return;
        modal.classList.remove('active');
        modal.hidden = true;
        document.body.classList.remove('vet-eho-modal-open');
        if (lastFocused && typeof lastFocused.focus === 'function') {
            lastFocused.focus();
        }
    }

    function onKeyDown(e) {
        if (!modal || modal.hidden) return;
        if (e.key === 'Escape' || e.key === 'Esc') {
            e.preventDefault();
            closeModal();
        }
    }

    function init() {
        modal = document.getElementById('vetEhoModal');
        openBtn = document.getElementById('showVetEhoBtn');
        closeBtn = document.getElementById('closeVetEhoModalBtn');

        if (!modal || !openBtn) {
            return;
        }

        modal.hidden = true;

        openBtn.addEventListener('click', openModal);
        if (closeBtn) closeBtn.addEventListener('click', closeModal);

        modal.addEventListener('click', function (e) {
            if (e.target === modal) closeModal();
        });

        document.addEventListener('keydown', onKeyDown);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();