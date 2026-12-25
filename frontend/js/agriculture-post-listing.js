// ================================================================
// ZEROTH BUSINESS SOLUTIONS — AGRICULTURE POST LISTING LOGIC
// ================================================================

(function () {
  "use strict";

  const zbsZambiaDistricts = {
    "Central": ["Chibombo", "Chisamba", "Chitambo", "Itezhi-Tezhi", "Kabwe", "Kapiri Mposhi", "Luano", "Mkushi", "Mumbwa", "Ngabwe", "Serenje", "Shibuyunji"],
    "Copperbelt": ["Chililabombwe", "Chingola", "Kalulushi", "Kitwe", "Luanshya", "Lufwanyama", "Masaiti", "Mpongwe", "Mufulira", "Ndola"],
    "Eastern": ["Chadiza", "Chasefu", "Chipata", "Kasenengwa", "Katete", "Lumezi", "Lundazi", "Mambwe", "Nyimba", "Petauke", "Sinda", "Vubwi"],
    "Luapula": ["Chembe", "Chiengi", "Chifunabuli", "Chipili", "Kawambwa", "Lunga", "Mansa", "Milenge", "Mwansabombwe", "Mwense", "Nchelenge", "Samfya"],
    "Lusaka": ["Chilanga", "Chongwe", "Kafue", "Luangwa", "Lusaka", "Rufunsa", "Shibuyunji"],
    "Muchinga": ["Chama", "Chinsali", "Isoka", "Kanchibiya", "Lavushimanda", "Mafinga", "Mpika", "Nakonde", "Shiwang'andu"],
    "North-Western": ["Chavuma", "Ikelenge", "Kabompo", "Kalumbila", "Kasempa", "Manyinga", "Mufumbwe", "Mushindamo", "Mwinilunga", "Solwezi", "Zambezi"],
    "Northern": ["Chilubi", "Kaputa", "Kasama", "Lunte", "Lupososhi", "Luwingu", "Mbala", "Mporokoso", "Mpulungu", "Mungwi", "Nsama", "Senga"],
    "Southern": ["Chikankata", "Choma", "Gwembe", "Kalomo", "Kazungula", "Livingstone", "Mazabuka", "Monze", "Namwala", "Pemba", "Siavonga", "Sinazongwe", "Zimba"],
    "Western": ["Kalabo", "Kaoma", "Limulunga", "Luampa", "Lukulu", "Mitete", "Mongu", "Mulobezi", "Mwandi", "Nalolo", "Nkeyema", "Senanga", "Sesheke", "Shangombo", "Sikongo", "Sioma"]
  };

  function getModal() {
    return document.getElementById("zbsAgriPostModal");
  }

  function applyModalMode(mode) {
    const isAdmin = mode === "admin";
    const badge = document.getElementById("zbsAgriPostBadge");
    const title = document.getElementById("zbsAgriPostTitle");
    const icon = document.getElementById("zbsAgriPostIcon");
    const adminGroup = document.getElementById("zbsAgriAdminKeyGroup");
    const adminKey = document.getElementById("zbsAgriAdminKey");

    if (badge) {
      badge.textContent = isAdmin ? "ADMIN" : "USER";
      badge.classList.toggle("admin", isAdmin);
    }
    if (title) title.textContent = isAdmin ? "Admin Post" : "Post Listing";
    if (icon) icon.className = isAdmin ? "fas fa-lock" : "fas fa-plus-circle";
    if (adminGroup) adminGroup.hidden = !isAdmin;
    if (adminKey) {
      adminKey.required = isAdmin;
      if (!isAdmin) adminKey.value = "";
    }
  }

  function openPostModal(mode = "user") {
    const modal = getModal();
    if (!modal) {
      console.warn("[ZBS] Post listing modal not found.");
      return;
    }
    applyModalMode(mode);
    modal.hidden = false;
    modal.style.zIndex = "2147483000";
    const first = modal.querySelector("select, input, textarea");
    if (first) setTimeout(() => first.focus(), 50);
  }

  function closePostModal() {
    const modal = getModal();
    if (modal) modal.hidden = true;
  }

  window.openZbsAgriPostModal = openPostModal;
  window.closeZbsAgriPostModal = closePostModal;

  // ------------------------------------------------------------------
  //  COMBINED POST BUTTON — capture phase delegation
  // ------------------------------------------------------------------
  document.addEventListener("click", function (e) {
    const combinedBtn = e.target.closest(
      '#combinedPostBtn, [data-action="openZbsAgriPost"], .zbs-agri-action-btn--combined'
    );
    if (combinedBtn) {
      e.preventDefault();
      e.stopPropagation();
      const mode = combinedBtn.getAttribute("data-mode") || "user";
      openPostModal(mode);
      return;
    }

    const closeTrigger = e.target.closest(
      '[data-action="closeZbsAgriPost"], .zbs-agri-close-btn'
    );
    if (closeTrigger) {
      e.preventDefault();
      closePostModal();
      return;
    }

    const modal = getModal();
    if (modal && e.target === modal) closePostModal();
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      const modal = getModal();
      if (modal && !modal.hidden) closePostModal();
    }
  });

  // ------------------------------------------------------------------
  //  FORM LOGIC
  // ------------------------------------------------------------------
  function initFormLogic() {
    const modal = getModal();
    if (!modal) return;

    const form = document.getElementById("zbsAgriPostForm");
    const provinceSelect = document.getElementById("zbsAgriPostRegion");
    const districtSelect = document.getElementById("zbsAgriPostDistrict");
    const cityInput = document.getElementById("zbsAgriPostCity");
    const latInput = document.getElementById("zbsAgriPostLat");
    const lngInput = document.getElementById("zbsAgriPostLng");
    const priceInput = document.getElementById("zbsAgriPostPrice");
    const unitSelect = document.getElementById("zbsAgriPostUnit");
    const pricePreview = document.getElementById("zbsAgriPricePreview");
    const geoBtn = document.getElementById("zbsAgriFillPostGeoBtn");
    const addBtn = document.getElementById("zbsAgriPhotoAddBtn");
    const fileInput = document.getElementById("zbsAgriPostImagesInput");
    const photoGrid = document.getElementById("zbsAgriPhotoGrid");
    const photoCount = document.getElementById("zbsAgriPhotoCount");
    const clearBtn = document.getElementById("zbsAgriPhotoClearBtn");
    const statusEl = document.getElementById("zbsAgriPostStatus");
    const locPreview = document.getElementById("zbsAgriLocationPreview");
    const latPreview = document.getElementById("zbsAgriLatPreview");
    const lngPreview = document.getElementById("zbsAgriLngPreview");
    const reversePreview = document.getElementById("zbsAgriReversePreview");

    if (!form) return;

    // Province → District cascade
    if (provinceSelect && districtSelect) {
      provinceSelect.addEventListener("change", () => {
        districtSelect.innerHTML = '<option value="">Select district</option>';
        const list = zbsZambiaDistricts[provinceSelect.value] || [];
        list.forEach(d => {
          const o = document.createElement("option");
          o.value = d;
          o.textContent = d;
          districtSelect.appendChild(o);
        });
      });
      districtSelect.addEventListener("change", () => {
        if (districtSelect.value && cityInput) cityInput.value = districtSelect.value;
      });
    }

    // Price preview
    function updatePrice() {
      const price = parseFloat(priceInput?.value) || 0;
      const unit = unitSelect?.value || "unit";
      if (pricePreview) pricePreview.textContent = `K${price.toFixed(2)} per ${unit}`;
    }
    priceInput?.addEventListener("input", updatePrice);
    unitSelect?.addEventListener("change", updatePrice);

    // ------------------------------------------------------------------
    //  UNIFIED GEOLOCATION — captures lat/lng, reverse geocodes,
    //  auto-fills province, district and city
    // ------------------------------------------------------------------
    geoBtn?.addEventListener("click", () => {
      if (!navigator.geolocation) {
        alert("Geolocation is not supported by your browser.");
        return;
      }
      geoBtn.disabled = true;
      geoBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Getting location...</span>';

      navigator.geolocation.getCurrentPosition(async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;

        // Store hidden coords
        if (latInput) latInput.value = lat.toFixed(6);
        if (lngInput) lngInput.value = lng.toFixed(6);

        // Show preview
        if (latPreview) latPreview.textContent = `Lat: ${lat.toFixed(6)}`;
        if (lngPreview) lngPreview.textContent = `Lng: ${lng.toFixed(6)}`;
        if (locPreview) locPreview.hidden = false;

        // Reverse geocode
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`
          );
          const data = await res.json();
          const addr = data.address || {};
          const state = (addr.state || "").replace(" Province", "").trim();

          if (provinceSelect && zbsZambiaDistricts[state]) {
            provinceSelect.value = state;
            provinceSelect.dispatchEvent(new Event("change"));
          }

          const city = addr.city || addr.town || addr.village || "";
          if (cityInput && city) cityInput.value = city;

          // Try to select matching district
          const district = addr.county || addr.suburb || "";
          if (districtSelect && district) {
            const options = Array.from(districtSelect.options);
            const match = options.find(o => o.value.toLowerCase() === district.toLowerCase());
            if (match) districtSelect.value = match.value;
          }

          // Human-readable address
          const parts = [addr.road, addr.suburb, city, addr.state, addr.country].filter(Boolean);
          if (reversePreview) reversePreview.textContent = parts.join(", ");
        } catch (err) {
          console.warn("Reverse geocode failed:", err);
          if (reversePreview) reversePreview.textContent = "Address could not be resolved.";
        }

        geoBtn.disabled = false;
        geoBtn.innerHTML = '<i class="fas fa-crosshairs"></i><span>Use My Current Location</span>';
      }, (err) => {
        alert("Unable to get location: " + err.message);
        geoBtn.disabled = false;
        geoBtn.innerHTML = '<i class="fas fa-crosshairs"></i><span>Use My Current Location</span>';
      }, { enableHighAccuracy: true, timeout: 10000 });
    });

    // Photo upload
    addBtn?.addEventListener("click", () => fileInput?.click());
    fileInput?.addEventListener("change", () => {
      Array.from(fileInput.files).forEach(file => {
        if (file.size > 5 * 1024 * 1024) return alert(`${file.name} > 5MB`);
        const r = new FileReader();
        r.onload = (e) => {
          const img = document.createElement("img");
          img.src = e.target.result;
          photoGrid?.appendChild(img);
          if (photoCount) photoCount.textContent = photoGrid.children.length;
        };
        r.readAsDataURL(file);
      });
      fileInput.value = "";
    });

    clearBtn?.addEventListener("click", () => {
      if (photoGrid) photoGrid.innerHTML = "";
      if (fileInput) fileInput.value = "";
      if (photoCount) photoCount.textContent = "0";
    });

    // Form submission
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!statusEl) return;
      statusEl.hidden = false;
      statusEl.className = "zbs-agri-post-status success";
      statusEl.textContent = "✅ Listing published successfully on Zeroth Business Solutions!";
      setTimeout(() => {
        statusEl.hidden = true;
        closePostModal();
      }, 1500);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initFormLogic);
  } else {
    initFormLogic();
  }
})();