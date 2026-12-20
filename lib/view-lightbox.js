// lib/view-lightbox.js
// The image viewer of the offline chat view: a dark overlay with the image fit to the screen, zoom by buttons, wheel and
// keys, drag to pan, and the previous and next image of the list it was opened with.
// Loaded by the organizer, the offline library and the chat page files (copied beside them by lib/data-file.js).
// Globals: CF_LB_STEP, cfLightbox, cfLightboxOpen, cfLightboxBuild, cfLightboxShow, cfLightboxFit, cfLightboxZoomAt,
//          cfLightboxApply, cfLightboxClose, cfLightboxKey, cfLightboxPointer
// Depends on: lib/view-icons.js (cfViewIcon)
// Notes: docs/notes/lib/view-lightbox.js.md

const CF_LB_STEP = 1.25;
// The viewer's elements and state: items [{ name }], index, load(item) -> Promise<url or null>, the opener to refocus,
// the natural size, scale and offset of the image
let cfLightbox = null;

// items: [{ name, ... }], load: the item's image address, opener: the element that gets the focus back on close
function cfLightboxOpen(items, index, load, opener) {
  if (!items || !items.length) return;
  // A page drawn again has lost the viewer's elements
  const lb = cfLightbox && cfLightbox.el.isConnected ? cfLightbox : cfLightboxBuild();
  lb.items = items;
  lb.load = load;
  lb.opener = opener || document.activeElement;
  lb.el.hidden = false;
  document.documentElement.classList.add('cf-lb-open');
  lb.el.querySelector('[data-lb="close"]').focus();
  cfLightboxShow(index);
}

function cfLightboxBuild() {
  const first = !cfLightbox;
  const el = document.createElement('div');
  el.className = 'cf-lb';
  el.hidden = true;
  el.tabIndex = -1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Image viewer');
  const btn = (name, icon, label) => `<button type="button" class="cf-lb-btn" data-lb="${name}" title="${label}" aria-label="${label}">${cfViewIcon(icon, 18)}</button>`;
  el.innerHTML = `<div class="cf-lb-bar"><div class="cf-lb-group">${btn('prev', 'left', 'Previous image')}${btn('next', 'right', 'Next image')}</div>` +
    `<div class="cf-lb-group">${btn('out', 'zoomOut', 'Zoom out')}<span class="cf-lb-zoom" aria-live="polite">100%</span>${btn('in', 'zoomIn', 'Zoom in')}` +
    `${btn('fit', 'fit', 'Fit to screen')}${btn('close', 'close', 'Close')}</div></div>` +
    `<div class="cf-lb-stage"><img class="cf-lb-img" alt="" draggable="false"><div class="cf-lb-wait"></div></div>` +
    `<div class="cf-lb-caption"><span class="cf-lb-name"></span><span class="cf-lb-count"></span></div>`;
  document.body.appendChild(el);
  const lb = cfLightbox = {
    el, stage: el.querySelector('.cf-lb-stage'), img: el.querySelector('.cf-lb-img'), wait: el.querySelector('.cf-lb-wait'),
    items: [], index: 0, load: null, opener: null, nw: 0, nh: 0, scale: 1, fit: 1, x: 0, y: 0, drag: null, moved: false, downOnStage: false, token: 0
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lb]');
    if (b) {
      const act = b.dataset.lb;
      if (act === 'close') cfLightboxClose();
      else if (act === 'prev') cfLightboxShow(lb.index - 1);
      else if (act === 'next') cfLightboxShow(lb.index + 1);
      else if (act === 'fit') cfLightboxFit();
      else cfLightboxZoomAt(lb.stage.clientWidth / 2, lb.stage.clientHeight / 2, lb.scale * (act === 'in' ? CF_LB_STEP : 1 / CF_LB_STEP));
      return;
    }
    // A click on the dark area around the image closes; a press on the image or a drag does not
    if (e.target === lb.stage && lb.downOnStage && !lb.moved) cfLightboxClose();
  });
  // Once per page: the keys are read on the document, so they work after a click moves the focus off the buttons
  if (first) {
    document.addEventListener('keydown', cfLightboxKey, true);
    window.addEventListener('resize', () => {
      const cur = cfLightbox;
      if (!cur || cur.el.hidden || !cur.nw) return;
      const atFit = Math.abs(cur.scale - cur.fit) < 0.001;
      cur.fit = Math.min(1, (cur.stage.clientWidth - 32) / cur.nw, (cur.stage.clientHeight - 16) / cur.nh);
      if (atFit) cfLightboxFit(); else cfLightboxApply();
    });
  }
  lb.stage.addEventListener('wheel', (e) => {
    if (!lb.nw) return;
    e.preventDefault();
    const r = lb.stage.getBoundingClientRect();
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    cfLightboxZoomAt(e.clientX - r.left, e.clientY - r.top, lb.scale * Math.exp(-delta * 0.0015));
  }, { passive: false });
  lb.stage.addEventListener('dblclick', (e) => {
    if (!lb.nw) return;
    const r = lb.stage.getBoundingClientRect();
    const atFit = Math.abs(lb.scale - lb.fit) < 0.001;
    // Fit and 100% when the image is larger than the screen; fit and 2 times fit when it is not
    const target = atFit ? (lb.fit < 1 ? 1 : lb.fit * 2) : lb.fit;
    cfLightboxZoomAt(e.clientX - r.left, e.clientY - r.top, target);
  });
  cfLightboxPointer(lb);
  return lb;
}

