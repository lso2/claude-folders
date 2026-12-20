// lib/cowork-markdown.js
// Converts the event log of a Cowork session or a Claude Code session into the markdown export format.
// Loaded by the content scripts and the offscreen writer.
// Globals: COWORK_MESSAGE_TOOL, coworkBlocks, coworkBlocksText, coworkIsPrompt,
//          coworkPromptMessage, coworkEventsToMessages, coworkToMarkdown
// Depends on: lib/chat-markdown.js (messagesToMarkdown, formatStamp, EXPORT_FORMAT_LINE), lib/chat-blocks.js (mdBlockToText),
//             lib/file-refs.js (cfDataKey), lib/cowork-api.js (sessionPageUrl, isCodeSession)
// Notes: docs/notes/lib/cowork-markdown.js.md

// Claude's messages to the person in a Cowork session are calls to this tool
const COWORK_MESSAGE_TOOL = 'SendUserMessage';

function coworkBlocks(message) {
  const content = message && message.content;
  if (Array.isArray(content)) return content.filter(Boolean);
  return content ? [{ type: 'text', text: String(content) }] : [];
}

function coworkBlocksText(blocks) {
  return blocks.filter(b => b.type === 'text').map(b => b.text || '').join('\n');
}

// A person's message comes from the client. Context the app adds by itself is flagged
// isSynthetic or shouldQuery false, or opens with a system-reminder tag.
function coworkIsPrompt(event, blocks) {
  const payload = event.payload || {};
  if (event.source !== 'client') return false;
  if (payload.isSynthetic || payload.shouldQuery === false) return false;
  return !/^\s*<system-reminder>/.test(coworkBlocksText(blocks));
}

// Named attachments stand in for the image blocks that carry the same pictures, matched in order. An attached image
// without a file_uuid is saved from its block, by the block's data_key (lib/chat-files.js cfCoworkFileItems pairs
// them the same way). at is the event's created_at.
function coworkPromptMessage(payload, blocks, at) {
  const images = blocks.filter(b => b.type === 'image' && b.source && b.source.type === 'base64' && typeof b.source.data === 'string');
  let imageAt = 0;
  const files = (payload.file_attachments || []).filter(Boolean).map(f => {
    const image = f.is_image ? images[imageAt++] : null;
    return {
      file_name: f.file_name || 'file',
      file_kind: f.is_image ? 'image' : 'blob',
      file_uuid: f.file_uuid || null,
      data_key: image ? cfDataKey(image.source.data) : null
    };
  });
  // Pictures with no attachment of their own stay before the text, as the page shows them
  const content = files.length ? images.slice(imageAt).concat(blocks.filter(b => b.type !== 'image')) : blocks;
  return { sender: 'human', content, files, created_at: at || null };
}

// Claude's turn collects its streamed blocks, the results of its tool calls and any
// interruption note until the person's next message. The turn's time is its first event's created_at.
function coworkEventsToMessages(events) {
  const ordered = (events || []).slice().sort((a, b) => Number(a.sequence_num) - Number(b.sequence_num));
  const messages = [];
  const messageToolIds = new Set();
  let reply = null;
  const replyBlocks = (at) => {
    if (!reply) {
      reply = { sender: 'assistant', content: [], created_at: at || null };
      messages.push(reply);
    }
    return reply.content;
  };

  for (const event of ordered) {
    const payload = event.payload || {};
    // A subagent's turns stay out; its result in the main turn carries the outcome
    if (payload.parent_tool_use_id) continue;
    const blocks = coworkBlocks(payload.message);

    if (event.event_type === 'assistant') {
      for (const block of blocks) {
        if (block.type === 'tool_use' && block.name === COWORK_MESSAGE_TOOL && block.input && block.input.message) {
          messageToolIds.add(block.id);
          replyBlocks(event.created_at).push({ type: 'text', text: String(block.input.message) });
        } else {
          replyBlocks(event.created_at).push(block);
        }
      }
      continue;
    }
    if (event.event_type !== 'user') continue;

    const results = blocks.filter(b => b.type === 'tool_result');
    if (results.length) {
      const shown = results.filter(b => !messageToolIds.has(b.tool_use_id));
      if (shown.length) replyBlocks(event.created_at).push(...shown);
      continue;
    }
    if (coworkIsPrompt(event, blocks)) {
      reply = null;
      messages.push(coworkPromptMessage(payload, blocks, event.created_at));
      continue;
    }
    // The worker's own user events are notes such as [Request interrupted by user]
    const note = coworkBlocksText(blocks).trim();
    if (event.source === 'worker' && !payload.isSynthetic && note) {
      replyBlocks(event.created_at).push({ type: 'text', text: `*${note}*` });
    }
  }
  return messages.filter(m => m.content.some(b => mdBlockToText(b)) || (m.files && m.files.length));
}

// session: { id, title, tags }. The tags pick the session's page address.
function coworkToMarkdown(session, events) {
  const id = (session && session.id) || '';
  const untitled = isCodeSession(session) ? 'Untitled Claude Code session' : 'Untitled Cowork session';
  let md = `# ${(session && session.title) || untitled}\n\n`;
  md += `**Exported:** ${formatStamp(new Date().toISOString())}  \n`;
  md += `**URL:** ${sessionPageUrl({ id, tags: session && session.tags })}  \n`;
  md += `**Session ID:** ${id}  \n`;
  md += `${EXPORT_FORMAT_LINE}\n\n---\n\n`;
  return md + messagesToMarkdown(coworkEventsToMessages(events));
}
