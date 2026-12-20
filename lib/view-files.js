// lib/view-files.js
// The export's saved files in the offline chat view: image thumbnails, file chips, the Files section, and what
// clicking a file does. The page's host reads the files, or gives their addresses (lib/export-page.js cfShowExportPage).
// Globals: CF_VIEW_TEXT_EXT, CF_VIEW_IMAGE_EXT, CF_VIEW_MIME, CF_VIEW_FOLDERS, cfViewRefPath, cfViewFileName, cfViewSize,
//          cfViewImageIndex, cfViewThumbHtml, cfViewChipHtml, cfViewMutedChipHtml, cfViewFilesBodyHtml, cfViewImageUrl,
//          cfViewWatchImages, cfViewLoadThumb, cfViewOpenFile, cfViewFileProblem, cfViewMatchName, cfViewMatchChips,
//          cfViewChipSizes
// Depends on: lib/view-icons.js (cfViewIcon), lib/view-markdown.js (cfMdEscape), lib/export-render.js (cfViewPasteHtml,
//             called at run time)
// Notes: docs/notes/lib/view-files.js.md

// Text files open as plain text in a new tab. Every other file downloads: an HTML or SVG file opened as a page here
// would run its scripts with this page's rights.
const CF_VIEW_TEXT_EXT = /\.(txt|md|json|csv|log|tsv|xml|ya?ml|ini|sh|py|js|ts|css)$/i;
const CF_VIEW_IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;
const CF_VIEW_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml' };
const CF_VIEW_FOLDERS = ['attachments', 'artifacts', 'uploads', 'outputs', 'images', 'files'];

// The path inside the export's files folder of a link to <name>_files/<path>, its parts percent-encoded; else null
function cfViewRefPath(dest) {
  const raw = String(dest || '').trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('/')) return null;
  const parts = raw.split('/').filter(p => p && p !== '.').map(p => {
    try { return decodeURIComponent(p); } catch (e) { return p; }
  });
  if (parts.length < 2 || !/_files$/i.test(parts[0]) || parts.some(p => p === '..' || p.includes('\\'))) return null;
  return parts.slice(1).join('/');
}

function cfViewFileName(path) {
  return String(path).split('/').pop();
}

function cfViewSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

// The image's place in the chat's image list, which the image viewer steps through in reading order
function cfViewImageIndex(view, path, alt) {
  return view.images.push({ path, name: cfViewFileName(path), alt: alt || '' }) - 1;
}

// list: 'chat' (view.images) or 'files' (view.fileImages, the Files section's own)
function cfViewThumbHtml(view, index, list) {
  const entry = (list === 'files' ? view.fileImages : view.images)[index];
  const esc = cfMdEscape;
  return `<button type="button" class="cf-thumb" data-list="${list}" data-img="${index}" title="${esc(entry.name)}">` +
    `<img alt="${esc(entry.alt || entry.name)}" data-path="${esc(entry.path)}" draggable="false">` +
    `<span class="cf-thumb-wait">${cfViewIcon('image', 22)}</span></button>`;
}

// A host that gives addresses (host.fileUrl) makes the chip a link that opens the file in a new tab
function cfViewChipHtml(view, path, label) {
  const esc = cfMdEscape;
  const name = String(label || '').trim() || cfViewFileName(path);
  const text = CF_VIEW_TEXT_EXT.test(path);
  const known = view.files && view.files.get(path.toLowerCase());
  const size = `<span class="cf-chip-size">${known ? cfViewSize(known.size) : ''}</span>`;
  if (view.host && view.host.fileUrl) {
    return `<a class="cf-chip" href="${esc(view.host.fileUrl(path))}" target="_blank" rel="noopener" data-path="${esc(path)}" data-name="${esc(name)}" ` +
      `title="Open in a new tab">${cfViewIcon(text ? 'fileText' : 'file', 15)}<span class="cf-chip-name">${esc(name)}</span>${size}${cfViewIcon('external', 14)}</a>`;
  }
  return `<button type="button" class="cf-chip" data-path="${esc(path)}" data-name="${esc(name)}" title="${text ? 'Open as text in a new tab' : 'Download'}">` +
    `${cfViewIcon(text ? 'fileText' : 'file', 15)}<span class="cf-chip-name">${esc(name)}</span>${size}${cfViewIcon(text ? 'external' : 'download', 14)}</button>`;
}

// A file the export names but did not save. match: an old export's file line, shown as the saved file when a file by
// that name is in the files folder (cfViewMatchChips).
function cfViewMutedChipHtml(kind, name, note, match) {
  const esc = cfMdEscape;
  // An old export names a pasted text "file"
  const pasted = match && kind === 'file' && name === 'file';
  const label = pasted ? 'Pasted text' : name || (kind === 'image' ? 'Image' : kind === 'document' ? 'Document' : 'File');
  return `<span class="cf-chip cf-chip-muted"${match && name ? ` data-match="${esc(name)}" data-kind="${esc(kind)}"` : ''}>${cfViewIcon(pasted ? 'paste' : kind === 'image' ? 'image' : 'file', 15)}` +
    `<span class="cf-chip-name">${esc(label)}</span><span class="cf-chip-note">${esc(note || '')}</span></span>`;
}

