// tests/pagination.test.cjs
// Reading claude.ai's chat list page by page, and the sync result of a list that was not read to its end.
// Based on the tests of pull request 1 by Cody Dracars.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.cjs');
const batch = (from, count) => Array.from({ length: count }, (_, i) => ({ uuid: 'chat-' + (from + i), name: 'Test', updated_at: '2026-11-01T00:00:00Z' }));
const page = list => ({ ok: true, json: async () => list });

function reader(total, answer) {
  return load(['lib/chat-markdown.js', 'lib/chat-exporter.js'], { window: {}, document: { cookie: '' }, fetch: async url => {
    if (url === '/api/organizations') return page([{ uuid: 'org', name: 'Test' }]);
    if (url.endsWith('/count')) return { ok: true, text: async () => String(total) };
    return answer(Number(new URL(url, 'https://claude.ai').searchParams.get('offset')));
  } });
}
const list = c => c.listConversations(null, { org: { id: 'org' } });

test('full pages and a short last one are a complete list', async () => {
  const r = await list(reader(101, offset => page(offset === 0 ? batch(0, 100) : batch(100, 1))));
  assert.equal(r.records.length, 101);
  assert.equal(r.reachedEnd, true);
  assert.equal(r.incomplete, null);
});
test('overlapping pages are read to the end without duplicates', async () => {
  const r = await list(reader(200, offset => page(offset === 0 ? batch(0, 100) : offset === 100 ? batch(50, 100) : batch(150, 50))));
  assert.equal(r.records.length, 200);
  assert.equal(r.reachedEnd, true);
});
test('an empty account is a complete list', async () => {
  const r = await list(reader(0, () => page([])));
  assert.equal(r.reachedEnd, true);
  assert.equal(r.incomplete, null);
});
test('a repeated page is an incomplete list', async () => {
  const r = await reader(250, () => page(batch(0, 100))).listConversationsAllOrgs();
  assert.equal(r.records.length, 100);
  assert.equal(r.orgs[0].reachedEnd, false);
  assert.match(r.orgs[0].incomplete, /page 2/);
});
for (const [kind, failure, reason] of [
  ['status', () => ({ ok: false, status: 503 }), /503/],
  ['network', () => { throw new Error('network interrupted'); }, /network interrupted/],
  ['JSON', () => ({ ok: true, json: async () => { throw new SyntaxError('bad JSON'); } }), /bad JSON/],
  ['content', () => page({}), /not an array/]
]) {
  test(`a later page with a ${kind} failure leaves the pages before it in use`, async () => {
    const r = await reader(250, offset => (offset === 0 ? page(batch(0, 100)) : failure())).listConversationsAllOrgs();
    assert.equal(r.records.length, 100);
    assert.equal(r.orgs[0].reachedEnd, false);
    assert.match(r.orgs[0].incomplete, reason);
  });
}
test('250 random lists never count as complete with chats missing', async () => {
  let state = 0xbac0ff;
  const next = max => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % max; };
  for (let run = 0; run < 250; run++) {
    const total = 101 + next(199);
    const stride = 1 + next(100);
    const mode = run % 4;
    let calls = 0;
    const r = await list(reader(total, () => {
      const n = calls++;
      if (mode === 2 && n === 1) return { ok: false, status: 503 };
      const start = mode === 1 && n === 1 ? 0 : n * stride;
      return page(batch(start, Math.max(0, Math.min(100, total - start))));
    }));
    assert.equal(new Set(r.records.map(x => x.id)).size, r.records.length);
    if (r.reachedEnd) assert.equal(r.records.length, total);
    else assert.ok(r.incomplete);
    if (mode === 1 || mode === 2) assert.equal(r.reachedEnd, false);
  }
});
test('a chat\'s export has the time of the conversation it was made from', async () => {
  const updated_at = '2026-11-01T00:00:00Z';
  const c = load(['lib/chat-markdown.js', 'lib/chat-exporter.js'], { window: {}, document: { cookie: '' }, mdAttachmentLines: () => [], cfChatFileItems: async () => [],
    fetch: async () => page({ updated_at, chat_messages: [{ uuid: 'm', sender: 'human', text: 'test' }] }) });
  const r = await c.exportChatById('12345678-aaaa-4000-8000-000000000001', 'Test', 'org');
  assert.equal(r.success, true, r.error);
  assert.equal(r.sourceUpdatedAt, updated_at);
});
test('a Cowork session\'s time is read before its events', async () => {
  const calls = [];
  const c = load(['lib/cowork-export.js'], {
    fetchCoworkSession: async () => { calls.push('session'); return { last_event_at: '2026-11-01T00:00:00Z' }; },
    fetchCoworkEvents: async () => { calls.push('events'); return [{}]; }, coworkEventsToMessages: () => [{}], isCodeSession: () => false,
    coworkToMarkdown: () => '# Test', generateExportFilename: () => 'cse_test_Test.md', coworkTurnMark: () => '1', cfCoworkFileItems: () => [] });
  const r = await c.exportCoworkSession('cse_test', 'Test', 'org');
  assert.deepEqual(calls, ['session', 'events']);
  assert.equal(r.sourceUpdatedAt, '2026-11-01T00:00:00Z');
});
test('the sync result names an organization whose list was not read to the end', () => {
  const c = load(['content/cf-sync-summary.js']);
  const partly = c.cfSyncSummaryLines(1, 250, null, [{ name: 'Test', accountTotal: 250, incomplete: 'page 2' }], 0, true, 0);
  assert.equal(partly.incomplete, true);
  assert.match(partly.lines.join(' '), /Test wasn't read to the end/);
  assert.equal(c.cfSyncSummaryLines(1, 1, null, [{ name: 'Test', accountTotal: 1, stoppedEarly: true }], 0, true, 0).incomplete, false);
});
