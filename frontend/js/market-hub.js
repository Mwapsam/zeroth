/* ================================================================
   PALM@MARKET — MARKET HUB MODULE
   Self-contained IIFE. Exposes window.MarketHub / window.openMarketHub.
   Hooks into the existing ZBS payment gateway via window.ZbsPayment
   (or a graceful fallback if the gateway is not loaded).
   ================================================================ */
'use strict';

const MarketHub = (() => {

    /* ---------- Storage keys ---------- */
    const KEY      = 'zbs_market_hub';
    const USER_KEY = 'zbs_market_user';
    const CART_KEY = 'zbs_market_cart';

    /* ---------- Tiny helpers ---------- */
    const $  = (sel, ctx = document) => ctx.querySelector(sel);
    const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
    const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, c =>
        ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
    const money = (n) => 'ZMW ' + (Number(n) || 0).toFixed(2);
    const debounce = (fn, wait = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), wait); }; };

    function toast(msg) {
        if (typeof window.showToast === 'function') return window.showToast(msg);
        const el = $('#advert-hub-toast');           // reuse the platform toast if present
        if (el) {
            el.textContent = msg;
            el.className = 'advert-hub-toast show ok';
            clearTimeout(el._t);
            el._t = setTimeout(() => el.classList.remove('show'), 3200);
            return;
        }
        console.log('[MarketHub]', msg);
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

    /* ---------- State ---------- */
    const state = {
        userLocation: null,
        activeShop: null,
        filters: { q: '', category: '', radius: 10 },
        searchImage: null,           // Holds base64 of uploaded/captured search image
        deliveryType: 'pickup',
        authMode: 'login',
        uploadedDocs: {},
        productImages: [],
        shopImage: null,
        shopCover: null,
        pendingOrder: null,
        openModals: new Set()
    };

    const DELIVERY_OPTIONS = {
        pickup:        { label: '🏬 Pickup',          fee: 0  },
        home_delivery: { label: '🏠 Home Delivery',   fee: 15 },
        courier:       { label: '📦 Courier',         fee: 25 },
        ride:          { label: '🛵 Ride (Bike/Car)', fee: 40 }
    };

    /* ================================================================
       DATA LAYER
       ================================================================ */
    function loadDB() {
        try {
            const raw = localStorage.getItem(KEY);
            if (raw) return JSON.parse(raw);
        } catch { /* ignore */ }
        return { users: [], shops: [], products: [], orders: [] };
    }
    function saveDB(db) {
        try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* quota */ }
    }
    function getCurrentUser() {
        try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); }
        catch { return null; }
    }
    function setCurrentUser(u) {
        if (u) localStorage.setItem(USER_KEY, JSON.stringify(u));
        else   localStorage.removeItem(USER_KEY);
    }
    function getBuyerId() {
        const u = getCurrentUser();
        if (u && u.id) return u.id;
        let g = localStorage.getItem('zbs_market_guest');
        if (!g) {
            g = 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
            localStorage.setItem('zbs_market_guest', g);
        }
        return g;
    }

    /* ================================================================
       MODAL CONTROL
       ================================================================ */
    let _savedScrollY = 0;
    function lockBodyScroll() {
        if (state.openModals.size > 0) return;
        _savedScrollY = window.scrollY || 0;
        document.body.style.top = `-${_savedScrollY}px`;
        document.body.classList.add('market-modal-open');
    }
    function unlockBodyScroll() {
        if (state.openModals.size > 0) return;
        document.body.classList.remove('market-modal-open');
        document.body.style.top = '';
        if (_savedScrollY) { window.scrollTo(0, _savedScrollY); _savedScrollY = 0; }
    }
    function showModal(modal) {
        if (!modal) return;
        state.openModals.add(modal.id);
        modal.hidden = false;
        modal.removeAttribute('hidden');
        lockBodyScroll();
        requestAnimationFrame(() => modal.classList.add('active'));
    }
    function hideModal(modal) {
        if (!modal) return;
        modal.classList.remove('active');
        state.openModals.delete(modal.id);
        setTimeout(() => {
            if (!modal.classList.contains('active')) {
                modal.hidden = true;
                modal.setAttribute('hidden', '');
            }
            unlockBodyScroll();
        }, 200);
    }

    async function open() {
        const m = $('#marketModal');
        if (!m) return;
        showModal(m);
        renderAll();
    }
    function close() { hideModal($('#marketModal')); }

    /* ================================================================
       GEOLOCATION
       ================================================================ */
    function requestLocation() {
        if (!navigator.geolocation) return toast('❌ Geolocation not supported');
        const btn = $('#marketLocationBtn');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Locating...'; }
        navigator.geolocation.getCurrentPosition(
            pos => {
                state.userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                updateLocationText();
                renderShops();
                if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-crosshairs"></i> Update Location'; }
                toast('✅ Location set — showing nearby shops');
            },
            err => {
                toast('❌ Location denied: ' + err.message);
                if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-crosshairs"></i> Use My Location'; }
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
        );
    }
    function updateLocationText() {
        const el = $('#marketLocationText');
        if (!el) return;
        el.textContent = state.userLocation
            ? `Location set: ${state.userLocation.lat.toFixed(4)}, ${state.userLocation.lng.toFixed(4)}`
            : 'Location not set — Enable to find nearby shops';
    }

    /* ================================================================
       RENDER — SHOPS
       ================================================================ */
    function renderShops() {
        const grid = $('#marketShopsGrid'), empty = $('#marketShopsEmpty'), count = $('#marketShopsCount');
        if (!grid) return;
        const db = loadDB();
        
        const q = state.filters.q.toLowerCase();
        const cat = state.filters.category;
        const radius = Number(state.filters.radius);
        
        let shops = (db.shops || []).slice();

        if (cat) shops = shops.filter(s => s.category === cat);
        
        // Text Search
        if (q) {
            const productShopIds = (db.products || [])
                .filter(p => (p.name || '').toLowerCase().includes(q) ||
                             (p.barcode || '').toLowerCase().includes(q) ||
                             (p.category || '').toLowerCase().includes(q))
                .map(p => p.shopId);
            shops = shops.filter(s =>
                (s.name || '').toLowerCase().includes(q) ||
                (s.description || '').toLowerCase().includes(q) ||
                productShopIds.includes(s.id)
            );
        }

        // Visual Search (Simulated - filters by shops that have products with images)
        if (state.searchImage) {
            const imageProductShopIds = (db.products || [])
                .filter(p => p.image) // If searching by image, only show shops with actual product images
                .map(p => p.shopId);
            shops = shops.filter(s => imageProductShopIds.includes(s.id));
        }

        if (state.userLocation) {
            shops = shops.map(s => ({
                ...s,
                distanceKm: (s.lat && s.lng)
                    ? haversine(state.userLocation.lat, state.userLocation.lng, s.lat, s.lng)
                    : null,
                products: (db.products || []).filter(p => p.shopId === s.id)
            }))
            .filter(s => radius >= 500 || s.distanceKm == null || s.distanceKm <= radius)
            .sort((a, b) => {
                if (a.distanceKm == null && b.distanceKm == null) return 0;
                if (a.distanceKm == null) return 1;
                if (b.distanceKm == null) return -1;
                return a.distanceKm - b.distanceKm;
            });
        } else {
            shops = shops.map(s => ({
                ...s,
                products: (db.products || []).filter(p => p.shopId === s.id)
            }));
        }

        if (count) count.textContent = shops.length;
        if (shops.length === 0) { grid.innerHTML = ''; empty?.classList.add('show'); return; }
        empty?.classList.remove('show');

        grid.innerHTML = shops.map(shop => {
            const cover = shop.cover
                ? `<img src="${escapeHtml(shop.cover)}" alt="${escapeHtml(shop.name)} cover" loading="lazy" />`
                : `<div class="thumb-placeholder"><i class="fas fa-store"></i></div>`;
            const avatar = shop.image
                ? `<img src="${escapeHtml(shop.image)}" alt="${escapeHtml(shop.name)} keeper" loading="lazy" />`
                : `<i class="fas fa-user-tie"></i>`;
            return `
            <div class="market-shop-card" data-action="openMarketShop" data-shop-id="${shop.id}">
                <div class="market-shop-thumb">${cover}<div class="market-shop-avatar">${avatar}</div></div>
                <div class="market-shop-card-body">
                    <div class="market-shop-name">${escapeHtml(shop.name)}</div>
                    <div class="market-shop-meta">
                        <span class="market-shop-cat-badge">${escapeHtml(shop.category)}</span>
                        ${shop.distanceKm != null
                            ? `<span class="market-shop-distance"><i class="fas fa-location-arrow"></i> ${shop.distanceKm.toFixed(2)} km</span>`
                            : ''}
                    </div>
                    <div class="market-shop-products-count">
                        <i class="fas fa-box"></i> ${shop.products.length} product${shop.products.length !== 1 ? 's' : ''}
                    </div>
                    <div class="market-shop-actions">
                        <button class="market-btn market-btn-primary" data-action="openMarketShop" data-shop-id="${shop.id}">
                            <i class="fas fa-eye"></i> View Shop
                        </button>
                    </div>
                </div>
            </div>`;
        }).join('');
    }

    /* ================================================================
       SHOP DETAIL
       ================================================================ */
    function openShop(shopId) {
        const db = loadDB();
        const shop = (db.shops || []).find(s => s.id === shopId);
        if (!shop) return;
        state.activeShop = shopId;
        const modal = $('#marketShopModal');
        if (!modal) return;
        const user = getCurrentUser();
        const isOwner = !!user && shop.vendorId === user.id;

        $('#marketShopCategory').textContent = shop.category || 'Shop';
        $('#marketShopTitle').textContent = shop.name;

        const dist = (state.userLocation && shop.lat && shop.lng)
            ? `<i class="fas fa-location-arrow"></i> ${haversine(state.userLocation.lat, state.userLocation.lng, shop.lat, shop.lng).toFixed(2)} km away<br>`
            : '';
        const avatar = shop.image
            ? `<img src="${escapeHtml(shop.image)}" alt="${escapeHtml(shop.name)} keeper" />`
            : `<i class="fas fa-user-tie"></i>`;

        $('#marketShopInfo').innerHTML = `
            <div class="market-shop-info-avatar">${avatar}</div>
            <div class="market-shop-info-text">
                <div><strong>${escapeHtml(shop.name)}</strong></div>
                <div style="margin-top:4px;color:var(--mk-text-muted);">
                    ${dist}<i class="fas fa-map-marker-alt"></i> ${escapeHtml(shop.address)}<br>
                    ${shop.description ? `<i class="fas fa-info-circle"></i> ${escapeHtml(shop.description)}` : ''}
                </div>
            </div>`;

        renderShopProducts(shopId, db, isOwner);
        updateAddProductFromDetailButton(isOwner, shopId);
        showModal(modal);
    }
    function closeShop() { state.activeShop = null; hideModal($('#marketShopModal')); }

    function renderShopProducts(shopId, db, isOwner) {
        const products = (db.products || []).filter(p => p.shopId === shopId);
        const grid = $('#marketShopProducts'), empty = $('#marketShopProductsEmpty'), count = $('#marketShopProductsCount');
        if (!grid) return;
        if (count) count.textContent = products.length;
        if (products.length === 0) { grid.innerHTML = ''; empty?.removeAttribute('hidden'); empty?.classList.add('show'); return; }
        empty?.setAttribute('hidden', ''); empty?.classList.remove('show');
        grid.innerHTML = products.map(p => productCardHtml(p, isOwner)).join('');
    }

    function productCardHtml(p, isOwner) {
        const media = p.image
            ? `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy" />`
            : `<div class="media-placeholder"><i class="fas fa-box"></i></div>`;
        const stockBadge = p.stock <= 0
            ? `<span class="market-stock-badge out">Out of stock</span>`
            : `<span class="market-stock-badge">${p.stock}${p.unit ? ' ' + escapeHtml(p.unit) : ''}</span>`;
        return `
        <article class="market-product-card" data-product-id="${escapeHtml(p.id)}" data-shop-id="${escapeHtml(p.shopId)}">
            <div class="market-product-media">
                ${media}
                <span class="market-price-badge">${money(p.price)}</span>
                ${stockBadge}
                ${isOwner ? `<span class="market-owner-badge"><i class="fas fa-user-check"></i> Your product</span>` : ''}
            </div>
            <div class="market-product-body">
                <div class="market-product-name">${escapeHtml(p.name)}</div>
                ${p.category ? `<div class="market-product-cat">${escapeHtml(p.category)}</div>` : ''}
                ${p.unit ? `<div class="market-product-unit">per ${escapeHtml(p.unit)}</div>` : ''}
                <button class="market-add-to-cart-btn" type="button"
                        data-action="marketAddToCart" data-product-id="${escapeHtml(p.id)}"
                        ${p.stock <= 0 ? 'disabled' : ''}>
                    <i class="fas fa-cart-plus"></i> ${p.stock > 0 ? 'Add to Cart' : 'Out of Stock'}
                </button>
                ${isOwner ? `
                <div class="market-product-vendor-actions">
                    <button type="button" data-action="marketEditProduct" data-product-id="${escapeHtml(p.id)}">
                        <i class="fas fa-pen"></i> Edit
                    </button>
                    <button type="button" class="danger" data-action="marketDeleteProduct" data-product-id="${escapeHtml(p.id)}">
                        <i class="fas fa-trash"></i> Delete
                    </button>
                </div>` : ''}
            </div>
        </article>`;
    }

    function updateAddProductFromDetailButton(isOwner, shopId) {
        const addBtn = $('#marketShopModal [data-action="marketAddProductFromDetail"]');
        if (!addBtn) return;
        addBtn.hidden = !isOwner;
        if (isOwner) addBtn.dataset.shopId = shopId;
    }

    /* ================================================================
       PRODUCT EDIT / DELETE
       ================================================================ */
    function startEditProduct(productId) {
        const db = loadDB();
        const product = (db.products || []).find(p => p.id === productId);
        if (!product) return;
        const shop = (db.shops || []).find(s => s.id === product.shopId);
        const user = getCurrentUser();
        if (!user || !shop || shop.vendorId !== user.id) return toast('❌ You can only edit your own products.');

        const card = document.querySelector(`.market-product-card[data-product-id="${CSS.escape(productId)}"]`);
        if (!card) return;
        if (!card._originalHtml) card._originalHtml = card.innerHTML;

        const thumb = product.image
            ? `<img src="${escapeHtml(product.image)}" alt="Current image" />`
            : `<i class="fas fa-image"></i>`;

        card.innerHTML = `
        <form class="market-product-edit-form" novalidate data-product-id="${escapeHtml(product.id)}">
            <div class="market-edit-image-row">
                <div class="market-edit-image-thumb" id="epThumb">${thumb}</div>
                <button type="button" class="market-edit-image-btn" id="epChangeImage"><i class="fas fa-camera"></i> Change photo</button>
                <input type="file" id="epImageInput" accept="image/*" hidden />
            </div>
            <label><span class="market-hint">Product Name *</span><input type="text" name="name" value="${escapeHtml(product.name)}" required maxlength="120" /></label>
            <label><span class="market-hint">Category</span><input type="text" name="category" value="${escapeHtml(product.category || '')}" maxlength="80" /></label>
            <label><span class="market-hint">Price (ZMW) *</span><input type="number" name="price" value="${Number(product.price).toFixed(2)}" step="0.01" min="0" required /></label>
            <label><span class="market-hint">Stock *</span><input type="number" name="stock" value="${product.stock}" step="1" min="0" required /></label>
            <label><span class="market-hint">Unit</span><input type="text" name="unit" value="${escapeHtml(product.unit || '')}" maxlength="20" placeholder="kg / pc / box" /></label>
            <div class="market-form-actions">
                <button type="button" class="cancel-btn" data-action="marketCancelEditProduct" data-product-id="${escapeHtml(product.id)}">Cancel</button>
                <button type="submit" class="save-btn"><i class="fas fa-check"></i> Save</button>
            </div>
        </form>`;

        let newImage = product.image || '';
        const form = card.querySelector('form');
        const imgInput = card.querySelector('#epImageInput');
        card.querySelector('#epChangeImage').addEventListener('click', () => imgInput.click());
        imgInput.addEventListener('change', () => {
            const f = imgInput.files && imgInput.files[0];
            if (!f) return;
            if (f.size > 5 * 1024 * 1024) return toast('❌ File too large (max 5 MB)');
            const rd = new FileReader();
            rd.onload = () => {
                newImage = rd.result;
                card.querySelector('#epThumb').innerHTML = `<img src="${newImage}" alt="New image" />`;
            };
            rd.readAsDataURL(f);
        });
        form.querySelector('input[name="name"]').focus();

        form.addEventListener('submit', ev => {
            ev.preventDefault();
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const patch = {
                name:     String(fd.get('name') || '').trim(),
                category: String(fd.get('category') || '').trim(),
                price:    Math.max(0, parseFloat(fd.get('price')) || 0),
                stock:    Math.max(0, parseInt(fd.get('stock'), 10) || 0),
                unit:     String(fd.get('unit') || '').trim(),
                image:    newImage
            };
            Object.assign(product, patch);
            saveDB(db);
            toast('✅ Product updated');
            delete card._originalHtml;
            renderShopProducts(product.shopId, loadDB(), true);
            renderShops();
            renderVendorPanel();
        });
    }

    function cancelEditProduct(productId) {
        const card = document.querySelector(`.market-product-card[data-product-id="${CSS.escape(productId)}"]`);
        if (!card) return;
        if (card._originalHtml) { card.innerHTML = card._originalHtml; delete card._originalHtml; }
    }

    function deleteProduct(productId) {
        const db = loadDB();
        const idx = (db.products || []).findIndex(p => p.id === productId);
        if (idx === -1) return;
        const product = db.products[idx];
        const shop = (db.shops || []).find(s => s.id === product.shopId);
        const user = getCurrentUser();
        if (!user || !shop || shop.vendorId !== user.id) return toast('❌ You can only delete your own products.');
        if (!confirm(`Delete "${product.name}"? This cannot be undone.`)) return;
        db.products.splice(idx, 1);
        saveDB(db);
        toast('🗑️ Product deleted');
        renderShopProducts(product.shopId, loadDB(), true);
        renderShops();
        renderVendorPanel();
    }

    /* ================================================================
       CART
       ================================================================ */
    function getCart() { try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; } }
    function saveCart(cart) { localStorage.setItem(CART_KEY, JSON.stringify(cart)); updateCartBadge(); }

    function addToCart(productId) {
        const db = loadDB();
        const product = (db.products || []).find(p => p.id === productId);
        if (!product) return;
        const cart = getCart();
        const existing = cart.find(i => i.productId === productId);
        if (existing) {
            if (existing.quantity + 1 > product.stock) return toast('❌ Not enough stock');
            existing.quantity++;
        } else {
            cart.push({
                productId,
                shopId:       product.shopId,
                name:         product.name,
                price:        product.price,
                quantity:     1,
                unit:         product.unit || '',
                image:        product.image || '',
                deliveryCost: product.deliveryCost || 0
            });
        }
        saveCart(cart);
        toast(`✅ Added "${product.name}" to cart`);
    }
    function changeQty(productId, delta) {
        const cart = getCart();
        const item = cart.find(i => i.productId === productId);
        if (!item) return;
        item.quantity = Math.max(1, item.quantity + delta);
        saveCart(cart);
        renderCart();
    }
    function removeFromCart(productId) {
        saveCart(getCart().filter(i => i.productId !== productId));
        renderCart();
    }
    function clearCart() { saveCart([]); renderCart(); }
    function cartTotal() {
        const cart = getCart();
        const subtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
        const extraDelivery = cart.reduce((s, i) => s + (i.deliveryCost || 0), 0);
        const fee = (DELIVERY_OPTIONS[state.deliveryType]?.fee || 0) + extraDelivery;
        return { subtotal, fee, total: subtotal + fee };
    }
    function updateCartBadge() {
        const n = getCart().reduce((s, i) => s + i.quantity, 0);
        const el = $('#marketCartCount');
        if (el) el.textContent = n;
    }

    function renderCart() {
        const items = $('#marketCartItems'), empty = $('#marketCartEmpty'),
              checkout = $('#marketCheckoutSection'), clearBtn = $('#marketClearCartBtn');
        if (!items) return;
        const cart = getCart();
        if (cart.length === 0) {
            items.innerHTML = '';
            empty?.classList.add('show');
            checkout?.setAttribute('hidden', '');
            clearBtn?.setAttribute('hidden', '');
            return;
        }
        empty?.classList.remove('show');
        clearBtn?.removeAttribute('hidden');
        checkout?.removeAttribute('hidden');

        items.innerHTML = cart.map(item => {
            const img = item.image
                ? `<img class="market-cart-item-img" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" />`
                : `<div class="market-cart-item-img"><i class="fas fa-box"></i></div>`;
            return `
            <div class="market-cart-item">
                ${img}
                <div class="market-cart-item-info">
                    <span class="market-cart-item-name">${escapeHtml(item.name)}</span>
                    <span class="market-cart-item-price">${money(item.price)} × ${item.quantity} ${escapeHtml(item.unit || '')}</span>
                </div>
                <div class="market-cart-item-qty">
                    <button data-action="marketChangeQty" data-product-id="${item.productId}" data-delta="-1" aria-label="Decrease quantity">−</button>
                    <span>${item.quantity}</span>
                    <button data-action="marketChangeQty" data-product-id="${item.productId}" data-delta="1" aria-label="Increase quantity">+</button>
                </div>
                <div class="market-cart-item-total">${money(item.price * item.quantity)}</div>
                <button class="market-cart-item-remove" data-action="marketRemoveItem" data-product-id="${item.productId}" aria-label="Remove item">&times;</button>
            </div>`;
        }).join('');

        const deliveryOpts = $('#marketDeliveryOptions');
        if (deliveryOpts) {
            deliveryOpts.innerHTML = Object.entries(DELIVERY_OPTIONS).map(([id, opt]) => `
                <label class="market-delivery-option">
                    <span>${opt.label}</span>
                    <span>
                        <strong>${opt.fee === 0 ? 'Free' : money(opt.fee)}</strong>
                        <input type="radio" name="marketDelivery" value="${id}" ${id === state.deliveryType ? 'checked' : ''}>
                    </span>
                </label>`).join('');
            deliveryOpts.querySelectorAll('input[name="marketDelivery"]').forEach(r => {
                r.onchange = () => { state.deliveryType = r.value; renderCheckoutSummary(); };
            });
        }
        renderCheckoutSummary();
    }

    function renderCheckoutSummary() {
        const el = $('#marketCheckoutSummary');
        if (!el) return;
        const cart = getCart();
        if (cart.length === 0) { el.innerHTML = ''; return; }
        const { subtotal, fee, total } = cartTotal();
        el.innerHTML = `
            <h3><i class="fas fa-receipt"></i> Order Summary</h3>
            ${cart.map(i => `<div class="market-checkout-line"><span>${escapeHtml(i.name)} × ${i.quantity}</span><span>${money(i.price * i.quantity)}</span></div>`).join('')}
            <div class="market-checkout-line"><span>Subtotal</span><span>${money(subtotal)}</span></div>
            <div class="market-checkout-line"><span>Delivery (${DELIVERY_OPTIONS[state.deliveryType].label})</span><span>${money(fee)}</span></div>
            <div class="market-checkout-line total"><span>Total</span><span>${money(total)}</span></div>`;
    }

    /* ================================================================
       VENDOR AUTH
       ================================================================ */
    function openVendorAuth(mode = 'login') {
        const modal = $('#marketAuthModal');
        if (!modal) return;
        setAuthMode(mode);
        $('#marketAuthForm')?.reset();
        state.uploadedDocs = {};
        resetUploadPreviews();
        showModal(modal);
    }
    function closeVendorAuth() { hideModal($('#marketAuthModal')); }

    function setAuthMode(mode) {
        state.authMode = mode;
        const isRegister = mode === 'register';
        const title = $('#marketAuthTitle'), lf = $('#marketAuthLoginFields'),
              rf = $('#marketAuthRegisterFields'), st = $('#marketAuthSubmitText'),
              tg = $('#marketAuthToggle');
        if (title) title.textContent = isRegister ? 'Vendor Register' : 'Vendor Login';
        if (lf)    lf.hidden = isRegister;
        if (rf)    rf.hidden = !isRegister;
        if (st)    st.textContent = isRegister ? 'Register' : 'Login';
        if (tg)    tg.textContent = isRegister ? 'Already have an account? Login' : 'Need an account? Register';
    }

    /* ---------- UPLOAD ---------- */
    function bindUploadZone(zoneId, inputId, placeholderId, previewId, imgId, key, target) {
        const zone = $('#' + zoneId), input = $('#' + inputId),
              ph = $('#' + placeholderId), pv = $('#' + previewId), img = $('#' + imgId);
        if (!zone || !input) return;
        const pick = () => input.click();
        zone.addEventListener('click', pick);
        zone.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
        });
        input.addEventListener('change', () => {
            const f = input.files && input.files[0];
            if (!f) return;
            if (f.size > 5 * 1024 * 1024) { toast('❌ File too large (max 5 MB)'); return; }
            const rd = new FileReader();
            rd.onload = () => {
                if (img) img.src = rd.result;
                if (ph) ph.hidden = true;
                if (pv) pv.hidden = false;
                if (target === 'shopImage') state.shopImage = rd.result;
                else if (target === 'shopCover') state.shopCover = rd.result;
                else state.uploadedDocs[key] = { dataUrl: rd.result, name: f.name };
            };
            rd.readAsDataURL(f);
        });
        const rm = pv?.querySelector(`[data-remove="${key}"]`);
        if (rm) rm.addEventListener('click', e => {
            e.stopPropagation();
            input.value = '';
            if (img) img.removeAttribute('src');
            if (pv) pv.hidden = true;
            if (ph) ph.hidden = false;
            if (target === 'shopImage') state.shopImage = null;
            else if (target === 'shopCover') state.shopCover = null;
            else delete state.uploadedDocs[key];
        });
    }
    function initVendorUploads() {
        bindUploadZone('mvPassportZone','mvPassportInput','mvPassportPlaceholder','mvPassportPreview','mvPassportImg','passport');
        bindUploadZone('mvNrcZone','mvNrcInput','mvNrcPlaceholder','mvNrcPreview','mvNrcImg','nrc');
        bindUploadZone('mvLicenseZone','mvLicenseInput','mvLicensePlaceholder','mvLicensePreview','mvLicenseImg','license');
        bindUploadZone('mvSelfieZone','mvSelfieInput','mvSelfiePlaceholder','mvSelfiePreview','mvSelfieImg','selfie');
        bindUploadZone('shopImageDrop','shopImageInput','shopImagePlaceholder','shopImagePreview','shopImageImg','shopImage','shopImage');
        bindUploadZone('shopCoverDrop','shopCoverInput','shopCoverPlaceholder','shopCoverPreview','shopCoverImg','shopCover','shopCover');
    }
    function resetUploadPreviews() {
        ['passport','nrc','license','selfie'].forEach(k => {
            const cap = k.charAt(0).toUpperCase() + k.slice(1);
            const ph = $('#mv' + cap + 'Placeholder'), pv = $('#mv' + cap + 'Preview');
            if (ph) ph.hidden = false;
            if (pv) pv.hidden = true;
        });
        state.shopImage = null; state.shopCover = null;
        ['shopImage','shopCover'].forEach(k => {
            const cap = k.charAt(0).toUpperCase() + k.slice(1);
            const ph = $('#' + k + 'Placeholder'), pv = $('#' + k + 'Preview');
            if (ph) ph.hidden = false;
            if (pv) pv.hidden = true;
        });
    }

    function initProductImageUpload() {
        const drop = $('#mkImageDrop'), input = $('#mkImageInput'),
              ph = $('#mkImagePlaceholder'), grid = $('#mkImagePreviewGrid');
        if (!drop || !input) return;
        const renderPreviews = () => {
            const urls = state.productImages;
            if (!urls.length) { grid.hidden = true; ph.hidden = false; return; }
            ph.hidden = true; grid.hidden = false;
            grid.innerHTML = urls.map(u => `<img src="${u}" alt="Product image preview" />`).join('');
        };
        const pick = () => input.click();
        drop.addEventListener('click', pick);
        drop.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
        });
        input.addEventListener('change', () => {
            const files = Array.from(input.files || []).slice(0, 5);
            state.productImages = [];
            let loaded = 0;
            if (files.length === 0) return;
            files.forEach(f => {
                if (f.size > 5 * 1024 * 1024) { toast('❌ File too large (max 5 MB)'); return; }
                const rd = new FileReader();
                rd.onload = () => {
                    state.productImages.push(rd.result);
                    loaded++;
                    if (loaded === files.length) renderPreviews();
                };
                rd.readAsDataURL(f);
            });
        });
    }

    /* ---------- SUBMIT VENDOR AUTH ---------- */
    function submitVendorAuth(e) {
        e.preventDefault();
        const statusEl = $('#marketAuthStatus');
        const fail = (msg) => {
            if (statusEl) {
                statusEl.textContent = msg;
                statusEl.className = 'market-status err';
                statusEl.hidden = false;
            } else toast('❌ ' + msg);
        };

        if (state.authMode === 'login') {
            const email = $('#marketAuthEmail')?.value.trim().toLowerCase();
            const password = $('#marketAuthPassword')?.value;
            if (!email || !password) return fail('Fill in email and password');
            const db = loadDB();
            const user = (db.users || []).find(u => u.email === email && u.password === password);
            if (!user) return fail('Invalid credentials');
            setCurrentUser(user);
            toast(`✅ Welcome back, ${user.name}!`);
            closeVendorAuth();
            renderVendorPanel();
            return;
        }

        /* Register */
        const name     = $('#marketAuthName')?.value.trim();
        const email    = $('#marketAuthRegEmail')?.value.trim().toLowerCase();
        const password = $('#marketAuthRegPassword')?.value;
        const confirm  = $('#marketAuthConfirmPassword')?.value;
        const businessName    = $('#mvBusinessName')?.value.trim();
        const category        = $('#mvCategory')?.value;
        const businessAddress = $('#mvBusinessAddress')?.value.trim();
        const businessPhone   = $('#mvBusinessPhone')?.value.trim();
        const businessEmail   = $('#mvBusinessEmail')?.value.trim();
        const lat             = parseFloat($('#mvShopLat')?.value);
        const lng             = parseFloat($('#mvShopLng')?.value);
        const description     = $('#mvShopDesc')?.value.trim();
        const kinName  = $('#mvKinName')?.value.trim();
        const kinPhone = $('#mvKinPhone')?.value.trim();
        const kinAddr  = $('#mvKinAddress')?.value.trim();
        const kinRel   = $('#mvKinRelationship')?.value;
        const payoutMethod = $('#mvPayoutMethod')?.value;
        const payoutNumber = $('#mvPayoutNumber')?.value.trim();
        const commission   = Number($('#mvCommission')?.value) || 10;

        if (!name || !email || !password) return fail('Account credentials are required');
        if (password.length < 6)          return fail('Password must be at least 6 characters');
        if (password !== confirm)         return fail('Passwords do not match');
        if (!businessName || !category || !businessAddress || !businessPhone)
            return fail('Business information is required');
        if (!lat || !lng)                 return fail('Latitude and longitude are required');
        if (!kinName || !kinPhone || !kinAddr) return fail('Next of kin details are required');
        if (!payoutMethod || !payoutNumber)   return fail('Payout details are required');
        if (!state.uploadedDocs.passport || !state.uploadedDocs.nrc || !state.uploadedDocs.selfie)
            return fail('Passport, NRC and selfie with ID are mandatory');
        if (!$('#mvAgreeTerms')?.checked) return fail('You must accept the terms');

        const db = loadDB();
        db.users = db.users || [];
        if (db.users.find(u => u.email === email)) return fail('Email already registered');

        const user = {
            id: 'u_' + Date.now().toString(36),
            name, email, password, role: 'vendor',
            businessName, category, businessAddress, businessPhone, businessEmail,
            lat, lng, description,
            documents: { ...state.uploadedDocs },
            nextOfKin: { name: kinName, phone: kinPhone, address: kinAddr, relationship: kinRel },
            payout: { method: payoutMethod, number: payoutNumber },
            commission, verified: false, createdAt: Date.now()
        };
        db.users.push(user);

        const shop = {
            id: 'sh_' + Date.now().toString(36),
            vendorId: user.id,
            name: businessName, category,
            address: businessAddress, lat, lng, description,
            image: state.shopImage || '', cover: state.shopCover || '',
            createdAt: Date.now()
        };
        db.shops = db.shops || [];
        db.shops.push(shop);
        saveDB(db);
        setCurrentUser(user);

        toast(`✅ Welcome, ${businessName}!`);
        closeVendorAuth();
        renderVendorPanel();
        renderShops();
    }

    function logoutVendor() {
        setCurrentUser(null);
        toast('👋 Logged out');
        renderVendorPanel();
    }

    /* ================================================================
       VENDOR PANEL
       ================================================================ */
    function renderVendorPanel() {
        const auth = $('#marketVendorAuth'), dash = $('#marketVendorDashboard');
        const user = getCurrentUser();
        if (!user || user.role !== 'vendor') {
            auth?.removeAttribute('hidden');
            dash?.setAttribute('hidden', '');
            return;
        }
        auth?.setAttribute('hidden', '');
        dash?.removeAttribute('hidden');

        const nameEl = $('#marketVendorName');
        if (nameEl) nameEl.textContent = user.name || 'Vendor';

        const db = loadDB();
        const myShops = (db.shops || []).filter(s => s.vendorId === user.id);
        const productCard = $('#marketProductFormCard');
        if (myShops.length > 0) productCard?.removeAttribute('hidden');
        else                    productCard?.setAttribute('hidden', '');

        const shopSel = $('#marketProductShop');
        if (shopSel) {
            shopSel.innerHTML = '<option value="">Select Shop</option>' +
                myShops.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
        }
        renderMyShops(myShops, db);
    }

    function renderMyShops(myShops, db) {
        const el = $('#marketMyShops');
        if (!el) return;
        if (myShops.length === 0) {
            el.innerHTML = '<p style="text-align:center;color:var(--mk-text-muted);padding:14px;">No shops yet. Create your first shop above.</p>';
            return;
        }
        el.innerHTML = myShops.map(shop => {
            const products = (db.products || []).filter(p => p.shopId === shop.id);
            const avatar = shop.image
                ? `<img src="${escapeHtml(shop.image)}" alt="${escapeHtml(shop.name)}" />`
                : `<i class="fas fa-store"></i>`;
            return `
            <div class="market-my-shop">
                <div class="market-my-shop-info">
                    <div class="market-my-shop-avatar">${avatar}</div>
                    <div class="market-my-shop-text">
                        <span class="market-my-shop-name">${escapeHtml(shop.name)}</span>
                        <span class="market-my-shop-meta">${escapeHtml(shop.category)} · ${escapeHtml(shop.address)} · ${products.length} product${products.length !== 1 ? 's' : ''}</span>
                    </div>
                </div>
                <div class="market-my-shop-actions">
                    <button class="edit" data-action="marketEditShop" data-shop-id="${shop.id}"><i class="fas fa-pen"></i> Edit</button>
                    <button class="delete" data-action="marketDeleteShop" data-shop-id="${shop.id}"><i class="fas fa-trash"></i> Delete</button>
                </div>
            </div>`;
        }).join('');
    }

    function startEditShop(shopId) {
        const db = loadDB();
        const shop = (db.shops || []).find(s => s.id === shopId);
        const user = getCurrentUser();
        if (!user || !shop || shop.vendorId !== user.id) return toast('❌ You can only edit your own shops.');

        const formCard = $('#marketShopFormCard');
        if (!formCard) return;
        formCard.scrollIntoView({ block: 'start', behavior: 'smooth' });
        $('#marketShopName').value = shop.name || '';
        $('#marketShopFormCategory').value = shop.category || '';
        $('#marketShopAddress').value = shop.address || '';
        $('#marketShopLat').value = shop.lat != null ? shop.lat : '';
        $('#marketShopLng').value = shop.lng != null ? shop.lng : '';
        $('#marketShopDesc').value = shop.description || '';

        state.shopImage = shop.image || null;
        state.shopCover = shop.cover || null;
        const sp = $('#shopImagePlaceholder'), spv = $('#shopImagePreview'), si = $('#shopImageImg');
        if (shop.image) { si.src = shop.image; sp.hidden = true; spv.hidden = false; }
        else { sp.hidden = false; spv.hidden = true; }
        const cp = $('#shopCoverPlaceholder'), cpv = $('#shopCoverPreview'), ci = $('#shopCoverImg');
        if (shop.cover) { ci.src = shop.cover; cp.hidden = true; cpv.hidden = false; }
        else { cp.hidden = false; cpv.hidden = true; }

        const h3 = formCard.querySelector('h3');
        if (h3) h3.innerHTML = '<i class="fas fa-pen"></i> Edit Shop';
        const submitBtn = formCard.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.innerHTML = '<i class="fas fa-check"></i> Update Shop';
        formCard.dataset.editingShopId = shop.id;
    }

    function updateShop(e, shopId) {
        const db = loadDB();
        const shop = (db.shops || []).find(s => s.id === shopId);
        const user = getCurrentUser();
        if (!user || !shop || shop.vendorId !== user.id) return toast('❌ You can only edit your own shops.');
        const patch = {
            name:        $('#marketShopName').value.trim(),
            category:    $('#marketShopFormCategory').value,
            address:     $('#marketShopAddress').value.trim(),
            lat:         parseFloat($('#marketShopLat').value),
            lng:         parseFloat($('#marketShopLng').value),
            description: $('#marketShopDesc').value.trim(),
            image:       state.shopImage || '',
            cover:       state.shopCover || ''
        };
        if (!patch.name || !patch.category || !patch.address || !patch.lat || !patch.lng)
            return toast('❌ Please fill all required fields');
        Object.assign(shop, patch);
        saveDB(db);
        toast('✅ Shop updated');
        e.target.reset();
        state.shopImage = null; state.shopCover = null;
        const sp = $('#shopImagePlaceholder'), spv = $('#shopImagePreview');
        if (sp) sp.hidden = false; if (spv) spv.hidden = true;
        const cp = $('#shopCoverPlaceholder'), cpv = $('#shopCoverPreview');
        if (cp) cp.hidden = false; if (cpv) cpv.hidden = true;
        const formCard = $('#marketShopFormCard');
        const h3 = formCard.querySelector('h3');
        if (h3) h3.innerHTML = '<i class="fas fa-store"></i> Create a Shop';
        const submitBtn = formCard.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.innerHTML = '<i class="fas fa-plus"></i> Create Shop';
        delete formCard.dataset.editingShopId;
        renderVendorPanel();
        renderShops();
    }

    function createShop(e) {
        e.preventDefault();
        const user = getCurrentUser();
        if (!user || user.role !== 'vendor') return toast('❌ Login as vendor first');
        const shop = {
            id:          'sh_' + Date.now().toString(36),
            vendorId:    user.id,
            name:        $('#marketShopName').value.trim(),
            category:    $('#marketShopFormCategory').value,
            address:     $('#marketShopAddress').value.trim(),
            lat:         parseFloat($('#marketShopLat').value),
            lng:         parseFloat($('#marketShopLng').value),
            description: $('#marketShopDesc').value.trim(),
            image:       state.shopImage || '',
            cover:       state.shopCover || '',
            createdAt:   Date.now()
        };
        if (!shop.name || !shop.category || !shop.address || !shop.lat || !shop.lng)
            return toast('❌ Please fill all required fields');
        const submitBtn = e.target.querySelector('button[type="submit"]');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating…'; }
        const db = loadDB();
        db.shops = db.shops || [];
        db.shops.push(shop);
        saveDB(db);
        toast(`✅ Shop "${shop.name}" created!`);
        e.target.reset();
        state.shopImage = null; state.shopCover = null;
        const sp = $('#shopImagePlaceholder'), spv = $('#shopImagePreview');
        if (sp) sp.hidden = false; if (spv) spv.hidden = true;
        const cp = $('#shopCoverPlaceholder'), cpv = $('#shopCoverPreview');
        if (cp) cp.hidden = false; if (cpv) cpv.hidden = true;
        renderVendorPanel();
        renderShops();
        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = '<i class="fas fa-plus"></i> Create Shop'; }
    }

    function deleteShop(shopId) {
        const user = getCurrentUser();
        const db = loadDB();
        const shop = (db.shops || []).find(s => s.id === shopId);
        if (!user || !shop || shop.vendorId !== user.id) return toast('❌ You can only delete your own shops.');
        if (!confirm('Delete this shop and all its products?')) return;
        db.shops = (db.shops || []).filter(s => s.id !== shopId);
        db.products = (db.products || []).filter(p => p.shopId !== shopId);
        saveDB(db);
        toast('🗑️ Shop deleted');
        renderVendorPanel();
        renderShops();
    }

    function fillVendorGeo() {
        if (!navigator.geolocation) return toast('❌ Geolocation not supported');
        const btn = document.querySelector('[data-action="fillVendorGeo"]');
        const original = btn ? btn.innerHTML : null;
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Locating...'; }
        const restore = () => { if (btn && original !== null) { btn.disabled = false; btn.innerHTML = original; } };
        navigator.geolocation.getCurrentPosition(
            pos => {
                const lat = $('#marketShopLat') || $('#mvShopLat');
                const lng = $('#marketShopLng') || $('#mvShopLng');
                if (lat) lat.value = pos.coords.latitude.toFixed(6);
                if (lng) lng.value = pos.coords.longitude.toFixed(6);
                toast('✅ Location filled');
                restore();
            },
            err => { toast('❌ ' + err.message); restore(); },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
        );
    }

    /* ---------- CREATE PRODUCT ---------- */
    function createProduct(e) {
        e.preventDefault();
        const user = getCurrentUser();
        if (!user || user.role !== 'vendor') return toast('❌ Login as vendor first');
        const product = {
            id:        'p_' + Date.now().toString(36),
            shopId:    $('#marketProductShop').value,
            name:      $('#marketProductName').value.trim(),
            category:  $('#marketProductCategory').value.trim(),
            price:     parseFloat($('#mkProductPrice').value),
            stock:     parseInt($('#mkProductStock').value) || 0,
            unit:      $('#marketProductUnit').value.trim(),
            image:     state.productImages[0] || $('#mkImageUrl').value.trim() || '',
            createdAt: Date.now()
        };
        if (!product.shopId || !product.name || !(product.price >= 0) || product.stock < 0)
            return toast('❌ Fill all required fields');
        const submitBtn = e.target.querySelector('button[type="submit"]');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Adding…'; }
        const db = loadDB();
        db.products = db.products || [];
        db.products.push(product);
        saveDB(db);
        toast(`✅ Product "${product.name}" added!`);
        e.target.reset();
        state.productImages = [];
        const ph = $('#mkImagePlaceholder'), grid = $('#mkImagePreviewGrid');
        if (ph) ph.hidden = false;
        if (grid) grid.hidden = true;
        renderVendorPanel();
        if (state.activeShop === product.shopId) {
            const shop = (db.shops || []).find(s => s.id === product.shopId);
            const isOwner = !!shop && shop.vendorId === user.id;
            renderShopProducts(product.shopId, db, isOwner);
        }
        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = '<i class="fas fa-plus"></i> Add Product'; }
    }

    function addProductFromDetail(shopId) {
        const user = getCurrentUser();
        const db = loadDB();
        const shop = (db.shops || []).find(s => s.id === shopId);
        if (!user || !shop || shop.vendorId !== user.id)
            return toast('❌ You can only add products to your own shops.');
        closeShop();
        const vendorTab = document.querySelector('.market-tab[data-market-tab="vendor"]');
        if (vendorTab) vendorTab.click();
        setTimeout(() => {
            const productCard = $('#marketProductFormCard');
            if (productCard) productCard.removeAttribute('hidden');
            const shopSel = $('#marketProductShop');
            if (shopSel) shopSel.value = shopId;
            productCard?.scrollIntoView({ block: 'start', behavior: 'smooth' });
            setTimeout(() => $('#marketProductName')?.focus({ preventScroll: true }), 300);
        }, 50);
    }

    /* ================================================================
       PLACE ORDER (hooks into ZBS payment gateway)
       ================================================================ */
    function placeOrder() {
        const user = getCurrentUser();
        const cart = getCart();
        if (!user) return toast('❌ Please login first');
        if (cart.length === 0) return toast('❌ Cart is empty');

        const { subtotal, fee, total } = cartTotal();
        state.pendingOrder = {
            id: 'o_' + Date.now().toString(36),
            userId: getBuyerId(),
            items: cart.map(i => ({
                productId: i.productId,
                name: i.name,
                price: i.price,
                quantity: i.quantity,
                subtotal: i.price * i.quantity,
                image: i.image || ''
            })),
            subtotal,
            deliveryFee: fee,
            total,
            deliveryType: state.deliveryType,
            deliveryAddress: $('#marketDeliveryAddress')?.value.trim() || '',
            paymentMethod:   $('#marketPaymentMethod')?.value || 'cash',
            status: 'paid',
            createdAt: Date.now()
        };

        // Delegate to ZBS Payment Gateway if available, else complete directly.
        if (typeof window.openZbsPayment === 'function') {
            window.openZbsPayment({
                amount: total,
                reference: state.pendingOrder.id,
                description: `Palm@Market order ${state.pendingOrder.id}`,
                onSuccess: _commitOrder,
                onCancel:  () => { state.pendingOrder = null; toast('❌ Payment cancelled — order not placed.'); }
            });
        } else if (window.ZbsPayment && typeof window.ZbsPayment.open === 'function') {
            window.ZbsPayment.open({
                amount: total,
                reference: state.pendingOrder.id,
                onSuccess: _commitOrder,
                onCancel:  () => { state.pendingOrder = null; toast('❌ Payment cancelled — order not placed.'); }
            });
        } else {
            // Fallback — complete order immediately
            _commitOrder();
        }
    }

    function _commitOrder() {
        if (!state.pendingOrder) return;
        const db = loadDB();
        db.orders = db.orders || [];
        db.orders.push(state.pendingOrder);
        const cart = getCart();
        cart.forEach(item => {
            const p = (db.products || []).find(x => x.id === item.productId);
            if (p) p.stock = Math.max(0, p.stock - item.quantity);
        });
        saveDB(db);
        saveCart([]);
        toast(`✅ Order placed! Total ${money(state.pendingOrder.total)}`);
        state.pendingOrder = null;
        renderCart();
        renderOrders();
        renderShops();
    }

    function renderOrders() {
        const list = $('#marketOrdersList'), empty = $('#marketOrdersEmpty');
        if (!list) return;
        const db = loadDB();
        const buyerId = getBuyerId();
        const orders = (db.orders || []).filter(o => o.userId === buyerId);
        const count = $('#marketOrdersCount');
        if (count) count.textContent = orders.length;
        if (orders.length === 0) { list.innerHTML = ''; empty?.classList.add('show'); return; }
        empty?.classList.remove('show');
        list.innerHTML = orders.slice().reverse().map(o => `
            <div class="market-order-card">
                <div class="market-order-header">
                    <span>Order ${o.id}</span>
                    <span class="market-order-status ${o.status}">${o.status}</span>
                </div>
                <div class="market-order-items">
                    ${(o.items || []).map(i => `<div>${escapeHtml(i.name)} × ${i.quantity} — ${money(i.subtotal)}</div>`).join('')}
                </div>
                <div class="market-order-total">${money(o.total)}</div>
                <div style="font-size:.7rem;color:var(--mk-text-muted);">
                    <i class="fas fa-map-marker-alt"></i> ${escapeHtml(o.deliveryAddress || 'N/A')}
                    · <i class="fas fa-credit-card"></i> ${escapeHtml(o.paymentMethod)}
                </div>
            </div>`).join('');
    }

    /* ================================================================
       TABS + FILTERS + SEARCH BAR
       ================================================================ */
    function initTabs() {
        $$('.market-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                const target = tab.dataset.marketTab;
                $$('.market-tab').forEach(t => {
                    t.classList.remove('active');
                    t.setAttribute('aria-selected', 'false');
                });
                tab.classList.add('active');
                tab.setAttribute('aria-selected', 'true');
                $$('.market-panel').forEach(p =>
                    p.classList.toggle('active', p.dataset.panel === target)
                );
                const filters = $('#marketFilters');
                if (filters) filters.style.display = target === 'browse' ? 'flex' : 'none';
                const content = $('.market-content');
                if (content) content.scrollTop = 0;
                if (target === 'vendor') renderVendorPanel();
                if (target === 'orders') renderOrders();
                if (target === 'cart')   renderCart();
            });
        });
    }

    function initFilters() {
        $('#marketSearchInput')?.addEventListener('input', debounce(e => {
            state.filters.q = e.target.value;
            if (state.searchImage) state.searchImage = null; // Clear image if typing
            renderShops();
        }, 180));
        $('#marketCategoryFilter')?.addEventListener('change', e => {
            state.filters.category = e.target.value;
            renderShops();
        });
        $('#marketRadiusFilter')?.addEventListener('change', e => {
            state.filters.radius = Number(e.target.value);
            renderShops();
        });
    }

    function initSearchBarLogic() {
        const plusBtn = $('#marketPlusBtn');
        const addMenu = $('#marketAddMenu');
        
        // 1. Toggle Dropdown Menu
        plusBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            const isHidden = addMenu.hidden;
            addMenu.hidden = !isHidden;
            plusBtn.setAttribute('aria-expanded', isHidden);
        });

        // Close menu when clicking outside
        document.addEventListener('click', (e) => {
            if (addMenu && !addMenu.hidden && !plusBtn.contains(e.target) && !addMenu.contains(e.target)) {
                addMenu.hidden = true;
                plusBtn.setAttribute('aria-expanded', 'false');
            }
        });

        // 2. Handle File/Image/Camera Inputs
        const handleFileUpload = (file, type) => {
            if (!file) return;
            
            if (type === 'image' || type === 'camera') {
                const rd = new FileReader();
                rd.onload = () => {
                    state.searchImage = rd.result;
                    
                    const input = $('#marketSearchInput');
                    input.value = '';
                    input.placeholder = `🖼️ Searching by image...`;
                    
                    toast(`📸 Image loaded (${Math.round(file.size / 1024)} KB). Searching...`);
                    
                    state.filters.q = ''; // Clear text query
                    renderShops();
                    
                    setTimeout(() => {
                        input.placeholder = 'Type to search...';
                    }, 4000);
                };
                rd.readAsDataURL(file);
            } else {
                toast(`📄 File added: ${file.name}`);
                // Placeholder for actual file parsing logic
            }
        };

        // Bind Dropdown Menu Buttons
        $('#marketAddImagesBtn')?.addEventListener('click', () => {
            $('#marketImageUpload').click();
            addMenu.hidden = true;
            plusBtn.setAttribute('aria-expanded', 'false');
        });

        $('#marketAddFilesBtn')?.addEventListener('click', () => {
            $('#marketFileUpload').click();
            addMenu.hidden = true;
            plusBtn.setAttribute('aria-expanded', 'false');
        });

        // Bind Hidden Inputs
        $('#marketImageUpload')?.addEventListener('change', (e) => {
            handleFileUpload(e.target.files[0], 'image');
            e.target.value = ''; 
        });

        $('#marketFileUpload')?.addEventListener('change', (e) => {
            handleFileUpload(e.target.files[0], 'file');
            e.target.value = ''; 
        });

        $('#marketCameraCapture')?.addEventListener('change', (e) => {
            handleFileUpload(e.target.files[0], 'camera');
            e.target.value = ''; 
        });

        // 3. Bind Inner Icons
        $('#marketCameraBtn')?.addEventListener('click', () => {
            $('#marketCameraCapture').click();
        });

        $('#marketVoiceBtn')?.addEventListener('click', () => {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (!SpeechRecognition) {
                return toast('❌ Voice search not supported in this browser');
            }
            
            const recognition = new SpeechRecognition();
            recognition.lang = 'en-US';
            recognition.interimResults = false;
            
            recognition.onstart = () => {
                toast('🎤 Listening... Speak now.');
                $('#marketSearchInput').placeholder = "Listening...";
            };
            
            recognition.onresult = (event) => {
                const transcript = event.results[0][0].transcript;
                $('#marketSearchInput').value = transcript;
                state.filters.q = transcript;
                state.searchImage = null; // Clear image if voice is used
                renderShops();
                toast(`🔍 Searched for: "${transcript}"`);
            };
            
            recognition.onerror = (event) => {
                toast('❌ Voice error: ' + event.error);
            };
            
            recognition.onend = () => {
                $('#marketSearchInput').placeholder = "Type to search...";
            };
            
            recognition.start();
        });

        // 4. Text Search & Submit Button
        $('#marketSearchBtn')?.addEventListener('click', () => {
            state.filters.q = $('#marketSearchInput').value;
            state.searchImage = null; 
            renderShops();
        });

        $('#marketSearchInput')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                state.filters.q = e.target.value;
                state.searchImage = null;
                renderShops();
            }
        });
    }

    function initBackdropClose() {
        [
            { sel: '#marketModal',     close },
            { sel: '#marketShopModal', closeShop },
            { sel: '#marketAuthModal', closeVendorAuth }
        ].forEach(({ sel, close: closeFn }) => {
            const modal = $(sel);
            if (!modal) return;
            modal.addEventListener('mousedown', e => { modal._downTarget = e.target; });
            modal.addEventListener('click', e => {
                if (e.target === modal && modal._downTarget === modal) closeFn();
                modal._downTarget = null;
            });
        });
    }

    /* ================================================================
       INIT
       ================================================================ */
    function init() {
        if (!$('#marketModal')) return;   // not on this page
        initTabs();
        initFilters();
        initBackdropClose();
        initVendorUploads();
        initProductImageUpload();
        initSearchBarLogic();  // <-- New Search Logic

        $('#marketLocationBtn')?.addEventListener('click', requestLocation);
        $('#marketAuthForm')?.addEventListener('submit', submitVendorAuth);
        $('#marketAuthToggle')?.addEventListener('click', e => {
            e.preventDefault();
            setAuthMode(state.authMode === 'login' ? 'register' : 'login');
        });
        $('#marketShopForm')?.addEventListener('submit', e => {
            const editingId = $('#marketShopFormCard')?.dataset.editingShopId;
            if (editingId) updateShop(e, editingId);
            else createShop(e);
        });
        $('#marketProductForm')?.addEventListener('submit', createProduct);

        document.addEventListener('click', e => {
            const el = e.target.closest('[data-action]');
            if (!el) return;
            const action = el.dataset.action;
            switch (action) {
                case 'openMarketHub':   open(); break;
                case 'closeMarketHub':  close(); break;
                case 'openMarketShop':  openShop(el.dataset.shopId); break;
                case 'closeMarketShop': closeShop(); break;
                case 'marketAddToCart': addToCart(el.dataset.productId); break;
                case 'marketChangeQty': changeQty(el.dataset.productId, Number(el.dataset.delta)); break;
                case 'marketRemoveItem': removeFromCart(el.dataset.productId); break;
                case 'marketClearCart': clearCart(); break;
                case 'marketPlaceOrder': placeOrder(); break;
                case 'marketEditProduct': startEditProduct(el.dataset.productId); break;
                case 'marketCancelEditProduct': cancelEditProduct(el.dataset.productId); break;
                case 'marketDeleteProduct': deleteProduct(el.dataset.productId); break;
                case 'marketAddProductFromDetail': addProductFromDetail(el.dataset.shopId); break;
                case 'marketEditShop': startEditShop(el.dataset.shopId); break;
                case 'marketDeleteShop': deleteShop(el.dataset.shopId); break;
                case 'openMarketAuth': openVendorAuth(el.dataset.mode || 'login'); break;
                case 'closeMarketAuth': closeVendorAuth(); break;
                case 'marketVendorLogout': logoutVendor(); break;
                case 'fillVendorGeo': fillVendorGeo(); break;
                default: break;
            }
        });

        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            if ($('#marketAuthModal')?.classList.contains('active')) { closeVendorAuth(); return; }
            if ($('#marketShopModal')?.classList.contains('active')) { closeShop(); return; }
            if ($('#marketModal')?.classList.contains('active'))     { close(); return; }
        });
    }

    /* ---------- Public API ---------- */
    return {
        init,
        open,
        close,
        renderShops,
        openShop,
        getDB: loadDB
    };
})();

/* Auto-init */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => MarketHub.init());
} else {
    MarketHub.init();
}

window.MarketHub     = MarketHub;
window.openMarketHub = () => MarketHub.open();
window.closeMarketHub = () => MarketHub.close();