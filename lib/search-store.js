// lib/search-store.js
// Stores the content search index in IndexedDB: each export file's size, modification time and distinct words.
// Loaded by the offscreen writer (indexing), the organizer and the offline library (searching).
// Globals: CF_SEARCH_DB_NAME, CF_SEARCH_DB_VERSION, cfSearchDb, cfOpenSearchDb, cfSearchStoreAll, cfSearchStoreGet, cfSearchWrite
// Notes: docs/notes/lib/search-store.js.md

const CF_SEARCH_DB_NAME = 'cfSearchIndex';
// Version 1 held words of letters and digits only. Opening a newer version empties both stores, and the next update
// reads every export again (lib/search-words.js).
const CF_SEARCH_DB_VERSION = 2;
let cfSearchDb = null;

// 'meta' has { name, size, lastModified, v } and 'words' has { name, narrow, wide }, both keyed by the export file name.
// The words are in their own store. Comparing the index with the folder reads 'meta' only.
function cfOpenSearchDb() {
  if (cfSearchDb) return Promise.resolve(cfSearchDb);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(CF_SEARCH_DB_NAME, CF_SEARCH_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      ['meta', 'words'].forEach(name => {
        if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name);
        db.createObjectStore(name, { keyPath: 'name' });
      });
    };
    // Fired while a page has the index open at the older version, until that page closes it (onversionchange below)
    request.onblocked = () => console.log('[SEARCH] The index upgrade is blocked: a page has the older version open');
    request.onsuccess = () => {
      cfSearchDb = request.result;
      cfSearchDb.onversionchange = () => {
        cfSearchDb.close();
        cfSearchDb = null;
      };
      resolve(cfSearchDb);
    };
    request.onerror = () => reject(request.error);
  });
}

// Every record of 'meta' or 'words'
async function cfSearchStoreAll(storeName) {
  const db = await cfOpenSearchDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// The records of these names in one transaction, in the order of names. A name with no record has undefined in its place.
async function cfSearchStoreGet(storeName, names) {
  const db = await cfOpenSearchDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const rows = new Array(names.length);
    names.forEach((name, i) => {
      store.get(name).onsuccess = (event) => { rows[i] = event.target.result; };
    });
    tx.oncomplete = () => resolve(rows);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// entries: [{ meta, words }] to write, words as lib/search-words.js cfSearchWords returns them. removed: file names to
// delete. Both in one transaction.
async function cfSearchWrite(entries, removed) {
  const db = await cfOpenSearchDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['meta', 'words'], 'readwrite');
    const meta = tx.objectStore('meta');
    const words = tx.objectStore('words');
    entries.forEach(entry => {
      meta.put(entry.meta);
      words.put({ name: entry.meta.name, narrow: entry.words.narrow, wide: entry.words.wide });
    });
    removed.forEach(name => {
      meta.delete(name);
      words.delete(name);
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
