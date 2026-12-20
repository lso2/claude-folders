// content/cf-group-sync.js
// Syncs Claude's sidebar groups and their linked folders from a claude.ai tab: sends the groups saved on the server to
// the background, and writes the group changes that folder edits queued to Claude's saved groups.
// Globals: CF_GROUP_READ_GAP_MS, CF_GROUP_READ_EVERY_MS, CF_GROUPS_PENDING_KEY, cfGroupLinkOn, cfGroupsReadAt,
//          cfGroupSyncRunning, cfGroupPushesWaiting, cfGroupTitlesRead, cfGroupMemberTitles, cfPageGroupEditsUnsaved,
//          cfReportGroups, cfGroupPushEdit, cfApplyGroupPushes, cfReportSavedGroups, cfSyncGroupsNow, cfStartGroupSync
// Depends on: lib/claude-groups.js, content/cf-group-store.js, lib/storage-keys.js (GROUP_FOLDER_SYNC_KEY, GROUP_PUSH_KEY),
//             lib/chat-exporter.js (window.chatExporter), lib/cowork-api.js (isCoworkSessionId, fetchCoworkSession),
//             content/cf-state.js (allChats), background.js (claudeGroupsRead, takeGroupPushes, groupPushesApplied)
// Notes: docs/notes/content/cf-group-sync.js.md

// A read on focus waits this long after the last read, and a visible tab reads this often
const CF_GROUP_READ_GAP_MS = 30000;
const CF_GROUP_READ_EVERY_MS = 120000;
// Claude's page sets this key in the page's storage at an edit of its sidebar store, and removes it once the server
// has the edit
const CF_GROUPS_PENDING_KEY = 'ccd-sync-pending:ccd/dframe-store';
let cfGroupLinkOn = true;
let cfGroupsReadAt = 0;
let cfGroupSyncRunning = false;
// True while folder edits wait in the queue for a claude.ai tab that is in view
let cfGroupPushesWaiting = false;
// The titles read for group members no folder holds with a title, by id, read once per page load
const cfGroupTitlesRead = new Map();

// { [id]: title } of the group members whose stored record has no title. A chat's title is its conversation's name,
// a Cowork session's its session title. A title that was not read stays out.
async function cfGroupMemberTitles(orgId, ids) {
  const titles = {};
  for (const id of ids) {
    if (allChats.some(c => c.id === id && c.title)) continue;
    if (!cfGroupTitlesRead.has(id)) {
      let title = '';
      try {
        if (isCoworkSessionId(id)) title = String((await fetchCoworkSession(id, orgId)).title || '');
        else {
          const res = await fetch(`/api/organizations/${orgId}/chat_conversations/${id}`);
          if (!res.ok) throw new Error(`the conversation request returned ${res.status}`);
          title = String((await res.json()).name || '');
        }
      } catch (e) {
        console.log('[GROUPS] Title of group member', id, 'not read:', e.message);
      }
      cfGroupTitlesRead.set(id, title);
    }
    if (cfGroupTitlesRead.get(id)) titles[id] = cfGroupTitlesRead.get(id);
  }
  return titles;
}

function cfPageGroupEditsUnsaved() {
  return localStorage.getItem(CF_GROUPS_PENDING_KEY) !== null;
}

// The groups read or written here are sent to the background, and the linked folders are matched to them there.
// Keys of other kinds than chat and cowork (Claude Code sessions, projects) have no folder.
async function cfReportGroups(orgId, store) {
  cfGroupsReadAt = Date.now();
  if (!cfGroupLinkOn || !orgId) return;
  const groups = cfGroupsOfStore(store).map(g => ({
    id: g.id,
    name: g.name,
    mode: g.mode,
    chatIds: g.keys.filter(key => /^(chat|cowork):/.test(key)).map(cfGroupKeyId)
  }));
  try {
    const titles = await cfGroupMemberTitles(orgId, groups.flatMap(g => g.chatIds));
    const answer = await chrome.runtime.sendMessage({ action: 'claudeGroupsRead', orgId, groups, titles });
    if (answer && answer.changes) console.log('[GROUPS] Folders brought in line with the groups:', answer.changes, 'changes');
  } catch (e) {
    console.log('[GROUPS] The groups were not sent to the background:', e.message);
  }
}