// Drag pans an image larger than the screen
function cfLightboxPointer(lb) {
  lb.stage.addEventListener('pointerdown', (e) => {
    lb.moved = false;
    lb.downOnStage = e.target === lb.stage;
    if (e.button !== 0 || !lb.nw || (lb.nw * lb.scale <= lb.stage.clientWidth && lb.nh * lb.scale <= lb.stage.clientHeight)) return;
    lb.drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: lb.x, y: lb.y };
    lb.stage.setPointerCapture(e.pointerId);
    lb.stage.classList.add('cf-lb-dragging');
    e.preventDefault();
  });
  lb.stage.addEventListener('pointermove', (e) => {
    if (!lb.drag || e.pointerId !== lb.drag.id) return;
    const dx = e.clientX - lb.drag.sx;
    const dy = e.clientY - lb.drag.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) lb.moved = true;
    lb.x = lb.drag.x + dx;
    lb.y = lb.drag.y + dy;
    cfLightboxApply();
  });
  const end = (e) => {
    if (!lb.drag || e.pointerId !== lb.drag.id) return;
    lb.drag = null;
    lb.stage.classList.remove('cf-lb-dragging');
  };
  lb.stage.addEventListener('pointerup', end);
  lb.stage.addEventListener('pointercancel', end);
}

async function cfLightboxShow(index) {
  const lb = cfLightbox;
  if (index < 0 || index >= lb.items.length) return;
  lb.index = index;
  const item = lb.items[index];
  const token = ++lb.token;
  lb.el.querySelector('.cf-lb-name').textContent = item.name || '';
  lb.el.querySelector('.cf-lb-count').textContent = lb.items.length > 1 ? `${index + 1} of ${lb.items.length}` : '';
  lb.el.querySelector('[data-lb="prev"]').disabled = index === 0;
  lb.el.querySelector('[data-lb="next"]').disabled = index === lb.items.length - 1;
  lb.nw = 0;
  lb.img.hidden = true;
  lb.img.removeAttribute('src');
  lb.wait.textContent = 'Loading the image...';
  lb.wait.hidden = false;
  let url = null;
  try {
    url = await lb.load(item);
  } catch (e) {
    console.log('[LIGHTBOX] Image not read:', e && e.message);
  }
  if (token !== lb.token) return;
  if (!url) { lb.wait.textContent = "This image can't be shown here."; return; }
  lb.img.onload = () => {
    if (token !== lb.token) return;
    lb.nw = lb.img.naturalWidth || 1;
    lb.nh = lb.img.naturalHeight || 1;
    lb.img.style.width = `${lb.nw}px`;
    lb.img.style.height = `${lb.nh}px`;
    lb.wait.hidden = true;
    lb.img.hidden = false;
    lb.fit = Math.min(1, (lb.stage.clientWidth - 32) / lb.nw, (lb.stage.clientHeight - 16) / lb.nh);
    cfLightboxFit();
  };
  lb.img.onerror = () => {
    if (token !== lb.token) return;
    console.log('[LIGHTBOX] Image did not decode:', item.name);
    lb.wait.textContent = "This image can't be shown here.";
  };
  lb.img.alt = item.alt || item.name || '';
  lb.img.src = url;
  // The neighbors load ahead, so stepping through is quick
  [index - 1, index + 1].forEach(k => { if (k >= 0 && k < lb.items.length) Promise.resolve(lb.load(lb.items[k])).catch(() => {}); });
}

