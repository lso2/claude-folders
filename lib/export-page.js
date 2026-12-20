// lib/export-page.js
// Shows an exported chat inside an element of the page and runs it: sections that open and close, the Views buttons,
// Copy, the export's files and the image viewer. Also shows the plain message in the chat's place when none can be shown.
// Globals: CF_VIEW_SETTLE_MS, cfViewState, cfShowExportPage, cfViewClose, cfViewFill, cfViewSetMode, cfViewStickyHeight,
//          cfViewOffset, cfViewScrollTo, cfViewScrollSettle, cfViewWire, cfViewPasteText, cfViewCopy, cfViewLoadFiles,
//          cfViewAddActions, cfShowExportProblem
// Depends on: lib/view-chat.js (cfChatParse), lib/export-render.js (cfViewPageHtml, cfViewLazyHtml),
//             lib/view-files.js (cfViewWatchImages, cfViewImageUrl, cfViewOpenFile, cfViewChipSizes, cfViewMatchChips),
//             lib/view-lightbox.js (cfLightboxOpen, cfLightboxClose), lib/view-icons.js (cfViewIcon), lib/html-escape.js (cfHtmlEscape)
// Notes: docs/notes/lib/export-page.js.md

// The chat shown: the view cfShowExportPage returned last, until it is closed
let cfViewState = null;
// How long a scroll to a part is made again while the messages around it are drawn (cfViewScrollSettle)
const CF_VIEW_SETTLE_MS = 800;

// box: the element the chat is drawn in. chat: { title, markdown, host, scroller, openLink, file, actions }.
// host: { folder, maxBytes, readFile(path) -> Promise<{ blob } or { code }>, listFiles() -> Promise<[{ path, size }] or null> }
// for a page that reads the export's files, { folder, fileUrl(path) } for a page that shows them by their address, or null.
// scroller: the element the chat scrolls in, or null for the window. openLink: Open on claude.ai in the title row.
// file: { text, href } for the header's File line. actions: [{ label, icon, title, run }] or a promise of them.
function cfShowExportPage(box, chat) {
  const started = performance.now();
  if (cfViewState) cfViewClose(cfViewState);
  const doc = cfChatParse(chat.markdown);
  const title = String(chat.title || doc.title || 'Chat').trim();
  const view = cfViewState = {
    box, title, scroller: chat.scroller || null, host: chat.host || null, openLink: !!chat.openLink, file: chat.file || null,
    lazy: [], images: [], fileImages: [], files: null, urls: new Map(), problems: new Map(), mode: 'default',
    observer: null, hooks: null, closed: false
  };
  box.classList.add('cf-view');
  box.cfView = view;
  box.innerHTML = cfViewPageHtml(doc, title, view);
  cfViewWire(box);
  cfViewWatchImages(view, box);
  if (view.host && view.host.listFiles) cfViewLoadFiles(view);
  if (chat.actions) cfViewAddActions(view, chat.actions);
  console.log('[VIEW] Chat shown:', doc.messages.length, 'messages, format', doc.format, 'in', Math.round(performance.now() - started), 'ms');
  return view;
}

// Stops the view's image watcher, closes the image viewer and frees the images read into memory. The view's elements
// are removed or replaced by the page's own code.
function cfViewClose(view) {
  if (!view || view.closed) return;
  view.closed = true;
  if (view.observer) view.observer.disconnect();
  cfLightboxClose();
  view.urls.forEach(read => Promise.resolve(read).then(url => {
    if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
  }));
  view.urls.clear();
  if (view.box.cfView === view) view.box.cfView = null;
  if (cfViewState === view) cfViewState = null;
}

// Draws a closed section's body the first time it opens. With Expand all, the sections inside open and draw too.
function cfViewFill(view, details) {
  const box = details.querySelector(':scope > .cf-lazy');
  if (!box || box.dataset.filled) return;
  box.dataset.filled = '1';
  const entry = view.lazy[+details.dataset.lazy];
  box.innerHTML = cfViewLazyHtml(view, entry);
  if (entry && entry.kind === 'paste' && entry.text === undefined) cfViewPasteText(view, entry).then(() => { box.innerHTML = cfViewLazyHtml(view, entry); });
  if (view.mode === 'expanded') {
    box.querySelectorAll('details').forEach(inner => {
      if (inner.dataset.lazy) cfViewFill(view, inner);
      inner.open = true;
    });
  }
  cfViewWatchImages(view, box);
}

