// lib/view-chat.js
// Reads an exported chat's markdown into its header and messages, and each message into text, files and Claude's steps.
// Loaded by the organizer, the offline library and the chat page files (copied beside them by lib/data-file.js).
// Globals: CF_CHAT_STAMP, CF_CHAT_MONTHS, CF_CHAT_ZONES, CF_CHAT_RESULT_TAGS, cfChatParse, cfChatSplit, cfChatStampTime,
//          cfChatDetailRanges, cfChatItems, cfChatMarker, cfChatDetails, cfChatFences, cfChatToolLine, cfChatResultEnd,
//          cfChatLooksLikeOutput, cfChatResult, cfChatJsonItem, cfChatUnescape, cfChatFormatTime
// Depends on: lib/view-markdown.js (cfMdFenceOpen, cfMdFenceClose, cfMdLinkTail)
// Notes: docs/notes/lib/view-chat.js.md

// A message's date line: "*Dec 19, 2026, 3:55 PM CST*" or "*Nov 4, 2026*"
const CF_CHAT_STAMP = /^\*([A-Z][a-z]{2}) (\d{1,2}), (\d{4})(?:, (\d{1,2}):(\d{2})\s*([AP]M)(?:\s+([^*]+?))?)?\*$/;
const CF_CHAT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Minutes from UTC of the zone names formatStamp writes in the Americas; GMT+n zones are read from the name
const CF_CHAT_ZONES = { UTC: 0, GMT: 0, EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, PST: -480, PDT: -420, AKST: -540, AKDT: -480, HST: -600 };
// Tool output wrapped in these tags runs on past blank lines until the tag closes
const CF_CHAT_RESULT_TAGS = /^<(chat|document|documents|source|search_results|function_results|results?|output)\b/;

