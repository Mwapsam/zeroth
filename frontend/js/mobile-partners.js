/* ==========================================================================
   ZEROTH BUSINESS SOLUTIONS — MOBILE PARTNER GRID (FIXED)
   File: js/mobile-partners.js
   ========================================================================== */

(function () {
  'use strict';

  var DESKTOP_CONTAINER_ID = 'partnerSlotsContainer';
  var MOBILE_GRID_ID       = 'partnersGridMobile';
  var SLOT_SELECTOR        = '.partner-slot:not(.partner-slot-mobile)';
  var FALLBACK_LOGO        = 'images/logo-zbsfltgheader.png';
  var REBUILD_DEBOUNCE_MS  = 120;

  var rebuildTimer = null;
  var observer     = null;

  function copyDataAttributes(source, target) {
    Array.prototype.forEach.call(source.attributes, function (attr) {
      if (attr.name.indexOf('data-') !== 0) return;
      if (attr.name === 'data-slot') return;
      if (target.hasAttribute(attr.name)) return;
      target.setAttribute(attr.name, attr.value);
    });
  }

  /** Locate the original desktop twin for a given data-slot code. */
  function findDesktopSlot(code) {
    if (!code) return null;
    var container = document.getElementById(DESKTOP_CONTAINER_ID);
    if (!container) return null;
    var safe = String(code).replace(/(["\\])/g, '\\$1');
    return container.querySelector(
      '.partner-slot:not(.partner-slot-mobile)[data-slot="' + safe + '"]'
    );
  }

  /**
   * Fire the desktop twin's handlers.
   * We dispatch multiple event types in case the original app
   * relies on pointer/touch events for mobile support.
   */
  function forwardToDesktop(cellEl) {
    var code = cellEl.getAttribute('data-slot');
    var desktop = findDesktopSlot(code);
    
    if (!desktop) {
      console.warn('ZBS Mobile Partners: Could not find desktop twin for', code);
      return;
    }

    // 1. Standard Click
    var clickEvt = new MouseEvent('click', {
      view: window,
      bubbles: true,
      cancelable: true
    });
    desktop.dispatchEvent(clickEvt);

    // 2. Pointer Events (for apps using pointerdown/pointerup)
    if (typeof PointerEvent !== 'undefined') {
      desktop.dispatchEvent(new PointerEvent('pointerdown', { view: window, bubbles: true, cancelable: true }));
      desktop.dispatchEvent(new PointerEvent('pointerup', { view: window, bubbles: true, cancelable: true }));
    }
  }

  function buildCellFromSlot(slot) {
    var code = slot.getAttribute('data-slot');
    if (!code) return null;

    var img   = slot.querySelector('.partner-logo-img');
    var src   = (img && img.getAttribute('src')) || FALLBACK_LOGO;
    var alt   = (img && img.getAttribute('alt')) || ('Partner ' + code);
    var label = slot.getAttribute('aria-label') || ('View details and services for partner ' + code);

    var cell = document.createElement('div');
    cell.className = 'partner-slot partner-slot-mobile';
    cell.setAttribute('data-slot', code);
    cell.setAttribute('role', 'button');
    cell.setAttribute('tabindex', '0');
    cell.setAttribute('aria-label', label);

    copyDataAttributes(slot, cell);

    var inner = document.createElement('div');
    inner.className = 'partner-slot-inner';

    var logo = document.createElement('img');
    logo.className = 'partner-logo-img';
    logo.src = src;
    logo.alt = alt;
    logo.loading = 'lazy';
    logo.decoding = 'async';
    logo.width = 64;
    logo.height = 64;

    var codeEl = document.createElement('span');
    codeEl.className = 'slot-code';
    codeEl.textContent = code;

    inner.appendChild(logo);
    inner.appendChild(codeEl);
    cell.appendChild(inner);

    /* ---- FIX: TAP HANDLER ---- */
    cell.addEventListener('click', function (e) {
      e.preventDefault();
      // We stop propagation so it doesn't trigger twice if the app uses 
      // event delegation on the document body.
      e.stopPropagation(); 
      
      console.log('ZBS Mobile Partners: Tapped', code);
      forwardToDesktop(cell);
    });

    return cell;
  }

  function buildMobilePartnerGrid() {
    var grid      = document.getElementById(MOBILE_GRID_ID);
    var container = document.getElementById(DESKTOP_CONTAINER_ID);
    if (!grid || !container) return;

    var slots = container.querySelectorAll(SLOT_SELECTOR);
    if (!slots.length) return;

    var frag  = document.createDocumentFragment();
    var built = 0;

    Array.prototype.forEach.call(slots, function (slot) {
      var cell = buildCellFromSlot(slot);
      if (cell) {
        frag.appendChild(cell);
        built += 1;
      }
    });

    grid.textContent = ''; 
    grid.appendChild(frag);

    try {
      grid.dispatchEvent(new CustomEvent('zbs:mobilePartnerGridReady', {
        bubbles: true,
        detail: { count: built }
      }));
    } catch (_) {}
  }

  function scheduleRebuild() {
    if (rebuildTimer) clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(buildMobilePartnerGrid, REBUILD_DEBOUNCE_MS);
  }

  function observeDesktopSlots() {
    var container = document.getElementById(DESKTOP_CONTAINER_ID);
    if (!container || observer) return;
    if (typeof MutationObserver === 'undefined') return;

    observer = new MutationObserver(scheduleRebuild);
    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-slot', 'src', 'alt']
    });
  }

  function boot() {
    buildMobilePartnerGrid();
    observeDesktopSlots();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.ZBS = window.ZBS || {};
  window.ZBS.refreshMobilePartnerGrid = buildMobilePartnerGrid;
})();