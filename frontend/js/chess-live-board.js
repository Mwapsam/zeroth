/* ================================================================
   Chess Live Board bridge
   Moves the rendered .chessboard into the full-screen modal
   ================================================================ */
(function () {
  const modal   = document.getElementById('chessLiveBoardModal');
  const hub     = document.getElementById('chessHubModal');
  const boardEl = document.getElementById('liveChessBoard');
  if (!modal || !boardEl) return;

  // The real .chessboard in the page — chessgame.js renders into it
  const original = () => document.querySelector('.chessboard');

  window.openLiveBoard = () => {
    if (hub) hub.hidden = true;
    modal.hidden = false;

    const src = original();
    if (!src) return;

    // Move (not clone) the board so the same drag listeners keep working
    boardEl.innerHTML = '';
    boardEl.appendChild(src);
  };

  window.closeLiveBoard = () => {
    modal.hidden = true;
    if (hub) hub.hidden = false;

    // Return the board to where it came from (the page)
    const src = original();
    if (src && src.parentElement !== document.body) {
      // Ensure it stays somewhere visible
      const host = document.getElementById('main-content') || document.body;
      host.appendChild(src);
    }
  };

  document.querySelectorAll('[data-action="openLiveBoard"]').forEach(btn =>
    btn.addEventListener('click', window.openLiveBoard));
  document.querySelectorAll('[data-action="closeLiveBoard"]').forEach(btn =>
    btn.addEventListener('click', window.closeLiveBoard));

  // Mirror the turn indicator
  const src = document.getElementById('playerturn');
  const dst = document.getElementById('livePlayerturn');
  if (src && dst && window.MutationObserver) {
    new MutationObserver(() => { dst.textContent = src.textContent; })
      .observe(src, { childList: true, characterData: true, subtree: true });
  }
})();