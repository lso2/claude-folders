// tests/page-export.test.cjs
// The export button of a chat page: one export per conversation, and every result under the chat it was clicked on.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, storage } = require('./load.cjs');
const A = 'aaaaaaaa-1111-4000-8000-000000000001';
const B = 'bbbbbbbb-2222-4000-8000-000000000002';
const FILES = ['lib/storage-keys.js', 'lib/chat-markdown.js', 'lib/export-state.js', 'lib/long-text.js', 'content/cf-text.js', 'content/cf-routes.js', 'content/cf-export-records.js',
  'content/cf-disk.js', 'content/cf-export.js', 'content/cf-export-state.js', 'content/cf-page-exports.js'];
const turn = () => new Promise(r => setImmediate(r));
const settle = async () => { for (let i = 0; i < 30; i++) await turn(); };

function button() {
  const span = { textContent: '' };
  const btn = { dataset: {}, disabled: false, classes: new Set(), classList: { remove: c => btn.classes.delete(c), toggle: (c, on) => (on ? btn.classes.add(c) : btn.classes.delete(c)) },
    querySelector: () => span, set innerHTML(html) { span.textContent = /<span>(.*)<\/span>/.exec(html)[1]; }, get text() { return span.textContent; } };
  return btn;
}

// A chat page. disk: the export files in chats/ as { [chat id]: file name }. go(id) opens another chat in the same tab.
function page({ disk = {}, ready = true, files = 0, readable = true } = {}) {
  const saved = storage();
  const p = { saves: [], filed: [], notices: [], reveals: [], fetched: [], lookups: 0, steps: [], saved };
  const window = { location: { origin: 'https://claude.ai', pathname: '/chat/' + A } };
  const answers = {
    findExport: async m => { p.lookups++; if (p.hold) await p.hold; return readable ? { success: true, filename: disk[m.chatId] || null, format: 4, lastModified: '2027-01-01T00:00:00Z' } : { success: false, code: 'permission' }; },
    freeExportName: async m => ({ success: true, filename: m.filename }),
    saveExport: async m => { p.saves.push(m.filename); return { success: true }; }
  };
  const c = load(FILES, {
    window, document: { title: 'Claude', addEventListener() {}, querySelector: s => (s === '[data-cf-page-export]' ? p.button : null), visibilityState: 'visible' },
    chrome: { storage: saved, runtime: { sendMessage: m => answers[m.action](m) } },
    shareIdFromPath: () => null, CF_EXPORT_ICON: '', CF_FOLDER_OPEN_ICON: '', CF_EXPORT_UPDATE_ICON: '', CF_COMPOSER: { stop: '' }, CF_FILE_TIME_MARGIN_MS: 0,
    cfSetTooltip() {}, cfHelperReady: async () => ready, cfRevealExport: async (id, name) => { p.reveals.push([id, name]); },
    cfNotifySaved: name => p.notices.push(name), showNotification: text => p.notices.push(text),
    fetch: async url => ({ ok: true, json: async () => ({ current_leaf_message_uuid: 'leaf', chat_messages: [{ uuid: 'leaf', created_at: '2026-12-31T00:00:00Z' }] }), url }),
    cfFileExportedChat: async ref => { p.filed.push(ref.id); },
    cfSaveExportFiles: async (name, markdown, items, onFile) => {
      for (let i = 1; i <= files; i++) { onFile(i, files); p.steps.push(p.button && p.button.text); await new Promise(r => { p.next = r; }); }
      return { markdown, format: 4, files: {} };
    }
  });
  window.chatExporter = { getActiveOrganizationId: async () => 'org', exportPageChat: async (id, title) => {
    p.fetched.push(id);
    if (p.fail) return { success: false, error: 'stand-in failure' };
    return { success: true, markdown: `# ${id}`, filename: `${id.slice(0, 8)}_New_title.md`, mark: 'leaf', files: [], title };
  } };
  p.c = c;
  p.ref = id => ({ id, kind: 'chat' });
  p.place = () => { const ref = c.cfConversationRef(); p.button = button(); c.cfApplyKnownExportState(p.button, ref); c.cfRefreshPageExportButton(); return p.button; };
  p.go = id => { window.location.pathname = '/chat/' + id; p.button = null; p.place(); };
  p.click = (id = A) => c.cfPageExportClick(p.button, p.ref(id));
  return p;
}

