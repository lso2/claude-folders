// lib/claude-groups.js
// The keys, fields and server copy of Claude's sidebar groups, and the group edits made on that copy. The server copy is
// the user settings entry ccd/dframe-store, saved by Claude's page from its sidebar store and read back by it.
// Loaded by the claude.ai content scripts, after lib/cowork-api.js (isCoworkSessionId).
// Globals: CF_GROUPS_ENTRY, CF_PAGE_GROUPS_KEY, CF_GROUP_EDIT_TYPES, cfGroupsUrl, cfGroupKey, cfGroupKeyId, cfReadGroupSettings,
//          cfReadServerGroups, cfReadPageGroups, cfGroupsOfStore, cfOrderWithKeyAt, cfApplyGroupEdit
// Notes: docs/notes/lib/claude-groups.js.md

const CF_GROUPS_ENTRY = 'ccd/dframe-store';
// The localStorage key of the copy of its sidebar store that Claude's page saves at every change
const CF_PAGE_GROUPS_KEY = 'dframe-store';
const CF_GROUP_EDIT_TYPES = ['create', 'rename', 'delete', 'assign'];

function cfGroupsUrl(orgId) {
  return `/api/claude_code/organizations/${encodeURIComponent(orgId)}/user_settings`;
}

// The store keys a chat as chat:<uuid> and a Cowork session as cowork:<session id>
function cfGroupKey(chatId) {
  return (isCoworkSessionId(chatId) ? 'cowork:' : 'chat:') + chatId;
}

// The id after the key's prefix
function cfGroupKeyId(key) {
  const at = String(key).indexOf(':');
  return at < 0 ? String(key) : String(key).slice(at + 1);
}

// { store, checksum, entries }. The answer is { checksum, content: { entries }, lastModified, userId, version }. store is
// { state, version, updatedAt } parsed from the entry, or an empty store when the entry is missing. entries are every
// entry of the answer, sent back with a write.
async function cfReadGroupSettings(orgId) {
  const res = await fetch(cfGroupsUrl(orgId), { credentials: 'include' });
  // An account that has saved no settings yet
  if (res.status === 404) return { store: { state: {}, version: 1 }, checksum: null, entries: {} };
  if (!res.ok) throw new Error(`the user settings request returned ${res.status}`);
  const body = await res.json();
  const entries = body && body.content && body.content.entries;
  if (!entries || typeof entries !== 'object') throw new Error('the user settings answer has no content.entries object');
  const raw = entries[CF_GROUPS_ENTRY];
  let store = { state: {}, version: 1 };
  if (typeof raw === 'string' && raw) store = JSON.parse(raw);
  if (!store.state || typeof store.state !== 'object') store.state = {};
  return { store, checksum: body.checksum || null, entries };
}

// The groups as the server has them: { state, version, updatedAt }
async function cfReadServerGroups(orgId) {
  return (await cfReadGroupSettings(orgId)).store;
}

// The groups Claude's sidebar shows, from the page's own saved copy of its store: { state } with the fields of the
// server copy, or null when the page saved none for orgId. The page keeps the groups of each account and organization
// under "account id/organization id" in customGroupsByScope, the scope shown last in lastSidebarScopeKey. Its copy holds
// the assignments the page keeps out of the server copy, such as those of Cowork sessions run on the computer.
function cfReadPageGroups(orgId) {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(CF_PAGE_GROUPS_KEY) || 'null');
  } catch (e) {
    console.log('[GROUPS] The page\'s saved groups were not read:', e.message);
    return null;
  }
  const state = saved && saved.state;
  const byScope = state && state.customGroupsByScope;
  if (!orgId || !byScope || typeof byScope !== 'object') return null;
  const scopes = Object.keys(byScope).filter(scope => scope.endsWith('/' + orgId));
  const scope = scopes.includes(state.lastSidebarScopeKey) ? state.lastSidebarScopeKey : scopes[0];
  if (!scope) return null;
  const groups = byScope[scope] || {};
  return {
    state: {
      customGroups: Array.isArray(groups.groups) ? groups.groups : [],
      customGroupAssignments: groups.assignments || {},
      customGroupOrder: groups.order || {}
    }
  };
}

