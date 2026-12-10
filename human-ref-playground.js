/*! Human Reference workbench for MTS Primary / Replacement (wr-main).
 *  Mirrors M-DIM chrome: base pick, labels, Rebuild / + Add, Apply to export.
 *  Stage engine lives in human-ref/human-ref.js (persistent DOM so re-renders keep state).
 */
(function (global) {
  'use strict';

  const C = () => global.MdimCore;
  const LAYOUT_VERSION = 1;
  const ASSET_BASE = 'human-ref/';
  const LS_BASE_PREFIX = 'playground.hr.baseKey:';

  let host = null;
  let live = null;
  let persistent = null; // keeps #stage / SVG alive across workspace re-renders
  let scriptPromise = null;
  /** @type {Map<string, object>} ean|baseKey → snapshot (png/cutout blobs + pose) */
  const productCache = new Map();
  let heightScaleTimer = null;
  /** EAN currently bound to the live engine (persistent stage). */
  let boundEan = '';

  function cacheKey(ean, baseKey) {
    return String(ean || '') + '|' + String(baseKey || '');
  }

  function forgetProductCache(ean, baseKey) {
    if (!ean) return;
    if (baseKey) productCache.delete(cacheKey(ean, baseKey));
    else {
      const prefix = String(ean) + '|';
      Array.from(productCache.keys()).forEach(function (k) {
        if (String(k).indexOf(prefix) === 0) productCache.delete(k);
      });
    }
  }

  function getBoundEan() {
    return boundEan;
  }

  /** Drop Answerly plate + product from the live engine when switching EAN. */
  function resetEngineForEan(ean) {
    const next = String(ean || '');
    const HR = global.HumanRef;
    if (boundEan && next && boundEan !== next && HR) {
      if (typeof HR.clearAnswerlyOutput === 'function') HR.clearAnswerlyOutput();
      if (typeof HR.clearProduct === 'function') HR.clearProduct();
      else if (HR.state) {
        HR.state.answerlyOutput = null;
        HR.state.product = null;
        HR.state.linkedHumanScale = 1;
      }
      if (HR.state) {
        HR.state.hideLabels = true;
        HR.state.showGuides = true;
      }
      if (typeof HR.renderAll === 'function') {
        try { HR.renderAll(); } catch (_) { /* */ }
      }
    }
    if (next) boundEan = next;
  }

  function readStoredBaseKey(ean) {
    try { return localStorage.getItem(LS_BASE_PREFIX + String(ean || '')) || ''; }
    catch (_) { return ''; }
  }

  function writeStoredBaseKey(ean, key) {
    try {
      if (!ean) return;
      if (key) localStorage.setItem(LS_BASE_PREFIX + String(ean), String(key));
      else localStorage.removeItem(LS_BASE_PREFIX + String(ean));
    } catch (_) { /* */ }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sizeLabelFromTask(t) {
    const w = String((t && t.sizeW) || '').trim();
    const d = String((t && t.sizeD) || '').trim();
    const h = String((t && t.sizeHt) || '').trim();
    const parts = [w, d, h].filter(Boolean);
    if (parts.length) return parts.join(' × ') + (parts.length ? ' cm' : '');
    return String((t && t.size) || '').trim();
  }

  function isMtsTask(t) {
    return !!(t && t.catalog === 'mts') ||
      (typeof document !== 'undefined' && document.body && document.body.classList.contains('catalog-mts'));
  }

  /** MTS: flat horizontal labels + larger gap from the arrow shaft. */
  function labelStyleExtras(t) {
    if (isMtsTask(t)) return { textOffset: 72, textFlat: true };
    return { textOffset: 50, textFlat: false };
  }

  function stepState(ctx) {
    const hasBase = !!ctx.hasBase;
    const hasCutout = !!ctx.hasCutout;
    const pivotSet = !!ctx.pivotSet;
    const answerlyReady = !!ctx.answerlyReady;
    const dimsReady = !!ctx.dimsReady;
    const busyExt = !!ctx.extensionBusy;
    // 1 Remove BG (once) → 2 Set pivot → 3 Canvas extension → 4 Fix dims → 5 Apply
    const s1Done = hasCutout;
    const s2Done = s1Done && pivotSet;
    const s3Done = s2Done && answerlyReady;
    const s4Done = s3Done && dimsReady;
    const s1Active = hasBase && !s1Done;
    const s2Active = s1Done && !s2Done;
    const s3Active = s2Done && !s3Done && !busyExt;
    const s4Active = s3Done && !s4Done;
    const s5Active = s4Done;
    return {
      hasBase: hasBase,
      busyExt: busyExt,
      steps: [
        { id: 'remove-bg', n: 1, line1: 'Remove BG', line2: '', done: s1Done, active: s1Active, once: true },
        { id: 'set-pivot', n: 2, line1: 'Set pivot', line2: '', done: s2Done, active: s2Active, once: false },
        { id: 'canvas-extension', n: 3, line1: 'Canvas', line2: busyExt ? 'running…' : 'extension', done: s3Done, active: s3Active, once: false, busy: busyExt },
        { id: 'fix-dims', n: 4, line1: 'Fix', line2: 'dimensions', done: s4Done, active: s4Active, once: false },
        { id: 'apply-export', n: 5, line1: 'Apply', line2: 'to export', done: false, active: s5Active, once: false }
      ]
    };
  }

  function stepHelperHtml(ctx) {
    if (!ctx.hasBase) {
      return '<span class="hr-steps-helper-step">Step 1</span> — Select a base image to start.';
    }
    if (!ctx.hasCutout) {
      return '<span class="hr-steps-helper-step">Step 1</span> — Click Remove BG to isolate the product.';
    }
    if (!ctx.pivotSet) {
      return '<span class="hr-steps-helper-step">Step 2</span> — Click canvas to set pivot point.';
    }
    if (!ctx.answerlyReady) {
      return '<span class="hr-steps-helper-step">Step 3</span> — Pick model/quality, then run Canvas extension.';
    }
    if (!ctx.dimsReady) {
      return '<span class="hr-steps-helper-step">Step 4</span> — Fix dimension labels, then Apply to export.';
    }
    return '<span class="hr-steps-helper-step">Step 5</span> — Click Apply to export when ready.';
  }

  function stepsHtml(ctx) {
    const st = stepState(ctx);
    const checkSvg = '<svg class="hr-step-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
    const lockSvg = '<svg class="hr-step-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';
    const items = st.steps.map(function (s) {
      const locked = !s.active && !s.done;
      const cls = 'hr-step' +
        (s.done ? ' is-done' : '') +
        (s.active ? ' is-active' : '') +
        (locked ? ' is-locked' : '') +
        (s.once && s.done ? ' is-once-done' : '') +
        (s.id === 'apply-export' ? ' is-final' : '');
      const canClick = (s.active || (s.done && !s.once)) && !s.busy;
      const badge = s.done
        ? '<span class="hr-step-badge">' + checkSvg + '</span>'
        : '<span class="hr-step-badge">' + s.n + '</span>';
      // Keep the original second-line label text even after completion (check badge marks done).
      const sub = s.line2 ? '<span class="hr-step-sub">' + esc(s.line2) + '</span>' : '';
      return '<li class="hr-step-item">' +
        '<button type="button" class="' + cls + '" data-hr="' + esc(s.id) + '"' +
          (s.active ? ' aria-current="step"' : '') +
          (canClick ? '' : ' disabled') + '>' +
          '<span class="hr-step-main">' +
            badge +
            '<span class="hr-step-text">' +
              '<span class="hr-step-title">' + esc(s.line1) + '</span>' +
              sub +
            '</span>' +
          '</span>' +
          (locked ? lockSvg : '') +
        '</button>' +
      '</li>';
    }).join('');
    return '' +
      '<section class="hr-steps-bar" aria-label="Workflow steps" data-hr-steps>' +
        '<ol class="hr-steps-grid" role="list">' + items + '</ol>' +
        '<p class="hr-steps-helper" data-hr-hint>' + stepHelperHtml(ctx) + '</p>' +
      '</section>';
  }

  function ensureDraft(ws, t) {
    const Core = C();
    const styleXtra = labelStyleExtras(t);
    if (!ws.hrDraft) {
      const doc = Core.emptyDoc();
      doc.ean = String((t && t.ean) || ws.ean || '');
      doc.kind = 'human-ref';
      doc.sourceFields = {
        productSize: sizeLabelFromTask(t),
        productDimensions: '',
        productWeightKg: '',
        productCapacity: ''
      };
      const packed = Core.collectLabelsFromFields(doc.sourceFields, { includeVolume: false });
      doc.omittedVolume = packed.omittedVolume.slice();
      doc.arrows = Core.buildArrowsFromLabels(packed.labels, [], false);
      doc.layoutVersion = LAYOUT_VERSION;
      doc.style = Object.assign({}, Core.DEFAULT_STYLE, doc.style || {}, styleXtra);
      ws.hrDraft = doc;
    } else {
      ws.hrDraft.ean = String((t && t.ean) || ws.hrDraft.ean || '');
      ws.hrDraft.kind = 'human-ref';
      ws.hrDraft.sourceFields = {
        productSize: sizeLabelFromTask(t),
        productDimensions: '',
        productWeightKg: '',
        productCapacity: ''
      };
      if (ws.hrDraft.layoutVersion !== LAYOUT_VERSION ||
          (!ws.hrDraft._userCleared && (!ws.hrDraft.arrows || !ws.hrDraft.arrows.length))) {
        const packed = Core.collectLabelsFromFields(ws.hrDraft.sourceFields, { includeVolume: false });
        ws.hrDraft.omittedVolume = packed.omittedVolume.slice();
        ws.hrDraft.arrows = Core.buildArrowsFromLabels(packed.labels, [], false);
        ws.hrDraft.layoutVersion = LAYOUT_VERSION;
      }
      ws.hrDraft.style = Object.assign({}, Core.DEFAULT_STYLE, ws.hrDraft.style || {}, styleXtra);
    }
    return ws.hrDraft;
  }

  /** Photoshoot LSH FURNITURE HT is centimetres. Prefer sizeHt; else last part of "W × D × HT". */
  function rawHeightFromTask(t) {
    const ht = String((t && t.sizeHt) || '').trim();
    if (ht) return ht;
    const size = String((t && t.size) || '').trim();
    if (!size) return '';
    const parts = size.split(/\s*[×xX]\s*/).map(function (p) { return p.trim(); }).filter(Boolean);
    if (parts.length >= 3) return parts[parts.length - 1];
    const nums = size.match(/\d+(?:\.\d+)?/g);
    if (nums && nums.length) return nums[nums.length - 1];
    return '';
  }

  function parseHeightCm(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    if (global.PrimaryPromptCore && typeof global.PrimaryPromptCore.mtsParseHeightCm === 'function') {
      // Sheet Product Size cm HT — unitless means cm.
      const withUnit = /mm|cm|m\b|in|ft|feet|inch/i.test(s) ? s : (s + ' cm');
      const cm = global.PrimaryPromptCore.mtsParseHeightCm(withUnit);
      if (cm != null && isFinite(cm) && cm > 0) return String(Math.round(cm * 10) / 10);
    }
    const n = parseFloat(s.replace(/[^\d.]/g, ''));
    if (!isFinite(n) || n <= 0) return '';
    if (/mm\b/i.test(s)) return String(Math.round((n / 10) * 10) / 10);
    return String(Math.round(n * 10) / 10);
  }

  function heightCmFromTask(t) {
    return parseHeightCm(rawHeightFromTask(t));
  }

  /** Effective height: workspace override (cm) else sheet Product Size cm HT. */
  function effectiveHeightCm(ws, t) {
    const override = ws && ws.hrHeightCm != null && String(ws.hrHeightCm).trim() !== ''
      ? String(ws.hrHeightCm).trim()
      : '';
    if (override) {
      const n = parseFloat(override.replace(/[^\d.]/g, ''));
      if (isFinite(n) && n > 0) return String(Math.round(n * 10) / 10);
    }
    return heightCmFromTask(t);
  }

  function applyHeightToEngine(cm) {
    const HR = global.HumanRef;
    const n = Number(cm);
    if (!HR || !HR.state || !HR.state.product || !isFinite(n) || n <= 0) return false;
    const fit = persistent && persistent.querySelector('#fit-cm');
    if (fit) fit.value = String(n);
    try {
      if (typeof HR.scaleProductToHeightCm === 'function') HR.scaleProductToHeightCm(n);
      if (typeof HR.renderAll === 'function') HR.renderAll();
      return true;
    } catch (err) {
      console.warn('[human-ref] scale height', err);
      return false;
    }
  }

  async function rememberCurrentProduct() {
    const HR = global.HumanRef;
    if (!HR || !host || !host.workspace) return;
    const baseKey = host.workspace.hrBaseKey;
    const ean = host.workspace.ean || (host.task && host.task.ean);
    if (!baseKey || !ean || typeof HR.snapshotProductState !== 'function') return;
    try {
      const snap = await HR.snapshotProductState();
      if (snap && snap.pngBlob) {
        snap.pivotSet = !!host.workspace.hrPivotSet;
        productCache.set(cacheKey(ean, baseKey), snap);
      }
    } catch (_) { /* */ }
  }

  function stageMarkup() {
    return '' +
      '<div class="hr-stage" id="stage">' +
        '<div class="hr-box" id="box">' +
          '<svg id="scene" class="hr-layer" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 3000" preserveAspectRatio="none" overflow="hidden">' +
            '<defs>' +
              '<clipPath id="canvas-clip"><rect x="0" y="0" width="3000" height="3000" /></clipPath>' +
              '<filter id="hr-glow" x="-10%" y="-10%" width="120%" height="120%">' +
                '<feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#000" flood-opacity="0.7" />' +
              '</filter>' +
            '</defs>' +
            '<g clip-path="url(#canvas-clip)">' +
              '<rect id="bg-fill" x="0" y="0" width="3000" height="3000" fill="#e6e6e6" />' +
              '<image id="bg-ref" x="0" y="0" width="3000" height="3000" preserveAspectRatio="none" visibility="hidden" />' +
              '<g id="product-group" visibility="hidden">' +
                '<image id="product-orig" preserveAspectRatio="none" opacity="0.5" />' +
                '<image id="product" preserveAspectRatio="none" />' +
              '</g>' +
              '<g id="human"></g>' +
            '</g>' +
          '</svg>' +
          '<svg id="arrows" class="hr-layer hr-arrows" xmlns="http://www.w3.org/2000/svg" overflow="hidden"></svg>' +
          '<svg id="chrome" class="hr-layer hr-chrome" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 3000" preserveAspectRatio="none" overflow="hidden"></svg>' +
          '<div class="hr-empty" id="empty-hint">Select a base image to start.</div>' +
          '<div class="hr-bg-overlay" id="bg-overlay" hidden>' +
            '<div class="hr-bg-overlay-card">' +
              '<div class="hr-spinner" aria-hidden="true"></div>' +
              '<p id="bg-overlay-text">Removing background…</p>' +
            '</div>' +
          '</div>' +
          '<div class="hr-pivot-loupe" id="pivot-loupe" hidden>' +
            '<canvas id="pivot-loupe-canvas" width="180" height="180"></canvas>' +
            '<div class="hr-pivot-loupe-cross" aria-hidden="true"></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      // Hidden stubs so human-ref.js el.* lookups do not throw in playground mode
      '<div class="hr-engine-stubs" hidden aria-hidden="true">' +
        '<input type="checkbox" id="chk-guides" checked />' +
        '<input type="checkbox" id="chk-ref" />' +
        '<input type="range" id="ref-opacity" value="60" />' +
        '<span id="ref-opacity-val"></span>' +
        '<div id="wrap-ref-opacity"></div>' +
        '<input type="checkbox" id="chk-glow" />' +
        '<input type="checkbox" id="chk-unlock" />' +
        '<div id="human-fields"></div>' +
        '<select id="edit-target"><option value="all">all</option></select>' +
        '<div id="part-rows"></div>' +
        '<input type="number" id="part-dx" /><input type="number" id="part-dy" /><input type="number" id="part-scale" />' +
        '<button type="button" id="btn-human-reset"></button>' +
        '<p id="calib-info"></p>' +
        '<input type="checkbox" id="chk-trim" checked />' +
        '<p id="product-info"></p>' +
        '<button type="button" id="btn-remove-bg"></button>' +
        '<input type="checkbox" id="chk-show-orig" checked />' +
        '<div id="wrap-show-orig"></div>' +
        '<p id="bg-status"></p>' +
        '<input type="number" id="fit-cm" />' +
        '<button type="button" id="btn-set-pivot"></button>' +
        '<button type="button" id="btn-center"></button>' +
        '<button type="button" id="btn-ground"></button>' +
        '<button type="button" id="btn-answerly"></button>' +
        '<button type="button" id="btn-answerly-panel"></button>' +
        '<button type="button" id="btn-export"></button>' +
        '<input type="checkbox" id="chk-snap" checked disabled />' +
        '<input type="number" id="line-cm" />' +
        '<button type="button" id="btn-align"></button>' +
        '<button type="button" id="btn-line-reset"></button>' +
        '<input type="text" id="field-size" />' +
        '<input type="text" id="field-dimensions" />' +
        '<input type="text" id="field-weight" />' +
        '<input type="text" id="field-capacity" />' +
        '<button type="button" id="btn-rebuild"></button>' +
        '<p id="arrow-note"></p>' +
        '<div id="arrow-list"></div>' +
        '<span id="arrow-count-label"></span>' +
        '<div id="selected-empty"></div>' +
        '<div id="selected-fields" hidden>' +
          '<input type="text" id="sel-label" />' +
          '<input type="number" id="sel-rotation" />' +
          '<input type="number" id="sel-length" />' +
          '<button type="button" id="btn-flip"></button>' +
        '</div>' +
        '<input type="number" id="style-font-size" />' +
        '<input type="number" id="style-stroke" />' +
        '<input type="number" id="style-head" />' +
        '<input type="file" id="file-image" accept="image/*" />' +
        '<input type="file" id="file-json" accept="application/json,.json" />' +
        '<button type="button" id="btn-load-json"></button>' +
        '<button type="button" id="btn-save-json"></button>' +
      '</div>';
  }

  function ensurePersistent() {
    if (persistent && persistent.isConnected) return persistent;
    persistent = document.getElementById('hr-persistent-host');
    if (!persistent) {
      persistent = document.createElement('div');
      persistent.id = 'hr-persistent-host';
      persistent.className = 'hr-persistent-host';
      persistent.hidden = true;
      persistent.innerHTML = stageMarkup();
      document.body.appendChild(persistent);
    }
    return persistent;
  }

  function loadEngineScript() {
    if (global.HumanRef && global.HumanRef.state) return Promise.resolve();
    if (scriptPromise) return scriptPromise;
    global.HUMAN_REF_ASSET_BASE = ASSET_BASE;
    global.HUMAN_REF_DEFER_INIT = true;
    scriptPromise = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = ASSET_BASE + 'human-ref.js?v=14';
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('Could not load human-ref.js')); };
      document.head.appendChild(s);
    });
    return scriptPromise;
  }

  function labelsUnlocked(ws) {
    // Labels only after Answerly Canvas Extension output is back on the canvas.
    return !!(ws && ws.hrAnswerlyReady);
  }

  function syncDraftIntoEngine(draft) {
    const HR = global.HumanRef;
    if (!HR || !HR.state || !draft) return;
    const unlocked = labelsUnlocked(host && host.workspace);
    HR.state.hideLabels = !unlocked;
    HR.state.doc.fields = Object.assign({}, draft.sourceFields || {});
    // Keep draft arrows in workspace, but only draw them after Canvas Extension.
    HR.state.doc.arrows = unlocked ? (draft.arrows || []).slice() : [];
    HR.state.doc.style = Object.assign({}, (C() && C().DEFAULT_STYLE) || {}, draft.style || {});
    if (unlocked && typeof HR.renderArrowPanel === 'function') {
      try { HR.renderArrowPanel(); } catch (_) { /* */ }
    }
    if (typeof HR.renderAll === 'function') {
      try { HR.renderAll(); } catch (_) { /* */ }
    } else if (HR.state.product && typeof HR.fitBoxToStage === 'function') {
      try { HR.fitBoxToStage(); } catch (_) { /* */ }
    }
  }

  function pullDraftFromEngine(ws) {
    const HR = global.HumanRef;
    if (!HR || !HR.state || !ws || !ws.hrDraft) return;
    // Never overwrite draft arrows with [] while labels are still locked (pre-Answerly).
    if (labelsUnlocked(ws)) {
      ws.hrDraft.arrows = (HR.state.doc.arrows || []).slice();
    }
    ws.hrDraft.style = Object.assign({}, HR.state.doc.style || {});
    ws.hrDraft.sourceFields = Object.assign({}, HR.state.doc.fields || {});
  }

  function mainHtml(ctx) {
    const draft = ensureDraft(ctx.workspace, ctx.task);
    const bases = ctx.baseOptions || [];
    const sheetHeightCm = heightCmFromTask(ctx.task);
    const heightCm = ctx.heightCm != null && String(ctx.heightCm).trim() !== ''
      ? String(ctx.heightCm)
      : effectiveHeightCm(ctx.workspace, ctx.task);
    const canvasReady = !!ctx.canvasReady;
    const answerlyReady = !!ctx.answerlyReady;
    const hasCutout = !!ctx.hasCutout;
    const hasBase = !!ctx.hasBase;
    const pivotSet = !!ctx.pivotSet;
    const busyExt = !!ctx.extensionBusy;
    const flipIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 8h10M7 8l3-3M7 8l3 3M17 16H7M17 16l-3-3M17 16l-3 3"/></svg>';
    const xIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>';

    const arrowCards = (draft.arrows || []).map(function (a, idx) {
      return '<div class="mdim-label-card' + (live && live.selectedId === a.id ? ' is-active' : '') + '" data-hr-arrow="' + esc(a.id) + '">' +
        '<div class="mdim-label-row">' +
          '<span class="mdim-label-idx">' + (idx + 1) + '</span>' +
          '<input type="text" class="mdim-label-input" data-hr-label="' + esc(a.id) + '" value="' + esc(a.label) + '">' +
          '<button type="button" class="mdim-icon-btn' + (Number(a.textSide) < 0 ? ' is-on' : '') +
            '" data-hr-flip-btn="' + esc(a.id) + '" title="Flip text side" aria-label="Flip text side">' + flipIcon + '</button>' +
          '<button type="button" class="mdim-icon-btn mdim-icon-danger" data-hr-remove="' + esc(a.id) +
            '" title="Remove" aria-label="Remove">' + xIcon + '</button>' +
        '</div>' +
      '</div>';
    }).join('');

    const shotBases = (bases || []).filter(function (b) { return String(b.value) !== '__custom__'; });
    const baseOpts = shotBases.map(function (b) {
      return '<option value="' + esc(String(b.value)) + '"' +
        (String(b.value) === String(ctx.selectedBase || '') ? ' selected' : '') + '>' +
        esc(b.label) + '</option>';
    }).join('');

    const maxIcon = ctx.mainMax
      ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9H4v5M15 15h5v-5M4 9l5 5M20 15l-5-5"/></svg>'
      : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"/></svg>';

    const modelOpts = (ctx.modelOptions || []).map(function (opt) {
      const id = opt[0] || opt.id || '';
      const lab = opt[1] || opt.label || id;
      const isNew = /nano-banana-3/i.test(String(id));
      const inner = isNew
        ? '<span class="wr-model-opt-text">' + esc(lab) + '</span><span class="wr-model-new-pill">NEW</span>'
        : esc(lab);
      return '<option value="' + esc(id) + '"' +
        (id === (ctx.savedModel || '') ? ' selected' : '') + '>' + inner + '</option>';
    }).join('');
    const extReady = hasCutout && pivotSet; // Canvas Extension unlocked
    const qualityBlock = ctx.qualityHtml || '';
    const thinkingBlock = ctx.thinkingHtml || '';
    const savedSize = ctx.savedSize || '1K';
    const sizeOpts = ['1K', '2K', '4K'].map(function (sz) {
      return '<option value="' + sz + '"' + (sz === savedSize ? ' selected' : '') + '>' + sz + '</option>';
    }).join('');

    const resetIcon = '<svg class="hr-reset-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path></svg>';

    return '' +
      '<div class="mdim-workbench hr-workbench" data-hr-root>' +
        '<div class="mdim-toolbar hr-toolbar">' +
          '<label class="mdim-base-pick">Base image ' +
            '<select data-hr-base>' +
              '<option value="">— Select generated shot —</option>' +
              baseOpts +
            '</select>' +
          '</label>' +
          '<label class="hr-height-chip" title="' +
            (answerlyReady
              ? 'Click Set pivot or Reset to rescale before Canvas extension.'
              : 'Default from Photoshoot LSH FURNITURE · Product Size cm HT. Edit to rescale.') + '">' +
            'Height' +
            '<input type="number" class="hr-height-input" data-hr-height-input' +
              ' min="5" max="400" step="0.1" inputmode="decimal"' +
              ' value="' + esc(heightCm || '') + '"' +
              ' placeholder="' + esc(sheetHeightCm || 'cm') + '"' +
              (answerlyReady ? ' disabled' : '') +
              ' aria-label="Product height in centimetres">' +
            '<span class="hr-height-unit">cm</span>' +
          '</label>' +
          '<button type="button" class="wr-icon-btn" data-hr="toggle-main-max" title="' +
            (ctx.mainMax ? 'Exit large editor' : 'Enlarge Human Reference') +
            '" aria-label="' + (ctx.mainMax ? 'Exit large editor' : 'Enlarge Human Reference') + '">' +
            maxIcon +
          '</button>' +
          '<button type="button" class="hr-step-reset" data-hr="reset-sequence" title="Restart Human Reference steps"' +
            (hasBase ? '' : ' disabled') + '>' +
            resetIcon + 'Reset' +
          '</button>' +
        '</div>' +
        stepsHtml(ctx) +
        '<div class="mdim-body">' +
          '<div class="mdim-stage-wrap">' +
            '<div class="mdim-stage hr-stage-slot' + (hasBase ? '' : ' is-empty') + '" data-hr-stage-slot></div>' +
          '</div>' +
          '<aside class="mdim-side">' +
            '<div class="wr-card-label">Labels</div>' +
            (answerlyReady
              ? ('<div class="mdim-label-list" data-hr-list>' +
                  (arrowCards || '<p class="muted">No measures from Photoshoot sheet</p>') +
                '</div>' +
                '<div class="mdim-side-actions">' +
                  '<button type="button" class="wr-text-btn" data-hr="rebuild" title="Reset labels from Photoshoot size">Rebuild</button>' +
                  '<button type="button" class="wr-text-btn" data-hr="add-label">+ Add</button>' +
                '</div>')
              : '<p class="muted mdim-hint" data-hr-labels-locked>Labels appear after Canvas extension returns.</p>') +
            (extReady
              ? ('<div class="hr-gen-settings" data-hr-gen-settings>' +
                  '<div class="wr-card-label">Canvas extension</div>' +
                  '<label class="wr-model-label">Model <select class="wr-model-select hr-model-select" data-hr-model>' +
                    '<button><selectedcontent></selectedcontent></button>' +
                    modelOpts +
                  '</select></label>' +
                  '<div class="hr-gen-row">' +
                    '<label class="wr-size-label">Image size <select class="wr-size-select hr-size-select" data-hr-size>' +
                      sizeOpts +
                    '</select></label>' +
                    qualityBlock +
                    thinkingBlock +
                  '</div>' +
                  (answerlyReady
                    ? '<button type="button" class="tp-btn tp-btn-ghost wr-annotate-btn" data-ws="annotate-out"' +
                        ' title="Paint an area to change and fine-tune this output">' +
                        'Annotate<span class="wr-model-new-pill">NEW</span>' +
                      '</button>'
                    : '') +
                '</div>')
              : '') +
          '</aside>' +
        '</div>' +
      '</div>';
  }

  function refreshSide(root) {
    if (!live || !root || !host) return;
    const list = root.querySelector('[data-hr-list]');
    if (!list) return;
    const draft = live.draft;
    const flipIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 8h10M7 8l3-3M7 8l3 3M17 16H7M17 16l-3-3M17 16l-3 3"/></svg>';
    const xIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>';
    list.innerHTML = (draft.arrows || []).map(function (a, idx) {
      return '<div class="mdim-label-card' + (live.selectedId === a.id ? ' is-active' : '') + '" data-hr-arrow="' + esc(a.id) + '">' +
        '<div class="mdim-label-row">' +
          '<span class="mdim-label-idx">' + (idx + 1) + '</span>' +
          '<input type="text" class="mdim-label-input" data-hr-label="' + esc(a.id) + '" value="' + esc(a.label) + '">' +
          '<button type="button" class="mdim-icon-btn' + (Number(a.textSide) < 0 ? ' is-on' : '') +
            '" data-hr-flip-btn="' + esc(a.id) + '" title="Flip text side">' + flipIcon + '</button>' +
          '<button type="button" class="mdim-icon-btn mdim-icon-danger" data-hr-remove="' + esc(a.id) +
            '" title="Remove">' + xIcon + '</button>' +
        '</div></div>';
    }).join('') || '<p class="muted">No measures from Photoshoot sheet</p>';
  }

  function syncApplyVisibility(root) {
    /* Apply lives in the step rail; no separate toolbar button. */
  }

  function markDimsReady(root) {
    if (host && host.workspace && host.workspace.hrDimsReady) return;
    if (host && host.workspace) host.workspace.hrDimsReady = true;
    if (host && host.onDimsReady) {
      host.onDimsReady();
      return;
    }
    if (!root) return;
    const fix = root.querySelector('[data-hr="fix-dims"]');
    const apply = root.querySelector('[data-hr="apply-export"]');
    if (fix) {
      fix.classList.add('is-done');
      fix.classList.remove('is-active');
    }
    if (apply) {
      apply.disabled = false;
      apply.classList.add('is-active');
      apply.classList.remove('is-locked');
    }
  }

  function runResetSequence() {
    const msg = 'Reset Human Reference steps?\n\nThis clears background removal, pivot, Canvas Extension output, and returns you to step 1. The base image stays.\n\nThis cannot be undone.';
    if (!window.confirm(msg)) return;
    if (host && host.onResetSequence) host.onResetSequence();
  }

  function bindInteractions(root) {
    if (!root || !live) return;

    root.onclick = function (evt) {
      const t = evt.target && evt.target.closest && evt.target.closest('[data-hr], [data-hr-flip-btn], [data-hr-remove], [data-hr-arrow]');
      if (!t) return;
      if (t.getAttribute('data-hr') === 'remove-bg') {
        evt.preventDefault();
        if (t.disabled) return;
        runRemoveBackground(root);
        return;
      }
      if (t.getAttribute('data-hr') === 'set-pivot') {
        evt.preventDefault();
        if (t.disabled) return;
        const HR = global.HumanRef;
        if (HR && HR.state && HR.state.product && typeof HR.beginPivotPick === 'function') {
          // If Canvas Extension output is currently covering the canvas, return to product + guides for pivot picking.
          if (HR.state.answerlyOutput && HR.state.answerlyOutput.url) {
            if (typeof HR.clearAnswerlyOutput === 'function') HR.clearAnswerlyOutput();
            else HR.state.answerlyOutput = null;
            HR.state.showGuides = true;
            HR.state.hideLabels = true;
            if (host && host.workspace) {
              host.workspace.hrAnswerlyReady = false;
              host.workspace.hrDimsReady = false;
            }
          }
          HR.beginPivotPick('Click the pivot point on the product (floor contact).');
          if (typeof HR.renderAll === 'function') HR.renderAll();
        } else if (host && host.onToast) {
          host.onToast('Load a base image first.', false);
        }
        return;
      }
      if (t.getAttribute('data-hr') === 'canvas-extension') {
        evt.preventDefault();
        if (t.disabled) return;
        runCanvasExtension(root);
        return;
      }
      if (t.getAttribute('data-hr') === 'fix-dims') {
        evt.preventDefault();
        if (t.disabled) return;
        markDimsReady(root);
        const list = root.querySelector('[data-hr-list] input, [data-hr-label]');
        if (list && list.focus) list.focus();
        if (host && host.onToast) {
          host.onToast('Adjust dimension labels, then Apply to export.', false);
        }
        return;
      }
      if (t.getAttribute('data-hr') === 'apply-export') {
        evt.preventDefault();
        if (t.disabled) return;
        if (host && host.onApplyExport) host.onApplyExport();
        return;
      }
      if (t.getAttribute('data-hr') === 'reset-sequence') {
        evt.preventDefault();
        runResetSequence();
        return;
      }
      if (t.getAttribute('data-hr') === 'toggle-main-max') {
        evt.preventDefault();
        if (host && host.onToggleMainMax) host.onToggleMainMax();
        return;
      }
      if (t.getAttribute('data-hr') === 'rebuild') {
        evt.preventDefault();
        rebuildLabels(root);
        return;
      }
      if (t.getAttribute('data-hr') === 'add-label') {
        evt.preventDefault();
        addLabel(root);
        return;
      }
      const flipId = t.getAttribute('data-hr-flip-btn');
      if (flipId) {
        evt.preventDefault();
        const arrow = (live.draft.arrows || []).find(function (a) { return a.id === flipId; });
        if (arrow) {
          arrow.textSide = Number(arrow.textSide) < 0 ? 1 : -1;
          if (host && host.workspace && host.workspace.hrAnswerlyReady) markDimsReady(root);
          syncDraftIntoEngine(live.draft);
          if (host && host.onDraftChange) host.onDraftChange(live.draft);
          refreshSide(root);
        }
        return;
      }
      const remId = t.getAttribute('data-hr-remove');
      if (remId) {
        evt.preventDefault();
        live.draft.arrows = (live.draft.arrows || []).filter(function (a) { return a.id !== remId; });
        if (!live.draft.arrows.length) live.draft._userCleared = true;
        if (live.selectedId === remId) live.selectedId = null;
        syncDraftIntoEngine(live.draft);
        if (host && host.onDraftChange) host.onDraftChange(live.draft);
        refreshSide(root);
        return;
      }
      // Don't rebuild the list when the click landed on an input — that steals focus mid-type.
      if (evt.target && evt.target.closest && evt.target.closest('input, textarea, select')) {
        const cardHit = evt.target.closest('[data-hr-arrow]');
        if (cardHit) live.selectedId = cardHit.getAttribute('data-hr-arrow');
        return;
      }
      const card = t.closest('[data-hr-arrow]');
      if (card) {
        const id = card.getAttribute('data-hr-arrow');
        if (live.selectedId === id) {
          const inp = card.querySelector('[data-hr-label]');
          if (inp) inp.focus();
          return;
        }
        live.selectedId = id;
        refreshSide(root);
        const inp = root.querySelector('[data-hr-label="' + id + '"]');
        if (inp) {
          inp.focus();
          inp.select();
        }
      }
    };

    root.onchange = function (evt) {
      const sel = evt.target && evt.target.closest && evt.target.closest('[data-hr-base]');
      if (sel && host && host.onBaseChange) {
        host.onBaseChange(sel.value);
        return;
      }
      const heightIn = evt.target && evt.target.closest && evt.target.closest('[data-hr-height-input]');
      if (heightIn) {
        commitHeight(heightIn.value);
        return;
      }
      const modelSel = evt.target && evt.target.closest && evt.target.closest('[data-hr-model], .hr-model-select');
      if (modelSel && host && host.onModelChange) {
        host.onModelChange(modelSel.value);
        return;
      }
      const sizeSel = evt.target && evt.target.closest && evt.target.closest('[data-hr-size], .hr-size-select');
      if (sizeSel && host && host.onSizeChange) {
        host.onSizeChange(sizeSel.value);
        return;
      }
      const qualitySel = evt.target && evt.target.closest && evt.target.closest('.wr-quality-select');
      if (qualitySel && host && host.onQualityChange) {
        host.onQualityChange(qualitySel.value);
      }
    };

    root.oninput = function (evt) {
      const heightIn = evt.target && evt.target.closest && evt.target.closest('[data-hr-height-input]');
      if (heightIn) {
        if (host && host.workspace) host.workspace.hrHeightCm = heightIn.value;
        clearTimeout(heightScaleTimer);
        heightScaleTimer = setTimeout(function () {
          commitHeight(heightIn.value, { quiet: true });
        }, 180);
        return;
      }
      const input = evt.target && evt.target.closest && evt.target.closest('[data-hr-label]');
      if (!input) return;
      if (host && host.workspace && host.workspace.hrAnswerlyReady) markDimsReady(root);
      const id = input.getAttribute('data-hr-label');
      const arrow = (live.draft.arrows || []).find(function (a) { return a.id === id; });
      if (!arrow) return;
      arrow.label = input.value;
      live.selectedId = id;
      syncDraftIntoEngine(live.draft);
      if (host && host.onDraftChange) host.onDraftChange(live.draft);
    };

    root.onkeydown = function (evt) {
      const input = evt.target && evt.target.closest && evt.target.closest('[data-hr-label]');
      if (!input) return;
      if (evt.key === 'Enter') {
        evt.preventDefault();
        const inputs = Array.prototype.slice.call(root.querySelectorAll('[data-hr-label]'));
        const idx = inputs.indexOf(input);
        const next = inputs[idx + 1] || inputs[0];
        if (next) {
          next.focus();
          next.select();
        }
      }
    };
  }

  function rebuildLabels(root) {
    const Core = C();
    if (!Core || !live) return;
    const packed = Core.collectLabelsFromFields(live.draft.sourceFields || {}, { includeVolume: false });
    live.draft.omittedVolume = packed.omittedVolume.slice();
    live.draft.arrows = Core.buildArrowsFromLabels(packed.labels, [], false);
    live.draft._userCleared = false;
    live.draft.layoutVersion = LAYOUT_VERSION;
    live.selectedId = null;
    syncDraftIntoEngine(live.draft);
    if (host && host.onDraftChange) host.onDraftChange(live.draft);
    refreshSide(root);
  }

  function addLabel(root) {
    const Core = C();
    if (!Core || !live) return;
    const n = (live.draft.arrows || []).length + 1;
    const layout = Core.defaultArrowLayout(n, (live.draft.arrows || []).map(function (a) { return a.label; }).concat(['']));
    const pose = layout[layout.length - 1] || { cx: 0.5, cy: 0.5, length: 0.25, rotation: 0, textSide: 1 };
    const id = 'arrow-' + n + '-' + Date.now().toString(36);
    live.draft.arrows = (live.draft.arrows || []).concat([{
      id: id,
      label: '',
      cx: pose.cx, cy: pose.cy, length: pose.length, rotation: pose.rotation,
      textSide: pose.textSide != null ? pose.textSide : 1,
      visible: true
    }]);
    live.selectedId = id;
    syncDraftIntoEngine(live.draft);
    if (host && host.onDraftChange) host.onDraftChange(live.draft);
    refreshSide(root);
    requestAnimationFrame(function () {
      const inp = root && root.querySelector('[data-hr-label="' + id + '"]');
      if (inp) {
        inp.focus();
        inp.select();
      }
    });
  }

  function commitHeight(raw, opts) {
    opts = opts || {};
    const n = parseFloat(String(raw == null ? '' : raw).replace(/[^\d.]/g, ''));
    if (!String(raw || '').trim()) {
      if (host && host.workspace) host.workspace.hrHeightCm = '';
      const sheet = effectiveHeightCm(host && host.workspace, host && host.task);
      if (sheet) applyHeightToEngine(sheet);
      if (host && host.onHeightChange && !opts.quiet) host.onHeightChange('');
      return;
    }
    if (!isFinite(n) || n <= 0) return;
    const cm = String(Math.round(n * 10) / 10);
    if (host && host.workspace) host.workspace.hrHeightCm = cm;
    applyHeightToEngine(cm);
    rememberCurrentProduct();
    if (host && host.onHeightChange && !opts.quiet) host.onHeightChange(cm);
  }

  async function runRemoveBackground(root) {
    const HR = global.HumanRef;
    if (!HR || !HR.state || !HR.state.product) {
      if (host && host.onToast) host.onToast('Select a base image first.', false);
      return;
    }
    if (HR.state.product.cutoutUrl) {
      if (host && host.onToast) host.onToast('Background already removed for this image.', false);
      return;
    }
    if (HR.state.bgBusy) {
      if (host && host.onToast) host.onToast('Background removal already running…', false);
      return;
    }
    const btn = root && root.querySelector('[data-hr="remove-bg"]');
    const btnTitle = btn && btn.querySelector('.hr-step-title');
    if (btn) {
      btn.disabled = true;
      if (btnTitle) btnTitle.textContent = 'Removing…';
    }
    if (host && host.onToast) {
      host.onToast('Removing background — first run may take a minute. Keep this tab open.', false);
    }
    try {
      await HR.removeProductBackground();
      if (host && host.workspace) host.workspace.hrHasCutout = true;
      if (HR.state && HR.state.product) HR.state.product.showOrig = true;
      if (typeof HR.fitBoxToStage === 'function') HR.fitBoxToStage();
      if (typeof HR.renderAll === 'function') HR.renderAll();
      if (host && host.onToast) host.onToast('Background removed — click canvas to set the pivot point.', false);
      syncRemoveBgBtn(root);
      // Cache after paint; do not block the UI on blob snapshot.
      setTimeout(function () { rememberCurrentProduct(); }, 100);
      // Update stepper (Step 1 done → Step 2 active); stage is stashed first so pickingPivot stays intact.
      if (host && host.onCutoutReady) host.onCutoutReady();
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        if (btnTitle) btnTitle.textContent = 'Remove BG';
      }
      if (host && host.onToast) {
        host.onToast((err && err.message) || 'Background removal failed.', false);
      }
      syncRemoveBgBtn(root);
    }
  }

  function syncRemoveBgBtn(root) {
    if (!root) return;
    const btn = root.querySelector('[data-hr="remove-bg"]');
    if (!btn) return;
    const HR = global.HumanRef;
    const hasCutout = !!(HR && HR.state && HR.state.product && HR.state.product.cutoutUrl);
    btn.disabled = hasCutout || !(HR && HR.state && HR.state.product);
    if (host && host.workspace) host.workspace.hrHasCutout = hasCutout;
  }

  function runCanvasExtension(root) {
    const HR = global.HumanRef;
    if (!HR || !HR.state || !HR.state.product) {
      if (host && host.onToast) host.onToast('Load a base image and set the pivot first.', false);
      return;
    }
    if (!HR.state.product.cutoutUrl) {
      if (host && host.onToast) host.onToast('Remove background before Canvas Extension.', false);
      return;
    }
    if (!(host && host.workspace && host.workspace.hrPivotSet)) {
      if (host && host.onToast) host.onToast('Set the pivot point first.', false);
      return;
    }
    if (host && host.onCanvasExtensionAnswerly) {
      host.onCanvasExtensionAnswerly();
      return;
    }
    if (host && host.onToast) host.onToast('Canvas Extension is not wired.', false);
  }

  async function exportAnswerlyPngBlob() {
    const HR = global.HumanRef;
    if (!HR || typeof HR.exportAnswerlyPngBlob !== 'function') {
      throw new Error('HumanRef.exportAnswerlyPngBlob missing');
    }
    return HR.exportAnswerlyPngBlob();
  }

  async function loadAnswerlyOutput(blob) {
    await bootEngine();
    const HR = global.HumanRef;
    if (!HR || typeof HR.showAnswerlyOutputOnly !== 'function') {
      throw new Error('HumanRef.showAnswerlyOutputOnly missing');
    }
    await HR.showAnswerlyOutputOnly(blob);
    if (host && host.workspace) {
      host.workspace.hrAnswerlyReady = true;
      host.workspace.hrCanvasReady = true;
    }
    if (live && live.draft) syncDraftIntoEngine(live.draft);
  }

  async function bootEngine() {
    ensurePersistent();
    await loadEngineScript();
    if (global.HumanRef && typeof global.HumanRef.boot === 'function') {
      global.HumanRef.boot();
      if (typeof global.HumanRef.whenHumanLoaded === 'function') {
        try { await global.HumanRef.whenHumanLoaded(); } catch (_) { /* */ }
      }
    } else if (!global.HumanRef || !global.HumanRef.state) {
      throw new Error('HumanRef engine failed to start');
    }
  }

  function attachStage(root) {
    const slot = root && root.querySelector('[data-hr-stage-slot]');
    const hostEl = ensurePersistent();
    if (!slot || !hostEl) return;
    // Reveal and move into the workbench slot
    hostEl.hidden = false;
    if (hostEl.parentElement !== slot) slot.appendChild(hostEl);
    const HR = global.HumanRef;
    if (HR) {
      if (typeof HR.rebindDom === 'function') HR.rebindDom();
      if (typeof HR.boot === 'function') HR.boot();
      requestAnimationFrame(function () {
        try {
          if (typeof HR.fitBoxToStage === 'function') HR.fitBoxToStage();
          if (typeof HR.renderAll === 'function') HR.renderAll();
        } catch (_) { /* */ }
      });
    }
  }

  function stashStage() {
    if (!persistent) persistent = document.getElementById('hr-persistent-host');
    if (!persistent) return;
    persistent.hidden = true;
    if (persistent.parentElement !== document.body) {
      document.body.appendChild(persistent);
    }
  }

  /**
   * Load a base image without auto BG remove. Reuses session cutout cache when available.
   * @param {File|Blob} file
   * @param {number|string} heightCm
   * @param {{ ean?: string, baseKey?: string }} [meta]
   */
  async function loadBaseFile(file, heightCm, meta) {
    meta = meta || {};
    await bootEngine();
    const HR = global.HumanRef;
    if (!HR || typeof HR.loadProductFile !== 'function') {
      throw new Error('HumanRef.loadProductFile missing');
    }
    const cm = Number(heightCm);
    const ean = meta.ean || (host && host.workspace && host.workspace.ean) || '';
    const baseKey = meta.baseKey || (host && host.workspace && host.workspace.hrBaseKey) || '';
    resetEngineForEan(ean);
    // Fresh base load always drops any prior Answerly plate for this session.
    if (typeof HR.clearAnswerlyOutput === 'function') HR.clearAnswerlyOutput();
    else if (HR.state) HR.state.answerlyOutput = null;
    if (HR.state) {
      HR.state.hideLabels = !(host && host.workspace && host.workspace.hrAnswerlyReady);
      HR.state.showGuides = true;
    }
    const key = cacheKey(ean, baseKey);
    // Cache is always EAN-scoped (ean|baseKey) — never reuse another product's cutout/pose.
    const cached = (ean && baseKey) ? productCache.get(key) : null;

    if (cached && cached.pngBlob) {
      HR.state.pendingProduct = cached.transform || null;
      if (cached.pivot) {
        HR.state.pendingProduct = Object.assign({}, HR.state.pendingProduct || {}, { pivot: cached.pivot });
      }
      await HR.loadProductFile(cached.pngBlob, {
        autoRemoveBg: false,
        cutoutBlob: cached.cutoutBlob || null,
        heightCm: isFinite(cm) && cm > 0 ? cm : (cached.heightCm || null)
      });
      if (cached.linkedHumanScale != null && HR.state) {
        HR.state.linkedHumanScale = cached.linkedHumanScale;
      }
      if (!cached.transform) {
        if (isFinite(cm) && cm > 0) applyHeightToEngine(cm);
        else if (cached.heightCm) applyHeightToEngine(cached.heightCm);
      } else {
        const fit = persistent && persistent.querySelector('#fit-cm');
        if (fit) fit.value = String(isFinite(cm) && cm > 0 ? cm : (cached.heightCm || ''));
      }
      if (typeof HR.renderAll === 'function') HR.renderAll();
      boundEan = String(ean || '');
      return { fromCache: true, hasCutout: !!cached.cutoutBlob, pivotSet: !!cached.pivotSet };
    }

    await HR.loadProductFile(file, {
      autoRemoveBg: false,
      heightCm: isFinite(cm) && cm > 0 ? cm : null
    });
    if (isFinite(cm) && cm > 0) applyHeightToEngine(cm);
    boundEan = String(ean || '');
    await rememberCurrentProduct();
    return { fromCache: false, hasCutout: false, pivotSet: false };
  }

  function wireEngineCallbacks(root) {
    const HR = global.HumanRef;
    if (!HR || !HR.state) return;
    HR.state.onStageDrop = function (file) {
      if (!file || !(file.type ? /^image\//.test(file.type) : true)) return false;
      const ws = host && host.workspace;
      const inPostExtension = !!(
        (ws && ws.hrAnswerlyReady) ||
        (HR.state && HR.state.answerlyOutput && HR.state.answerlyOutput.url)
      );
      if (inPostExtension) {
        // Steps 4–5: replace the Answerly output plate directly (no BG removal).
        loadAnswerlyOutput(file).then(function () {
          if (host && host.onAnswerlyPlateReplaced) host.onAnswerlyPlateReplaced(file);
          if (host && host.onToast) {
            host.onToast('Custom image loaded as Canvas extension output.', false);
          }
        }).catch(function (err) {
          if (host && host.onToast) {
            host.onToast((err && err.message) || 'Could not load custom image.', false);
          }
        });
        return true;
      }
      // Steps 1–3: allow normal product drop + BG removal; reset pivot so Step 2 re-runs on the new image.
      if (ws) {
        ws.hrPivotSet = false;
        ws.hrHasCutout = false;
      }
      return false;
    };
    HR.state.onCutoutReady = function () {
      rememberCurrentProduct();
      if (host && host.workspace) host.workspace.hrHasCutout = true;
      if (host && host.onCutoutReady) host.onCutoutReady();
    };
    HR.state.hideLabels = !labelsUnlocked(host && host.workspace);
    HR.state.onPivotSet = function () {
      if (host && host.workspace) host.workspace.hrPivotSet = true;
      rememberCurrentProduct();
      if (host && host.onPivotSet) host.onPivotSet();
    };
    HR.state.onArrowsChange = function (info) {
      if (!live || !host) return;
      if (info && 'selectedId' in info) live.selectedId = info.selectedId;
      if (info && Array.isArray(info.arrows) && labelsUnlocked(host.workspace)) {
        live.draft.arrows = info.arrows.slice();
      }
      const curRoot = (host && host.root) || root;
      refreshSide(curRoot);
      if (info && info.mutated) {
        if (host.onDraftChange) host.onDraftChange(live.draft);
        if (host.workspace && host.workspace.hrAnswerlyReady) {
          markDimsReady(curRoot);
        }
      }
    };
  }

  function mount(hostApi) {
    host = hostApi || null;
    const root = host && host.root;
    if (!root) return;
    const mountEan = String((host.workspace && host.workspace.ean) || (host.task && host.task.ean) || '');
    resetEngineForEan(mountEan);
    live = {
      draft: ensureDraft(host.workspace, host.task),
      selectedId: null
    };
    wireEngineCallbacks(root);
    bindInteractions(root);
    syncApplyVisibility(root);
    syncRemoveBgBtn(root);
    bootEngine().then(function () {
      if (!host || host.root !== root) return;
      wireEngineCallbacks(root);
      attachStage(root);
      syncDraftIntoEngine(live.draft);
      syncRemoveBgBtn(root);
      if (typeof global.HumanRef.fitBoxToStage === 'function') global.HumanRef.fitBoxToStage();
      if (typeof global.HumanRef.renderAll === 'function') global.HumanRef.renderAll();
    }).catch(function (err) {
      console.warn('[human-ref] mount', err);
      if (host && host.onToast) host.onToast((err && err.message) || 'Human Reference failed to load', false);
    });
  }

  function unmount() {
    rememberCurrentProduct();
    pullDraftFromEngine(host && host.workspace);
    stashStage();
    live = null;
    host = null;
  }

  async function exportPngBlob() {
    pullDraftFromEngine(host && host.workspace);
    syncDraftIntoEngine(host && host.workspace && host.workspace.hrDraft);
    const HR = global.HumanRef;
    if (!HR || typeof HR.exportPng !== 'function') throw new Error('HumanRef.exportPng missing');
    // Standalone exportPng downloads; prefer a blob API if present
    if (typeof HR.exportPngBlob === 'function') return HR.exportPngBlob();
    // Fallback: call export and hope — patch adds exportPngBlob
    throw new Error('HumanRef.exportPngBlob is required for playground Apply');
  }

  global.HumanRefPlayground = {
    LAYOUT_VERSION: LAYOUT_VERSION,
    ensureDraft: ensureDraft,
    heightCmFromTask: heightCmFromTask,
    effectiveHeightCm: effectiveHeightCm,
    parseHeightCm: parseHeightCm,
    readStoredBaseKey: readStoredBaseKey,
    writeStoredBaseKey: writeStoredBaseKey,
    applyHeightToEngine: applyHeightToEngine,
    mainHtml: mainHtml,
    mount: mount,
    unmount: unmount,
    stashStage: stashStage,
    syncRemoveBgBtn: syncRemoveBgBtn,
    loadBaseFile: loadBaseFile,
    exportPngBlob: exportPngBlob,
    exportAnswerlyPngBlob: exportAnswerlyPngBlob,
    loadAnswerlyOutput: loadAnswerlyOutput,
    getBoundEan: getBoundEan,
    resetEngineForEan: resetEngineForEan,
    forgetProductCache: forgetProductCache,
    syncDraftIntoEngine: syncDraftIntoEngine,
    pullDraftFromEngine: pullDraftFromEngine,
    refreshSide: refreshSide,
    rememberCurrentProduct: rememberCurrentProduct
  };
})(typeof window !== 'undefined' ? window : globalThis);
