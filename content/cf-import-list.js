// content/cf-import-list.js
// The chat list at the right of the import dialog, with a checkbox for each chat of the account.
// Globals: CF_IMPORT_ROW_NOTES, CF_IMPORT_LIST_ARROW, cfImportListHtml, cfImportSurfaceHtml,
//          cfImportRowHtml, cfImportListPane
// Depends on: content/cf-text.js (cfEscapeHtml), content/cf-migrate.js (the rows of cfPlanMigration), inject.css
// Notes: docs/notes/content/cf-import-list.js.md

// The words beside a chat, by its status in the plan. A new chat has none.
const CF_IMPORT_ROW_NOTES = {
  imported: 'Imported before',
  deleted: 'Imported before, copy deleted',
  here: 'Already in this account',
  noExport: 'No export'
};
// Font Awesome Free 6.5.2 chevron-right (https://fontawesome.com/license/free, CC BY 4.0)
const CF_IMPORT_LIST_ARROW = '<svg class="cf-import-arrow" width="10" height="14" viewBox="0 0 320 512" fill="currentColor" aria-hidden="true"><path d="M310.6 233.4c12.5 12.5 12.5 32.8 0 45.3l-192 192c-12.5 12.5-32.8 12.5-45.3 0s-12.5-32.8 0-45.3L242.7 256 73.4 86.6c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0l192 192z"/></svg>';

function cfImportListHtml() {
  return `
    <section class="cf-import-pane" id="cf-import-pane" aria-label="Chats to import" hidden>
      <div class="cf-import-pane-in">
        <input type="search" class="cf-import-find" placeholder="Find a chat or folder" aria-label="Find a chat or folder">
        <div class="cf-import-pane-tools">
          <button type="button" class="cf-import-all" data-check="1">Check all</button>
          <button type="button" class="cf-import-all" data-check="">Uncheck all</button>
          <button type="button" class="cf-import-all" data-check="default" title="Check the new chats and set each switch to the chat's own kind">Default</button>
          <span class="cf-import-pane-count" role="status"></span>
        </div>
        <ul class="cf-import-list"></ul>
      </div>
    </section>`;
}

// The row's switch between a chat and a Cowork task
function cfImportSurfaceHtml(row) {
  const option = (value, label) => `<button type="button" role="radio" data-surface="${value}" aria-checked="${row.surface === value}"${row.status === 'noExport' ? ' disabled' : ''}>${label}</button>`;
  return `<span class="cf-import-surface" role="radiogroup" aria-label="Import ${cfEscapeHtml(row.title)} as" data-id="${cfEscapeHtml(row.id)}">${option('chat', 'Chat')}${option('cowork', 'Cowork')}</span>`;
}

// split: false on a page with one message box for chats and tasks, where the switch is left out
function cfImportRowHtml(row, split) {
  const note = [row.folder, row.cowork ? 'Cowork' : '', row.unsynced ? 'Exported, not synced yet' : '', CF_IMPORT_ROW_NOTES[row.status] || ''].filter(Boolean).join(', ');
  return `<li><label class="cf-import-row"><input type="checkbox" data-id="${cfEscapeHtml(row.id)}"${row.included ? ' checked' : ''}${row.status === 'noExport' ? ' disabled' : ''}>` +
    `<span class="cf-import-row-text"><span class="cf-import-row-title">${cfEscapeHtml(row.title)}</span><span class="cf-import-row-note">${cfEscapeHtml(note)}</span></span></label>${split ? cfImportSurfaceHtml(row) : ''}</li>`;
}

// pane: the element of cfImportListHtml. onPick(ids, checked) is called for each click on a checkbox, Check all or
// Uncheck all, and onDefault(ids) for Default. The 3 buttons apply to the chats the search shows. onSurface(id, surface) is called for the row's switch,
// drawn when split is true. Returns { show(rows), toggle() }: toggle opens or
// closes the pane and returns true when it is open.
function cfImportListPane(pane, split, onPick, onSurface, onDefault) {
  const list = pane.querySelector('.cf-import-list');
  const find = pane.querySelector('.cf-import-find');
  const count = pane.querySelector('.cf-import-pane-count');
  let rows = [];
  let drawn = '';
  const shownRows = () => {
    const words = find.value.trim().toLowerCase();
    return rows.filter(row => !words || `${row.title}\n${row.folder}`.toLowerCase().includes(words));
  };
  const draw = () => {
    const shown = shownRows();
    // The same chats in the same states are left in place, and only their checkboxes are set
    const next = shown.map(row => `${row.id} ${row.status}`).join('\n');
    if (next !== drawn || !shown.length) {
      const top = list.scrollTop;
      list.innerHTML = shown.length ? shown.map(row => cfImportRowHtml(row, split)).join('') : '<li class="cf-import-none">No chats found</li>';
      list.scrollTop = top;
      drawn = next;
    } else {
      list.querySelectorAll('input').forEach((box, i) => { box.checked = shown[i].included; });
      list.querySelectorAll('.cf-import-surface').forEach((group, i) => group.querySelectorAll('button').forEach(btn => {
        btn.setAttribute('aria-checked', String(btn.dataset.surface === shown[i].surface));
      }));
    }
    count.textContent = `${rows.filter(row => row.included).length} of ${rows.length} checked`;
  };
  list.addEventListener('change', (e) => onPick([e.target.dataset.id], e.target.checked));
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('.cf-import-surface button');
    if (btn) onSurface(btn.parentElement.dataset.id, btn.dataset.surface);
  });
  find.addEventListener('input', () => {
    list.scrollTop = 0;
    draw();
  });
  pane.querySelectorAll('.cf-import-all').forEach(btn => btn.addEventListener('click', () => {
    const ids = shownRows().filter(row => row.status !== 'noExport').map(row => row.id);
    if (btn.dataset.check === 'default') onDefault(ids);
    else onPick(ids, !!btn.dataset.check);
  }));
  return {
    show(newRows) {
      rows = newRows.slice().sort((a, b) => b.at - a.at);
      if (!pane.hidden) draw();
    },
    toggle() {
      pane.hidden = !pane.hidden;
      if (!pane.hidden) {
        draw();
        // In a narrow window the pane is below the options (inject.css)
        requestAnimationFrame(() => pane.scrollIntoView({ block: 'nearest' }));
      }
      return !pane.hidden;
    }
  };
}
