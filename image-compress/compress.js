/**
 * Image set compressor
 * - Cap longest side at 4K (3840px); aspect ratio always preserved
 * - Soft aim ~1 MB per image; set total comfortable in the 10–15 MB range
 * - Keep png/jpg/jpeg when sensible; otherwise convert
 */
(function (global) {
  'use strict';

  var PER_IMAGE_AIM_BYTES = 1 * 1024 * 1024;       // ~1 MB each works well
  var SOFT_SET_AIM_BYTES = 10 * 1024 * 1024;        // nice-to-have set total
  var SOFT_SET_CEILING_BYTES = 15 * 1024 * 1024;    // only rebalance above this
  var MAX_SIDE = 3840;
  var MIN_SIDE = 640;
  var JPEG_QUALITIES = [0.92, 0.85, 0.78, 0.7, 0.62, 0.55, 0.48, 0.4];
  var SCALE_STEPS = [1, 0.9, 0.8, 0.72, 0.64, 0.56, 0.5];

  function budgetForCount(/* count */) {
    // Steady aim ~1 MB/image; set total of ~7–15 MB is fine for typical packs.
    return PER_IMAGE_AIM_BYTES;
  }

  function formatBytes(n) {
    if (n == null || !isFinite(n)) return '—';
    var abs = Math.abs(n);
    if (abs < 1024) return n + ' B';
    if (abs < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function extOf(name) {
    var m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? m[1] : '';
  }

  function detectFormat(file) {
    var type = (file.type || '').toLowerCase();
    var ext = extOf(file.name);
    if (type === 'image/png' || ext === 'png') return 'png';
    if (type === 'image/jpeg' || type === 'image/jpg' || ext === 'jpg' || ext === 'jpeg') return 'jpeg';
    return 'other';
  }

  function outName(name, mime) {
    var base = String(name || 'image').replace(/\.[^.]+$/, '') || 'image';
    if (mime === 'image/png') return base + '.png';
    return base + '.jpg';
  }

  function loadImageBitmap(file) {
    return new Promise(function (resolve, reject) {
      if (typeof createImageBitmap === 'function') {
        createImageBitmap(file).then(resolve).catch(function () {
          fallbackLoad(file).then(resolve, reject);
        });
        return;
      }
      fallbackLoad(file).then(resolve, reject);
    });
  }

  function fallbackLoad(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read image'));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve, reject) {
      if (!canvas.toBlob) {
        try {
          var data = canvas.toDataURL(mime, quality);
          var bin = atob(data.split(',')[1]);
          var arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: mime }));
        } catch (err) {
          reject(err);
        }
        return;
      }
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('Encode failed'));
      }, mime, quality);
    });
  }

  function drawScaled(source, maxSide, scaleMul, opts) {
    opts = opts || {};
    var sw = source.naturalWidth || source.width;
    var sh = source.naturalHeight || source.height;
    var longest = Math.max(sw, sh);
    var baseScale = longest > maxSide ? maxSide / longest : 1;
    var scale = baseScale * (scaleMul || 1);
    var w = Math.max(1, Math.round(sw * scale));
    var h = Math.max(1, Math.round(sh * scale));
    // Floor: avoid collapsing tiny after aggressive downscale
    if (Math.max(w, h) < MIN_SIDE && longest >= MIN_SIDE) {
      var up = MIN_SIDE / Math.max(w, h);
      w = Math.round(w * up);
      h = Math.round(h * up);
    }
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d', { alpha: !opts.flattenWhite });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // JPEG path: flatten onto white so alpha PNGs don't go black.
    if (opts.flattenWhite) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(source, 0, 0, w, h);
    return {
      canvas: canvas,
      width: w,
      height: h,
      scale: scale,
      capped4k: longest > maxSide,
      originalWidth: sw,
      originalHeight: sh
    };
  }

  function preferMime(inputFormat, hasTransparency, budgetTight) {
    if (inputFormat === 'jpeg') return 'image/jpeg';
    if (inputFormat === 'png') {
      // PNG preferred; under hard size pressure without alpha, JPEG wins
      if (budgetTight && !hasTransparency) return 'image/jpeg';
      return 'image/png';
    }
    // Convert other formats
    if (hasTransparency) return 'image/png';
    return budgetTight ? 'image/jpeg' : 'image/png';
  }

  async function encodeToBudget(drawn, preferredMime, budgetBytes) {
    var mime = preferredMime;
    var bestMeet = null;
    var bestAny = null;

    async function tryEncode(m, q, notes) {
      var blob = await canvasToBlob(drawn.canvas, m, q);
      var entry = {
        blob: blob,
        mime: m,
        quality: q,
        width: drawn.width,
        height: drawn.height,
        scale: drawn.scale,
        notes: notes || [],
        meets: blob.size <= budgetBytes
      };
      if (!bestAny || blob.size < bestAny.blob.size) bestAny = entry;
      // Prefer largest file that still meets budget (least aggressive)
      if (entry.meets && (!bestMeet || blob.size > bestMeet.blob.size)) bestMeet = entry;
      return entry;
    }

    if (mime === 'image/png') {
      await tryEncode('image/png', undefined, ['png']);
      if (!bestMeet) {
        for (var i = 0; i < JPEG_QUALITIES.length; i++) {
          var e = await tryEncode('image/jpeg', JPEG_QUALITIES[i], ['png→jpeg', 'q=' + JPEG_QUALITIES[i]]);
          if (e.meets) break;
        }
      }
    } else {
      for (var j = 0; j < JPEG_QUALITIES.length; j++) {
        var e2 = await tryEncode('image/jpeg', JPEG_QUALITIES[j], ['jpeg', 'q=' + JPEG_QUALITIES[j]]);
        if (e2.meets) break;
      }
    }

    return bestMeet || bestAny;
  }

  async function compressOne(file, budgetBytes, opts) {
    opts = opts || {};
    var maxSide = opts.maxSide > 0 ? Number(opts.maxSide) : MAX_SIDE;
    var capTolerance = opts.capTolerance > 0 ? Number(opts.capTolerance) : 0;
    var forceJpeg = opts.forceJpeg === true;
    var noPassThrough = opts.noPassThrough === true || forceJpeg;
    var inputFormat = detectFormat(file);
    var source = await loadImageBitmap(file);
    var origW = source.naturalWidth || source.width;
    var origH = source.naturalHeight || source.height;
    var longest = Math.max(origW, origH);
    var needsCap = longest > Math.round(maxSide * (1 + capTolerance));
    var fileSize = (file && file.size) || 0;

    // Probe transparency for PNG/other (tiny canvas)
    var probe = drawScaled(source, Math.min(maxSide, 64), 1, {});
    var px = probe.canvas.getContext('2d').getImageData(0, 0, probe.width, probe.height).data;
    var hasTransparency = false;
    for (var i = 3; i < px.length; i += 4) {
      if (px[i] < 250) { hasTransparency = true; break; }
    }

    var budgetTight = fileSize > budgetBytes || (opts.setOverBudget === true) || forceJpeg;
    var preferred = forceJpeg
      ? 'image/jpeg'
      : preferMime(inputFormat, hasTransparency, budgetTight);

    // Pass-through: already under budget, format ok, within max side
    if (
      !noPassThrough &&
      !needsCap &&
      fileSize > 0 &&
      fileSize <= budgetBytes &&
      (inputFormat === 'png' || inputFormat === 'jpeg')
    ) {
      return {
        file: file,
        blob: file,
        mime: inputFormat === 'png' ? 'image/png' : 'image/jpeg',
        name: file.name,
        originalBytes: fileSize,
        outputBytes: fileSize,
        originalWidth: origW,
        originalHeight: origH,
        outputWidth: origW,
        outputHeight: origH,
        quality: null,
        passedThrough: true,
        capped4k: false,
        formatChanged: false,
        notes: ['kept original — under budget & ≤ max side'],
        budgetBytes: budgetBytes
      };
    }

    var chosen = null;
    var lastDrawn = null;
    var flatten = preferred === 'image/jpeg';

    for (var s = 0; s < SCALE_STEPS.length; s++) {
      var scaleMul = SCALE_STEPS[s];
      lastDrawn = drawScaled(source, maxSide, scaleMul, { flattenWhite: flatten });
      if (s > 0 && Math.max(lastDrawn.width, lastDrawn.height) <= MIN_SIDE) break;

      var enc = await encodeToBudget(lastDrawn, preferred, budgetBytes);
      if (!chosen || (enc.meets && (!chosen.meets || enc.blob.size > chosen.blob.size)) ||
          (!chosen.meets && enc.blob.size < chosen.blob.size)) {
        chosen = enc;
        chosen.capped4k = lastDrawn.capped4k || scaleMul < 1;
      }
      if (enc.meets && s === 0) break;
      if (enc.meets) break;
    }

    // Still over budget on PNG → force JPEG flatten pass.
    if (chosen && !chosen.meets && preferred === 'image/png') {
      for (var s2 = 0; s2 < SCALE_STEPS.length; s2++) {
        lastDrawn = drawScaled(source, maxSide, SCALE_STEPS[s2], { flattenWhite: true });
        var encJ = await encodeToBudget(lastDrawn, 'image/jpeg', budgetBytes);
        if (!chosen || encJ.blob.size < chosen.blob.size || (encJ.meets && !chosen.meets)) {
          chosen = encJ;
          chosen.capped4k = lastDrawn.capped4k || SCALE_STEPS[s2] < 1;
        }
        if (encJ.meets) break;
      }
    }

    if (!chosen) throw new Error('Encode produced no output');

    var formatChanged =
      (inputFormat === 'png' && chosen.mime !== 'image/png') ||
      (inputFormat === 'jpeg' && chosen.mime !== 'image/jpeg') ||
      (inputFormat === 'other');

    var notes = (chosen.notes || []).slice();
    if (needsCap) notes.unshift('capped to ' + maxSide + 'px');
    if (chosen.scale < 0.999 && !needsCap) notes.push('scaled ' + Math.round(chosen.scale * 100) + '%');
    if (forceJpeg) notes.push('forced jpeg for upload');
    if (formatChanged) notes.push('format → ' + (chosen.mime === 'image/png' ? 'png' : 'jpg'));
    if (chosen.meets) notes.push('within budget');
    else notes.push('best effort (over per-image budget)');

    return {
      file: file,
      blob: chosen.blob,
      mime: chosen.mime,
      name: outName(file.name, chosen.mime),
      originalBytes: fileSize,
      outputBytes: chosen.blob.size,
      originalWidth: origW,
      originalHeight: origH,
      outputWidth: chosen.width,
      outputHeight: chosen.height,
      quality: chosen.quality != null ? chosen.quality : null,
      passedThrough: false,
      capped4k: !!needsCap || !!chosen.capped4k,
      formatChanged: formatChanged,
      notes: notes,
      budgetBytes: budgetBytes,
      meetsBudget: !!chosen.meets
    };
  }

  async function compressSet(files, onProgress, setOpts) {
    setOpts = setOpts || {};
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) {
      return {
        results: [],
        totalIn: 0,
        totalOut: 0,
        budgetPerImage: 0,
        targetBytes: SOFT_SET_CEILING_BYTES,
        softAimBytes: SOFT_SET_AIM_BYTES,
        withinTarget: true,
        withinSoftAim: true
      };
    }

    var totalIn = list.reduce(function (s, f) { return s + (f.size || 0); }, 0);
    var budgetPerImage = setOpts.budgetPerImage > 0
      ? Number(setOpts.budgetPerImage)
      : budgetForCount(list.length);
    var ceiling = setOpts.setCeilingBytes > 0 ? Number(setOpts.setCeilingBytes) : SOFT_SET_CEILING_BYTES;
    var softAim = setOpts.softAimBytes > 0 ? Number(setOpts.softAimBytes) : SOFT_SET_AIM_BYTES;
    var singleLimit = setOpts.singleHardBytes > 0 ? Number(setOpts.singleHardBytes) : (12 * 1024 * 1024);
    var onlyWhenOverLimit = setOpts.onlyWhenOverLimit === true;
    var maxSides = Array.isArray(setOpts.maxSides) ? setOpts.maxSides : null;
    var capTolerance = setOpts.capTolerance > 0 ? Number(setOpts.capTolerance) : 0;
    var protectMap = {};
    if (Array.isArray(setOpts.protectIndices)) {
      setOpts.protectIndices.forEach(function (idx) { protectMap[idx] = true; });
    }
    var maxSideFor = function (idx) {
      if (maxSides && maxSides[idx] > 0) return Number(maxSides[idx]);
      return setOpts.maxSide > 0 ? Number(setOpts.maxSide) : MAX_SIDE;
    };

    var setOverBudget = totalIn > ceiling;
    var baseOneOpts = {
      setOverBudget: onlyWhenOverLimit ? false : setOverBudget,
      capTolerance: capTolerance,
      forceJpeg: onlyWhenOverLimit ? false : (setOpts.forceJpeg === true),
      noPassThrough: onlyWhenOverLimit ? false : (setOpts.noPassThrough === true || setOpts.forceJpeg === true)
    };

    var results = [];
    for (var i = 0; i < list.length; i++) {
      if (onProgress) onProgress(i, list.length, list[i].name);
      var oneBudget = onlyWhenOverLimit ? singleLimit : budgetPerImage;
      var one = await compressOne(
        list[i],
        oneBudget,
        Object.assign({}, baseOneOpts, { maxSide: maxSideFor(i) })
      );
      results.push(one);
    }

    var totalOut = results.reduce(function (s, r) { return s + r.outputBytes; }, 0);

    // Rebalance only if set exceeds ceiling (e.g. 20 MB). Always re-encode from original
    // bytes (`list[ri]`) so every image is encoded at most once.
    if (totalOut > ceiling) {
      var targetTotal = onlyWhenOverLimit
        ? Math.min(ceiling, Math.max(softAim, Math.round((softAim + ceiling) / 2)))
        : ceiling;
      var order = results
        .map(function (r, idx) { return { idx: idx, size: r.outputBytes, prot: !!protectMap[idx] }; })
        .sort(function (a, b) {
          if (a.prot !== b.prot) return a.prot ? 1 : -1;
          return b.size - a.size;
        });

      var floors = onlyWhenOverLimit
        ? [Math.floor(budgetPerImage * 0.5), Math.floor(budgetPerImage * 0.25)]
        : [Math.floor(budgetPerImage * 0.7)];

      for (var fi = 0; fi < floors.length && totalOut > ceiling; fi++) {
        var overflow = totalOut - targetTotal;
        for (var p = 0; p < order.length && overflow > 0; p++) {
          var ri = order[p].idx;
          // Keep protected images (A1) untouched while total is already under ceiling.
          if (order[p].prot && totalOut <= ceiling) continue;
          var tighter = Math.max(
            Math.floor(results[ri].outputBytes - overflow),
            floors[fi]
          );
          if (tighter >= results[ri].outputBytes) continue;
          if (onProgress) onProgress(ri, list.length, list[ri].name + ' (rebalance)');
          var again = await compressOne(
            list[ri],
            tighter,
            Object.assign({}, baseOneOpts, {
              maxSide: maxSideFor(ri),
              setOverBudget: true,
              noPassThrough: true
            })
          );
          var saved = results[ri].outputBytes - again.outputBytes;
          if (saved > 0) {
            again.notes = (again.notes || []).concat(['rebalanced for set ceiling']);
            results[ri] = again;
            totalOut -= saved;
            overflow -= saved;
          }
        }
      }
      totalOut = results.reduce(function (s, r) { return s + r.outputBytes; }, 0);
    }

    return {
      results: results,
      totalIn: totalIn,
      totalOut: totalOut,
      budgetPerImage: budgetPerImage,
      targetBytes: ceiling,
      softAimBytes: softAim,
      withinTarget: totalOut <= ceiling,
      withinSoftAim: totalOut <= softAim,
      count: list.length
    };
  }

  /* Minimal ZIP (store only) for multi-download */
  function crc32(buf) {
    var table = crc32.table;
    if (!table) {
      table = crc32.table = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
      }
    }
    var crc = 0 ^ (-1);
    for (var i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
    return (crc ^ (-1)) >>> 0;
  }

  function u16(n) { return new Uint8Array([n & 255, (n >>> 8) & 255]); }
  function u32(n) {
    return new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
  }

  async function blobsToZip(entries) {
    // entries: [{ name, blob }]
    var parts = [];
    var central = [];
    var offset = 0;
    var enc = new TextEncoder();

    for (var i = 0; i < entries.length; i++) {
      var name = entries[i].name.replace(/\\/g, '/');
      var nameBytes = enc.encode(name);
      var data = new Uint8Array(await entries[i].blob.arrayBuffer());
      var crc = crc32(data);
      var local = new Uint8Array(
        [].concat(
          Array.from(u32(0x04034b50)),
          Array.from(u16(20)),
          Array.from(u16(0)),
          Array.from(u16(0)),
          Array.from(u16(0)),
          Array.from(u16(0)),
          Array.from(u32(crc)),
          Array.from(u32(data.length)),
          Array.from(u32(data.length)),
          Array.from(u16(nameBytes.length)),
          Array.from(u16(0)),
          Array.from(nameBytes),
          Array.from(data)
        )
      );
      parts.push(local);

      var cen = new Uint8Array(
        [].concat(
          Array.from(u32(0x02014b50)),
          Array.from(u16(20)),
          Array.from(u16(20)),
          Array.from(u16(0)),
          Array.from(u16(0)),
          Array.from(u16(0)),
          Array.from(u16(0)),
          Array.from(u32(crc)),
          Array.from(u32(data.length)),
          Array.from(u32(data.length)),
          Array.from(u16(nameBytes.length)),
          Array.from(u16(0)),
          Array.from(u16(0)),
          Array.from(u16(0)),
          Array.from(u16(0)),
          Array.from(u32(0)),
          Array.from(u32(offset)),
          Array.from(nameBytes)
        )
      );
      central.push(cen);
      offset += local.length;
    }

    var centralStart = offset;
    var centralSize = 0;
    for (var c = 0; c < central.length; c++) {
      parts.push(central[c]);
      centralSize += central[c].length;
    }

    var end = new Uint8Array(
      [].concat(
        Array.from(u32(0x06054b50)),
        Array.from(u16(0)),
        Array.from(u16(0)),
        Array.from(u16(entries.length)),
        Array.from(u16(entries.length)),
        Array.from(u32(centralSize)),
        Array.from(u32(centralStart)),
        Array.from(u16(0))
      )
    );
    parts.push(end);
    return new Blob(parts, { type: 'application/zip' });
  }

  global.ImageCompress = {
    PER_IMAGE_AIM_BYTES: PER_IMAGE_AIM_BYTES,
    SOFT_SET_AIM_BYTES: SOFT_SET_AIM_BYTES,
    SOFT_SET_CEILING_BYTES: SOFT_SET_CEILING_BYTES,
    MAX_SIDE: MAX_SIDE,
    formatBytes: formatBytes,
    compressOne: compressOne,
    compressSet: compressSet,
    blobsToZip: blobsToZip
  };
})(typeof window !== 'undefined' ? window : globalThis);
