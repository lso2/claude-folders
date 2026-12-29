// tests/clean.test.cjs
// Tests of the export cleanup: the lists, the rules, the export's layout, and the cleanup of files already on disk.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, disk } = require('./load.cjs');

const FILES = ['lib/chat-markdown.js', 'lib/clean-defaults.js', 'lib/clean-words.js', 'lib/clean-text.js', 'lib/clean-export.js', 'lib/clean-files.js'];
const STAMP = '*Nov 4, 2026, 7:11 AM CST*';
const say = (who, text) => `## ${who}\n\n${STAMP}\n\n${text}\n\n---\n\n`;
const chat = (...messages) => `# Test\n\n**Exported:** Nov 4, 2026, 8:00 AM CST  \n**Chat ID:** abcd1234-1  \n**Export format:** 4\n\n---\n\n${messages.join('')}`;
const cleaner = (settings = {}) => {
  const c = load(FILES);
  const rules = c.cfCleanRules(c.cfCleanSettings(settings));
  return { c, clean: text => c.cfCleanExport(text, rules), human: text => c.cfCleanExport(chat(say('Human', text)), rules).split(`${STAMP}\n\n`)[1].replace(/\n\n---\n\n$/, '') };
};

test('listed words are removed and shit becomes stuff', () => {
  const { human } = cleaner();
  assert.equal(human('why the fuck are you looking at that shit'), 'why are you looking at that stuff');
  assert.equal(human('WHAT THE FUCK????? WHY ARE YOU LOOKING AT NEW SHIT!!!!'), 'What? Why are you looking at new stuff!');
});

test('words that only contain a listed word stay', () => {
  const { human } = cleaner();
  const text = 'untrailingslashit trashItem habitChoices Harshita BitChute fuchsia';
  assert.equal(human(text), text);
});

test('sentence case follows the keep list and leaves code names', () => {
  const { human } = cleaner();
  assert.equal(human('FIX THE API IN CLAUDE. I SAID USE MY_TABLE'), 'Fix the API in Claude. I said use MY_TABLE');
});

test('code operators and links stay', () => {
  const { human } = cleaner();
  const text = 'use a ?? b and !!x, see [it](Test_files/fuck.png) and https://example.com/shit';
  assert.equal(human(text), text);
});

test('repeated lines are removed from a person\'s text', () => {
  assert.equal(cleaner().human('do not guess\ndo not guess\n\ndo not guess\nthen go on'), 'do not guess\nthen go on');
});

test('an emptied message has its heading and date, and Claude\'s case stays', () => {
  const { clean } = cleaner();
  assert.equal(clean(chat(say('Human', 'FUCK YOU!!!!'), say('Claude', 'THIS IS A TITLE'))),
    chat(`## Human\n\n${STAMP}\n\n\n\n---\n\n`, say('Claude', 'THIS IS A TITLE')).replace(`${STAMP}\n\n\n\n---`, `${STAMP}\n\n\n---`));
});

const TOOL = '<details class="cf-tool">\n<summary>bash: ls</summary>\n\n~~~~json\n{"a": "x"}\n~~~~\n\n</details>';
const RESULT = '<details class="cf-result">\n<summary>Result</summary>\n\n~~~~text\nfuck!!!!\n## Human\n</details>\n~~~~\n\n</details>';

test('tool output keeps its punctuation, and is left out only when asked', () => {
  const text = chat(say('Claude', `Before\n\n${TOOL}\n\n${RESULT}\n\nAfter`));
  const kept = cleaner().clean(text);
  assert.ok(kept.includes('!!!!\n## Human\n</details>') && kept.includes('{"a": "x"}'));
  assert.ok(!/fuck/i.test(kept));
  const without = cleaner({ tools: true }).clean(text);
  assert.ok(without.includes('<summary>bash: ls</summary>') && without.includes('Before') && without.includes('After'));
  assert.ok(!without.includes('"a"') && !without.includes('cf-result'));
});

test('each rule can be turned off', () => {
  const off = { words: [], replace: [], punctuation: false, caps: false, repeats: false };
  const text = 'WHAT THE FUCK!!!!\nSAME LINE HERE\nSAME LINE HERE';
  assert.equal(cleaner(off).human(text), text);
});

test('existing files are cleaned once, and the newest file of a chat stays the newest', async () => {
  let clock = Date.parse('2026-11-01T00:00:00Z');
  const d = disk({}, () => clock);
  const old = chat(say('Human', 'fuck this')).replace('# Test', '# Old');
  d.files.set('abcd1234_Old.md', { text: old, at: clock });
  d.files.set('abcd1234_New.md', { text: chat(say('Human', 'hello')), at: clock + 5000 });
  d.files.set('ffff0000_Clean.md', { text: chat(say('Human', 'hello')), at: clock });
  const c = load(FILES);
  let writes = 0;
  Object.assign(c, {
    checkFolderAccess: async () => ({}), cfAccessRefusal: () => null, loadFolderHandle: async () => d.root,
    cfWriteExportWithPage: async (name, text) => { writes++; clock += 86400000; d.files.set(name, { text, at: clock }); return { success: true }; }
  });
  const settings = c.cfCleanSettings({});
  const step = await c.cfCleanExportsStep(null, settings);
  assert.deepEqual([step.success, step.total, step.checked, step.cleaned, step.failed, step.next, writes], [true, 3, 3, 1, 0, null, 2]);
  const [oldFile, newFile] = [d.files.get('abcd1234_Old.md'), d.files.get('abcd1234_New.md')];
  assert.ok(newFile.at > oldFile.at);
  assert.equal(c.exportSavedAt(oldFile.text, oldFile.at), '2026-11-01T00:00:00.000Z');
  assert.equal(c.exportSavedAt(newFile.text, newFile.at), '2026-11-01T00:00:05.000Z');
  assert.equal(c.exportFormatOfText(oldFile.text), 4);
  assert.match(oldFile.text, /^\*\*Exported:\*\* [^\n]*\n\*\*Saved:\*\* /m);
  await c.cfCleanExportsStep(null, settings);
  assert.equal(writes, 2);
});