test('a button placed again during an export shows its progress and starts no second one', async () => {
  const p = page({ files: 4 });
  p.place();
  await settle();
  const first = p.click();
  await settle();
  assert.equal(p.button.text, 'Exporting 0%');
  p.next();
  await settle();
  const again = p.place();
  assert.deepEqual([again.text, again.disabled], ['Exporting 25%', true]);
  await p.click();
  assert.deepEqual(p.fetched, [A]);
  for (let i = 0; i < 3; i++) { p.next(); await settle(); }
  await first;
  assert.deepEqual([p.button.text, p.button.disabled], ['Show in folder', false]);
  assert.deepEqual(p.saves, ['aaaaaaaa_New_title.md']);
});
test('a chat opened during another chat\'s export keeps its own state, and the export keeps its own id', async () => {
  const p = page({ files: 2 });
  p.place();
  await settle();
  const first = p.click();
  await settle();
  p.go(B);
  await settle();
  assert.deepEqual([p.button.text, p.button.disabled], ['Export', false]);
  p.next(); await settle(); p.next();
  await first;
  await settle();
  assert.deepEqual(Object.keys(p.saved.data.cfExportState), [A]);
  assert.deepEqual(p.filed, [A]);
  assert.deepEqual([p.button.text, p.button.dataset.cfState], ['Export', 'export']);
});
test('a click before the state is read waits for it: a current file is shown, not exported again', async () => {
  const p = page({ disk: { [A]: 'aaaaaaaa_Old_title.md' } });
  let release;
  p.hold = new Promise(r => { release = r; });
  p.place();
  const first = p.click();
  await settle();
  assert.equal(p.button.text, 'Exporting...');
  release();
  await first;
  await settle();
  assert.deepEqual([p.button.text, p.button.dataset.cfFilename, p.saves.length], ['Show in folder', 'aaaaaaaa_Old_title.md', 0]);
});
test('without the helper that click writes over the chat\'s own file', async () => {
  const p = page({ disk: { [A]: 'aaaaaaaa_Old_title.md' }, ready: false });
  p.place();
  await p.click();
  await settle();
  assert.deepEqual(p.saves, ['aaaaaaaa_Old_title.md']);
  assert.equal(p.button.text, 'Export');
});
test('a folder that could not be read is searched for the chat\'s file before a new name is used', async () => {
  const p = page({ readable: false });
  p.place();
  await settle();
  assert.equal(p.button.dataset.cfState, 'export');
  const before = p.lookups;
  await p.click();
  assert.equal(p.lookups, before + 1);
});
test('a chat with no file is saved under its title with no second search', async () => {
  const p = page();
  p.place();
  await settle();
  const before = p.lookups;
  await p.click();
  assert.deepEqual([p.lookups, p.saves], [before, ['aaaaaaaa_New_title.md']]);
});
test('a failed export leaves a button that can be clicked again', async () => {
  const p = page();
  p.place();
  await settle();
  p.fail = true;
  await p.click();
  assert.deepEqual([p.button.text, p.button.disabled, p.saves.length], ['Export', false, 0]);
  p.fail = false;
  await p.click();
  await settle();
  assert.equal(p.button.text, 'Show in folder');
});
test('an exported chat is filed with its own address, whatever page the tab shows', async () => {
  for (const [ref, url, tags] of [[{ id: A, kind: 'chat' }, 'https://claude.ai/chat/' + A, []], [{ id: 'cse_x1', kind: 'cowork', product: 'cowork' }, 'https://claude.ai/cowork/cse_x1', ['cowork']],
    [{ id: 'cse_x2', kind: 'cowork', product: 'code' }, 'https://claude.ai/code/session_x2', ['claude-code']]]) {
    const sent = [];
    const c = load(['lib/cowork-api.js', 'content/cf-export-filing.js'], { folders: [], loadData: async () => {}, describeAge: () => '', AbortSignal,
      chrome: { runtime: { sendMessage: async m => { sent.push(m.chat); return { success: true }; } } },
      window: { location: { origin: 'https://claude.ai', pathname: '/chat/' + B }, chatExporter: { getActiveOrganizationId: async () => 'org' } } });
    await c.cfFileExportedChat(ref, '# The title\n\nText', '2026-12-31T00:00:00Z');
    assert.deepEqual([sent[0].id, sent[0].title, sent[0].url, [...sent[0].tags]], [ref.id, 'The title', url, tags]);
  }
});
test('Show in folder opens the file and exports nothing', async () => {
  const p = page({ disk: { [A]: 'aaaaaaaa_Old_title.md' } });
  p.place();
  await settle();
  await p.click();
  assert.deepEqual([p.reveals, p.fetched], [[[A, 'aaaaaaaa_Old_title.md']], []]);
});
test('the Saved notice waits for its tab to be on view', () => {
  const timers = [];
  let onVisibility = null;
  const document = { visibilityState: 'hidden', addEventListener: (type, f) => { onVisibility = f; }, removeEventListener() {} };
  const c = load(['content/cf-notify.js'], { document, setTimeout: (f, ms) => { timers.push(ms); return timers.length; }, clearTimeout() {} });
  c.cfNoticeTimeout({ isConnected: true, addEventListener() {}, classList: { remove() {} }, remove() {} }, 6000);
  assert.deepEqual(timers, []);
  document.visibilityState = 'visible';
  onVisibility();
  assert.deepEqual(timers, [6000]);
});
