const { z } = require('zod');
const task = z.object({ id: z.string().max(200), title: z.string().max(1000), dueDate: z.string().datetime(), priority: z.string().max(40) });
const summary = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), timeZone: z.string().max(100), refreshedAt: z.string().datetime(), end: z.string().datetime(),
  progress: z.object({ completed: z.number().int().nonnegative(), total: z.number().int().nonnegative() }),
  counts: z.object({ overdue: z.number().int().nonnegative(), dueToday: z.number().int().nonnegative(), sessions: z.number().int().nonnegative() }),
  overdue: z.array(task).max(20), dueToday: z.array(task).max(20),
  sessions: z.array(z.object({ id: z.string().max(200), title: z.string().max(1000), scheduledFor: z.string().datetime(), durationMin: z.number().int().nonnegative(), subjectName: z.string().max(1000) })).max(20),
});
function createToday({ account, service, connections, suspended, codexState = () => "unchecked" }) {
  let generation = 0;
  function invalidate() { generation++; }
  async function refresh() {
    const current = ++generation;
    if (suspended()) return { state: 'unavailable', error: 'Your Mac is sleeping. Refresh after waking.' };
    try {
      const user = await account();
      const data = summary.parse(await service('/api/desktop/today'));
      const connection = connections.publicSettings(await connections.read(user.id));
      if ((await account()).id !== user.id || current !== generation) return { state: 'unavailable', error: 'Your connection changed. Refresh Today.' };
      return { state: 'ready', user: { name: user.name }, summary: data, provider: connection.provider, configured: connection.provider === 'codex' ? `Codex ${codexState(user.id)} · check in AI Connections` : connection.keySaved ? 'Gemini key saved' : 'Gemini key missing' };
    } catch (error) {
      return { state: error.code === 'SIGNED_OUT' ? 'signed-out' : 'unavailable', error: error.code === 'SIGNED_OUT' ? 'Connect your account in AI Connections.' : 'Today is unavailable. Check your connection and refresh. Previously loaded items are hidden.' };
    }
  }
  return { refresh, invalidate };
}
module.exports = { createToday, summary };
