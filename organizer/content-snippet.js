// organizer/content-snippet.js
// Builds a search result's snippet as plain text from the messages of its export file, with the search's parts marked.
// Shared with the offline library.
// Globals: CF_SNIPPET_SIDE, CF_SNIPPET_WINDOW, CF_SNIPPET_LINE_MAX, CF_SNIPPET_SPEAKER, CF_SNIPPET_MARK, CF_SNIPPET_ANCHOR,
//          CF_SNIPPET_SIGNS, CF_SNIPPET_SIGN, CF_SNIPPET_JSON_VALUE, CF_SNIPPET_JSON_ESCAPES, contentExportBody, contentJsonText,
//          contentPlainText, contentFindPart, contentPartPlaces, contentMarkPlaces, contentMarkHtml, contentFirstMessageAt,
//          contentMessageAround, contentLineStart, contentLineEnd, contentSnippetHtml
// Depends on: lib/search-words.js (cfSearchFold, cfSearchPartRe), lib/html-escape.js (esc), lib/chat-markdown.js (the export's
//             layout: the header, ---, then "## Human" and "## Claude" messages, each with its time in italics)
// Notes: docs/notes/organizer/content-snippet.js.md

// Plain text characters on each side of the match, and markdown characters read on each side before the marks are taken out
const CF_SNIPPET_SIDE = 90;
const CF_SNIPPET_WINDOW = 600;
// The markdown read extends to the start and the end of the line when they are within this many characters
const CF_SNIPPET_LINE_MAX = 20000;
// A message's heading line in an export
const CF_SNIPPET_SPEAKER = /^## (Human|Claude)[ \t]*$/gm;
// Private use characters put around each place of a part before the markdown marks are taken out, and found again after.
// The anchor is the place the snippet is centered on.
const CF_SNIPPET_MARK = ['\uE000', '\uE001'];
const CF_SNIPPET_ANCHOR = ['\uE002', '\uE003'];
const CF_SNIPPET_SIGNS = /[\uE000-\uE003]/g;
const CF_SNIPPET_SIGN = /[\uE000-\uE003]/;
// A JSON string value after its quoted key and colon
const CF_SNIPPET_JSON_VALUE = /("[ \t]*:[ \t]*)"((?:[^"\\\n]|\\.)*)"/g;
const CF_SNIPPET_JSON_ESCAPES = { n: '\n', r: '\n', t: ' ', b: '', f: '', '"': '"', '\\': '\\', '/': '/' };

// The messages of an export: the text after the header's --- line. An export with no such line is used whole.
function contentExportBody(markdown) {
  const text = String(markdown || '');
  const line = /\n---[ \t]*\n/.exec(text);
  return line ? text.slice(line.index + line[0].length) : text;
}

// The escapes in JSON string values read as their characters: \n as a line break, \\ as \, \u00e9 as the letter e
// with an acute accent. A value counts when it is after a quoted key and a colon. Backslashes outside JSON values are
// shown as written, as in Windows paths.
function contentJsonText(text) {
  return text.replace(CF_SNIPPET_JSON_VALUE, (all, key, value) => `${key}"${value.replace(/\\(u[0-9a-fA-F]{4}|[nrtbf"\\/])/g,
    (escape, code) => (code.length > 1 ? String.fromCharCode(parseInt(code.slice(1), 16)) : CF_SNIPPET_JSON_ESCAPES[code]))}"`);
}

// The JSON escapes read, the markdown marks, the message headings, the message times and the --- lines taken out, and the
// text as one line. A link's address is shown when a part is in it.
function contentPlainText(markdown) {
  return contentJsonText(String(markdown || ''))
    .replace(/^## (Human|Claude)[ \t]*$/gm, ' ')
    .replace(/^\*[A-Z][a-z]{2} \d{1,2}, \d{4}[^*\n]*\*[ \t]*$/gm, ' ')
    .replace(/^[ \t]*(-{3,}|\*{3,}|_{3,})[ \t]*$/gm, ' ')
    .replace(/^[ \t]*(```|~~~).*$/gm, ' ')
    .replace(/!\[([^\]]*)\]\(([^)]*)\)/g, (all, alt, url) => (CF_SNIPPET_SIGN.test(url) ? `${alt} (${url})` : alt))
    .replace(/\[([^\]]+)\]\(([^)\s]*)\)/g, (all, label, url) => (CF_SNIPPET_SIGN.test(url) ? `${label} (${url})` : label))
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*>[ \t]?/gm, '')
    .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, '')
    .replace(/(\*\*|__)(?=\S)([^\n]*?\S)\1/g, '$2')
    .replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/g, '$1$2')
    .replace(/(^|[^\w_])_(?=\S)([^_\n]*?\S)_(?![\w_])/g, '$1$2')
    .replace(/`+([^`\n]+)`+/g, '$1')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// { index, length } of the first place of a part in folded text (lib/search-words.js cfSearchFold) at from or after it,
// or null. A part with spaces matches any run of whitespace between its words.
function contentFindPart(folded, part, from) {
  const re = cfSearchPartRe(part, 'g');
  re.lastIndex = from;
  const found = re.exec(folded);
  return found ? { index: found.index, length: found[0].length } : null;
}

// The places of every part in folded text from start to end, as [from, to] pairs in order, with overlapping places joined
function contentPartPlaces(folded, parts, start, end) {
  const text = folded.slice(0, end);
  const places = [];
  parts.forEach(part => {
    const re = cfSearchPartRe(part, 'g');
    re.lastIndex = start;
    for (let found = re.exec(text); found; found = re.exec(text)) places.push([found.index, found.index + found[0].length]);
  });
  places.sort((a, b) => a[0] - b[0]);
  return places.reduce((joined, place) => {
    const last = joined[joined.length - 1];
    if (last && place[0] <= last[1]) last[1] = Math.max(last[1], place[1]);
    else joined.push(place);
    return joined;
  }, []);
}

// text, from offset in the export's messages, with each place between the CF_SNIPPET_MARK characters and the place
// holding anchorAt between the CF_SNIPPET_ANCHOR ones. Private use characters already in the text are shown as U+FFFD.
function contentMarkPlaces(text, places, offset, anchorAt) {
  const clean = text.replace(CF_SNIPPET_SIGNS, '\uFFFD');
  let out = '';
  let last = 0;
  places.forEach(([from, to]) => {
    const signs = from <= anchorAt && anchorAt < to ? CF_SNIPPET_ANCHOR : CF_SNIPPET_MARK;
    out += clean.slice(last, from - offset) + signs[0] + clean.slice(from - offset, to - offset) + signs[1];
    last = to - offset;
  });
  return out + clean.slice(last);
}

// plain from start to stop as HTML, each marked place as a <mark> element. A place marked before start is open from start.
function contentMarkHtml(plain, start, stop) {
  const opens = sign => sign === CF_SNIPPET_MARK[0] || sign === CF_SNIPPET_ANCHOR[0];
  let open = false;
  for (const sign of plain.slice(0, start).matchAll(CF_SNIPPET_SIGNS)) open = opens(sign[0]);
  let html = open ? '<mark>' : '';
  let last = start;
  for (const sign of plain.slice(start, stop).matchAll(CF_SNIPPET_SIGNS)) {
    const at = start + sign.index;
    html += esc(plain.slice(last, at));
    if (opens(sign[0]) !== open) html += open ? '</mark>' : '<mark>';
    open = opens(sign[0]);
    last = at + 1;
  }
  html += esc(plain.slice(last, stop));
  return open ? `${html}</mark>` : html;
}

// The place of the first message's heading, or 0 for an export with no message heading
function contentFirstMessageAt(body) {
  CF_SNIPPET_SPEAKER.lastIndex = 0;
  const heading = CF_SNIPPET_SPEAKER.exec(body);
  return heading ? heading.index : 0;
}

// The message holding position at: { speaker, start, end } in body, from its heading to the next message's heading
function contentMessageAround(body, at) {
  let speaker = '';
  let start = 0;
  let end = body.length;
  CF_SNIPPET_SPEAKER.lastIndex = 0;
  for (let m = CF_SNIPPET_SPEAKER.exec(body); m; m = CF_SNIPPET_SPEAKER.exec(body)) {
    if (m.index > at) {
      end = m.index;
      break;
    }
    speaker = m[1];
    start = m.index + m[0].length;
  }
  return { speaker, start, end };
}

// The start of the line holding at, not before min, when it is within CF_SNIPPET_LINE_MAX characters of at, else at
function contentLineStart(body, at, min) {
  if (at <= min) return min;
  const line = Math.max(min, body.lastIndexOf('\n', at) + 1);
  return at - line <= CF_SNIPPET_LINE_MAX ? line : at;
}

// The end of the line holding at, not after max, when it is within CF_SNIPPET_LINE_MAX characters of at, else at
function contentLineEnd(body, at, max) {
  if (at >= max) return max;
  const line = body.indexOf('\n', at);
  const end = line < 0 ? max : Math.min(line, max);
  return end - at <= CF_SNIPPET_LINE_MAX ? end : at;
}

// The text around the first place in the messages of the first part found there, with the message's speaker first
// and every part marked. A chat found by its title or the export's header shows the opening of its first message.
function contentSnippetHtml(markdown, parts) {
  const body = contentExportBody(markdown);
  const folded = cfSearchFold(body);
  let found = null;
  for (const part of parts) {
    found = contentFindPart(folded, part, 0);
    if (found) break;
  }
  const at = found ? found.index : contentFirstMessageAt(body);
  const message = contentMessageAround(body, at);
  const from = contentLineStart(body, Math.max(message.start, at - CF_SNIPPET_WINDOW), message.start);
  const to = contentLineEnd(body, Math.min(message.end, at + (found ? found.length : 0) + CF_SNIPPET_WINDOW), message.end);
  const places = found ? contentPartPlaces(folded, parts, from, to) : [];
  const plain = contentPlainText(contentMarkPlaces(body.slice(from, to), places, from, at));
  const speaker = message.speaker ? `<span class="content-search-speaker">${esc(message.speaker)}:</span> ` : '';
  const signs = plain.includes(CF_SNIPPET_ANCHOR[0]) ? CF_SNIPPET_ANCHOR : CF_SNIPPET_MARK;
  const a = plain.indexOf(signs[0]);
  if (a < 0) {
    const text = plain.replace(CF_SNIPPET_SIGNS, '');
    const cut = text.length > CF_SNIPPET_SIDE * 2 ? text.slice(0, CF_SNIPPET_SIDE * 2).replace(/\s+\S*$/, '') + '\u2026' : text;
    return text ? speaker + esc(cut) : '';
  }
  const close = plain.indexOf(signs[1], a);
  const end = (close < 0 ? a : close) + 1;
  // About CF_SNIPPET_SIDE characters on each side, cut at the spaces between words
  let start = Math.max(0, a - CF_SNIPPET_SIDE);
  if (start > 0) {
    const space = plain.slice(start, a).search(/\s/);
    if (space >= 0) start += space + 1;
  }
  let stop = Math.min(plain.length, end + CF_SNIPPET_SIDE);
  if (stop < plain.length) {
    const space = plain.slice(end, stop).lastIndexOf(' ');
    if (space > 0) stop = end + space;
  }
  return `${speaker}${start > 0 ? '\u2026' : ''}${contentMarkHtml(plain, start, stop)}${stop < plain.length ? '\u2026' : ''}`;
}
