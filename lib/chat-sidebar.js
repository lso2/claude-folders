// lib/chat-sidebar.js
// The tab switch at the top of the sidebar while a chat is shown: the Chats tab lists the chats related to it, and the
// Outline tab the chat's outline. The tab chosen is remembered for the next chat.
// Globals: CF_SIDE_TAB_KEY, CF_SIDE_TABS, cfSideMount, cfSideUnmount, cfSideShow, cfSideStoredTab
// Depends on: lib/view-icons.js (cfViewIcon), lib/view-outline.js (cfOutlineState, cfOutlineReveal)
// Notes: docs/notes/lib/chat-sidebar.js.md

// The pages opened from disk share 1 localStorage, and the key carries the extension's name
const CF_SIDE_TAB_KEY = 'claudeFolders.chatSidebarTab';
// [tab, icon, label]
const CF_SIDE_TABS = [['chats', 'chats', 'Chats'], ['outline', 'outline', 'Outline']];

// Puts the tabs at the top of area, the sidebar's scroll area, and hides the area's own rows until cfSideUnmount.
// Returns { chats, outline }: the Chats panel and the nav the outline is drawn in.
function cfSideMount(area) {
  let side = area.querySelector(':scope > .cf-side');
  if (!side) {
    side = document.createElement('div');
    side.className = 'cf-side';
    const tabs = CF_SIDE_TABS.map(([tab, icon, label]) => `<button type="button" class="cf-side-tab" role="tab" data-tab="${tab}" ` +
      `aria-selected="false">${cfViewIcon(icon, 16)}<span>${label}</span></button>`).join('');
    side.innerHTML = `<div class="cf-side-tabs" role="tablist" aria-label="Sidebar">${tabs}</div>` +
      '<div class="cf-side-panel cf-side-chats" data-panel="chats" role="tabpanel" aria-label="Chats"></div>' +
      '<nav class="cf-side-panel cf-outline" data-panel="outline" role="tabpanel" aria-label="Outline"></nav>';
    side.querySelector('.cf-side-tabs').addEventListener('click', (e) => {
      const tab = e.target.closest('.cf-side-tab');
      if (tab) cfSideShow(side, tab.dataset.tab, true);
    });
    area.prepend(side);
  }
  area.classList.add('cf-side-on');
  cfSideShow(side, cfSideStoredTab(), false);
  return { chats: side.querySelector('[data-panel="chats"]'), outline: side.querySelector('[data-panel="outline"]') };
}

// The sidebar's own rows are shown again
function cfSideUnmount(area) {
  const side = area.querySelector(':scope > .cf-side');
  if (side) side.remove();
  area.classList.remove('cf-side-on');
}

// Shows tab, 'chats' or 'outline'. keep: the choice is stored for the next chat.
function cfSideShow(side, tab, keep) {
  side.querySelectorAll('.cf-side-tab').forEach(btn => btn.setAttribute('aria-selected', String(btn.dataset.tab === tab)));
  side.querySelectorAll('.cf-side-panel').forEach(panel => { panel.hidden = panel.dataset.panel !== tab; });
  if (side.parentElement) side.parentElement.scrollTop = 0;
  if (tab === 'outline' && cfOutlineState) cfOutlineReveal(cfOutlineState);
  if (!keep) return;
  try {
    localStorage.setItem(CF_SIDE_TAB_KEY, tab);
  } catch (e) {
    console.log('[VIEW] The sidebar tab was not stored:', e && e.message);
  }
}

// The tab chosen last, else Outline
function cfSideStoredTab() {
  try {
    return localStorage.getItem(CF_SIDE_TAB_KEY) === 'chats' ? 'chats' : 'outline';
  } catch (e) {
    console.log('[VIEW] The sidebar tab was not read:', e && e.message);
    return 'outline';
  }
}
