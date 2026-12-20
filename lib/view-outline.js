// lib/view-outline.js
// The outline of the chat shown, in the sidebar's Outline tab: the chat's title, each message and the headings of
// Claude's replies. The entry of the part in view is marked as the chat scrolls, and a filter narrows the list.
// Globals: cfOutlineState, cfOutlineEntries, cfOutlineHtml, cfOutlineBuild, cfOutlineStop, cfOutlineMark, cfOutlineReveal,
//          cfOutlineWatch, cfOutlineAbove, cfOutlineScrollTop, cfOutlineGo, cfOutlineFilter
// Depends on: lib/view-icons.js (cfViewIcon), lib/view-markdown.js (cfMdEscape), lib/export-page.js (cfViewScrollSettle,
//             cfViewStickyHeight)
// Notes: docs/notes/lib/view-outline.js.md

// { nav, view, entries, links, msgs, active, observer, resize, seen, onScroll } of the outline drawn last, until it is
// stopped.
// msgs: the chat's messages in page order. Each entry's msg is the index of the message that holds it.
let cfOutlineState = null;

// [{ id, level, label, human, el }] in page order: the title, each message, and the titles inside Claude's text. A
// title is an h1 to h4, or a short paragraph that is all bold, the way Claude often titles its sections. A reply with
// titles is listed by them, nested by their level inside that reply; a reply with none by its first line. Titles in
// closed parts (Claude's process, code) are left out. view: the view lib/export-page.js drew.
function cfOutlineEntries(view) {
  const entries = [{ id: 'cf-top', level: 0, label: view.title, human: false, el: null }];
  const clean = (text) => String(text || '').replace(/\s+/g, ' ').replace(/^[*_`\s]+|[*_`\s]+$/g, '').trim();
  view.box.querySelectorAll('.cf-chat > .cf-msg').forEach((msg, i) => {
    if (!msg.id) msg.id = `cf-m-${i + 1}`;
    const human = msg.classList.contains('cf-msg-human');
    const head = msg.querySelector(':scope > .cf-msg-head');
    const titles = human ? [] : Array.from(msg.querySelectorAll('.cf-msg-body :is(h1, h2, h3, h4, p)')).filter(el => {
      if (el.closest('details') !== msg || !el.textContent.trim()) return false;
      if (el.tagName !== 'P') return true;
      const bold = el.children.length === 1 && el.firstElementChild.tagName === 'STRONG' && el.textContent.trim() === el.firstElementChild.textContent.trim();
      return bold && el.textContent.trim().length <= 80 && !/[.!?]$/.test(el.textContent.trim());
    });
    if (!titles.length) {
      const preview = clean((msg.querySelector(':scope > .cf-msg-head .cf-msg-preview') || {}).textContent);
      const steps = !human && msg.querySelector('.cf-msg-body .cf-process');
      const label = preview || (human ? 'Message' : steps ? 'Claude\'s process' : 'Reply');
      entries.push({ id: msg.id, level: human ? 1 : 2, label, human, el: head });
      return;
    }
    const heads = titles.filter(el => el.tagName !== 'P').map(el => +el.tagName[1]);
    const top = heads.length ? Math.min(...heads) : 1;
    let under = 1;
    titles.forEach((el, k) => {
      if (!el.id) el.id = `${msg.id}-h${k + 1}`;
      // A bold title is listed 1 level under the heading before it in the reply
      const level = el.tagName === 'P' ? Math.min(4, under + 1) : Math.min(4, 2 + (+el.tagName[1] - top));
      if (el.tagName !== 'P') under = level;
      entries.push({ id: el.id, level, label: clean(el.textContent), human: false, el });
    });
  });
  return entries;
}

function cfOutlineHtml(entries) {
  const esc = cfMdEscape;
  const items = entries.map((e, k) => `<li class="cf-ol-item cf-ol-l${e.level}${e.human ? ' cf-ol-human' : ''}">` +
    `<a href="#${esc(e.id)}" data-k="${k}" title="${esc(e.label)}">${esc(e.label)}</a></li>`).join('');
  return `<div class="cf-ol-tools"><label class="cf-ol-filter">${cfViewIcon('search', 14)}` +
    `<input type="search" placeholder="Filter the outline" aria-label="Filter the outline" autocomplete="off"></label></div>` +
    `<ol class="cf-ol-list">${items}</ol><p class="cf-ol-none" hidden>No entries match.</p>`;
}

// Draws the outline of the view lib/export-page.js drew into nav, and runs it. The outline drawn before is stopped.
function cfOutlineBuild(nav, view) {
  cfOutlineStop();
  const entries = cfOutlineEntries(view);
  nav.innerHTML = cfOutlineHtml(entries);
  const msgs = Array.from(view.box.querySelectorAll('.cf-chat > .cf-msg'));
  const index = new Map(msgs.map((m, i) => [m, i]));
  entries.forEach(e => { e.msg = e.el ? index.get(e.el.closest('.cf-msg')) : -1; });
  const state = cfOutlineState = {
    nav, view, entries, msgs, links: Array.from(nav.querySelectorAll('.cf-ol-item > a')), active: -1, observer: null, resize: null,
    seen: new Set(), onScroll: null
  };
  // The same nav holds the outline of each chat shown. Each build sets its own click handler on it.
  nav.onclick = (e) => {
    const link = e.target.closest('.cf-ol-item > a');
    if (!link || cfOutlineState !== state) return;
    e.preventDefault();
    cfOutlineGo(state, +link.dataset.k);
  };
  nav.querySelector('input').addEventListener('input', (e) => cfOutlineFilter(nav, e.target.value));
  cfOutlineWatch(state);
  console.log('[VIEW] Outline:', entries.length, 'entries');
}

