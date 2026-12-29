// lib/clean-export.js
// Applies the export cleanup's settings to the markdown of one export.
// Loaded by the offscreen writer.
// Globals: CF_CLEAN_DETAILS, CF_CLEAN_HEADING, cfCleanRules, cfCleanDetailsEnd, cfCleanProse, cfCleanDetails,
//          cfCleanMessage, cfCleanExport
// Depends on: lib/clean-words.js, lib/clean-text.js, lib/chat-markdown.js (EXPORT_STAMP_LINE, exportFormatOfText)
// Notes: docs/notes/lib/clean-export.js.md

const CF_CLEAN_DETAILS = /^<details class="cf-(paste|thinking|tool|result|other)">$/;
// The oldest exports have a picture between ## and the name
const CF_CLEAN_HEADING = /^## (?:\S+ )?(Human|Claude)$/;

// The settings (lib/clean-defaults.js cfCleanSettings) compiled for use on many exports
function cfCleanRules(settings) {
  return { ...settings, compiled: cfCleanWordRules(settings) };
}

// The line of the </details> that ends the block opened at start, or -1. A </details> inside a code fence is text.
function cfCleanDetailsEnd(lines, start) {
  const thinking = lines[start].includes('cf-thinking');
  let fence = null;
  for (let i = start + 1; i < lines.length; i++) {
    const mark = thinking ? null : /^(`{3,}|~{3,})/.exec(lines[i]);
    if (fence) {
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !lines[i].slice(mark[1].length).trim()) fence = null;
    } else if (mark) fence = mark[1];
    else if (lines[i] === '</details>') return i;
  }
  return -1;
}

// Text outside code and details. styled: punctuation rules apply. human: a person's own text.
function cfCleanProse(text, rules, human, styled) {
  let out = cfCleanWords(text, rules.compiled, true);
  if (rules.punctuation && styled) out = cfCleanPunctuation(out);
  if (rules.caps && human) out = cfCleanCaps(out, rules.compiled.keep);
  if (rules.repeats && human) out = cfCleanRepeats(out);
  return out === text ? text : out.replace(/\n{3,}/g, '\n\n');
}

// A details block's lines. With tools on, a tool call has its summary only, and a result is left out unless it shows a
// saved image, whose line stays.
function cfCleanDetails(lines, kind, rules, styled) {
  if (rules.tools && (kind === 'tool' || kind === 'result')) {
    const images = kind === 'result' ? lines.filter(line => /^!\[[^\n]*\]\(.+\)$/.test(line)) : [];
    if (kind === 'result' && !images.length) return null;
    return cfCleanWords([lines[0], lines[1], '', ...images, '', '</details>'].join('\n'), rules.compiled, false);
  }
  const text = lines.join('\n');
  if (kind !== 'thinking') return cfCleanWords(text, rules.compiled, false);
  return `${lines[0]}\n${cfCleanProse(lines.slice(1, -1).join('\n'), rules, false, styled)}\n</details>`;
}

// One message's lines after its heading, cleaned block by block. styled: see cfCleanProse.
function cfCleanMessage(lines, rules, human, styled) {
  const out = [];
  let text = [];
  const flush = () => {
    if (text.length) out.push(cfCleanProse(text.join('\n'), rules, human, styled));
    text = [];
  };
  let closed = true;
  for (let i = 0; i < lines.length; i++) {
    const details = closed ? CF_CLEAN_DETAILS.exec(lines[i]) : null;
    if (details) {
      const end = cfCleanDetailsEnd(lines, i);
      closed = end >= 0;
      if (closed) {
        flush();
        const block = cfCleanDetails(lines.slice(i, end + 1), details[1], rules, styled);
        i = end;
        if (block !== null) out.push(block);
        else while (i + 1 < lines.length && !lines[i + 1].trim()) i++;
        continue;
      }
    }
    const fence = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
    if (fence) {
      const close = new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`);
      let end = i + 1;
      while (end < lines.length && !close.test(lines[end])) end++;
      flush();
      out.push(cfCleanWords(lines.slice(i, end + 1).join('\n'), rules.compiled, false));
      i = end;
      continue;
    }
    // The oldest exports hold Claude's thinking and tool calls as one JSON record per line
    if (/^\{"/.test(lines[i])) {
      flush();
      out.push(cfCleanWords(lines[i], rules.compiled, false));
      continue;
    }
    text.push(lines[i]);
  }
  flush();
  return out.join('\n');
}

// The export's markdown cleaned by rules (cfCleanRules). The header keeps its lines, and its title loses the listed words.
// Every message keeps its heading, its date line and its closing ---. Before format 4 a tool's output has no block of its
// own, and Claude's punctuation is left as it is there.
function cfCleanExport(markdown, rules) {
  const lines = String(markdown || '').split('\n');
  const format = exportFormatOfText(markdown) || 0;
  const starts = [];
  let closed = true;
  for (let i = 0; i < lines.length; i++) {
    if (closed && CF_CLEAN_DETAILS.test(lines[i])) {
      const end = cfCleanDetailsEnd(lines, i);
      closed = end >= 0;
      if (closed) i = end;
      continue;
    }
    if (i < 2 || !CF_CLEAN_HEADING.test(lines[i]) || lines[i - 1].trim() || lines[i - 2].trim() !== '---') continue;
    if (format < 2 || EXPORT_STAMP_LINE.test(lines[i + 2] || '')) starts.push(i);
  }
  if (!starts.length) return String(markdown || '');
  const head = lines.slice(0, starts[0]);
  if (/^# /.test(head[0])) head[0] = `# ${cfCleanWords(head[0].slice(2), rules.compiled, false).trim() || 'Untitled'}`;
  const out = [head.join('\n')];
  starts.forEach((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    const human = CF_CLEAN_HEADING.exec(lines[start])[1] === 'Human';
    let last = end;
    while (last > start + 1 && !lines[last - 1].trim()) last--;
    if (lines[last - 1].trim() === '---') last--;
    while (last > start + 1 && !lines[last - 1].trim()) last--;
    let first = start + 1;
    while (first < last && (!lines[first].trim() || (first <= start + 2 && EXPORT_STAMP_LINE.test(lines[first])))) first++;
    const body = cfCleanMessage(lines.slice(first, last), rules, human, human || format >= 4).replace(/^\n+|\s+$/g, '');
    out.push(lines.slice(start, first).concat(body || [], lines.slice(last, end)).join('\n'));
  });
  return out.join('\n');
}