// The Files section's body: the files folder's subfolders, each with its images as thumbnails and its other files as chips
function cfViewFilesBodyHtml(view, list) {
  const groups = new Map();
  list.forEach(f => {
    const slash = f.path.indexOf('/');
    const top = slash > 0 ? f.path.slice(0, slash) : '';
    if (!groups.has(top)) groups.set(top, []);
    groups.get(top).push(f);
  });
  const rank = top => (top === '' ? 99 : CF_VIEW_FOLDERS.includes(top.toLowerCase()) ? CF_VIEW_FOLDERS.indexOf(top.toLowerCase()) : 50);
  const order = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return order.map(top => {
    const files = groups.get(top).sort((a, b) => a.path.localeCompare(b.path));
    const thumbs = files.filter(f => CF_VIEW_IMAGE_EXT.test(f.path)).map(f => {
      const index = view.fileImages.push({ path: f.path, name: cfViewFileName(f.path), alt: '' }) - 1;
      return cfViewThumbHtml(view, index, 'files');
    }).join('');
    const chips = files.filter(f => !CF_VIEW_IMAGE_EXT.test(f.path)).map(f => cfViewChipHtml(view, f.path, top ? f.path.slice(top.length + 1) : f.path)).join('');
    const title = top ? top[0].toUpperCase() + top.slice(1) : 'Other files';
    return `<section class="cf-files-group"><h3>${cfMdEscape(title)} <span class="cf-files-n">${files.length}</span></h3>` +
      (thumbs ? `<div class="cf-attach">${thumbs}</div>` : '') + (chips ? `<div class="cf-attach">${chips}</div>` : '') + '</section>';
  }).join('');
}

// An object URL of the image, read once through the host, or the host's address of the file (host.fileUrl). null when
// the image cannot be read, and view.problems has the reason.
function cfViewImageUrl(view, path) {
  if (!view.urls.has(path) && view.host && view.host.fileUrl) view.urls.set(path, Promise.resolve(view.host.fileUrl(path)));
  if (!view.urls.has(path)) {
    view.urls.set(path, (async () => {
      let got = null;
      try {
        got = view.host ? await view.host.readFile(path) : { code: 'missing' };
      } catch (e) {
        got = { code: 'read', error: e && e.message };
      }
      if (!got || !got.blob) {
        view.problems.set(path, (got && got.code) || 'read');
        console.log('[VIEW] Image not shown:', path, got && (got.code || got.error));
        return null;
      }
      const ext = (/\.([a-z0-9]+)$/i.exec(path) || [])[1];
      const mime = ext && CF_VIEW_MIME[ext.toLowerCase()];
      // An SVG shows in an <img> only with its image type
      const blob = mime && got.blob.type !== mime ? new Blob([got.blob], { type: mime }) : got.blob;
      // A view closed during the read shows nothing more
      return view.closed ? null : URL.createObjectURL(blob);
    })());
  }
  return view.urls.get(path);
}

// A thumbnail loads once it is within 900px of the chat's visible area (view.scroller, or the window)
function cfViewWatchImages(view, root) {
  if (!view.observer) {
    view.observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        view.observer.unobserve(entry.target);
        cfViewLoadThumb(view, entry.target);
      });
    }, { root: view.scroller || null, rootMargin: '900px 0px' });
  }
  root.querySelectorAll('.cf-thumb:not(.cf-thumb-seen)').forEach(btn => {
    btn.classList.add('cf-thumb-seen');
    view.observer.observe(btn);
  });
}

async function cfViewLoadThumb(view, btn) {
  const img = btn.querySelector('img');
  if (!img || img.src) return;
  const path = img.dataset.path;
  const known = view.files && view.files.get(path.toLowerCase());
  if (known && view.host && known.size > view.host.maxBytes) { cfViewFileProblem(view, btn, { code: 'too-large' }); return; }
  const url = await cfViewImageUrl(view, path);
  if (view.closed) return;
  if (!url) { cfViewFileProblem(view, btn, { code: view.problems.get(path) }); return; }
  img.addEventListener('load', () => btn.classList.add('cf-thumb-ready'), { once: true });
  img.addEventListener('error', () => {
    console.log('[VIEW] Image did not decode:', path);
    cfViewFileProblem(view, btn, { code: 'decode' });
  }, { once: true });
  img.src = url;
}

