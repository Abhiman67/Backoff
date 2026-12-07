const { app, BrowserWindow, ipcMain, session, shell, Menu, Tray, nativeImage, safeStorage, dialog, powerMonitor } = require('electron');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { z } = require('zod');
const { serviceConfig, operations, trustedSender } = require('./config.cjs');
const { createToday } = require("./today.cjs");
const { createWorkspaceData } = require('./workspace-data.cjs');
const { startLocalWorkspace } = require('./local-workspace.cjs');
const { createConnections } = require('./connections.cjs');
const providers = require('./providers.cjs');
const { createProjects } = require('./projects.cjs');
const { createWorkspaceChat, submitSchema, conversationSchema } = require('./workspace-chat.cjs');

let todayWindow, today, todayDebounce, workspaceOpening, localWorkspace;
let settings, workspace, desktopSession, config, workspaceOrigin, connections, tray, active, pairing, connectionController, connectionTask, workspaceChat, workspaceData, projects;
let connectionBusy = false, disconnecting = false, suspended = false, quitting = false, quitStarted = false;
let lastCodexStatus = { kind: 'unchecked' }, lastCodexUser;
function rememberCodex(userId, status) { lastCodexUser = userId; lastCodexStatus = status; return status; }
const page = path.join(__dirname, 'ui/index.html');
const pageUrl = pathToFileURL(page).href;
const accountSchema = z.object({ user: z.object({ id: z.string(), email: z.string(), name: z.string() }) });
const inputSchema = z.object({ conversationId: z.string(), system: z.string(), context: z.string(), message: z.string() });
function progress(message) {
  if (settings && !settings.isDestroyed()) settings.webContents.send('desktop:progress', message);
  if (workspace && !workspace.isDestroyed()) workspace.webContents.send('workspace:progress', message);
}
function notifyRefresh() {
  if (todayWindow && !todayWindow.isDestroyed() && todayWindow.isVisible()) todayWindow.webContents.send("today:refresh");
  if (settings && !settings.isDestroyed()) settings.webContents.send('desktop:refresh');
}
const reviewMessage = "This review build cannot sign in. It has no configured workspace service. Use a build created with your real VidyaSarthi website URL.";
async function service(route, body, signal, method) {
  if (releaseConfig?.review) throw new Error(reviewMessage);
  const response = await desktopSession.fetch(`${config.origin}${route}`, {
    method: method || (body ? 'POST' : 'GET'), redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
    headers: { Origin: config.origin, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 401) { const error = new Error('Connect your account first.'); error.code = 'SIGNED_OUT'; throw error; }
  if (!response.ok) { const missingDesktop = response.status === 404 && route.startsWith('/api/desktop/'); const error = new Error(missingDesktop ? 'This website needs the desktop connection update before the Mac app can sign in. Website sign-in is still available.' : `Workspace request failed (${response.status}). Check the service URL and desktop configuration.`); error.status = response.status; if (missingDesktop) error.code = 'DESKTOP_SERVICE_MISSING'; throw error; }
  return response.json();
}
async function account(signal) { return accountSchema.parse(await service('/api/desktop/session', undefined, signal)).user; }
function available() {
  if (quitting || quitStarted || disconnecting || suspended) throw new Error('The app is signing out, sleeping, or shutting down. Try again when it is ready.');
  if (active || pairing || connectionBusy) throw new Error('Finish or cancel the current operation first.');
}
function mutateConnection(operation) {
  available();
  connectionBusy = true;
  connectionController = new AbortController();
  const controller = connectionController;
  const promise = (async () => {
    const user = await account(controller.signal);
    const result = await operation(user);
    if ((await account(controller.signal)).id !== user.id) { projects?.revoke(); throw new Error('Your account changed. Reconnect and select the folder again.'); }
    return result;
  })().finally(() => {
    if (connectionController === controller) { connectionBusy = false; connectionController = undefined; connectionTask = undefined; }
    notifyRefresh();
  });
  connectionTask = promise;
  return promise;
}
function connectionSignal(timeoutMs) { return AbortSignal.any([connectionController.signal, AbortSignal.timeout(timeoutMs)]); }
function lockNavigation(window, allowed) {
  window.webContents.on('will-navigate', (event, url) => { if (!allowed(url)) event.preventDefault(); });
  window.webContents.on('will-redirect', (event, url) => { if (!allowed(url)) event.preventDefault(); });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}
function hideOnClose(window) {
  window.on('close', event => { if (!quitting) { event.preventDefault(); window.hide(); } });
}
function isWorkspaceUrl(value) {
  try { const url = new URL(value); return url.origin === workspaceOrigin && (url.pathname === '/app' || url.pathname.startsWith('/app/')); }
  catch { return false; }
}
function lockWorkspaceNavigation(window) {
  const isProvider = url => url.protocol === 'https:' && ['accounts.google.com', 'checkout.stripe.com', 'billing.stripe.com'].includes(url.hostname);
  const isCallback = url => url.origin === config.origin && (/^\/api\/integrations\/[a-z-]+\/callback\/?$/.test(url.pathname) || /^\/api\/auth\/callback\/[a-z-]+\/?$/.test(url.pathname));
  const localUrl = value => {
    try { const url = new URL(value); return url.origin === workspaceOrigin; } catch { return false; }
  };
  const navigate = (event, value) => {
    if (localUrl(value)) return;
    let url;
    try { url = new URL(value); } catch { event.preventDefault(); return; }
    if (isProvider(url) || isCallback(url)) return;
    if (url.origin === config.origin) {
      event.preventDefault();
      void window.loadURL(`${workspaceOrigin}${url.pathname}${url.search}${url.hash}`);
      return;
    }
    event.preventDefault();
  };
  window.webContents.on('will-navigate', navigate);
  window.webContents.on('will-redirect', navigate);
  window.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const destination = new URL(url);
      if (['https:', 'http:'].includes(destination.protocol) && !['localhost', '127.0.0.1', '[::1]'].includes(destination.hostname)) {
        void shell.openExternal(destination.href);
      }
    } catch { /* deny malformed destinations */ }
    return { action: 'deny' };
  });
}
function isAllowedWorkspaceNavigation(value) {
  try {
    const url = new URL(value);
    return url.origin === workspaceOrigin || url.protocol === 'https:' && ['accounts.google.com', 'checkout.stripe.com', 'billing.stripe.com'].includes(url.hostname);
  } catch { return false; }
}
function showSettings() {
  if (!settings || settings.isDestroyed() || quitting || quitStarted) return;
  settings.show(); settings.focus(); notifyRefresh();
}
async function openWorkspace({ refresh = false } = {}) {
  if (quitting || quitStarted) return;
  if (workspaceOpening) return workspaceOpening;
  workspaceOpening = (async () => {
    if (!workspace || workspace.isDestroyed()) {
      workspace = new BrowserWindow({
        width: 1280, height: 860, show: false, title: 'VidyaSarthi',
        ...(process.platform === 'darwin' ? {
          titleBarStyle: 'hiddenInset',
          trafficLightPosition: { x: 20, y: 20 },
          backgroundColor: '#f7f5f0',
        } : {}),
        webPreferences: { session: desktopSession, preload: path.join(__dirname, 'workspace-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      hideOnClose(workspace);
      lockWorkspaceNavigation(workspace);
      refresh = true;
    }
    if (refresh || !isWorkspaceUrl(workspace.webContents.getURL())) await workspace.loadURL(`${workspaceOrigin}/app`);
    if (quitting || quitStarted || workspace.isDestroyed()) return;
    workspace.show(); workspace.focus();
    if (settings && !settings.isDestroyed()) settings.hide();
  })();
  try { await workspaceOpening; } finally { workspaceOpening = undefined; }
}
async function showPrimaryWindow() {
  if (!settings || settings.isDestroyed() || !desktopSession || quitting || quitStarted) return;
  await openWorkspace();
}
async function connect() {
  available();
  const controller = new AbortController();
  const attempt = { id: randomUUID(), verifier: randomBytes(32).toString('hex'), controller };
  pairing = attempt;
  try {
    const challenge = createHash('sha256').update(attempt.verifier).digest('hex');
    await service('/api/desktop/pairings', { action: 'create', id: attempt.id, challenge }, controller.signal);
    await shell.openExternal(`${config.origin}/desktop/connect?id=${attempt.id}`);
    progress('Approve the connection in your browser.');
    const deadline = Date.now() + 5 * 60_000;
    while (Date.now() < deadline) {
      await require('node:timers/promises').setTimeout(1500, undefined, { signal: controller.signal });
      const status = z.object({ ready: z.boolean() }).parse(await service('/api/desktop/pairings', { action: 'poll', id: attempt.id, verifier: attempt.verifier }, controller.signal));
      if (!status.ready) continue;
      const csrf = z.object({ csrfToken: z.string() }).parse(await service('/api/auth/csrf', undefined, controller.signal));
      const response = await desktopSession.fetch(`${config.origin}/api/auth/callback/desktop`, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: config.origin, 'X-Auth-Return-Redirect': '1' },
        body: new URLSearchParams({ csrfToken: csrf.csrfToken, id: attempt.id, verifier: attempt.verifier, callbackUrl: `${config.origin}/app` }).toString(),
      });
      if (!response.ok) throw new Error('Desktop sign-in failed. Start a new connection.');
      if (controller.signal.aborted) { await desktopSession.clearStorageData(); throw new Error('Sign-in cancelled.'); }
      lastCodexStatus = { kind: 'unchecked' };
      const user = await account(controller.signal);
      try { await openWorkspace({ refresh: true }); }
      catch { showSettings(); throw new Error('Your account is connected, but the workspace could not open. Use Open workspace to retry.'); }
      return user;
    }
    throw new Error('Sign-in expired. Start again.');
  } finally { if (pairing === attempt) pairing = undefined; notifyRefresh(); }
}
async function executeTurn(request, controller) {
  const timeout = setTimeout(() => controller.abort(), 210000);
  const turnId = randomUUID(), token = randomBytes(32).toString('hex');
  let prepared = false;
  try {
    const user = await account(controller.signal);
    const connection = await connections.read(user.id);
    if (connection.provider === 'gemini' && (!connection.key || !connection.models.some(model => model.id === connection.model))) throw new Error('Save and check the Gemini key, then select an available model.');
    if (connection.provider === 'codex') {
      rememberCodex(user.id, await providers.codexStatus(connection.codexExecutable, controller.signal));
      if (lastCodexStatus.kind !== 'ready') throw new Error('Check the Codex connection and sign in from Terminal before running.');
    }
    progress('Preparing your request with authorized workspace context…');
    const input = inputSchema.parse(await service('/api/desktop/turns', { action: 'prepare', turnId, token, provider: connection.provider, message: request.message }, controller.signal));
    prepared = true;
    controller.signal.throwIfAborted();
    progress(`Running ${connection.provider === 'gemini' ? 'Gemini' : 'Codex CLI'} on this Mac…`);
    const reply = connection.provider === 'gemini'
      ? await providers.gemini({ key: await connections.decrypt(user.id, connection), model: connection.model, input, signal: controller.signal })
      : await providers.codex({ executable: connection.codexExecutable, input, signal: controller.signal, onEvent: () => progress('Codex CLI is working…') });
    if ((await account(controller.signal)).id !== user.id) throw new Error('Your account changed. The result was not saved.');
    controller.signal.throwIfAborted();
    progress('Saving the response to your workspace…');
    await service('/api/desktop/turns', { action: 'finalize', turnId, token, reply }, controller.signal);
    return { reply, conversationId: input.conversationId };
  } catch (error) {
    if (prepared) await service('/api/desktop/turns', { action: 'cancel', turnId, token }).catch(() => {});
    throw error;
  } finally { clearTimeout(timeout); }
}
function run(request) {
  available();
  const controller = new AbortController();
  const promise = executeTurn(request, controller).finally(() => { if (active?.controller === controller) active = undefined; notifyRefresh(); });
  active = { controller, promise };
  return promise;
}
async function cancelAndWait() {
  pairing?.controller.abort();
  active?.controller.abort();
  connectionController?.abort();
  await Promise.race([Promise.allSettled([active?.promise, connectionTask]), require('node:timers/promises').setTimeout(5000)]);
}
const handlers = {
  status: async () => {
    if (releaseConfig?.review) return { origin: config.origin, review: true, serviceState: 'unconfigured', user: null, connection: null, recovery: null, project: null, codex: { kind: 'unchecked' }, busy: false, suspended, connectionError: reviewMessage };
    let user = null, serviceState = 'connected', connectionError;
    try { user = await account(); } catch (error) { serviceState = error.code === 'SIGNED_OUT' ? 'signed-out' : error.code === 'DESKTOP_SERVICE_MISSING' ? 'unsupported' : 'unavailable'; connectionError = error.message; }
    if (active?.ownerId && ((user && user.id !== active.ownerId) || serviceState === 'signed-out')) { active.controller.abort(); projects.revoke(); }
    const recovery = user ? await workspaceChat.snapshot() : null;
    const data = user ? connections.publicSettings(await connections.read(user.id)) : null;
    return { origin: config.origin, serviceState, connectionError, user, recovery, project: user ? await projects.status(user.id) : null, connection: data, codex: user?.id === lastCodexUser ? lastCodexStatus : { kind: 'unchecked' }, busy: Boolean(active || pairing || connectionBusy || disconnecting), suspended };
  },
  connect,
  disconnect: async () => {
    if (disconnecting || connectionBusy) throw new Error('Wait for the current connection change to finish.');
    disconnecting = true;
    try { today?.invalidate(); todayWindow?.webContents.send("today:refresh"); await cancelAndWait(); await desktopSession.clearStorageData(); await workspaceData.clear(); projects.revoke(); lastCodexStatus = { kind: 'unchecked' }; if (workspace && !workspace.isDestroyed()) workspace.destroy(); showSettings(); }
    finally { disconnecting = false; notifyRefresh(); }
    return true;
  },
  workspace: openWorkspace,
  cancel: async () => { active?.controller.abort(); pairing?.controller.abort(); connectionController?.abort(); return true; },
  saveKey: ({ key }) => mutateConnection(async user => { await connections.saveKey(user.id, key); return true; }),
  removeKey: () => mutateConnection(async user => { await connections.removeKey(user.id); return true; }),
  checkGemini: () => mutateConnection(async user => {
    const data = await connections.read(user.id);
    const models = await providers.geminiModels({ key: await connections.decrypt(user.id, data), signal: connectionSignal(20000) });
    const latest = await connections.read(user.id);
    const model = models.some(item => item.id === latest.model) ? latest.model : models[0].id;
    await connections.write(user.id, { ...latest, models, model, checkedAt: new Date().toISOString() });
    return { count: models.length };
  }),
  checkCodex: () => mutateConnection(async user => {
    const data = await connections.read(user.id);
    rememberCodex(user.id, await providers.codexStatus(data.codexExecutable, connectionSignal(30000)));
    return lastCodexStatus;
  }),
  chooseCodex: () => mutateConnection(async user => {
    const selected = await dialog.showOpenDialog(settings, { title: 'Choose the Codex executable', properties: ['openFile', 'showHiddenFiles'] });
    if (selected.canceled || !selected.filePaths[0]) return { kind: 'cancelled' };
    const status = await providers.codexStatus(selected.filePaths[0], connectionSignal(30000));
    if (!['ready', 'signed-out'].includes(status.kind)) throw new Error('Choose a compatible Codex CLI executable.');
    const data = await connections.read(user.id);
    await connections.write(user.id, { ...data, codexExecutable: status.executable });
    rememberCodex(user.id, status);
    return status;
  }),
  preferences: request => mutateConnection(async user => {
    const data = await connections.read(user.id);
    const model = request.model ?? data.model;
    if (request.model && !data.models.some(item => item.id === model)) throw new Error('Select a model returned by your Gemini connection check.');
    if (request.provider === 'gemini' && (!data.key || !data.models.some(item => item.id === model))) throw new Error('Check the Gemini key and choose a returned model first.');
    if (request.provider === 'codex') {
      rememberCodex(user.id, await providers.codexStatus(data.codexExecutable, connectionSignal(30000)));
      if (lastCodexStatus.kind !== 'ready') throw new Error('Codex must be installed, compatible, and signed in before it can be the default.');
    }
    await connections.write(user.id, { ...data, provider: request.provider, model });
    return true;
  }),
  projectChoose: () => mutateConnection(async user => {
    const picked = await dialog.showOpenDialog(settings, { title: 'Choose a source project folder', properties: ['openDirectory'] });
    if (picked.canceled || !picked.filePaths[0]) return null;
    return projects.select(user.id, picked.filePaths[0]);
  }),
  projectRun: request => {
    available();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 11 * 60 * 1000);
    const promise = (async () => {
      const user = await account(controller.signal);
      if (active?.controller === controller) active.ownerId = user.id;
      const result = await projects.generate(user.id, request, controller.signal);
      if ((await account(controller.signal)).id !== user.id) { projects.revoke(); throw new Error('Your account changed. The result stays with the original account.'); }
      return result;
    })().finally(() => { clearTimeout(timeout); if (active?.controller === controller) active = undefined; notifyRefresh(); });
    active = { controller, promise };
    return promise;
  },
  projectApply: ({ proposalId }) => mutateConnection(async user => {
    const current = await projects.status(user.id);
    if (current.saved?.id !== proposalId || current.saved.kind !== 'proposal') throw new Error('Refresh and review the current proposal first.');
    const confirmation = await dialog.showMessageBox(settings, { type: 'question', buttons: ['Cancel', 'Apply reviewed changes'], defaultId: 0, cancelId: 0, message: `Apply ${current.saved.changes.length} reviewed file changes?`, detail: `The app will check for conflicting edits and preserve the Git index. Folder: ${current.folder || 'Select the folder again first.'}` });
    if (confirmation.response !== 1) return null;
    if ((await account()).id !== user.id) throw new Error('The account changed. Select the project again.');
    return projects.apply(user.id, proposalId, connectionSignal(60000));
  }),
  projectRestore: ({ proposalId }) => mutateConnection(async user => {
    const confirmation = await dialog.showMessageBox(settings, { type: 'question', buttons: ['Cancel', 'Restore snapshot'], defaultId: 0, cancelId: 0, message: 'Restore files affected by the interrupted apply?', detail: 'Restoration stops if any affected file contains a newer edit. The Git index is left unchanged.' });
    if (confirmation.response !== 1) return null;
    if ((await account()).id !== user.id) throw new Error('The account changed. Select the project again.');
    return projects.restore(user.id, proposalId, connectionSignal(60000));
  }),
  projectDiscard: ({ proposalId, keepCurrent }) => mutateConnection(async user => {
    const confirmation = await dialog.showMessageBox(settings, { type: 'question', buttons: ['Cancel', keepCurrent ? 'Keep current files' : 'Discard proposal'], defaultId: 0, cancelId: 0, message: keepCurrent ? 'Keep the current project files and close recovery?' : 'Discard this isolated proposal?', detail: 'This deletes the private snapshot and recovery copies. It does not change the selected folder.' });
    if (confirmation.response !== 1) return null;
    return projects.discard(user.id, proposalId, keepCurrent);
  }),
  recoverWorkspace: () => workspaceChat.recover(),
  discardWorkspace: () => mutateConnection(async user => {
    const answer = await dialog.showMessageBox(settings, { type: 'question', buttons: ['Keep saved state', 'Discard'], defaultId: 0, cancelId: 0, message: 'Discard the saved desktop chat state?', detail: 'A response that has not reached the workspace will be lost.' });
    if (answer.response !== 1) return false;
    const saved = await workspaceChat.journal.read(user.id);
    if (saved) await service('/api/desktop/workspace-turns', { action: 'cancel', conversationId: saved.conversationId, turnId: saved.turnId, token: saved.token }).catch(error => { if (![403, 404, 409, 410].includes(error.status)) throw error; });
    await workspaceChat.journal.remove(user.id); return true;
  }),
  run,
};

const releaseConfig = app.isPackaged ? require('./release-config.json') : null;
app.setName(app.isPackaged ? releaseConfig.appName || (releaseConfig.review ? 'VidyaSarthi Review' : 'VidyaSarthi') : 'VidyaSarthi Development');
app.setPath('userData', (!app.isPackaged || releaseConfig.review) && process.env.VIDYASARTHI_USER_DATA ? process.env.VIDYASARTHI_USER_DATA : path.join(app.getPath('appData'), app.name));
if (!app.requestSingleInstanceLock()) app.exit(0);
else {
  app.on('second-instance', () => { void showPrimaryWindow(); });
  app.on('activate', () => {
    if (quitting || quitStarted) return;
    if (!todayWindow || todayWindow.isDestroyed() || !todayWindow.isVisible()) void showPrimaryWindow();
  });
  app.on('before-quit', event => {
    if (quitting) return;
    event.preventDefault();
    if (quitStarted) return;
    quitStarted = true;
    cancelAndWait().then(() => localWorkspace?.stop()).finally(() => { quitting = true; tray?.destroy(); app.quit(); });
  });
  app.whenReady().then(async () => {
    config = serviceConfig({ packaged: app.isPackaged, serviceUrl: app.isPackaged ? releaseConfig.origin : process.env.VIDYASARTHI_SERVICE_URL });
    connections = createConnections({ root: app.getPath('userData'), origin: config.origin, safeStorage });
    workspaceData = createWorkspaceData({ root: app.getPath('userData'), safeStorage, account, service });
    projects = createProjects({ root: app.getPath('userData'), origin: config.origin, safeStorage, progress,
      runCodex: async request => {
        const user = await account(request.signal);
        if (user.id !== request.ownerId) throw new Error('The account changed before Codex started.');
        const connection = await connections.read(user.id);
        const status = await providers.codexStatus(connection.codexExecutable, request.signal);
        if (status.kind !== 'ready') throw new Error('Check the Codex connection and sign in before running project work.');
        return providers.codexProject({ ...request, executable: connection.codexExecutable, onText: () => progress('Codex is working in the isolated copy…') });
      },
    });
    workspaceChat = createWorkspaceChat({
      root: app.getPath('userData'), origin: config.origin, safeStorage, account, connections, service, available,
      setActive: task => { active = task; task.promise.finally(() => { if (active === task) active = undefined; notifyRefresh(); }).catch(() => {}); },
      emit: value => { if (workspace && !workspace.isDestroyed()) workspace.webContents.send('workspace:update', value); },
      refresh: notifyRefresh,
    });
    desktopSession = session.fromPartition(config.partition);
    if (releaseConfig?.localWorkspace) {
      const webRoot = app.isPackaged
        ? path.join(process.resourcesPath, 'app.asar.unpacked/desktop/web')
        : path.join(__dirname, '../.next/standalone');
      localWorkspace = await startLocalWorkspace({ webRoot, session: desktopSession, serviceOrigin: config.origin });
      workspaceOrigin = localWorkspace.origin;
    } else workspaceOrigin = config.origin;
    today = createToday({ account, service, connections, workspaceData, codexState: userId => userId === lastCodexUser ? lastCodexStatus.kind : "unchecked", suspended: () => suspended || disconnecting });
    const todayPage = path.join(__dirname, 'ui/today.html'), todayUrl = pathToFileURL(todayPage).href;
    todayWindow = new BrowserWindow({ width: 400, height: 650, show: false, frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, title: 'VidyaSarthi Today', webPreferences: { preload: path.join(__dirname, 'today-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
    hideOnClose(todayWindow); lockNavigation(todayWindow, url => url === todayUrl);
    todayWindow.on('blur', () => { if (!todayWindow.isDestroyed()) todayWindow.hide(); });
    todayWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    todayWindow.webContents.session.setPermissionCheckHandler(() => false);
    for (const name of ['refresh', 'workspace', 'settings']) ipcMain.handle(`today:${name}`, async (event, payload) => {
      if (!trustedSender(event, todayWindow, todayUrl) || payload !== undefined) throw new Error('Untrusted Today request.');
      if (name === 'refresh') {
        const cached = await today.cached();
        if (!cached) return today.refresh();
        void today.refresh().then(value => {
          if (todayWindow && !todayWindow.isDestroyed() && todayWindow.isVisible()) todayWindow.webContents.send('today:data', value);
        });
        return cached;
      }
      todayWindow.hide();
      if (name === 'workspace') return openWorkspace();
      showSettings();
    });
    await todayWindow.loadFile(todayPage);
    desktopSession.webRequest.onCompleted(details => {
      if (details.method === 'GET' || details.statusCode >= 400) return;
      const url = new URL(details.url);
      if (url.origin === config.origin && /^\/api\/(?:tasks|subjects|assignments|projects|agents|notes|career|applications|responsibilities|notifications|approvals|files|profile|auth|integrations)(?:\/|$)/.test(url.pathname)) {
        today.invalidate(); clearTimeout(todayDebounce); todayDebounce = setTimeout(notifyRefresh, 250);
      }
    });
    desktopSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    desktopSession.setPermissionCheckHandler(() => false);
    settings = new BrowserWindow({ show: false, width: 750, height: 850, minWidth: 540, title: 'VidyaSarthi · AI Connections', webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
    hideOnClose(settings);
    lockNavigation(settings, url => url === pageUrl);
    settings.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    settings.webContents.session.setPermissionCheckHandler(() => false);
    for (const [name, schema] of Object.entries(operations)) {
      ipcMain.handle(`desktop:${name}`, async (event, payload) => {
        const isWorkspaceAccountAction = ['connect', 'disconnect'].includes(name) && workspace && !workspace.isDestroyed() && event.sender === workspace.webContents && event.senderFrame === workspace.webContents.mainFrame && isWorkspaceUrl(event.senderFrame.url);
        if (!trustedSender(event, settings, pageUrl) && !isWorkspaceAccountAction) throw new Error('Untrusted desktop caller.');
        try { return { ok: true, value: await handlers[name](schema.parse(payload)) }; }
        catch (error) { return { ok: false, error: error instanceof z.ZodError ? 'Invalid desktop request.' : error.name === 'AbortError' ? 'Operation cancelled.' : error.message || 'Desktop operation failed.' }; }
      });
    }
    for (const name of ['submit', 'snapshot', 'recover', 'cancel', 'today', 'openGoogleLink', 'openIntegrations']) {
      ipcMain.handle(`workspace:${name}`, async (event, payload) => {
        if (!workspace || workspace.isDestroyed() || event.sender !== workspace.webContents || event.senderFrame !== workspace.webContents.mainFrame || !isWorkspaceUrl(event.senderFrame.url)) throw new Error('Untrusted workspace caller.');
        try {
          if (name === 'submit') return { ok: true, value: await workspaceChat.submit(submitSchema.parse(payload)) };
          if (name === 'today') {
            if (payload !== undefined) throw new Error('Invalid Today request.');
            return { ok: true, value: await today.refresh() };
          }
          if (name === 'openGoogleLink' || name === 'openIntegrations') {
            if (payload !== undefined) throw new Error('Invalid browser request.');
            await account();
            await shell.openExternal(`${config.origin}/app/settings/${name === 'openGoogleLink' ? 'profile' : 'integrations'}`);
            return { ok: true, value: true };
          }
          const { conversationId } = conversationSchema.parse(payload);
          if (name === 'cancel') return { ok: true, value: await workspaceChat.cancel(conversationId) };
          return { ok: true, value: await workspaceChat[name](conversationId) };
        } catch (error) { return { ok: false, error: error instanceof z.ZodError ? 'Invalid workspace request.' : error.message || 'Desktop chat failed.' }; }
      });
    }
    const actions = [{ label: 'Open workspace', click: () => openWorkspace().catch(() => { progress('Could not open the workspace. Check the connection.'); showSettings(); }) }, { label: 'AI Connections', click: showSettings }, { type: 'separator' }, { role: 'quit' }];
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: app.name, submenu: actions }, { role: 'editMenu' }, { role: 'windowMenu' }]));
    const icon = nativeImage.createFromPath(path.join(__dirname, 'ui/trayTemplate.png'));
    icon.setTemplateImage(true);
    tray = new Tray(icon);
    tray.setToolTip('VidyaSarthi');
    tray.on('click', () => {
      if (todayWindow.isVisible()) { todayWindow.hide(); return; }
      const bounds = tray.getBounds();
      const display = require('electron').screen.getDisplayMatching(bounds).workArea;
      todayWindow.setPosition(Math.max(display.x, Math.min(bounds.x + Math.round(bounds.width / 2) - 200, display.x + display.width - 400)), Math.max(display.y, bounds.y + bounds.height + 5));
      todayWindow.show(); todayWindow.focus(); todayWindow.webContents.send('today:refresh');
    });
    tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate(actions)));
    powerMonitor.on('suspend', () => { suspended = true; today?.invalidate(); active?.controller.abort(); pairing?.controller.abort(); connectionController?.abort(); notifyRefresh(); });
    powerMonitor.on('resume', () => { suspended = false; progress('Mac resumed. Review interrupted work before starting again.'); notifyRefresh(); });
    await settings.loadFile(page);
    await openWorkspace();
  }).catch(error => {
    console.error('Could not start VidyaSarthi:', error);
    void localWorkspace?.stop();
    dialog.showErrorBox('Could not start VidyaSarthi', error instanceof Error ? error.message : 'Check the desktop setup and service connection.');
    quitting = true;
    app.quit();
  });
  app.on('window-all-closed', () => {});
}
