// lib/search-words.js
// Defines how the content search compares an export's text with the search box text.
// Loaded by the offscreen writer (indexing and checking), the organizer and the offline library (searching).
// Globals: CF_SEARCH_WORDS_VERSION, CF_SEARCH_FOLD_RE, CF_SEARCH_WIDE_RE, cfSearchFoldChar, cfSearchFold, cfSearchWords,
//          cfSearchParts, cfSearchPartRe, cfSearchHasWords, cfSearchTextHas
// Notes: docs/notes/lib/search-words.js.md

// Stored with each indexed file. A file indexed under another version is read again.
const CF_SEARCH_WORDS_VERSION = 2;
// Typographic quotes and dashes, compared as the quote marks and hyphen typed on a keyboard
const CF_SEARCH_FOLD_RE = /[\u2010-\u2015\u2018-\u201f]/g;
// A character above U+00FF. A string with one is stored at two bytes per character.
const CF_SEARCH_WIDE_RE = /[^\x00-\xff]/;

function cfSearchFoldChar(c) {
  if (c <= '\u2015') return '-';
  return c <= '\u201b' ? "'" : '"';
}

// The text in lowercase, with typographic quotes and dashes as keyboard ones. Every character stays one character
// (U+0130, capital I with a dot, becomes i), and a place in the result is the same place in the text.
function cfSearchFold(text) {
  return String(text || '').replace(/\u0130/g, 'I').toLowerCase().replace(CF_SEARCH_FOLD_RE, cfSearchFoldChar);
}

// A word is a run of characters between whitespace. Returns the text's distinct words, folded, as { narrow, wide }:
// narrow has the words with no character above U+00FF and wide the others, each as one string with a space before every
// word and after the last. A part with no whitespace is in the text exactly when it is in one of these words.
function cfSearchWords(text) {
  const narrow = [];
  const wide = [];
  for (const word of new Set(cfSearchFold(text).split(/\s+/))) {
    if (word) (CF_SEARCH_WIDE_RE.test(word) ? wide : narrow).push(word);
  }
  return { narrow: ` ${narrow.join(' ')} `, wide: ` ${wide.join(' ')} ` };
}

// The search box text as the parts a match holds, folded as the words are: the text between each pair of double quotes
// with its whitespace as single spaces, and each run of characters between whitespace outside the quotes. A double
// quote with no pair runs to the end of the text.
function cfSearchParts(query) {
  const parts = [];
  cfSearchFold(query).split('"').forEach((piece, i) => {
    const runs = i % 2 ? [piece.trim().replace(/\s+/g, ' ')] : piece.split(/\s+/);
    runs.forEach(part => {
      if (part && !parts.includes(part)) parts.push(part);
    });
  });
  return parts;
}

// A part with spaces as a pattern with any run of whitespace between its words
function cfSearchPartRe(part, flags) {
  return new RegExp(part.split(' ').map(piece => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), flags || '');
}

// True when a file with these words { narrow, wide } can hold every part. For a part with no space, true means the file
// holds it. A part with spaces needs its first word at the end of a word of the file, its last word at the start of one
// and the words between as whole words, and only the file's text shows them next to each other (cfSearchTextHas).
function cfSearchHasWords(words, parts) {
  return parts.every(part => {
    const pieces = part.split(' ');
    const last = pieces.length - 1;
    return pieces.every((piece, k) => {
      const look = (k > 0 ? ' ' : '') + piece + (k < last ? ' ' : '');
      return words.narrow.includes(look) || words.wide.includes(look);
    });
  });
}

// True when the text holds every part, folded as the words are, with any run of whitespace between a part's words
function cfSearchTextHas(text, parts) {
  const folded = cfSearchFold(text);
  return parts.every(part => (part.includes(' ') ? cfSearchPartRe(part).test(folded) : folded.includes(part)));
}