// { title, fields: [{ label, value }], format, messages: [{ role, stamp, items }], rest }. format: 0 for the old
// headings with pictures, 1 to 3 for the formats chat-markdown.js wrote, 4 and up from the header's Export format line.
function cfChatParse(markdown) {
  const lines = String(markdown || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const split = cfChatSplit(lines);
  const headEnd = split.starts.length ? split.starts[0] - 2 : Math.min(lines.length, Math.max(0, lines.findIndex(l => l.trim() === '---')));
  let title = '';
  const fields = [];
  for (let i = 0; i < headEnd; i++) {
    const t = /^# (.+)$/.exec(lines[i]);
    if (t && !title) { title = t[1].trim(); continue; }
    const f = /^\*\*([^*]{1,40}):\*\*[ \t]*(.*?)[ \t\\]*$/.exec(lines[i]);
    if (f) fields.push({ label: f[1].trim(), value: f[2] });
  }
  const formatField = fields.find(f => /^export format$/i.test(f.label));
  const format = split.emoji ? 0 : formatField ? (parseInt(formatField.value, 10) || 4) : split.stamped ? (fields.some(f => f.label === 'Files') ? 3 : 2) : 1;
  const messages = split.starts.map((start, k) => {
    const role = /Human$/.test(lines[start]) ? 'human' : 'claude';
    let end = k + 1 < split.starts.length ? split.starts[k + 1] - 2 : lines.length;
    while (end > start + 1 && (!lines[end - 1].trim() || (k + 1 === split.starts.length && lines[end - 1].trim() === '---'))) end--;
    let a = start + 1;
    while (a < end && (!lines[a].trim() || lines[a] === lines[start])) a++;
    let stamp = '';
    if (a < end && CF_CHAT_STAMP.test(lines[a])) { stamp = lines[a].slice(1, -1); a++; }
    const items = cfChatItems(lines, a, end, role, format);
    // The old format has no date lines; its thinking records carry their start time
    if (!stamp) { const timed = items.find(it => it.at); if (timed) stamp = cfChatFormatTime(timed.at); }
    return { role, stamp, items };
  });
  const rest = split.starts.length ? null : lines.slice(headEnd + 1).join('\n').trim();
  return { title, fields, format, messages, rest };
}

// The heading lines that start messages: { starts, stamped, emoji }. With date lines, a heading counts when its date is
// not before the last message's: a chat sample quoted inside a message carries older dates.
function cfChatSplit(lines) {
  const plain = /^## (?:Human|Claude)$/;
  const pictured = /^## (?:\u{1F464} Human|\u{1F916} Claude)$/u;
  const at = (re, i) => re.test(lines[i]) && i >= 2 && !lines[i - 1].trim() && lines[i - 2].trim() === '---';
  let style = null;
  for (let i = 2; i < lines.length && !style; i++) {
    if (at(plain, i)) style = plain;
    else if (at(pictured, i)) style = pictured;
  }
  if (!style) return { starts: [], stamped: false, emoji: false };
  const cands = [];
  for (let i = 2; i < lines.length; i++) if (at(style, i)) cands.push(i);
  const stampOf = (i) => {
    for (let j = i + 1; j < lines.length && j <= i + 4; j++) {
      if (!lines[j].trim() || lines[j] === lines[i]) continue;
      return cfChatStampTime(lines[j]);
    }
    return null;
  };
  const stamped = cands.slice(0, 3).some(c => stampOf(c));
  if (!stamped) return { starts: cands, stamped, emoji: style === pictured };
  const ranges = cfChatDetailRanges(lines);
  const starts = [];
  let last = null;
  let r = 0;
  // In an export with date lines, a heading with none is part of a quoted chat
  for (const c of cands) {
    while (r < ranges.length && ranges[r][1] < c) r++;
    if (r < ranges.length && ranges[r][0] < c) continue;
    const s = stampOf(c);
    if (!s || (last && (s.dateOnly || last.dateOnly ? s.day < last.day : s.minutes < last.minutes))) continue;
    last = s;
    starts.push(c);
  }
  return { starts, stamped, emoji: false };
}

// { minutes, day, dateOnly } of a date line, minutes in UTC when the zone is known
function cfChatStampTime(line) {
  const m = CF_CHAT_STAMP.exec(line);
  if (!m) return null;
  const month = CF_CHAT_MONTHS.indexOf(m[1]);
  if (month < 0) return null;
  const day = Date.UTC(+m[3], month, +m[2]) / 86400000;
  if (m[4] === undefined) return { minutes: day * 1440, day, dateOnly: true };
  const zone = m[7] || '';
  const gmt = /^(?:GMT|UTC)([+-])(\d{1,2})(?::(\d{2}))?$/.exec(zone);
  const offset = gmt ? (gmt[1] === '-' ? -1 : 1) * (+gmt[2] * 60 + +(gmt[3] || 0)) : (CF_CHAT_ZONES[zone] || 0);
  return { minutes: day * 1440 + ((+m[4] % 12) + (m[6] === 'PM' ? 12 : 0)) * 60 + +m[5] - offset, day, dateOnly: false };
}

// [start, end] line pairs of the details blocks of format 4: a heading inside such a block is part of a tool's text
function cfChatDetailRanges(lines) {
  const ranges = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^<details class="cf-(paste|thinking|tool|result|other)">$/.exec(lines[i]);
    if (!open) continue;
    let fence = null;
    for (let j = i + 1; j < lines.length; j++) {
      if (fence) { if (cfMdFenceClose(lines[j], fence)) fence = null; continue; }
      if (open[1] !== 'thinking') fence = cfMdFenceOpen(lines[j]);
      if (!fence && lines[j] === '</details>') { ranges.push([i, j]); i = j; break; }
    }
  }
  return ranges;
}

// A message's lines [a, b) as items: { k: 'text' | 'paste' | 'ref' | 'chip' | 'artifact' | 'thinking' | 'tool' |
// 'result' | 'other' | 'note' | 'budget', ... }. Fenced code is part of its text.
function cfChatItems(lines, a, b, role, format) {
  const items = [];
  let textStart = -1;
  const flush = (end) => {
    if (textStart < 0) return;
    let e = end;
    while (e > textStart && !lines[e - 1].trim()) e--;
    if (e > textStart) items.push({ k: 'text', text: lines.slice(textStart, e).join('\n') });
    textStart = -1;
  };
  let i = a;
  while (i < b) {
    const fence = cfMdFenceOpen(lines[i]);
    if (fence) {
      if (textStart < 0) textStart = i;
      let j = i + 1;
      while (j < b && !cfMdFenceClose(lines[j], fence)) j++;
      i = Math.min(j + 1, b);
      continue;
    }
    const found = cfChatMarker(lines, i, b, role === 'claude', format);
    if (found) {
      flush(i);
      const before = items[items.length - 1];
      if (found.item.note && before && before.k === 'text' && /^\*[^*]/.test(before.text)) before.text = before.text.slice(1);
      items.push(found.item);
      i = found.end;
      continue;
    }
    if (textStart < 0 && lines[i].trim()) textStart = i;
    i++;
  }
  flush(b);
  return items;
}

