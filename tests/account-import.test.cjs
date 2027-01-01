// tests/account-import.test.cjs
// The chats queued by an import from another account, and the transcript each one is sent with.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, markdown } = require('./load.cjs');
const A = '12345678-aaaa-4000-8000-000000000001';
const B = '12345678-bbbb-4000-8000-000000000002';
const COPY = '99999999-aaaa-4000-8000-000000000009';

function planner() {
  const c = load(['lib/chat-markdown.js', 'content/cf-import-groups.js', 'content/cf-migrate.js'], { folders: [], cfHash: () => 'folder' });
  const accounts = [{ key: 'other', folders: [{ name: 'Test', category: 'Work', chats: [{ id: A, title: 'A' }] }] }];
  const context = { byPrefix: new Map([['12345678', ['12345678_A.md']]]), own: new Set([COPY]), copies: new Map([[A, [{ id: COPY, orgId: 'org' }]]]), deleted: new Set(), orgId: 'org', unsynced: [], groupModes: {} };
  return { plan: (...picks) => c.cfPlanMigration(accounts, context, new Map(picks), new Map()), context };
}
test('a chat imported before is skipped, unless it is checked', () => {
  const { plan } = planner();
  assert.equal(plan().items.length, 0);
  assert.equal(plan().skipped.imported, 1);
  assert.equal(plan([A, true]).items.length, 1);
  assert.equal(plan([A, true]).items[0].replaces.length, 0);
});
test('a chat whose copy was deleted is queued, and its new copy replaces the deleted one', () => {
  const { plan, context } = planner();
  context.deleted.add(COPY);
  assert.equal(plan().items.length, 1);
  assert.equal(plan().deleted, 1);
  assert.equal(plan().items[0].replaces[0], COPY);
});
test('an unchecked chat is skipped, and one without an export cannot be checked', () => {
  const { plan, context } = planner();
  context.copies.clear();
  assert.equal(plan().items.length, 1);
  assert.equal(plan([A, false]).items.length, 0);
  assert.equal(plan([A, false]).skipped.new, 1);
  context.byPrefix.clear();
  assert.equal(plan([A, true]).items.length, 0);
  assert.equal(plan([A, true]).rows[0].status, 'noExport');
});
test('a chat is started as its own kind unless the switch says otherwise', () => {
  const c = load(['lib/chat-markdown.js', 'content/cf-import-groups.js', 'content/cf-migrate.js'], { folders: [], cfHash: () => 'folder' });
  const accounts = [{ key: 'other', folders: [{ name: 'Test', category: 'Work', chats: [{ id: A, title: 'A' }, { id: 'cse_b', title: 'B' }] }] }];
  const context = { byPrefix: new Map([['12345678', ['a.md']], ['cse_b', ['b.md']]]), own: new Set(), copies: new Map(), deleted: new Set(), orgId: 'org', unsynced: [], groupModes: {} };
  const plan = surfaces => c.cfPlanMigration(accounts, context, new Map(), new Map(surfaces));
  assert.deepEqual([...plan([]).items.map(i => i.surface)], ['chat', 'cowork']);
  const changed = plan([[A, 'cowork']]);
  assert.deepEqual([...changed.items.map(i => i.surface)], ['cowork', 'cowork']);
  assert.equal(changed.tasks, 2);
  assert.equal(changed.items[0].sourceId, A);
});
test('Claude\'s turn has ended only at a result after its reply', async () => {
  const ended = async types => {
    const c = load(['lib/cowork-api.js'], { AbortSignal, fetch: async () => ({ ok: true, text: async () => JSON.stringify({ data: types.map((event_type, i) => ({ event_type, sequence_num: i + 1 })).reverse() }) }) });
    return c.coworkTurnFinished('cse_a', 'org');
  };
  assert.equal(await ended(['result', 'user']), false);
  assert.equal(await ended(['user', 'result']), false);
  assert.equal(await ended(['result', 'user', 'assistant', 'user', 'assistant']), false);
  assert.equal(await ended(['user', 'assistant', 'result', 'control_request']), true);
});
test('an export in no account\'s folders is listed unless it is this login\'s own or a shared chat', async () => {
  const id = n => `${String(n).repeat(8)}-aaaa-4000-8000-000000000001`;
  const files = { 'other.md': markdown(id(1)), 'own.md': markdown(id(2)), 'unclear.md': markdown(id(3)), 'shared.md': `# S\n\n**Shared link:** https://claude.ai/share/${id(4)}\n\n---\n`, 'held.md': markdown(id(5)) };
  const c = load(['lib/chat-markdown.js', 'content/cf-export-check.js', 'content/cf-import-unsynced.js'], {
    chrome: { runtime: { sendMessage: async m => ({ success: true, stamps: Object.fromEntries(m.names.map(n => [n, { lastModified: '2026-12-25T00:00:00Z', id: (/[0-9a-f-]{36}/.exec(files[n]) || [])[0] }])) }) } },
    cfViewAccounts: () => [{ folders: [{ chats: [{ id: id(5) }] }] }], cfReadExportFile: async name => files[name],
    conversationUrl: (org, chat) => chat, fetch: async chat => ({ ok: chat === id(2), status: chat === id(2) ? 200 : (chat === id(3) ? 500 : 404) }),
    window: { chatExporter: { listAccessibleOrganizations: async () => [{ id: 'org' }] } }
  });
  const rows = await c.cfFindUnsyncedExports(new Map(Object.keys(files).map((n, i) => [String(i + 1).repeat(8), [n]])));
  assert.deepEqual([...rows.map(r => r.chat.id)].sort(), [id(1), id(3)]);
});
test('only a 404 counts as deleted, and an incomplete chat list finds none', async () => {
  const status = { a: 404, b: 200, c: 500 };
  const c = load(['content/cf-import-deleted.js'], {
    conversationUrl: (org, id) => id, fetch: async id => ({ ok: status[id] === 200, status: status[id] || 404 }), cfCollectCoworkSessions: async () => [],
    window: { chatExporter: { listConversationsAllOrgs: async () => ({ records: [], orgs: [{ name: 'O', incomplete: 'page 2' }] }) } }
  });
  assert.deepEqual([...await c.cfFindDeletedChats(['a', 'b', 'c'].map(id => ({ id, orgId: 'org' })))], ['a']);
  const many = Array.from({ length: 11 }, (_, i) => ({ id: 'x' + i, orgId: 'org' }));
  assert.equal((await c.cfFindDeletedChats(many)).size, 0);
});
test('the transcript with the chat\'s own id is sent', async () => {
  const files = { 'a.md': markdown(A), 'b.md': markdown(B) };
  const c = load(['lib/chat-markdown.js', 'lib/long-text.js', 'content/cf-cowork-import.js'], { chrome: { runtime: { sendMessage: async m => ({ success: true, content: files[m.filename] }) } } });
  assert.equal((await c.cfReadOwnExport(['a.md', 'b.md'], B)).filename, 'b.md');
  await assert.rejects(c.cfReadOwnExport(['a.md'], B), /id of another chat/);
});
