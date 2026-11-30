const { randomBytes } = require('node:crypto');
const { z } = require('zod');
const providers = require('./providers.cjs');
const { createTurnJournal } = require('./turn-journal.cjs');

const request = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('chat'), turnId: z.string().uuid(), message: z.string().trim().min(1).max(4000), assignmentId: z.string().min(1).optional(), attachmentIds: z.array(z.string().min(1).max(128)).max(3).optional() }).strict(),
  z.object({ kind: z.literal('study_plan'), turnId: z.string().uuid(), assignmentId: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("file_study"), turnId: z.string().uuid(), fileId: z.string().min(1).max(128), action: z.enum(["summarize", "flashcards", "quiz"]) }).strict(),
  z.object({ kind: z.literal("practice"), turnId: z.string().uuid(), assignmentId: z.string().min(1).max(128) }).strict(),
  z.object({ kind: z.literal("workspace_plan"), turnId: z.string().uuid(), runId: z.string().min(1).max(128) }).strict(),
  z.object({ kind: z.literal("career_letter"), turnId: z.string().uuid(), applicationId: z.string().min(1).max(128), resumeFileId: z.string().min(1).max(128).optional() }).strict(),
  z.object({ kind: z.literal('retry'), turnId: z.string().uuid() }).strict(),
]);
const submitSchema = z.object({ conversationId: z.string().min(1).max(200), request }).strict();
const conversationSchema = z.object({ conversationId: z.string().min(1).max(200) }).strict();
const preparedSchema = z.object({
  completed: z.boolean().optional(), input: z.object({ system: z.string(), message: z.string(), context: z.string().optional(), history: z.array(z.object({ role: z.string(), content: z.string() })), contextFiles: z.array(z.object({ id: z.string(), name: z.string() })).optional(), output: z.object({ kind: z.enum(['study_plan', 'file_study', 'practice', 'workspace_plan', 'career_letter']), assignmentTitle: z.string().optional() }).optional() }).optional(),
});
function createWorkspaceChat({ root, origin, safeStorage, account, connections, service, available, setActive, emit, refresh }) {
  const journal = createTurnJournal({ root, origin, safeStorage });
  let state, activeUser, stateUser, runningController;
  const publish = update => { state = update; stateUser = activeUser; emit(update); };
  const reference = data => ({ conversationId: data.conversationId, turnId: data.turnId, token: data.token });
  const turn = (id, status) => ({ turn: { id, status, executor: 'desktop' } });
  async function snapshot(conversationId) {
    const user = await account();
    if (user.id === stateUser && state?.conversationId === conversationId && state.phase !== 'completed') return state;
    const saved = await journal.read(user.id);
    if (!saved || (conversationId && saved.conversationId !== conversationId)) return null;
    return { conversationId: saved.conversationId, turnId: saved.turnId, text: saved.stage === 'completed' ? saved.reply || '' : '', phase: saved.stage === 'completed' ? 'pending_sync' : 'interrupted', error: saved.stage === 'completed' ? 'A response is saved on this Mac. Recover it to sync without generating again.' : 'Generation was interrupted. Recover its state, then retry explicitly.' };
  }
  async function recoverForUser(user, conversationId) {
    const saved = await journal.read(user.id);
    if (!saved || (conversationId && saved.conversationId !== conversationId)) return null;
    try { await service('/api/desktop/workspace-turns', { ...reference(saved), action: saved.stage === 'completed' ? 'finalize' : 'cancel', ...(saved.stage === 'completed' && { reply: saved.reply }) }); }
    catch (error) { if (saved.stage !== 'pending' || error.status !== 404) throw error; }
    await journal.remove(user.id);
    const recovered = { conversationId: saved.conversationId, turnId: saved.turnId, text: '', phase: saved.stage === 'completed' ? 'completed' : 'interrupted', ...(saved.stage === 'pending' && { error: 'The interrupted turn is ready for an explicit retry.' }) };
    activeUser = user.id; publish(recovered);
    return recovered;
  }
  function recover(conversationId) {
    available();
    const controller = new AbortController();
    const promise = (async () => recoverForUser(await account(controller.signal), conversationId))().finally(refresh);
    setActive({ controller, promise });
    return promise;
  }
  function submit(value) {
    const parsed = submitSchema.parse(value);
    available();
    const controller = new AbortController();
    let accept, reject;
    const accepted = new Promise((resolve, fail) => { accept = resolve; reject = fail; });
    runningController = controller;
    const promise = (async () => {
      let saved, user, heartbeat, heartbeatBusy = false, completionStored = false;
      const deadline = setTimeout(() => controller.abort(), 240000);
      try {
        user = await account(controller.signal);
        activeUser = user.id;
        const pending = await journal.read(user.id);
        if (pending) {
          if (pending.conversationId !== parsed.conversationId || pending.turnId !== parsed.request.turnId) throw new Error('Recover the pending chat on this Mac before starting another desktop request.');
          if (pending.stage === 'completed') {
            await recoverForUser(user, parsed.conversationId); accept(turn(parsed.request.turnId, 'completed')); return;
          }
          await recoverForUser(user, parsed.conversationId);
          if (parsed.request.kind !== 'retry') throw new Error('The prior generation was interrupted. Choose Retry to generate again.');
        }
        const connection = await connections.read(user.id);
        if (connection.provider === 'gemini' && (!connection.key || !connection.models.some(model => model.id === connection.model))) throw new Error('Open AI Connections, check your Gemini key, and select an available model.');
        if (connection.provider === 'codex' && (await providers.codexStatus(connection.codexExecutable, controller.signal)).kind !== 'ready') throw new Error('Open AI Connections and check Codex installation and sign-in.');
        saved = { conversationId: parsed.conversationId, turnId: parsed.request.turnId, token: randomBytes(32).toString('hex'), createdAt: Date.now(), stage: 'pending' };
        await journal.write(user.id, saved);
        const response = preparedSchema.parse(await service('/api/desktop/workspace-turns', { action: 'prepare', ...reference(saved), request: parsed.request, provider: connection.provider }, controller.signal));
        if (response.completed) { await journal.remove(user.id); accept(turn(saved.turnId, 'completed')); return; }
        if (!response.input) throw new Error('The workspace did not return authorized chat context.');
        publish({ conversationId: saved.conversationId, turnId: saved.turnId, phase: 'running', text: '' });
        accept(turn(saved.turnId, 'running'));
        heartbeat = setInterval(async () => {
          if (heartbeatBusy || controller.signal.aborted) return;
          heartbeatBusy = true;
          try { await service('/api/desktop/workspace-turns', { action: 'heartbeat', ...reference(saved) }, controller.signal); }
          catch { /* A completed answer remains locally recoverable if the connection drops. */ }
          finally { heartbeatBusy = false; }
        }, 20000);
        const onText = text => publish({ ...state, text: (state.text + text).slice(0, 24000) });
        const reply = connection.provider === 'gemini'
          ? await providers.gemini({ key: await connections.decrypt(user.id, connection), model: connection.model, input: response.input, signal: controller.signal, onText })
          : await providers.codex({ executable: connection.codexExecutable, input: response.input, signal: controller.signal, onText });
        controller.signal.throwIfAborted();
        await journal.write(user.id, { ...saved, stage: 'completed', reply });
        completionStored = true;
        publish({ ...state, phase: 'saving', text: reply });
        if ((await account(controller.signal)).id !== user.id) throw new Error('Your account changed. Reconnect the original account to recover its response.');
        await service('/api/desktop/workspace-turns', { action: 'finalize', ...reference(saved), reply }, controller.signal);
        await journal.remove(user.id);
        publish({ ...state, phase: 'completed', text: '' });
      } catch (error) {
        const message = completionStored ? error.status >= 400 && error.status < 500 ? `The workspace rejected this saved response (HTTP ${error.status}). Discard the saved state before starting an explicit retry.` : 'The response is saved on this Mac. Recover it to finish syncing without generating again.' : controller.signal.aborted ? 'Generation was interrupted. Retry explicitly when ready.' : error.message || 'Desktop generation failed.';
        if (saved && user && !completionStored) {
          try { await service('/api/desktop/workspace-turns', { action: 'cancel', ...reference(saved) }); await journal.remove(user.id); }
          catch { /* Keep the claim proof for recovery if the service is unavailable. */ }
        }
        if (saved) publish({ conversationId: parsed.conversationId, turnId: parsed.request.turnId, phase: completionStored ? 'pending_sync' : 'interrupted', text: completionStored ? state?.text || '' : '', error: message });
        reject(new Error(message));
      } finally { clearInterval(heartbeat); clearTimeout(deadline); if (runningController === controller) runningController = undefined; refresh(); }
    })();
    setActive({ controller, promise });
    return accepted;
  }
  async function cancel(conversationId) {
    if ((await account()).id !== stateUser || state?.conversationId !== conversationId || !runningController) return false;
    runningController.abort();
    return true;
  }
  return { submit, snapshot, recover, cancel, journal };
}
module.exports = { createWorkspaceChat, submitSchema, conversationSchema };
