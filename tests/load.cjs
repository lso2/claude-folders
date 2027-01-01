// tests/load.cjs
// Runs the extension's own source files in a VM with a stand-in data folder, storage and claude.ai.
// Based on the tests of pull request 1 by Cody Dracars.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');

function load(files, extra = {}) {
  const c = vm.createContext({
    console: { log() {} }, setTimeout: f => { setImmediate(f); return 0; }, clearTimeout() {},
    COWORK_PARALLEL_PAGES: 4, isCoworkSessionId: id => /^cse_/.test(id), performance: { now: () => 0 }, URL, ...extra
  });
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  return c;
}

function storage(initial = {}) {
  const data = structuredClone(initial);
  const plain = value => JSON.parse(JSON.stringify(value));
  return { data, local: {
    get: async keys => Object.fromEntries([].concat(keys).filter(k => k in data).map(k => [k, plain(data[k])])),
    set: async values => { Object.assign(data, plain(values)); }
  } };
}

// files: Map of name to { text, at }
function disk(initial = {}, now = () => Date.parse('2026-12-10T00:00:00Z')) {
  const files = new Map(Object.entries(initial).map(([name, text]) => [name, { text, at: now() }]));
  const blob = ({ text, at }) => ({ size: text.length, lastModified: at, slice: (a, b) => blob({ text: text.slice(a, b), at }), text: async () => text });
  const handle = name => ({ kind: 'file', name, getFile: async () => blob(files.get(name)),
    createWritable: async () => { let next = ''; return { write: async s => { next += s; }, close: async () => { files.set(name, { text: next, at: now() }); } }; } });
  const missing = () => Object.assign(new Error('missing'), { name: 'NotFoundError' });
  const folder = {
    getFileHandle: async (name, opts = {}) => {
      if (!files.has(name) && !opts.create) throw missing();
      if (!files.has(name)) files.set(name, { text: '', at: now() });
      return handle(name);
    },
    getDirectoryHandle: async () => { throw missing(); },
    async *values() { for (const name of [...files.keys()]) yield handle(name); }
  };
  return { files, root: { getDirectoryHandle: async () => folder } };
}

const markdown = (id, body = 'body') => `# Test\n\n**Chat ID:** ${id}  \n**Export format:** 4  \n\n---\n\n## Human\n\n${body}`;

// An export run on a data folder. chats: Map of id to { text, updatedAt, mark }, what claude.ai answers.
function exporter(initial = {}, state = {}) {
  const d = disk(initial);
  const saved = storage(state);
  const chats = new Map();
  const asked = [];
  const released = [];
  let c = null;
  const answers = {
    listExports: async () => ({ success: true, files: [...d.files.keys()] }),
    exportStamps: m => c.readExportStamps(m.names),
    findExport: m => c.findExportFile(m.chatId, m.filename),
    freeExportName: m => c.freeExportName(m.chatId, m.filename),
    saveExport: m => c.writeExportFileChecked(m.filename, m.content),
    releaseForeignChats: async m => { released.push(...m.ids); return { success: true, released: 0, ids: [], accounts: [] }; }
  };
  c = load(['lib/storage-keys.js', 'lib/file-names.js', 'lib/chat-markdown.js', 'lib/export-state.js', 'lib/long-text.js', 'lib/handle-storage.js', 'lib/export-files.js',
    'lib/folder-ops.js', 'content/cf-disk.js', 'content/cf-export-records.js', 'content/cf-export-check.js', 'content/cf-export-run.js'], {
    chrome: { storage: saved, runtime: { sendMessage: m => answers[m.action](m) } }, allChats: [], folders: [], cfOnExportRecorded() {},
    window: { chatExporter: { exportChatById: async (id, title) => {
      asked.push(id);
      const chat = chats.get(id);
      if (!chat) return { success: false, error: 'not found in any of the 1 readable organizations' };
      return { success: true, filename: c.generateExportFilename(id, title), markdown: markdown(id, chat.text), mark: chat.mark || null, files: [], sourceUpdatedAt: chat.updatedAt };
    } } }
  });
  c.loadFolderHandle = async () => d.root;
  c.checkFolderAccess = async () => ({ hasHandle: true, permission: 'granted' });
  c.cfCheckWriteAccess = async () => ({ ok: true });
  c.cfSaveExportFiles = async (name, text) => ({ markdown: text, format: 4, files: { stored: 0 } });
  const run = (list, opts = {}) => c.cfExportChatList(list.map(([id, title, listed]) => ({ id, title, orgId: 'org', ...listed })),
    { readableOrgIds: new Set(['org']), delayMs: 1, ...opts });
  return { c, files: d.files, saved, chats, asked, released, answers, run };
}

module.exports = { ROOT, load, storage, disk, markdown, exporter };