// expanded: every section open. collapsed: every section closed. default: messages open and everything inside closed.
// The message at the top of the chat's area is scrolled back to the top when the parts above it got shorter.
function cfViewSetMode(view, mode) {
  view.mode = mode;
  const row = view.box.querySelector('.cf-title-row');
  const top = row ? row.getBoundingClientRect().bottom : 0;
  const anchor = [...view.box.querySelectorAll('.cf-chat > .cf-msg')].find(m => m.getBoundingClientRect().bottom > top + 1);
  view.box.querySelectorAll('details').forEach(d => {
    const open = mode === 'expanded' || (mode === 'default' && d.classList.contains('cf-msg'));
    if (open && d.dataset.lazy) cfViewFill(view, d);
    d.open = open;
  });
  if (anchor && anchor.getBoundingClientRect().top < top) cfViewScrollSettle(view, anchor);
}

// The height of the title row. The row is pinned to the top of the chat's area while the chat scrolls.
function cfViewStickyHeight(view) {
  const row = view.box.querySelector('.cf-title-row');
  return row ? row.offsetHeight : 0;
}

// The distance in px from el's top to its place 8px under the title row
function cfViewOffset(view, el) {
  const top = view.scroller ? view.scroller.getBoundingClientRect().top : 0;
  return el.getBoundingClientRect().top - top - cfViewStickyHeight(view) - 8;
}

// Scrolls the chat's area so el starts 8px under the title row
function cfViewScrollTo(view, el) {
  const by = cfViewOffset(view, el);
  if (view.scroller) view.scroller.scrollTop += by;
  else window.scrollBy(0, by);
}

// Scrolls to el, then again in the next frames: the messages near it are drawn after the scroll (content-visibility in
// lib/export-page.css), and their real heights move el. The scroll is made again until el is still for 5 frames, for at
// most CF_VIEW_SETTLE_MS, and never after the person scrolls, clicks or presses a key.
function cfViewScrollSettle(view, el) {
  const token = view.settling = new AbortController();
  const stop = () => {
    token.abort();
    if (view.settling === token) view.settling = null;
  };
  ['wheel', 'pointerdown', 'keydown', 'touchstart'].forEach(type => window.addEventListener(type, stop, { signal: token.signal, passive: true }));
  cfViewScrollTo(view, el);
  const until = performance.now() + CF_VIEW_SETTLE_MS;
  let still = 0;
  const step = () => {
    if (view.settling !== token || view.closed) return;
    if (Math.abs(cfViewOffset(view, el)) > 1) {
      cfViewScrollTo(view, el);
      still = 0;
    } else {
      still += 1;
    }
    if (still < 5 && performance.now() < until) requestAnimationFrame(step);
    else stop();
  };
  requestAnimationFrame(step);
}

// Wires clicking and the opening of sections in the box, once per box. The box's view is read at each event.
function cfViewWire(box) {
  if (box.dataset.cfWired) return;
  box.dataset.cfWired = '1';
  // The toggle event does not bubble. Its capture phase passes through the box.
  box.addEventListener('toggle', (e) => {
    const d = e.target;
    if (box.cfView && d.tagName === 'DETAILS' && d.open && d.dataset.lazy) cfViewFill(box.cfView, d);
  }, true);
  box.addEventListener('click', (e) => {
    const state = box.cfView;
    if (!state) return;
    const copy = e.target.closest('.cf-copy');
    if (copy) {
      // The button is in a section's header. Clicking it copies and leaves the section as it is.
      e.preventDefault();
      const entry = state.lazy[+copy.dataset.copy] || {};
      if (entry.text === undefined && entry.path) cfViewPasteText(state, entry).then(() => cfViewCopy(copy, entry.text || ''));
      else cfViewCopy(copy, entry.text || '');
      return;
    }
    const thumb = e.target.closest('.cf-thumb');
    if (thumb) {
      e.preventDefault();
      const list = thumb.dataset.list === 'files' ? state.fileImages : state.images;
      cfLightboxOpen(list, +thumb.dataset.img, item => cfViewImageUrl(state, item.path), thumb);
      return;
    }
    // Clicking a chip that is a link opens its file's address in a new tab with no script
    const chip = e.target.closest('button.cf-chip[data-path]');
    if (chip) {
      e.preventDefault();
      cfViewOpenFile(state, chip);
      return;
    }
    const mode = e.target.closest('.cf-mode-btn');
    if (mode) { cfViewSetMode(state, mode.dataset.mode); return; }
    // The body is drawn before the section opens. An opening section shows its body in its first frame.
    const summary = e.target.closest('summary');
    const details = summary && summary.parentElement;
    if (details && details.dataset.lazy && !details.open) cfViewFill(state, details);
  });
}

