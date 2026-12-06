// popup/popup-sync-check.js
// Colors the popup's sync icon orange while a sync has work, and on click runs the sync or offers a forced resync.
// Globals: POPUP_SYNC_LIST_SIZE, popupSyncWork, readPopupSessionWork, readPopupSyncWork, popupSyncWorkText,
//          popupSyncReadErrors, renderPopupSyncIcon, onPopupSyncIconClick
// Depends on: lib/storage-keys.js (EXPORT_STATE_KEY, EXPORTED_CHATS_KEY, MONITORED_NEW_CHATS_KEY_PREFIX),
//             lib/chat-markdown.js (EXPORT_FORMAT), lib/cowork-api.js (coworkRequest, isCoworkSessionId),
//             popup/popup.js (allChats), popup/popup-run.js (startPopupSync), lib/page-dialog.js (cfPageConfirm)
// Notes: docs/notes/popup/popup-sync-check.js.md

// The newest chats, and the newest Cowork and Claude Code sessions, read from claude.ai on each popup open
const POPUP_SYNC_LIST_SIZE = 30;
// The last check: { newChats, changedChats, changedSessions, oldExports, listError, sessionError }
let popupSyncWork = null;

// The newest Cowork and Claude Code sessions, in the list's own order of last activity. A session no folder holds goes
// into newIds. Answers how many held sessions had activity after their export and after their last newest-turn check,
// or have no export time.
async function readPopupSessionWork(orgId, held, records, stamps, newIds) {
  const body = await coworkRequest(`?limit=${POPUP_SYNC_LIST_SIZE}&exclude_tags=-`, orgId) || {};
  let changed = 0;
  for (const session of Array.isArray(body.data) ? body.data : []) {
    if (!session || !isCoworkSessionId(session.id)) continue;
    if (!held.has(session.id)) {
      newIds.add(session.id);
      continue;
    }
    const record = records[session.id];
    const exportedAt = Date.parse((record && record.exportedAt) || stamps[session.id] || '') || 0;
    const seen = Math.max(exportedAt, Date.parse((record && record.checkedAt) || '') || 0);
    const last = Date.parse(session.last_event_at || '');
    if (!seen || (Number.isFinite(last) && last > seen)) changed++;
  }
  return changed;
}

// New chats: ids the claude.ai sidebar monitor found, and ids in the newest chats and sessions that no folder holds.
// Changed chats: newest chats whose leaf message id is not the one recorded with their export, or without
// recorded ids, whose updated_at is later than their export. Changed sessions: readPopupSessionWork. Old exports:
// exports recorded in another or no format than EXPORT_FORMAT. listError and sessionError: why the newest chats or
// sessions were not read.
async function readPopupSyncWork() {
  const stored = await chrome.storage.local.get(['activeAccountKey', 'activeOrgId', EXPORT_STATE_KEY, EXPORTED_CHATS_KEY]);
  const monitorKey = MONITORED_NEW_CHATS_KEY_PREFIX + stored.activeAccountKey;
  const seen = (await chrome.storage.local.get(monitorKey))[monitorKey] || [];
  const records = stored[EXPORT_STATE_KEY] || {};
  const stamps = stored[EXPORTED_CHATS_KEY] || {};
  const held = new Set(allChats.map(c => c.id));
  const newIds = new Set(seen);
  let changedChats = 0;
  let changedSessions = 0;
  let listError = null;
  let sessionError = null;
  const oldExports = allChats.filter(c => records[c.id] && records[c.id].filename && records[c.id].format !== EXPORT_FORMAT).length;
  if (stored.activeOrgId) {
    try {
      const res = await fetch(`https://claude.ai/api/organizations/${stored.activeOrgId}/chat_conversations?limit=${POPUP_SYNC_LIST_SIZE}&offset=0`, { credentials: 'include' });
      if (!res.ok) throw new Error(`the conversation list returned ${res.status}`);
      const list = await res.json();
      if (!Array.isArray(list)) throw new Error('the conversation list was not an array');
      for (const convo of list) {
        if (!convo || !convo.uuid) continue;
        if (!held.has(convo.uuid)) {
          newIds.add(convo.uuid);
          continue;
        }
        const record = records[convo.uuid];
        if (record && record.mark && convo.current_leaf_message_uuid) {
          if (record.mark !== convo.current_leaf_message_uuid) changedChats++;
          continue;
        }
        const exportedAt = Date.parse((record && record.exportedAt) || stamps[convo.uuid] || '');
        const updatedAt = Date.parse(convo.updated_at || '');
        if (!Number.isFinite(exportedAt) || (Number.isFinite(updatedAt) && updatedAt > exportedAt)) changedChats++;
      }
    } catch (e) {
      listError = e.message;
    }
    try {
      changedSessions = await readPopupSessionWork(stored.activeOrgId, held, records, stamps, newIds);
    } catch (e) {
      sessionError = e.message;
    }
  } else {
    listError = 'no organization is recorded yet, and a sync on claude.ai records it';
  }
  return { newChats: newIds.size, changedChats, changedSessions, oldExports, listError, sessionError };
}

function popupSyncWorkText(work) {
  const parts = [];
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (work.newChats) parts.push(plural(work.newChats, 'new chat'));
  if (work.changedChats) parts.push(plural(work.changedChats, 'changed chat'));
  if (work.changedSessions) parts.push(plural(work.changedSessions, 'changed Cowork or Claude Code session'));
  if (work.oldExports) parts.push(`${plural(work.oldExports, 'export')} in an older or unrecorded format`);
  return parts.join(', ');
}

// The sentences naming the reads that failed, or ''
function popupSyncReadErrors(work) {
  const lines = [];
  if (work.listError) lines.push(`The newest chats on claude.ai were not read: ${work.listError}.`);
  if (work.sessionError) lines.push(`The newest Cowork and Claude Code sessions were not read: ${work.sessionError}.`);
  return lines.join(' ');
}

async function renderPopupSyncIcon() {
  const btn = document.getElementById('popupSyncBtn');
  if (!btn) return;
  try {
    popupSyncWork = await readPopupSyncWork();
  } catch (e) {
    popupSyncWork = { newChats: 0, changedChats: 0, changedSessions: 0, oldExports: 0, listError: e.message, sessionError: null };
  }
  const work = popupSyncWorkText(popupSyncWork);
  btn.classList.toggle('sync-available', !!work);
  const errors = popupSyncReadErrors(popupSyncWork);
  btn.title = (work ? `Sync: ${work}.` : 'Sync: the folders and exports are up to date.') + (errors ? ` ${errors}` : '');
  btn.setAttribute('aria-label', btn.title);
}

// With work the sync starts. Without it, a forced resync is offered: every page of the conversation
// list is read, and every export is written again over its file.
async function onPopupSyncIconClick() {
  if (popupSyncWork && popupSyncWorkText(popupSyncWork)) {
    startPopupSync(false);
    return;
  }
  const errors = popupSyncWork ? popupSyncReadErrors(popupSyncWork) : '';
  const checked = errors
    || `The newest ${POPUP_SYNC_LIST_SIZE} chats and the newest ${POPUP_SYNC_LIST_SIZE} Cowork and Claude Code sessions on claude.ai match the folders and their exports.`;
  const force = await cfPageConfirm(errors ? 'Sync check incomplete' : 'Everything is up to date',
    `${checked} A forced resync reads the whole conversation list and writes every export again, over the same files.`,
    'Force resync');
  if (force) startPopupSync(true);
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('popupSyncBtn')?.addEventListener('click', onPopupSyncIconClick);
});
