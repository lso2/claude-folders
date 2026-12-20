// lib/chat-related.js
// The sidebar's Chats tab: a section for each folder and each Claude group that has the chat shown, then the chats
// updated last. A chat with no offline copy is shown dimmed, with no link.
// Globals: CF_RELATED_GROUPS, CF_RELATED_RECENTS, CF_RELATED_CAP, cfRelatedTime, cfRelatedSections, cfRelatedRowHtml,
//          cfRelatedHtml, cfRelatedDraw
// Depends on: lib/view-icons.js (cfViewIcon), lib/view-markdown.js (cfMdEscape)
// Notes: docs/notes/lib/chat-related.js.md

// The category of the folders linked to Claude's sidebar groups (CF_GROUP_CATEGORY of lib/group-folders.js, which the
// pages showing chats do not load)
const CF_RELATED_GROUPS = 'Claude groups';
const CF_RELATED_RECENTS = 15;
// Rows a section shows before its Show more row
const CF_RELATED_CAP = 25;

// The chat's last update in ms, else its date, else 0
function cfRelatedTime(chat) {
  const t = Date.parse(chat.updatedAt || chat.date || '');
  return Number.isFinite(t) ? t : 0;
}

// [{ kind: 'folder' | 'group' | 'recents', id, name, chats }]: the folders that hold chatId, its groups, then the
// CF_RELATED_RECENTS chats updated last that have an offline copy. folders: [{ id, name, category, chats }].
// has(chat): the chat has an offline copy. Each section lists its chats newest first.
function cfRelatedSections(chatId, folders, has) {
  const newest = list => list.slice().sort((a, b) => cfRelatedTime(b) - cfRelatedTime(a));
  const holding = folders.filter(f => (f.chats || []).some(c => c.id === chatId));
  const section = (f, kind) => ({ kind, id: f.id, name: f.name || 'Untitled folder', chats: newest(f.chats || []) });
  const known = new Map();
  folders.forEach(f => (f.chats || []).forEach(c => { if (!known.has(c.id)) known.set(c.id, c); }));
  return [
    ...holding.filter(f => f.category !== CF_RELATED_GROUPS).map(f => section(f, 'folder')),
    ...holding.filter(f => f.category === CF_RELATED_GROUPS).map(f => section(f, 'group')),
    { kind: 'recents', id: '', name: 'Recents', chats: newest([...known.values()].filter(has)).slice(0, CF_RELATED_RECENTS) }
  ];
}

// links.chat(chat): the address a row opens. The chat shown is marked as the current row.
function cfRelatedRowHtml(chat, chatId, has, links) {
  const esc = cfMdEscape;
  const title = chat.title || 'Untitled';
  const current = chat.id === chatId;
  if (!current && !has(chat)) {
    return `<span class="nav-item cf-rel-row cf-rel-none" aria-disabled="true" title="No offline copy yet"><span class="nav-label">${esc(title)}</span></span>`;
  }
  return `<a class="nav-item cf-rel-row${current ? ' active' : ''}" href="${esc(links.chat(chat))}" data-chat-id="${esc(chat.id)}" ` +
    `data-title="${esc(title)}" title="${esc(title)}"${current ? ' aria-current="page"' : ''}><span class="nav-label">${esc(title)}</span></a>`;
}

// A section: its icon and name, then its rows up to cap and a Show more row. links.folder(section): the address a
// folder's or a group's name opens. Recents has no address.
function cfRelatedHtml(section, chatId, has, links, cap) {
  const esc = cfMdEscape;
  const icon = cfViewIcon(section.kind === 'group' ? 'layers' : section.kind === 'recents' ? 'clock' : 'folder', 16);
  const name = `${icon}<span class="cf-rel-name">${esc(section.name)}</span>`;
  const head = section.kind === 'recents' ? `<div class="cf-rel-head">${name}</div>`
    : `<a class="cf-rel-head cf-rel-link" href="${esc(links.folder(section))}" data-folder-id="${esc(section.id)}" title="${esc(section.name)}">${name}</a>`;
  // The chat shown is listed even when it is past the cap
  const shown = Math.max(cap, section.chats.findIndex(c => c.id === chatId) + 1);
  const rows = section.chats.slice(0, shown).map(c => cfRelatedRowHtml(c, chatId, has, links)).join('');
  const more = section.chats.length - shown;
  const moreRow = more > 0 ? `<button type="button" class="nav-item cf-rel-more">Show ${more} more</button>` : '';
  return `<section class="cf-rel" data-kind="${section.kind}">${head}<div class="cf-rel-rows">${rows}${moreRow}</div></section>`;
}

// Draws the Chats tab into panel. open: { chat(id, title), folder(id) } for a page that shows them in place, or null
// for a page whose rows load their addresses. Clicking with Ctrl, Shift or the middle button opens the address.
function cfRelatedDraw(panel, sections, chatId, has, links, open) {
  panel.innerHTML = sections.map(s => cfRelatedHtml(s, chatId, has, links, CF_RELATED_CAP)).join('');
  panel.onclick = (e) => {
    const more = e.target.closest('.cf-rel-more');
    if (more) {
      const box = more.closest('.cf-rel');
      box.outerHTML = cfRelatedHtml(sections[[...panel.querySelectorAll('.cf-rel')].indexOf(box)], chatId, has, links, Infinity);
      return;
    }
    if (!open || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const row = e.target.closest('a.cf-rel-row');
    if (row) {
      e.preventDefault();
      if (row.dataset.chatId !== chatId) open.chat(row.dataset.chatId, row.dataset.title);
      return;
    }
    const head = e.target.closest('a.cf-rel-link');
    if (head) {
      e.preventDefault();
      open.folder(head.dataset.folderId);
    }
  };
}
