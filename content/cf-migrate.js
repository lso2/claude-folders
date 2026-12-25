// content/cf-migrate.js
// Plans which exported chats and Cowork sessions of other accounts are imported into this login.
// Globals: cfOtherAccountsWithChats, cfMigrationRows, cfMigrationFolderId, cfMigrationContext, cfMigrationGroups,
//          cfMigrationCopies, cfPlanMigration, cfMigrationSummary
// Depends on: lib/chat-markdown.js (exportIdOfFilename, exportIdPrefix), lib/cowork-api.js (isCoworkSessionId),
//             content/cf-account-view.js (cfViewAccounts), content/cf-import-registry.js (cfLoadImported),
//             content/cf-text.js (cfHash), content/cf-import-groups.js (cfReadGroupModes, cfImportGroupKey)
// Notes: docs/notes/content/cf-migrate.js.md

// Other accounts with chats in their folders, in the order the background listed them
function cfOtherAccountsWithChats() {
  return cfViewAccounts().filter(a => !a.current && a.chatCount > 0);
}

// Each chat of the accounts' folders with its folder and account: [{ chat, folder, account }]
function cfMigrationRows(accounts) {
  const rows = [];
  accounts.forEach(account => (account.folders || []).forEach(folder => (folder.chats || []).forEach(chat => rows.push({ chat, folder, account }))));
  return rows;
}

// A folder of this login with the same category and name, else an id made from the category and name
function cfMigrationFolderId(category, name) {
  const norm = (s) => String(s || '').trim().toLowerCase();
  const own = folders.find(f => norm(f.category) === norm(category) && norm(f.name) === norm(name));
  return own ? own.id : 'migrated-' + cfHash(norm(category) + '\n' + norm(name));
}

// Read once per dialog: the export files of the data folder by id prefix, the import registry, this login's
// chat ids and the chats imported from each source chat, the organization the new chats are started in, and the groups' modes
async function cfMigrationContext() {
  const listing = await chrome.runtime.sendMessage({ action: 'listExports' });
  if (!listing || !listing.success) throw new Error('the data folder was not listed: ' + ((listing && listing.error) || 'the background answered nothing'));
  const byPrefix = new Map();
  (listing.files || []).forEach(name => {
    const id = exportIdOfFilename(name);
    if (!id) return;
    if (!byPrefix.has(id.toLowerCase())) byPrefix.set(id.toLowerCase(), []);
    byPrefix.get(id.toLowerCase()).push(name);
  });
  const imported = await cfLoadImported();
  const own = new Set();
  // The chats made here from each source chat, by the source's id: [{ id, orgId }]
  const copies = new Map();
  const addCopy = (sourceId, id, copyOrgId) => {
    if (!copies.has(sourceId)) copies.set(sourceId, []);
    if (!copies.get(sourceId).some(c => c.id === id)) copies.get(sourceId).push({ id, orgId: copyOrgId });
  };
  const orgId = await window.chatExporter.getActiveOrganizationId();
  folders.forEach(f => (f.chats || []).forEach(c => {
    own.add(c.id);
    const from = c.importedFrom || {};
    if (from.chatId) addCopy(from.chatId, c.id, c.orgId || orgId);
    if (from.coworkSessionId) addCopy(from.coworkSessionId, c.id, c.orgId || orgId);
  }));
  Object.entries(imported).forEach(([sourceId, entry]) => { if (entry && entry.chatId) addCopy(sourceId, entry.chatId, orgId); });
  return { byPrefix, own, copies, deleted: new Set(), unsynced: [], orgId, groupModes: await cfReadGroupModes() };
}

// The sidebar groups of the accounts, from the folders linked to them: { groups: [{ key, name, mode }], keyOf }, with
// keyOf the group's key by folder. Groups with the same name and mode become one. A group whose mode this browser
// never read counts as a Cowork group when all of its chats are Cowork sessions.
function cfMigrationGroups(accounts, modes) {
  const groups = new Map();
  const keyOf = new Map();
  accounts.forEach(account => (account.folders || []).filter(f => f.groupId).forEach(folder => {
    const chats = folder.chats || [];
    const mode = folder.groupId in modes ? modes[folder.groupId]
      : (chats.length && chats.every(c => isCoworkSessionId(c.id)) ? 'cowork' : null);
    const key = cfImportGroupKey(folder.name, mode);
    if (!groups.has(key)) groups.set(key, { key, name: folder.name, mode });
    keyOf.set(folder, key);
  }));
  return { groups: Array.from(groups.values()), keyOf };
}

