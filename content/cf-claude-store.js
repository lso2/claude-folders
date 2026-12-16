// content/cf-claude-store.js
// Runs in the page's own script world from the start of the page. Claude's sidebar shows the groups of a store inside
// the page, saved by Claude's page under the name dframe-store. The extension's group reads and edits are answered
// here with that store and its own actions, and Claude's sidebar shows each edit at once.
// Globals: none. Requests are cf-store-request events on document, and answers are cf-store-answer events.
// Notes: docs/notes/content/cf-claude-store.js.md

(() => {
  // The name of Claude's sidebar store, and its options as written in Claude's script file
  const CF_STORE_NAME = 'dframe-store';
  const CF_STORE_OPTIONS = /name:\s*["']dframe-store["']/;
  const CF_EDIT_TYPES = ['create', 'rename', 'delete', 'assign'];
  // Every script file the page loads, in load order. The browser's own list of loaded files stops at 250 entries,
  // and this observer is started with the page.
  const scriptUrls = new Set();
  // Files read once and found without the store's options
  const searched = new Set();
  let store = null;
  let finding = null;

  function noteScript(entry) {
    if (/\.m?js$/.test(new URL(entry.name).pathname)) scriptUrls.add(entry.name);
  }
  new PerformanceObserver(list => list.getEntries().forEach(noteScript)).observe({ type: 'resource', buffered: true });

  // The sidebar store is the Claude store with the persist name dframe-store
  function isSidebarStore(value) {
    return typeof value === 'function' && typeof value.getState === 'function' && !!value.persist &&
      typeof value.persist.getOptions === 'function' && value.persist.getOptions().name === CF_STORE_NAME;
  }

  // The file with the store's options is imported by its address. A file the page already ran is not run again:
  // import() returns the page's own module, with the store Claude's sidebar shows. The browser's list is read too:
  // the observer is handed new entries a moment after they are listed.
  async function findStore() {
    performance.getEntriesByType('resource').forEach(noteScript);
    for (const url of scriptUrls) {
      if (searched.has(url)) continue;
      let text;
      try {
        text = await (await fetch(url, { cache: 'force-cache' })).text();
      } catch (e) {
        console.log('[CF STORE] Script not read:', url, e.message);
        continue;
      }
      if (!CF_STORE_OPTIONS.test(text)) {
        searched.add(url);
        continue;
      }
      const found = Object.values(await import(url)).find(isSidebarStore);
      if (found) return found;
      searched.add(url);
      console.log('[CF STORE] The store\'s options are in', url, 'and none of its exports is the store');
    }
    return null;
  }

  // Requests made while the files are read share one search
  async function sidebarStore() {
    if (store) return store;
    if (!finding) finding = findStore().finally(() => { finding = null; });
    store = await finding;
    if (!store) throw new Error(`Claude's sidebar store (${CF_STORE_NAME}) is not in the ${scriptUrls.size} script files this page loaded`);
    return store;
  }

  // The groups of the account and organization the page shows, in the fields of Claude's server copy. In Claude's
  // store the groups of each account and organization are under the key "account id/organization id".
  function readGroups(api) {
    if (!api.persist.hasHydrated()) throw new Error('Claude\'s sidebar store has not loaded its saved state');
    const state = api.getState();
    const scope = state.activeGroupScope;
    if (typeof scope !== 'string' || !scope.includes('/')) throw new Error('Claude\'s sidebar store has no account and organization');
    const groups = (state.customGroupsByScope || {})[scope] || {};
    return {
      orgId: scope.slice(scope.lastIndexOf('/') + 1),
      state: {
        customGroups: groups.groups || [],
        customGroupAssignments: groups.assignments || {},
        customGroupOrder: groups.order || {},
        customGroupOrderedIds: groups.orderedGroups || []
      }
    };
  }

  // One edit through the store's own action. An edit of a group missing from the store is left out and returned.
  // The order given with an assign is placed first in the group, and ordered adds the group to Claude's ordered groups.
  function applyEdit(api, edit) {
    if (!edit || !CF_EDIT_TYPES.includes(edit.type)) throw new Error(`unknown group edit "${edit && edit.type}"`);
    const actions = api.getState();
    if (edit.type === 'create') return { created: actions.addCustomGroup(String(edit.name), edit.mode).id };
    const exists = id => readGroups(api).state.customGroups.some(g => g && g.id === id);
    if (edit.type === 'assign') {
      if (edit.groupId !== null && !exists(edit.groupId)) return { left: edit };
      actions.assignToCustomGroup(String(edit.key), edit.groupId, Array.isArray(edit.order) ? edit.order.map(String) : undefined);
      if (edit.groupId !== null && edit.ordered === true) actions.setCustomGroupOrdered(edit.groupId, true);
      return {};
    }
    if (!exists(edit.groupId)) return { left: edit };
    if (edit.type === 'rename') actions.renameCustomGroup(edit.groupId, String(edit.name));
    if (edit.type === 'delete') actions.deleteCustomGroup(edit.groupId);
    return {};
  }

  // A request is { id, action: 'read' | 'apply', orgId, edits }. The answer is { id, ok, orgId, state, created, left }
  // or { id, ok: false, error }. A request for another organization than the one the page shows is refused.
  document.addEventListener('cf-store-request', async (event) => {
    let request;
    try {
      request = JSON.parse(event.detail);
    } catch (e) {
      console.log('[CF STORE] Request not read:', e.message);
      return;
    }
    const answer = { id: request.id, ok: true };
    try {
      const api = await sidebarStore();
      const shown = readGroups(api).orgId;
      if (request.orgId && shown !== request.orgId) throw new Error(`Claude's sidebar shows organization ${shown}, not ${request.orgId}`);
      if (request.action === 'apply') {
        answer.created = [];
        answer.left = [];
        (request.edits || []).forEach(edit => {
          const done = applyEdit(api, edit);
          if (done.created) answer.created.push(done.created);
          if (done.left) answer.left.push(done.left);
        });
      } else if (request.action !== 'read') {
        throw new Error(`unknown request "${request.action}"`);
      }
      Object.assign(answer, readGroups(api));
    } catch (e) {
      answer.ok = false;
      answer.error = e.message;
    }
    document.dispatchEvent(new CustomEvent('cf-store-answer', { detail: JSON.stringify(answer) }));
  });
})();
