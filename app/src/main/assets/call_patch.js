(() => {
  if (window.top !== window || window.__rockyCallBackgroundReady) return;
  window.__rockyCallBackgroundReady = true;

  const STYLE_ID = 'rocky-call-bg-auto-style';
  const originalTiles = new Map();
  const originalContainers = new Map();
  let scanQueued = false;
  let activeInterval = 0;

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .rocky-call-bg-active {
      background-size: cover !important;
      background-position: center !important;
      background-repeat: no-repeat !important;
      border-radius: 18px !important;
      border: 1.5px solid rgba(50, 232, 117, 0.65) !important;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45), 0 0 14px rgba(25, 212, 90, 0.28) !important;
      overflow: hidden !important;
    }
    .rocky-call-bg-active video {
      opacity: 0 !important;
    }
    .rocky-call-vertical-list {
      display: flex !important;
      flex-direction: column !important;
      flex-wrap: nowrap !important;
      align-items: stretch !important;
      justify-content: flex-start !important;
      gap: 12px !important;
      padding: 12px 12px 115px 12px !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      width: 100% !important;
      height: 100% !important;
      max-height: 100vh !important;
      box-sizing: border-box !important;
    }
    .rocky-call-vertical-list > * {
      width: 100% !important;
      min-width: 100% !important;
      max-width: 100% !important;
      min-height: 185px !important;
      height: 195px !important;
      flex: 0 0 auto !important;
      position: relative !important;
      top: auto !important;
      left: auto !important;
      right: auto !important;
      bottom: auto !important;
      transform: none !important;
      margin: 0 !important;
      box-sizing: border-box !important;
    }
    .rocky-call-vertical-list > * .rocky-call-bg-active,
    .rocky-call-vertical-list > .rocky-call-bg-active {
      width: 100% !important;
      height: 100% !important;
      min-height: 185px !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 22 && r.height >= 22 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };

  const tileSize = (el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 24 && r.height >= 24;
  };

  function participantTile(media) {
    let node = media && media.parentElement;
    for (let i = 0; i < 14 && node && node !== document.body && node !== document.documentElement; i++, node = node.parentElement) {
      if (!tileSize(node)) continue;
      const r = node.getBoundingClientRect();
      const ratio = r.width / Math.max(1, r.height);
      if (ratio > 0.30 && ratio < 3.5) return node;
    }
    return null;
  }

  function mediaURL(el) {
    const candidates = [
      el.currentSrc,
      el.src,
      el.getAttribute('src'),
      el.getAttribute('data-src'),
      el.getAttribute('data-original'),
      el.getAttribute('poster')
    ];
    for (const raw of candidates) {
      const src = (raw || '').trim();
      if (!src) continue;
      if (/^(data:image\/svg|blob:)/i.test(src)) continue;
      if (/emoji|blank|placeholder|messenger_logo|favicon|static\.xx/i.test(src)) continue;
      if (/^(https?:|\/|data:image\/(jpeg|jpg|png|webp))/i.test(src)) return src;
    }
    return '';
  }

  function hasCallControls() {
    return !!document.querySelector(
      '[aria-label*="Leave call" i], [aria-label*="End call" i], ' +
      '[aria-label*="Mute" i], [aria-label*="Unmute" i], ' +
      '[aria-label*="Turn off camera" i], [aria-label*="Turn on camera" i], ' +
      '[aria-label*="কল শেষ" i], [aria-label*="কল ছাড়ুন" i], [aria-label*="মিউট" i]'
    );
  }

  function hasLiveCallVideo() {
    const videos = document.querySelectorAll('video');
    for (const v of videos) {
      if (!visible(v)) continue;
      if (v.srcObject) return true;
      if (v.autoplay && !v.controls) return true;
    }
    return false;
  }

  function callActive() {
    if (/\/(groupcall|videocall|call|rooms)\b/i.test(location.pathname + location.search)) {
      return true;
    }
    if (hasCallControls() || hasLiveCallVideo()) {
      return true;
    }
    const dialog = document.querySelector('[role="dialog"]');
    if (dialog) {
      const txt = (dialog.innerText || '').toLowerCase();
      if (/participants|people in call|leave call|end call|call controls|কলের সদস্য|waiting for others/.test(txt)) {
        return true;
      }
    }
    return false;
  }

  function saveOriginalTile(tile) {
    if (originalTiles.has(tile)) return;
    originalTiles.set(tile, {
      backgroundImage: tile.style.backgroundImage,
      backgroundSize: tile.style.backgroundSize,
      backgroundPosition: tile.style.backgroundPosition,
      backgroundRepeat: tile.style.backgroundRepeat,
      classHad: tile.classList.contains('rocky-call-bg-active')
    });
  }

  function saveOriginalContainer(el) {
    if (originalContainers.has(el)) return;
    originalContainers.set(el, {
      classHad: el.classList.contains('rocky-call-vertical-list')
    });
  }

  function applyVerticalLayout(tiles) {
    if (tiles.length < 2) return;

    const counts = new Map();
    for (const tile of tiles) {
      let p = tile.parentElement;
      for (let depth = 0; depth < 4 && p && p !== document.body && p !== document.documentElement; depth++, p = p.parentElement) {
        counts.set(p, (counts.get(p) || 0) + 1);
      }
    }

    let bestContainer = null;
    let bestScore = 0;

    for (const [container, count] of counts.entries()) {
      if (count < 2) continue;
      const containsCallBar = container.querySelector('[aria-label*="Leave call" i], [aria-label*="End call" i], [aria-label*="কল শেষ" i], [aria-label*="কল ছাড়ুন" i]');
      if (containsCallBar) continue;
      if (count > bestScore) {
        bestScore = count;
        bestContainer = container;
      }
    }

    if (!bestContainer && tiles[0].parentElement && tiles[0].parentElement.children.length >= 2) {
      const p = tiles[0].parentElement;
      if (!p.querySelector('[aria-label*="Leave call" i], [aria-label*="End call" i]')) {
        bestContainer = p;
      }
    }

    if (bestContainer && bestContainer.isConnected) {
      saveOriginalContainer(bestContainer);
      bestContainer.classList.add('rocky-call-vertical-list');
    }
  }

  function applyBackgrounds() {
    const bestByTile = new Map();

    for (const el of document.querySelectorAll('img, video[poster]')) {
      const url = mediaURL(el);
      if (!url) continue;
      const tile = participantTile(el);
      if (!tile) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 18 || r.height < 18) continue;
      const area = r.width * r.height;
      const prev = bestByTile.get(tile);
      if (!prev || area > prev.area) {
        bestByTile.set(tile, { url, area });
      }
    }

    for (const el of document.querySelectorAll('[style*="background-image"]')) {
      if (!tileSize(el) || bestByTile.has(el)) continue;
      const bg = getComputedStyle(el).backgroundImage;
      const m = bg.match(/url\(["']?(.*?)["']?\)/);
      if (m && m[1] && !/emoji|blank|placeholder|static\.xx/i.test(m[1])) {
        bestByTile.set(el, { url: m[1], area: 1 });
      }
    }

    const appliedTiles = [];
    for (const [tile, item] of bestByTile) {
      if (!tile.isConnected || !item.url) continue;
      saveOriginalTile(tile);
      tile.classList.add('rocky-call-bg-active');
      tile.style.backgroundImage = `url("${item.url.replace(/"/g, '%22')}")`;
      tile.style.backgroundSize = 'cover';
      tile.style.backgroundPosition = 'center';
      tile.style.backgroundRepeat = 'no-repeat';
      appliedTiles.push(tile);
    }

    applyVerticalLayout(appliedTiles);
  }

  function restoreBackgrounds() {
    for (const [tile, old] of originalTiles) {
      if (!tile || !tile.isConnected) continue;
      tile.style.backgroundImage = old.backgroundImage;
      tile.style.backgroundSize = old.backgroundSize;
      tile.style.backgroundPosition = old.backgroundPosition;
      tile.style.backgroundRepeat = old.backgroundRepeat;
      if (!old.classHad) tile.classList.remove('rocky-call-bg-active');
    }
    originalTiles.clear();

    for (const [container, old] of originalContainers) {
      if (!container || !container.isConnected) continue;
      if (!old.classHad) container.classList.remove('rocky-call-vertical-list');
    }
    originalContainers.clear();
  }

  function update() {
    const active = callActive();
    if (active) {
      applyBackgrounds();
      if (!activeInterval) {
        activeInterval = setInterval(() => {
          if (!callActive()) {
            clearInterval(activeInterval);
            activeInterval = 0;
            restoreBackgrounds();
            return;
          }
          applyBackgrounds();
        }, 900);
      }
    } else {
      if (activeInterval) {
        clearInterval(activeInterval);
        activeInterval = 0;
      }
      if (originalTiles.size > 0 || originalContainers.size > 0) {
        restoreBackgrounds();
      }
    }
  }

  function queueUpdate() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      update();
    });
  }

  const observer = new MutationObserver(queueUpdate);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'srcset', 'poster', 'class', 'style', 'aria-label']
  });
  window.addEventListener('resize', queueUpdate, { passive: true });
  update();
})();
