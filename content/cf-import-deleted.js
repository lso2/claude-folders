// content/cf-import-deleted.js
// Finds the imported chats deleted in Claude since, for the import dialog and the shared chat imports.
// Globals: CF_DELETED_DIRECT_MAX, CF_DELETED_READS_AT_ONCE, cfChatIsDeleted, cfFindDeletedChats, cfForgetDeletedImports
// Depends on: lib/chat-exporter.js (window.chatExporter, conversationUrl), lib/cowork-api.js (isCoworkSessionId,
//             fetchCoworkSession), content/cf-cowork-sync.js (cfCollectCoworkSessions), content/cf-account.js (cfImportedKey),
//             content/cf-import-registry.js (cfLoadImported)
// Notes: docs/notes/content/cf-import-deleted.js.md

// Up to this many chats are asked for one by one. For more, the chat list is read first.
const CF_DELETED_DIRECT_MAX = 10;
const CF_DELETED_READS_AT_ONCE = 5;

// True only for claude.ai's 404. Any other failure leaves the chat counted as there.
async function cfChatIsDeleted(id, orgId) {
  try {
    if (isCoworkSessionId(id)) {
      await fetchCoworkSession(id, orgId);
      return false;
    }
    const res = await fetch(conversationUrl(orgId, id, 2));
    if (!res.ok && res.status !== 404) console.log('[IMPORT] The imported chat', id, 'was not checked: the conversation request returned', res.status);
    return res.status === 404;
  } catch (e) {
    if (e.status === 404) return true;
    console.log('[IMPORT] The imported chat', id, 'was not checked:', e.message);
    return false;
  }
}

// chats: [{ id, orgId }]. Returns the Set of the ids deleted in Claude. A list that was not read to the end finds none.
async function cfFindDeletedChats(chats) {
  const deleted = new Set();
  let unsure = chats;
  if (chats.length > CF_DELETED_DIRECT_MAX) {
    const list = await window.chatExporter.listConversationsAllOrgs(null, {});
    const gap = list.orgs.find(org => org.error || org.incomplete);
    if (gap) {
      console.log('[IMPORT] The imported chats were not checked for deleted ones:', gap.name, gap.error || gap.incomplete);
      return deleted;
    }
    const there = new Set(list.records.concat(await cfCollectCoworkSessions(list.orgs)).map(c => c.id));
    unsure = chats.filter(c => !there.has(c.id));
  }
  let next = 0;
  const reader = async () => {
    while (next < unsure.length) {
      const { id, orgId } = unsure[next++];
      if (await cfChatIsDeleted(id, orgId)) deleted.add(id);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CF_DELETED_READS_AT_ONCE, unsure.length) }, reader));
  if (deleted.size) console.log('[IMPORT]', deleted.size, 'of', chats.length, 'imported chats were deleted in Claude');
  return deleted;
}

// Removes the import records of the shared chats whose copy was deleted. Returns { [shared chat id]: deleted chat id }.
async function cfForgetDeletedImports(orgId, sourceIds) {
  const imported = await cfLoadImported();
  const known = sourceIds.filter(id => imported[id] && imported[id].chatId);
  const deleted = await cfFindDeletedChats(known.map(id => ({ id: imported[id].chatId, orgId })));
  const gone = {};
  known.filter(id => deleted.has(imported[id].chatId)).forEach(id => {
    gone[id] = imported[id].chatId;
    delete imported[id];
  });
  if (Object.keys(gone).length) await chrome.storage.local.set({ [cfImportedKey()]: imported });
  return gone;
}