// The text of a paste card saved as a file: read once, or the plain note when it cannot be read
async function cfViewPasteText(view, entry) {
  if (entry.text !== undefined) return;
  if (!entry.reading) {
    entry.reading = (async () => {
      let got = null;
      try {
        got = view.host && view.host.readFile ? await view.host.readFile(entry.path) : null;
      } catch (e) {
        got = null;
        console.log('[VIEW] Pasted text not read:', entry.path, e && e.message);
      }
      entry.text = got && got.blob ? await got.blob.text() : "This file can't be shown here.";
    })();
  }
  await entry.reading;
}

async function cfViewCopy(btn, text) {
  let done = false;
  try {
    await navigator.clipboard.writeText(text);
    done = true;
  } catch (e) {
    // A page without clipboard access copies through a hidden text box
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { done = document.execCommand('copy'); } catch (err) { console.log('[VIEW] Copy failed:', err && err.message); }
    area.remove();
  }
  const label = btn.querySelector('span');
  if (!label) return;
  label.textContent = done ? 'Copied' : 'Not copied';
  clearTimeout(btn.cfCopyTimer);
  btn.cfCopyTimer = setTimeout(() => { label.textContent = 'Copy'; }, 1500);
}

// Lists the export's files folder: the Files section, the chips' sizes, and the old exports' file lines that name a saved file
async function cfViewLoadFiles(view) {
  let list = null;
  try {
    list = await view.host.listFiles();
  } catch (e) {
    console.log('[VIEW] Files folder not listed:', e && e.message);
  }
  if (view.closed || !Array.isArray(list)) return;
  view.files = new Map(list.map(f => [f.path.toLowerCase(), f]));
  const section = view.box.querySelector('.cf-files');
  if (section && list.length) {
    section.dataset.lazy = String(view.lazy.push({ kind: 'files', list }) - 1);
    section.querySelector('.cf-files-count').textContent = String(list.length);
    section.hidden = false;
    if (view.mode === 'expanded') { cfViewFill(view, section); section.open = true; }
  }
  cfViewChipSizes(view, view.box);
  cfViewMatchChips(view, view.box);
  cfViewWatchImages(view, view.box);
}

// The host's own buttons in the title row, such as Show in folder. actions: [{ label, icon, title, run(button) }], or a
// promise of them, which can resolve after the chat is shown.
async function cfViewAddActions(view, actions) {
  let list = [];
  try {
    list = (await actions) || [];
  } catch (e) {
    console.log('[VIEW] Chat actions not read:', e && e.message);
  }
  const slot = view.box.querySelector('.cf-actions');
  if (view.closed || !slot) return;
  list.forEach(action => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cf-action';
    btn.title = action.title || action.label;
    btn.innerHTML = `${cfViewIcon(action.icon || 'folder', 15)}<span></span>`;
    btn.querySelector('span').textContent = action.label;
    btn.addEventListener('click', () => action.run(btn));
    slot.appendChild(btn);
  });
}

// In the chat's place: a heading, plain words, and a button when action is { label, run }
function cfShowExportProblem(box, heading, text, action) {
  if (box.cfView) cfViewClose(box.cfView);
  box.classList.add('cf-view');
  box.cfView = null;
  box.innerHTML = `<div class="cf-problem"><h1 class="cf-problem-title">${cfHtmlEscape(heading)}</h1><p>${cfHtmlEscape(text)}</p></div>`;
  if (!action) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cf-problem-btn';
  btn.textContent = action.label;
  btn.addEventListener('click', action.run);
  box.querySelector('.cf-problem').appendChild(btn);
}