// The groups in the store's order, each with its keys in the group's order: [{ id, name, mode, keys }]. A key assigned
// to a group and missing from the group's order is listed after the ordered ones.
function cfGroupsOfStore(store) {
  const state = (store && store.state) || {};
  const groups = Array.isArray(state.customGroups) ? state.customGroups : [];
  const assignments = state.customGroupAssignments || {};
  const order = state.customGroupOrder || {};
  return groups.filter(g => g && g.id).map(g => {
    const listed = (Array.isArray(order[g.id]) ? order[g.id] : []).filter(key => assignments[key] === g.id);
    const rest = Object.keys(assignments).filter(key => assignments[key] === g.id && !listed.includes(key));
    return { id: g.id, name: String(g.name || ''), mode: g.mode || null, keys: listed.concat(rest) };
  });
}

// A group's order with key put before beforeKey in shownKeys, the group's keys as the lists show them, or last when
// beforeKey is null. keys: the group's keys in stored order. Keys missing from shownKeys follow in stored order.
function cfOrderWithKeyAt(keys, key, shownKeys, beforeKey) {
  const members = keys.filter(k => k !== key);
  const order = shownKeys.filter(k => k !== key && members.includes(k));
  const at = beforeKey ? order.indexOf(beforeKey) : -1;
  order.splice(at < 0 ? order.length : at, 0, key);
  members.forEach(k => { if (!order.includes(k)) order.push(k); });
  return order;
}

// One edit made on the server copy's state, the way Claude's own sidebar makes it: { type: 'create', name, mode },
// { type: 'rename', groupId, name }, { type: 'delete', groupId } or { type: 'assign', key, groupId, order, ordered }.
// Returns { created: id } for a group made or found by name, { left: edit } for an edit of a group missing from the
// state, or {}. A create with the name of an existing group of the same mode returns that group. An assign with a
// groupId puts its order first in the group, and ordered adds the group to customGroupOrderedIds. groupId null takes
// the key out of every group. A deleted group's chats stay in Claude and show as ungrouped.
function cfApplyGroupEdit(state, edit) {
  if (!edit || !CF_GROUP_EDIT_TYPES.includes(edit.type)) throw new Error(`unknown group edit "${edit && edit.type}"`);
  if (!Array.isArray(state.customGroups)) state.customGroups = [];
  if (!state.customGroupAssignments || typeof state.customGroupAssignments !== 'object') state.customGroupAssignments = {};
  if (!state.customGroupOrder || typeof state.customGroupOrder !== 'object') state.customGroupOrder = {};
  const assignments = state.customGroupAssignments;
  const order = state.customGroupOrder;
  const groupOf = id => state.customGroups.find(g => g && g.id === id) || null;
  if (edit.type === 'create') {
    const name = String(edit.name);
    const mode = edit.mode || null;
    const same = state.customGroups.find(g => g && g.name === name && (g.mode || null) === mode);
    if (same) return { created: same.id };
    const id = 'cg-' + crypto.randomUUID();
    state.customGroups.push(mode ? { id, name, mode } : { id, name });
    order[id] = [];
    return { created: id };
  }
  if (edit.type !== 'assign' || edit.groupId !== null) {
    if (!groupOf(edit.groupId)) return { left: edit };
  }
  if (edit.type === 'rename') {
    groupOf(edit.groupId).name = String(edit.name);
    return {};
  }
  if (edit.type === 'delete') {
    state.customGroups = state.customGroups.filter(g => g && g.id !== edit.groupId);
    Object.keys(assignments).forEach(key => { if (assignments[key] === edit.groupId) delete assignments[key]; });
    delete order[edit.groupId];
    if (Array.isArray(state.customGroupOrderedIds)) state.customGroupOrderedIds = state.customGroupOrderedIds.filter(id => id !== edit.groupId);
    return {};
  }
  const key = String(edit.key);
  Object.keys(order).forEach(id => { if (Array.isArray(order[id])) order[id] = order[id].filter(k => k !== key); });
  if (edit.groupId === null) {
    delete assignments[key];
    return {};
  }
  assignments[key] = edit.groupId;
  const first = (Array.isArray(edit.order) ? edit.order.map(String) : [key]).filter(k => k === key || assignments[k] === edit.groupId);
  if (!first.includes(key)) first.unshift(key);
  order[edit.groupId] = first.concat((order[edit.groupId] || []).filter(k => !first.includes(k)));
  if (edit.ordered === true) {
    if (!Array.isArray(state.customGroupOrderedIds)) state.customGroupOrderedIds = [];
    if (!state.customGroupOrderedIds.includes(edit.groupId)) state.customGroupOrderedIds.push(edit.groupId);
  }
  return {};
}