// The imported chats of the accounts, for content/cf-import-deleted.js: [{ id, orgId }]
function cfMigrationCopies(accounts, context) {
  return cfMigrationRows(accounts).concat(context.unsynced).flatMap(({ chat }) => context.copies.get(chat.id) || []);
}

// Every chat of the accounts as a row, a chat listed twice once: { id, title, folder, cowork, surface, at, status, included }.
// status: 'new', 'deleted' (imported before, and every copy here is in context.deleted), 'imported', 'here' (also in this
// login's folders) or 'noExport'. unsynced is true for an export of context.unsynced (content/cf-import-unsynced.js). New and deleted ones are included. picks maps a chat's id to the choice made in the
// dialog's list, which goes before that. The included ones are in items, and the counts of the others say why they are
// skipped. surface is where the chat is started, 'chat' or 'cowork': the kind it was in the other account, unless
// surfaces has another one for its id. placed lists the chats imported before that are in a group of the other account. The request is added when
// the run starts.
function cfPlanMigration(accounts, context, picks, surfaces) {
  const { groups, keyOf } = cfMigrationGroups(accounts, context.groupModes);
  const plan = { rows: [], items: [], chats: 0, tasks: 0, deleted: 0, skipped: { new: 0, deleted: 0, imported: 0, here: 0, noExport: 0 }, groups, placed: [] };
  const seen = new Set();
  for (const { chat, folder, account } of cfMigrationRows(accounts).concat(context.unsynced)) {
    if (seen.has(chat.id)) continue;
    seen.add(chat.id);
    const group = keyOf.get(folder) || null;
    const copies = context.copies.get(chat.id) || [];
    const there = copies.filter(c => !context.deleted.has(c.id));
    const held = there.find(c => context.own.has(c.id));
    if (group && held) plan.placed.push({ chatId: held.id, group });
    const filenames = context.byPrefix.get(exportIdPrefix(chat.id).toLowerCase());
    let status = copies.length ? 'deleted' : 'new';
    if (there.length) status = 'imported';
    else if (context.own.has(chat.id)) status = 'here';
    else if (!filenames) status = 'noExport';
    const usual = status === 'new' || status === 'deleted';
    const included = !!filenames && (picks.has(chat.id) ? picks.get(chat.id) : usual);
    const cowork = isCoworkSessionId(chat.id);
    const surface = surfaces.get(chat.id) || (cowork ? 'cowork' : 'chat');
    const title = chat.title || 'Untitled';
    plan.rows.push({ id: String(chat.id), title, folder: folder.name || '', cowork, surface, at: Date.parse(chat.updatedAt || chat.date || '') || 0,
      status: filenames ? status : 'noExport', included, unsynced: !!chat.unsynced });
    if (!included) {
      plan.skipped[status]++;
      continue;
    }
    if (status === 'deleted') plan.deleted++;
    plan[surface === 'cowork' ? 'tasks' : 'chats']++;
    plan.items.push({
      ...(cowork ? { kind: 'cowork', sessionId: chat.id } : { kind: 'migrate', sourceId: chat.id }),
      surface,
      replaces: copies.filter(c => context.deleted.has(c.id)).map(c => c.id),
      filenames, title, orgId: context.orgId, accountKey: account.key, migrated: true, group,
      folderId: cfMigrationFolderId(folder.category, folder.name), folderName: folder.name || 'Imported', category: folder.category || 'Imported'
    });
  }
  return plan;
}

// The skipped counts as one sentence, or '' when nothing is skipped
function cfMigrationSummary(plan) {
  const { skipped } = plan;
  const parts = [];
  if (skipped.imported) parts.push(`${skipped.imported} imported before`);
  if (skipped.here) parts.push(`${skipped.here} also in this account's folders`);
  if (skipped.noExport) parts.push(`${skipped.noExport} with no export in the data folder`);
  if (skipped.new + skipped.deleted) parts.push(`${skipped.new + skipped.deleted} unchecked`);
  return parts.length ? `Skipped: ${parts.join(', ')}.` : '';
}
