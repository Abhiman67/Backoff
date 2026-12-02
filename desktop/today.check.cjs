const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createToday } = require('./today.cjs');
const summary = { date: '2026-11-27', timeZone: 'Asia/Kolkata', refreshedAt: '2026-11-27T12:00:00Z', start: '2026-11-26T18:30:00Z', end: '2026-11-27T18:30:00Z', overdue: [], dueToday: [{ id: 'task-1', title: 'Read chapter', dueDate: '2026-11-27T12:00:00Z', priority: 'medium', externalUrl: 'https://classroom.google.com/example', subjectName: 'Physics', projectName: null }], sessions: [], progress: { completed: 30, total: 100 }, counts: { overdue: 0, dueToday: 70, sessions: 0 }, calendarConnected: true };
const connections = { read: async () => ({}), publicSettings: () => ({ provider: 'gemini', keySaved: true }) };
test('Today preserves full counts and never exposes credentials', async () => {
  const panel = createToday({ account: async () => ({ id: 'a', name: 'Student', email: 'private' }), service: async () => summary, connections, suspended: () => false });
  const value = await panel.refresh();
  assert.equal(value.summary.progress.total, 100);
  assert.equal(value.summary.calendarConnected, true);
  assert.equal(value.summary.dueToday[0].externalUrl, 'https://classroom.google.com/example');
  assert.equal(value.summary.dueToday[0].subjectName, 'Physics');
  assert.equal(value.configured, 'Gemini key saved');
  assert.deepEqual(value.user, { name: 'Student' });
});
test('Today drops data on sign-out, account change, suspend, and superseded requests', async () => {
  let calls = 0;
  const panel = createToday({ account: async () => ({ id: ++calls === 1 ? 'a' : 'b', name: 'Student' }), service: async () => summary, connections, suspended: () => false });
  assert.equal((await panel.refresh()).summary, undefined);
  const signedOut = createToday({ account: async () => { throw Object.assign(new Error(), { code: 'SIGNED_OUT' }); }, connections, suspended: () => false });
  assert.equal((await signedOut.refresh()).state, 'signed-out');
  const sleeping = createToday({ suspended: () => true });
  assert.equal((await sleeping.refresh()).state, 'unavailable');
  const stale = createToday({ account: async () => ({ id: 'a' }), service: async () => { stale.invalidate(); return summary; }, connections, suspended: () => false });
  assert.equal((await stale.refresh()).summary, undefined);
});
