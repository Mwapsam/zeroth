
/* ================================================================
   EDUCATION LIBRARY — with cover images
   ================================================================ */
(function () {
    'use strict';

    /* ---------- State ---------- */
    let eduCoverDataUrl = null;
    let eduCoverFile    = null;
    let libraryBooks    = [];
    let owned           = new Set();   // ids the signed-in user uploaded or bought
    let activeFilter    = 'all';

    const STORAGE_KEY = 'zbs_education_library_v3';   // read cache for offline display
    try {
        localStorage.removeItem('zbs_education_library_v2');
        localStorage.removeItem('zbs.edu.library.v2');
    } catch (e) { /* old local-only stores (held whole PDFs) */ }

    /* ---------- Utilities ---------- */
    function escapeHtml(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, (m) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[m]));
    }

    function fmtPrice(price) {
        const n = Number(price) || 0;
        if (n <= 0) return 'Free';
        return 'ZMW ' + n.toLocaleString('en-ZM', { minimumFractionDigits: 0 });
    }

    function eduStatus(msg, type = 'info') {
        const el = document.getElementById('eduUploadStatus');
        if (!el) return;
        if (!msg) { el.hidden = true; el.textContent = ''; return; }
        el.hidden = false;
        el.textContent = msg;
        el.dataset.type = type;
    }

    /* ---------- Persistence ---------- */
    function normalizeBook(b) {
        return {
            id: String(b.id || b._id),
            title: b.title || '',
            author: b.author || 'Unknown author',
            price: Number(b.price) || 0,
            category: b.category || 'general',
            coverImage: b.coverUrl ? window.API.fileUrl(b.coverUrl) : null,
            fileName: b.fileName || ((b.title || 'document') + '.pdf'),
            downloads: b.downloads || 0
        };
    }

    async function loadBooks() {
        try {
            const r = await window.API.education.library();
            libraryBooks = (r.items || []).map(normalizeBook);
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify(libraryBooks)); } catch (e) { /* cache only */ }
        } catch (err) {
            console.warn('[edu-library] backend unavailable, showing cached list:', err.message);
            try { libraryBooks = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch (e) { libraryBooks = []; }
        }
        owned = new Set();
        if (window.API.Auth.isLoggedIn()) {
            try {
                const mine = await window.API.education.myLibrary();
                (mine.uploaded || []).concat(mine.purchased || []).forEach(b => owned.add(String(b.id || b._id)));
            } catch (e) { /* not fatal */ }
        }
        renderLibrary();
    }

    /* ---------- Cover picker ---------- */
    function initCoverPicker() {
        const picker      = document.getElementById('eduCoverPicker');
        const input       = document.getElementById('eduCoverInput');
        const placeholder = document.getElementById('eduCoverPlaceholder');
        const preview     = document.getElementById('eduCoverPreview');
        const previewImg  = document.getElementById('eduCoverPreviewImg');
        const removeBtn   = document.getElementById('eduCoverRemove');

        if (!picker || picker.dataset.wired === '1') return;
        picker.dataset.wired = '1';

        picker.addEventListener('click', (e) => {
            if (e.target.closest('#eduCoverRemove')) return;
            input.click();
        });

        picker.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
        });
        picker.tabIndex = 0;
        picker.setAttribute('role', 'button');
        picker.setAttribute('aria-label', 'Add cover image');

        picker.addEventListener('dragover', (e) => {
            e.preventDefault();
            picker.style.borderColor = '#1f7a3d';
        });
        picker.addEventListener('dragleave', () => {
            picker.style.borderColor = '';
        });
        picker.addEventListener('drop', (e) => {
            e.preventDefault();
            picker.style.borderColor = '';
            const file = e.dataTransfer?.files?.[0];
            if (file) handleCoverFile(file);
        });

        input.addEventListener('change', () => {
            const file = input.files && input.files[0];
            if (file) handleCoverFile(file);
        });

        function handleCoverFile(file) {
            if (!file.type.startsWith('image/')) {
                eduStatus('Cover must be an image file', 'error');
                return;
            }
            if (file.size > 2 * 1024 * 1024) {
                eduStatus('Cover image must be under 2 MB', 'error');
                input.value = '';
                return;
            }
            if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
                eduStatus('Cover must be a JPG, PNG, WebP or GIF image', 'error');
                input.value = '';
                return;
            }
            eduCoverFile = file;
            const reader = new FileReader();
            reader.onload = (ev) => {
                eduCoverDataUrl = ev.target.result;
                previewImg.src = eduCoverDataUrl;
                placeholder.hidden = true;
                preview.hidden = false;
                eduStatus('');
            };
            reader.readAsDataURL(file);
        }

        removeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            eduCoverDataUrl = null;
            eduCoverFile = null;
            input.value = '';
            previewImg.src = '';
            preview.hidden = true;
            placeholder.hidden = false;
        });
    }

    function resetUploadForm() {
        eduCoverDataUrl = null;
        eduCoverFile = null;
        const map = {
            eduUploadTitle: '',
            eduUploadAuthor: '',
            eduUploadPrice: '0',
            eduUploadCategory: 'general',
            eduPdfSingleInput: '',
            eduCoverInput: ''
        };
        Object.keys(map).forEach((id) => {
            const el = document.getElementById(id);
            if (!el) return;
            if (el.type === 'file') el.value = '';
            else el.value = map[id];
        });
        const prev = document.getElementById('eduCoverPreview');
        const ph   = document.getElementById('eduCoverPlaceholder');
        if (prev) prev.hidden = true;
        if (ph)   ph.hidden = false;
        eduStatus('');
    }

    function openUploadForm() {
        const form = document.getElementById('eduUploadForm');
        if (!form) return;
        form.hidden = false;
        initCoverPicker();
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
        document.getElementById('eduUploadTitle')?.focus();
    }

    function closeUploadForm() {
        const form = document.getElementById('eduUploadForm');
        if (form) form.hidden = true;
        resetUploadForm();
    }

    /* ---------- Upload submit ---------- */
    async function submitUpload() {
        const title   = (document.getElementById('eduUploadTitle')?.value || '').trim();
        const author  = (document.getElementById('eduUploadAuthor')?.value || '').trim();
        const price   = parseFloat(document.getElementById('eduUploadPrice')?.value) || 0;
        const category= document.getElementById('eduUploadCategory')?.value || 'general';
        const pdfFile = document.getElementById('eduPdfSingleInput')?.files?.[0];

        if (!title)  return eduStatus('Title is required', 'error');
        if (!pdfFile) return eduStatus('Please select a PDF file', 'error');
        if (pdfFile.type !== 'application/pdf') return eduStatus('File must be a PDF', 'error');
        if (pdfFile.size > 50 * 1024 * 1024) return eduStatus('PDF must be under 50 MB', 'error');

        if (!window.API.requireLogin('🔒 Sign in to upload a book')) return;

        eduStatus('Uploading… 0%', 'info');
        const btn = document.getElementById('eduUploadSubmit');
        if (btn) btn.disabled = true;

        try {
            await window.API.education.uploadBook(
                { title, author: author || undefined, price, category },
                pdfFile,
                eduCoverFile || undefined,
                (pct) => eduStatus('Uploading… ' + pct + '%', 'info')
            );
            await loadBooks();
            eduStatus('Uploaded successfully ✔', 'success');
            setTimeout(() => { closeUploadForm(); }, 900);
        } catch (err) {
            console.error('[edu-library] Upload failed:', err);
            eduStatus(window.API.errorMessage(err, 'Upload failed — please try again'), 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    /* ---------- Render library card ---------- */
    function libraryCardHtml(book) {
        const initial = (book.title || '?').trim().charAt(0).toUpperCase() || '📘';
        const cover = book.coverImage
            ? `<div class="edu-lib-cover" style="background-image:url('${escapeHtml(book.coverImage)}')"></div>`
            : `<div class="edu-lib-cover edu-lib-cover--fallback">${escapeHtml(initial)}</div>`;

        const priceClass = book.price > 0 ? 'is-paid' : '';
        return `
            <div class="edu-lib-card" data-book-id="${escapeHtml(book.id)}" role="button" tabindex="0">
                ${cover}
                <div class="edu-lib-body">
                    <h4 class="edu-lib-title">${escapeHtml(book.title)}</h4>
                    <p class="edu-lib-author">${escapeHtml(book.author)}</p>
                    <div class="edu-lib-meta-row">
                        <span class="edu-lib-price ${priceClass}">${owned.has(book.id) && book.price > 0 ? 'Owned' : fmtPrice(book.price)}</span>
                        <span class="edu-lib-type">${escapeHtml(book.category || 'general')}</span>
                    </div>
                </div>
            </div>
        `;
    }

    function renderLibrary() {
        const grid  = document.getElementById('grid-library');
        const empty = document.getElementById('empty-library');
        const count = document.getElementById('countLibrary');
        if (!grid) return;

        const searchQ = (document.getElementById('eduSearchInput')?.value || '').trim().toLowerCase();

        let filtered = libraryBooks.slice();
        if (activeFilter === 'free') filtered = filtered.filter(b => !b.price || b.price <= 0);
        if (activeFilter === 'paid') filtered = filtered.filter(b => b.price > 0);
        if (searchQ) {
            filtered = filtered.filter(b =>
                (b.title  || '').toLowerCase().includes(searchQ) ||
                (b.author || '').toLowerCase().includes(searchQ) ||
                (b.category || '').toLowerCase().includes(searchQ)
            );
        }

        grid.innerHTML = filtered.map(libraryCardHtml).join('');

        if (empty) empty.hidden = filtered.length > 0;
        if (count) count.textContent = filtered.length;

        // wire click handlers
        grid.querySelectorAll('.edu-lib-card').forEach((card) => {
            card.addEventListener('click', () => openBookDetail(card.dataset.bookId));
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openBookDetail(card.dataset.bookId);
                }
            });
        });
    }

    /* ---------- Book detail (optional preview) ---------- */
    async function openBookDetail(bookId) {
        const book = libraryBooks.find(b => b.id === bookId);
        if (!book) return;

        if (book.price > 0 && !owned.has(book.id)) {
            if (!window.API.requireLogin('🔒 Sign in to buy this book')) return;
            if (!confirm(`Buy "${book.title}" for ${fmtPrice(book.price)}? It is paid from your wallet.`)) return;
            try {
                await window.API.education.purchase(book.id);
                owned.add(book.id);
                if (window.wallet && window.wallet.sync) window.wallet.sync();
                renderLibrary();
            } catch (err) {
                return eduStatus(window.API.errorMessage(err, 'Purchase failed'), 'error');
            }
        }
        try {
            eduStatus('Downloading…', 'info');
            await window.API.education.download(book.id, book.fileName);
            eduStatus('');
        } catch (err) {
            eduStatus(window.API.errorMessage(err, 'Download failed'), 'error');
        }
    }

    /* ---------- Bulk PDF download ---------- */
    async function downloadAllFreePdfs() {
        const free = libraryBooks.filter(b => !b.price || b.price <= 0);
        if (!free.length) {
            eduStatus('No free PDFs in the library', 'info');
            return;
        }
        for (const book of free) {
            try { await window.API.education.download(book.id, book.fileName); }
            catch (err) { eduStatus(window.API.errorMessage(err, 'Download failed: ' + book.title), 'error'); }
        }
    }

    /* ---------- Wiring ---------- */
    function wireEvents() {
        // filters
        document.querySelectorAll('.edu-lib-filter').forEach((btn) => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.edu-lib-filter').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                activeFilter = btn.dataset.filter || 'all';
                renderLibrary();
            });
        });

        // open/close upload form
        document.getElementById('eduUploadFormClose')?.addEventListener('click', closeUploadForm);
        document.getElementById('eduUploadCancel')?.addEventListener('click', closeUploadForm);
        document.getElementById('eduUploadSubmit')?.addEventListener('click', submitUpload);

        // download button
        document.querySelector('[data-action="eduDownloadAllPdfs"]')
            ?.addEventListener('click', downloadAllFreePdfs);

        // search re-filter
        document.getElementById('eduSearchInput')?.addEventListener('input', () => {
            const activePanel = document.querySelector('.edu-panel.active');
            if (activePanel && activePanel.dataset.panel === 'library') renderLibrary();
        });
    }

    /* ---------- Hook into delegated action system ---------- */
    // The main app uses data-action="eduOpenUploadForm" — bridge it here.
    document.addEventListener('click', (e) => {
        const el = e.target.closest('[data-action="eduOpenUploadForm"]');
        if (el) {
            e.preventDefault();
            // Make sure the Library tab is active
            document.querySelectorAll('.edu-tab').forEach(t => t.classList.remove('active'));
            document.querySelector('.edu-tab[data-tab="library"]')?.classList.add('active');
            document.querySelectorAll('.edu-panel').forEach(p => p.classList.remove('active'));
            document.getElementById('panel-library')?.classList.add('active');
            openUploadForm();
        }
    });

    /* ---------- Boot ---------- */
    function boot() {
        initCoverPicker();
        renderLibrary();
        wireEvents();
        loadBooks();
        window.addEventListener('zbs:login', loadBooks);
        window.addEventListener('zbs:logout', loadBooks);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    // Expose for other modules (e.g. if the modal opens later)
    window.ZBSEducationLibrary = {
        render: renderLibrary,
        refresh: loadBooks,
        openUploadForm,
        getBooks: () => libraryBooks.slice()
    };
})();
