/*! Independent standalone controller for Human Scale Reference (human-ref/index.html).
 *  Zero dependencies outside human-ref/. Zero database dependencies.
 *  Adapted from preview.html Human Scale Reference workbench UI.
 */
(function () {
  'use strict';

  const C = window.MdimCore;
  const HR = window.HumanRef;

  const APP_VERSION = '1.0';
  const ANSWERLY_SESSION_URL = 'https://answerly.livspace.com/api/auth/session';
  const ANSWERLY_WORKSPACE_ID = '00abf543-4fc6-4b57-b7c2-84c27d0cb14d';
  const REQUIRED_SETUP_VERSION = '1.0.1';
  const BRIDGE_BASE = (location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port === '5175'
    ? ''
    : 'http://127.0.0.1:5175';

  const LS_PROMPT = 'humanref.standalone.prompt';
  const LS_MODEL = 'humanref.standalone.model';
  const LS_SIZE = 'humanref.standalone.size';
  const LS_QUALITY = 'humanref.standalone.quality';
  const LS_TOKEN = 'humanref.standalone.token';

  const DEFAULT_PROMPT = `# IMAGE CANVAS EXTENSION — STRICT ORIGINAL IMAGE PRESERVATION

## 1. INPUT IMAGE

The supplied image contains an existing scene with a product and its background. Some areas of the canvas may be transparent or filled with solid black pixels because the image has been placed inside a larger canvas.

Identify these empty areas as the only regions that need editing.

- Transparent pixels represent empty canvas.
- Solid black padding connected to the outer canvas edges represents empty canvas when transparency is not preserved.
- The original visible image contains the product and its existing environment.

## 2. PRIMARY OBJECTIVE

Extend the existing background naturally into all empty or black canvas areas to fill the entire image.

Continue the existing scene outward from its visible boundaries, making the extended areas look like a seamless continuation of the original photograph.

**This is strictly a canvas extension task, not a new image generation or scene redesign task.**

## 3. ORIGINAL IMAGE PRESERVATION — HIGHEST PRIORITY

Preserve every existing visible pixel of the original image exactly as it is.

Do not modify, regenerate, retouch, enhance, replace, move, resize, or reinterpret any existing content.

This includes:
- Main product and all its details.
- Background, walls, floors, and surfaces.
- Existing objects, furniture, and props.
- Colours, materials, textures, and patterns.
- Lighting, shadows, reflections, and highlights.
- Camera angle, perspective, zoom, framing, and composition.

Do not make even minor visual changes to the existing image.

**Only the empty or black padding areas outside the original image may be generated.**

## 4. BACKGROUND EXTENSION

Continue the existing background into the empty canvas areas using the visual information available along the original image boundaries.

- Extend walls using matching colours, textures, gradients, and surface details.
- Extend flooring using matching materials, grain, patterns, plank direction, and perspective.
- Continue existing surfaces, transitions, edges, and architectural details naturally.
- Maintain consistent lighting, shadows, tonal variation, and photographic texture.
- Ensure seamless transitions between the original image and the extended areas.

The extension must look as though the original photograph was captured on a larger canvas.

Do not introduce any new visual elements or objects.

## 5. STRICT RESTRICTIONS

Do not:
- Add furniture, props, decorations, objects, or architectural elements.
- Invent new scene details or extend objects beyond what is visually supported.
- Change the product's appearance, position, scale, or orientation.
- Modify any existing background details.
- Zoom in, zoom out, crop, resize, or reframe the original image.
- Change the original image's aspect ratio or canvas dimensions.
- Replace the existing background with a newly generated environment.
- Add artificial patterns, repeated textures, or obvious cloning artefacts.

Do not fill empty areas with a flat colour when the surrounding scene clearly indicates a wall, floor, or other existing surface.

## 6. OUTPUT REQUIREMENTS

- Preserve the original canvas dimensions and aspect ratio.
- Keep the original image in exactly the same position and scale.
- Fill all transparent or designated black padding areas.
- Maintain seamless continuity between original and extended regions.
- Preserve the original product and environment without alteration.
- Produce a clean, photorealistic result with no visible extension boundaries.

## FINAL INSTRUCTION

**EXTEND THE CANVAS, NOT THE SCENE CONTENT.**

Keep the entire original image untouched. Generate pixels only in the empty canvas areas, continuing the existing background naturally.

The final result must be identical to the original wherever image content already exists, with only the previously empty areas filled.`;

  const FALLBACK_MODELS = [
    { id: 'gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image' },
    { id: 'gemini-3-pro-image', label: 'Gemini 3 Pro Image' },
    { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1' },
    { id: 'openai/gpt-image-2.5-sunburst', label: 'GPT Image 2.5 Sunburst', qualityOptions: ['low', 'medium', 'high', 'max'] },
    { id: 'krea/krea-2-large', label: 'Krea 2 Large (1 ref)' },
    { id: 'xai/grok-imagine', label: 'Grok Imagine (1 ref)' }
  ];

  const $ = (id) => document.getElementById(id);
  const el = {
    btnBridgeChip: $('btn-bridge-chip'),
    bridgeDot: $('bridge-dot'),
    bridgeChipText: $('bridge-chip-text'),
    btnSetupWarn: $('btn-setup-warn'),
    btnSettings: $('btn-settings'),
    settingsMenu: $('settings-menu'),
    menuSetup: $('menu-setup'),
    menuSetupSub: $('menu-setup-sub'),
    menuAnswerly: $('menu-answerly'),
    menuAnswerlySub: $('menu-answerly-sub'),
    menuPrompt: $('menu-prompt'),
    menuPromptSub: $('menu-prompt-sub'),

    fileDropInput: $('file-drop-input'),
    fileChip: $('file-chip'),
    toolbarHeight: $('toolbar-height'),
    btnResetSteps: $('btn-reset-steps'),

    stepsGrid: $('steps-grid'),
    stepsHelper: $('steps-helper'),
    stage: $('stage'),

    labelsLocked: $('labels-locked'),
    labelsPanel: $('labels-panel'),
    sizeInput: $('size-input'),
    btnRebuildLabels: $('btn-rebuild-labels'),
    labelList: $('label-list'),
    btnAddLabel: $('btn-add-label'),

    genSettings: $('gen-settings'),
    extModel: $('ext-model'),
    extSize: $('ext-size'),
    wrapExtQuality: $('wrap-ext-quality'),
    extQuality: $('ext-quality'),
    btnEditPromptInline: $('btn-edit-prompt-inline'),
    btnAnswerlyInline: $('btn-answerly-inline'),
    extStatus: $('ext-status'),

    setupModal: $('setup-modal'),
    setupClose: $('setup-close'),
    setupCancel: $('setup-cancel'),
    setupOpenToken: $('setup-open-token'),
    setupVersionPill: $('setup-version-pill'),
    setupUpdateBanner: $('setup-update-banner'),
    setupUpdateMsg: $('setup-update-msg'),

    answerlyModal: $('answerly-modal'),
    answerlyForm: $('answerly-form'),
    answerlyClose: $('answerly-close'),
    answerlyCancel: $('answerly-cancel'),
    answerlyStatus: $('answerly-status'),
    answerlyHint: $('answerly-hint'),
    answerlyToken: $('answerly-token'),
    answerlyConnectBridge: $('answerly-connect-bridge'),
    answerlyOpenSession: $('answerly-open-session'),
    answerlyClear: $('answerly-clear'),
    answerlySave: $('answerly-save'),

    promptModal: $('prompt-modal'),
    promptForm: $('prompt-form'),
    promptClose: $('prompt-close'),
    promptCancel: $('prompt-cancel'),
    promptTextarea: $('prompt-textarea'),
    promptReset: $('prompt-reset'),
    promptSave: $('prompt-save'),

    toast: $('toast')
  };

  const app = {
    hasImage: false,
    fileName: '',
    lastFile: null,
    removingBg: false,
    hasCutout: false,
    pivotSet: false,
    extensionBusy: false,
    extensionStatus: '',
    answerlyReady: false,
    dimsReady: false,
    heightCm: '',
    selectedArrowId: null,
    draft: null,
    models: FALLBACK_MODELS.slice(),
    bridgeHealth: null,
    toastTimer: null,
    heightTimer: null
  };

  /* ================= Utilities ================= */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg, ms) {
    if (!el.toast) return;
    el.toast.textContent = String(msg || '');
    el.toast.hidden = !msg;
    clearTimeout(app.toastTimer);
    if (msg) {
      app.toastTimer = setTimeout(() => { el.toast.hidden = true; }, ms || 3800);
    }
  }

  function getStoredPrompt() {
    try {
      const saved = localStorage.getItem(LS_PROMPT);
      if (saved && saved.trim()) return saved;
    } catch (_) { /* */ }
    return DEFAULT_PROMPT;
  }

  function hasCustomPrompt() {
    try {
      const saved = localStorage.getItem(LS_PROMPT);
      return !!(saved && saved.trim() && saved.trim() !== DEFAULT_PROMPT.trim());
    } catch (_) { return false; }
  }

  function updatePromptMenuSub() {
    if (!el.menuPromptSub) return;
    el.menuPromptSub.textContent = hasCustomPrompt() ? 'Custom prompt active' : 'Default prompt (click to edit)';
  }

  function ensureDraft() {
    if (app.draft) return app.draft;
    const doc = C.emptyDoc();
    doc.kind = 'human-ref';
    doc.sourceFields = { productSize: '', productDimensions: '', productWeightKg: '', productCapacity: '' };
    doc.arrows = [];
    doc.style = Object.assign({}, C.DEFAULT_STYLE, { textOffset: 72, textFlat: true });
    app.draft = doc;
    return doc;
  }

  function syncDraftIntoEngine() {
    if (!HR || !HR.state) return;
    const draft = ensureDraft();
    HR.state.hideLabels = !app.answerlyReady;
    HR.state.doc.fields = Object.assign({}, draft.sourceFields || {});
    HR.state.doc.arrows = app.answerlyReady ? (draft.arrows || []).slice() : [];
    HR.state.doc.style = Object.assign({}, C.DEFAULT_STYLE, draft.style || {});
    if (typeof HR.renderAll === 'function') HR.renderAll();
  }

  /* ================= Step rail ================= */
  function hasValidHeight() {
    const v = parseFloat(String(el.toolbarHeight && el.toolbarHeight.value || '').trim());
    return Number.isFinite(v) && v >= 5 && v <= 400;
  }

  function computeSteps() {
    const s1Done = hasValidHeight();
    const s2Done = app.hasCutout;
    const s3Done = s2Done && app.pivotSet;
    const s4Done = s3Done && app.answerlyReady;
    const s5Done = s4Done && app.dimsReady;

    const s1Active = !s1Done;
    const s2Active = s1Done && !s2Done;
    const s3Active = s2Done && !s3Done;
    const s4Active = s3Done && !s4Done && !app.extensionBusy;
    const s5Active = s4Done && !s5Done;
    const s6Active = s5Done;

    return [
      {
        id: 'set-height',
        n: 1,
        line1: 'Set height',
        line2: s1Done ? (String(el.toolbarHeight.value).trim() + ' cm') : 'enter cm',
        done: s1Done,
        active: s1Active,
        once: false,
        busy: false
      },
      {
        id: 'remove-bg',
        n: 2,
        line1: app.removingBg ? 'Removing…' : 'Remove BG',
        line2: app.hasImage && !s2Done && !app.removingBg ? 'auto on drop' : '',
        done: s2Done,
        active: s2Active,
        once: true,
        busy: app.removingBg
      },
      {
        id: 'set-pivot',
        n: 3,
        line1: 'Set pivot',
        line2: '',
        done: s3Done,
        active: s3Active,
        once: false,
        busy: false
      },
      {
        id: 'canvas-extension',
        n: 4,
        line1: 'Canvas',
        line2: app.extensionBusy ? 'running…' : 'extension',
        done: s4Done,
        active: s4Active,
        once: false,
        busy: app.extensionBusy
      },
      {
        id: 'fix-dims',
        n: 5,
        line1: 'Fix',
        line2: 'dimensions',
        done: s5Done,
        active: s5Active,
        once: false,
        busy: false
      },
      {
        id: 'download',
        n: 6,
        line1: 'Download',
        line2: 'PNG',
        done: false,
        active: s6Active,
        once: false,
        busy: false,
        isFinal: true
      }
    ];
  }

  function stepHelperHtml() {
    if (!hasValidHeight() && !app.hasImage) {
      return '<span class="hr-steps-helper-step">Step 1</span> — Enter the real product height in cm above, then drag &amp; drop an image onto the canvas.';
    }
    if (!app.hasImage) {
      return '<span class="hr-steps-helper-step">Step 2</span> — Drag &amp; drop a product image onto the canvas (background removes automatically).';
    }
    if (app.removingBg) {
      return '<span class="hr-steps-helper-step">Step 2</span> — Removing background automatically…';
    }
    if (!app.hasCutout) {
      return '<span class="hr-steps-helper-step">Step 2</span> — Click Remove BG to isolate the product.';
    }
    if (!app.pivotSet) {
      return '<span class="hr-steps-helper-step">Step 3</span> — Click on the product where it meets the floor to set the pivot point.';
    }
    if (app.extensionBusy) {
      return '<span class="hr-steps-helper-step">Step 4</span> — Running Canvas extension via Answerly… ' + esc(app.extensionStatus || '');
    }
    if (!app.answerlyReady) {
      return '<span class="hr-steps-helper-step">Step 4</span> — Choose Model / Image size on the right, then click Canvas extension.';
    }
    if (!app.dimsReady) {
      return '<span class="hr-steps-helper-step">Step 5</span> — Add or adjust dimension labels, then click Fix dimensions (or edit any label) to unlock Download.';
    }
    return '<span class="hr-steps-helper-step">Step 6</span> — Click Download to save the 3000×3000 Human Scale Reference PNG (24-bit RGB).';
  }

  function renderSteps() {
    const checkSvg = '<svg class="hr-step-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
    const lockSvg = '<svg class="hr-step-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';
    const steps = computeSteps();

    el.stepsGrid.innerHTML = steps.map((s) => {
      const locked = !s.active && !s.done;
      const cls = 'hr-step'
        + (s.done ? ' is-done' : '')
        + (s.active ? ' is-active' : '')
        + (locked ? ' is-locked' : '')
        + (s.once && s.done ? ' is-once-done' : '')
        + (s.isFinal ? ' is-final' : '');
      const canClick = (s.active || (s.done && !s.once)) && !s.busy;
      const badge = s.done
        ? '<span class="hr-step-badge">' + checkSvg + '</span>'
        : '<span class="hr-step-badge">' + s.n + '</span>';
      const sub = s.line2 ? '<span class="hr-step-sub">' + esc(s.line2) + '</span>' : '';
      return '<li class="hr-step-item">'
        + '<button type="button" class="' + cls + '" data-step="' + esc(s.id) + '"'
        + (s.active ? ' aria-current="step"' : '')
        + (canClick ? '' : ' disabled') + '>'
        + '<span class="hr-step-main">'
        + badge
        + '<span class="hr-step-text">'
        + '<span class="hr-step-title">' + esc(s.line1) + '</span>'
        + sub
        + '</span>'
        + '</span>'
        + (locked ? lockSvg : '')
        + '</button>'
        + '</li>';
    }).join('');

    el.stepsHelper.innerHTML = stepHelperHtml();
  }

  function renderSidePanels() {
    el.stage.classList.toggle('is-empty', !app.hasImage && !app.answerlyReady);
    el.btnResetSteps.disabled = !app.hasImage && !app.answerlyReady;
    el.toolbarHeight.disabled = app.answerlyReady || app.removingBg || app.extensionBusy;
    el.fileChip.textContent = app.fileName || 'Drag & drop an image onto the canvas';

    el.labelsLocked.hidden = app.answerlyReady;
    el.labelsPanel.hidden = !app.answerlyReady;
    el.genSettings.hidden = !(app.hasCutout && app.pivotSet);

    if (el.extStatus) {
      el.extStatus.textContent = app.extensionStatus || '';
      el.extStatus.hidden = !app.extensionStatus;
    }

    if (app.answerlyReady) renderLabelList();
  }

  function renderLabelList() {
    const draft = ensureDraft();
    const flipIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 8h10M7 8l3-3M7 8l3 3M17 16H7M17 16l-3-3M17 16l-3 3"/></svg>';
    const xIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>';
    const arrows = draft.arrows || [];
    if (!arrows.length) {
      el.labelList.innerHTML = '<p class="hr-muted-hint">No labels yet. Enter a size above and click Rebuild, or click + Add.</p>';
      return;
    }
    el.labelList.innerHTML = arrows.map((a, idx) => (
      '<div class="mdim-label-card' + (app.selectedArrowId === a.id ? ' is-active' : '') + '" data-arrow="' + esc(a.id) + '">'
      + '<div class="mdim-label-row">'
      + '<span class="mdim-label-idx">' + (idx + 1) + '</span>'
      + '<input type="text" class="mdim-label-input" data-label="' + esc(a.id) + '" value="' + esc(a.label) + '" />'
      + '<button type="button" class="mdim-icon-btn' + (Number(a.textSide) < 0 ? ' is-on' : '') + '" data-flip="' + esc(a.id) + '" title="Flip text side">' + flipIcon + '</button>'
      + '<button type="button" class="mdim-icon-btn mdim-icon-danger" data-remove="' + esc(a.id) + '" title="Remove">' + xIcon + '</button>'
      + '</div></div>'
    )).join('');
  }

  function renderUi() {
    renderSteps();
    renderSidePanels();
    updatePromptMenuSub();
  }

  /* ================= Product drop & Auto Remove BG ================= */
  async function handleIncomingFile(file) {
    if (!file || (file.type && !/^image\//.test(file.type))) {
      showToast('Please drop an image file (PNG, JPG, WebP, AVIF).');
      return;
    }
    // Steps 4–5: dropping an image replaces the Canvas extension plate directly (no BG removal)
    if (app.answerlyReady || (HR.state.answerlyOutput && HR.state.answerlyOutput.url)) {
      try {
        await HR.showAnswerlyOutputOnly(file);
        app.answerlyReady = true;
        syncDraftIntoEngine();
        renderUi();
        showToast('Custom image loaded as Canvas extension output.');
      } catch (err) {
        showToast('Could not load image: ' + (err && err.message ? err.message : err));
      }
      return;
    }

    app.lastFile = file;
    app.fileName = file.name || 'product.png';
    app.hasImage = true;
    app.removingBg = true;
    app.hasCutout = false;
    app.pivotSet = false;
    app.answerlyReady = false;
    app.dimsReady = false;
    app.extensionStatus = '';
    if (typeof HR.clearAnswerlyOutput === 'function') HR.clearAnswerlyOutput();
    HR.state.hideLabels = true;
    HR.state.showGuides = true;
    renderUi();

    try {
      const cm = parseFloat(String(el.toolbarHeight.value || '').trim());
      await HR.loadProductFile(file, {
        autoRemoveBg: true,
        heightCm: isFinite(cm) && cm > 0 ? cm : null
      });
      app.removingBg = false;
      app.hasCutout = !!(HR.state.product && HR.state.product.cutoutUrl);
      if (isFinite(cm) && cm > 0 && typeof HR.scaleProductToHeightCm === 'function') {
        HR.scaleProductToHeightCm(cm);
      }
      if (typeof HR.fitBoxToStage === 'function') HR.fitBoxToStage();
      if (typeof HR.renderAll === 'function') HR.renderAll();
      renderUi();
      if (app.hasCutout) {
        showToast('Background removed — click on the product where it meets the floor to set pivot.');
      }
    } catch (err) {
      app.removingBg = false;
      app.hasCutout = !!(HR.state.product && HR.state.product.cutoutUrl);
      renderUi();
      showToast('Background removal failed: ' + (err && err.message ? err.message : err));
    }
  }

  async function runRemoveBgManual() {
    if (!HR.state.product || app.removingBg || app.hasCutout) return;
    app.removingBg = true;
    renderUi();
    try {
      await HR.removeProductBackground();
      app.removingBg = false;
      app.hasCutout = !!(HR.state.product && HR.state.product.cutoutUrl);
      const cm = parseFloat(String(el.toolbarHeight.value || '').trim());
      if (isFinite(cm) && cm > 0 && typeof HR.scaleProductToHeightCm === 'function') {
        HR.scaleProductToHeightCm(cm);
      }
      if (typeof HR.renderAll === 'function') HR.renderAll();
      renderUi();
      showToast('Background removed — click canvas to set the pivot point.');
    } catch (err) {
      app.removingBg = false;
      renderUi();
      showToast('Background removal failed: ' + (err && err.message ? err.message : err));
    }
  }

  function applyHeightFromInput(raw) {
    app.heightCm = String(raw == null ? '' : raw).trim();
    const fitStub = $('fit-cm');
    if (fitStub) fitStub.value = app.heightCm;
    const cm = parseFloat(app.heightCm);
    if (!HR.state.product || !isFinite(cm) || cm <= 0 || app.answerlyReady) return;
    if (typeof HR.scaleProductToHeightCm === 'function') HR.scaleProductToHeightCm(cm);
    if (typeof HR.renderAll === 'function') HR.renderAll();
  }

  async function runResetSteps() {
    if (!app.hasImage && !app.answerlyReady) return;
    const ok = window.confirm(
      'Reset Human Reference steps?\n\nThis clears background removal, pivot, and Canvas extension output so you can start over.'
    );
    if (!ok) return;

    app.removingBg = false;
    app.hasCutout = false;
    app.pivotSet = false;
    app.extensionBusy = false;
    app.extensionStatus = '';
    app.answerlyReady = false;
    app.dimsReady = false;
    if (typeof HR.clearAnswerlyOutput === 'function') HR.clearAnswerlyOutput();
    if (typeof HR.setPickingPivot === 'function') HR.setPickingPivot(false);
    HR.state.hideLabels = true;
    HR.state.showGuides = true;

    if (app.lastFile) {
      const cm = parseFloat(String(el.toolbarHeight.value || '').trim());
      try {
        await HR.loadProductFile(app.lastFile, {
          autoRemoveBg: false,
          heightCm: isFinite(cm) && cm > 0 ? cm : null
        });
        if (typeof HR.renderAll === 'function') HR.renderAll();
      } catch (_) { /* */ }
    } else if (typeof HR.clearProduct === 'function') {
      HR.clearProduct();
      app.hasImage = false;
      app.fileName = '';
      if (typeof HR.renderAll === 'function') HR.renderAll();
    }
    renderUi();
    showToast('Reset complete. Click Remove BG or drop a new image.');
  }

  /* ================= Answerly Bridge & Settings ================= */
  async function bridgeFetch(path, opts) {
    const res = await fetch(BRIDGE_BASE + path, opts);
    return res;
  }

  async function answerlyJson(path, opts) {
    const res = await bridgeFetch(path, opts);
    let data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    if (!res.ok) {
      const msg = (data && data.error) ? data.error : ('HTTP ' + res.status);
      throw new Error(msg);
    }
    return data;
  }

  function extractAccessToken(raw) {
    const text = String(raw || '').trim();
    if (!text) return { error: 'Paste the session JSON or accessToken first.' };
    if (/answerly\.livspace\.com\/api\/auth\/session/i.test(text) && text.indexOf('{') < 0) {
      return { error: 'That looks like the URL, not the JSON. Open the session page, Select All → Copy, then paste it here.' };
    }
    if (text.charAt(0) === '{' || text.charAt(0) === '[') {
      try {
        const obj = JSON.parse(text);
        const token = obj.accessToken || obj.access_token
          || (obj.user && (obj.user.accessToken || obj.user.access_token))
          || (obj.session && (obj.session.accessToken || obj.session.access_token))
          || (obj.data && (obj.data.accessToken || obj.data.access_token));
        if (!token) return { error: 'JSON parsed, but no accessToken field was found.' };
        return { token: String(token).trim() };
      } catch (_) {
        return { error: 'Could not parse JSON. Copy the entire /api/auth/session page.' };
      }
    }
    return { token: text.replace(/^Bearer\s+/i, '').trim() };
  }

  function setBridgeChip(stateKind, text) {
    el.btnBridgeChip.classList.remove('is-ok', 'is-warn', 'is-err');
    if (stateKind) el.btnBridgeChip.classList.add('is-' + stateKind);
    el.bridgeChipText.textContent = text;
    if (el.menuAnswerlySub) el.menuAnswerlySub.textContent = text;
  }

  function setModalStatus(text, kind) {
    el.answerlyStatus.textContent = text;
    el.answerlyStatus.classList.remove('is-ok', 'is-err');
    if (kind === 'ok') el.answerlyStatus.classList.add('is-ok');
    if (kind === 'err') el.answerlyStatus.classList.add('is-err');
  }

  function cmpSetupVersion(a, b) {
    const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length, 3);
    for (let i = 0; i < len; i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da !== db) return da < db ? -1 : 1;
    }
    return 0;
  }

  function syncSetupVersion(health) {
    if (!health) {
      if (el.btnSetupWarn) el.btnSetupWarn.hidden = true;
      if (el.setupUpdateBanner) el.setupUpdateBanner.hidden = true;
      if (el.setupVersionPill) {
        el.setupVersionPill.textContent = 'v' + REQUIRED_SETUP_VERSION;
        el.setupVersionPill.classList.remove('is-outdated');
      }
      if (el.menuSetupSub) el.menuSetupSub.textContent = 'Install or update local bridge';
      return;
    }
    const reported = String(health.setupVersion || '').trim();
    const bridgeVer = reported || '0';
    const outdated = cmpSetupVersion(bridgeVer, REQUIRED_SETUP_VERSION) < 0;
    const haveText = reported ? ('v' + reported) : 'an older version';
    const msg = 'Your local bridge is ' + haveText + '. This page needs v' + REQUIRED_SETUP_VERSION +
      ' or newer. Download human-scale-ref.zip and run Setup Human Ref.bat to update.';

    if (el.btnSetupWarn) {
      el.btnSetupWarn.hidden = !outdated;
      el.btnSetupWarn.title = msg;
    }
    if (el.setupUpdateBanner) el.setupUpdateBanner.hidden = !outdated;
    if (el.setupUpdateMsg) el.setupUpdateMsg.textContent = msg;
    if (el.setupVersionPill) {
      el.setupVersionPill.textContent = reported ? ('v' + reported) : 'outdated';
      el.setupVersionPill.classList.toggle('is-outdated', outdated);
    }
    if (el.menuSetupSub) {
      el.menuSetupSub.textContent = outdated
        ? ('Update available (v' + REQUIRED_SETUP_VERSION + ')')
        : ('Bridge v' + (reported || REQUIRED_SETUP_VERSION) + ' · up to date');
    }
  }

  async function refreshBridgeStatus() {
    setModalStatus('Checking bridge…');
    el.answerlyHint.hidden = true;
    try {
      const h = await answerlyJson('/answerly/health', { signal: AbortSignal.timeout(3500) });
      app.bridgeHealth = h;
      syncSetupVersion(h);
      if (el.answerlyConnectBridge) el.answerlyConnectBridge.hidden = true;
      const tok = h && h.token;
      if (tok && tok.hasToken && !tok.expired) {
        const wsName = h.workspaceName || 'Answerly';
        setBridgeChip('ok', 'Answerly ready');
        setModalStatus('Connected · ' + wsName + ' · token valid', 'ok');
        el.answerlyClear.hidden = false;
        loadBridgeModels();
      } else if (tok && tok.hasToken && tok.expired) {
        setBridgeChip('warn', 'Token expired');
        setModalStatus('Bridge connected · token expired — paste a fresh session JSON', 'err');
        el.answerlyClear.hidden = false;
      } else {
        setBridgeChip('warn', 'Paste token');
        setModalStatus('Bridge connected · paste your Answerly session JSON below');
        el.answerlyClear.hidden = true;
      }
      return h;
    } catch (_) {
      app.bridgeHealth = null;
      syncSetupVersion(null);
      if (el.answerlyConnectBridge) el.answerlyConnectBridge.hidden = false;
      setBridgeChip('err', 'Bridge offline');
      setModalStatus('Answerly bridge is offline', 'err');
      el.answerlyHint.textContent = 'Click Connect bridge to start the local bridge (Allow if Chrome asks). First time? Open Settings → Setup & download.';
      el.answerlyHint.hidden = false;
      el.answerlyClear.hidden = true;
      return null;
    }
  }

  async function loadBridgeModels() {
    try {
      const data = await answerlyJson('/answerly/models?tool=all', { signal: AbortSignal.timeout(5000) });
      const list = Array.isArray(data && data.models) ? data.models : (Array.isArray(data) ? data : []);
      if (list.length) {
        app.models = list.map((m) => ({
          id: m.id || m.value || String(m),
          label: m.label || m.name || m.id || String(m),
          qualityOptions: Array.isArray(m.qualityOptions) ? m.qualityOptions : (Array.isArray(m.qualities) ? m.qualities : null)
        }));
        populateModelControls();
      }
    } catch (_) { /* keep fallback models */ }
  }

  function qualityOptionsForModel(modelId) {
    const found = app.models.find((m) => m.id === modelId);
    if (found && Array.isArray(found.qualityOptions) && found.qualityOptions.length) return found.qualityOptions;
    if (/gpt-image|sunburst/i.test(String(modelId || ''))) return ['low', 'medium', 'high', 'max'];
    return [];
  }

  function populateModelControls() {
    const savedModel = localStorage.getItem(LS_MODEL) || 'gemini-3.1-flash-image';
    const savedSize = localStorage.getItem(LS_SIZE) || '1K';
    el.extModel.innerHTML = app.models.map((m) => (
      '<option value="' + esc(m.id) + '"' + (m.id === savedModel ? ' selected' : '') + '>' + esc(m.label) + '</option>'
    )).join('');
    if (!el.extModel.value && app.models.length) el.extModel.value = app.models[0].id;
    el.extSize.value = ['1K', '2K', '4K'].indexOf(savedSize) >= 0 ? savedSize : '1K';
    syncQualityControl();
  }

  function syncQualityControl() {
    const opts = qualityOptionsForModel(el.extModel.value);
    if (!opts.length) {
      el.wrapExtQuality.hidden = true;
      el.extQuality.disabled = true;
      el.extQuality.innerHTML = '';
      return;
    }
    const saved = localStorage.getItem(LS_QUALITY) || 'high';
    const cur = opts.indexOf(saved) >= 0 ? saved : (opts.indexOf('high') >= 0 ? 'high' : opts[opts.length - 1]);
    el.wrapExtQuality.hidden = false;
    el.extQuality.disabled = false;
    el.extQuality.innerHTML = opts.map((q) => (
      '<option value="' + esc(q) + '"' + (q === cur ? ' selected' : '') + '>' + esc(q) + '</option>'
    )).join('');
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || '').replace(/^data:[^;]+;base64,/, ''));
      r.onerror = () => reject(new Error('Could not read image bytes'));
      r.readAsDataURL(blob);
    });
  }

  async function runCanvasExtension() {
    if (app.extensionBusy) return;
    if (!HR.state.product || !app.hasCutout || !app.pivotSet) {
      showToast('Drop an image and set the pivot point first.');
      return;
    }
    const health = await refreshBridgeStatus();
    if (!health) {
      openAnswerlyModal();
      showToast('Start the Answerly bridge first (Setup Human Ref.bat).');
      return;
    }
    if (!health.token || !health.token.hasToken || health.token.expired) {
      openAnswerlyModal();
      showToast('Paste your Answerly session token in Settings first.');
      return;
    }

    const promptText = getStoredPrompt().trim();
    if (!promptText) {
      openPromptModal();
      showToast('Canvas extension prompt is empty. Enter a prompt in Settings.');
      return;
    }

    app.extensionBusy = true;
    app.extensionStatus = 'Preparing plate…';
    renderUi();

    try {
      const plateBlob = await HR.exportAnswerlyPngBlob();
      const b64 = await blobToBase64(plateBlob);
      const model = el.extModel.value || 'gemini-3.1-flash-image';
      const imageSize = el.extSize.value || '1K';
      const quality = !el.extQuality.disabled ? el.extQuality.value : '';

      localStorage.setItem(LS_MODEL, model);
      localStorage.setItem(LS_SIZE, imageSize);
      if (quality) localStorage.setItem(LS_QUALITY, quality);

      const fullPrompt = promptText + '\n\n---\nINPUT IMAGE 1 — `reference_image_url` — HUMAN REF PLATE (transparent PNG)';

      app.extensionStatus = 'Queuing Answerly job…';
      renderUi();

      const queued = await answerlyJson('/answerly/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workflow: 'image-to-image-workflow',
          model: model,
          image_size: imageSize,
          quality: quality || undefined,
          prompt: fullPrompt,
          title: 'Human Scale Reference — ' + (app.fileName || 'product'),
          images: [{ base64: b64, name: 'human-ref-answerly.png', mime: 'image/png' }]
        })
      });

      // Poll until done
      let job = null;
      while (true) {
        await new Promise((r) => setTimeout(r, 2000));
        job = await answerlyJson('/answerly/jobs/' + encodeURIComponent(queued.id));
        app.extensionStatus = (job.stage || job.status || 'running')
          + (typeof job.progress === 'number' ? ' · ' + job.progress + '%' : '');
        renderUi();
        if (job.status === 'done') break;
        if (job.status === 'failed' || job.status === 'cancelled') {
          throw new Error(job.error || ('Answerly job ' + job.status));
        }
      }

      app.extensionStatus = 'Downloading output…';
      renderUi();
      const res = await bridgeFetch('/answerly/jobs/' + encodeURIComponent(job.id) + '/result');
      if (!res.ok) throw new Error('Could not download Answerly result');
      const outBlob = await res.blob();

      await HR.showAnswerlyOutputOnly(outBlob);
      app.answerlyReady = true;
      app.extensionBusy = false;
      app.extensionStatus = '';
      syncDraftIntoEngine();
      renderUi();
      showToast('Canvas extension loaded — adjust dimension labels, then Download.');
    } catch (err) {
      app.extensionBusy = false;
      app.extensionStatus = '';
      renderUi();
      showToast('Canvas extension failed: ' + (err && err.message ? err.message : err), 5000);
    }
  }

  /* ================= Labels & Download ================= */
  function markDimsReady() {
    if (!app.answerlyReady || app.dimsReady) return;
    app.dimsReady = true;
    renderUi();
  }

  function rebuildLabelsFromSize() {
    const draft = ensureDraft();
    draft.sourceFields.productSize = String(el.sizeInput.value || '').trim();
    const packed = C.collectLabelsFromFields(draft.sourceFields, { includeVolume: false });
    draft.arrows = C.buildArrowsFromLabels(packed.labels, [], false);
    app.selectedArrowId = null;
    if (app.answerlyReady) app.dimsReady = true;
    syncDraftIntoEngine();
    renderUi();
  }

  function addNewLabel() {
    const draft = ensureDraft();
    const n = (draft.arrows || []).length + 1;
    const layout = C.defaultArrowLayout(n, (draft.arrows || []).map((a) => a.label).concat(['']));
    const pose = layout[layout.length - 1] || { cx: 0.5, cy: 0.5, length: 0.25, rotation: 0, textSide: 1 };
    const id = 'arrow-' + n + '-' + Date.now().toString(36);
    draft.arrows = (draft.arrows || []).concat([{
      id: id,
      label: '',
      cx: pose.cx,
      cy: pose.cy,
      length: pose.length,
      rotation: pose.rotation,
      textSide: pose.textSide != null ? pose.textSide : 1,
      visible: true
    }]);
    app.selectedArrowId = id;
    if (app.answerlyReady) app.dimsReady = true;
    syncDraftIntoEngine();
    renderUi();
    requestAnimationFrame(() => {
      const inp = el.labelList.querySelector('[data-label="' + id + '"]');
      if (inp) { inp.focus(); inp.select(); }
    });
  }

  /* 24-bit RGB PNG encoder (color type 2, bit depth 8, no alpha, 300 DPI pHYs). */
  const PNG_CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function pngU32(n) {
    return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  }

  function pngCrc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = PNG_CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function pngChunk(type, data) {
    const out = new Uint8Array(12 + data.length);
    out.set(pngU32(data.length), 0);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    out.set(pngU32(pngCrc32(out.subarray(4, 8 + data.length))), 8 + data.length);
    return out;
  }

  async function encodePngRgb24(imageData, dpi) {
    const width = imageData.width;
    const height = imageData.height;
    const data = imageData.data;
    const stride = width * 3;
    const raw = new Uint8Array((stride + 1) * height);
    let prev = new Uint8Array(stride);
    let cur = new Uint8Array(stride);
    const cand = [0, 1, 2, 3, 4].map(() => new Uint8Array(stride));

    for (let y = 0; y < height; y++) {
      for (let x = 0, s = y * width * 4, d = 0; x < width; x++, s += 4, d += 3) {
        cur[d] = data[s];
        cur[d + 1] = data[s + 1];
        cur[d + 2] = data[s + 2];
      }
      let best = 0;
      let bestScore = Infinity;
      for (let f = 0; f < 5; f++) {
        const out = cand[f];
        let score = 0;
        for (let i = 0; i < stride; i++) {
          const a = i >= 3 ? cur[i - 3] : 0;
          const b = prev[i];
          const c = i >= 3 ? prev[i - 3] : 0;
          let pred = 0;
          if (f === 1) pred = a;
          else if (f === 2) pred = b;
          else if (f === 3) pred = (a + b) >> 1;
          else if (f === 4) {
            const p = a + b - c;
            const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
            pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          }
          const v = (cur[i] - pred) & 255;
          out[i] = v;
          score += v < 128 ? v : 256 - v;
          if (score >= bestScore) break;
        }
        if (score < bestScore) { bestScore = score; best = f; }
      }
      const offset = y * (stride + 1);
      raw[offset] = best;
      raw.set(cand[best], offset + 1);
      const tmp = prev; prev = cur; cur = tmp;
    }

    const compressed = new Uint8Array(await new Response(
      new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))
    ).arrayBuffer());

    const ppm = Math.round((dpi || 300) / 0.0254);
    const parts = [
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk('IHDR', new Uint8Array(pngU32(width).concat(pngU32(height), [8, 2, 0, 0, 0]))),
      pngChunk('pHYs', new Uint8Array(pngU32(ppm).concat(pngU32(ppm), [1]))),
      pngChunk('IDAT', compressed),
      pngChunk('IEND', new Uint8Array(0))
    ];
    return new Blob(parts, { type: 'image/png' });
  }

  async function pngBlobToRgb24(blob, dpi) {
    if (typeof CompressionStream === 'undefined') return blob;
    const bmp = await createImageBitmap(blob);
    try {
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext('2d', { alpha: false });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0);
      return await encodePngRgb24(ctx.getImageData(0, 0, c.width, c.height), dpi || 300);
    } finally {
      if (bmp && bmp.close) bmp.close();
    }
  }

  async function downloadFinalPng() {
    if (!app.answerlyReady) {
      showToast('Run Canvas extension first, then Download.');
      return;
    }
    try {
      syncDraftIntoEngine();
      const rawBlob = await HR.exportPngBlob();
      const blob = await pngBlobToRgb24(rawBlob, 300);
      const base = (app.fileName || 'human-scale-ref').replace(/\.[^.]+$/, '');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = base + '-human-ref-3000.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      showToast('Downloaded ' + base + '-human-ref-3000.png (24-bit RGB)');
    } catch (err) {
      showToast('Download failed: ' + (err && err.message ? err.message : err));
    }
  }

  /* ================= Settings Modals ================= */
  function closeSettingsMenu() {
    el.settingsMenu.hidden = true;
    el.btnSettings.setAttribute('aria-expanded', 'false');
  }

  function openSetupModal() {
    closeSettingsMenu();
    el.setupModal.hidden = false;
  }

  function closeSetupModal() {
    el.setupModal.hidden = true;
  }

  function openAnswerlyModal() {
    closeSettingsMenu();
    const saved = localStorage.getItem(LS_TOKEN) || '';
    el.answerlyToken.value = '';
    el.answerlyToken.placeholder = saved
      ? 'Token saved (hidden). Paste a fresh session JSON to replace it.'
      : 'Paste the session JSON (or accessToken) here';
    el.answerlyModal.hidden = false;
    refreshBridgeStatus();
    setTimeout(() => el.answerlyToken.focus(), 30);
  }

  function closeAnswerlyModal() {
    el.answerlyModal.hidden = true;
  }

  function openPromptModal() {
    closeSettingsMenu();
    el.promptTextarea.value = getStoredPrompt();
    el.promptModal.hidden = false;
    setTimeout(() => el.promptTextarea.focus(), 30);
  }

  function closePromptModal() {
    el.promptModal.hidden = true;
  }

  /* ================= Event bindings ================= */
  el.btnSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = el.settingsMenu.hidden;
    el.settingsMenu.hidden = !next;
    el.btnSettings.setAttribute('aria-expanded', String(next));
  });
  document.addEventListener('click', (e) => {
    if (!el.settingsMenu.hidden && !e.target.closest('.hr-settings-wrap')) closeSettingsMenu();
  });

  el.btnBridgeChip.addEventListener('click', openAnswerlyModal);
  el.menuAnswerly.addEventListener('click', openAnswerlyModal);
  if (el.btnAnswerlyInline) el.btnAnswerlyInline.addEventListener('click', openAnswerlyModal);
  el.menuPrompt.addEventListener('click', openPromptModal);
  if (el.btnEditPromptInline) el.btnEditPromptInline.addEventListener('click', openPromptModal);

  el.answerlyClose.addEventListener('click', closeAnswerlyModal);
  if (el.answerlyCancel) el.answerlyCancel.addEventListener('click', closeAnswerlyModal);
  el.answerlyModal.addEventListener('click', (e) => { if (e.target === el.answerlyModal) closeAnswerlyModal(); });
  if (el.answerlyConnectBridge) {
    el.answerlyConnectBridge.addEventListener('click', async () => {
      setModalStatus('Connecting…');
      el.answerlyHint.textContent = 'If Chrome asks for local/loopback access, click Allow. Leave the bridge window open.';
      el.answerlyHint.hidden = false;

      // 1) Try direct health check first (triggers Chrome local-network prompt on user gesture).
      try {
        const h = await answerlyJson('/answerly/health', { signal: AbortSignal.timeout(4000) });
        if (h && h.ok) {
          const cur = await refreshBridgeStatus();
          showToast('Answerly bridge connected.');
          if (cur && cur.token && cur.token.hasToken && !cur.token.expired) closeAnswerlyModal();
          return;
        }
      } catch (_) { /* start local bridge via custom protocol */ }

      // 2) Launch local bridge via humanref-bridge:// protocol registered by Setup Human Ref.bat
      setModalStatus('Starting Answerly bridge…');
      try { location.href = 'humanref-bridge://start'; } catch (_) { /* ignore */ }

      let connected = false;
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        try {
          const h = await answerlyJson('/answerly/health', { signal: AbortSignal.timeout(3000) });
          if (h && h.ok) { connected = true; break; }
        } catch (_) { /* keep waiting */ }
        setModalStatus('Waiting for Answerly bridge… ' + (i + 1) + '/20');
      }

      if (connected) {
        const cur = await refreshBridgeStatus();
        showToast('Answerly bridge connected.');
        if (cur && cur.token && cur.token.hasToken && !cur.token.expired) closeAnswerlyModal();
        return;
      }

      setModalStatus('Bridge not connected', 'err');
      el.answerlyHint.textContent = 'Still offline. If Chrome blocked local network access: Lock icon → Site settings → Local network / Loopback → Allow → reload. Otherwise open Settings → Setup & download and run Setup Human Ref.bat.';
      el.answerlyHint.hidden = false;
    });
  }
  el.answerlyOpenSession.addEventListener('click', () => { window.open(ANSWERLY_SESSION_URL, '_blank', 'noopener'); });

  el.answerlyClear.addEventListener('click', async () => {
    localStorage.removeItem(LS_TOKEN);
    el.answerlyToken.value = '';
    try {
      await answerlyJson('/answerly/token', { method: 'DELETE' });
      await refreshBridgeStatus();
      showToast('Saved Answerly token cleared.');
    } catch (err) {
      setModalStatus(err.message || 'Could not clear token', 'err');
    }
  });

  el.answerlyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const extracted = extractAccessToken(el.answerlyToken.value);
    if (extracted.error) {
      setModalStatus(extracted.error, 'err');
      return;
    }
    setModalStatus('Saving token…');
    try {
      await answerlyJson('/answerly/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: extracted.token,
          workspaceId: ANSWERLY_WORKSPACE_ID
        })
      });
      localStorage.setItem(LS_TOKEN, extracted.token);
      el.answerlyToken.value = '';
      const h = await refreshBridgeStatus();
      showToast('Answerly token saved.');
      if (h && h.token && h.token.hasToken && !h.token.expired) {
        closeAnswerlyModal();
      }
    } catch (err) {
      setModalStatus(err.message || 'Could not save token', 'err');
    }
  });

  el.promptClose.addEventListener('click', closePromptModal);
  el.promptCancel.addEventListener('click', closePromptModal);
  el.promptModal.addEventListener('click', (e) => { if (e.target === el.promptModal) closePromptModal(); });
  el.promptReset.addEventListener('click', () => {
    el.promptTextarea.value = DEFAULT_PROMPT;
  });
  el.promptForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = String(el.promptTextarea.value || '').trim();
    if (!text) {
      showToast('Prompt cannot be empty. Click Reset to default if needed.');
      return;
    }
    try {
      if (text === DEFAULT_PROMPT.trim()) localStorage.removeItem(LS_PROMPT);
      else localStorage.setItem(LS_PROMPT, text);
    } catch (_) { /* */ }
    closePromptModal();
    updatePromptMenuSub();
    showToast('Canvas extension prompt saved.');
  });

  // Toolbar & setup modal controls
  if (el.btnSetupWarn) el.btnSetupWarn.addEventListener('click', openSetupModal);
  if (el.menuSetup) el.menuSetup.addEventListener('click', openSetupModal);
  if (el.setupClose) el.setupClose.addEventListener('click', closeSetupModal);
  if (el.setupCancel) el.setupCancel.addEventListener('click', closeSetupModal);
  if (el.setupModal) el.setupModal.addEventListener('click', (e) => { if (e.target === el.setupModal) closeSetupModal(); });
  if (el.setupOpenToken) el.setupOpenToken.addEventListener('click', () => { closeSetupModal(); openAnswerlyModal(); });
  el.fileDropInput.addEventListener('change', () => {
    const f = el.fileDropInput.files && el.fileDropInput.files[0];
    el.fileDropInput.value = '';
    if (f) handleIncomingFile(f);
  });

  el.toolbarHeight.addEventListener('input', () => {
    renderSteps();
    clearTimeout(app.heightTimer);
    app.heightTimer = setTimeout(() => applyHeightFromInput(el.toolbarHeight.value), 160);
  });
  el.toolbarHeight.addEventListener('change', () => {
    renderSteps();
    applyHeightFromInput(el.toolbarHeight.value);
  });

  el.btnResetSteps.addEventListener('click', runResetSteps);

  // Step rail clicks
  el.stepsGrid.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest('[data-step]');
    if (!btn || btn.disabled) return;
    const step = btn.getAttribute('data-step');
    if (step === 'set-height') {
      if (el.toolbarHeight && !el.toolbarHeight.disabled) {
        el.toolbarHeight.focus();
        el.toolbarHeight.select();
      }
    } else if (step === 'remove-bg') {
      runRemoveBgManual();
    } else if (step === 'set-pivot') {
      if (!HR.state.product) return;
      if (HR.state.answerlyOutput && HR.state.answerlyOutput.url) {
        HR.clearAnswerlyOutput();
        HR.state.showGuides = true;
        HR.state.hideLabels = true;
        app.answerlyReady = false;
        app.dimsReady = false;
      }
      HR.beginPivotPick('Click the pivot point on the product (floor contact).');
      HR.renderAll();
      renderUi();
    } else if (step === 'canvas-extension') {
      runCanvasExtension();
    } else if (step === 'fix-dims') {
      markDimsReady();
      const firstInp = el.labelList.querySelector('input') || el.sizeInput;
      if (firstInp) firstInp.focus();
      showToast('Adjust labels if needed, then click Download.');
    } else if (step === 'download') {
      downloadFinalPng();
    }
  });

  // Model / size / quality
  el.extModel.addEventListener('change', () => {
    localStorage.setItem(LS_MODEL, el.extModel.value);
    syncQualityControl();
  });
  el.extSize.addEventListener('change', () => {
    localStorage.setItem(LS_SIZE, el.extSize.value);
  });
  el.extQuality.addEventListener('change', () => {
    if (!el.extQuality.disabled) localStorage.setItem(LS_QUALITY, el.extQuality.value);
  });

  // Labels panel
  el.btnRebuildLabels.addEventListener('click', rebuildLabelsFromSize);
  el.sizeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); rebuildLabelsFromSize(); }
  });
  el.btnAddLabel.addEventListener('click', addNewLabel);

  el.labelList.addEventListener('click', (e) => {
    const draft = ensureDraft();
    const flipBtn = e.target.closest('[data-flip]');
    if (flipBtn) {
      const id = flipBtn.getAttribute('data-flip');
      const a = (draft.arrows || []).find((x) => x.id === id);
      if (a) {
        a.textSide = Number(a.textSide) < 0 ? 1 : -1;
        markDimsReady();
        syncDraftIntoEngine();
        renderLabelList();
      }
      return;
    }
    const remBtn = e.target.closest('[data-remove]');
    if (remBtn) {
      const id = remBtn.getAttribute('data-remove');
      draft.arrows = (draft.arrows || []).filter((x) => x.id !== id);
      if (app.selectedArrowId === id) app.selectedArrowId = null;
      syncDraftIntoEngine();
      renderLabelList();
      return;
    }
    if (e.target.closest('input')) {
      const card = e.target.closest('[data-arrow]');
      if (card) app.selectedArrowId = card.getAttribute('data-arrow');
      return;
    }
    const card = e.target.closest('[data-arrow]');
    if (card) {
      const id = card.getAttribute('data-arrow');
      app.selectedArrowId = id;
      renderLabelList();
      const inp = el.labelList.querySelector('[data-label="' + id + '"]');
      if (inp) { inp.focus(); inp.select(); }
    }
  });

  el.labelList.addEventListener('input', (e) => {
    const inp = e.target.closest('[data-label]');
    if (!inp) return;
    const id = inp.getAttribute('data-label');
    const draft = ensureDraft();
    const a = (draft.arrows || []).find((x) => x.id === id);
    if (!a) return;
    a.label = inp.value;
    app.selectedArrowId = id;
    markDimsReady();
    syncDraftIntoEngine();
  });

  /* ================= Boot engine ================= */
  if (HR && typeof HR.boot === 'function') {
    HR.boot();
    HR.state.hideLabels = true;
    HR.state.showGuides = true;

    HR.state.onStageDrop = function (file) {
      handleIncomingFile(file);
      return true; // standalone controller handles drop + auto BG
    };

    HR.state.onCutoutReady = function () {
      app.removingBg = false;
      app.hasCutout = true;
      renderUi();
    };

    HR.state.onPivotSet = function () {
      app.pivotSet = true;
      renderUi();
      showToast('Pivot set — pick Model/Size on the right, then click Canvas extension.');
    };

    HR.state.onArrowsChange = function (info) {
      const draft = ensureDraft();
      if (info && 'selectedId' in info) app.selectedArrowId = info.selectedId;
      if (info && Array.isArray(info.arrows) && app.answerlyReady) {
        draft.arrows = info.arrows.slice();
      }
      if (info && info.mutated && app.answerlyReady) {
        app.dimsReady = true;
      }
      renderUi();
    };
  }

  populateModelControls();
  renderUi();
  refreshBridgeStatus();
})();
