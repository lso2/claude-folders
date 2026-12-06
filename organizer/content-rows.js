// organizer/content-rows.js
// Draws one chat of the search's Chats list: its title, folder, account, dates, snippet holder and buttons.
// Shared with the offline library.
// Globals: contentHelperReady, contentDateText, contentRowDates, contentSearchRowHtml
// Depends on: organizer/content-sort.js (contentSortKey, contentSortValue), organizer/accounts.js (viewAccountLabels),
//             lib/html-escape.js (esc, safeUrl), lib/chat-markdown.js (formatStamp), the page's host file
//             (cfHostExportFileUrl, cfHostExportChat): organizer/organizer-host.js, or standalone/library-host.js
// Notes: docs/notes/organizer/content-rows.js.md

// True once Claude Folders Helper answers and finds the data folder: the rows get Show in folder
// (organizer/content-search.js asks cfHostHelperReady once per page).
let contentHelperReady = false;

// "Nov 3, 2026", with the time and zone for the date the list is sorted on. A bare date stays that day.
function contentDateText(value, withTime) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatStamp(value);
  const when = new Date(value);
  if (!Number.isFinite(when.getTime())) return null;
  const day = { year: 'numeric', month: 'short', day: 'numeric' };
  return when.toLocaleString('en-US', withTime ? { ...day, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } : day);
}

// The chat's first and last message, and its export for Sort by Export date. The date the list is sorted on is bold.
// The values are the ones Sort by compares (organizer/chat-sort.js chatSortValue).
function contentRowDates(row) {
  const dates = [
    { key: 'oldest', label: 'First message', value: row.chat.createdAt },
    { key: 'recent', label: 'Last message', value: row.chat.updatedAt || row.chat.date }
  ];
  if (contentSortKey === 'exported') dates.push({ key: 'exported', label: 'Exported', value: contentSortValue(row, 'exported') });
  return dates.map(d => {
    const sorted = d.key === contentSortKey;
    const when = contentDateText(d.value, sorted);
    const text = when ? `${d.label} ${when}` : `${d.label}: not recorded`;
    return `<span class="content-search-date${sorted ? ' sorted' : ''}">${esc(text)}</span>`;
  }).join('');
}

// row: { chat, folder, byTitle, matchFiles, files, exported }. A chat with an export opens it from its title and View
// export. This login's chat with no export has Download where the organizer can export it (cfHostExportChat). View
// chat is on every chat with an address; another account's chat opens in a browser signed in to that account.
function contentSearchRowHtml(row) {
  const chat = row.chat;
  const id = esc(chat.id);
  const name = esc(chat.title || 'Untitled');
  const other = !!chat.cfAccountLabel;
  const file = row.matchFiles[0] || row.files[0] || '';
  const link = /^https?:\/\//i.test(String(chat.url || '')) ? safeUrl(chat.url) : '';
  const account = viewAccountLabels.get(chat.id) || chat.cfAccountLabel;
  let title = `<span class="content-search-chat">${name}</span>`;
  if (row.exported) title = `<a class="content-search-chat content-search-open" href="#" data-chat-id="${id}" data-title="${name}" title="Open this chat's export">${name}</a>`;
  else if (link) title = `<a class="content-search-chat" href="${link}" target="_blank" rel="noopener">${name}</a>`;
  const meta = [`<span class="content-search-tag">${esc(row.folder.category)}</span>`, `<span>${esc(row.folder.name)}</span>`];
  if (account) meta.push(`<span class="content-search-account">${esc(account)}</span>`);
  const actions = [];
  if (row.exported) actions.push(`<button class="btn-secondary content-search-open" data-chat-id="${id}" data-title="${name}">View export</button>`);
  else if (!other && cfHostExportChat) actions.push(`<button class="btn-secondary content-search-download" data-chat-id="${id}" data-title="${name}" title="Export this chat to chats/ in the data folder">Download</button>`);
  if (row.exported && contentHelperReady) actions.push(`<button class="btn-secondary content-search-reveal" data-chat-id="${id}" data-file="${esc(file)}">Show in folder</button>`);
  const fileUrl = file && cfHostExportFileUrl ? cfHostExportFileUrl(file) : '';
  if (fileUrl) actions.push(`<a class="btn-secondary content-search-file" href="${esc(fileUrl)}" target="_blank" rel="noopener">Open .md file</a>`);
  const where = other ? ` title="Opens in a browser signed in to ${esc(account)}"` : '';
  if (link) actions.push(`<a class="btn-secondary content-search-claude" href="${link}" target="_blank" rel="noopener"${where}>View chat</a>`);
  const snippetFile = row.matchFiles[0] || (row.byTitle ? row.files[0] : '');
  const snippet = snippetFile ? `<div class="content-search-snippet" data-file="${esc(snippetFile)}"></div>` : '';
  return `<li class="content-search-row"><div class="content-search-main">${title}<div class="content-search-meta">${meta.join('')}</div><div class="content-search-dates">${contentRowDates(row)}</div>${snippet}</div><div class="content-search-actions">${actions.join('')}</div></li>`;
}
