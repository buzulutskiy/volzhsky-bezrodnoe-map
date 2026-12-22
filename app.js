'use strict';

(async function () {
  const $ = id => document.getElementById(id);
  const canvas = $('view');
  const ctx = canvas.getContext('2d');
  const divider = $('divider');
  const badgeA = $('badgeA');
  const badgeB = $('badgeB');
  const scaleLabel = $('scaleLabel');
  const scaleLine = $('scaleLine');
  const gpsBtn = $('gpsBtn');
  const gpsPill = $('gpsPill');
  const gpsText = $('gpsText');
  const leftSelect = $('leftSelect');
  const rightSelect = $('rightSelect');
  const swapBtn = $('swap');
  const modeSplitBtn = $('modeSplit');
  const modeCurtainBtn = $('modeCurtain');
  const modeSingleBtn = $('modeSingle');
  const toggleMarksBtn = $('toggleMarks');
  const toggleOverlayBtn = $('toggleOverlay1942');
  const cardEl = $('card');
  const cardDot = $('cardDot');
  const cardTitle = $('cardTitle');
  const cardSrc = $('cardSrc');
  const cardDesc = $('cardDesc');
  const cardClose = $('cardClose');

  // =========================================================================
  // 1. EXACT WGS84 <-> ATLAS CALIBRATION (verified against Картинная галерея
  //    / Старая школа [ул. Сталинградская, 2] & Мельница Даммера [Советская, 2А])
  //    Grid: 2500 x 1668 -> lon [44.56..44.90], lat [48.72..48.87]
  //    Scale: X = 9.9756 m/unit, Y = 9.9995 m/unit (1:1.0024 isotropic!)
  //    Old School footprint: 21.6 m × 15.1 m centered at [1346.46, 964.52]
  //    Matches Yandex Maps & Esri WGS84 to ~2–3 m!
  // =========================================================================
  const ATLAS_W = 2500;
  const ATLAS_H = 1668;
  const LON0 = 44.56, LON1 = 44.90;
  const LAT0 = 48.72, LAT1 = 48.87;
  const REF_LAT = 48.783265;
  const M_PER_DEG_LAT = 111194.9266;
  const M_PER_DEG_LON = 111319.4908 * Math.cos(REF_LAT * Math.PI / 180);
  const M_PER_UNIT_X = ((LON1 - LON0) / ATLAS_W) * M_PER_DEG_LON; // 9.9756 m
  const M_PER_UNIT_Y = ((LAT1 - LAT0) / ATLAS_H) * M_PER_DEG_LAT; // 9.9995 m
  const M_PER_UNIT = (M_PER_UNIT_X + M_PER_UNIT_Y) / 2;           // 9.9875 m

  const SCHOOL_ATLAS = [1346.46, 964.52];
  const SCHOOL_LL = [48.783265, 44.743161];

  function lonLatToAtlas(lon, lat) {
    return [
      (lon - LON0) * ATLAS_W / (LON1 - LON0),
      (LAT1 - lat) * ATLAS_H / (LAT1 - LAT0),
    ];
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const r = Math.PI / 180;
    const dLat = (lat2 - lat1) * r;
    const dLon = (lon2 - lon1) * r;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  const CAT_COLOR = {
    landmark:   '#f0713b',
    settlement: '#4cc3e8',
    garden:     '#63cf74',
    infra:      '#f0c64d',
  };
  const PLACES = window.RKKA_PLACES || [];
  const OVERLAY = window.OVERLAY_1942 || null;

  const urlParams = new URLSearchParams(location.search);
  let showMarks = true;
  let showOverlay1942 = urlParams.get('overlay') === '1';
  let selectedPlace = null;
  let hoveredPlace = null;
  let hitTargets = [];

  const LAYERS = [
    { key: 'color-1942',    short: '02.10.1942 · Осень',     label: '02.10.1942 · Осень, Безродное (цвет)',   type: 'tiles',  dir: 'tiles/color-1942' },
    { key: 'color-1942-04', short: '23.04.1942 · Весна',     label: '23.04.1942 · Весна, половодье (цвет)',   type: 'tiles',  dir: 'tiles/color-1942-04' },
    { key: 'color-1943-06', short: '07.06.1943 · Лето',      label: '07.06.1943 · Лето, разлив (цвет)',       type: 'tiles',  dir: 'tiles/color-1943-06' },
    { key: 'color-1943-02', short: '08.02.1943 · Зима',      label: '08.02.1943 · Зима, снег и лёд (цвет)',   type: 'tiles',  dir: 'tiles/color-1943-02' },
    { key: 'bw-1942',       short: '02.10.1942 · Ч/Б',       label: '02.10.1942 · Осень (ч/б оригинал)',      type: 'tiles',  dir: 'tiles/bw-1942' },
    { key: 'bw-1943',       short: '07.06.1943 · Ч/Б',       label: '07.06.1943 · Лето (ч/б оригинал)',       type: 'tiles',  dir: 'tiles/bw-1943' },
    { key: 'modern-2025',   short: '2026 · Спутник',         label: '2026 · Современная карта (спутник)',     type: 'live',   fallback: 'maps/2025-sat.jpg' },
    { key: 'sat-2015',      short: '2015 · Спутник',         label: '2015 · Спутник (Landsat 8)',             type: 'image',  src: 'maps/2015-sat.jpg' },
    { key: 'sat-1986',      short: '1986 · Спутник',         label: '1986 · Спутник (Landsat 5)',             type: 'image',  src: 'maps/1986-sat.jpg' },
    { key: 'map-1963',      short: '1963 · Волжский',        label: '1963 · Волжский и пос. Рабочий',         type: 'image',  src: 'maps/1963-volzhsky.jpg' },
    { key: 'rkka-1937',     short: '1937 · РККА',            label: '1937 · Карта РККА',                      type: 'image',  src: 'maps/1937-rkka.jpg' },
    { key: 'ams-1943',      short: '1937–43 · РККА/AMS',     label: '1937–1943 · Топокарта по РККА',          type: 'image',  src: 'maps/1937-43-ams.jpg' },
    { key: 'plan-1951',     short: '1951–52 · План',         label: '1951–1952 · План Верхней Ахтубы',        type: 'affine', src: 'maps/1951-raw.jpg', meta: 'maps/1951-transform.json' },
    { key: 'map-1801',      short: '1801 · Безродное',       label: '1801 · План Безродного (рукописный)',    type: 'image',  src: 'maps/1801.jpg' },
  ];

  const byKey = k => LAYERS.find(l => l.key === k) || LAYERS[0];

  // Load manifests
  const preloaded = window.MAP_MANIFESTS || {};
  await Promise.all(LAYERS.map(async layer => {
    if (layer.type === 'tiles') {
      if (preloaded[layer.key]) {
        layer.set = new Set(preloaded[layer.key]);
      } else {
        try {
          const res = await fetch(layer.dir + '/manifest.json');
          layer.set = res.ok ? new Set(await res.json()) : new Set();
        } catch { layer.set = new Set(); }
      }
    } else if (layer.type === 'affine') {
      if (preloaded[layer.key]) {
        layer.affine = preloaded[layer.key];
      } else {
        try {
          const res = await fetch(layer.meta);
          if (res.ok) layer.affine = await res.json();
        } catch {}
      }
    }
  }));

  for (const sel of [leftSelect, rightSelect]) {
    for (const l of LAYERS) sel.append(new Option(l.label, l.key));
  }

  // Modes: 'split' (synchronized 2 halves with center reticle), 'curtain' (draggable slider), 'single'
  let viewMode = urlParams.get('mode') || 'split';
  if (!['split', 'curtain', 'single'].includes(viewMode)) viewMode = 'split';
  let leftLayer = byKey(urlParams.get('a') || 'color-1942');
  let rightLayer = byKey(urlParams.get('b') || 'modern-2025');
  leftSelect.value = leftLayer.key;
  rightSelect.value = rightLayer.key;

  // Start centered directly on Старая школа (Картинная галерея, Сталинградская, 2)
  const cam = { x: SCHOOL_ATLAS[0], y: SCHOOL_ATLAS[1], z: 5.5 };
  let splitFrac = 0.5;
  let W = innerWidth, H = innerHeight, DPR = Math.min(2, devicePixelRatio || 1);
  let rafId = 0;

  const imgCache = new Map();
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function requestDraw() {
    if (!rafId) rafId = requestAnimationFrame(draw);
  }

  function isPortraitSplit() {
    return viewMode === 'split' && H > W * 1.05;
  }

  function getPanes() {
    if (viewMode === 'split') {
      if (isPortraitSplit()) {
        const h1 = Math.floor(H / 2);
        return [
          { id: 'A', layer: leftLayer,  x: 0, y: 0,  w: W, h: h1,     cx: W / 2, cy: h1 / 2 },
          { id: 'B', layer: rightLayer, x: 0, y: h1, w: W, h: H - h1, cx: W / 2, cy: h1 + (H - h1) / 2 },
        ];
      }
      const w1 = Math.floor(W / 2);
      return [
        { id: 'A', layer: leftLayer,  x: 0,  y: 0, w: w1,     h: H, cx: w1 / 2,          cy: H / 2 },
        { id: 'B', layer: rightLayer, x: w1, y: 0, w: W - w1, h: H, cx: w1 + (W - w1) / 2, cy: H / 2 },
      ];
    }
    return [{ id: 'FULL', layer: leftLayer, x: 0, y: 0, w: W, h: H, cx: W / 2, cy: H / 2 }];
  }

  function paneAt(sx, sy) {
    const panes = getPanes();
    for (const p of panes) {
      if (sx >= p.x && sx <= p.x + p.w && sy >= p.y && sy <= p.y + p.h) return p;
    }
    return panes[0];
  }

  function screenToAtlasInPane(sx, sy, pane) {
    return [
      cam.x + (sx - pane.cx) / cam.z,
      cam.y + (sy - pane.cy) / cam.z,
    ];
  }

  function atlasToScreenInPane(ax, ay, pane) {
    return [
      (ax - cam.x) * cam.z + pane.cx,
      (ay - cam.y) * cam.z + pane.cy,
    ];
  }

  function grabImage(src) {
    if (!imgCache.has(src)) {
      const im = new Image();
      im.onload = requestDraw;
      im.onerror = () => { im.failed = true; };
      im.src = src;
      imgCache.set(src, im);
      if (imgCache.size > 260) imgCache.delete(imgCache.keys().next().value);
    }
    const im = imgCache.get(src);
    imgCache.delete(src);
    imgCache.set(src, im);
    return im.complete && im.naturalWidth ? im : null;
  }

  function drawTilesInRect(layer, axLo, axHi, ayLo, ayHi) {
    if (!layer.set || !layer.set.size) return;
    const lo = Math.max(0, axLo);
    const hi = Math.min(ATLAS_W, axHi);
    const top = Math.max(0, ayLo);
    const bottom = Math.min(ATLAS_H, ayHi);
    if (hi <= lo || bottom <= top) return;

    const targetZ = [0.5, 1, 2, 4, 8, 12, 16].find(z => z >= cam.z * DPR * 0.85) || 16;
    const levels = [0.5, 1, 2, 4, 8, 12, 16].filter(z => z <= targetZ);

    for (const z of levels) {
      const w = 512 / z;
      const i0 = Math.floor(lo / w), i1 = Math.floor(hi / w);
      const j0 = Math.floor(top / w), j1 = Math.floor(bottom / w);
      const pad = 0.4 / (cam.z * DPR);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const id = `${2 * z}_${i}_${j}`;
          if (!layer.set.has(id)) continue;
          const im = grabImage(`${layer.dir}/${id}.webp`);
          if (im) ctx.drawImage(im, i * w, j * w, w + pad, w + pad);
        }
      }
    }
  }

  function drawLayerInPane(layer, clipX, clipY, clipW, clipH, pane) {
    if (clipW <= 0 || clipH <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipX, clipY, clipW, clipH);
    ctx.clip();

    // Transform so (cam.x, cam.y) lands at (pane.cx, pane.cy)
    ctx.translate(pane.cx, pane.cy);
    ctx.scale(cam.z, cam.z);
    ctx.translate(-cam.x, -cam.y);

    ctx.beginPath();
    ctx.rect(0, 0, ATLAS_W, ATLAS_H);
    ctx.clip();

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (layer.type === 'live') {
      const fallback = grabImage(layer.fallback);
      if (window.detailMap) {
        const localFrom = clipX - pane.x;
        const localTo = localFrom + clipW;
        window.detailMap.paint(
          ctx,
          { x: cam.x, y: cam.y, z: cam.z, w: pane.w, h: pane.h, dpr: DPR, from: localFrom, to: localTo },
          fallback
        );
      } else if (fallback) {
        ctx.drawImage(fallback, 0, 0, ATLAS_W, ATLAS_H);
      }
    } else if (layer.type === 'tiles') {
      const axLo = cam.x + (clipX - pane.cx) / cam.z;
      const axHi = cam.x + (clipX + clipW - pane.cx) / cam.z;
      const ayLo = cam.y + (clipY - pane.cy) / cam.z;
      const ayHi = cam.y + (clipY + clipH - pane.cy) / cam.z;
      drawTilesInRect(layer, axLo, axHi, ayLo, ayHi);
    } else if (layer.type === 'affine') {
      ctx.fillStyle = '#ebe7dc';
      ctx.fillRect(0, 0, ATLAS_W, ATLAS_H);
      const im = grabImage(layer.src);
      if (im && layer.affine?.matrix) {
        ctx.transform(...layer.affine.matrix);
        ctx.drawImage(im, 0, 0);
      }
    } else {
      const im = grabImage(layer.src);
      if (im) ctx.drawImage(im, 0, 0, ATLAS_W, ATLAS_H);
    }
    ctx.restore();
  }

  function drawOverlay1942InPane(pane) {
    if (!showOverlay1942 || !OVERLAY) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(pane.x, pane.y, pane.w, pane.h);
    ctx.clip();

    ctx.translate(pane.cx, pane.cy);
    ctx.scale(cam.z, cam.z);
    ctx.translate(-cam.x, -cam.y);

    const px = 1 / cam.z;
    if (OVERLAY.sandbar?.length) {
      ctx.fillStyle = 'rgba(255, 232, 165, 0.14)';
      ctx.strokeStyle = 'rgba(255, 224, 130, 0.78)';
      ctx.lineWidth = 1.8 * px;
      ctx.setLineDash([7 * px, 5 * px]);
      for (const poly of OVERLAY.sandbar) {
        ctx.beginPath();
        poly.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    if (OVERLAY.baklushkaSpring?.length) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.68)';
      ctx.lineWidth = 1.4 * px;
      for (const poly of OVERLAY.baklushkaSpring) {
        ctx.beginPath();
        poly.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    if (OVERLAY.baklushka?.length) {
      ctx.fillStyle = 'rgba(0, 212, 255, 0.44)';
      ctx.strokeStyle = 'rgba(130, 246, 255, 0.96)';
      ctx.lineWidth = 2.2 * px;
      for (const poly of OVERLAY.baklushka) {
        ctx.beginPath();
        poly.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    if (OVERLAY.yards?.length) {
      ctx.fillStyle = 'rgba(255, 178, 58, 0.19)';
      ctx.strokeStyle = 'rgba(255, 198, 92, 0.48)';
      ctx.lineWidth = 0.9 * px;
      for (const [cx, cy, ang, w, d] of OVERLAY.yards) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillRect(-w / 2, -d / 2, w, d);
        if (cam.z >= 2.2) ctx.strokeRect(-w / 2, -d / 2, w, d);
        ctx.restore();
      }
    }
    if (OVERLAY.houses?.length) {
      ctx.fillStyle = 'rgba(255, 118, 22, 0.84)';
      ctx.strokeStyle = 'rgba(255, 240, 185, 0.92)';
      ctx.lineWidth = 1.0 * px;
      for (const [cx, cy, ang, w, d] of OVERLAY.houses) {
        const ww = Math.max(w, 0.75);
        const dd = Math.max(d, 0.75);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillRect(-ww / 2, -dd / 2, ww, dd);
        if (cam.z >= 1.8) ctx.strokeRect(-ww / 2, -dd / 2, ww, dd);
        ctx.restore();
      }
    }
    if (OVERLAY.bridge?.length === 2) {
      ctx.strokeStyle = 'rgba(255, 232, 64, 0.96)';
      ctx.lineWidth = 3.5 * px;
      ctx.beginPath();
      ctx.moveTo(OVERLAY.bridge[0][0], OVERLAY.bridge[0][1]);
      ctx.lineTo(OVERLAY.bridge[1][0], OVERLAY.bridge[1][1]);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMarkersInPane(pane) {
    if (!showMarks || !PLACES.length) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(pane.x, pane.y, pane.w, pane.h);
    ctx.clip();

    // Footprint polygons (Old School & Old Cemetery)
    for (const p of PLACES) {
      if (!p.poly) continue;
      if (p.id === 'school' && cam.z < 3.5) continue;
      if (p.id === 'cemetery' && cam.z < 1.8) continue;
      ctx.save();
      ctx.beginPath();
      p.poly.forEach(([ax, ay], i) => {
        const [sx, sy] = atlasToScreenInPane(ax, ay, pane);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = p.id === 'school' ? 'rgba(240, 113, 59, 0.16)' : 'rgba(240, 113, 59, 0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 226, 178, 0.92)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash(p.id === 'cemetery' ? [5, 4] : []);
      ctx.stroke();
      ctx.restore();
    }

    const placedBoxes = [];
    ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, Inter, sans-serif';

    const ordered = [...PLACES].sort((a, b) => {
      const sa = (a === selectedPlace ? 2 : a === hoveredPlace ? 1 : 0);
      const sb = (b === selectedPlace ? 2 : b === hoveredPlace ? 1 : 0);
      return sa - sb || a.minZ - b.minZ;
    });

    const bottomSafe = pane.y + pane.h - (pane.y + pane.h > H - 10 ? 78 : 10);

    for (const p of ordered) {
      const active = p === selectedPlace || p === hoveredPlace;
      if (!active && cam.z < p.minZ) continue;
      const [sx, sy] = atlasToScreenInPane(p.x, p.y, pane);
      if (sx < pane.x - 40 || sx > pane.x + pane.w + 40 || sy < pane.y - 30 || sy > pane.y + pane.h + 30) continue;

      const color = CAT_COLOR[p.cat] || '#fff';
      const r = active ? 6.2 : 4.4;

      ctx.beginPath();
      ctx.arc(sx, sy, r + 2.1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(12, 24, 21, 0.72)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = active ? 2 : 1.3;
      ctx.strokeStyle = '#fffdf7';
      ctx.stroke();

      hitTargets.push({ p, x1: sx - 13, y1: sy - 13, x2: sx + 13, y2: sy + 13 });

      const text = p.name;
      const tw = ctx.measureText(text).width;
      const bw = tw + 13;
      const bh = 20;
      let lx = sx - bw / 2;
      let ly = sy - r - bh - 5;
      if (ly < pane.y + 36) ly = sy + r + 6;
      lx = clamp(lx, pane.x + 6, pane.x + pane.w - bw - 6);

      const box = { x1: lx - 2, y1: ly - 2, x2: lx + bw + 2, y2: ly + bh + 2 };
      const collides = !active && placedBoxes.some(b =>
        !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
      );
      if (collides || ly + bh > bottomSafe) continue;

      placedBoxes.push(box);
      ctx.fillStyle = active ? 'rgba(17, 58, 49, 0.96)' : 'rgba(13, 28, 25, 0.82)';
      ctx.beginPath();
      ctx.roundRect(lx, ly, bw, bh, 6);
      ctx.fill();
      ctx.strokeStyle = active ? color : 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = active ? 1.5 : 1;
      ctx.stroke();

      ctx.fillStyle = '#fffdf6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, lx + bw / 2, ly + bh / 2 + 0.5);

      hitTargets.push({ p, x1: lx, y1: ly, x2: lx + bw, y2: ly + bh });
    }
    ctx.restore();
  }

  // Synchronized center crosshair / dot (точка посреди) in BOTH halves of split mode!
  function drawCenterReticle(pane) {
    const cx = pane.cx;
    const cy = pane.cy;
    ctx.save();
    // Subtle outer ring with dark contrast shadow
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 253, 245, 0.92)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 4 short precision ticks outside ring
    const drawTicks = (color, lw) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(cx - 21, cy); ctx.lineTo(cx - 11, cy);
      ctx.moveTo(cx + 11, cy); ctx.lineTo(cx + 21, cy);
      ctx.moveTo(cx, cy - 21); ctx.lineTo(cx, cy - 11);
      ctx.moveTo(cx, cy + 11); ctx.lineTo(cx, cy + 21);
      ctx.stroke();
    };
    drawTicks('rgba(0, 0, 0, 0.55)', 3);
    drawTicks('rgba(255, 253, 245, 0.92)', 1.4);

    // Center glowing point
    ctx.beginPath();
    ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // 2. LIVE YANDEX-STYLE GPS GEOLOCATION + ACCURACY RING + HEADING + FOLLOW
  // =========================================================================
  const gps = {
    active: false,
    locating: false,
    follow: false,
    watchId: null,
    lat: null,
    lon: null,
    ax: null,
    ay: null,
    accuracy: 15,
    heading: null,      // degrees clockwise from North
    compassHeading: null,
    speed: 0,
    distanceWalked: 0,
    lastStepLat: null,
    lastStepLon: null,
    inBounds: false,
    pulsePhase: 0,
    smoothAnim: null,
  };

  function setGpsPill(text, cls = '') {
    if (!text) {
      gpsPill.hidden = true;
      return;
    }
    gpsPill.className = cls;
    gpsText.textContent = text;
    gpsPill.hidden = false;
  }

  function updateGpsBtnUI() {
    gpsBtn.classList.toggle('locating', gps.locating);
    gpsBtn.classList.toggle('active', gps.active && !gps.follow);
    gpsBtn.classList.toggle('following', gps.active && gps.follow);
    gpsBtn.title = !gps.active
      ? 'Включить GPS и следить за мной'
      : gps.follow
        ? 'Слежение GPS активно (нажмите, чтобы выключить)'
        : 'Вернуться к моему местоположению';
  }

  function applyGpsPosition(lat, lon, accuracy, heading, speed, isSimulated = false) {
    const [rawAx, rawAy] = lonLatToAtlas(lon, lat);
    const inside = rawAx >= -40 && rawAx <= ATLAS_W + 40 && rawAy >= -40 && rawAy <= ATLAS_H + 40;
    const isFirstFix = gps.ax === null;

    // Accumulate real walked distance in meters (filter GPS drift when stationary)
    if (gps.lastStepLat !== null && accuracy <= 45) {
      const stepM = haversineMeters(gps.lastStepLat, gps.lastStepLon, lat, lon);
      if (stepM >= 2.2 && stepM < 200) {
        gps.distanceWalked += stepM;
        gps.lastStepLat = lat;
        gps.lastStepLon = lon;
      }
    } else if (gps.lastStepLat === null) {
      gps.lastStepLat = lat;
      gps.lastStepLon = lon;
    }

    // Light smoothing to suppress stationary GPS jitter while staying snappy while walking
    if (gps.ax === null || isSimulated) {
      gps.ax = rawAx;
      gps.ay = rawAy;
    } else {
      const jumpM = Math.hypot((rawAx - gps.ax) * M_PER_UNIT_X, (rawAy - gps.ay) * M_PER_UNIT_Y);
      const alpha = jumpM > 12 ? 0.72 : jumpM > 3 ? 0.48 : 0.25;
      gps.ax += (rawAx - gps.ax) * alpha;
      gps.ay += (rawAy - gps.ay) * alpha;
    }

    gps.lat = lat;
    gps.lon = lon;
    gps.accuracy = Math.max(2, accuracy || 10);
    if (typeof heading === 'number' && !Number.isNaN(heading) && (speed == null || speed > 0.5)) {
      gps.heading = heading;
    }
    gps.speed = speed || 0;
    gps.inBounds = inside;
    gps.locating = false;

    if (inside) {
      const accTxt = `±${Math.round(gps.accuracy)} м`;
      const walkTxt = gps.distanceWalked >= 5 ? ` · пройдено ${formatMeters(gps.distanceWalked)}` : '';
      const modeTxt = isSimulated ? 'GPS (тест)' : gps.follow ? 'GPS следит' : 'GPS';
      setGpsPill(`${modeTxt} · ${accTxt}${walkTxt}`);

      if (gps.follow) {
        cam.x = clamp(gps.ax, 0, ATLAS_W);
        cam.y = clamp(gps.ay, 0, ATLAS_H);
        if (isFirstFix && cam.z < 6.5) {
          cam.z = 7.5; // Crisp walking zoom (~1.3 m/px on screen)
        }
      }
    } else {
      const distToSchool = haversineMeters(lat, lon, SCHOOL_LL[0], SCHOOL_LL[1]);
      setGpsPill(`Вне карты · ${formatMeters(distToSchool)} до Картинной галереи`, 'warn');
      gps.follow = false;
    }

    updateGpsBtnUI();
    requestDraw();
  }

  function startCompass() {
    const onOrient = e => {
      if (typeof e.webkitCompassHeading === 'number') {
        gps.compassHeading = e.webkitCompassHeading;
        requestDraw();
      } else if (e.absolute && typeof e.alpha === 'number') {
        gps.compassHeading = (360 - e.alpha) % 360;
        requestDraw();
      }
    };
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(res => {
        if (res === 'granted') window.addEventListener('deviceorientation', onOrient, true);
      }).catch(() => {});
    } else if (typeof DeviceOrientationEvent !== 'undefined') {
      window.addEventListener('deviceorientationabsolute', onOrient, true);
      window.addEventListener('deviceorientation', onOrient, true);
    }
  }

  function startGps() {
    if (!('geolocation' in navigator)) {
      setGpsPill('Геолокация не поддерживается браузером', 'err');
      return;
    }
    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      setGpsPill('Для GPS на телефоне откройте сайт по HTTPS', 'err');
      return;
    }
    gps.active = true;
    gps.locating = true;
    gps.follow = true;
    setGpsPill('Определяю геолокацию…');
    updateGpsBtnUI();
    startCompass();

    gps.watchId = navigator.geolocation.watchPosition(
      pos => {
        const c = pos.coords;
        applyGpsPosition(c.latitude, c.longitude, c.accuracy, c.heading, c.speed, false);
      },
      err => {
        gps.locating = false;
        const msg = err.code === 1
          ? 'Доступ к геолокации запрещён в браузере'
          : err.code === 2
            ? 'Нет сигнала GPS — выйдите ближе к открытому небу'
            : 'Не удалось получить координаты GPS';
        setGpsPill(msg, 'err');
        gps.active = false;
        gps.follow = false;
        updateGpsBtnUI();
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );
  }

  function stopGps() {
    if (gps.watchId !== null) {
      navigator.geolocation.clearWatch(gps.watchId);
      gps.watchId = null;
    }
    gps.active = false;
    gps.locating = false;
    gps.follow = false;
    gps.ax = null;
    gps.ay = null;
    gps.distanceWalked = 0;
    gps.lastStepLat = null;
    gps.lastStepLon = null;
    setGpsPill('');
    updateGpsBtnUI();
    requestDraw();
  }

  gpsBtn.onclick = () => {
    if (!gps.active) {
      startGps();
    } else if (!gps.follow) {
      if (gps.inBounds && gps.ax !== null) {
        gps.follow = true;
        cam.x = clamp(gps.ax, 0, ATLAS_W);
        cam.y = clamp(gps.ay, 0, ATLAS_H);
        if (cam.z < 6.0) cam.z = 7.5;
        const accTxt = `±${Math.round(gps.accuracy)} м`;
        const walkTxt = gps.distanceWalked >= 5 ? ` · пройдено ${formatMeters(gps.distanceWalked)}` : '';
        setGpsPill(`GPS следит · ${accTxt}${walkTxt}`);
        updateGpsBtnUI();
        requestDraw();
      } else {
        stopGps();
      }
    } else {
      stopGps();
    }
  };

  function drawGpsInPane(pane) {
    if (!gps.active || gps.ax === null || !gps.inBounds) return;
    const [sx, sy] = atlasToScreenInPane(gps.ax, gps.ay, pane);
    if (sx < pane.x - 160 || sx > pane.x + pane.w + 160 || sy < pane.y - 160 || sy > pane.y + pane.h + 160) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(pane.x, pane.y, pane.w, pane.h);
    ctx.clip();

    // 1. Real-meter accuracy circle
    const accPx = clamp((gps.accuracy / M_PER_UNIT) * cam.z, 12, Math.min(pane.w, pane.h) * 0.42);
    ctx.beginPath();
    ctx.arc(sx, sy, accPx, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(37, 99, 235, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.42)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // 2. Compass / walking heading beam (Yandex-style cone)
    const dir = gps.heading ?? gps.compassHeading;
    if (typeof dir === 'number' && !Number.isNaN(dir)) {
      const rad = (dir - 90) * Math.PI / 180;
      const spread = 28 * Math.PI / 180;
      const rCone = 36;
      const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, rCone);
      grad.addColorStop(0, 'rgba(37, 99, 235, 0.55)');
      grad.addColorStop(1, 'rgba(37, 99, 235, 0)');
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.arc(sx, sy, rCone, rad - spread, rad + spread);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // 3. Soft outer white shadow + Yandex blue dot
    ctx.beginPath();
    ctx.arc(sx, sy, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(sx, sy, 8.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(sx, sy, 5.8, 0, Math.PI * 2);
    ctx.fillStyle = '#2563eb';
    ctx.fill();

    ctx.restore();
  }

  // Metric scale bar calibrated from M_PER_UNIT (9.9875 m / atlas unit)
  function formatMeters(m) {
    if (m >= 1000) return `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} км`;
    return `${Math.round(m)} м`;
  }

  function updateScaleBar() {
    const metersPerPx = M_PER_UNIT / cam.z;
    const targetMeters = metersPerPx * 82;
    const steps = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    let best = steps[steps.length - 1];
    for (const s of steps) {
      if (s >= targetMeters * 0.65) { best = s; break; }
    }
    const px = Math.max(28, Math.round(best / metersPerPx));
    scaleLine.style.width = px + 'px';
    scaleLabel.textContent = formatMeters(best);
  }

  function updateBadges(panes) {
    if (viewMode === 'split') {
      const [pA, pB] = panes;
      badgeA.hidden = false;
      badgeB.hidden = false;
      badgeA.textContent = leftLayer.short || leftLayer.label;
      badgeB.textContent = rightLayer.short || rightLayer.label;
      badgeA.style.left = (pA.x + 12) + 'px';
      badgeA.style.top = (pA.y + 12) + 'px';
      badgeB.style.left = (pB.x + 12) + 'px';
      badgeB.style.top = (pB.y + 12) + 'px';
    } else if (viewMode === 'curtain') {
      badgeA.hidden = false;
      badgeB.hidden = false;
      badgeA.textContent = leftLayer.short || leftLayer.label;
      badgeB.textContent = rightLayer.short || rightLayer.label;
      badgeA.style.left = '12px';
      badgeA.style.top = '12px';
      badgeB.style.left = Math.min(W - 180, Math.max(12, Math.round(splitFrac * W) + 12)) + 'px';
      badgeB.style.top = '12px';
    } else {
      badgeA.hidden = false;
      badgeB.hidden = true;
      badgeA.textContent = leftLayer.short || leftLayer.label;
      badgeA.style.left = '12px';
      badgeA.style.top = '12px';
    }
  }

  function draw() {
    rafId = 0;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    hitTargets = [];

    const panes = getPanes();
    window.detailMap?.begin();

    if (viewMode === 'split') {
      for (const pane of panes) {
        drawLayerInPane(pane.layer, pane.x, pane.y, pane.w, pane.h, pane);
        drawOverlay1942InPane(pane);
        drawMarkersInPane(pane);
        drawGpsInPane(pane);
        drawCenterReticle(pane);
      }
      // Crisp separator line between Pane A and Pane B
      ctx.save();
      ctx.fillStyle = 'rgba(255, 253, 245, 0.92)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 6;
      if (isPortraitSplit()) {
        ctx.fillRect(0, panes[1].y - 1, W, 2);
      } else {
        ctx.fillRect(panes[1].x - 1, 0, 2, H);
      }
      ctx.restore();
      divider.hidden = true;
    } else if (viewMode === 'curtain') {
      const full = panes[0];
      const cut = splitFrac * W;
      drawLayerInPane(leftLayer, 0, 0, cut, H, full);
      drawLayerInPane(rightLayer, cut, 0, W - cut, H, full);
      drawOverlay1942InPane(full);
      drawMarkersInPane(full);
      drawGpsInPane(full);
      divider.hidden = false;
      divider.style.left = cut + 'px';
    } else {
      const full = panes[0];
      drawLayerInPane(leftLayer, 0, 0, W, H, full);
      drawOverlay1942InPane(full);
      drawMarkersInPane(full);
      drawGpsInPane(full);
      divider.hidden = true;
    }

    window.detailMap?.end();
    updateScaleBar();
    updateBadges(panes);
  }

  function findHit(sx, sy) {
    for (let i = hitTargets.length - 1; i >= 0; i--) {
      const h = hitTargets[i];
      if (sx >= h.x1 && sx <= h.x2 && sy >= h.y1 && sy <= h.y2) return h.p;
    }
    return null;
  }

  function showCard(p) {
    selectedPlace = p;
    if (!p) {
      cardEl.hidden = true;
    } else {
      cardDot.style.background = CAT_COLOR[p.cat] || '#fff';
      cardTitle.textContent = p.name;
      cardSrc.textContent = p.source;
      cardDesc.textContent = p.desc;
      cardEl.hidden = false;
    }
    requestDraw();
  }

  function syncUI() {
    leftLayer = byKey(leftSelect.value);
    rightLayer = byKey(rightSelect.value);
    const twoMaps = viewMode !== 'single';
    modeSplitBtn.classList.toggle('active', viewMode === 'split');
    modeCurtainBtn.classList.toggle('active', viewMode === 'curtain');
    modeSingleBtn.classList.toggle('active', viewMode === 'single');
    rightSelect.hidden = !twoMaps;
    swapBtn.hidden = !twoMaps;
    divider.hidden = viewMode !== 'curtain';
    requestDraw();
  }

  function pauseFollowIfActive() {
    if (gps.active && gps.follow) {
      gps.follow = false;
      const accTxt = `±${Math.round(gps.accuracy)} м`;
      const walkTxt = gps.distanceWalked >= 5 ? ` · пройдено ${formatMeters(gps.distanceWalked)}` : '';
      setGpsPill(`GPS · ${accTxt}${walkTxt}`);
      updateGpsBtnUI();
    }
  }

  function zoomAt(factor, sx = null, sy = null) {
    const pane = (sx !== null && sy !== null) ? paneAt(sx, sy) : getPanes()[0];
    const px = sx !== null ? sx : pane.cx;
    const py = sy !== null ? sy : pane.cy;
    const [ax, ay] = screenToAtlasInPane(px, py, pane);
    const minZ = Math.min(pane.w / ATLAS_W, pane.h / ATLAS_H) * 0.72;
    cam.z = clamp(cam.z * factor, minZ, 28);
    if (!gps.follow) {
      cam.x = ax - (px - pane.cx) / cam.z;
      cam.y = ay - (py - pane.cy) / cam.z;
    }
    requestDraw();
  }

  function resize() {
    W = innerWidth;
    H = innerHeight;
    DPR = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    requestDraw();
  }

  // Pointer & touch gestures (synchronized across Pane A and Pane B!)
  const pointers = new Map();
  let drag = null;
  function pinchInfo() {
    const [a, b] = [...pointers.values()];
    return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  }

  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    const nearDivider = viewMode === 'curtain' && Math.abs(e.clientX - splitFrac * W) < 26;
    drag = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false, sliding: nearDivider };
    if (pointers.size === 2) {
      drag.sliding = false;
      drag.moved = true;
      drag.pinch = pinchInfo();
    }
  });

  canvas.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) {
      const hit = showMarks ? findHit(e.clientX, e.clientY) : null;
      if (hit !== hoveredPlace) { hoveredPlace = hit; requestDraw(); }
      if (viewMode === 'curtain' && Math.abs(e.clientX - splitFrac * W) < 22) {
        canvas.style.cursor = 'ew-resize';
      } else if (hit) {
        canvas.style.cursor = 'pointer';
      } else {
        canvas.style.cursor = 'grab';
      }
      return;
    }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size >= 2 && drag?.pinch) {
      const [d, cx, cy] = pinchInfo();
      const [pd, pcx, pcy] = drag.pinch;
      zoomAt(d / Math.max(pd, 1), pcx, pcy);
      if (!gps.follow) {
        cam.x -= (cx - pcx) / cam.z;
        cam.y -= (cy - pcy) / cam.z;
      }
      drag.pinch = [d, cx, cy];
      requestDraw();
      return;
    }
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5) {
      drag.moved = true;
    }
    if (!drag.moved) return;
    if (drag.sliding) {
      splitFrac = clamp(e.clientX / W, 0.04, 0.96);
    } else {
      pauseFollowIfActive();
      cam.x -= (e.clientX - drag.x) / cam.z;
      cam.y -= (e.clientY - drag.y) / cam.z;
      drag.x = e.clientX;
      drag.y = e.clientY;
    }
    requestDraw();
  });

  function endPointer(e) {
    const wasClick = e.type === 'pointerup' && drag && !drag.moved && pointers.size === 1;
    pointers.delete(e.pointerId);
    if (wasClick && showMarks) {
      const hit = findHit(e.clientX, e.clientY);
      showCard(hit);
    }
    if (pointers.size === 1) {
      const [x, y] = [...pointers.values()][0];
      drag = { x, y, startX: x, startY: y, moved: true, sliding: false };
    } else if (pointers.size === 0) {
      drag = null;
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoomAt(Math.exp(-clamp(e.deltaY, -240, 240) * 0.0032), e.clientX, e.clientY);
  }, { passive: false });

  canvas.addEventListener('dblclick', e => zoomAt(1.75, e.clientX, e.clientY));

  // UI events
  leftSelect.onchange = syncUI;
  rightSelect.onchange = syncUI;
  modeSplitBtn.onclick = () => { viewMode = 'split'; syncUI(); };
  modeCurtainBtn.onclick = () => { viewMode = 'curtain'; syncUI(); };
  modeSingleBtn.onclick = () => { viewMode = 'single'; syncUI(); };
  swapBtn.onclick = () => {
    const tmp = leftSelect.value;
    leftSelect.value = rightSelect.value;
    rightSelect.value = tmp;
    syncUI();
  };
  $('zoomIn').onclick = () => zoomAt(1.55);
  $('zoomOut').onclick = () => zoomAt(1 / 1.55);
  toggleMarksBtn.onclick = () => {
    showMarks = !showMarks;
    toggleMarksBtn.classList.toggle('active', showMarks);
    if (!showMarks) showCard(null);
    requestDraw();
  };
  toggleOverlayBtn.classList.toggle('active', showOverlay1942);
  toggleOverlayBtn.onclick = () => {
    showOverlay1942 = !showOverlay1942;
    toggleOverlayBtn.classList.toggle('active', showOverlay1942);
    requestDraw();
  };
  cardClose.onclick = () => showCard(null);

  window.addEventListener('resize', resize);
  window.detailMap?.init(requestDraw);
  resize();
  syncUI();

  // Optional URL test parameter: ?gps=48.783265,44.743161 (for verifying exact GPS calibration)
  const gpsParam = urlParams.get('gps');
  if (gpsParam) {
    const [la, lo] = gpsParam.split(',').map(Number);
    if (Number.isFinite(la) && Number.isFinite(lo)) {
      gps.active = true;
      gps.follow = true;
      applyGpsPosition(la, lo, 7, 35, 1.2, true);
    }
  }
})();