// Clicking a file chip opens a text file as plain text in a new tab. Any other file is downloaded under its name.
async function cfViewOpenFile(view, chip) {
  if (chip.classList.contains('cf-busy')) return;
  const path = chip.dataset.path;
  const name = chip.dataset.name || cfViewFileName(path);
  const text = CF_VIEW_TEXT_EXT.test(path);
  // The tab is opened while the click is handled. The file is read after.
  const win = text ? window.open('', '_blank') : null;
  chip.classList.add('cf-busy');
  let got = null;
  try {
    got = view.host ? await view.host.readFile(path) : { code: 'missing' };
  } catch (e) {
    got = { code: 'read', error: e && e.message };
  }
  chip.classList.remove('cf-busy');
  if (!got || !got.blob) {
    if (win) win.close();
    console.log('[VIEW] File not opened:', path, got && (got.code || got.error));
    cfViewFileProblem(view, chip, got);
    return;
  }
  const url = URL.createObjectURL(text ? new Blob([got.blob], { type: 'text/plain;charset=utf-8' }) : got.blob);
  if (text) {
    if (win) win.location.href = url;
    else window.open(url, '_blank');
  } else {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

// The plain note a file or image shows when it cannot be shown, with Show in folder for a file too large to read here
function cfViewFileProblem(view, el, got) {
  const tooLarge = got && got.code === 'too-large';
  const box = document.createElement('span');
  box.className = 'cf-file-problem';
  const name = el.dataset.name || cfViewFileName((el.querySelector('img') || el).dataset.path || '');
  const label = document.createElement('span');
  label.className = 'cf-file-problem-text';
  label.textContent = `${name}: ${tooLarge ? 'Too large to show here.' : "This file can't be shown here."}`;
  box.appendChild(label);
  el.replaceWith(box);
  if (!tooLarge || !view.host || !view.host.reveal) return;
  Promise.resolve(view.host.canReveal ? view.host.canReveal() : true).then(ok => {
    if (!ok) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cf-light-btn';
    btn.textContent = 'Show in folder';
    btn.addEventListener('click', async () => {
      if (!(await view.host.reveal())) label.textContent = `${name}: Too large to show here. File Explorer did not open.`;
    });
    box.appendChild(btn);
  }).catch(e => console.log('[VIEW] Show in folder not offered:', e && e.message));
}

// A saved file for an old export's file line: the same name, or the same name with another extension when only 1
// file has it. Only the person's folders are searched.
function cfViewMatchName(view, name) {
  if (!view.files || !name) return null;
  const want = name.toLowerCase();
  const stem = want.replace(/\.[^./]+$/, '');
  let exact = null;
  const near = [];
  view.files.forEach(f => {
    if (!/^(uploads|attachments|images|files)\//i.test(f.path)) return;
    const base = cfViewFileName(f.path).toLowerCase();
    if (base === want) exact = exact || f;
    else if (base.replace(/\.[^./]+$/, '') === stem) near.push(f);
  });
  return exact || (near.length === 1 ? near[0] : null);
}

// An old export's file line with a saved file's name becomes that file. A pasted text, called "file" there, was saved
// as attachments/pasted-text-<n>.txt in the order of the chat, and shows as a paste card. As a host that gives
// addresses cannot read the text, the pasted text shows there as a chip that opens it.
function cfViewMatchChips(view, root) {
  let pasted = 0;
  root.querySelectorAll('.cf-chip-muted[data-match]').forEach(chip => {
    const name = chip.dataset.match;
    let html = '';
    if (name === 'file' && chip.dataset.kind === 'file') {
      pasted += 1;
      const found = view.files.get(`attachments/pasted-text-${pasted}.txt`);
      if (found && view.host.fileUrl) html = cfViewChipHtml(view, found.path, 'Pasted text');
      else if (found) html = cfViewPasteHtml({ name: 'Pasted text', size: cfViewSize(found.size), path: found.path }, view);
    } else {
      const found = cfViewMatchName(view, name);
      if (found) {
        html = CF_VIEW_IMAGE_EXT.test(found.path)
          ? cfViewThumbHtml(view, cfViewImageIndex(view, found.path, name), 'chat')
          : cfViewChipHtml(view, found.path, name);
      }
    }
    if (!html) return;
    // A paste card takes the message's full width, out of the row of files
    const row = chip.parentElement;
    if (html.startsWith('<details') && row && row.classList.contains('cf-attach')) row.insertAdjacentHTML('beforebegin', html);
    else chip.insertAdjacentHTML('afterend', html);
    chip.remove();
    if (row && row.classList.contains('cf-attach') && !row.children.length) row.remove();
  });
}

// The size of each chip's file once the folder is listed, and the plain note for a file the folder does not have
function cfViewChipSizes(view, root) {
  root.querySelectorAll('.cf-chip[data-path]').forEach(chip => {
    const known = view.files.get(chip.dataset.path.toLowerCase());
    if (!known) { cfViewFileProblem(view, chip, { code: 'missing' }); return; }
    if (view.host && known.size > view.host.maxBytes) { cfViewFileProblem(view, chip, { code: 'too-large' }); return; }
    const size = chip.querySelector('.cf-chip-size');
    if (size && !size.textContent) size.textContent = cfViewSize(known.size);
  });
}
