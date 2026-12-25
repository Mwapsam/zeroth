/* ============================================================
   Member Qualifications Modal
   Self-contained — no dependency on the main data-action switch.
   ============================================================ */
(function () {
    'use strict';

    const SPLIT = '·'; // delimiter used inside data-qual

    const modal   = document.getElementById('memberQualModal');
    if (!modal) return;

    const els = {
        avatar: modal.querySelector('#memberQualAvatar'),
        name:   modal.querySelector('#memberQualName'),
        role:   modal.querySelector('#memberQualRole'),
        bio:    modal.querySelector('#memberQualBio'),
        list:   modal.querySelector('#memberQualList'),
    };

    let lastFocused = null;

    function open(card) {
        lastFocused = card;

        const name = card.dataset.member || 'Team member';
        const role = card.dataset.role   || '';
        const bio  = card.dataset.bio    || '';
        const qual = card.dataset.qual   || '';
        const img  = card.querySelector('img');

        els.name.textContent = name;
        els.role.textContent = role;
        els.bio.textContent  = bio || 'No biography available.';
        els.avatar.src       = img ? img.src : 'images/logo-zbsfltgheader.png';
        els.avatar.alt       = name;

        // Split qualifications into list items
        const items = qual
            .split(SPLIT)
            .map(s => s.trim())
            .filter(Boolean);

        els.list.innerHTML = '';
        if (items.length === 0) {
            const li = document.createElement('li');
            li.textContent = 'Qualifications not yet listed.';
            els.list.appendChild(li);
        } else {
            items.forEach(text => {
                const li = document.createElement('li');
                li.textContent = text;
                els.list.appendChild(li);
            });
        }

        modal.hidden = false;
        document.body.style.overflow = 'hidden';
        modal.querySelector('.member-qual-close').focus();
    }

    function close() {
        modal.hidden = true;
        document.body.style.overflow = '';
        if (lastFocused && typeof lastFocused.focus === 'function') {
            lastFocused.focus();
        }
        lastFocused = null;
    }

    // Event delegation — survives any DOM re-render
    document.addEventListener('click', function (e) {
        // Open
        const card = e.target.closest('.clickable-card');
        if (card) {
            e.preventDefault();
            open(card);
            return;
        }
        // Close (any element with data-action="closeMemberQual" or overlay)
        if (e.target.closest('[data-action="closeMemberQual"]')) {
            e.preventDefault();
            close();
        }
    });

    // Keyboard: Enter/Space to open cards
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const card = e.target.closest('.clickable-card');
        if (card && document.activeElement === card) {
            e.preventDefault();
            open(card);
        }
    });

    // ESC closes
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !modal.hidden) {
            e.preventDefault();
            close();
        }
    });
})();