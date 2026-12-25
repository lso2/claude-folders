// content/cf-import-unsynced.js
// Finds the exports of the data folder whose chat is in no account's folder data, for the import dialog.
// Globals: CF_UNSYNCED_READS_AT_ONCE, cfChatIsOwn, cfFindUnsyncedExports
// Depends on: content/cf-export-check.js (cfReadExportStamps), content/cf-cowork-import.js (cfReadExportFile),
//             content/cf-account-view.js (cfViewAccounts), lib/chat-markdown.js (exportIdPrefix), lib/chat-exporter.js,
//             lib/cowork-api.js (isCoworkSessionId, fetchCoworkSession)
// Notes: docs/notes/content/cf-import-unsynced.js.md

const CF_UNSYNCED_READS_AT_ONCE = 5;

// True only when an organization of this login has the chat. A chat that could not be looked up counts as another
// login's, and is listed.
async function cfChatIsOwn(id, orgIds) {
  for (const orgId of orgIds) {
    try {
      if (isCoworkSessionId(id)) {
        await fetchCoworkSession(id, orgId);
        return true;
      }
      const res = await fetch(conversationUrl(orgId, id, 2));
      if (res.ok) return true;
      if (res.status !== 403 && res.status !== 404) console.log('[IMPORT] The exported chat', id, 'was not looked up: the conversation request returned', res.status);
    } catch (e) {
      if (e.status !== 403 && e.status !== 404) console.log('[IMPORT] The exported chat', id, 'was not looked up:', e.message);
    }
  }
  return false;
}

// byPrefix: the export file names by id prefix (content/cf-migrate.js cfMigrationContext). Returns rows of the form of
// cfMigrationRows. The account of such an export is not known: its chat was exported in another login that has not
// listed it since. Exports of shared chats and of this login's own chats are left out.
async function cfFindUnsyncedExports(byPrefix) {
  const held = new Set();
  cfViewAccounts().forEach(a => (a.folders || []).forEach(f => (f.chats || []).forEach(c => held.add(exportIdPrefix(c.id).toLowerCase()))));
  const names = Array.from(byPrefix.entries()).filter(([prefix]) => !held.has(prefix)).flatMap(([, files]) => files);
  if (!names.length) return [];
  const { stamps, error } = await cfReadExportStamps(names, {}, () => {});
  if (error) throw new Error(error);
  const newest = new Map();
  names.forEach(name => {
    const stamp = stamps.get(name);
    if (!stamp || !stamp.id) return;
    const known = newest.get(stamp.id);
    if (!known || stamp.lastModified > known.at) newest.set(stamp.id, { id: stamp.id, name, at: stamp.lastModified });
  });
  const orgIds = (await window.chatExporter.listAccessibleOrganizations()).map(org => org.id);
  const found = Array.from(newest.values());
  const rows = [];
  let next = 0;
  const reader = async () => {
    while (next < found.length) {
      const { id, name, at } = found[next++];
      const head = await cfReadExportFile(name, 4096);
      if (/^\*\*Shared link:\*\*/m.test(head.split(/\r?\n---\r?\n/, 1)[0]) || await cfChatIsOwn(id, orgIds)) continue;
      const title = (/^# (.+)/.exec(head) || [])[1] || 'Untitled';
      rows.push({ chat: { id, title, updatedAt: at, unsynced: true }, folder: { name: 'Unsorted Chats', category: 'Personal' }, account: { key: null } });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CF_UNSYNCED_READS_AT_ONCE, found.length) }, reader));
  console.log('[IMPORT]', rows.length, 'exports of chats in no account\'s folders are listed, of', found.length, 'found');
  return rows;
}
