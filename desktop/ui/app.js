/* global desktopProof */
const element = id => document.getElementById(id);
let busy = false, currentState, refreshing, inspectingProvider, accountKey, refreshQueued = false;
function report(message, failed = false) {
  element('status').textContent = message;
  element('status').classList.toggle('error', failed);
}
async function call(operation) {
  const result = await operation;
  if (!result.ok) throw new Error(result.error);
  return result.value;
}
function showProvider() {
  const gemini = element('provider').value === 'gemini';
  element('gemini-settings').hidden = !gemini;
  element('codex-settings').hidden = gemini;
}
function controls() {
  const blocked = busy || currentState?.busy || currentState?.suspended;
  const signedIn = Boolean(currentState?.user);
  for (const id of ['run', 'key', 'save-key', 'remove-key', 'check-gemini', 'check-codex', 'choose-codex', 'model', 'save-default', 'recover-workspace', 'discard-workspace', 'project-choose', 'project-prompt', 'project-consent', 'project-review', 'project-propose', 'project-apply', 'project-restore', 'project-discard', 'project-keep']) element(id).disabled = !signedIn || blocked;
  element('connect').disabled = blocked || Boolean(currentState?.review) || currentState?.serviceState === 'unsupported';
  element('disconnect').disabled = !signedIn || blocked;
  element('workspace').disabled = !signedIn;
  // Browsing provider setup is allowed before either provider is ready.
  element('provider').disabled = !signedIn || blocked;
  const project = currentState?.project;
  const pending = project?.saved && ['proposal', 'applying', 'interrupted'].includes(project.saved.kind);
  element('project-review').disabled ||= !project?.folder || pending || !element('project-consent').checked;
  element('project-propose').disabled ||= !project?.canPropose || pending || !element('project-consent').checked;
  element('project-apply').disabled ||= project?.saved?.needsFolder;
  element('project-restore').disabled ||= project?.saved?.needsFolder;
  if (!currentState?.connection?.models.length) element('model').disabled = true;
}
function codexDescription(value) {
  switch (value.kind) {
    case 'ready': return `Codex ${value.version} is signed in and compatible. ${value.executable}`;
    case 'signed-out': return `Codex ${value.version} is installed. Run “codex login” in Terminal.`;
    case 'unsupported': return 'This Codex version does not support the required options. Update Codex CLI.';
    case 'missing': return 'Codex CLI was not found. Install it or choose its executable.';
    default: return 'Check Codex to verify installation, compatibility, and sign-in.';
  }
}
async function refresh() {
  if (refreshing) { refreshQueued = true; return refreshing; }
  refreshing = (async () => {
    do {
    refreshQueued = false;
    const state = await call(desktopProof.status());
    currentState = state;
    element('service').textContent = state.review ? 'Workspace service not configured' : state.origin;
    element('build-notice').hidden = !state.review && state.serviceState !== 'unsupported';
    element('build-notice').textContent = state.review ? 'Review build only. Sign-in is unavailable because this build has no real workspace service address. Request a build configured for your VidyaSarthi website.' : state.serviceState === 'unsupported' ? state.connectionError : '';
    element('connect').textContent = state.review ? 'Sign-in unavailable in review build' : state.serviceState === 'unsupported' ? 'Desktop service update required' : 'Connect in browser';
    element('account').textContent = state.review || state.serviceState === 'unsupported' ? state.connectionError : state.user ? `Connected as ${state.user.email}` : state.serviceState === 'unavailable' ? 'Could not reach the workspace. Check the service and try again.' : 'No account connected.';
    const nextAccountKey = state.user ? `${state.origin}:${state.user.id}` : undefined;
    if (nextAccountKey !== accountKey) inspectingProvider = undefined;
    accountKey = nextAccountKey;
    element('recovery-section').hidden = !state.recovery || state.recovery.phase === 'completed';
    element('recovery-state').textContent = state.recovery?.error || 'A desktop chat is still running.';
    const connection = state.connection;
    element('default-state').textContent = connection ? `Saved default: ${connection.provider === 'codex' ? 'Codex CLI' : 'Gemini'}.` : 'Connect an account to configure its default AI connection.';
    element('key-state').textContent = connection?.keySaved ? 'Key saved securely on this Mac. Use Check key to verify access.' : 'No key saved for this account.';
    element('model-status').textContent = connection?.checkedAt ? `Models checked ${new Date(connection.checkedAt).toLocaleString()}. This does not confirm remaining quota.` : 'Model access checks do not generate a response or confirm remaining quota.';
    element('codex-state').textContent = codexDescription(state.codex);
    const models = connection?.models || [];
    element('model').replaceChildren(...(models.length ? models.map(model => new Option(model.name, model.id)) : [new Option('Check your key to load available models', '')]));
    element('model').value = connection?.model || '';
    element('provider').value = inspectingProvider || connection?.provider || 'gemini';
    renderProject(state.project);
    showProvider(); controls();
    } while (refreshQueued);
  })();
  try { await refreshing; } finally { refreshing = undefined; }
}
async function action(operation, success) {
  if (busy) return;
  busy = true; controls();
  try { const result = await call(operation()); report(typeof success === 'function' ? success(result) : success); }
  catch (error) { report(error.message, true); }
  finally { busy = false; await refresh().catch(error => report(error.message, true)); }
}
function renderProject(project) {
  const saved = project?.saved;
  element('project-folder').textContent = project?.folder || 'No folder selected for this account.';
  element('project-help').textContent = project?.folder ? project.canPropose ? 'Git repository root selected. Existing staged and unstaged edits are included in the snapshot.' : 'Review is available. Select a Git repository root to propose changes.' : 'Choose a folder to grant access for this sign-in session.';
  element('project-state').textContent = saved ? `${saved.kind}: ${saved.name}. ${saved.count} text files copied; ${saved.skipped} candidate files skipped. ${saved.error || ''}${saved.needsFolder ? ' Choose the same folder again before applying or restoring.' : ''}` : '';
  element('project-result').hidden = !saved?.result;
  element('project-result').textContent = saved?.result || '';
  element('project-proposal').hidden = !saved?.changes.length;
  element('project-diff').textContent = saved?.diff || '';
  element('project-files').replaceChildren(...(saved?.changes || []).map(change => { const item = document.createElement('li'); item.textContent = `${change.kind}: ${change.path}`; return item; }));
  element('project-apply').hidden = saved?.kind !== 'proposal';
  element('project-restore').hidden = saved?.kind !== 'applying';
  element('project-keep').hidden = saved?.kind !== 'applying';
  element('project-discard').hidden = !saved || saved.kind === 'applying';
}
element('project-consent').addEventListener('change', controls);
element('project-choose').addEventListener('click', () => action(async () => {
  element('project-consent').checked = false;
  return desktopProof.projectChoose();
}, value => value ? 'Project folder selected.' : 'Folder selection cancelled.'));
for (const [id, mode] of [['project-review', 'review'], ['project-propose', 'propose']]) element(id).addEventListener('click', () => action(async () => {
  const allowed = element('project-consent').checked;
  element('project-consent').checked = false;
  return desktopProof.projectRun({ mode, message: element('project-prompt').value, allowCommands: allowed });
}, 'Project result is ready below.'));
element('project-cancel').addEventListener('click', () => { void call(desktopProof.cancel()).then(() => report('Stop requested.')).catch(error => report(error.message, true)); });
element('project-apply').addEventListener('click', () => action(() => desktopProof.projectApply(currentState.project.saved.id), value => value ? 'Reviewed changes applied. Git index preserved.' : 'Apply cancelled.'));
element('project-restore').addEventListener('click', () => action(() => desktopProof.projectRestore(currentState.project.saved.id), value => value ? 'Interrupted file changes restored.' : 'Restore cancelled.'));
for (const [id, keep] of [['project-discard', false], ['project-keep', true]]) element(id).addEventListener('click', () => action(() => desktopProof.projectDiscard(currentState.project.saved.id, keep), value => value ? 'Private proposal copies removed. Current project files kept.' : 'Cancelled.'));
element('provider').addEventListener('change', () => {
  showProvider();
  inspectingProvider = element('provider').value;
});
element('save-default').addEventListener('click', () => action(() => desktopProof.preferences({ provider: element('provider').value }), 'Default connection saved for this account.'));
element('model').addEventListener('change', () => action(() => desktopProof.preferences({ provider: currentState.connection.provider, model: element('model').value }), 'Default Gemini model saved.'));
element('connect').addEventListener('click', () => action(() => desktopProof.connect(), 'Account connected.'));
element('workspace').addEventListener('click', () => action(() => desktopProof.workspace(), 'Workspace opened.'));
element('disconnect').addEventListener('click', () => action(() => desktopProof.disconnect(), 'Signed out of the Mac app.'));
element('key-form').addEventListener('submit', event => {
  event.preventDefault();
  const key = element('key').value;
  element('key').value = '';
  action(() => desktopProof.saveKey(key), 'Key saved. Check it to load the available models.');
});
element('recover-workspace').addEventListener('click', () => action(() => desktopProof.recoverWorkspace(), 'Desktop state recovered. Reopen the conversation to continue.'));
element('discard-workspace').addEventListener('click', () => action(() => desktopProof.discardWorkspace(), 'Saved desktop state discarded.'));
element('remove-key').addEventListener('click', () => action(() => desktopProof.removeKey(), 'Gemini key removed.'));
element('check-gemini').addEventListener('click', () => action(() => desktopProof.checkGemini(), value => `Gemini connected. ${value.count} text generation models are available.`));
element('check-codex').addEventListener('click', () => action(() => desktopProof.checkCodex(), codexDescription));
element('choose-codex').addEventListener('click', () => action(() => desktopProof.chooseCodex(), value => value.kind === 'cancelled' ? 'Executable selection cancelled.' : codexDescription(value)));
element('cancel').addEventListener('click', async () => {
  try { await call(desktopProof.cancel()); report('Cancellation requested.'); } catch (error) { report(error.message, true); }
});
element('prompt-form').addEventListener('submit', event => {
  event.preventDefault();
  element('reply').hidden = true;
  action(async () => {
    const result = await desktopProof.run({ message: element('prompt').value });
    if (result.ok) { element('reply').textContent = result.value.reply; element('reply').hidden = false; }
    return result;
  }, 'Saved to your Study Coach conversations. Open the workspace to see it.');
});
desktopProof.onProgress(message => report(message));
desktopProof.onRefresh(() => refresh().catch(error => report(error.message, true)));
window.addEventListener('focus', () => refresh().catch(error => report(error.message, true)));
refresh().catch(error => report(error.message, true));
