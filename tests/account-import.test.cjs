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
  const context = { byPrefix: new Map([['12345678', ['12345678_A.md']]]), own: new Set([COPY]), copies: new Map([[A, [{ id: COPY, orgId: 'org' }]]]), deleted: new Set(), orgId: 'org', groupModes: {} };
  return { plan: (...picks) => c.cfPlanMigration(accounts, context, new Map(picks)), context };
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
  const c = load(['lib/chat-markdown.js', 'content/cf-cowork-import.js'], { chrome: { runtime: { sendMessage: async m => ({ success: true, content: files[m.filename] }) } } });
  assert.equal((await c.cfReadOwnExport(['a.md', 'b.md'], B)).filename, 'b.md');
  await assert.rejects(c.cfReadOwnExport(['a.md'], B), /id of another chat/);
});
