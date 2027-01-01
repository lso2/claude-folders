// tests/long-text.test.cjs
// A text longer than one extension message is carried in parts and arrives as it was.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { load } = require('./load.cjs');

// The library with parts of 8 characters or bytes
function small(extra = {}) {
  const c = load(['lib/long-text.js'], { crypto: { randomUUID: () => crypto.randomUUID() }, Uint8Array, TextDecoder, ...extra });
  vm.runInContext('cfTextMessages = eval("(" + cfTextMessages.toString().replaceAll("CF_TEXT_PART", "8") + ")"); cfTextPartEnd = eval("(" + cfTextPartEnd.toString().replaceAll("CF_TEXT_PART", "8") + ")");', c);
  return c;
}
const fileOf = (text, lastModified = 1) => {
  const bytes = Buffer.from(text, 'utf8');
  const slice = (a, b) => ({ arrayBuffer: async () => Uint8Array.from(bytes.subarray(a, b)).buffer, text: async () => bytes.subarray(a, b).toString('utf8') });
  return { size: bytes.length, lastModified, slice, text: async () => text };
};

test('a part of characters that JSON writes as 6 bytes fits the 64 MiB message limit', () => {
  const c = load(['lib/long-text.js']);
  assert.ok(vm.runInContext('CF_TEXT_PART', c) * 6 < 64 * 1024 * 1024);
});
test('a short text goes in one message, as it is', () => {
  const c = small();
  assert.equal(JSON.stringify(c.cfTextMessages('12345678')), JSON.stringify([{ content: '12345678' }]));
  assert.equal(c.cfTakeText('12345678', undefined), '12345678');
});
test('a long text arrives whole with its last part, and a pair of surrogates stays in one part', () => {
  const c = small();
  const text = '1234567\u{1F600}890 and a further line\n';
  const messages = c.cfTextMessages(text);
  assert.equal(messages[0].content, '1234567');
  const answers = messages.map(m => c.cfTakeText(m.content, m.part));
  assert.ok(answers.slice(0, -1).every(a => a === null));
  assert.equal(answers.at(-1), text);
  assert.equal(vm.runInContext('cfHeldTexts.size', c), 0);
});
test('the parts of 2 texts sent in turns stay apart, and a repeated part is taken once', () => {
  const c = small();
  const [a, b] = ['first text, long enough', 'second text, long enough'].map(t => c.cfTextMessages(t));
  const got = [];
  for (let i = 0; i < 3; i++) {
    got.push(c.cfTakeText(a[i].content, a[i].part), c.cfTakeText(b[i].content, b[i].part));
    if (i === 0) c.cfTakeText(a[0].content, a[0].part);
  }
  assert.deepEqual(got.slice(-2), ['first text, long enough', 'second text, long enough']);
});
test('a text with a lost part is refused', () => {
  const c = small();
  const messages = c.cfTextMessages('the first part of this is lost');
  messages.slice(1, -1).forEach(m => c.cfTakeText(m.content, m.part));
  assert.throws(() => c.cfTakeText(messages.at(-1).content, messages.at(-1).part), /part 1 of 4 of the text is missing/);
});
test('an export is read back part by part, with no character cut', async () => {
  for (const text of ['short', 'a\u00e9\u20ac\u{1F600}'.repeat(9), '\u{1F600}'.repeat(12), 'x'.repeat(16)]) {
    const file = fileOf(text);
    const asked = [];
    const c = small({ chrome: { runtime: { sendMessage: m => { asked.push(m.from); return c.readExportFileChecked(m.filename, m.maxBytes, m.from); } } } });
    vm.runInContext(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'lib/export-files.js'), 'utf8'), c);
    c.cfAccessRefusal = () => null;
    c.checkFolderAccess = async () => ({});
    c.loadFolderHandle = async () => ({ getDirectoryHandle: async () => ({ getFileHandle: async () => ({ getFile: async () => file }) }) });
    const read = await c.cfReadExportText('x.md');
    assert.equal(read.content, text);
    assert.ok(asked.length >= Math.ceil(file.size / 8));
  }
});
test('an export written again during its read is not put together from 2 versions', async () => {
  let at = 0;
  const c = small({ chrome: { runtime: { sendMessage: async () => ({ success: true, content: 'part', next: 8, writtenAt: ++at }) } } });
  const read = await c.cfReadExportText('x.md');
  assert.equal(read.success, false);
  assert.match(read.error, /written again during its read/);
});
test('a background that does not know parts gets none written', async () => {
  const asked = [];
  const c = small({ chrome: { runtime: { sendMessage: async m => { asked.push(m.action); return m.action === 'saveExport' ? { success: true } : { error: 'Unknown action: ' + m.action }; } } } });
  vm.runInContext(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'content/cf-disk.js'), 'utf8'), c);
  assert.equal((await c.cfWriteExport('x.md', 'short')).success, true);
  assert.ok(!(await c.cfWriteExport('x.md', 'longer than one part')).success);
  assert.deepEqual(asked, ['saveExport', 'saveExportInParts']);
});
test('the writer puts a long export together before it writes', async () => {
  const written = [];
  const c = small();
  Object.assign(c, { CF_FILES_SUFFIX: '_files', listExportPartsChecked() {}, writeExportPartChecked() {}, cfWriteExportWithPage: async (name, text) => { written.push([name, text]); return { success: true, filename: name }; } });
  vm.runInContext(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'lib/folder-ops.js'), 'utf8'), c);
  const text = 'an export longer than one part';
  const answers = [];
  for (const m of c.cfTextMessages(text)) answers.push(await c.runFolderOp({ action: 'folderWriteExport', filename: 'x.md', ...m }));
  assert.ok(answers.every(a => a.success));
  assert.deepEqual(written, [['x.md', text]]);
});