// The item a marker line starts: { item, end } or null
function cfChatMarker(lines, i, b, claude, format) {
  const line = lines[i];
  const old = format < 4;
  if (line.startsWith('<details')) return cfChatDetails(lines, i, b);
  if (line.startsWith('*')) {
    if (old && line.startsWith('*[Tool: ')) return cfChatToolLine(lines, i, b);
    // The oldest exports write *[Tool Result]* with nothing but [object Object] under it
    if (old && /^\*\[Tool (?:[Rr]esult|error)\]\*$/.test(line)) {
      const error = line === '*[Tool error]*';
      const end = error ? i + 1 : cfChatResultEnd(lines, i, b);
      return { item: cfChatResult(error, lines.slice(i + 1, end)), end };
    }
    let m = /^\*\[(Image|File|Document)(?:: (.*?))?\]\*$/.exec(line);
    if (m) {
      // The note of a removed file is "removed from claude.ai". Exports written before 1.8.0 hold an older text, matched too.
      const parts = /^(.*), ((?:kept|removed|no longer|saved|not)[^,]*)$/.exec(m[2] || '');
      const name = parts ? parts[1] : (m[2] || '');
      const kind = m[1].toLowerCase();
      if (claude && !parts) return { item: { k: 'other', type: m[1], text: name }, end: i + 1 };
      return { item: { k: 'chip', kind, name, note: parts ? parts[2] : 'not saved' }, end: i + 1 };
    }
    m = /^\*\[([a-z][a-z0-9_]*) block\]\*$/.exec(line);
    if (m) return { item: m[1] === 'token_budget' ? { k: 'budget' } : { k: 'other', type: m[1], text: '' }, end: i + 1 };
    m = /^\*(Image|Attachment): (.+)\*$/.exec(line);
    if (m) return { item: { k: 'chip', kind: m[1] === 'Image' ? 'image' : 'file', name: m[2], note: 'not saved', match: true }, end: i + 1 };
  }
  const paste = /^\*?<pasted_content(?:\s[^>]*)?>$/.test(line);
  if (paste) {
    for (let j = i + 1; j < b; j++) {
      if (/^<\/pasted_content\b[^>]*>\*?$/.test(lines[j])) {
        const text = lines.slice(i + 1, j).join('\n');
        // A paste that closes a note of the app, written *...*, leaves the note's opening star on the text before it
        const note = lines[j].endsWith('*') && !line.startsWith('*');
        return { item: { k: 'paste', name: 'Pasted text', size: `${text.length.toLocaleString('en-US')} characters`, text, note }, end: j + 1 };
      }
    }
  }
  const note = claude && /^\*<([a-z][a-z0-9]*(?:[-_][a-z0-9]+)+)[\s>]/.exec(line);
  if (note) {
    for (let j = i; j < b && j < i + 400; j++) {
      if (!lines[j].includes(`</${note[1]}>`)) continue;
      const text = lines.slice(i, j + 1).join('\n').replace(/^\*/, '').replace(/\*$/, '');
      const summary = /<summary>([^<\n]*)<\/summary>/.exec(text);
      return { item: { k: 'note', type: note[1], label: summary ? summary[1] : '', text }, end: j + 1 };
    }
  }
  if (format === 0 && claude && line.startsWith('{"') && line.endsWith('}')) {
    const item = cfChatJsonItem(line);
    if (item) return { item, end: i + 1 };
  }
  // A person's saved image or file, as format 4 writes it on its own line
  const link = !claude && /^(!?)\[([^\]\n]*)\]\(/.exec(line);
  if (link) {
    const tail = cfMdLinkTail(line, link[0].length - 1);
    if (tail && tail.end === line.length && /^[^/]*_files\//i.test(tail.dest)) {
      return { item: { k: 'ref', image: link[1] === '!', label: link[2], dest: tail.dest, line }, end: i + 1 };
    }
  }
  return null;
}

