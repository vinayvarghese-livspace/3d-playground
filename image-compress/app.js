(function () {
  'use strict';

  var dropZone = document.getElementById('drop-zone');
  var fileInput = document.getElementById('file-input');
  var summary = document.getElementById('summary');
  var resultsEl = document.getElementById('results');
  var resultList = document.getElementById('result-list');
  var btnDownloadAll = document.getElementById('btn-download-all');
  var btnClear = document.getElementById('btn-clear');

  var lastPack = null;
  var objectUrls = [];

  function revokeUrls() {
    objectUrls.forEach(function (u) { URL.revokeObjectURL(u); });
    objectUrls = [];
  }

  function keepUrl(blob) {
    var u = URL.createObjectURL(blob);
    objectUrls.push(u);
    return u;
  }

  function setBusy(busy, label) {
    dropZone.style.pointerEvents = busy ? 'none' : '';
    dropZone.style.opacity = busy ? '0.65' : '';
    if (busy && label) {
      dropZone.querySelector('.drop-title').textContent = label;
      dropZone.querySelector('.drop-hint').textContent = 'Please wait…';
    } else if (!busy) {
      dropZone.querySelector('.drop-title').textContent = 'Drop images here';
      dropZone.querySelector('.drop-hint').textContent = 'or click to browse · PNG / JPG / JPEG · single or set';
    }
  }

  function downloadBlob(blob, name) {
    var a = document.createElement('a');
    a.href = keepUrl(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function render(pack) {
    lastPack = pack;
    revokeUrls();
    summary.hidden = false;
    resultsEl.hidden = false;

    document.getElementById('stat-count').textContent = String(pack.count);
    document.getElementById('stat-in').textContent = ImageCompress.formatBytes(pack.totalIn);
    document.getElementById('stat-out').textContent = ImageCompress.formatBytes(pack.totalOut);
    document.getElementById('stat-budget').textContent = ImageCompress.formatBytes(pack.budgetPerImage);
    document.getElementById('stat-target').textContent = '~10–15 MB';

    var status = document.getElementById('stat-status');
    status.className = 'stat-value';
    if (pack.withinSoftAim) {
      status.textContent = 'Under ~10 MB';
      status.classList.add('ok');
    } else if (pack.withinTarget) {
      status.textContent = 'OK (~10–15 MB)';
      status.classList.add('warn');
    } else {
      status.textContent = 'Over ~15 MB';
      status.classList.add('bad');
    }

    resultList.innerHTML = '';
    pack.results.forEach(function (r, idx) {
      var li = document.createElement('li');
      li.className = 'result-card';

      var img = document.createElement('img');
      img.className = 'thumb';
      img.alt = '';
      img.src = keepUrl(r.blob);

      var body = document.createElement('div');
      body.className = 'card-body';

      var title = document.createElement('p');
      title.className = 'card-name';
      title.textContent = r.name;
      title.title = r.name;

      var meta = document.createElement('p');
      meta.className = 'card-meta';
      var dims =
        r.originalWidth + '×' + r.originalHeight +
        (r.outputWidth !== r.originalWidth || r.outputHeight !== r.originalHeight
          ? ' → ' + r.outputWidth + '×' + r.outputHeight
          : '');
      var q = r.quality != null ? ' · q ' + Math.round(r.quality * 100) + '%' : '';
      meta.innerHTML =
        dims + '<br>' +
        ImageCompress.formatBytes(r.originalBytes) + ' → ' +
        ImageCompress.formatBytes(r.outputBytes) +
        ' (budget ' + ImageCompress.formatBytes(r.budgetBytes) + ')' + q + '<br>' +
        (r.notes || []).join(' · ');

      var badge = document.createElement('span');
      badge.className = 'badge';
      if (r.passedThrough) {
        badge.classList.add('badge-skip');
        badge.textContent = 'Kept original';
      } else if (r.meetsBudget !== false && (r.outputBytes <= r.budgetBytes)) {
        badge.classList.add('badge-ok');
        badge.textContent = 'Compressed';
      } else {
        badge.classList.add('badge-warn');
        badge.textContent = 'Best effort';
      }

      body.appendChild(title);
      body.appendChild(meta);
      body.appendChild(badge);

      var actions = document.createElement('div');
      actions.className = 'card-actions';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-ghost btn-sm';
      btn.textContent = 'Download';
      btn.addEventListener('click', function () {
        downloadBlob(r.blob, r.name);
      });
      actions.appendChild(btn);

      li.appendChild(img);
      li.appendChild(body);
      li.appendChild(actions);
      resultList.appendChild(li);
    });

    btnDownloadAll.disabled = !pack.results.length;
    btnClear.disabled = !pack.results.length;
  }

  async function handleFiles(fileList) {
    var files = Array.prototype.filter.call(fileList || [], function (f) {
      return /^image\//i.test(f.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name);
    });
    if (!files.length) return;

    setBusy(true, 'Compressing ' + files.length + ' image' + (files.length === 1 ? '' : 's'));
    btnDownloadAll.disabled = true;
    btnClear.disabled = true;

    try {
      var pack = await ImageCompress.compressSet(files, function (i, n, name) {
        dropZone.querySelector('.drop-title').textContent =
          'Compressing ' + (i + 1) + ' / ' + n;
        dropZone.querySelector('.drop-hint').textContent = name;
      });
      render(pack);
    } catch (err) {
      console.error(err);
      alert('Compression failed: ' + (err && err.message ? err.message : err));
    } finally {
      setBusy(false);
    }
  }

  dropZone.addEventListener('click', function () { fileInput.click(); });
  dropZone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', function () {
    handleFiles(fileInput.files);
    fileInput.value = '';
  });

  ['dragenter', 'dragover'].forEach(function (ev) {
    dropZone.addEventListener(ev, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.add('is-drag');
    });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    dropZone.addEventListener(ev, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove('is-drag');
    });
  });
  dropZone.addEventListener('drop', function (e) {
    handleFiles(e.dataTransfer.files);
  });

  btnClear.addEventListener('click', function () {
    lastPack = null;
    revokeUrls();
    summary.hidden = true;
    resultsEl.hidden = true;
    resultList.innerHTML = '';
    btnDownloadAll.disabled = true;
    btnClear.disabled = true;
  });

  btnDownloadAll.addEventListener('click', async function () {
    if (!lastPack || !lastPack.results.length) return;
    btnDownloadAll.disabled = true;
    btnDownloadAll.textContent = 'Packing…';
    try {
      if (lastPack.results.length === 1) {
        var r = lastPack.results[0];
        downloadBlob(r.blob, r.name);
      } else {
        var zip = await ImageCompress.blobsToZip(
          lastPack.results.map(function (r) {
            return { name: r.name, blob: r.blob };
          })
        );
        downloadBlob(zip, 'compressed-images.zip');
      }
    } catch (err) {
      console.error(err);
      // Fallback: sequential downloads
      lastPack.results.forEach(function (r, i) {
        setTimeout(function () { downloadBlob(r.blob, r.name); }, i * 200);
      });
    } finally {
      btnDownloadAll.disabled = false;
      btnDownloadAll.textContent = 'Download all';
    }
  });
})();
