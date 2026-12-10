(() => {
  'use strict';

  const M = window.MdimCore;
  const W = M.WORKSPACE_SIZE; // 3000
  const NS = 'http://www.w3.org/2000/svg';

  /* ================= Calibration constants (edit here) ================= */
  const ASSET_BASE = String(window.HUMAN_REF_ASSET_BASE || '');
  const HUMAN_SVG_URL = ASSET_BASE + 'images/Size Chart_MTS.svg';
  const REF_URL = ASSET_BASE + 'images/REF.png';
  const BG_COLOR = '#e6e6e6';          // slightly grey so the white silhouette reads
  const CANVAS_MARGIN = 84;           // left / top safe margin (never shrinks)
  const CANVAS_MARGIN_RIGHT = CANVAS_MARGIN * 2;  // right margin (doubled)
  const CANVAS_MARGIN_BOTTOM = CANVAS_MARGIN * 2; // bottom margin (doubled)
  const HUMAN_RESERVE = 927;          // left strip at full human scale; shrinks with linkedHumanScale
  const ZONE_GAP_FALLBACK = 80;       // gap between human content and product zone (retained while shrinking)
  // The SVG is authored on the 3000 x 3000 canvas itself, so the default placement is
  // x = 0, y = 0, scale = 1. The cm scale is read from the ruler's major ticks (6 ft = 183 cm).
  const RULER_CM = 183;
  const FALLBACK_TICKS = { top: 851.2, bottom: 2441.77, lineX: 186.31 };
  const PART_KEYS = ['title', 'text', 'sil', 'ruler'];
  const PART_LABELS = {
    title: 'Scale Reference title',
    text: '6 ft (183 cm) label',
    sil: 'Silhouette',
    ruler: 'Ruler (cm scale)'
  };
  // Parts that scale together with the figure (not the title, not the 6 ft label size)
  const FIGURE_PARTS = { sil: true, ruler: true };

  function humanDefault() { return { x: 0, y: 0, scale: 1 }; }
  function partsDefault() {
    const o = {};
    PART_KEYS.forEach((k) => { o[k] = { vis: true, dx: 0, dy: 0, s: 1 }; });
    return o;
  }

  /* ================= State ================= */
  const state = {
    human: humanDefault(),          // whole-reference transform: translate(x, y) scale(scale)
    parts: partsDefault(),          // per-part: visible, offset (SVG units), scale about own anchor
    humanGeo: {                     // measured from the loaded SVG
      ticks: Object.assign({}, FALLBACK_TICKS),
      anchors: {
        title: { x: CANVAS_MARGIN, y: CANVAS_MARGIN },
        text: { x: 0, y: 0 },
        sil: { x: 0, y: 0 },
        ruler: { x: FALLBACK_TICKS.lineX, y: FALLBACK_TICKS.bottom }
      },
      headY: FALLBACK_TICKS.top,     // silhouette top at full scale (SVG units)
      contentRight: HUMAN_RESERVE - ZONE_GAP_FALLBACK,
      zoneGap: ZONE_GAP_FALLBACK,
      floorX: FALLBACK_TICKS.lineX,  // shared pivot for sil + ruler
      floorY: FALLBACK_TICKS.bottom,
      styleText: '',
      loaded: false
    },
    editTarget: 'all',
    humanLocked: true,
    // Past product max-fit: sil+ruler shrink together; 6ft keeps size and follows the head down.
    // Title never links. Left reserve shrinks with this; product zone grows; gap + outer margin stay.
    linkedHumanScale: 1,
    product: null,       // { url, cutoutUrl, fileName, natW, natH, x, y, w, h, trim, trimOn, showOrig, pivot }
    pendingProduct: null, // transform from JSON waiting for an image
    bgBusy: false,
    pickingPivot: false, // click-to-set pivot step after background removal
    hideLabels: false, // playground: true until Canvas Extension
    pivotLoupe: { x: 0, y: 0, on: false }, // canvas cursor while picking
    productImgCache: { url: null, cutoutUrl: null, orig: null, cutout: null },
    removeBgFn: null,
    measure: { x: HUMAN_RESERVE + 80, baseY: 0, topY: 0, snap: true, followProduct: true },
    showGuides: true,
    doc: {
      fields: { productSize: '', productDimensions: '', productWeightKg: '', productCapacity: '' },
      arrows: [],
      style: Object.assign({}, M.DEFAULT_STYLE)
    },
    selectedId: null,
    drag: null,
    displayW: 0
  };

  const $ = (id) => document.getElementById(id);
  const EL_IDS = {
    stage: 'stage', box: 'box',
    scene: 'scene', arrows: 'arrows', chrome: 'chrome',
    empty: 'empty-hint', bgRef: 'bg-ref',
    productGroup: 'product-group', product: 'product', productOrig: 'product-orig',
    human: 'human',
    editTargetSel: 'edit-target', partRows: 'part-rows',
    partDx: 'part-dx', partDy: 'part-dy', partScale: 'part-scale',
    fileImage: 'file-image', fileJson: 'file-json',
    btnLoadJson: 'btn-load-json', btnSaveJson: 'btn-save-json',
    btnAnswerly: 'btn-answerly', btnAnswerlyPanel: 'btn-answerly-panel',
    btnExport: 'btn-export',
    chkGuides: 'chk-guides', chkRef: 'chk-ref', refOpacity: 'ref-opacity',
    refOpacityVal: 'ref-opacity-val', wrapRefOpacity: 'wrap-ref-opacity', chkGlow: 'chk-glow',
    chkUnlock: 'chk-unlock', humanFields: 'human-fields',
    btnHumanReset: 'btn-human-reset', calibInfo: 'calib-info',
    chkTrim: 'chk-trim', productInfo: 'product-info',
    btnRemoveBg: 'btn-remove-bg', chkShowOrig: 'chk-show-orig', wrapShowOrig: 'wrap-show-orig',
    bgStatus: 'bg-status', bgOverlay: 'bg-overlay', bgOverlayText: 'bg-overlay-text',
    pivotBanner: 'pivot-banner',
    pivotLoupe: 'pivot-loupe', pivotLoupeCanvas: 'pivot-loupe-canvas',
    fitCm: 'fit-cm',
    btnSetPivot: 'btn-set-pivot', btnCenter: 'btn-center', btnGround: 'btn-ground',
    chkSnap: 'chk-snap', lineCm: 'line-cm', btnAlign: 'btn-align', btnLineReset: 'btn-line-reset',
    fSize: 'field-size', fDims: 'field-dimensions', fWeight: 'field-weight', fCap: 'field-capacity',
    btnRebuild: 'btn-rebuild', arrowNote: 'arrow-note',
    arrowList: 'arrow-list', arrowCount: 'arrow-count-label',
    selEmpty: 'selected-empty', selFields: 'selected-fields',
    selLabel: 'sel-label', selRotation: 'sel-rotation', selLength: 'sel-length', btnFlip: 'btn-flip',
    styleFontSize: 'style-font-size', styleStroke: 'style-stroke', styleHead: 'style-head'
  };
  const el = {};
  function rebindDom() {
    Object.keys(EL_IDS).forEach(function (k) {
      el[k] = $(EL_IDS[k]);
    });
    return !!(el.stage && el.scene && el.box);
  }
  rebindDom();

  /* ================= Helpers ================= */
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const num = (v, fb) => { const n = Number(v); return Number.isFinite(n) ? n : fb; };

  /** Canvas px per cm: ruler major-tick span (183 cm) x whole-reference scale x ruler scale x linked scale. */
  function pxPerCm() {
    const t = state.humanGeo.ticks;
    return (t.bottom - t.top) * state.human.scale * state.parts.ruler.s * state.linkedHumanScale / RULER_CM;
  }
  /** Canvas y of the 0 cm tick (shared floor pivot; linked scale does not move it). */
  function floorY() {
    return state.human.y + state.human.scale * (state.parts.ruler.dy + state.humanGeo.floorY);
  }

  function groupTransform() {
    const h = state.human;
    return 'translate(' + h.x + ' ' + h.y + ') scale(' + h.scale + ')';
  }

  /** 6 ft label keeps its size; Y follows the scaled head so it visually moves down. */
  function textFollowDy() {
    const L = state.linkedHumanScale;
    const g = state.humanGeo;
    return (1 - L) * (g.floorY - g.headY);
  }

  function partTransform(k) {
    const p = state.parts[k];
    const g = state.humanGeo;
    if (FIGURE_PARTS[k]) {
      // Silhouette + ruler share one floor pivot so they stay locked together
      const fx = g.floorX;
      const fy = g.floorY;
      const s = p.s * state.linkedHumanScale;
      return 'translate(' + p.dx + ' ' + p.dy + ') translate(' + fx + ' ' + fy + ') scale(' + s + ') translate(' + (-fx) + ' ' + (-fy) + ')';
    }
    if (k === 'text') {
      const a = g.anchors.text;
      const dy = p.dy + textFollowDy();
      return 'translate(' + p.dx + ' ' + dy + ') translate(' + a.x + ' ' + a.y + ') scale(' + p.s + ') translate(' + (-a.x) + ' ' + (-a.y) + ')';
    }
    // Title: no linked scale, no follow offset
    const a = g.anchors[k];
    return 'translate(' + p.dx + ' ' + p.dy + ') translate(' + a.x + ' ' + a.y + ') scale(' + p.s + ') translate(' + (-a.x) + ' ' + (-a.y) + ')';
  }

  /**
   * Left divider X: outer margin + fixed gap + figure strip scaled by linkedHumanScale.
   * Margin and gap stay constant; only the human-figure strip shrinks.
   */
  function currentHumanReserve() {
    const g = state.humanGeo;
    const L = state.linkedHumanScale;
    const gap = g.zoneGap != null ? g.zoneGap : ZONE_GAP_FALLBACK;
    const figureStrip = Math.max(40, HUMAN_RESERVE - CANVAS_MARGIN - gap);
    return CANVAS_MARGIN + gap + figureStrip * L;
  }
  function partEl(k) { return document.getElementById('hp-' + k); }
  function cmFromPx(px) { return px / pxPerCm(); }
  function pxFromCm(cm) { return cm * pxPerCm(); }

  function toCanvas(evt) {
    const r = el.scene.getBoundingClientRect();
    return { x: (evt.clientX - r.left) / r.width * W, y: (evt.clientY - r.top) / r.height * W };
  }

  function startDrag(evt, onMove, onEnd) {
    evt.preventDefault();
    const move = (e) => onMove(e);
    const up = (e) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (onEnd) onEnd(e);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function svgEl(name, attrs) {
    const n = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach((k) => n.setAttribute(k, attrs[k]));
    return n;
  }

  /* ================= Product geometry ================= */
  function visRect() {
    const p = state.product;
    if (!p) return null;
    // With a cutout, bounds always follow opaque product pixels (not the faded original)
    const useTrim = !!p.cutoutUrl || p.trimOn;
    const t = useTrim ? p.trim : { l: 0, t: 0, r: 1, b: 1 };
    return {
      x: p.x + t.l * p.w, y: p.y + t.t * p.h,
      w: (t.r - t.l) * p.w, h: (t.b - t.t) * p.h, t
    };
  }

  /** Scale product by k so the given visible-rect anchor (fractions of the image) stays fixed. */
  function scaleProduct(k, anchorX, anchorY, fracX, fracY) {
    const p = state.product;
    p.w *= k;
    p.h *= k;
    p.x = anchorX - fracX * p.w;
    p.y = anchorY - fracY * p.h;
  }

  /**
   * Content bounds as fractions of the image.
   * alphaOnly: use opaque pixels only (cutout). Otherwise also skip near-white margins.
   */
  function detectTrim(img, opts) {
    const alphaOnly = !!(opts && opts.alphaOnly);
    const max = 900;
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cw = Math.max(1, Math.round(img.naturalWidth * s));
    const ch = Math.max(1, Math.round(img.naturalHeight * s));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cw, ch);
    let data;
    try { data = ctx.getImageData(0, 0, cw, ch).data; } catch (_) { return { l: 0, t: 0, r: 1, b: 1 }; }
    let minX = cw, minY = ch, maxX = -1, maxY = -1;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const i = (y * cw + x) * 4;
        const a = data[i + 3];
        if (a < 16) continue;
        if (!alphaOnly && data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) return { l: 0, t: 0, r: 1, b: 1 };
    return { l: minX / cw, t: minY / ch, r: (maxX + 1) / cw, b: (maxY + 1) / ch };
  }

  /** Decode any browser-supported image (incl. AVIF) and re-encode as PNG for the remover. */
  function imageToPngBlob(img, maxEdge) {
    const nw = img.naturalWidth || img.width || 1;
    const nh = img.naturalHeight || img.height || 1;
    const cap = maxEdge > 0 ? maxEdge : 0;
    const scale = cap > 0 ? Math.min(1, cap / Math.max(nw, nh)) : 1;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(nw * scale));
    c.height = Math.max(1, Math.round(nh * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise((resolve, reject) => {
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
    });
  }

  function yieldToUi() {
    return new Promise(function (resolve) {
      requestAnimationFrame(function () {
        setTimeout(resolve, 0);
      });
    });
  }

  /** Right-side product zone — left edge moves as linkedHumanScale shrinks the human strip. */
  function productZone() {
    const reserve = currentHumanReserve();
    return {
      x: reserve,
      y: CANVAS_MARGIN,
      w: W - reserve - CANVAS_MARGIN_RIGHT,
      h: W - CANVAS_MARGIN - CANVAS_MARGIN_BOTTOM
    };
  }

  /**
   * Center of the right-side area: from the human divider to the canvas right edge
   * (includes the right margin in the span) and full canvas height.
   */
  function productSideCenter() {
    const left = currentHumanReserve();
    return { x: (left + W) / 2 - 60, y: W / 2 };
  }

  /** Typed Real height (cm) from the side panel — source of truth for product scale. */
  function readRealHeightCm() {
    return num(el.fitCm && el.fitCm.value, 0);
  }

  /** Max visible w/h that fits in a zone for a given aspect (vw/vh). */
  function maxVisInZoneAt(zone, vw, vh) {
    const aspect = Math.max(vw, 1e-6) / Math.max(vh, 1e-6);
    let maxVw = zone.w;
    let maxVh = zone.h;
    if (maxVw / maxVh > aspect) maxVw = maxVh * aspect;
    else maxVh = maxVw / aspect;
    return { vw: maxVw, vh: maxVh };
  }

  function maxVisInZone(vw, vh) {
    return maxVisInZoneAt(productZone(), vw, vh);
  }

  function activeTrim(p) {
    const useTrim = !!p.cutoutUrl || p.trimOn;
    return useTrim ? p.trim : { l: 0, t: 0, r: 1, b: 1 };
  }

  function setProductVisSize(vw, vh, ax, ay, fx, fy) {
    const p = state.product;
    const t = activeTrim(p);
    const tw = Math.max(1e-6, t.r - t.l);
    const th = Math.max(1e-6, t.b - t.t);
    p.w = vw / tw;
    p.h = vh / th;
    p.x = ax - fx * p.w;
    p.y = ay - fy * p.h;
  }

  /** px/cm at linkedHumanScale = 1 (ignores current L). */
  function pxPerCmAtFullHuman() {
    const t = state.humanGeo.ticks;
    return (t.bottom - t.top) * state.human.scale * state.parts.ruler.s / RULER_CM;
  }

  /**
   * Max visible size at full human before linked shrink.
   * Zone limits apply, AND height above the floor is capped at the human figure (183 cm)
   * so slim/tall products still trigger human shrink after 183 cm — not only wide ones.
   */
  function maxFitAtFullHuman(desiredVw, desiredVh) {
    const fullZone = {
      x: HUMAN_RESERVE, y: CANVAS_MARGIN,
      w: W - HUMAN_RESERVE - CANVAS_MARGIN_RIGHT,
      h: W - CANVAS_MARGIN - CANVAS_MARGIN_BOTTOM
    };
    const zoneFit = maxVisInZoneAt(fullZone, desiredVw, desiredVh);
    let maxVw = zoneFit.vw;
    let maxVh = zoneFit.vh;
    const p = state.product;
    if (p) {
      const piv = ensurePivot(p);
      const tr = activeTrim(p);
      const th = Math.max(1e-6, tr.b - tr.t);
      const aboveFrac = Math.max(1e-6, piv.fy - tr.t) / th;
      // Cutout height whose above-floor span equals 183 cm
      const humanCapVh = (RULER_CM * pxPerCmAtFullHuman()) / aboveFrac;
      if (humanCapVh < maxVh - 0.5) {
        const aspect = desiredVw / Math.max(desiredVh, 1e-6);
        maxVh = humanCapVh;
        maxVw = Math.min(maxVw, maxVh * aspect);
      }
    }
    return { vw: maxVw, vh: maxVh };
  }

  /**
   * Apply a desired visible size (logical size at linkedHumanScale = 1).
   * Until max fit at full human: only the product grows.
   * Past that (wider than zone OR taller than 183 cm): sil+ruler shrink together,
   * 6ft follows the head down, left reserve shrinks, product zone grows.
   * Relationship: logicalSize = displaySize / linkedHumanScale — cm stays correct as L changes.
   */
  function applyProductVisWithLink(desiredVw, desiredVh, ax, ay, fx, fy) {
    const maxFull = maxFitAtFullHuman(desiredVw, desiredVh);
    const fitsFull = desiredVw <= maxFull.vw + 0.5 && desiredVh <= maxFull.vh + 0.5;
    if (fitsFull) {
      state.linkedHumanScale = 1;
      const capped = maxVisInZone(desiredVw, desiredVh);
      setProductVisSize(
        Math.min(desiredVw, capped.vw),
        Math.min(desiredVh, capped.vh),
        ax, ay, fx, fy
      );
    } else {
      // L from human-height cap (183 cm) and/or zone — keep the human cap across iterations
      // so slim tall products do not snap L back to 100% when the zone is still tall enough.
      const Lh = maxFull.vh / Math.max(desiredVh, 1e-6);
      const Lw = maxFull.vw / Math.max(desiredVw, 1e-6);
      let L = clamp(Math.min(Lh, Lw), 0.05, 1);
      for (let i = 0; i < 10; i++) {
        state.linkedHumanScale = L;
        const max = maxVisInZone(desiredVw, desiredVh);
        const Lz = Math.min(max.vw / Math.max(desiredVw, 1e-6), max.vh / Math.max(desiredVh, 1e-6));
        const next = clamp(Math.min(Lh, Lw, Lz), 0.05, 1);
        if (Math.abs(next - L) < 0.0005) { L = next; break; }
        L = next;
      }
      state.linkedHumanScale = L;
      const max = maxVisInZone(desiredVw, desiredVh);
      const dispW = Math.min(desiredVw * L, max.vw);
      const dispH = Math.min(desiredVh * L, max.vh);
      setProductVisSize(dispW, dispH, ax, ay, fx, fy);
    }
    clampProductToZone(ax, ay, fx, fy);
    keepMeasureLeftOfProduct();
  }

  /**
   * Cap product scale + position to the right-side zone
   * (excludes right margin 168 and bottom margin 168).
   * Optional pivot/anchor keeps that point fixed while shrinking.
   */
  function clampProductToZone(ax, ay, fx, fy) {
    const p = state.product;
    if (!p) return;
    const t = activeTrim(p);
    const z = productZone();
    let vw = (t.r - t.l) * p.w;
    let vh = (t.b - t.t) * p.h;
    if (vw > z.w + 0.5 || vh > z.h + 0.5) {
      const k = Math.min(z.w / Math.max(vw, 1), z.h / Math.max(vh, 1));
      const piv = ensurePivot(p);
      const useFx = fx != null ? fx : piv.fx;
      const useFy = fy != null ? fy : piv.fy;
      const anchorX = ax != null ? ax : (p.x + useFx * p.w);
      const anchorY = ay != null ? ay : (p.y + useFy * p.h);
      p.w *= k;
      p.h *= k;
      p.x = anchorX - useFx * p.w;
      p.y = anchorY - useFy * p.h;
      vw *= k;
      vh *= k;
    }
    // Position must stay inside the zone — not into right or bottom margins
    let vx = p.x + t.l * p.w;
    let vy = p.y + t.t * p.h;
    vx = clamp(vx, z.x, Math.max(z.x, z.x + z.w - vw));
    vy = clamp(vy, z.y, Math.max(z.y, z.y + z.h - vh));
    p.x = vx - t.l * p.w;
    p.y = vy - t.t * p.h;
  }

  /** Keep the product's visible box inside the right-side zone (excludes right & bottom margins). */
  function constrainProductPosition() {
    clampProductToZone();
  }

  function constrainProduct() {
    constrainProductPosition();
    keepMeasureLeftOfProduct();
  }

  /** CM measure guide sits to the left of the product (between human strip and product). */
  function measureXLeftOfProduct() {
    const reserve = currentHumanReserve();
    const v = visRect();
    if (!v) return reserve + 80;
    return clamp(v.x - 90, reserve + 40, Math.max(reserve + 40, v.x - 40));
  }

  function keepMeasureLeftOfProduct() {
    state.measure.x = measureXLeftOfProduct();
  }

  /** Default pivot = bottom-centre of the opaque / trimmed product. */
  function defaultPivotFractions(p) {
    const t = activeTrim(p || state.product);
    return { fx: (t.l + t.r) / 2, fy: t.b };
  }

  function ensurePivot(p) {
    const prod = p || state.product;
    if (!prod) return null;
    if (!prod.pivot) prod.pivot = defaultPivotFractions(prod);
    return prod.pivot;
  }

  function pivotCanvas(p) {
    const prod = p || state.product;
    const piv = ensurePivot(prod);
    if (!prod || !piv) return null;
    return { x: prod.x + piv.fx * prod.w, y: prod.y + piv.fy * prod.h };
  }

  /** Map a canvas point onto image-normalized pivot fractions (clamped to image). */
  function pivotFromCanvasPoint(cx, cy) {
    const p = state.product;
    if (!p || p.w < 1e-6 || p.h < 1e-6) return null;
    return {
      fx: clamp((cx - p.x) / p.w, 0, 1),
      fy: clamp((cy - p.y) / p.h, 0, 1)
    };
  }

  /** Keep the pivot on the human-scale floor (Y only). */
  function pinPivotToFloor() {
    const p = state.product;
    const piv = ensurePivot(p);
    if (!p || !piv) return;
    p.y += floorY() - (p.y + piv.fy * p.h);
  }

  /** Centre the product on the green right-side mark (X only). */
  function centerProductInRightSpace() {
    const p = state.product;
    if (!p) return;
    const c = productSideCenter();
    const v = visRect();
    if (v) p.x += c.x - (v.x + v.w / 2);
    constrainProductPosition();
    const v2 = visRect();
    if (v2) {
      const c2 = productSideCenter();
      p.x += c2.x - (v2.x + v2.w / 2);
    }
    syncMeasureToProduct();
  }

  /** Sit the pivot on the floor (Y only). */
  function placePivotOnFloor() {
    const p = state.product;
    if (!p) return;
    ensurePivot(p);
    pinPivotToFloor();
    constrainProductPosition();
    pinPivotToFloor();
    syncMeasureToProduct();
  }

  /**
   * Scale from Real height input (if set), centre on the right-side mark, pin pivot to floor.
   */
  function alignProductToSideCenterAndFloor() {
    if (!state.product) return;
    const cm = readRealHeightCm();
    if (cm > 0) {
      scaleProductToHeightCm(cm); // also sets the magenta guide to this cm
    } else {
      centerProductInRightSpace();
      placePivotOnFloor();
    }
  }

  /**
   * Measure guide: floor stays fixed; top follows cutout only while followProduct is true
   * (first time / until the user edits the guide).
   */
  function syncMeasureToProduct() {
    if (!state.measure.followProduct) return;
    applyMeasureToProductOnce();
  }

  /** One-shot: match guide to cutout without (re)enabling auto-follow. */
  function applyMeasureToProductOnce() {
    const v = visRect();
    if (!v) return;
    const m = state.measure;
    m.snap = true;
    m.baseY = floorY();
    m.topY = v.y; // top of opaque product
    m.x = measureXLeftOfProduct();
    el.chkSnap.checked = true;
  }

  function setPickingPivot(on) {
    state.pickingPivot = !!on;
    if (el.pivotBanner) el.pivotBanner.hidden = !on;
    if (el.box) el.box.classList.toggle('is-picking-pivot', !!on);
    if (el.btnSetPivot) el.btnSetPivot.disabled = !state.product || !!on;
    if (!on) hidePivotLoupe();
    else ensureProductImgCache();
  }

  function beginPivotPick(msg) {
    if (!state.product) return;
    setPickingPivot(true);
    setBgFeedback(msg || 'Click the pivot point on the product (floor contact).', false);
    renderAll();
  }

  /** Cache product bitmaps for the pivot zoom loupe. */
  async function ensureProductImgCache() {
    const p = state.product;
    if (!p) return;
    const cache = state.productImgCache;
    try {
      if (p.url && cache.url !== p.url) {
        cache.orig = await loadImage(p.url);
        cache.url = p.url;
      }
      if (p.cutoutUrl && cache.cutoutUrl !== p.cutoutUrl) {
        cache.cutout = await loadImage(p.cutoutUrl);
        cache.cutoutUrl = p.cutoutUrl;
      }
    } catch (_) { /* loupe can fall back without images */ }
  }

  function loupeSourceSize() {
    // Slight zoom: ~2.6× relative to on-screen pixels
    const boxW = el.box.clientWidth || 1;
    const loupePx = 180;
    const zoom = 2.6;
    return Math.max(80, (loupePx / zoom) * (W / boxW));
  }

  function hidePivotLoupe() {
    state.pivotLoupe.on = false;
    if (el.pivotLoupe) el.pivotLoupe.hidden = true;
  }

  function updatePivotLoupe(evt) {
    if (!state.pickingPivot || !state.product || !el.pivotLoupe || !el.pivotLoupeCanvas) {
      hidePivotLoupe();
      return;
    }
    const q = toCanvas(evt);
    state.pivotLoupe.x = q.x;
    state.pivotLoupe.y = q.y;
    state.pivotLoupe.on = true;

    const size = 180;
    const gap = 18;
    const isFixed = window.getComputedStyle && window.getComputedStyle(el.pivotLoupe).position === 'fixed';
    if (isFixed) {
      // Fixed viewport coordinates so parent overflow:hidden (hr-stage / mdim-stage) never clips it.
      let left = evt.clientX + gap;
      if (left + size > window.innerWidth - 12) {
        left = Math.max(12, evt.clientX - gap - size);
      }
      let top = evt.clientY - size / 2;
      top = Math.max(12, Math.min(window.innerHeight - size - 12, top));
      el.pivotLoupe.style.left = left + 'px';
      el.pivotLoupe.style.top = top + 'px';
    } else {
      // Standalone page uses position: absolute inside #box.
      const br = el.box.getBoundingClientRect();
      let left = evt.clientX - br.left + gap;
      if (evt.clientX + gap + size > window.innerWidth - 12) {
        left = evt.clientX - br.left - gap - size;
      }
      const top = clamp(evt.clientY - br.top - size / 2, -20, Math.max(0, br.height - size + 20));
      el.pivotLoupe.style.left = left + 'px';
      el.pivotLoupe.style.top = top + 'px';
    }
    el.pivotLoupe.hidden = false;

    const p = state.product;
    const cache = state.productImgCache;
    const needOrig = p.url && cache.url !== p.url;
    const needCut = p.cutoutUrl && cache.cutoutUrl !== p.cutoutUrl;
    if (needOrig || needCut || (!cache.orig && !cache.cutout)) {
      ensureProductImgCache().then(() => {
        if (state.pickingPivot && state.pivotLoupe.on) {
          drawPivotLoupe(state.pivotLoupe.x, state.pivotLoupe.y);
        }
      });
    }
    drawPivotLoupe(q.x, q.y);
  }

  function drawPivotLoupe(cx, cy) {
    const canvas = el.pivotLoupeCanvas;
    const p = state.product;
    if (!canvas || !p) return;
    const ctx = canvas.getContext('2d');
    const out = 180;
    const src = loupeSourceSize();
    canvas.width = out;
    canvas.height = out;
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, out, out);

    const scale = out / src;
    const ox = cx - src / 2;
    const oy = cy - src / 2;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, -ox * scale, -oy * scale);

    const cache = state.productImgCache;
    if (p.showOrig !== false && cache.orig) {
      ctx.globalAlpha = 0.5;
      ctx.drawImage(cache.orig, p.x, p.y, p.w, p.h);
      ctx.globalAlpha = 1;
    }
    const fg = cache.cutout || cache.orig;
    if (fg) ctx.drawImage(fg, p.x, p.y, p.w, p.h);
    ctx.restore();
  }

  function applyPivotAtCanvas(cx, cy) {
    const p = state.product;
    if (!p) return false;
    const v = visRect();
    if (!v) return false;
    // Require a click on / near the cutout
    if (cx < v.x - 40 || cx > v.x + v.w + 40 || cy < v.y - 40 || cy > v.y + v.h + 40) {
      setBgFeedback('Click on the product to set the pivot.', false);
      return false;
    }
    const piv = pivotFromCanvasPoint(cx, cy);
    if (!piv) return false;
    p.pivot = piv;
    alignProductToSideCenterAndFloor();
    setPickingPivot(false);
    const cm = readRealHeightCm();
    setBgFeedback(
      cm > 0
        ? 'Pivot set — scaled to ' + cm + ' cm, centred in the right area, on the floor.'
        : 'Pivot set — centred in the right area on the floor. Type Real height (cm) to scale.',
      false
    );
    renderAll();
    if (typeof state.onPivotSet === 'function') {
      try { state.onPivotSet(p.pivot); } catch (_) { /* */ }
    }
    return true;
  }

  /**
   * Magenta guide = Real height (cm) from the floor. Source of truth is the input / sheet.
   */
  function setMeasureHeightCm(cm) {
    const c = num(cm, 0);
    if (c < 0) return;
    const m = state.measure;
    m.snap = true;
    m.followProduct = false;
    m.baseY = floorY();
    m.topY = floorY() - pxFromCm(c);
    m.x = measureXLeftOfProduct();
    el.chkSnap.checked = true;
  }

  /**
   * Scale so Real height (cm) = distance from pivot/floor up to the cutout top.
   * Does NOT pre-cap to the current zone — applyProductVisWithLink shrinks the human
   * (linked scale) when more room is needed so cm can keep increasing.
   * After scale, the magenta guide is set to the same cm value.
   */
  function scaleProductToHeightCm(targetCm) {
    const p = state.product;
    const v0 = visRect();
    const cm = num(targetCm, 0);
    if (!p || !v0 || cm <= 0) return;
    const piv = ensurePivot(p);
    const t = activeTrim(p);
    const th = Math.max(1e-6, t.b - t.t);
    const tw = Math.max(1e-6, t.r - t.l);
    const aspect = (tw * p.natW) / (th * p.natH);
    const aboveFrac = Math.max(1e-6, piv.fy - t.t) / th;

    // Logical size at L = 1 (do not clamp to the current zone — that blocked human shrink)
    state.linkedHumanScale = 1;
    const ppc1 = pxPerCm();
    let desiredH = (cm * ppc1) / aboveFrac;
    let desiredW = desiredH * aspect;

    function placeAtFloor(dw, dh) {
      const anchor = pivotCanvas(p) || { x: v0.x + v0.w / 2, y: floorY() };
      applyProductVisWithLink(dw, dh, anchor.x, floorY(), piv.fx, piv.fy);
      pinPivotToFloor();
      const c = productSideCenter();
      const v = visRect();
      if (v) p.x += c.x - (v.x + v.w / 2);
      pinPivotToFloor();
      // Keep inside zone without undoing floor pin more than once
      clampProductToZone(pivotCanvas(p).x, floorY(), piv.fx, piv.fy);
      pinPivotToFloor();
    }

    placeAtFloor(desiredW, desiredH);

    // Refine: if zone/floor limits changed the measured cm, push logical size + linked L again
    for (let i = 0; i < 8; i++) {
      const v = visRect();
      if (!v) break;
      const measured = cmFromPx(Math.max(0, floorY() - v.y));
      if (Math.abs(measured - cm) < 0.2) break;
      const k = cm / Math.max(measured, 0.05);
      desiredH *= k;
      desiredW *= k;
      placeAtFloor(desiredW, desiredH);
    }

    setMeasureHeightCm(cm);
  }

  function placeProductDefault() {
    const p = state.product;
    const t = activeTrim(p);
    const z = productZone();
    const vw0 = (t.r - t.l) * p.natW;
    const vh0 = (t.b - t.t) * p.natH;
    state.linkedHumanScale = 1;
    const k = Math.min((z.h * 0.72) / vh0, (z.w * 0.78) / vw0);
    p.w = p.natW * k;
    p.h = p.natH * k;
    ensurePivot(p);
    const cm = readRealHeightCm();
    if (cm > 0) scaleProductToHeightCm(cm);
    placePivotOnFloor();
    constrainProduct();
    syncMeasureToProduct();
  }

  /**
   * Sit product on the floor and fill available width.
   * Uses linked human scale when the product needs more room; if it still overshoots
   * the top margin while on the floor, the product itself scales down.
   */
  function fitProductOnFloorWithScale() {
    const p = state.product;
    if (!p) return;
    const t = activeTrim(p);
    const piv = ensurePivot(p);
    const tw = Math.max(1e-6, t.r - t.l);
    const th = Math.max(1e-6, t.b - t.t);
    const aspect = (tw * p.natW) / (th * p.natH);

    state.linkedHumanScale = 1;
    let z = productZone();
    // Available height above the floor inside the zone (excludes bottom margin)
    const maxH = Math.max(40, Math.min(floorY() - z.y, z.h));

    let desiredVw = z.w * 0.96;
    let desiredVh = desiredVw / aspect;
    if (desiredVh > maxH) {
      desiredVh = maxH;
      desiredVw = desiredVh * aspect;
    }
    // Never larger than the right-side zone (excludes right & bottom margins)
    const capped = maxVisInZoneAt(z, desiredVw, desiredVh);
    desiredVw = capped.vw;
    desiredVh = capped.vh;

    const side = productSideCenter();
    // Prefer typed Real height when present; otherwise fill available width
    const typedCm = readRealHeightCm();
    if (typedCm > 0) {
      scaleProductToHeightCm(typedCm);
      placePivotOnFloor();
      return;
    }

    // Floor-anchored at pivot; may shrink human (and grow zone width) via linked scale
    applyProductVisWithLink(desiredVw, desiredVh, side.x, floorY(), piv.fx, piv.fy);

    function pinFloorAndCenter() {
      const c = productSideCenter();
      const v = visRect();
      if (!v) return null;
      p.x += c.x - (v.x + v.w / 2);
      pinPivotToFloor();
      return visRect();
    }

    let v = pinFloorAndCenter();
    // Still above top margin while on floor → scale down further (product + linked scale)
    if (v && v.y < CANVAS_MARGIN - 0.5) {
      const needH = Math.max(40, floorY() - CANVAS_MARGIN);
      const k = needH / v.h;
      const c = productSideCenter();
      applyProductVisWithLink(
        (v.w / state.linkedHumanScale) * k,
        (v.h / state.linkedHumanScale) * k,
        c.x,
        floorY(),
        piv.fx,
        piv.fy
      );
      v = pinFloorAndCenter();
    }
    constrainProductPosition();
    placePivotOnFloor();
  }

  function fitProductToAvailableSpace() {
    fitProductOnFloorWithScale();
  }

  function setBgFeedback(msg, busy) {
    if (el.bgStatus) {
      el.bgStatus.textContent = msg || '';
      el.bgStatus.classList.toggle('is-busy', !!busy);
    }
    if (el.bgOverlayText) el.bgOverlayText.textContent = msg || 'Removing background…';
    if (el.bgOverlay) el.bgOverlay.hidden = !busy;
  }

  /* ================= Image loading ================= */
  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('unreadable image'));
      img.src = url;
    });
  }

  function revokeProductUrls(p) {
    if (!p) return;
    [p.url, p.cutoutUrl].forEach((u) => {
      if (u && String(u).indexOf('blob:') === 0) {
        try { URL.revokeObjectURL(u); } catch (_) { /* */ }
      }
    });
  }

  /**
   * @param {File|Blob} file
   * @param {{ autoRemoveBg?: boolean, heightCm?: number, cutoutBlob?: Blob|null }} [opts]
   *   autoRemoveBg defaults true (standalone). Playground passes false and lets the user click Remove.
   */
  async function loadProductFile(file, opts) {
    opts = opts || {};
    const autoRemoveBg = opts.autoRemoveBg !== false;
    if (!file || !(file.type ? /^image\//.test(file.type) : true)) return;
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      // Always keep a PNG working copy — AVIF/WebP are fine to display but the remover rejects them
      const pngBlob = await imageToPngBlob(img);
      const pngUrl = URL.createObjectURL(pngBlob);
      try { URL.revokeObjectURL(url); } catch (_) { /* */ }
      revokeProductUrls(state.product);
      let cutoutUrl = null;
      if (opts.cutoutBlob) {
        cutoutUrl = URL.createObjectURL(opts.cutoutBlob);
      }
      state.product = {
        url: pngUrl, cutoutUrl: cutoutUrl, fileName: file.name || '',
        natW: img.naturalWidth, natH: img.naturalHeight,
        x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight,
        trim: detectTrim(img), trimOn: el.chkTrim.checked, showOrig: true,
        pivot: null,
        _pngBlob: pngBlob,
        _cutoutBlob: opts.cutoutBlob || null
      };
      // New product: cm guide follows cutout until the user edits it
      state.measure.followProduct = true;
      ensurePivot(state.product);
      setPickingPivot(false);
      if (opts.heightCm != null && isFinite(Number(opts.heightCm)) && Number(opts.heightCm) > 0) {
        if (el.fitCm) el.fitCm.value = String(opts.heightCm);
      }
      placeProductDefault();
      const hadPending = !!state.pendingProduct;
      if (state.pendingProduct) {
        applyProductTransform(state.pendingProduct);
        state.pendingProduct = null;
        constrainProduct();
      }
      if (cutoutUrl) {
        el.wrapShowOrig.hidden = false;
        if (el.chkShowOrig) el.chkShowOrig.checked = true;
        if (hadPending) {
          // Restoring from cache: refresh cutout trim without clobbering saved pose/pivot.
          const cutImg = await loadImage(cutoutUrl);
          state.product.trim = detectTrim(cutImg, { alphaOnly: true });
          state.product.trimOn = true;
          if (el.chkTrim) el.chkTrim.checked = true;
          constrainProduct();
        } else {
          await applyCutoutBounds(state.product);
          if (opts.heightCm != null && isFinite(Number(opts.heightCm)) && Number(opts.heightCm) > 0) {
            scaleProductToHeightCm(Number(opts.heightCm));
          }
        }
        el.btnRemoveBg.disabled = false;
        el.btnSetPivot.disabled = false;
        setBgFeedback('', false);
        ensureProductImgCache();
        renderAll();
        return;
      }
      if (autoRemoveBg) {
        el.btnRemoveBg.disabled = true;
        el.btnSetPivot.disabled = true;
        el.wrapShowOrig.hidden = true;
        setBgFeedback('Removing background from image…', true);
        renderAll();
        await removeProductBackground();
      } else {
        el.btnRemoveBg.disabled = false;
        el.btnSetPivot.disabled = false;
        el.wrapShowOrig.hidden = true;
        setBgFeedback('Image loaded — click Remove background when ready.', false);
        if (opts.heightCm != null && isFinite(Number(opts.heightCm)) && Number(opts.heightCm) > 0) {
          scaleProductToHeightCm(Number(opts.heightCm));
        }
        renderAll();
      }
    } catch (err) {
      try { URL.revokeObjectURL(url); } catch (_) { /* */ }
      setBgFeedback('', false);
      alert('Could not load image: ' + (err && err.message ? err.message : err));
    }
  }

  /** Snapshot blobs + pose for playground session cache (survive shot switches). */
  async function snapshotProductState() {
    const p = state.product;
    if (!p) return null;
    let pngBlob = p._pngBlob || null;
    let cutoutBlob = p._cutoutBlob || null;
    try {
      if (!pngBlob && p.url) {
        const r = await fetch(p.url);
        pngBlob = await r.blob();
        p._pngBlob = pngBlob;
      }
      if (!cutoutBlob && p.cutoutUrl) {
        const r = await fetch(p.cutoutUrl);
        cutoutBlob = await r.blob();
        p._cutoutBlob = cutoutBlob;
      }
    } catch (_) { /* */ }
    return {
      pngBlob: pngBlob,
      cutoutBlob: cutoutBlob,
      fileName: p.fileName || '',
      transform: { x: p.x, y: p.y, w: p.w, h: p.h, trimOn: !!p.trimOn },
      pivot: p.pivot ? { fx: p.pivot.fx, fy: p.pivot.fy } : null,
      heightCm: readRealHeightCm() || null,
      linkedHumanScale: state.linkedHumanScale
    };
  }

  async function ensureRemoveBg() {
    if (state.removeBgFn) return state.removeBgFn;
    setBgFeedback('Loading background remover (first time may take a minute)…', true);
    const mod = await import('https://esm.sh/@imgly/background-removal@1.7.0');
    state.removeBgFn = mod.default || mod.removeBackground;
    if (typeof state.removeBgFn !== 'function') throw new Error('background-removal module has no default export');
    return state.removeBgFn;
  }

  /** After cutout: bounds follow opaque product pixels, then fill the available product zone. */
  async function applyCutoutBounds(p) {
    const cutImg = await loadImage(p.cutoutUrl);
    p.trim = detectTrim(cutImg, { alphaOnly: true });
    p.trimOn = true;
    el.chkTrim.checked = true;
    p.pivot = defaultPivotFractions(p);
    fitProductToAvailableSpace();
  }

  async function removeProductBackground() {
    const p = state.product;
    if (!p || state.bgBusy) return;
    state.bgBusy = true;
    if (el.btnRemoveBg) el.btnRemoveBg.disabled = true;
    setBgFeedback('Removing background from image…', true);
    // Let the overlay paint before heavy WASM / canvas work (prevents “frozen” UI).
    await yieldToUi();
    try {
      const removeBackground = await ensureRemoveBg();
      setBgFeedback('Removing background from image…', true);
      await yieldToUi();
      // Feed PNG only (source may have been AVIF/WebP originally).
      // Cap edge for the remover — full 4K freezes the tab; display still uses original url.
      const srcImg = await loadImage(p.url);
      const pngBlob = await imageToPngBlob(srcImg, 1600);
      await yieldToUi();
      const blob = await removeBackground(pngBlob, {
        output: { format: 'image/png', quality: 1, type: 'foreground' },
        progress: () => {
          setBgFeedback('Removing background from image…', true);
        }
      });
      if (p.cutoutUrl && p.cutoutUrl.indexOf('blob:') === 0) URL.revokeObjectURL(p.cutoutUrl);
      p.cutoutUrl = URL.createObjectURL(blob);
      p._cutoutBlob = blob;
      // Keep original at 50% under the cutout (playground + standalone).
      p.showOrig = true;
      if (el.chkShowOrig) el.chkShowOrig.checked = true;
      if (el.wrapShowOrig) el.wrapShowOrig.hidden = false;
      setBgFeedback('Sitting product on floor…', true);
      await yieldToUi();
      await applyCutoutBounds(p);
      syncMeasureToProduct();
      const typed = readRealHeightCm();
      if (typed > 0) scaleProductToHeightCm(typed);
      renderAll();
      fitBoxToStage();
      if (el.bgOverlay) el.bgOverlay.hidden = true;
      await ensureProductImgCache();
      beginPivotPick('Background removed — click the pivot point on the product (floor contact).');
      renderAll();
      // Defer cache snapshot so the stage paints the cutout first.
      if (typeof state.onCutoutReady === 'function') {
        setTimeout(function () {
          snapshotProductState().then(function (snap) {
            try { state.onCutoutReady(snap); } catch (_) { /* */ }
          }).catch(function () { /* */ });
        }, 0);
      }
    } catch (err) {
      setPickingPivot(false);
      const msg = 'Background removal failed: ' + (err && err.message ? err.message : err);
      setBgFeedback(msg, false);
      // Standalone keeps alert; playground shows toast via host instead.
      if (!window.HUMAN_REF_DEFER_INIT) {
        try { alert(msg); } catch (_) { /* */ }
      }
      throw err;
    } finally {
      state.bgBusy = false;
      if (el.btnRemoveBg) el.btnRemoveBg.disabled = !state.product;
      if (el.bgOverlay) el.bgOverlay.hidden = true;
      if (el.btnSetPivot) el.btnSetPivot.disabled = !state.product || state.pickingPivot;
    }
  }

  function applyProductTransform(t) {
    const p = state.product;
    if (!p || !t) return;
    p.x = num(t.x, p.x);
    p.y = num(t.y, p.y);
    p.w = num(t.w, p.w);
    p.h = num(t.h, p.h);
    if (t.trimOn != null) { p.trimOn = !!t.trimOn; el.chkTrim.checked = p.trimOn; }
    if (t.pivot && Number.isFinite(t.pivot.fx) && Number.isFinite(t.pivot.fy)) {
      p.pivot = { fx: clamp(t.pivot.fx, 0, 1), fy: clamp(t.pivot.fy, 0, 1) };
    }
  }

  /**
   * Load the reference SVG and split it into independent layers:
   *  - title  : "Scale Reference" heading (id=scale-title / data-part=title)
   *  - text   : the "6 ft (183 cm)" label (plain paths)
   *  - sil    : the silhouette (path with a fill class)
   *  - ruler  : the line / tick group (also the cm calibration source)
   */
  async function loadHuman() {
    try {
      const res = await fetch(HUMAN_SVG_URL);
      if (!res.ok) throw new Error('http ' + res.status);
      const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
      const root = doc.documentElement;
      if (!root || root.nodeName === 'parsererror' || root.querySelector('parsererror')) throw new Error('bad svg');

      const styleNode = root.querySelector('style');
      state.humanGeo.styleText = styleNode ? styleNode.textContent : '';
      if (styleNode) {
        const s = svgEl('style', {});
        s.textContent = state.humanGeo.styleText;
        el.scene.querySelector('defs').appendChild(s);
      }

      const holder = root.querySelector(':scope > g') || root;
      const buckets = { title: [], text: [], sil: [], ruler: [] };
      Array.prototype.forEach.call(holder.children, (n) => {
        const tag = n.localName;
        if (tag === 'defs' || tag === 'style' || tag === 'metadata') return;
        const part = n.getAttribute('data-part') || n.id || '';
        if (part === 'title' || part === 'scale-title' || /scale.?reference/i.test(n.textContent || '')) {
          buckets.title.push(n);
        } else if (tag === 'line' || n.querySelector('line')) {
          buckets.ruler.push(n);
        } else if (tag === 'path' && n.getAttribute('class')) {
          buckets.sil.push(n);
        } else {
          buckets.text.push(n);
        }
      });

      // If the SVG still has no title, inject one so the layer always exists
      if (!buckets.title.length) {
        const g = doc.createElementNS(NS, 'g');
        g.setAttribute('id', 'scale-title');
        g.setAttribute('data-part', 'title');
        const t = doc.createElementNS(NS, 'text');
        // Matched to REF.png title bounds scaled to 3000px (x≈126, baseline≈379)
        t.setAttribute('x', '126');
        t.setAttribute('y', '379');
        t.setAttribute('font-family', 'Arial, Helvetica, sans-serif');
        t.setAttribute('font-size', '110');
        t.setAttribute('font-weight', '700');
        t.setAttribute('fill', '#111111');
        t.textContent = 'Scale Reference';
        g.appendChild(t);
        buckets.title.push(g);
      }

      el.human.innerHTML = '';
      PART_KEYS.forEach((k) => {
        const g = svgEl('g', { id: 'hp-' + k });
        buckets[k].forEach((n) => g.appendChild(document.importNode(n, true)));
        el.human.appendChild(g);
      });

      // Calibration: major ticks are the horizontal lines wider than 100 units
      const ys = [];
      let lineX = FALLBACK_TICKS.lineX;
      partEl('ruler').querySelectorAll('line').forEach((l) => {
        const x1 = +l.getAttribute('x1'), x2 = +l.getAttribute('x2');
        const y1 = +l.getAttribute('y1'), y2 = +l.getAttribute('y2');
        if (Math.abs(y1 - y2) < 0.01 && Math.abs(x2 - x1) > 100) ys.push(y1);
        if (Math.abs(x1 - x2) < 0.01 && Math.abs(y2 - y1) > 500) lineX = x1;
      });
      if (ys.length >= 2) {
        state.humanGeo.ticks = { top: Math.min.apply(null, ys), bottom: Math.max.apply(null, ys), lineX };
      }
      const tk = state.humanGeo.ticks;

      // Anchors + figure metrics for linked scale / 6ft follow / dynamic reserve
      const bb = (k) => { try { return partEl(k).getBBox(); } catch (_) { return { x: 0, y: 0, width: 0, height: 0 }; } };
      const hb = bb('title');
      const tb = bb('text');
      const sb = bb('sil');
      const rb = bb('ruler');
      state.humanGeo.anchors = {
        title: { x: hb.x || CANVAS_MARGIN, y: hb.y || CANVAS_MARGIN },
        text: { x: tb.x, y: tb.y + tb.height },
        sil: { x: sb.x + sb.width / 2, y: sb.y + sb.height },
        ruler: { x: tk.lineX, y: tk.bottom }
      };
      state.humanGeo.headY = sb.height ? sb.y : tk.top;
      state.humanGeo.floorX = tk.lineX;
      state.humanGeo.floorY = tk.bottom;
      const contentRight = Math.max(sb.x + sb.width, rb.x + rb.width, tk.lineX + 40);
      state.humanGeo.contentRight = contentRight;
      state.humanGeo.zoneGap = Math.max(40, HUMAN_RESERVE - contentRight);
      state.humanGeo.loaded = true;
    } catch (err) {
      state.humanGeo.loaded = false;
      state.humanGeo.error = 'Could not load ' + HUMAN_SVG_URL + ' (' + (err && err.message ? err.message : err)
        + '). Open this page over http, not file://.';
    }
    if (state.humanGeo.loaded) {
      if (!state.product) {
        if (state.measure.snap) resetMeasure();
      } else {
        const cm = readRealHeightCm();
        if (cm > 0) scaleProductToHeightCm(cm);
        else placePivotOnFloor();
      }
    }
    renderAll();
  }

  /** Standalone SVG string of the current reference (no preview-only filter) for PNG export. */
  function humanSvgString() {
    const clone = el.human.cloneNode(true);
    clone.removeAttribute('id');
    clone.querySelectorAll('[filter]').forEach((n) => n.removeAttribute('filter'));
    const inner = new XMLSerializer().serializeToString(clone);
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + W + '" viewBox="0 0 ' + W + ' ' + W + '">'
      + '<style>' + state.humanGeo.styleText + '</style>' + inner + '</svg>';
  }

  /* ================= Measure line ================= */
  function resetMeasure() {
    const m = state.measure;
    m.snap = true;
    m.baseY = floorY();
    m.topY = floorY() - pxFromCm(100);
    m.x = measureXLeftOfProduct();
    el.chkSnap.checked = true;
  }

  function syncMeasureBase() {
    const m = state.measure;
    if (!m.snap) return;
    const h = m.baseY - m.topY; // keep the measured height when the floor moves
    m.baseY = floorY();
    m.topY = m.baseY - h;
  }

  function alignToProduct() {
    applyMeasureToProductOnce();
    state.measure.followProduct = false;
    renderAll();
  }

  /* ================= Rendering: scene ================= */
  function ensureAnswerlyEl() {
    let answerlyEl = document.getElementById('hr-answerly-out');
    if (answerlyEl || !el.scene) return answerlyEl;
    answerlyEl = document.createElementNS(NS, 'image');
    answerlyEl.setAttribute('id', 'hr-answerly-out');
    answerlyEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    answerlyEl.setAttribute('visibility', 'hidden');
    // Sit under the human figure (inside the clip group, before #human).
    const human = el.human || document.getElementById('human');
    const clipG = human && human.parentNode;
    if (clipG && human) clipG.insertBefore(answerlyEl, human);
    else el.scene.appendChild(answerlyEl);
    return answerlyEl;
  }

  function renderHumanParts() {
    if (!el.human) return;
    el.human.setAttribute('visibility', 'visible');
    el.human.setAttribute('transform', groupTransform());
    PART_KEYS.forEach((k) => {
      const g = partEl(k);
      if (!g) return;
      g.setAttribute('transform', partTransform(k));
      g.style.display = state.parts[k].vis ? '' : 'none';
    });
    const silG = partEl('sil');
    if (silG) {
      silG.setAttribute('opacity', '0.45');
      silG.querySelectorAll('path').forEach((p) => {
        if (el.chkGlow && el.chkGlow.checked) p.setAttribute('filter', 'url(#hr-glow)');
        else p.removeAttribute('filter');
      });
    }
  }

  function renderScene() {
    const ao = state.answerlyOutput;
    const answerlyEl = ensureAnswerlyEl();

    // After Canvas Extension: Answerly plate + human figure/scale (no product/cutout).
    if (ao && ao.url) {
      if (answerlyEl) {
        answerlyEl.setAttribute('href', ao.url);
        try {
          answerlyEl.setAttributeNS('http://www.w3.org/1999/xlink', 'href', ao.url);
        } catch (_) { /* */ }
        answerlyEl.setAttribute('x', '0');
        answerlyEl.setAttribute('y', '0');
        answerlyEl.setAttribute('width', String(W));
        answerlyEl.setAttribute('height', String(W));
        answerlyEl.setAttribute('visibility', 'visible');
      }
      if (el.productGroup) el.productGroup.setAttribute('visibility', 'hidden');
      if (el.product) el.product.setAttribute('visibility', 'hidden');
      if (el.productOrig) el.productOrig.setAttribute('visibility', 'hidden');
      if (el.bgRef) el.bgRef.setAttribute('visibility', 'hidden');
      if (el.empty) el.empty.hidden = true;
      renderHumanParts();
      return;
    }
    if (answerlyEl) answerlyEl.setAttribute('visibility', 'hidden');

    renderHumanParts();

    const p = state.product;
    if (p) {
      const hasCutout = !!p.cutoutUrl;
      const showOrig = hasCutout && p.showOrig !== false;
      // Parent group: both layers share x/y/w/h
      el.productGroup.setAttribute('visibility', 'visible');
      el.productOrig.setAttribute('href', p.url);
      try {
        el.productOrig.setAttributeNS('http://www.w3.org/1999/xlink', 'href', p.url);
      } catch (_) { /* */ }
      el.productOrig.setAttribute('x', p.x);
      el.productOrig.setAttribute('y', p.y);
      el.productOrig.setAttribute('width', p.w);
      el.productOrig.setAttribute('height', p.h);
      el.productOrig.setAttribute('opacity', showOrig ? '0.5' : '0');
      el.productOrig.style.opacity = showOrig ? '0.5' : '0';
      el.productOrig.setAttribute('visibility', showOrig ? 'visible' : 'hidden');
      el.product.setAttribute('href', hasCutout ? p.cutoutUrl : p.url);
      el.product.setAttribute('x', p.x);
      el.product.setAttribute('y', p.y);
      el.product.setAttribute('width', p.w);
      el.product.setAttribute('height', p.h);
      el.product.setAttribute('opacity', '1');
      el.product.setAttribute('visibility', 'visible');
      el.empty.hidden = true;
      el.wrapShowOrig.hidden = !hasCutout;
      el.btnRemoveBg.disabled = state.bgBusy;
    } else {
      el.productGroup.setAttribute('visibility', 'hidden');
      el.product.setAttribute('visibility', 'hidden');
      el.productOrig.setAttribute('visibility', 'hidden');
      el.empty.hidden = false;
      el.btnRemoveBg.disabled = true;
      el.wrapShowOrig.hidden = true;
    }

    const showRef = el.chkRef.checked;
    if (showRef && !el.bgRef.getAttribute('href')) el.bgRef.setAttribute('href', REF_URL);
    el.bgRef.setAttribute('visibility', showRef ? 'visible' : 'hidden');
    el.bgRef.setAttribute('opacity', String(num(el.refOpacity.value, 60) / 100));
    el.wrapRefOpacity.hidden = !showRef;
    el.refOpacityVal.textContent = el.refOpacity.value + '%';
  }

  /* ================= Rendering: guide chrome (never exported) ================= */
  const GUIDE = '#e0007a';

  function renderScaleBadge(svg) {
    if (!state.humanGeo.loaded) return;
    const pct = Math.round(state.linkedHumanScale * 100);
    const fill = pct >= 100 ? '#1a9f4b' : '#e67e22';
    const g = state.humanGeo;
    const cx = state.human.x + state.human.scale * (g.floorX + state.parts.sil.dx);
    const cy = floorY() + 70;
    const bw = 160;
    const bh = 64;
    svg.appendChild(svgEl('rect', {
      x: cx - bw / 2, y: cy - bh / 2, width: bw, height: bh, rx: 14,
      fill: fill, 'pointer-events': 'none'
    }));
    const t = svgEl('text', {
      x: cx, y: cy, 'text-anchor': 'middle', 'dominant-baseline': 'middle',
      'font-size': 42, 'font-weight': 700, 'font-family': 'Segoe UI, Arial, sans-serif',
      fill: '#fff', 'pointer-events': 'none'
    });
    t.textContent = pct + '%';
    svg.appendChild(t);
  }

  function drawCenterCross(svg, cx, cy, color, arm) {
    const stroke = { stroke: color, 'stroke-width': 3, opacity: 0.75, 'pointer-events': 'none' };
    svg.appendChild(svgEl('line', Object.assign({ x1: cx - arm, y1: cy, x2: cx + arm, y2: cy }, stroke)));
    svg.appendChild(svgEl('line', Object.assign({ x1: cx, y1: cy - arm, x2: cx, y2: cy + arm }, stroke)));
    svg.appendChild(svgEl('circle', {
      cx: cx, cy: cy, r: 10, fill: 'none', stroke: color, 'stroke-width': 3,
      opacity: 0.75, 'pointer-events': 'none'
    }));
  }

  function renderCenterMark(svg) {
    // Full canvas geometric center (1500, 1500)
    drawCenterCross(svg, W / 2, W / 2, '#6b6560', 90);
  }

  function renderProductSideCenterMark(svg) {
    // Right-side area center (already shifted 60px left in productSideCenter).
    const c = productSideCenter();
    drawCenterCross(svg, c.x, c.y, '#1a9f4b', 80);
  }

  function renderPivotMark(svg) {
    if (state.pickingPivot) return; // loupe handles alignment during pick
    const pivPt = pivotCanvas();
    if (!pivPt || !state.product) return;
    const pr = 22;
    svg.appendChild(svgEl('circle', {
      cx: pivPt.x, cy: pivPt.y, r: pr, fill: 'none', stroke: '#6b6560',
      'stroke-width': 4, opacity: 0.85, 'pointer-events': 'none'
    }));
    svg.appendChild(svgEl('line', {
      x1: pivPt.x - 24, y1: pivPt.y, x2: pivPt.x + 24, y2: pivPt.y,
      stroke: '#6b6560', 'stroke-width': 3, 'pointer-events': 'none'
    }));
    svg.appendChild(svgEl('line', {
      x1: pivPt.x, y1: pivPt.y - 24, x2: pivPt.x, y2: pivPt.y + 24,
      stroke: '#6b6560', 'stroke-width': 3, 'pointer-events': 'none'
    }));
  }

  function renderChrome() {
    const svg = el.chrome;
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    // After Answerly: no guides and no scale-% badge — plate + human figure/ruler only.
    if (state.answerlyOutput && state.answerlyOutput.url) return;

    // Human scale % under the figure (green 100%, orange when reduced)
    renderScaleBadge(svg);

    if (!state.showGuides) {
      // Pivot mark still useful while picking / adjusting before Answerly.
      renderPivotMark(svg);
      return;
    }

    // Right-side area center only (canvas center hidden)
    renderProductSideCenterMark(svg);
    // Pivot mark (also while picking, even if guides are off)
    renderPivotMark(svg);

    // Outer margin (left/top 84, right/bottom 168) + dynamic human / product zones
    const mL = CANVAS_MARGIN;
    const mT = CANVAS_MARGIN;
    const mR = CANVAS_MARGIN_RIGHT;
    const mB = CANVAS_MARGIN_BOTTOM;
    const reserve = currentHumanReserve();
    const z = productZone();
    svg.appendChild(svgEl('rect', {
      x: mL, y: mT, width: W - mL - mR, height: W - mT - mB,
      fill: 'none', stroke: '#888', 'stroke-width': 2, 'stroke-dasharray': '16 12',
      opacity: 0.55, 'pointer-events': 'none'
    }));
    svg.appendChild(svgEl('rect', {
      x: mL, y: mT, width: Math.max(0, reserve - mL), height: W - mT - mB,
      fill: 'none', stroke: '#888', 'stroke-width': 2, 'stroke-dasharray': '16 12',
      opacity: 0.55, 'pointer-events': 'none'
    }));
    svg.appendChild(svgEl('rect', {
      x: z.x, y: z.y, width: z.w, height: z.h,
      fill: 'none', stroke: '#888', 'stroke-width': 2, 'stroke-dasharray': '16 12',
      opacity: 0.55, 'pointer-events': 'none'
    }));
    svg.appendChild(svgEl('line', {
      x1: reserve, y1: mT, x2: reserve, y2: W - mB,
      stroke: '#888', 'stroke-width': 2, 'stroke-dasharray': '16 12',
      opacity: 0.7, 'pointer-events': 'none'
    }));

    // Product bounding box + corner handles
    const v = visRect();
    if (v) {
      svg.appendChild(svgEl('rect', {
        x: v.x, y: v.y, width: v.w, height: v.h, fill: 'none', stroke: '#0a84ff',
        'stroke-width': 4, 'stroke-dasharray': '24 14', 'pointer-events': 'none'
      }));
      [['nw', v.x, v.y, 'nwse-resize'], ['ne', v.x + v.w, v.y, 'nesw-resize'],
        ['sw', v.x, v.y + v.h, 'nesw-resize'], ['se', v.x + v.w, v.y + v.h, 'nwse-resize']]
        .forEach(([c, cx, cy, cur]) => {
          const handle = svgEl('circle', {
            cx, cy, r: 28, fill: '#fff', stroke: '#0a84ff', 'stroke-width': 5,
            'data-role': 'p-' + c, class: 'g-corner g-corner-' + c
          });
          handle.style.cursor = cur;
          handle.style.pointerEvents = 'all';
          svg.appendChild(handle);
        });
    }

    // Human reference edit box (only while unlocked): drag to move the selected part / whole reference
    if (!state.humanLocked && state.humanGeo.loaded) {
      const tgt = state.editTarget === 'all' ? el.human : partEl(state.editTarget);
      const sc = el.scene.getBoundingClientRect();
      if (tgt && sc.width > 0 && !(tgt.style && tgt.style.display === 'none')) {
        const r = tgt.getBoundingClientRect();
        if (r.width > 0) {
          const k = W / sc.width;
          svg.appendChild(svgEl('rect', {
            x: (r.left - sc.left) * k, y: (r.top - sc.top) * k, width: r.width * k, height: r.height * k,
            fill: 'rgba(224,0,122,0.04)', stroke: '#e0007a', 'stroke-width': 4, 'stroke-dasharray': '10 10',
            'data-role': 'h-move', style: 'cursor: move'
          }));
        }
      }
    }

    // cm measure line
    const m = state.measure;
    const ppc = pxPerCm();
    const heightPx = m.baseY - m.topY;
    const cm = heightPx / ppc;
    const g = svgEl('g', {});

    [m.baseY, m.topY].forEach((y) => {
      g.appendChild(svgEl('line', {
        x1: 0, y1: y, x2: W, y2: y, stroke: GUIDE, 'stroke-width': 3,
        'stroke-dasharray': '30 20', opacity: 0.45, 'pointer-events': 'none'
      }));
    });

    g.appendChild(svgEl('line', {
      x1: m.x, y1: m.baseY, x2: m.x, y2: m.topY, stroke: GUIDE, 'stroke-width': 7, 'pointer-events': 'none'
    }));

    const dir = heightPx >= 0 ? -1 : 1;
    const maxCm = Math.floor(Math.abs(cm) / 10) * 10;
    for (let c = 0; c <= maxCm; c += 10) {
      const y = m.baseY + dir * c * ppc;
      const big = c % 50 === 0;
      g.appendChild(svgEl('line', {
        x1: m.x - (big ? 46 : 26), y1: y, x2: m.x, y2: y, stroke: GUIDE,
        'stroke-width': big ? 6 : 4, 'pointer-events': 'none'
      }));
      if (big && c > 0 && c < Math.abs(cm) - 8) {
        const t = svgEl('text', {
          x: m.x - 58, y: y, 'text-anchor': 'end', 'dominant-baseline': 'middle',
          'font-size': 38, 'font-family': 'Segoe UI, Arial, sans-serif', fill: GUIDE, 'pointer-events': 'none'
        });
        t.textContent = String(c);
        g.appendChild(t);
      }
    }

    const hit = svgEl('line', {
      x1: m.x, y1: m.baseY, x2: m.x, y2: m.topY, stroke: 'transparent', 'stroke-width': 70,
      'data-role': 'm-move', style: 'cursor: ew-resize'
    });
    g.appendChild(hit);

    if (!m.snap) {
      g.appendChild(svgEl('circle', {
        cx: m.x, cy: m.baseY, r: 26, fill: '#fff', stroke: GUIDE, 'stroke-width': 6,
        'data-role': 'm-base', class: 'g-handle'
      }));
    } else {
      g.appendChild(svgEl('circle', {
        cx: m.x, cy: m.baseY, r: 14, fill: GUIDE, 'pointer-events': 'none'
      }));
    }
    g.appendChild(svgEl('circle', {
      cx: m.x, cy: m.topY, r: 30, fill: GUIDE, stroke: '#fff', 'stroke-width': 6,
      'data-role': 'm-top', class: 'g-handle'
    }));

    // Readout pill — to the left of the guide
    const label = cm.toFixed(1) + ' cm';
    const pillW = 36 + label.length * 27;
    const lx = m.x - 50 - pillW;
    const ly = m.topY;
    g.appendChild(svgEl('rect', {
      x: lx, y: ly - 36, width: pillW, height: 72, rx: 14, fill: GUIDE, 'pointer-events': 'none'
    }));
    const lt = svgEl('text', {
      x: lx + pillW - 18, y: ly, 'text-anchor': 'end', 'dominant-baseline': 'middle',
      'font-size': 46, 'font-weight': 700,
      'font-family': 'Segoe UI, Arial, sans-serif', fill: '#fff', 'pointer-events': 'none'
    });
    lt.textContent = label;
    g.appendChild(lt);

    svg.appendChild(g);
  }

  /* ================= Rendering: arrows (shared M-DIM renderer) ================= */
  function renderArrows() {
    if (!el.arrows) return;
    // Playground: hide measure labels until Canvas Extension unlocks them.
    if (state.hideLabels) {
      el.arrows.innerHTML = '';
      return;
    }
    const w = el.box.clientWidth || 1;
    state.displayW = w;
    M.renderArrowsSvg(el.arrows, state.doc.arrows, state.doc.style, w, w, state.selectedId);
  }

  /* ================= Rendering: panel ================= */
  function renderInfo() {
    const ppc = pxPerCm();
    el.calibInfo.textContent = state.humanGeo.error ? state.humanGeo.error : ppc.toFixed(3) + ' px per cm  |  floor (0 cm) at y = ' + Math.round(floorY()) + ' px  |  183 cm = '
      + Math.round(ppc * RULER_CM) + ' px'
      + (state.linkedHumanScale < 1 - 1e-6
        ? ' | human link ' + Math.round(state.linkedHumanScale * 100) + '%'
        : '');

    const p = state.product;
    const v = visRect();
    if (p && v) {
      const heightAboveFloor = cmFromPx(Math.max(0, floorY() - v.y));
      const gap = cmFromPx(floorY() - (v.y + v.h));
      el.productInfo.textContent = (p.fileName || 'product') + ' | height above floor '
        + heightAboveFloor.toFixed(1) + ' cm (cutout ' + cmFromPx(v.h).toFixed(1)
        + ' cm), width ' + cmFromPx(v.w).toFixed(1) + ' cm | below floor '
        + Math.max(0, -gap).toFixed(1) + ' cm'
        + (state.linkedHumanScale < 1 - 1e-6 ? ' | at max fit (human scaled down)' : '');
    } else {
      el.productInfo.textContent = 'No image loaded';
    }

    if (document.activeElement !== el.lineCm) {
      el.lineCm.value = ((state.measure.baseY - state.measure.topY) / ppc).toFixed(1);
    }
    el.chkSnap.checked = state.measure.snap;

    // Real height input is the scale source of truth — do not overwrite it from measured size
    const noProd = !p || state.pickingPivot || state.bgBusy;
    if (el.btnSetPivot) el.btnSetPivot.disabled = noProd;
    if (el.btnCenter) el.btnCenter.disabled = noProd;
    if (el.btnGround) el.btnGround.disabled = noProd;
    const noAnswerly = !p || state.pickingPivot || state.bgBusy;
    if (el.btnAnswerly) el.btnAnswerly.disabled = noAnswerly;
    if (el.btnAnswerlyPanel) el.btnAnswerlyPanel.disabled = noAnswerly;

    if (el.humanFields) el.humanFields.hidden = state.humanLocked;
    if (!state.humanLocked && el.partDx) syncPartFields();
  }

  /** Per-target transform fields: whole reference (x, y, scale) or one part (dx, dy, scale about anchor). */
  function targetValues() {
    if (state.editTarget === 'all') return { x: state.human.x, y: state.human.y, s: state.human.scale };
    const p = state.parts[state.editTarget];
    return { x: p.dx, y: p.dy, s: p.s };
  }
  function syncPartFields() {
    const v = targetValues();
    if (document.activeElement !== el.partDx) el.partDx.value = v.x.toFixed(1);
    if (document.activeElement !== el.partDy) el.partDy.value = v.y.toFixed(1);
    if (document.activeElement !== el.partScale) el.partScale.value = (v.s * 100).toFixed(1);
    el.editTargetSel.value = state.editTarget;
    PART_KEYS.forEach((k) => {
      const c = document.getElementById('part-vis-' + k);
      if (c) c.checked = state.parts[k].vis;
    });
  }

  function buildPartRows() {
    el.partRows.innerHTML = '';
    PART_KEYS.forEach((k) => {
      const lab = document.createElement('label');
      lab.className = 'check';
      lab.innerHTML = '<input type="checkbox" id="part-vis-' + k + '" checked /> <span></span>';
      lab.querySelector('span').textContent = PART_LABELS[k];
      lab.querySelector('input').addEventListener('change', (e) => {
        state.parts[k].vis = e.target.checked;
        renderAll();
      });
      el.partRows.appendChild(lab);
    });
  }

  function renderArrowPanel() {
    const arrows = state.doc.arrows;
    el.arrowCount.textContent = arrows.length ? '(' + arrows.length + ')' : '';
    el.arrowList.innerHTML = '';
    arrows.forEach((a) => {
      const card = document.createElement('div');
      card.className = 'arrow-card' + (a.id === state.selectedId ? ' is-active' : '');
      card.innerHTML = '<div class="label"></div><div class="meta"></div>';
      card.querySelector('.label').textContent = a.label || '(empty)';
      card.querySelector('.meta').textContent = Math.round(a.rotation) + ' deg';
      card.addEventListener('click', () => { state.selectedId = a.id; renderArrows(); renderArrowPanel(); });
      el.arrowList.appendChild(card);
    });
    syncSelectedFields();
    const st = state.doc.style;
    el.styleFontSize.value = st.fontSize;
    el.styleStroke.value = st.strokeWidth;
    el.styleHead.value = st.arrowHead;
  }

  function findArrow(id) { return state.doc.arrows.find((a) => a.id === id); }

  function syncSelectedFields(light) {
    const a = findArrow(state.selectedId);
    el.selEmpty.hidden = !!a;
    el.selFields.hidden = !a;
    if (!a) return;
    if (!light || document.activeElement !== el.selLabel) el.selLabel.value = a.label || '';
    el.selRotation.value = (Math.round(a.rotation * 10) / 10).toString();
    el.selLength.value = (Math.round(a.length * 1000) / 1000).toString();
  }

  function renderAll() {
    if (state.measure.followProduct && state.product) syncMeasureToProduct();
    else syncMeasureBase();
    renderScene();
    renderChrome();
    renderArrows();
    renderInfo();
  }

  /* ================= Interactions: scene (product, human) ================= */
  el.productGroup.addEventListener('pointerdown', (evt) => {
    const p = state.product;
    if (!p) return;
    if (state.pickingPivot) {
      const q = toCanvas(evt);
      applyPivotAtCanvas(q.x, q.y);
      return;
    }
    const s = toCanvas(evt);
    const o = { x: p.x, y: p.y };
    startDrag(evt, (e) => {
      const q = toCanvas(e);
      p.x = o.x + q.x - s.x;
      p.y = o.y + q.y - s.y;
      constrainProduct();
      syncMeasureToProduct();
      renderAll();
    });
  });

  /* ================= Interactions: chrome (measure + product corners + reference edit) ================= */
  el.chrome.addEventListener('pointerdown', (evt) => {
    if (state.pickingPivot) {
      const q = toCanvas(evt);
      applyPivotAtCanvas(q.x, q.y);
      return;
    }
    const role = evt.target.dataset && evt.target.dataset.role;
    if (!role) return;
    const m = state.measure;

    if (role === 'h-move') {
      const s = toCanvas(evt);
      const all = state.editTarget === 'all';
      const tgt = all ? state.human : state.parts[state.editTarget];
      const o = all ? { x: tgt.x, y: tgt.y } : { x: tgt.dx, y: tgt.dy };
      startDrag(evt, (e) => {
        const q = toCanvas(e);
        let dx = q.x - s.x, dy = q.y - s.y;
        if (all) { tgt.x = o.x + dx; tgt.y = o.y + dy; }
        else {
          // part offsets live inside the whole-reference scale
          tgt.dx = o.x + dx / state.human.scale;
          tgt.dy = o.y + dy / state.human.scale;
        }
        renderAll();
      });
    } else if (role === 'm-top') {
      startDrag(evt, (e) => {
        let y = toCanvas(e).y;
        // Floor line stays on the human-scale floor
        m.snap = true;
        m.baseY = floorY();
        if (e.shiftKey) {
          y = m.baseY - Math.round(cmFromPx(m.baseY - y) * 2) / 2 * pxPerCm();
        }
        m.followProduct = false;
        m.topY = clamp(y, -200, m.baseY);
        renderAll();
      });
    } else if (role === 'm-base') {
      // Floor line is fixed — ignore base drags
      return;
    } else if (role === 'm-move') {
      const s = toCanvas(evt);
      const o = { x: m.x };
      startDrag(evt, (e) => {
        const q = toCanvas(e);
        m.x = clamp(o.x + q.x - s.x, 0, W);
        m.snap = true;
        m.baseY = floorY();
        renderAll();
      });
    } else if (role.indexOf('p-') === 0) {
      const v = visRect();
      if (!v) return;
      const piv = ensurePivot(state.product);
      const c = role.slice(2);
      const west = c.indexOf('w') >= 0;
      const north = c.indexOf('n') >= 0;
      const cornerX = west ? v.x : v.x + v.w;
      const cornerY = north ? v.y : v.y + v.h;
      const anchor = pivotCanvas();
      const startDist = Math.max(1, Math.hypot(cornerX - anchor.x, cornerY - anchor.y));
      const startLink = state.linkedHumanScale;
      const startLogicalVw = v.w / startLink;
      const startLogicalVh = v.h / startLink;
      startDrag(evt, (e) => {
        const q = toCanvas(e);
        const k = Math.hypot(q.x - anchor.x, q.y - anchor.y) / startDist;
        if (k < 0.03) return;
        // Keep pivot fixed on the floor while scaling
        applyProductVisWithLink(
          startLogicalVw * k, startLogicalVh * k,
          anchor.x, floorY(), piv.fx, piv.fy
        );
        pinPivotToFloor();
        syncMeasureToProduct();
        renderAll();
      });
    }
  });

  // Allow clicking empty canvas / scene while picking a pivot
  el.scene.addEventListener('pointerdown', (evt) => {
    if (!state.pickingPivot || !state.product) return;
    const q = toCanvas(evt);
    applyPivotAtCanvas(q.x, q.y);
  });

  // Pivot zoom loupe follows the pointer while picking
  el.box.addEventListener('pointermove', (evt) => {
    if (!state.pickingPivot) return;
    updatePivotLoupe(evt);
  });
  el.box.addEventListener('pointerleave', () => {
    if (!state.pickingPivot) return;
    hidePivotLoupe();
  });

  /* ================= Interactions: arrows (same behaviour as mdim-editor) ================= */
  el.arrows.addEventListener('pointerdown', (evt) => {
    const t = evt.target;
    if (!t || !t.closest) return;
    const g = t.closest('.mdim-arrow');
    if (!g) return;
    const id = g.dataset.id;
    const role = t.dataset.role || 'move';
    const arrow = findArrow(id);
    if (!arrow) return;
    state.selectedId = id;
    const rect = el.arrows.getBoundingClientRect();
    const pt = (e) => ({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    const start = pt(evt);
    const orig = { cx: arrow.cx, cy: arrow.cy };
    renderArrows();
    renderArrowPanel();
    if (typeof state.onArrowsChange === 'function') {
      try { state.onArrowsChange({ selectedId: state.selectedId, arrows: state.doc.arrows, mutated: false }); } catch (_) { /* */ }
    }

    let moved = false;
    startDrag(evt, (e) => {
      moved = true;
      const q = pt(e);
      const w = state.displayW || 1;
      if (role === 'move') {
        arrow.cx = clamp(orig.cx + (q.x - start.x) / w, 0, 1);
        arrow.cy = clamp(orig.cy + (q.y - start.y) / w, 0, 1);
      } else if (role === 'end1' || role === 'end2') {
        const cx = orig.cx * w;
        const cy = orig.cy * w;
        arrow.length = clamp(Math.hypot(q.x - cx, q.y - cy) * 2 / w, 0.04, 1.2);
        if (e.altKey) {
          const ang = Math.atan2(q.y - cy, q.x - cx) * 180 / Math.PI;
          arrow.rotation = M.applyRotationRules(role === 'end1' ? ang + 180 : ang, e.shiftKey);
        }
      } else if (role === 'rotate') {
        const cx = arrow.cx * w;
        const cy = arrow.cy * w;
        const a = Math.atan2(q.y - cy, q.x - cx) * 180 / Math.PI;
        arrow.rotation = M.applyRotationRules(a + 90, e.shiftKey);
      }
      renderArrows();
      syncSelectedFields(true);
    }, () => {
      renderArrowPanel();
      if (typeof state.onArrowsChange === 'function') {
        try { state.onArrowsChange({ selectedId: state.selectedId, arrows: state.doc.arrows, mutated: moved }); } catch (_) { /* */ }
      }
    });
  });

  el.stage.addEventListener('pointerdown', (evt) => {
    if (evt.target.closest && evt.target.closest('.mdim-arrow')) return;
    if (state.selectedId) {
      state.selectedId = null;
      renderArrows();
      renderArrowPanel();
      if (typeof state.onArrowsChange === 'function') {
        try { state.onArrowsChange({ selectedId: null, arrows: state.doc.arrows, mutated: false }); } catch (_) { /* */ }
      }
    }
  });

  /* ================= Panel bindings ================= */
  el.chkGuides.addEventListener('change', () => { state.showGuides = el.chkGuides.checked; renderChrome(); });
  el.chkRef.addEventListener('change', renderScene);
  el.refOpacity.addEventListener('input', renderScene);
  el.chkGlow.addEventListener('change', renderScene);

  el.chkUnlock.addEventListener('change', () => { state.humanLocked = !el.chkUnlock.checked; renderAll(); });
  el.editTargetSel.addEventListener('change', () => { state.editTarget = el.editTargetSel.value; renderAll(); });
  function setTargetField(field, value) {
    if (state.editTarget === 'all') {
      if (field === 'x') state.human.x = value;
      else if (field === 'y') state.human.y = value;
      else if (value > 0.05) state.human.scale = value;
    } else {
      const p = state.parts[state.editTarget];
      if (field === 'x') p.dx = value;
      else if (field === 'y') p.dy = value;
      else if (value > 0.05) p.s = value;
    }
    renderAll();
  }
  el.partDx.addEventListener('input', () => setTargetField('x', num(el.partDx.value, targetValues().x)));
  el.partDy.addEventListener('input', () => setTargetField('y', num(el.partDy.value, targetValues().y)));
  el.partScale.addEventListener('input', () => setTargetField('s', num(el.partScale.value, targetValues().s * 100) / 100));
  el.btnHumanReset.addEventListener('click', () => {
    state.human = humanDefault();
    state.parts = partsDefault();
    state.linkedHumanScale = 1;
    state.editTarget = 'all';
    renderAll();
  });

  el.btnRemoveBg.addEventListener('click', () => { removeProductBackground(); });
  el.chkShowOrig.addEventListener('change', () => {
    if (!state.product) return;
    state.product.showOrig = el.chkShowOrig.checked;
    renderAll();
  });

  el.chkTrim.addEventListener('change', () => {
    const p = state.product;
    if (!p) return;
    // Keep the pivot fixed on canvas when trim mode changes
    const before = pivotCanvas(p);
    p.trimOn = el.chkTrim.checked;
    if (before && p.pivot) {
      p.x = before.x - p.pivot.fx * p.w;
      p.y = before.y - p.pivot.fy * p.h;
    }
    constrainProduct();
    syncMeasureToProduct();
    renderAll();
  });

  el.fitCm.addEventListener('input', () => {
    if (!state.product) return;
    const cm = readRealHeightCm();
    if (cm <= 0) return;
    // After pivot: scale product to Real height and set the ruler/guide to the same cm
    // (later this value will come from the sheet)
    scaleProductToHeightCm(cm);
    renderAll();
  });

  el.btnSetPivot.addEventListener('click', () => {
    if (!state.product || state.bgBusy) return;
    beginPivotPick('Click the pivot point on the product (floor contact).');
    renderAll();
  });

  el.btnCenter.addEventListener('click', () => {
    if (!state.product) return;
    centerProductInRightSpace();
    renderAll();
  });

  el.btnGround.addEventListener('click', () => {
    if (!state.product) return;
    placePivotOnFloor();
    renderAll();
  });

  el.chkSnap.addEventListener('change', () => {
    // Floor line is always locked to the human-scale floor
    state.measure.snap = true;
    el.chkSnap.checked = true;
    const h = state.measure.baseY - state.measure.topY;
    state.measure.baseY = floorY();
    state.measure.topY = state.measure.baseY - h;
    renderAll();
  });
  el.lineCm.addEventListener('input', () => {
    const cm = num(el.lineCm.value, null);
    if (cm == null) return;
    state.measure.followProduct = false;
    state.measure.baseY = floorY();
    state.measure.topY = floorY() - pxFromCm(cm);
    state.measure.snap = true;
    renderChrome();
  });
  el.btnAlign.addEventListener('click', () => {
    // One-shot match; does not resume auto-follow
    applyMeasureToProductOnce();
    state.measure.followProduct = false;
    renderAll();
  });
  el.btnLineReset.addEventListener('click', () => {
    resetMeasure();
    state.measure.followProduct = false;
    renderAll();
  });

  /* Product data + arrows */
  function readFields() {
    const f = state.doc.fields;
    f.productSize = el.fSize.value;
    f.productDimensions = el.fDims.value;
    f.productWeightKg = el.fWeight.value;
    f.productCapacity = el.fCap.value;
  }

  function rebuildArrows(keepPositions) {
    readFields();
    const res = M.collectLabelsFromFields(state.doc.fields, {});
    state.doc.arrows = M.buildArrowsFromLabels(res.labels, state.doc.arrows, keepPositions);
    el.arrowNote.textContent = res.omittedVolume.length
      ? 'Volume omitted (3+ linear dimensions): ' + res.omittedVolume.join(', ')
      : '';
    if (!findArrow(state.selectedId)) state.selectedId = null;
    renderArrows();
    renderArrowPanel();
  }

  el.btnRebuild.addEventListener('click', () => rebuildArrows(false));
  [el.fSize, el.fDims, el.fWeight, el.fCap].forEach((i) => {
    i.addEventListener('change', () => rebuildArrows(false));
  });

  el.selLabel.addEventListener('input', () => {
    const a = findArrow(state.selectedId);
    if (!a) return;
    a.label = el.selLabel.value;
    renderArrows();
  });
  el.selLabel.addEventListener('change', renderArrowPanel);
  el.selRotation.addEventListener('input', () => {
    const a = findArrow(state.selectedId);
    if (!a) return;
    a.rotation = M.normalizeDeg(num(el.selRotation.value, a.rotation));
    renderArrows();
  });
  el.selLength.addEventListener('input', () => {
    const a = findArrow(state.selectedId);
    if (!a) return;
    a.length = clamp(num(el.selLength.value, a.length), 0.02, 1.2);
    renderArrows();
  });
  el.btnFlip.addEventListener('click', () => {
    const a = findArrow(state.selectedId);
    if (!a) return;
    a.textSide = (a.textSide != null ? a.textSide : 1) * -1;
    renderArrows();
  });

  function bindStyle(input, key, min, max) {
    input.addEventListener('input', () => {
      const v = num(input.value, null);
      if (v == null) return;
      state.doc.style[key] = clamp(v, min, max);
      renderArrows();
    });
  }
  bindStyle(el.styleFontSize, 'fontSize', 8, 120);
  bindStyle(el.styleStroke, 'strokeWidth', 0.5, 20);
  bindStyle(el.styleHead, 'arrowHead', 4, 60);

  /* ================= File input / drop ================= */
  el.fileImage.addEventListener('change', () => {
    const f = el.fileImage.files && el.fileImage.files[0];
    if (f) loadProductFile(f);
    el.fileImage.value = '';
  });
  ['dragenter', 'dragover'].forEach((t) => el.stage.addEventListener(t, (e) => {
    e.preventDefault();
    el.stage.classList.add('is-dragover');
  }));
  ['dragleave', 'drop'].forEach((t) => el.stage.addEventListener(t, (e) => {
    e.preventDefault();
    el.stage.classList.remove('is-dragover');
  }));
  el.stage.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    if (typeof state.onStageDrop === 'function') {
      try {
        if (state.onStageDrop(f) === true) return;
      } catch (_) { /* */ }
    }
    loadProductFile(f);
  });

  /* ================= Export ================= */
  function canvasToPngBlob(canvas) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/png');
      } catch (err) { reject(err); }
    });
  }

  /** Build the full reference canvas (grey + human + product + arrows). */
  async function buildExportCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = W;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, W, W);

    // Prefer Answerly plate when Canvas Extension has returned — keep human + scale text.
    if (state.answerlyOutput && state.answerlyOutput.url) {
      ctx.drawImage(await loadImage(state.answerlyOutput.url), 0, 0, W, W);
    } else {
      const p = state.product;
      if (p) {
        if (p.cutoutUrl && p.showOrig !== false) {
          ctx.globalAlpha = 0.5;
          ctx.drawImage(await loadImage(p.url), p.x, p.y, p.w, p.h);
          ctx.globalAlpha = 1;
          ctx.drawImage(await loadImage(p.cutoutUrl), p.x, p.y, p.w, p.h);
        } else {
          ctx.drawImage(await loadImage(p.cutoutUrl || p.url), p.x, p.y, p.w, p.h);
        }
      }
    }
    // Human figure + ruler / 6 ft text (never guides).
    const hImg = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(humanSvgString()));
    ctx.drawImage(hImg, 0, 0, W, W);

    if (!state.hideLabels) {
      state.doc.arrows.forEach((a) => {
        if (a.visible === false) return;
        M.drawArrowOnCanvas(ctx, a, state.doc.style, W);
      });
    }
    return canvas;
  }

  async function exportPngBlob() {
    return canvasToPngBlob(await buildExportCanvas());
  }

  /** Full reference export (grey canvas + human + product + arrows). */
  async function exportPng() {
    const canvas = await buildExportCanvas();

    download(await canvasToPngBlob(canvas), 'human-ref-3000.png');
  }

  /** Centre + sit on floor without changing scale (same as the two panel buttons). */
  function alignProductForAnswerly() {
    const p = state.product;
    if (!p) return;
    ensurePivot(p);
    // Floor, then centre, then floor again so constrain cannot leave the pivot off the floor
    placePivotOnFloor();
    centerProductInRightSpace();
    placePivotOnFloor();
  }

  /**
   * Answerly asset: floor + centre only (does not change scale).
   * Transparent 3000×3000 with the **original** dropped/base image at full opacity
   * (not the cutout) — same as standalone "Download for Answerly".
   */
  async function buildAnswerlyCanvas() {
    const p = state.product;
    if (!p) throw new Error('No product image loaded');
    // Always the dragged/dropped original — never the isolated cutout.
    const src = p.url;
    if (!src) throw new Error('No product image to export');

    alignProductForAnswerly();
    renderAll();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const img = await loadImage(src);
    const x = state.product.x;
    const y = state.product.y;
    const w = state.product.w;
    const h = state.product.h;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = W;
    const ctx = canvas.getContext('2d', { alpha: true });
    ctx.clearRect(0, 0, W, W);
    ctx.globalAlpha = 1;
    ctx.drawImage(img, x, y, w, h);
    return canvas;
  }

  async function exportAnswerlyPngBlob() {
    return canvasToPngBlob(await buildAnswerlyCanvas());
  }

  async function exportAnswerlyPng() {
    const p = state.product;
    if (!p) throw new Error('No product image loaded');
    const canvas = await buildAnswerlyCanvas();
    const base = (p.fileName || 'product').replace(/\.[^.]+$/, '');
    download(await canvasToPngBlob(canvas), base + '-answerly.png');
    setBgFeedback('Answerly PNG ready — centred + on floor applied, scale unchanged.', false);
  }

  function clearAnswerlyOutput() {
    const ao = state.answerlyOutput;
    if (ao && ao.revoke && ao.url) {
      try { URL.revokeObjectURL(ao.url); } catch (_) { /* */ }
    }
    state.answerlyOutput = null;
    const answerlyEl = document.getElementById('hr-answerly-out');
    if (answerlyEl) {
      answerlyEl.removeAttribute('href');
      try { answerlyEl.removeAttributeNS('http://www.w3.org/1999/xlink', 'href'); } catch (_) { /* */ }
      answerlyEl.setAttribute('visibility', 'hidden');
    }
  }

  function clearProduct() {
    setPickingPivot(false);
    if (state.product) revokeProductUrls(state.product);
    state.product = null;
    state.pendingProduct = null;
    state.linkedHumanScale = 1;
    state.productImgCache = { url: null, cutoutUrl: null, orig: null, cutout: null };
  }

  /**
   * Playground: load Answerly plate on the canvas with the human figure + scale text.
   * Guides stay off; measure labels unlock for adjustment.
   */
  async function showAnswerlyOutputOnly(blobOrUrl) {
    setPickingPivot(false);
    let url = '';
    let revoke = false;
    if (typeof blobOrUrl === 'string') {
      url = blobOrUrl;
    } else {
      url = URL.createObjectURL(blobOrUrl);
      revoke = true;
    }
    try {
      const img = await loadImage(url);
      if (state.answerlyOutput && state.answerlyOutput.revoke && state.answerlyOutput.url) {
        try { URL.revokeObjectURL(state.answerlyOutput.url); } catch (_) { /* */ }
      }
      state.answerlyOutput = {
        url: url,
        revoke: revoke,
        natW: img.naturalWidth,
        natH: img.naturalHeight
      };
      state.hideLabels = false;
      state.showGuides = false;
      if (el.chkGuides) el.chkGuides.checked = false;
      renderAll();
      fitBoxToStage();
    } catch (err) {
      if (revoke) {
        try { URL.revokeObjectURL(url); } catch (_) { /* */ }
      }
      throw err;
    }
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function bindAnswerly(btn) {
    if (!btn) return;
    btn.addEventListener('click', () => {
      exportAnswerlyPng().catch((err) => {
        alert('Answerly download failed: ' + (err && err.message ? err.message : err));
      });
    });
  }
  bindAnswerly(el.btnAnswerly);
  bindAnswerly(el.btnAnswerlyPanel);

  el.btnExport.addEventListener('click', () => {
    exportPng().catch((err) => {
      alert('Export failed: ' + (err && err.message ? err.message : err)
        + '\nIf you opened this page from file://, serve the folder over http and try again.');
    });
  });

  /* ================= JSON save / load ================= */
  function toJson() {
    readFields();
    const p = state.product;
    return {
      version: 1,
      kind: 'human-ref',
      workspaceSize: W,
      humanRef: {
        x: state.human.x, y: state.human.y, scale: state.human.scale, pxPerCm: pxPerCm(),
        linkedHumanScale: state.linkedHumanScale,
        parts: JSON.parse(JSON.stringify(state.parts))
      },
      product: p ? {
        fileName: p.fileName, x: p.x, y: p.y, w: p.w, h: p.h, trimOn: p.trimOn,
        pivot: p.pivot ? { fx: p.pivot.fx, fy: p.pivot.fy } : null,
        heightCm: cmFromPx(visRect().h)
      } : null,
      measure: Object.assign({}, state.measure),
      sourceFields: Object.assign({}, state.doc.fields),
      arrows: state.doc.arrows,
      style: state.doc.style
    };
  }

  el.btnSaveJson.addEventListener('click', () => {
    download(new Blob([JSON.stringify(toJson(), null, 2)], { type: 'application/json' }), 'human-ref.json');
  });
  el.btnLoadJson.addEventListener('click', () => el.fileJson.click());
  el.fileJson.addEventListener('change', async () => {
    const f = el.fileJson.files && el.fileJson.files[0];
    el.fileJson.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.humanRef) {
        state.human = { x: num(d.humanRef.x, 0), y: num(d.humanRef.y, 0), scale: num(d.humanRef.scale, 1) };
        state.linkedHumanScale = clamp(num(d.humanRef.linkedHumanScale, 1), 0.05, 1);
        if (d.humanRef.parts) {
          PART_KEYS.forEach((k) => {
            const p = d.humanRef.parts[k];
            if (p) state.parts[k] = { vis: p.vis !== false, dx: num(p.dx, 0), dy: num(p.dy, 0), s: num(p.s, 1) };
          });
        }
      }
      if (d.measure) Object.assign(state.measure, d.measure);
      if (d.sourceFields) {
        state.doc.fields = Object.assign(state.doc.fields, d.sourceFields);
        el.fSize.value = state.doc.fields.productSize || '';
        el.fDims.value = state.doc.fields.productDimensions || '';
        el.fWeight.value = state.doc.fields.productWeightKg || '';
        el.fCap.value = state.doc.fields.productCapacity || '';
      }
      if (Array.isArray(d.arrows)) state.doc.arrows = d.arrows.slice(0, M.MAX_ARROWS);
      if (d.style) state.doc.style = Object.assign({}, M.DEFAULT_STYLE, d.style);
      state.selectedId = null;
      if (d.product) {
        if (state.product) { applyProductTransform(d.product); constrainProduct(); }
        else state.pendingProduct = d.product;
      }
      renderAll();
      renderArrowPanel();
    } catch (err) {
      alert('Could not load JSON: ' + (err && err.message ? err.message : err));
    }
  });

  /* ================= Fit canvas to available screen space ================= */
  function fitBoxToStage() {
    if (!el.stage || !el.box) return;
    const pad = 8;
    const sw = Math.max(120, el.stage.clientWidth - pad * 2);
    const sh = Math.max(120, el.stage.clientHeight - pad * 2);
    const side = Math.max(160, Math.min(sw, sh));
    el.box.style.width = side + 'px';
    el.box.style.height = side + 'px';
  }

  /* ================= Init ================= */
  // ResizeObserver is attached in boot() so playground remounts rebind correctly.
  if (!window.HUMAN_REF_DEFER_INIT) {
    window.addEventListener('resize', function () {
      fitBoxToStage();
      renderArrows();
    });
  }

  let booted = false;
  let stageResizeObs = null;
  let humanLoadPromise = null;
  function whenHumanLoaded() {
    return humanLoadPromise || Promise.resolve();
  }
  function boot() {
    // Playground re-creates / re-parents the stage; always refresh element refs.
    if (!rebindDom()) {
      console.warn('[human-ref] boot skipped — stage DOM missing');
      return null;
    }
    if (booted) {
      if (typeof ResizeObserver !== 'undefined' && el.stage) {
        try {
          if (stageResizeObs) stageResizeObs.disconnect();
          stageResizeObs = new ResizeObserver(function () {
            fitBoxToStage();
            renderArrows();
          });
          stageResizeObs.observe(el.stage);
        } catch (_) { /* */ }
      }
      fitBoxToStage();
      renderAll();
      return window.HumanRef;
    }
    resetMeasure();
    buildPartRows();
    humanLoadPromise = loadHuman();
    fitBoxToStage();
    renderAll();
    renderArrowPanel();
    if (typeof ResizeObserver !== 'undefined' && el.stage) {
      stageResizeObs = new ResizeObserver(function () {
        fitBoxToStage();
        renderArrows();
      });
      stageResizeObs.observe(el.stage);
    }
    booted = true;
    return window.HumanRef;
  }

  // Debug / playground hook
  window.HumanRef = {
    state, pxPerCm, floorY, loadProductFile, alignToProduct, exportPng, exportPngBlob, visRect,
    removeProductBackground, scaleProductToHeightCm, beginPivotPick, setPickingPivot, pivotCanvas,
    productSideCenter, alignProductToSideCenterAndFloor, centerProductInRightSpace,
    placePivotOnFloor, readRealHeightCm, fitBoxToStage, exportAnswerlyPng, exportAnswerlyPngBlob,
    showAnswerlyOutputOnly: showAnswerlyOutputOnly,
    clearAnswerlyOutput: clearAnswerlyOutput,
    clearProduct: clearProduct,
    snapshotProductState: snapshotProductState,
    rebindDom: rebindDom,
    whenHumanLoaded: whenHumanLoaded,
    boot: boot, renderArrowPanel: renderArrowPanel, renderAll: renderAll
  };

  // Standalone page boots immediately; playground sets HUMAN_REF_DEFER_INIT and calls boot().
  if (!window.HUMAN_REF_DEFER_INIT) boot();
})();