// The edit for one queued change, or null. A change to a group missing from Claude's groups is left out, and so is a
// change of a Claude Code session: its key in Claude's store was not measured. A chat put in a group goes first.
function cfGroupPushEdit(store, op) {
  const exists = id => cfGroupsOfStore(store).some(g => g.id === id);
  if (op.type === 'rename') return exists(op.groupId) ? { type: 'rename', groupId: op.groupId, name: op.name } : null;
  if (op.type === 'delete') return exists(op.groupId) ? { type: 'delete', groupId: op.groupId } : null;
  if (op.type !== 'assign') return null;
  const chat = allChats.find(c => c.id === op.chatId);
  if (chat && (chat.tags || []).includes('claude-code')) {
    console.log('[GROUPS] Group change for Claude Code session', op.chatId, 'left out');
    return null;
  }
  if (op.groupId && !exists(op.groupId)) {
    console.log('[GROUPS] Group change for', op.chatId, 'left out: group', op.groupId, 'is not in Claude\'s groups');
    return null;
  }
  const key = cfGroupKey(op.chatId);
  return op.groupId ? { type: 'assign', key, groupId: op.groupId, order: [key] } : { type: 'assign', key, groupId: null };
}

// Sends the changes queued for this tab's organization in one request, then the background drops them. Returns the
// store after the edits, or null when no edit was sent.
async function cfApplyGroupPushes(orgId) {
  const answer = await chrome.runtime.sendMessage({ action: 'takeGroupPushes', orgId });
  const ops = (answer && answer.ops) || [];
  if (!ops.length) return null;
  const store = await cfChangeGroups(orgId, current => ops.map(op => cfGroupPushEdit(current, op)).filter(Boolean));
  await chrome.runtime.sendMessage({ action: 'groupPushesApplied', seqs: ops.map(op => op.seq) });
  console.log('[GROUPS] Wrote', store.applied, 'of', ops.length, 'queued group changes to Claude\'s saved groups');
  if (store.left.length) console.log('[GROUPS]', store.left.length, 'queued group changes left out: their groups are not in Claude\'s saved groups');
  return store.applied ? store : null;
}

// The server copy reaches the folders while Claude's page has no group edit waiting to be saved. A read that spans an
// edit, the page's own or one sent from this tab, is left out, and the next sync reads again.
async function cfReportSavedGroups(orgId) {
  cfGroupsReadAt = Date.now();
  if (cfPageGroupEditsUnsaved()) {
    console.log('[GROUPS] Claude\'s page has a group edit not yet on the server: the folders are matched at the next sync');
    return;
  }
  const writes = cfGroupWriteSeq;
  const store = await cfReadServerGroups(orgId);
  if (writes !== cfGroupWriteSeq || cfPageGroupEditsUnsaved()) {
    console.log('[GROUPS] A group edit was made during the server read: the folders are matched at the next sync');
    return;
  }
  await cfReportGroups(orgId, store);
}

// Queued changes are sent first. The folders then follow the store as just edited, or else the server copy.
async function cfSyncGroupsNow() {
  if (!cfGroupLinkOn || cfGroupSyncRunning) return;
  cfGroupSyncRunning = true;
  try {
    const orgId = await window.chatExporter.getActiveOrganizationId();
    if (!orgId) return;
    const written = await cfApplyGroupPushes(orgId);
    cfGroupPushesWaiting = false;
    if (written) await cfReportGroups(orgId, written);
    else await cfReportSavedGroups(orgId);
  } catch (e) {
    console.log('[GROUPS] Groups not synced with the folders:', e.message);
  } finally {
    cfGroupSyncRunning = false;
  }
}

// Reads the link setting, then syncs on start, on a return to the tab, on a timer while visible and on every change
// queued by a folder edit. A tab out of view sends queued changes once it is in view again.
function cfStartGroupSync() {
  chrome.storage.local.get(GROUP_FOLDER_SYNC_KEY)
    .then(stored => {
      cfGroupLinkOn = stored[GROUP_FOLDER_SYNC_KEY] !== false;
      cfSyncGroupsNow();
    })
    .catch(e => console.log('[GROUPS] Link setting not read:', e.message));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[GROUP_FOLDER_SYNC_KEY]) {
      cfGroupLinkOn = changes[GROUP_FOLDER_SYNC_KEY].newValue !== false;
      if (cfGroupLinkOn) cfSyncGroupsNow();
    }
    const queued = changes[GROUP_PUSH_KEY] && changes[GROUP_PUSH_KEY].newValue;
    cfGroupPushesWaiting = !!(queued && Array.isArray(queued.ops) && queued.ops.length);
    if (cfGroupPushesWaiting && document.visibilityState === 'visible') cfSyncGroupsNow();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (cfGroupPushesWaiting || Date.now() - cfGroupsReadAt > CF_GROUP_READ_GAP_MS) cfSyncGroupsNow();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') cfSyncGroupsNow();
  }, CF_GROUP_READ_EVERY_MS);
}