function cfLightboxFit() {
  const lb = cfLightbox;
  if (!lb.nw) return;
  lb.scale = lb.fit;
  lb.x = (lb.stage.clientWidth - lb.nw * lb.scale) / 2;
  lb.y = (lb.stage.clientHeight - lb.nh * lb.scale) / 2;
  cfLightboxApply();
}

// Zooms so the image point under (px, py) in the stage stays under it
function cfLightboxZoomAt(px, py, scale) {
  const lb = cfLightbox;
  if (!lb.nw) return;
  const next = Math.min(Math.max(scale, Math.min(lb.fit, 1) / 4), Math.max(8, lb.fit * 2));
  const ix = (px - lb.x) / lb.scale;
  const iy = (py - lb.y) / lb.scale;
  lb.scale = next;
  lb.x = px - ix * next;
  lb.y = py - iy * next;
  cfLightboxApply();
}

// An image smaller than the stage is centered; a larger one keeps its edges at or past the stage's edges
function cfLightboxApply() {
  const lb = cfLightbox;
  const W = lb.stage.clientWidth;
  const H = lb.stage.clientHeight;
  const w = lb.nw * lb.scale;
  const h = lb.nh * lb.scale;
  lb.x = w <= W ? (W - w) / 2 : Math.min(0, Math.max(W - w, lb.x));
  lb.y = h <= H ? (H - h) / 2 : Math.min(0, Math.max(H - h, lb.y));
  lb.img.style.transform = `translate(${lb.x}px, ${lb.y}px) scale(${lb.scale})`;
  lb.el.querySelector('.cf-lb-zoom').textContent = `${Math.round(lb.scale * 100)}%`;
  lb.stage.classList.toggle('cf-lb-pannable', w > W || h > H);
}

function cfLightboxClose() {
  const lb = cfLightbox;
  if (!lb || lb.el.hidden) return;
  lb.token++;
  lb.el.hidden = true;
  lb.img.removeAttribute('src');
  document.documentElement.classList.remove('cf-lb-open');
  if (lb.opener && lb.opener.isConnected) lb.opener.focus();
}

// Escape closes, the plus and equals keys zoom in, the minus key zooms out, 0 fits, the arrows step through the
// images, and Tab cycles through the viewer's buttons
function cfLightboxKey(e) {
  const lb = cfLightbox;
  if (!lb || lb.el.hidden) return;
  const center = () => [lb.stage.clientWidth / 2, lb.stage.clientHeight / 2];
  if (e.key === 'Escape') cfLightboxClose();
  else if (e.key === '+' || e.key === '=') cfLightboxZoomAt(...center(), lb.scale * CF_LB_STEP);
  else if (e.key === '-' || e.key === '_') cfLightboxZoomAt(...center(), lb.scale / CF_LB_STEP);
  else if (e.key === '0') cfLightboxFit();
  else if (e.key === 'ArrowLeft') cfLightboxShow(lb.index - 1);
  else if (e.key === 'ArrowRight') cfLightboxShow(lb.index + 1);
  else if (e.key === 'Tab') {
    const btns = [...lb.el.querySelectorAll('button:not([disabled])')];
    const at = btns.indexOf(document.activeElement);
    const next = e.shiftKey ? (at <= 0 ? btns.length - 1 : at - 1) : (at === btns.length - 1 ? 0 : at + 1);
    btns[next].focus();
  } else return;
  e.preventDefault();
  e.stopPropagation();
}
