// tools/check-project.js
// Project checker: proves every source file is loaded, parses, fits the size limit and carries its header.
// Run with: node tools/check-project.js, or with --code-only in a checkout without the docs folder  (exit code 1 when a check fails)
// Globals: none (Node script)
// Notes: docs/notes/tools/check-project.js.md

const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

const ROOT = path.resolve(__dirname, '..');
// The notes are kept outside the repository, in the docs folder beside it.
// Each header's "docs/notes/..." pointer is read from that folder.
const DOCS_ROOT = path.resolve(ROOT, '..', 'docs');
// --code-only: every check but the one for the notes, for a checkout without the docs folder
const CODE_ONLY = process.argv.includes('--code-only');
let missingNotes = 0;
const SIZE_LIMIT = 30 * 1024;
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'docs', '.bak', '.complete', '.run', '_scripts', '.not__current']);
const PAGES = ['popup/popup.html', 'organizer/index.html', 'organizer/export-view.html', 'offscreen.html', 'standalone/index.html', 'standalone/view.html', 'update/index.html', 'settings/index.html', 'every-visit/index.html'];
// Node tools are run by hand, so this list is their load list
const NODE_TOOLS = ['tools/check-project.js'];
// standalone/data.js is written into the user's data folder at runtime, never shipped
const RUNTIME_GENERATED = ['standalone/data.js'];
// lib/data-file.js copies shipped files into the data folder at runtime, beside the offline library and the chat page
// files. Its copy list, { name: '<data folder name>', path: '<repository path>' } entries, is read here.
const COPY_SOURCE = 'lib/data-file.js';
const COPY_LIST = new Map();
for (const m of fs.readFileSync(path.join(ROOT, COPY_SOURCE), 'utf8').matchAll(/\{\s*name:\s*'([^']+)',\s*path:\s*'([^']+)'\s*\}/g)) {
  COPY_LIST.set(m[1], m[2]);
}
// A library page loads a copy by its data folder name, standalone/<name> in the repository's terms
const RUNTIME_COPIES = {};
COPY_LIST.forEach((from, name) => { if (from !== `standalone/${name}`) RUNTIME_COPIES[`standalone/${name}`] = from; });
// The pages opened from the data folder: every file they load must be in the copy list
const LIBRARY_PAGES = ['standalone/index.html', 'standalone/view.html'];
// standalone/chat-page.js loads the parts in its CF_CHAT_PAGE_PARTS array from the data folder
const CHAT_PAGE_SCRIPT = 'standalone/chat-page.js';

const problems = [];
const report = (msg) => problems.push(msg);
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name) && !/backup/i.test(entry.name)) walk(path.join(dir, entry.name), out);
    } else {
      out.push(rel(path.join(dir, entry.name)));
    }
  }
  return out;
}

function pageScripts(page) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  const dir = path.posix.dirname(page);
  const list = [];
  const re = /<script\s+src="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) list.push(path.posix.normalize(path.posix.join(dir, m[1])));
  return list.map(file => RUNTIME_COPIES[file] || file);
}

function topLevelNames(file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
  const names = [];
  for (const node of ast.body) {
    if (node.type === 'FunctionDeclaration') names.push({ name: node.id.name, kind: 'function' });
    if (node.type === 'ClassDeclaration') names.push({ name: node.id.name, kind: 'class' });
    if (node.type === 'VariableDeclaration') {
      node.declarations.forEach(d => { if (d.id.type === 'Identifier') names.push({ name: d.id.name, kind: node.kind }); });
    }
  }
  return names;
}

// The value of a top-level const in a file, when it is a literal or an array of literals
function topLevelConst(file, name) {
  const ast = acorn.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'), { ecmaVersion: 'latest', sourceType: 'script' });
  for (const node of ast.body) {
    if (node.type !== 'VariableDeclaration') continue;
    for (const d of node.declarations) {
      if (d.id.type !== 'Identifier' || d.id.name !== name || !d.init) continue;
      if (d.init.type === 'Literal') return d.init.value;
      if (d.init.type === 'ArrayExpression') return d.init.elements.map(e => (e && e.type === 'Literal' ? e.value : null));
    }
  }
  return undefined;
}

