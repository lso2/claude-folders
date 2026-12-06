// lib/claude-groups.js
// The keys, fields and server copy of Claude's sidebar groups. The server copy is the user settings entry
// ccd/dframe-store, saved by Claude's page from its sidebar store (content/cf-claude-store.js).
// Loaded by the claude.ai content scripts, after lib/cowork-api.js (isCoworkSessionId).
// Globals: CF_GROUPS_ENTRY, cfGroupsUrl, cfGroupKey, cfGroupKeyId, cfReadServerGroups, cfGroupsOfStore, cfOrderWithKeyAt
// Notes: docs/notes/lib/claude-groups.js.md

const CF_GROUPS_ENTRY = 'ccd/dframe-store';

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

// The groups as the server has them: { state, version, updatedAt } parsed from the entry, or an empty store when the
// entry is missing. The answer is { checksum, content: { entries }, lastModified, userId, version }.
async function cfReadServerGroups(orgId) {
  const res = await fetch(cfGroupsUrl(orgId), { credentials: 'include' });
  if (!res.ok) throw new Error(`the user settings request returned ${res.status}`);
  const body = await res.json();
  const entries = body && body.content && body.content.entries;
  if (!entries || typeof entries !== 'object') throw new Error('the user settings answer has no content.entries object');
  const raw = entries[CF_GROUPS_ENTRY];
  let store = { state: {}, version: 1 };
  if (typeof raw === 'string' && raw) store = JSON.parse(raw);
  if (!store.state || typeof store.state !== 'object') store.state = {};
  return store;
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
