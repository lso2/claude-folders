// content/cf-import-groups.js
// Recreates another account's sidebar groups in this account and places the imported chats in them.
// Globals: cfImportGroupWrites, cfImportGroupKey, cfReadGroupModes, cfRecreateGroups, cfPrepareImportGroups, cfPlaceImport,
//          cfImportGroupsOnly
// Depends on: lib/claude-groups.js (cfGroupKey), lib/storage-keys.js (GROUP_READ_KEY), content/cf-group-store.js
//             (cfChangeGroups), content/cf-group-sync.js (cfReportGroups), content/cf-data.js (loadData),
//             content/cf-import.js (cfSaveImportQueue), content/cf-notify.js (cfNotifyAction)
// Notes: docs/notes/content/cf-import-groups.js.md

// The placements are written one after another. Each write replaces the whole saved copy of the groups.
let cfImportGroupWrites = Promise.resolve();

// Claude allows a chats group and a Cowork group with the same name
function cfImportGroupKey(name, mode) {
  return `${mode || 'chat'}:${name}`;
}

// { [group id]: mode } of every group a claude.ai tab of this browser read, for any account
async function cfReadGroupModes() {
  const read = (await chrome.storage.local.get(GROUP_READ_KEY))[GROUP_READ_KEY] || {};
  const modes = {};
  Object.values(read).forEach(orgs => Object.values(orgs || {}).forEach(org => (org.groups || []).forEach(g => { modes[g.id] = g.mode || null; })));
  return modes;
}

// groups: [{ key, name, mode }]. placed: [{ chatId, group }], the chats imported earlier. A group of the same name and
// mode is used as it is, and a chat already in a group stays there.
// Returns { ids: { [key]: group id }, made, moved }.
async function cfRecreateGroups(orgId, groups, placed) {
  const find = (state, group) => (state.customGroups || []).find(g => g && g.name === group.name && (g.mode || null) === group.mode);
  const made = await cfChangeGroups(orgId, store => groups.filter(g => !find(store.state, g)).map(g => ({ type: 'create', name: g.name, mode: g.mode })));
  const ids = {};
  groups.forEach(g => { ids[g.key] = find(made.state, g).id; });
  const moved = await cfChangeGroups(orgId, store => {
    const assigned = store.state.customGroupAssignments || {};
    return placed.filter(p => ids[p.group] && !assigned[cfGroupKey(p.chatId)])
      .map(p => ({ type: 'assign', key: cfGroupKey(p.chatId), groupId: ids[p.group] }));
  });
  if (made.applied || moved.applied) {
    await cfReportGroups(orgId, moved);
    await loadData();
  }
  console.log('[IMPORT] Groups:', made.applied, 'made,', groups.length - made.applied, 'already here,', moved.applied, 'chats of earlier imports placed');
  return { ids, made: made.applied, moved: moved.applied };
}

// The first step of a run with groups
async function cfPrepareImportGroups(queue) {
  try {
    queue.groupIds = (await cfRecreateGroups(queue.items[0].orgId, queue.groups, queue.placed)).ids;
    queue.groupsFailed = false;
  } catch (e) {
    console.log('[IMPORT] The groups were not recreated:', e.message);
    queue.groupIds = {};
    queue.groupsFailed = true;
  }
  await cfSaveImportQueue(queue);
}

// groupId: the chat's group, or null for none. replaces: the deleted earlier imports of the chat, taken out of their groups.
function cfPlaceImport(orgId, chatId, groupId, replaces) {
  const write = cfImportGroupWrites.then(async () => {
    const key = cfGroupKey(chatId);
    const store = await cfChangeGroups(orgId, current => {
      const assigned = current.state.customGroupAssignments || {};
      const edits = replaces.map(cfGroupKey).filter(old => assigned[old]).map(old => ({ type: 'assign', key: old, groupId: null }));
      if (groupId && assigned[key] !== groupId) edits.push({ type: 'assign', key, groupId });
      return edits;
    });
    if (store.left.length) throw new Error('the group is not in Claude\'s saved groups');
    if (store.applied) {
      await cfReportGroups(orgId, store);
      await loadData();
    }
  });
  cfImportGroupWrites = write.catch(() => {});
  return write;
}

// With no chat left to import, the import dialog's button recreates the groups for the chats imported earlier
async function cfImportGroupsOnly(orgId, groups, placed) {
  try {
    const done = await cfRecreateGroups(orgId, groups, placed);
    const kept = groups.length - done.made;
    cfNotifyAction('import', `Recreated ${done.made} group${done.made === 1 ? '' : 's'}${kept ? ` (${kept} already here)` : ''} and placed ${done.moved} imported chat${done.moved === 1 ? '' : 's'}.`, []);
  } catch (e) {
    console.log('[IMPORT] The groups were not recreated:', e.message);
    cfNotifyAction('import', 'The groups couldn\'t be recreated right now. Please try again in a moment.', [], true);
  }
}
