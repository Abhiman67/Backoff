const { z } = require('zod');
const geminiEvent = z.object({ candidates: z.array(z.object({ finishReason: z.string().optional(), content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })) }).optional() })).optional() });
function candidateText(value) {
  const candidate = geminiEvent.parse(value).candidates?.[0];
  return { text: candidate?.content?.parts.filter(part => !part.thought).map(part => part.text || '').join('') || '', finishReason: candidate?.finishReason };
}
async function readGeminiStream(response, onText) {
  if (!response.body) throw new Error('Gemini returned no response stream.');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = '', reply = '', complete = false;
  const frame = value => {
    const data = value.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
    if (!data) return;
    const event = candidateText(JSON.parse(data));
    if (event.text) {
      if (reply.length + event.text.length > 24000) throw new Error('The response exceeded the chat limit. Ask a shorter question.');
      reply += event.text; onText(event.text);
    }
    if (event.finishReason) {
      if (!['STOP', 'MAX_TOKENS'].includes(event.finishReason)) throw new Error('Gemini stopped without a usable response. Try a different prompt.');
      complete = true;
    }
  };
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      // Normalize only after complete CRLF pairs arrive; keep partial delimiters buffered.
      buffer = buffer.replace(/\r\n/g, '\n');
      let separator;
      while ((separator = buffer.indexOf('\n\n')) !== -1) { frame(buffer.slice(0, separator)); buffer = buffer.slice(separator + 2); }
      if (buffer.length > 200000) throw new Error('Gemini returned an oversized stream event.');
    }
    buffer += decoder.decode();
    if (buffer.trim()) frame(buffer);
    if (!complete || !reply.trim()) throw new Error('The Gemini response was interrupted. Retry explicitly.');
    return reply;
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
function codexEventReader(onText = () => {}) {
  let buffer = '', reply = '', complete = false, failed = false;
  const seen = new Map();
  const line = value => {
    if (!value.trim()) return;
    const event = z.object({ type: z.string(), item: z.object({ id: z.string().optional(), type: z.string(), text: z.string().optional() }).optional() }).parse(JSON.parse(value));
    if (['turn.failed', 'error'].includes(event.type)) failed = true;
    if (event.type === 'turn.completed') complete = true;
    if (['item.updated', 'item.completed'].includes(event.type) && event.item?.type === 'agent_message' && event.item.text) {
      const id = event.item.id || 'assistant', previous = seen.get(id) || '', text = event.item.text;
      if (!text.startsWith(previous)) throw new Error('Codex rewrote a streamed message.');
      const delta = text.slice(previous.length);
      if (reply.length + delta.length > 24000) throw new Error('Codex response exceeded the chat limit.');
      seen.set(id, text); reply += delta; if (delta) onText(delta);
    }
  };
  return {
    push(chunk) {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\n')) !== -1) { line(buffer.slice(0, end)); buffer = buffer.slice(end + 1); }
      if (buffer.length > 200000) throw new Error('Codex returned an oversized event.');
    },
    finish() { if (buffer.trim()) line(buffer); if (!complete || failed || !reply.trim()) throw new Error('Codex did not return a completed response. Retry explicitly.'); return reply; },
  };
}
module.exports = { candidateText, readGeminiStream, codexEventReader };
