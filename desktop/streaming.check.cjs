const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readGeminiStream, codexEventReader } = require('./streaming.cjs');
function response(text) {
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({ start(controller) { for (let i = 0; i < bytes.length; i += 3) controller.enqueue(bytes.slice(i, i + 3)); controller.close(); } }));
}
test('Gemini text streams across byte and frame boundaries and requires a terminal event', async () => {
  const frames = [
    { candidates: [{ content: { parts: [{ text: 'Recall λ ' }] } }] },
    { candidates: [{ content: { parts: [{ text: 'first.' }] }, finishReason: 'STOP' }] },
  ].map(value => `data: ${JSON.stringify(value)}\r\n\r\n`).join('');
  const deltas = [];
  assert.equal(await readGeminiStream(response(frames), text => deltas.push(text)), 'Recall λ first.');
  assert.deepEqual(deltas, ['Recall λ ', 'first.']);
  await assert.rejects(readGeminiStream(response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Partial' }] } }] })}\n\n`), () => {}), /interrupted/);
});
test('Codex emits only new assistant text and rejects a partial or failed turn', () => {
  const deltas = [], events = codexEventReader(text => deltas.push(text));
  const body = [
    { type: 'item.updated', item: { id: 'a', type: 'agent_message', text: 'Start' } },
    { type: 'item.completed', item: { id: 'a', type: 'agent_message', text: 'Start here.' } },
    { type: 'turn.completed' },
  ].map(value => JSON.stringify(value)).join('\n');
  for (let i = 0; i < body.length; i += 5) events.push(body.slice(i, i + 5));
  assert.equal(events.finish(), 'Start here.'); assert.deepEqual(deltas, ['Start', ' here.']);
  const partial = codexEventReader(); partial.push(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Partial' } }));
  assert.throws(() => partial.finish(), /completed response/);
});