// The outline drawn last stops following the chat's scrolling
function cfOutlineStop() {
  const state = cfOutlineState;
  if (!state) return;
  if (state.observer) state.observer.disconnect();
  if (state.resize) state.resize.disconnect();
  (state.view.scroller || window).removeEventListener('scroll', state.onScroll);
  cfOutlineState = null;
}

// Marks entry k and scrolls the sidebar to it
function cfOutlineMark(state, k) {
  if (state.active === k || !state.links[k]) return;
  if (state.links[state.active]) state.links[state.active].parentElement.classList.remove('cf-ol-active');
  state.active = k;
  state.links[k].parentElement.classList.add('cf-ol-active');
  cfOutlineReveal(state);
}

// Scrolls the sidebar so the marked entry is in its view. A hidden outline (the Chats tab shown) is left as it is.
function cfOutlineReveal(state) {
  const link = state.links[state.active];
  if (!link || !link.offsetParent) return;
  const area = state.nav.closest('.sidebar-scroll') || state.nav;
  const box = area.getBoundingClientRect();
  const at = link.getBoundingClientRect();
  // The tabs and the filter box are at the area's top
  if (at.top < box.top + 96 || at.bottom > box.bottom - 40) area.scrollTop += at.top - box.top - area.clientHeight / 3;
}

// The entry marked is the first of those inside a band under the title row: the upper 40% of the chat's area. While no
// entry is in the band, the entry marked is the last one that starts above it. The top of the chat marks the title.
// The band is set again when the title row changes height (a narrower window wraps it).
function cfOutlineWatch(state) {
  const update = () => {
    if (cfOutlineScrollTop(state) < 40) cfOutlineMark(state, 0);
    else if (state.seen.size) cfOutlineMark(state, Math.min(...state.seen));
    else cfOutlineMark(state, cfOutlineAbove(state));
  };
  const observe = () => {
    if (state.observer) state.observer.disconnect();
    state.seen.clear();
    state.observer = new IntersectionObserver((records) => {
      records.forEach(r => {
        const k = +r.target.dataset.cfOutline;
        if (r.isIntersecting) state.seen.add(k);
        else state.seen.delete(k);
      });
      update();
    }, { root: state.view.scroller || null, rootMargin: `-${cfViewStickyHeight(state.view) + 8}px 0px -60% 0px` });
    state.entries.forEach((e, k) => {
      if (!e.el) return;
      e.el.dataset.cfOutline = String(k);
      state.observer.observe(e.el);
    });
  };
  observe();
  const row = state.view.box.querySelector('.cf-title-row');
  let height = row ? row.offsetHeight : 0;
  if (row) {
    state.resize = new ResizeObserver(() => {
      if (cfOutlineState !== state || row.offsetHeight === height) return;
      height = row.offsetHeight;
      observe();
    });
    state.resize.observe(row);
  }
  // The scroll is read once per frame
  let frame = 0;
  state.onScroll = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (cfOutlineState === state) update();
    });
  };
  (state.view.scroller || window).addEventListener('scroll', state.onScroll, { passive: true });
  update();
}

// The last entry whose part starts above the band's top. The message that holds that line is found by halving the
// message list: a message's own box is read with no layout of the parts inside it, which are drawn only near the
// screen (content-visibility in lib/export-page.css). Its entries are read after, from its last. A title inside a
// closed message is placed at the message's header.
function cfOutlineAbove(state) {
  const line = (state.view.scroller ? state.view.scroller.getBoundingClientRect().top : 0) + cfViewStickyHeight(state.view) + 9;
  let lo = 0;
  let hi = state.msgs.length - 1;
  let msg = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (state.msgs[mid].getBoundingClientRect().top <= line) {
      msg = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (msg < 0) return 0;
  const topOf = (el) => (el.getClientRects().length ? el : state.msgs[msg].querySelector(':scope > .cf-msg-head')).getBoundingClientRect().top;
  // Entries of later messages start below the line. An entry of this message is marked when it starts above the line,
  // else the last entry before the message.
  let k = state.entries.length - 1;
  while (k > 0 && state.entries[k].msg > msg) k -= 1;
  while (k > 0 && state.entries[k].msg === msg && topOf(state.entries[k].el) > line) k -= 1;
  return k;
}

function cfOutlineScrollTop(state) {
  return state.view.scroller ? state.view.scroller.scrollTop : window.scrollY;
}

// Opens the message that holds the entry's part and scrolls to it (lib/export-page.js cfViewScrollSettle)
function cfOutlineGo(state, k) {
  const entry = state.entries[k];
  if (!entry) return;
  cfOutlineMark(state, k);
  if (!entry.el) {
    if (state.view.scroller) state.view.scroller.scrollTop = 0;
    else window.scrollTo({ top: 0 });
    return;
  }
  const msg = entry.el.closest('.cf-msg');
  if (msg && !msg.open) msg.open = true;
  cfViewScrollSettle(state.view, entry.el);
}

// Shows the entries whose words hold the text typed. The title is always shown.
function cfOutlineFilter(nav, text) {
  const words = String(text || '').trim().toLowerCase();
  let shown = 0;
  nav.querySelectorAll('.cf-ol-item').forEach((li, k) => {
    const match = !words || k === 0 || li.textContent.toLowerCase().includes(words);
    li.hidden = !match;
    if (match && k) shown += 1;
  });
  nav.querySelector('.cf-ol-none').hidden = !words || shown > 0;
}
