// tests/write-failures.test.cjs
// A refused or failed write leaves the export before it as it was.
// Based on the tests of pull request 1 by Cody Dracars.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, markdown } = require('./load.cjs');
const A = 'deadbeef-aaaa-4000-8000-000000000001';
const B = 'deadbeef-aaaa-4000-8000-000000000002';

for (const mode of ['permission', 'identity', 'open', 'write', 'commit']) {
  test(`${mode} failure`, async () => {
    const old = markdown(A, 'previous');
    let stored = old;
    let writes = 0;
    const c = load(['lib/chat-markdown.js', 'lib/handle-storage.js', 'lib/export-files.js']);
    c.checkFolderAccess = async () => ({ hasHandle: true, permission: mode === 'permission' ? 'denied' : 'granted' });
    c.loadFolderHandle = async () => ({ getDirectoryHandle: async () => ({ getFileHandle: async () => ({
      getFile: async () => ({ size: old.length, slice: () => ({ text: async () => old }) }),
      createWritable: async () => {
        if (mode === 'open') throw new Error('open');
        let next;
        return {
          write: async text => { writes++; next = text; if (mode === 'write') throw new Error('write'); },
          close: async () => { if (mode === 'commit') throw new Error('commit'); stored = next; }
        };
      }
    }) }) });
    const r = await c.writeExportFileChecked('deadbeef_Test.md', markdown(mode === 'identity' ? B : A, 'new'));
    assert.equal(r.success, false);
    assert.equal(stored, old);
    if (['permission', 'identity', 'open'].includes(mode)) assert.equal(writes, 0);
  });
}
