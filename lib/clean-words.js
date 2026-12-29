// lib/clean-words.js
// Removes or replaces the words of the export cleanup's lists in a text.
// Loaded by the offscreen writer.
// Globals: CF_CLEAN_GONE, CF_CLEAN_GLUED_MAX, cfCleanEntryPattern, cfCleanWordRules, cfCleanTidy, cfCleanWords
// Notes: docs/notes/lib/clean-words.js.md

// A private use character marks the place of a removed word until the spaces around it are tidied
const CF_CLEAN_GONE = '\uE010';
// Letters and digits in front of an entry that starts with *, at most this many, belong to the word
const CF_CLEAN_GLUED_MAX = 40;

// An entry as a pattern: each letter also matches its repeats, a space matches any run of spaces, and * matches letters and
// digits. The end is a word end unless the entry ends in *. A leading * is read by cfCleanWords.
function cfCleanEntryPattern(entry) {
  const body = entry.replace(/^\*/, '').toLowerCase();
  const inner = Array.from(body).map(c => {
    if (c === '*') return '[a-z0-9]*';
    if (/\s/.test(c)) return '\\s+';
    return /[a-z]/.test(c) ? `${c}+` : c.replace(/[^\p{L}\p{N}]/u, '\\$&');
  }).join('').replace(/(?:\\s\+)+/g, '\\s+');
  return inner + (body.endsWith('*') ? '' : '(?![a-z_])');
}

// The compiled lists: { find, exact, keep }. exact pairs each replacement's own pattern with its text. Links and web
// addresses come first in the pattern and are left as they are.
function cfCleanWordRules(settings) {
  const exact = settings.replace.map(line => {
    const at = line.indexOf('=');
    const from = (at < 0 ? line : line.slice(0, at)).trim();
    return { from, to: at < 0 ? '' : line.slice(at + 1).trim() };
  }).filter(rule => /[\p{L}\p{N}]/u.test(rule.from));
  const entries = settings.words.filter(word => /[\p{L}\p{N}]/u.test(word)).concat(exact.map(rule => rule.from));
  const byLength = list => list.slice().sort((a, b) => b.length - a.length).map(cfCleanEntryPattern).join('|');
  const starts = byLength(entries.filter(entry => !entry.startsWith('*')));
  const glued = byLength(entries.filter(entry => entry.startsWith('*')));
  const parts = ['\\]\\([^)\\s]*\\)', 'https?:\\/\\/[^\\s)"\'<>]+'];
  if (starts) parts.push(`(?<![a-z_$])(?:${starts})`);
  if (glued) parts.push(`(?<glued>${glued})`);
  return {
    find: entries.length ? new RegExp(parts.join('|'), 'gi') : null,
    exact: exact.map(rule => ({ pattern: new RegExp(`^(?:${cfCleanEntryPattern(rule.from)})$`, 'i'), to: rule.to })),
    keep: new Map(settings.keep.map(word => [word.toLowerCase(), word]))
  };
}

// The text without its marks. In prose, a sentence or line left with only punctuation is removed, and an article left at
// a sentence's end goes with its word. In code only the space beside the mark is closed.
function cfCleanTidy(text, prose) {
  const gone = CF_CLEAN_GONE;
  // A link whose whole label was removed is named file
  let out = text.replace(new RegExp(`\\[[ \\t${gone}]*${gone}[ \\t${gone}]*\\]\\(`, 'g'), '[file](')
    .replace(new RegExp(`([*_]{1,3})${gone}+\\1`, 'g'), gone);
  if (prose) {
    out = out.replace(new RegExp(`(?:\\b(?:a|an|the|of|piece|such)[ \\t]+)+${gone}(?=[ \\t${gone}]*(?:[!?.,;:)]|\\n|$))`, 'gi'), gone)
      .replace(new RegExp(`(^|[!?.\\n][ \\t]*)(?:you[ \\t]+)?${gone}[ \\t${gone}]*[!?.,]*(?=\\s|$|[A-Z])`, 'gi'), `$1${gone}`)
      .replace(new RegExp(`\\n(?:[ \\t]*${gone}[ \\t${gone}]*(?:\\n|$))+`, 'g'), '\n');
  }
  return out.replace(new RegExp(`([ \\t]*)${gone}[ \\t${gone}]*`, 'g'), (all, before, at, whole) => {
    const next = whole[at + all.length];
    const first = at === 0 || whole[at - 1] === '\n';
    if (first) return before;
    if (next === undefined || /[\s!?.,;:)\]}"'`]/.test(next)) return '';
    return before || /[ \t]$/.test(all) ? ' ' : '';
  });
}

// The text with every listed word removed or replaced. A word on the keep list stays. A replacement for a word in
// capitals is written in capitals.
function cfCleanWords(text, rules, prose) {
  if (!rules.find) return text;
  let out = '';
  let at = 0;
  let removed = false;
  for (const match of text.matchAll(rules.find)) {
    const found = match[0];
    if (/^(?:\]\(|https?:)/i.test(found)) continue;
    let start = match.index;
    if (match.groups && match.groups.glued !== undefined) {
      while (start > at && match.index - start < CF_CLEAN_GLUED_MAX && /[a-z0-9]/i.test(text[start - 1])) start--;
    }
    const end = match.index + found.length;
    const word = text.slice(start, end);
    if (rules.keep.has(word.toLowerCase())) continue;
    const swap = rules.exact.find(rule => rule.pattern.test(word));
    out += text.slice(at, start);
    if (swap && swap.to) out += word === word.toUpperCase() ? swap.to.toUpperCase() : swap.to;
    else {
      out += CF_CLEAN_GONE;
      removed = true;
    }
    at = end;
  }
  if (!at) return text;
  out += text.slice(at);
  return removed ? cfCleanTidy(out, prose) : out;
}