// Two files in one page or content world must not declare the same top-level name
function checkWorld(label, files) {
  const seen = new Map();
  for (const file of files) {
    if (!fs.existsSync(path.join(ROOT, file))) continue;
    let names = [];
    try { names = topLevelNames(file); } catch (e) { continue; }
    for (const { name, kind } of names) {
      if (seen.has(name)) report(`${label}: "${name}" is declared in ${seen.get(name)} and again in ${file} (${kind})`);
      else seen.set(name, file);
    }
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const contentList = manifest.content_scripts.flatMap(cs => cs.js || []);
// background.js runs the files in its CF_BACKGROUND_FILES array with importScripts, in that order
const workerFile = manifest.background.service_worker;
const workerSrc = fs.readFileSync(path.join(ROOT, workerFile), 'utf8');
let workerFiles = [];
try { workerFiles = topLevelConst(workerFile, 'CF_BACKGROUND_FILES') || []; } catch (e) { report(`${workerFile} does not parse: ${e.message}`); }
if (!workerFiles.length) report(`${workerFile} declares no CF_BACKGROUND_FILES array`);
if (!workerSrc.includes('importScripts(...CF_BACKGROUND_FILES);')) report(`${workerFile} does not run importScripts(...CF_BACKGROUND_FILES);`);
const workerList = [workerFile, ...workerFiles.filter(f => typeof f === 'string')];
const loadLists = {
  'manifest content_scripts': contentList,
  'manifest service_worker': workerList,
  'node tools': NODE_TOOLS
};
PAGES.forEach(page => { loadLists[page] = pageScripts(page); });

// The chat page files (chats/<name>.html, written at runtime) run standalone/chat-page.js, and it runs its parts
let chatParts = [];
try { chatParts = topLevelConst(CHAT_PAGE_SCRIPT, 'CF_CHAT_PAGE_PARTS') || []; } catch (e) { report(`${CHAT_PAGE_SCRIPT} does not parse: ${e.message}`); }
if (!chatParts.length) report(`${CHAT_PAGE_SCRIPT} declares no CF_CHAT_PAGE_PARTS array`);
const copyName = name => RUNTIME_GENERATED.includes(`standalone/${name}`) || COPY_LIST.has(name);
chatParts.filter(name => typeof name === 'string' && !copyName(name)).forEach(name => report(`${CHAT_PAGE_SCRIPT} loads ${name}, which ${COPY_SOURCE} does not copy`));
const chatScripts = chatParts.filter(name => typeof name === 'string' && name.endsWith('.js')).map(name => COPY_LIST.get(name) || `standalone/${name}`);
loadLists['chat page files'] = [CHAT_PAGE_SCRIPT, ...chatScripts];
if (!COPY_LIST.has(path.posix.basename(CHAT_PAGE_SCRIPT))) report(`${COPY_SOURCE} does not copy ${CHAT_PAGE_SCRIPT}`);

// Every file in the copy list is shipped, and every file a library page loads is copied
COPY_LIST.forEach((from, name) => { if (!fs.existsSync(path.join(ROOT, from))) report(`${COPY_SOURCE} copies ${from} as ${name}, and it does not exist`); });
LIBRARY_PAGES.forEach(page => {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  for (const m of html.matchAll(/<(?:script\s+src|link\s+rel="stylesheet"\s+href)="([^"]+)"/g)) {
    if (!copyName(m[1])) report(`${page} loads ${m[1]}, which ${COPY_SOURCE} does not copy`);
  }
});

const loaded = new Set(Object.values(loadLists).flat());
const files = walk(ROOT, []);

for (const [label, list] of Object.entries(loadLists)) {
  list.forEach(file => {
    if (!fs.existsSync(path.join(ROOT, file)) && !RUNTIME_GENERATED.includes(file)) report(`${label} lists ${file}, which does not exist`);
  });
}

for (const file of files) {
  const full = path.join(ROOT, file);
  const size = fs.statSync(full).size;
  const isSource = /\.(js|css|html)$/.test(file);
  if (isSource && size > SIZE_LIMIT) report(`${file} is ${size} bytes, over the ${SIZE_LIMIT} byte limit`);
  if (!file.endsWith('.js')) continue;
  if (!loaded.has(file)) report(`${file} is not in any manifest or load list`);
  const src = fs.readFileSync(full, 'utf8');
  try {
    acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
  } catch (e) {
    report(`${file} does not parse: ${e.message}`);
  }
  const head = src.split('\n').slice(0, 12);
  if (head[0].trim() !== `// ${file}`) report(`${file} does not open with its header line "// ${file}"`);
  const notes = head.find(line => /^\/\/ Notes: docs\/notes\//.test(line));
  if (!notes) report(`${file} has no "// Notes: docs/notes/..." pointer in its first 12 lines`);
  else if (!fs.existsSync(path.join(DOCS_ROOT, notes.replace(/^\/\/ Notes: /, '').trim()))) {
    missingNotes++;
    if (!CODE_ONLY) report(`${file} points to ${notes.replace(/^\/\/ Notes: /, '').trim()}, which does not exist in ${DOCS_ROOT}`);
  }
}

if (fs.existsSync(path.join(ROOT, 'docs'))) report(`docs/ is inside the repository; the notes belong in ${DOCS_ROOT}`);

// The background reloads the extension when its build number differs from the manifest version
const BUILD_FILE = 'lib/background-build.js';
let build;
try { build = topLevelConst(BUILD_FILE, 'CF_BACKGROUND_BUILD'); } catch (e) { build = undefined; }
if (build !== manifest.version) report(`${BUILD_FILE} has CF_BACKGROUND_BUILD ${build} and manifest.json has version ${manifest.version}`);

// Content scripts share top-level names only within one script world: the extension's own world or the page's (MAIN)
const contentWorlds = {};
manifest.content_scripts.forEach(cs => {
  const world = cs.world || 'ISOLATED';
  contentWorlds[world] = (contentWorlds[world] || []).concat(cs.js || []);
});
Object.entries(contentWorlds).forEach(([world, list]) => checkWorld(`content scripts (${world} world)`, list));
checkWorld('service worker', workerList);
PAGES.forEach(page => checkWorld(page, loadLists[page].filter(f => !RUNTIME_GENERATED.includes(f))));
checkWorld('chat page files', loadLists['chat page files'].filter(f => !RUNTIME_GENERATED.includes(f)));

if (CODE_ONLY && missingNotes) console.log(`NOTE: ${missingNotes} notes were not found and not counted as problems (--code-only)`);
if (problems.length) {
  problems.forEach(p => console.log('FAIL', p));
  console.log(`${problems.length} problem(s) found`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${files.filter(f => f.endsWith('.js')).length} scripts load, parse, fit ${SIZE_LIMIT} bytes and carry headers`);
}