// A <details> block: format 4's paste, thinking, tool, result and other blocks, and the old thinking, tool and artifact
// blocks. { item, end } or null.
function cfChatDetails(lines, i, b) {
  const open = /^<details(?: class="cf-(paste|thinking|tool|result|other)")?>$/.exec(lines[i]);
  const sm = open && i + 1 < b ? /^<summary>(.*)<\/summary>$/.exec(lines[i + 1]) : null;
  if (!sm) return null;
  const cls = open[1] || '';
  const summary = cls ? cfChatUnescape(sm[1]) : sm[1];
  const thinking = cls === 'thinking' || (!cls && summary === 'Thinking');
  let end = -1;
  let first = -1;
  let fence = null;
  for (let j = i + 2; j < b && end < 0; j++) {
    if (cls && !thinking) {
      if (fence) { if (cfMdFenceClose(lines[j], fence)) fence = null; continue; }
      fence = cfMdFenceOpen(lines[j]);
      if (!fence && lines[j] === '</details>') end = j;
    } else if (lines[j] === '</details>') {
      if (first < 0) first = j;
      // An old tool's text ends with its closing fence, and the text itself can hold a </details> line
      if (thinking || /^`{3,}[ \t]*$/.test(lines[j - 1])) end = j;
    }
  }
  if (end < 0) end = first >= 0 ? first : b;
  const body = lines.slice(i + 2, end);
  const next = Math.min(end + 1, b);
  if (thinking) return { item: { k: 'thinking', text: body.join('\n').trim() }, end: next };
  const fenced = cfChatFences(body, !cls);
  if (cls === 'paste') {
    const parts = summary.split(' \u00b7 ');
    const size = parts.length > 1 ? parts.pop() : '';
    return { item: { k: 'paste', name: parts.join(' \u00b7 ') || 'Pasted text', size, text: fenced.fences.length ? fenced.fences[0].text : fenced.rest.join('\n').trim() }, end: next };
  }
  if (cls === 'result') {
    const item = cfChatResult(summary === 'Error', fenced.rest);
    const fencedText = fenced.fences.map(f => f.text).join('\n');
    if (fencedText) item.text = item.text ? `${fencedText}\n\n${item.text}` : fencedText;
    return { item, end: next };
  }
  if (cls === 'other') {
    if (summary === 'token_budget') return { item: { k: 'budget' }, end: next };
    return { item: { k: 'other', type: summary, text: fenced.fences.map(f => f.text).join('\n\n') || fenced.rest.join('\n').trim() }, end: next };
  }
  const art = !cls && /^Artifact: (.*)$/.exec(summary);
  if (art) {
    const f = fenced.fences[0] || { lang: '', text: fenced.rest.join('\n').trim() };
    return { item: { k: 'artifact', title: art[1], lang: f.lang, text: f.text }, end: next };
  }
  const colon = summary.indexOf(': ');
  const bodies = fenced.fences.slice();
  const restText = fenced.rest.join('\n').trim();
  if (restText) bodies.push({ lang: '', text: restText });
  return { item: { k: 'tool', name: colon > 0 ? summary.slice(0, colon) : summary, detail: colon > 0 ? summary.slice(colon + 2) : '', bodies }, end: next };
}

// The fenced parts of a details body and its other lines. whole: an old body is 1 fence from its first fence line to
// its last, and the text inside can hold fence lines of its own.
function cfChatFences(body, whole) {
  const fences = [];
  const rest = [];
  if (whole) {
    const f1 = body.findIndex(l => cfMdFenceOpen(l));
    let f2 = -1;
    for (let k = body.length - 1; k > f1 && f1 >= 0; k--) if (/^ {0,3}(`{3,}|~{3,})[ \t]*$/.test(body[k])) { f2 = k; break; }
    if (f1 >= 0) {
      fences.push({ lang: cfMdFenceOpen(body[f1]).lang, text: body.slice(f1 + 1, f2 > f1 ? f2 : body.length).join('\n') });
      body.slice(0, f1).concat(f2 > f1 ? body.slice(f2 + 1) : []).forEach(l => { if (l.trim()) rest.push(l); });
      return { fences, rest };
    }
  }
  for (let k = 0; k < body.length; k++) {
    const f = cfMdFenceOpen(body[k]);
    if (!f) { if (body[k].trim() || rest.length) rest.push(body[k]); continue; }
    let j = k + 1;
    while (j < body.length && !cfMdFenceClose(body[j], f)) j++;
    fences.push({ lang: f.lang, text: body.slice(k + 1, j).join('\n') });
    k = j;
  }
  while (rest.length && !rest[rest.length - 1].trim()) rest.pop();
  return { fences, rest };
}

