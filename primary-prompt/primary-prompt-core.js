/**
 * Primary workflow prompt builder (pure logic).
 * Used by primary-prompt-lab.html and ../tasks.js — keep Replacement out of this file.
 *
 * Slot order: A1 → A2 → A3 → B1..B4 (skip missing A*; B is compulsory, count 1–4).
 * Prompt body follows the simplified Primary composition template.
 */
(function (root) {
  'use strict';

  function clampBCount(n) {
    const v = Number(n);
    if (isNaN(v) || v < 1) return 1;
    return Math.min(4, Math.floor(v));
  }

  /**
   * Answerly Image-to-Image API / Jobs UI field names (1-based slot index).
   * 1: reference_image_url
   * 2: second_reference_url
   * 3: third_reference_url
   * 4+: reference_4_url, reference_5_url, …
   */
  function answerlyRefKey(n) {
    const i = Math.max(1, Math.floor(Number(n) || 1));
    if (i === 1) return 'reference_image_url';
    if (i === 2) return 'second_reference_url';
    if (i === 3) return 'third_reference_url';
    return 'reference_' + i + '_url';
  }

  /** Canonical catalog index from a prompt ref token (old _N or live Answerly names). */
  function canonNumFromRefToken(token) {
    const k = String(token || '').trim();
    if (!k) return null;
    if (k === 'reference_image_url') return 1;
    if (k === 'second_reference_url') return 2;
    if (k === 'third_reference_url') return 3;
    let m = k.match(/^reference_(\d+)_url$/);
    if (m) return Number(m[1]);
    m = k.match(/^reference_image_url_(\d+)$/);
    if (m) return Number(m[1]);
    if (k === 'fourth_reference_url') return 4;
    if (k === 'fifth_reference_url') return 5;
    if (k === 'sixth_reference_url') return 6;
    if (k === 'seventh_reference_url') return 7;
    if (k === 'eighth_reference_url') return 8;
    return null;
  }

  /**
   * @param {{ hasA1?: boolean, hasA2?: boolean, hasA3?: boolean, bCount?: number }} opts
   */
  function buildPlan(opts) {
    const o = opts || {};
    const hasA1 = !!o.hasA1;
    const hasA2 = !!o.hasA2;
    const hasA3 = !!o.hasA3;
    const bCount = clampBCount(o.bCount == null ? 1 : o.bCount);
    const slots = [];
    let n = 1;
    if (hasA1) {
      slots.push({ role: 'a1', refKey: answerlyRefKey(n), inputImage: n, label: 'MASTER BACKGROUND' });
      n += 1;
    }
    if (hasA2) {
      slots.push({ role: 'a2', refKey: answerlyRefKey(n), inputImage: n, label: 'CAMERA REFERENCE' });
      n += 1;
    }
    if (hasA3) {
      slots.push({ role: 'a3', refKey: answerlyRefKey(n), inputImage: n, label: 'OPTIONAL REFERENCE' });
      n += 1;
    }
    const bStartNum = n;
    for (let i = 0; i < bCount; i++) {
      slots.push({
        role: 'b',
        bIndex: i,
        refKey: answerlyRefKey(n),
        inputImage: n,
        label: 'PRODUCT REFERENCE'
      });
      n += 1;
    }
    return {
      hasA1: hasA1,
      hasA2: hasA2,
      hasA3: hasA3,
      bCount: bCount,
      bStartNum: bStartNum,
      slots: slots
    };
  }

  function refTick(plan, role) {
    const slot = (plan.slots || []).find((s) => s.role === role);
    return slot ? ('`' + slot.refKey + '`') : '';
  }

  function productSlots(plan) {
    return (plan.slots || []).filter((s) => s.role === 'b');
  }

  function productRefRange(plan) {
    const b = productSlots(plan);
    if (!b.length) return '';
    if (b.length === 1) return '`' + b[0].refKey + '`';
    return '`' + b[0].refKey + '` to `' + b[b.length - 1].refKey + '`';
  }

  /** Uppercase range for PRODUCT REFERENCES heading (TO). */
  function productRefRangeHeading(plan) {
    const b = productSlots(plan);
    if (!b.length) return '';
    if (b.length === 1) return '`' + b[0].refKey + '`';
    return '`' + b[0].refKey + '` TO `' + b[b.length - 1].refKey + '`';
  }

  function productRefsPhrase(plan) {
    const list = productSlots(plan).map((s) => '`' + s.refKey + '`');
    if (!list.length) return 'the product reference images';
    if (list.length === 1) return list[0];
    if (list.length === 2) return list[0] + ' and ' + list[1];
    return list.slice(0, -1).join(', ') + ', and ' + list[list.length - 1];
  }

  function heading(slot, roleLabel) {
    return '**INPUT IMAGE ' + slot.inputImage + ' — `' + slot.refKey + '` — ' + roleLabel + '**';
  }

  function blockA1(slot) {
    return [
      heading(slot, 'MASTER BACKGROUND'),
      '',
      'The source of the background and environment for the final image.',
      '',
      'Preserve its existing elements, including architecture, furniture, props, surfaces, colours, materials, textures, and overall design. Do not unnecessarily add, remove, or redesign anything.'
    ].join('\n');
  }

  function blockA2(slot) {
    return [
      heading(slot, 'CAMERA REFERENCE'),
      '',
      'Use this image exclusively to determine the final camera setup:',
      '- Camera angle, viewpoint, position, and orientation.',
      '- Elevation, direction, and rotation.',
      '- Field of view (FOV) and zoom.',
      '- Perspective, framing, and crop.',
      '',
      'Do not use any visual content from this image, including its products, objects, background, colours, materials, textures, or lighting.'
    ].join('\n');
  }

  function blockA3(slot, instruction) {
    const note = String(instruction || '').trim();
    if (note) {
      return [
        heading(slot, 'ADDITIONAL REFERENCE'),
        '',
        note
      ].join('\n');
    }
    return [
      heading(slot, 'OPTIONAL REFERENCE'),
      '',
      'Use only for the specific purpose described in the additional instructions for that generation. Do not assume its role.'
    ].join('\n');
  }

  function blockProduct(plan) {
    const rangeHead = productRefRangeHeading(plan);
    return [
      '**PRODUCT REFERENCES — ' + rangeHead + '**',
      '',
      'These images define the product\'s identity and appearance. Use all available product references together to understand its design accurately.',
      '',
      'Preserve its geometry, proportions, materials, colours, textures, patterns, graphics, artwork, branding, and construction. Ignore the backgrounds of these images.'
    ].join('\n');
  }

  function buildBody(plan) {
    const hasA1 = plan.hasA1;
    const hasA2 = plan.hasA2;
    const hasA3 = plan.hasA3;
    const a1Ref = refTick(plan, 'a1');
    const a2Ref = refTick(plan, 'a2');
    const a3Ref = refTick(plan, 'a3');
    const productRange = productRefRange(plan);

    const lines = [];

    // §2 MAIN GENERATION OBJECTIVE
    lines.push('## 2. MAIN GENERATION OBJECTIVE');
    lines.push('');
    lines.push('Create one highly photorealistic product composition using:');
    if (hasA1) lines.push('- The environment from ' + a1Ref + '.');
    if (hasA2) lines.push('- The camera setup from ' + a2Ref + '.');
    lines.push('- The product from ' + productRange + '.');
    if (hasA3) lines.push('- ' + a3Ref + ' only as explicitly instructed.');
    lines.push('');
    lines.push('The product and background must appear as parts of one professionally photographed scene.');
    lines.push('');

    // §3 PRODUCT ACCURACY
    lines.push('## 3. PRODUCT ACCURACY');
    lines.push('');
    lines.push('Preserve the product\'s original identity and design exactly.');
    lines.push('');
    lines.push('Do not modify, simplify, stylise, reinterpret, or invent product features. Maintain its original shape, proportions, construction, materials, colours, patterns, textures, and details.');
    lines.push('');
    lines.push('Only adapt its placement, orientation, and perspective to fit the scene and camera viewpoint. Never distort its geometry or physical proportions.');
    lines.push('');

    // §4 CAMERA (only when A2 present)
    if (hasA2) {
      lines.push('## 4. CAMERA, PERSPECTIVE AND FRAMING');
      lines.push('');
      lines.push('Apply the camera setup from ' + a2Ref +
        ' consistently to the **entire final composition, including the product and background**.');
      lines.push('');
      lines.push('Match its camera angle, viewpoint, elevation, position, FOV, zoom, perspective, framing, and exact crop.');
      lines.push('');
      if (hasA1) {
        lines.push('The background must visually follow the same camera viewpoint as the product. Do not retain the original background\'s camera perspective when it conflicts with the specified camera reference.');
        lines.push('');
      }
      lines.push('**STRICT FRAMING MATCH:**');
      lines.push('- Match the visible area and crop boundaries of the camera reference.');
      lines.push('- Maintain equivalent subject placement and distance from image edges.');
      lines.push('- Preserve the same amount of visible foreground and surrounding environment.');
      lines.push('- Match the close-up, medium-shot, or wide-shot framing.');
      lines.push('- Retain equivalent partial cropping of elements at the image edges.');
      lines.push('');
      lines.push('Do not zoom out, widen the composition, reveal additional surroundings, or add margins. Do not match only the camera angle while ignoring its zoom and crop.');
      lines.push('');
      lines.push('The product and background must share one consistent camera perspective and framing.');
      lines.push('');
    }

    // §5 BACKGROUND (only when A1 present)
    if (hasA1) {
      lines.push('## 5. BACKGROUND PRESERVATION');
      lines.push('');
      lines.push('Maintain the visual identity and design of the environment in ' + a1Ref + '.');
      lines.push('');
      lines.push('Preserve its existing furniture, props, architecture, surfaces, colours, materials, textures, and spatial arrangement. Adapt their visible perspective to the specified camera setup without changing their design.');
      lines.push('');
      lines.push('Do not introduce unrelated objects or transfer visual elements from the camera or product references.');
      lines.push('');
    }

    // §6 LIGHTING
    lines.push('## 6. LIGHTING, SHADOWS AND REFLECTIONS');
    lines.push('');
    lines.push('Maintain natural, physically plausible lighting consistent with the environment.');
    lines.push('');
    lines.push('- Create realistic contact and cast shadows.');
    lines.push('- Match lighting direction and intensity to the scene.');
    lines.push('- Generate material-appropriate highlights and reflections.');
    lines.push('- Maintain believable ambient occlusion and light interaction.');
    lines.push('- Preserve the product\'s original material appearance and colours.');
    lines.push('');
    lines.push('Avoid artificial glow, excessive reflections, and inconsistent shadows.');
    lines.push('');

    // §7 PHOTOREALISM
    lines.push('## 7. PHOTOREALISM AND IMAGE QUALITY');
    lines.push('');
    lines.push('The final image must have:');
    lines.push('- High photorealism and accurate product details.');
    lines.push('- Natural lighting, shadows, and reflections.');
    lines.push('- Correct perspective, scale, and spatial integration.');
    lines.push('- Realistic materials and surface finishes.');
    lines.push('- Clean edges and seamless compositing.');
    lines.push('- Consistent photographic depth and focus.');
    lines.push('');
    lines.push('Avoid CGI-like appearances, distorted geometry, artificial textures, unnatural shadows, and visible compositing artefacts.');
    lines.push('');

    // §8 REFERENCE PRIORITY
    lines.push('## 8. REFERENCE PRIORITY');
    lines.push('');
    lines.push('Maintain strict separation between the references:');
    lines.push('');
    if (hasA1) lines.push('- ' + a1Ref + ' — Background and environment.');
    if (hasA2) lines.push('- ' + a2Ref + ' — Camera properties, perspective, framing, and crop only.');
    if (hasA3) lines.push('- ' + a3Ref + ' — Explicitly specified purpose only.');
    lines.push('- ' + productRange + ' — Product identity and appearance only.');
    lines.push('');
    if (hasA1 && hasA2) {
      lines.push('Product accuracy and background design preservation must be maintained while adapting the complete composition to the specified camera setup.');
    } else if (hasA2) {
      lines.push('Product accuracy must be maintained while adapting the complete composition to the specified camera setup.');
    } else if (hasA1) {
      lines.push('Product accuracy and background design preservation must be maintained.');
    } else {
      lines.push('Product accuracy must be maintained.');
    }
    lines.push('');

    // §9 FINAL
    lines.push('## 9. FINAL REQUIREMENT');
    lines.push('');
    lines.push('Generate one cohesive, highly photorealistic image.');
    lines.push('');
    {
      let sentence = 'Preserve the original product design';
      if (hasA1) sentence += ' and background identity';
      if (hasA2) sentence += ', apply the specified camera viewpoint and exact framing to the entire scene';
      sentence += ', and ensure everything appears naturally photographed together.';
      lines.push(sentence);
    }
    lines.push('');
    lines.push('Do not transfer unintended visual content between references or introduce unrequested changes.');

    return lines.join('\n');
  }

  /**
   * @param {{ hasA1?: boolean, hasA2?: boolean, hasA3?: boolean, bCount?: number, appendix?: string, a3Instruction?: string }} opts
   */
  function compilePrompt(opts) {
    const o = opts || {};
    const plan = buildPlan(o);
    const a3Instruction = String(o.a3Instruction || '').trim();
    const parts = [];
    parts.push('# PHOTOREALISTIC PRODUCT COMPOSITION');
    parts.push('');
    parts.push('## 1. IMAGE INPUTS AND THEIR ROLES');
    parts.push('');
    (plan.slots || []).forEach((slot) => {
      if (slot.role === 'a1') {
        parts.push(blockA1(slot));
        parts.push('');
      } else if (slot.role === 'a2') {
        parts.push(blockA2(slot));
        parts.push('');
      } else if (slot.role === 'a3') {
        parts.push(blockA3(slot, a3Instruction));
        parts.push('');
      }
    });
    // B is compulsory — always emit product block (numbers shift with A1/A2/A3).
    parts.push(blockProduct(plan));
    parts.push('');
    parts.push(buildBody(plan));
    const appendix = String(o.appendix || '').trim();
    if (appendix) {
      parts.push('');
      parts.push('## SHOT-SPECIFIC TARGET');
      parts.push('');
      parts.push(appendix);
    }
    return {
      text: parts.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
      plan: plan
    };
  }

  /** Canonical Universal DB numbering: 1=A1, 2=A2, 3=A3, 4+=B1… */
  function canonRoleForNum(n) {
    const num = Number(n);
    if (num === 1) return 'a1';
    if (num === 2) return 'a2';
    if (num === 3) return 'a3';
    if (num >= 4) return 'b:' + (num - 4);
    return null;
  }

  function stripInputBlockByLabel(text, labelRe) {
    // Accept old reference_image_url_N and live Answerly keys in the heading.
    const re = new RegExp(
      '\\*\\*INPUT IMAGE\\s+\\d+\\s*[—\\-]\\s*`[^`]+`\\s*[—\\-]\\s*' +
        labelRe.source +
        '\\*\\*[\\s\\S]*?(?=\\n\\*\\*INPUT IMAGE|\\n\\*\\*PRODUCT REFERENCES|\\n##\\s|$)',
      'i'
    );
    return String(text || '').replace(re, '\n');
  }

  function stripMarkdownSection(text, headingRe) {
    const re = new RegExp(
      headingRe.source + '[\\s\\S]*?(?=\\n##\\s|$)',
      'i'
    );
    return String(text || '').replace(re, '\n');
  }

  /**
   * Adapt a Prompt-DB Universal Primary master (canonical A1=1…B=4+) to the live
   * slot plan: drop missing A* blocks/sections and remap to Answerly field names.
   * @param {string} dbText
   * @param {{ hasA1?: boolean, hasA2?: boolean, hasA3?: boolean, bCount?: number, slots?: array }|object} planOrOpts
   */
  function adaptUniversalPrompt(dbText, planOrOpts) {
    const plan = planOrOpts && planOrOpts.slots
      ? planOrOpts
      : buildPlan(planOrOpts || {});
    let t = String(dbText || '').trim();
    if (!t) return { text: '', plan: plan };

    t = t.replace(/\n---\s*\nNOTE FOR AUTHORS:[\s\S]*$/i, '').trim();

    if (!plan.hasA1) {
      t = stripInputBlockByLabel(t, /MASTER BACKGROUND/);
      t = stripMarkdownSection(t, /##\s*5\.\s*BACKGROUND PRESERVATION/);
    }
    if (!plan.hasA2) {
      t = stripInputBlockByLabel(t, /CAMERA REFERENCE/);
      t = stripMarkdownSection(t, /##\s*4\.\s*CAMERA(?:[,\s]+PERSPECTIVE)?(?:\s+AND\s+FRAMING)?/);
    }
    if (!plan.hasA3) {
      t = stripInputBlockByLabel(t, /(?:OPTIONAL|ADDITIONAL)\s+REFERENCE/);
    } else {
      const a3Instruction = String((planOrOpts && planOrOpts.a3Instruction) || '').trim();
      if (a3Instruction) {
        t = t.replace(
          /\*\*INPUT IMAGE\s+(\d+)\s*[—\-]\s*`([^`]+)`\s*[—\-]\s*(?:OPTIONAL|ADDITIONAL)\s+REFERENCE\*\*[\s\S]*?(?=\n\*\*INPUT IMAGE|\n\*\*PRODUCT REFERENCES|\n##\s|$)/i,
          function (_, n, key) {
            return '**INPUT IMAGE ' + n + ' — `' + key + '` — ADDITIONAL REFERENCE**\n\n' +
              a3Instruction + '\n';
          }
        );
      }
    }

    const liveByRole = {};
    (plan.slots || []).forEach((s) => {
      if (s.role === 'b') liveByRole['b:' + s.bIndex] = s.inputImage;
      else liveByRole[s.role] = s.inputImage;
    });

    function remapCanonToLive(canonNum) {
      const role = canonRoleForNum(canonNum);
      if (!role || liveByRole[role] == null) return '__DROP_REF__';
      return '__LIVE_REF_' + liveByRole[role] + '__';
    }

    // Tokenize every known ref token (old _N + Answerly names) so remaps do not collide.
    t = t.replace(/`([^`]+)`/g, function (full, inner) {
      const canon = canonNumFromRefToken(inner);
      if (canon == null) return full;
      return '`' + remapCanonToLive(canon) + '`';
    });
    // Bare tokens outside backticks (rare).
    t = t.replace(
      /\b(reference_image_url_\d+|reference_image_url|second_reference_url|third_reference_url|reference_\d+_url|fourth_reference_url|fifth_reference_url|sixth_reference_url|seventh_reference_url|eighth_reference_url)\b/g,
      function (tok) {
        const canon = canonNumFromRefToken(tok);
        if (canon == null) return tok;
        return remapCanonToLive(canon);
      }
    );
    t = t.split('\n').filter(function (line) {
      return line.indexOf('__DROP_REF__') < 0;
    }).join('\n');
    t = t.replace(/__LIVE_REF_(\d+)__/g, function (_, n) {
      return answerlyRefKey(n);
    });

    // Align "INPUT IMAGE N — `answerlyKey`" with the remapped slot index; keep role label.
    t = t.replace(
      /\*\*INPUT IMAGE\s+\d+\s*[—\-]\s*`([^`]+)`(\s*[—\-]\s*[^*]+)?\*\*/gi,
      function (full, key, rolePart) {
        const liveN = canonNumFromRefToken(key);
        if (liveN == null) return full;
        return '**INPUT IMAGE ' + liveN + ' — `' + answerlyRefKey(liveN) + '`' +
          (rolePart || '') + '**';
      }
    );

    const rangeHead = productRefRangeHeading(plan);
    t = t.replace(
      /\*\*PRODUCT REFERENCES\s*[—\-][^*]*\*\*/i,
      '**PRODUCT REFERENCES — ' + rangeHead + '**'
    );

    // Ensure every live B ref is mentioned at least once near the product block.
    const bSlots = productSlots(plan);
    if (bSlots.length > 1) {
      const need = bSlots.map(function (s) { return s.refKey; });
      const missing = need.filter(function (k) {
        return t.indexOf('`' + k + '`') < 0 && t.indexOf(k) < 0;
      });
      if (missing.length) {
        t = t.replace(
          /(\*\*PRODUCT REFERENCES[^\n]*\*\*\n+)/i,
          '$1Additional product references in this run: ' +
            missing.map(function (k) { return '`' + k + '`'; }).join(', ') + '.\n\n'
        );
      }
    }

    return {
      text: t.replace(/\n{3,}/g, '\n\n').trim(),
      plan: plan
    };
  }

  /**
   * Compile from Prompt DB Universal text (preferred) with live slot renumbering.
   * Falls back to compilePrompt when dbText is empty.
   */
  function compileFromUniversal(dbText, opts) {
    const o = opts || {};
    const plan = buildPlan(o);
    const appendix = String(o.appendix || '').trim();
    const a3Instruction = String(o.a3Instruction || '').trim();
    const adapted = adaptUniversalPrompt(dbText, Object.assign({}, plan, {
      a3Instruction: a3Instruction
    }));
    let body = adapted.text;
    if (!body) {
      return compilePrompt({
        hasA1: plan.hasA1,
        hasA2: plan.hasA2,
        hasA3: plan.hasA3,
        bCount: plan.bCount,
        appendix: appendix,
        a3Instruction: a3Instruction
      });
    }
    if (appendix) {
      body = body + '\n\n## SHOT-SPECIFIC TARGET\n\n' + appendix;
    }
    return {
      text: body.replace(/\n{3,}/g, '\n\n').trim(),
      plan: plan,
      fromDb: true
    };
  }

  /* ------------------------------------------------------------------ *
   * MTS (furniture) static-tripod compiler.
   * Used only for MTS Primary shots (not MAIN). The set is a static studio, the
   * camera is locked on a tripod, and only the product's rotation changes between
   * frames. Open storage / decor are added ONLY when the shot name asks for them.
   * Slot order, ref keys and block labels match the shared compiler so A3 custom
   * instructions and slot renumbering keep working unchanged.
   * ------------------------------------------------------------------ */

  /** Default yaw for "3/4" / "three-quarter" labels when no degree is written. */
  var MTS_THREE_QUARTER_YAW = 35;
  /** Default yaw for a Lifestyle label that carries no degree value. */
  var MTS_LIFESTYLE_YAW = 30;

  /**
   * Classify an MTS shot label (name + optional code / family / what-to-shoot).
   * @returns {{ kind: string, yaw: (number|null), yawLabel: string, assumed: boolean,
   *   openStorage: boolean, contents: string, decor: boolean }}
   */
  function mtsClassifyShot(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    var low = t.toLowerCase();
    var out = {
      kind: 'unknown',
      yaw: null,
      yawLabel: '',
      assumed: false,
      openStorage: false,
      contents: '',
      decor: false
    };

    // Open storage / interior shots are the only ones that open doors, drawers, shutters.
    var wantsOpen = /\b(?:open(?:ed)?|internals?|interior|flaps?\s*up)\b|internal\s*view/.test(low);
    var closedOnly = /\bclosed\b/.test(low) && !/\bopen(?:ed)?\b/.test(low.replace(/opening/g, ''));
    out.openStorage = wantsOpen && !closedOnly;
    if (out.openStorage) {
      if (/\b(?:filled|styled)\b/.test(low)) out.contents = 'filled';
      else out.contents = 'empty';
    }
    // Decor / styling only for explicitly styled or filled shots.
    out.decor = /\b(?:styled|filled)\b|room\s*context|styled\s*room/.test(low);

    if (/close[\s\-]*up|\bdetail\b|\bmechanism\b/.test(low)) {
      out.kind = 'closeup';
      return out;
    }
    if (/top[\s\-]*down|flat[\s\-]*lay/.test(low)) {
      out.kind = 'topdown';
      return out;
    }
    if (/human\s*scale|product\s*dimension|\bvideo\b/.test(low)) {
      out.kind = 'unknown';
      return out;
    }

    var deg = low.match(/(\d{1,3})\s*(?:°|deg(?:ree)?s?\b)/);
    if (deg) {
      var d = Number(deg[1]);
      if (d >= 0 && d <= 180) {
        out.kind = 'rotation';
        out.yaw = d;
        out.yawLabel = d + '°';
        return out;
      }
    }
    if (/\b3\s*\/\s*4(?:th)?\b|three[\s\-]*quarter/.test(low)) {
      out.kind = 'rotation';
      out.yaw = MTS_THREE_QUARTER_YAW;
      out.yawLabel = MTS_THREE_QUARTER_YAW + '° three-quarter';
      out.assumed = true;
      return out;
    }
    if (/\bside\b/.test(low)) {
      out.kind = 'rotation';
      out.yaw = 90;
      out.yawLabel = '90° side profile';
      return out;
    }
    if (/\b(?:back|rear)\b/.test(low)) {
      out.kind = 'rotation';
      out.yaw = 180;
      out.yawLabel = '180° back';
      return out;
    }
    if (/\bfront\b|straight[\s\-]*on|front\s*elevation/.test(low)) {
      out.kind = 'rotation';
      out.yaw = 0;
      out.yawLabel = '0° front-facing';
      return out;
    }
    if (/lifestyle/.test(low)) {
      out.kind = 'rotation';
      out.yaw = MTS_LIFESTYLE_YAW;
      out.yawLabel = MTS_LIFESTYLE_YAW + '°';
      out.assumed = true;
      return out;
    }
    return out;
  }

  /** Product height in cm from sheet text ("75", "75 cm", "30 in", "2.5 ft"). Unitless = cm. */
  function mtsParseHeightCm(raw) {
    var s = String(raw == null ? '' : raw).toLowerCase().replace(/,/g, '').trim();
    if (!s) return null;
    var m = s.match(/(\d+(?:\.\d+)?)\s*(cm|mm|m\b|inches|inch|in\b|"|ft\b|feet|foot|')?/);
    if (!m) return null;
    var v = parseFloat(m[1]);
    if (!isFinite(v) || v <= 0) return null;
    var unit = m[2] || 'cm';
    var cm = v;
    if (unit === 'mm') cm = v / 10;
    else if (unit === 'm') cm = v * 100;
    else if (unit === 'in' || unit === 'inch' || unit === 'inches' || unit === '"') cm = v * 2.54;
    else if (unit === 'ft' || unit === 'feet' || unit === 'foot' || unit === "'") cm = v * 30.48;
    if (cm < 5 || cm > 400) return null;
    return Math.round(cm);
  }

  function mtsA2Block(slot, ctx) {
    var lines = [heading(slot, 'CAMERA REFERENCE ONLY'), ''];
    if (ctx.kind === 'closeup' || ctx.kind === 'topdown') {
      lines.push('Use this image only to judge the camera framing for this shot: viewpoint, elevation, zoom and crop.');
    } else {
      lines.push('Use this image only as a guide to the product\'s **rotation angle** (yaw).');
    }
    lines.push('');
    lines.push('Do not use any visual content from it. Never copy the product shown in it — its design, shape, colour, finish, material, hardware, interior or branding — and never copy its objects, background, decor, props, colours or lighting. The product comes only from the product references.');
    lines.push('');
    if (ctx.yaw != null) {
      lines.push('Its angle may be slightly inaccurate. The target rotation stated in this prompt takes priority over what this image shows.');
    } else {
      lines.push('Judge the product\'s angle from this image as accurately as possible.');
    }
    lines.push('');
    lines.push('Open storage, doors, drawers or decor visible in this image must not be copied unless this prompt explicitly asks for them.');
    return lines.join('\n');
  }

  function mtsA1Block(slot, ctx) {
    var lines = [heading(slot, 'MASTER BACKGROUND'), ''];
    if (ctx.a1HasProduct) {
      lines.push('The previous frame of this same shoot. It is the fixed set: camera position, zoom, field of view, lens, framing, background, floor, walls and lighting. All of these stay exactly as they are.');
      lines.push('');
      if (ctx.a1Yaw != null) {
        lines.push('It already contains this product, rotated about ' + ctx.a1Yaw + '° from front-facing. Keep the product\'s established size and floor position. Only its rotation changes.');
      } else {
        lines.push('It already contains this product. Keep the product\'s established size and floor position. Only its rotation changes.');
      }
      lines.push('');
      lines.push('For any side or detail not visible in this image, and for any difference in detail, the product references are the authority.');
    } else {
      lines.push('The empty, static studio set and the fixed camera shot. Keep its camera position, zoom, field of view, lens, framing, background, floor, walls and lighting exactly as they are.');
      lines.push('');
      lines.push('Place the product centred on the floor at natural scale, in the same 1:1 frame, without squeezing or stretching it.');
    }
    lines.push('');
    lines.push('Do not add, remove, move or redesign anything in this set.');
    return lines.join('\n');
  }

  function mtsProductBlock(plan) {
    return [
      '**PRODUCT REFERENCES — ' + productRefRangeHeading(plan) + '**',
      '',
      'These images are the strict and only source of the product\'s design, outside and inside. Use all views together; the view closest to the target angle is the best guide to the sides that will be visible.',
      '',
      'Preserve its geometry, proportions, materials, finishes, colours, textures, patterns, graphics, branding, hardware and construction. Ignore their backgrounds, cutout edges and studio glare.'
    ].join('\n');
  }

  /**
   * @param {{ hasA1?: boolean, hasA2?: boolean, hasA3?: boolean, bCount?: number,
   *   a1HasProduct?: boolean, a1ShotText?: string, shotText?: string, heightText?: string,
   *   heightCm?: number, appendix?: string, a3Instruction?: string }} opts
   */
  function compileMtsPrompt(opts) {
    var o = opts || {};
    var plan = buildPlan(o);
    var cls = mtsClassifyShot(o.shotText);
    var a1Cls = o.a1HasProduct ? mtsClassifyShot(o.a1ShotText) : null;
    var a1Yaw = a1Cls && a1Cls.yaw != null ? a1Cls.yaw : null;
    var hasA1 = plan.hasA1;
    var hasA2 = plan.hasA2;
    var hasA3 = plan.hasA3;
    var a1Ref = refTick(plan, 'a1');
    var a2Ref = refTick(plan, 'a2');
    var a3Ref = refTick(plan, 'a3');
    var productRange = productRefRange(plan);
    var rotation = cls.kind === 'rotation' || cls.kind === 'unknown';
    var ctx = {
      kind: cls.kind,
      yaw: cls.yaw,
      a1HasProduct: !!o.a1HasProduct && hasA1,
      a1Yaw: a1Yaw
    };

    var parts = [];
    parts.push('# PHOTOREALISTIC PRODUCT COMPOSITION');
    parts.push('');
    parts.push('## 1. IMAGE INPUTS AND THEIR ROLES');
    parts.push('');
    (plan.slots || []).forEach(function (slot) {
      if (slot.role === 'a1') parts.push(mtsA1Block(slot, ctx), '');
      else if (slot.role === 'a2') parts.push(mtsA2Block(slot, ctx), '');
      else if (slot.role === 'a3') parts.push(blockA3(slot, String(o.a3Instruction || '').trim()), '');
    });
    parts.push(mtsProductBlock(plan));
    parts.push('');

    var n = 2;
    function h(title) {
      parts.push('## ' + (n++) + '. ' + title, '');
    }

    // MAIN GENERATION OBJECTIVE
    h('MAIN GENERATION OBJECTIVE');
    if (rotation) {
      parts.push('Create the next frame of a continuous product shoot.');
      parts.push('');
      parts.push('The camera is mounted on a tripod and never moves. The background is a static set. Nothing changes between frames except the product\'s rotation on the floor.');
    } else {
      parts.push('Create one highly photorealistic product composition of the same static set and the same product.');
    }
    parts.push('');
    parts.push('Use:');
    if (hasA1) parts.push('- The set and fixed camera from ' + a1Ref + '.');
    if (hasA2) {
      parts.push('- ' + (cls.kind === 'closeup' || cls.kind === 'topdown'
        ? 'The framing from '
        : 'The angle guide from ') + a2Ref + '.');
    }
    parts.push('- The product from ' + productRange + '.');
    if (hasA3) parts.push('- ' + a3Ref + ' only as explicitly instructed.');
    parts.push('');

    // CAMERA
    if (rotation) {
      h('FIXED TRIPOD CAMERA');
      parts.push('Treat the camera as locked on a tripod. Keep the same camera position, height, tilt, zoom, field of view, lens and focal length' +
        (hasA1 ? ' as ' + a1Ref : '') + '. Keep the same perspective, framing and crop.');
      parts.push('');
      parts.push('Do not reframe to follow the product. Do not zoom, re-crop, move the camera or change the lens. The result must look like the same camera took the previous frame a moment earlier.');
      parts.push('');
    } else if (cls.kind === 'topdown') {
      h('CAMERA AND FRAMING');
      parts.push('Use an overhead, straight-down view' + (hasA2 ? ' matching the framing of ' + a2Ref : '') + '. The floor and surface material stay the same as the set' + (hasA1 ? ' in ' + a1Ref : '') + '.');
      parts.push('');
      parts.push('Keep the same lens character and lighting as the set. Do not introduce other surroundings.');
      parts.push('');
    } else {
      h('CAMERA AND FRAMING');
      parts.push('Same set, same tripod and same lens' + (hasA1 ? ' as ' + a1Ref : '') + '. Move in only enough to frame the detail named in the target' +
        (hasA2 ? ', matching the zoom and crop of ' + a2Ref : '') + '.');
      parts.push('');
      parts.push('The background, floor and lighting stay the same. Do not widen the view or add surroundings.');
      parts.push('');
    }

    // PRODUCT ROTATION
    if (rotation) {
      h('PRODUCT ROTATION');
      parts.push('The only change from the previous frame is the product\'s rotation, as if it were turned on a turntable around its own vertical centre.');
      parts.push('');
      if (cls.yaw != null) {
        parts.push('- **Target rotation: ' + cls.yawLabel + '** from front-facing. 0° means the product\'s front faces the camera straight on; 90° is a full side profile; 180° is the back.');
        if (cls.assumed) {
          parts.push('- This angle is the standard for this shot type. Reproduce it as exactly as you can.');
        } else {
          parts.push('- Reproduce this angle as exactly as you can.');
        }
        parts.push('- Judge the angle from the product\'s own geometry — its front edge, side panel and base outline — as seen from the fixed camera.');
        if (hasA2) {
          parts.push('- If ' + a2Ref + ' looks slightly different from ' + cls.yawLabel + ', the stated angle wins.');
          parts.push('- Rotate in the same direction as ' + a2Ref + '.');
        } else if (cls.yaw > 0 && cls.yaw < 180) {
          parts.push('- Rotate to the product\'s more natural display side and keep that side consistent across frames.');
        }
        if (ctx.a1HasProduct && a1Yaw != null) {
          var delta = Math.abs(cls.yaw - a1Yaw);
          if (delta > 0) {
            parts.push('- The product in ' + a1Ref + ' is at about ' + a1Yaw + '°, so rotate it by about ' + delta + '°.');
          } else {
            parts.push('- The product in ' + a1Ref + ' is already at about this angle. Keep it there.');
          }
        }
      } else if (hasA2) {
        parts.push('- Match the product\'s rotation angle shown in ' + a2Ref + ', as accurately as you can.');
        parts.push('- Judge the angle from the product\'s own geometry as seen from the fixed camera.');
      } else {
        parts.push('- Keep the product at the angle named in the target shot below.');
      }
      parts.push('- The product turns in place: same floor spot, same centre point, same footprint scale. Do not slide, shrink, enlarge, tilt or lift it.');
      parts.push('- Its apparent width changes only through true 3D foreshortening from the fixed camera. Never squeeze, stretch or warp its proportions to fit the frame.');
      parts.push('');
    }

    // STATIC BACKGROUND
    if (hasA1) {
      h('STATIC BACKGROUND');
      parts.push('Keep the set in ' + a1Ref + ' identical: walls, floor, surfaces, props, colours, textures, light direction and brightness.');
      parts.push('');
      parts.push('Only the product\'s own shadow and contact shadow change, and only to match its new rotation. Do not introduce new objects or transfer anything from the other references.');
      parts.push('');
    }

    // PRODUCT ACCURACY
    h('PRODUCT ACCURACY');
    parts.push('Preserve the product\'s original identity and design exactly. Do not modify, simplify, stylise, reinterpret or invent features.');
    parts.push('');
    parts.push('Keep its true shape, proportions, construction, materials, colours, patterns, textures and details from ' + productRange + '. Keep its exact physical aspect ratio.');
    parts.push('');

    // STATE AND ADDED ELEMENTS
    h('PRODUCT STATE AND ADDED ELEMENTS');
    if (cls.openStorage) {
      parts.push('This shot shows open storage. Open the doors, drawers, shutters or flaps that the target names, and render the interior strictly from the product references.');
      parts.push('');
      if (cls.contents === 'filled') {
        parts.push('Show the interior filled or styled with a few tasteful items suited to the product. Keep them modest and clearly secondary.');
      } else {
        parts.push('Leave the interior empty.');
      }
      parts.push('');
      parts.push('Only open what the target names. Do not add other decor or props.');
    } else {
      parts.push('Keep the product closed and in its standard resting state. Do not open doors, drawers, shutters or lids, and do not show interiors.');
      parts.push('');
      parts.push('Add nothing else: no decor, props, plants, accessories, styling or extra furniture.');
    }
    if (cls.decor && !cls.openStorage) {
      parts.push('');
      parts.push('This shot allows light, minimal styling that suits the product. Keep it modest and do not hide or alter the product.');
    }
    parts.push('');

    // HEIGHT / TOP SURFACE
    var heightCm = o.heightCm != null ? Number(o.heightCm) : mtsParseHeightCm(o.heightText);
    if (heightCm && isFinite(heightCm) && cls.kind !== 'closeup') {
      h('PRODUCT HEIGHT AND TOP SURFACE');
      if (heightCm < 122) {
        parts.push('The product is about ' + heightCm + ' cm tall, under 4 feet (about 122 cm). Show its top horizontal surface naturally, as the fixed camera height reveals it.');
      } else {
        parts.push('The product is about ' + heightCm + ' cm tall, 4 feet (about 122 cm) or taller. Its top surface sits above eye level, so keep it hidden unless the camera is clearly higher.');
      }
      parts.push('');
    }

    // LIGHTING
    h('LIGHTING, SHADOWS AND REFLECTIONS');
    parts.push('Relight the product using the set\'s light direction, intensity and colour balance' + (hasA1 ? ' from ' + a1Ref : '') + '. Suppress studio softbox glare from the product references.');
    parts.push('');
    parts.push('- Realistic contact shadows and floor shadows that follow the rotated footprint.');
    parts.push('- Material-appropriate highlights, reflections and ambient occlusion.');
    parts.push('- Preserve the product\'s original material appearance and colours.');
    parts.push('');
    parts.push('Avoid artificial glow, excessive reflections and inconsistent shadows.');
    parts.push('');

    // PHOTOREALISM
    h('PHOTOREALISM AND IMAGE QUALITY');
    parts.push('The final image must have high photorealism, accurate product details, correct perspective and scale, realistic materials, clean edges, seamless integration and natural photographic depth and focus.');
    parts.push('');
    parts.push('Avoid CGI-like appearance, distorted geometry, artificial textures, unnatural shadows and visible compositing artefacts.');
    parts.push('');

    // REFERENCE PRIORITY + FINAL
    h('REFERENCE PRIORITY AND FINAL REQUIREMENT');
    parts.push('Keep strict separation between the references:');
    parts.push('');
    if (hasA1) parts.push('- ' + a1Ref + ' — the static set and fixed camera.');
    if (hasA2) {
      parts.push('- ' + a2Ref + ' — ' + (cls.kind === 'closeup' || cls.kind === 'topdown'
        ? 'framing only.'
        : 'rotation angle guide only. Never its product or contents.'));
    }
    if (hasA3) parts.push('- ' + a3Ref + ' — explicitly specified purpose only.');
    parts.push('- ' + productRange + ' — product identity and appearance only.');
    parts.push('');
    parts.push('Generate one cohesive, highly photorealistic image' +
      (rotation ? ' that looks like the same tripod shot with only the product rotated.' : '.') +
      ' Do not transfer unintended visual content between references or introduce unrequested changes.');

    var appendix = String(o.appendix || '').trim();
    if (appendix) {
      parts.push('');
      parts.push('## SHOT-SPECIFIC TARGET');
      parts.push('');
      parts.push(appendix);
    }

    return {
      text: parts.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
      plan: plan,
      mts: {
        kind: cls.kind,
        yaw: cls.yaw,
        yawLabel: cls.yawLabel,
        openStorage: cls.openStorage,
        decor: cls.decor,
        a1Yaw: a1Yaw,
        heightCm: heightCm || null
      }
    };
  }

  root.PrimaryPromptCore = {
    compileMtsPrompt: compileMtsPrompt,
    mtsClassifyShot: mtsClassifyShot,
    mtsParseHeightCm: mtsParseHeightCm,
    buildPlan: buildPlan,
    compilePrompt: compilePrompt,
    adaptUniversalPrompt: adaptUniversalPrompt,
    compileFromUniversal: compileFromUniversal,
    productRefRange: productRefRange,
    productRefsPhrase: productRefsPhrase,
    clampBCount: clampBCount,
    answerlyRefKey: answerlyRefKey,
    canonNumFromRefToken: canonNumFromRefToken
  };
})(typeof window !== 'undefined' ? window : globalThis);
