/* ============================================================
   ZBS Logo Story Modal
   ============================================================ */
(function initLogoStory() {
    const modal = document.getElementById('zbsLogoStoryModal');
    const btn   = document.getElementById('zbsLogoStoryBtn');
    if (!modal || !btn) return;

    let lastFocused = null;

    function openModal() {
        lastFocused = document.activeElement;
        modal.hidden = false;
        document.body.style.overflow = 'hidden';
        const closeBtn = modal.querySelector('.zbs-logo-close');
        closeBtn && closeBtn.focus();
    }

    function closeModal() {
        modal.hidden = true;
        document.body.style.overflow = '';
        if (lastFocused && typeof lastFocused.focus === 'function') {
            lastFocused.focus();
        }
        lastFocused = null;
    }

    btn.addEventListener('click', openModal);

    modal.addEventListener('click', (e) => {
        if (e.target.closest('[data-action="closeLogoStory"]')) {
            e.preventDefault();
            closeModal();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !modal.hidden) {
            e.preventDefault();
            closeModal();
        }
    });
})();