// *[Tool: NAME "DETAIL"]* or *[Tool: NAME]*. The detail is a command's first 200 characters and can hold line breaks.
function cfChatToolLine(lines, i, b) {
  const re = /^\*\[Tool: ([^"\]\n]+?)(?: "([\s\S]*)")?\]\*$/;
  let text = lines[i];
  for (let j = i; j < b; j++) {
    if (j > i) text += '\n' + lines[j];
    if (text.length > 900) break;
    if (j > i && !lines[j].endsWith('"]*')) continue;
    const m = re.exec(text);
    if (m) return { item: { k: 'tool', name: m[1].trim(), detail: m[2] || '', bodies: [] }, end: j + 1 };
    if (j === i && !/^\*\[Tool: [^"\]\n]+? "/.test(text)) break;
  }
  return null;
}

// The line after an old tool result: its text runs on past blank lines through paragraphs that read as program output,
// and through the last <chat> or <document> tag before the next step when it opens such a tag. Prose ends it.
function cfChatResultEnd(lines, i, b) {
  const step = s => /^(?:\*\[|\*<|<details|\{")/.test(s);
  let j = i + 1;
  while (j < b && lines[j].trim()) j++;
  let lastTag = -1;
  if (lines.slice(i + 1, j).some(s => CF_CHAT_RESULT_TAGS.test(s))) {
    for (let x = j; x < b && !step(lines[x]); x++) {
      if (CF_CHAT_RESULT_TAGS.test(lines[x]) || /<\/(?:chat|documents?|source|search_results|function_results|results?|output)>/.test(lines[x])) lastTag = x;
    }
  }
  for (;;) {
    let k = j;
    while (k < b && !lines[k].trim()) k++;
    if (k >= b || step(lines[k])) return j;
    let e = k;
    while (e < b && lines[e].trim()) e++;
    if (k > lastTag && !cfChatLooksLikeOutput(lines, k, e)) return j;
    j = e;
  }
}

// A paragraph that reads as program output or code, not as Claude's own words: indented lines, code lines, file
// listings, paths and hashes, console tables and the closing lines tools print
function cfChatLooksLikeOutput(lines, k, e) {
  const first = lines[k];
  if (/^[ \t]/.test(first)) return true;
  if (/^(?:[{}\]<>/$@=;\\%&]|\[(?![^\]]*\]\()|\d+[\t:]|\d{4}-\d{2}-\d{2}|#!|\.\.\.|--[\s>]|(?:ERROR|WARNING|Traceback|FAIL|PASS|fatal)\b)/.test(first)) return true;
  if (/^[^\s]*\/[^\s]*:$/.test(first)) return true;
  // A line reads as output when it is code, a word or path alone, indented, or holds a path or a hash
  let output = 0;
  const total = e - k;
  // 2 lines starting with # in 1 paragraph are comments of a script or config file, not headings
  const comments = lines.slice(k, e).filter(l => /^#\s/.test(l)).length >= 2;
  for (let x = k; x < e; x++) {
    const raw = lines[x];
    const s = raw.trim();
    if (/^(?:Shell cwd was reset to |Exit code:? -?\d|Tab Context:$|- ref_\d+: |Note: (?:Console|Network) tracking starts |At line:\d+ char:\d+|\+ ~{3,}|\+ (?:CategoryInfo|FullyQualifiedErrorId) +:|diff --git |@@ -\d)|^\S{0,2}\s?(?:Process (?:completed|exited|started|running)\b|Output:$)/.test(s)) return true;
    if (/^-{2,}(?:\s+-{2,})+$/.test(s)) return true;
    const code = /[;{}([]$|=>$|\):$|^(?:\/\/|\/\*)/.test(s) || / (?:={1,3}|!==?|&&|\|\|) /.test(s) ||
      /^(?:def|class|elif|else|try|except|finally|function|return|import|from|const|let|var|public|private|namespace|use|echo|require_once|include)\b/.test(s) ||
      /(?:^|\s)(?:\/[\w.@-]+){2,}|\w\\[\w.-]+\\|\b[0-9a-f]{32,}\b/.test(s);
    // A short word alone, as "Done.", is Claude's
    const bare = !/\s/.test(s) && (total > 1 || s.length >= 12 || /[^A-Za-z.!?,']/.test(s));
    // A quoted export's header lines, headings and date lines; grep's numbered lines; columns of counts; diff lines
    const quoted = /^\*\*[A-Z][A-Za-z ]{1,30}:\*\* |^## (?:\S+ )?(?:Human|Claude)$|^\d+[:-]\S|^[\w./-]+:\d+[:-]|^\d+\s+\d+\s/.test(s) ||
      CF_CHAT_STAMP.test(s) || /^[+-] {2,}\S/.test(raw);
    // Lines of a few words with no end punctuation, as a config file has them
    const terse = total > 1 && s.split(/\s+/).length <= 4 && !/[.!?:,;)]$/.test(s) && !/^(?:[-*+]|\d+[.)])\s/.test(s);
    if (code || bare || quoted || terse || (comments && /^#\s/.test(s)) || (/^\s/.test(raw) && !/^\s+(?:[-+]|\d+[.)])\s/.test(raw))) output++;
  }
  return output / total >= 0.6;
}

// An old result's lines, or a format 4 result's lines outside its text fence: web links, images and the text
function cfChatResult(error, body) {
  const links = [];
  const images = [];
  const chips = [];
  const text = [];
  for (const line of body) {
    const link = /^- \[(.*)\]\((https?:\/\/[^\s)]+)\)$/.exec(line);
    if (link) { links.push({ title: link[1], url: link[2] }); continue; }
    const img = /^!\[([^\]\n]*)\]\(/.exec(line);
    const tail = img ? cfMdLinkTail(line, img[0].length - 1) : null;
    if (tail && tail.end === line.length) { images.push({ alt: img[1], dest: tail.dest }); continue; }
    const chip = /^\*\[(Image|File): (.*), ((?:kept|removed|no longer|saved|not)[^,]*)\]\*$/.exec(line);
    if (chip) { chips.push({ kind: chip[1].toLowerCase(), name: chip[2], note: chip[3] }); continue; }
    if (line === '*[Image]*') { chips.push({ kind: 'image', name: '', note: 'not saved' }); continue; }
    if (/^(?:\[object Object\],?)+$/.test(line)) continue;
    text.push(line);
  }
  while (text.length && !text[text.length - 1].trim()) text.pop();
  while (text.length && !text[0].trim()) text.shift();
  return { k: 'result', error, text: text.join('\n'), links, images, chips };
}

// A line of the old format's JSON records: thinking, token budget and other blocks
function cfChatJsonItem(line) {
  let obj = null;
  try { obj = JSON.parse(line); } catch (e) { return null; }
  if (!obj || typeof obj !== 'object' || typeof obj.type !== 'string') return null;
  if (!('start_timestamp' in obj) && !['thinking', 'token_budget', 'flag'].includes(obj.type)) return null;
  if (obj.type === 'thinking') return { k: 'thinking', text: String(obj.thinking || ''), at: obj.start_timestamp || null };
  if (obj.type === 'token_budget') return { k: 'budget', at: obj.start_timestamp || null };
  return { k: 'other', type: obj.type, text: JSON.stringify(obj, null, 2), at: obj.start_timestamp || null };
}

// Format 4 escapes the summary text of its details blocks
function cfChatUnescape(text) {
  return String(text).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

// An ISO time in the reader's time zone, as the export's date lines read: "Feb 9, 2026, 12:55 PM CST"
function cfChatFormatTime(value) {
  const when = new Date(value);
  if (!Number.isFinite(when.getTime())) return '';
  return when.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
}
