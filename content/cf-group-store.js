// content/cf-group-store.js
// Reads Claude's sidebar groups from their server copy and writes the extension's group edits to it, then has Claude's
// page read the copy again so its sidebar shows the edits.
// Globals: CF_GROUPS_WRITE_TRIES, CF_PAGE_SAVE_WAIT_MS, cfGroupWriteSeq, cfWaitForPageGroupSaves, cfAskPageToReadGroups,
//          cfReadGroupStore, cfChangeGroups
// Depends on: lib/claude-groups.js, content/cf-group-sync.js (cfPageGroupEditsUnsaved, called at run time)
// Notes: docs/notes/content/cf-group-store.js.md

// The writes allowed for one change. A write refused for a stale checksum (Claude or another tab wrote first) is read
// and applied again.
const CF_GROUPS_WRITE_TRIES = 3;
// The longest wait for Claude's page to save its own group edit before the extension writes
const CF_PAGE_SAVE_WAIT_MS = 5000;
// Counts the edits sent: a server read that spans an edit is left out of the folder link (content/cf-group-sync.js)
let cfGroupWriteSeq = 0;

// Claude's page marks a group edit of its own until the server has it. Resolves once no edit is marked, or after
// CF_PAGE_SAVE_WAIT_MS.
async function cfWaitForPageGroupSaves() {
  const until = Date.now() + CF_PAGE_SAVE_WAIT_MS;
  while (cfPageGroupEditsUnsaved() && Date.now() < until) await new Promise(r => setTimeout(r, 200));
}

// Claude's page reads its saved groups again when the browser comes back online. The events go to the page's own
// listeners on window, which act on a change from offline to online.
function cfAskPageToReadGroups() {
  window.dispatchEvent(new Event('offline'));
  window.dispatchEvent(new Event('online'));
}

// The groups Claude's sidebar shows: { store: { state } }, with the fields of Claude's server copy. The page's own saved
// copy is read first, and the server copy when the page saved none for this organization.
async function cfReadGroupStore(orgId) {
  return { store: cfReadPageGroups(orgId) || await cfReadServerGroups(orgId) };
}

// plan(store) returns the edits for the groups as saved now (lib/claude-groups.js cfApplyGroupEdit). Returns the store
// after the edits with applied (the number of edits written), created (the new groups' ids) and left (the edits of
// groups missing from Claude's groups). The write sends every entry back, and Claude's own time of the store's last
// change is set to now.
async function cfChangeGroups(orgId, plan) {
  await cfWaitForPageGroupSaves();
  for (let attempt = 1; attempt <= CF_GROUPS_WRITE_TRIES; attempt++) {
    const { store, checksum, entries } = await cfReadGroupSettings(orgId);
    const edits = plan(store);
    if (!edits.length) return { state: store.state, applied: 0, created: [], left: [] };
    const created = [];
    const left = [];
    edits.forEach(edit => {
      const done = cfApplyGroupEdit(store.state, edit);
      if (done.created) created.push(done.created);
      if (done.left) left.push(done.left);
    });
    if (left.length === edits.length) return { state: store.state, applied: 0, created, left };
    store.updatedAt = Date.now();
    cfGroupWriteSeq += 1;
    const headers = { 'content-type': 'application/json' };
    if (checksum) headers['if-match'] = checksum;
    const res = await fetch(cfGroupsUrl(orgId), {
      method: 'PUT',
      credentials: 'include',
      headers,
      body: JSON.stringify({ entries: { ...entries, [CF_GROUPS_ENTRY]: JSON.stringify(store) } })
    });
    if (res.ok) {
      cfAskPageToReadGroups();
      return { state: store.state, applied: edits.length - left.length, created, left };
    }
    if (res.status !== 412 || attempt === CF_GROUPS_WRITE_TRIES) throw new Error(`the user settings write returned ${res.status}`);
    console.log('[GROUPS] Claude\'s groups changed after the read. Reading them again after write', attempt, 'of', CF_GROUPS_WRITE_TRIES);
  }
  return null;
}
