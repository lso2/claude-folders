// tests/export-files.test.cjs
// The export file of each chat, the retries of missing chats and the source time of an export.
// Based on the tests of pull request 1 by Cody Dracars.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { load, storage, disk, markdown, exporter } = require('./load.cjs');
const A = '12345678-aaaa-4000-8000-000000000001';
const B = '12345678-bbbb-4000-8000-000000000002';
const OLD = '2026-11-22T01:00:00Z';
const NEW = '2026-11-22T01:01:00Z';
const at = updatedAt => ({ updatedAt, mark: null });

test('the header has the id, whatever the text below it says', () => {
  const c = load(['lib/chat-markdown.js']);
  assert.equal(c.exportSourceId(markdown(A, `**Chat ID:** ${B}`)), A);
  assert.equal(c.exportSourceId(markdown(A).replace(/\n/g, '\r\n')), A);
  assert.equal(c.exportSourceId(`# None\n\n---\n\n**Chat ID:** ${B}`), null);
});
test('2 chats with the same first 8 characters and title get 2 files', async () => {
  const x = exporter();
  x.chats.set(A, { text: 'text A', updatedAt: OLD });
  x.chats.set(B, { text: 'text B', updatedAt: OLD });
  const both = [[A, 'Test', at(OLD)], [B, 'Test', at(OLD)]];
  await x.run(both);
  assert.deepEqual([...x.files.values()].map(f => f.text), [markdown(A, 'text A'), markdown(B, 'text B')]);
  assert.equal((await x.run(both)).skipped, 2);
  await x.run(both, { rewriteAll: true });
  assert.deepEqual([...x.files.values()].map(f => f.text), [markdown(A, 'text A'), markdown(B, 'text B')]);
});
test('a record naming the file of another chat is not used', async () => {
  const x = exporter({ '12345678_Test.md': markdown(A) });
  const record = { filename: '12345678_Test.md', format: 4, exportedAt: NEW };
  x.saved.data.cfExportState = { [A]: record, [B]: record };
  x.chats.set(B, { text: 'text B', updatedAt: OLD });
  const out = await x.run([[A, 'Test', at(OLD)], [B, 'Test', at(OLD)]]);
  assert.equal(out.exported, 1);
  assert.equal(x.files.get('12345678_Test.md').text, markdown(A));
});
test('a renamed chat is written over its own file', async () => {
  const x = exporter({ '12345678_Old_title.md': markdown(A) });
  x.chats.set(A, { text: 'updated', updatedAt: '2026-12-11T00:00:00Z' });
  assert.equal((await x.run([[A, 'New title', at('2026-12-11T00:00:00Z')]])).updated, 1);
  assert.deepEqual([...x.files.keys()], ['12345678_Old_title.md']);
});
test('the organizer\'s download writes over the chat\'s own file too', async () => {
  const x = exporter({ '12345678_Old_title.md': markdown(A), '12345678_Other.md': markdown(B) });
  Object.assign(x.c, { cfSaveFileItems: async () => ({ failed: [], unlisted: 0 }), cfResolveFileRefs: t => t, cfWithFilesLine: t => t, cfFilesLine: () => '' });
  x.c.cfWriteExportWithPage = x.c.writeExportFileChecked;
  const out = await x.c.writeChatExport(A, '12345678_New_title.md', markdown(A, 'updated'), null, [], NEW);
  assert.equal(out.filename, '12345678_Old_title.md');
  assert.equal(out.sourceUpdatedAt, NEW);
  assert.equal(x.files.get('12345678_Other.md').text, markdown(B));
});
test('the writer leaves a file of another chat as it is', async () => {
  const x = exporter({ '12345678_Test.md': markdown(A), '12345678_No_id.md': '# Old export' });
  assert.equal((await x.c.writeExportFileChecked('12345678_Test.md', markdown(B))).code, 'identity');
  assert.equal(x.files.get('12345678_Test.md').text, markdown(A));
  assert.equal((await x.c.writeExportFileChecked('12345678_No_id.md', markdown(A))).success, true);
});
test('files that cannot be read stop the run with nothing written', async () => {
  const x = exporter({ '12345678_Test.md': markdown(A) });
  x.answers.exportStamps = async () => ({ success: false, error: 'permission revoked' });
  assert.ok((await x.run([[A, 'Test', at(NEW)]])).aborted);
  assert.equal(x.files.get('12345678_Test.md').text, markdown(A));
});
test('a chat recorded as missing is tried again once listed, or by a forced resync', async () => {
  for (const opts of [{ listedIds: new Set([A]) }, { rewriteAll: true }]) {
    const x = exporter({}, { unavailableChats: { [A]: { reason: 'not found' } } });
    x.chats.set(A, { text: 'back', updatedAt: OLD });
    assert.equal((await x.run([[A, 'Test', at(OLD)]])).knownMissing, 1);
    x.released.length = 0;
    assert.equal((await x.run([[A, 'Test', at(OLD)]], opts)).exported, 1);
    assert.equal(x.saved.data.unavailableChats[A], undefined);
    assert.deepEqual(x.released, []);
  }
});
test('exporting a chat from its page removes its record as missing', async () => {
  const x = exporter({}, { unavailableChats: { [A]: { reason: 'not found' } } });
  await x.c.markChatAsExported(A, { filename: '12345678_Test.md' });
  assert.equal(x.saved.data.unavailableChats[A], undefined);
});
test('the time of the exported conversation decides, not the time its file was written', () => {
  const { c } = exporter();
  const record = { format: 4, sourceUpdatedAt: OLD, exportedAt: '2099-01-01T00:00:00Z' };
  assert.equal(c.cfExportCheck({ id: A, updatedAt: OLD }, record), 'current');
  assert.equal(c.cfExportCheck({ id: A, updatedAt: NEW }, record), 'outdated');
});
test('a record written before 1.9.1 is not exported again', () => {
  const { c } = exporter();
  assert.equal(c.cfExportCheck({ id: A, updatedAt: OLD }, { format: 4, exportedAt: NEW }), 'current');
});
test('a file with no record is current unless the chat changed close to its time', async () => {
  for (const [updatedAt, updated] of [['2026-12-09T00:00:00Z', 0], ['2026-12-09T23:59:30Z', 1]]) {
    const x = exporter({ '12345678_Test.md': markdown(A) });
    x.chats.set(A, { text: 'new', updatedAt });
    assert.equal((await x.run([[A, 'Test', at(updatedAt)]])).updated, updated);
  }
});
test('a Cowork session with later activity has its newest turn read', async () => {
  const { c } = exporter();
  c.fetchCoworkNewestTurn = async () => ({ mark: '7' });
  const record = { format: 4, sourceUpdatedAt: OLD, mark: '7' };
  const chat = { id: 'cse_test', orgId: 'org', updatedAt: NEW };
  assert.equal(c.cfExportCheck(chat, record), 'turn');
  const checks = [];
  assert.equal(await c.cfTurnChanged(chat, record, checks), false);
  assert.equal(c.cfExportCheck(chat, { ...record, checkedAt: checks[0].at }), 'current');
});
test('a refused save records nothing, and the next one records the source time', async () => {
  const saved = storage();
  const c = load(['lib/storage-keys.js', 'lib/chat-markdown.js', 'lib/export-state.js', 'content/cf-export-records.js', 'content/cf-disk.js'],
    { chrome: { storage: saved }, cfOnExportRecorded() {} });
  c.cfPromptFolderAccess = () => {};
  c.cfWriteExport = async () => ({ success: false, code: 'permission', error: 'denied' });
  assert.equal((await c.cfSaveExport('x.md', markdown(A), A, 'leaf', 4, OLD)).saved, false);
  assert.equal(saved.data.cfExportState, undefined);
  c.cfWriteExport = async () => ({ success: true });
  assert.equal((await c.cfSaveExport('x.md', markdown(A), A, 'leaf', 4, OLD)).saved, true);
  assert.equal(saved.data.cfExportState[A].sourceUpdatedAt, OLD);
});
test('the offline library opens the file with the chat\'s id', async () => {
  const c = load(['lib/file-names.js', 'lib/chat-markdown.js', 'standalone/library-files.js']);
  c.fixture = disk({ '12345678_A.md': markdown(A), '12345678_B.md': markdown(B) }).root;
  vm.runInContext('libraryHandle = fixture', c);
  await c.libraryListExports();
  assert.equal((await c.libraryReadExport(B)).name, '12345678_B.md');
  assert.equal(await c.libraryReadExport('12345678-cccc-4000-8000-000000000003'), null);
});
