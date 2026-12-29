// lib/clean-text.js
// Tidies the style of a person's text for the export cleanup: repeated punctuation, all caps and repeated lines.
// Loaded by the offscreen writer.
// Globals: CF_CLEAN_CAPS_SHARE, CF_CLEAN_SENTENCE_LETTERS, CF_CLEAN_LINE_MIN, CF_CLEAN_AS_IS, cfCleanPunctuation,
//          cfCleanIsCaps, cfCleanLowerWord, cfCleanSentence, cfCleanCaps, cfCleanRepeats
// Notes: docs/notes/lib/clean-text.js.md

// A text counts as all caps when more than this share of its letters are capitals
const CF_CLEAN_CAPS_SHARE = 0.7;
// One sentence in a text of mixed case is converted from this many letters on
const CF_CLEAN_SENTENCE_LETTERS = 8;
// A line is compared with the one before it from this many characters on
const CF_CLEAN_LINE_MIN = 8;
// Inline code, link targets and web addresses keep their characters
const CF_CLEAN_AS_IS = /(`[^`\n]+`|\]\([^)\s]*\)|https?:\/\/[^\s)"'<>]+)/;

// A run of ! and ? becomes one mark, ? when the run has one. Two marks count as a run only at a word's end, as in "no!!":
// code has !! and ?? between other characters. The digits typed inside a run, as in "!!!!11", go with it.
function cfCleanPunctuation(text) {
  return text.split(CF_CLEAN_AS_IS).map((part, i) => (i % 2 ? part : part
    .replace(/[!?]{3,}(?:1+[!?]*(?![0-9]))?|(?<=[\p{L}\p{N}'")*])[!?]{2}(?=\s|$)/gu, run => (run.includes('?') ? '?' : '!'))
    .replace(/\.{4,}/g, '...')
    .replace(/,{3,}/g, ','))).join('');
}

function cfCleanIsCaps(text, min) {
  const letters = (text.match(/\p{L}/gu) || []).length;
  return letters >= min && (text.match(/\p{Lu}/gu) || []).length / letters > CF_CLEAN_CAPS_SHARE;
}

// One word in small letters. A word on the keep list is written as the list has it, and a word with code or path
// characters stays as it is.
function cfCleanLowerWord(word, keep) {
  const core = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!core || word.includes('`') || /[_/\\\d=<>{}$@#]|\p{L}\.\p{L}|::|->/u.test(core)) return word;
  const owner = /^(.+)(['\u2019]s)$/i.exec(core);
  const kept = keep.get(core.toLowerCase()) || (owner && keep.has(owner[1].toLowerCase()) ? keep.get(owner[1].toLowerCase()) + owner[2].toLowerCase() : null);
  const lower = kept || core.toLowerCase().replace(/^i(?=$|['\u2019])/, 'I').replace(/([.!?])(\p{L})/gu, (all, mark, c) => mark + c.toUpperCase());
  return word.replace(core, () => lower);
}

// The first word starts with a capital unless the keep list or its characters decide its form
function cfCleanSentence(sentence, keep) {
  let first = true;
  return sentence.replace(/`[^`\n]+`|\S+/g, word => {
    const lower = cfCleanLowerWord(word, keep);
    if (!first || !/[\p{L}\p{N}]/u.test(word)) return lower;
    first = false;
    if (lower === word) return word;
    const core = lower.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    return keep.get(core.toLowerCase()) === core ? lower : lower.replace(/\p{L}/u, c => c.toUpperCase());
  });
}

// A text all in caps is converted whole. In any other text, each sentence of 2 or more words in caps is converted.
function cfCleanCaps(text, keep) {
  const whole = cfCleanIsCaps(text, 2);
  if (!whole && !/\p{Lu}{2}/u.test(text)) return text;
  return text.split('\n').map(line => line.split(/((?<=[.!?])\s+|(?<=\p{L}{2}[.!?]+)(?=\p{L}{2}))/u).map(part => {
    const convert = whole ? cfCleanIsCaps(part, 1) : cfCleanIsCaps(part, CF_CLEAN_SENTENCE_LETTERS) && /\p{L}{2,}\s+\p{L}/u.test(part);
    return convert ? cfCleanSentence(part, keep) : part;
  }).join('')).join('\n');
}

// A line equal to the text line before it, in any case, is left out
function cfCleanRepeats(text) {
  const out = [];
  let last = null;
  for (const line of text.split('\n')) {
    const plain = line.trim().toLowerCase();
    if (plain.length >= CF_CLEAN_LINE_MIN && plain === last && /\p{L}{2}/u.test(plain)) {
      while (out.length && !out[out.length - 1].trim()) out.pop();
      continue;
    }
    if (plain) last = plain;
    out.push(line);
  }
  return out.join('\n');
}
