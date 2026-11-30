// Run against the isolated service described in docs/desktop.md.
const assert = require('node:assert/strict');
const { app, BrowserWindow, shell, session, dialog, Tray, Menu } = require('electron');
const { writeFile, readFile, mkdtemp, rm } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const origin = process.env.VIDYASARTHI_SERVICE_URL;
if (!origin || !process.env.VIDYASARTHI_USER_DATA || !origin.startsWith('http://127.0.0.1:')) throw new Error('Smoke checks require an isolated loopback service and temporary user data.');
const rendererErrors = [];
app.on('web-contents-created', (_event, contents) => contents.on('console-message', details => { if (details.level === 'error' && rendererErrors.length < 10) rendererErrors.push(details.message.slice(0, 500)); }));
let nativeTray;
const originalToolTip = Tray.prototype.setToolTip;
Tray.prototype.setToolTip = function (...args) { nativeTray = this; return originalToolTip.apply(this, args); };
process.on('uncaughtException', error => { console.error('Electron main process error:', error.message); app.exit(1); });
const browser = new Map();
async function browserFetch(route, body, method = 'POST') {
  const response = await fetch(origin + route, {
    method, redirect: 'manual',
    headers: { Origin: origin, Cookie: Array.from(browser, ([key, value]) => `${key}=${value}`).join('; '), 'Content-Type': 'application/x-www-form-urlencoded' },
    ...(body ? { body: new URLSearchParams(body).toString() } : {}),
  });
  for (const cookie of response.headers.getSetCookie()) { const pair = cookie.split(';')[0]; const index = pair.indexOf('='); browser.set(pair.slice(0, index), pair.slice(index + 1)); }
  return response;
}
let providerCalls = 0, modelChecks = 0, leaks = 0, dropFinalization = false;
const realFetch = global.fetch;
const testKey = 'desktop-proof-key-no-provider-access';
global.fetch = async (url, options) => {
  if (String(url).startsWith('https://generativelanguage.googleapis.com/')) {
    assert.equal(options.headers['x-goog-api-key'], testKey);
    if (String(url).includes('/v1beta/models?')) {
      modelChecks++;
      return Response.json({ models: [{ name: 'models/gemini-test', displayName: 'Test model', supportedGenerationMethods: ['generateContent'] }] });
    }
    providerCalls++;
    const body = JSON.parse(options.body);
    const prompt = JSON.stringify(body);
    let structured;
    if (prompt.includes('Create a concise summary')) structured = { summary: 'Fixture summary of recursion.', points: ['A base case stops recursion.'] };
    else if (prompt.includes('Create useful active-recall')) structured = { cards: [{ q: 'What stops recursion?', a: 'A base case.' }] };
    else if (prompt.includes('Create a short self-test')) structured = { quiz: [{ q: 'What stops recursion?', answer: 'A base case.' }] };
    else if (prompt.includes('sourceIndex')) structured = { questions: [{ sourceIndex: 0, q: 'Why use a base case?', hint: 'Termination', answer: 'To stop recursion.', concept: 'Base case' }] };
    else if (prompt.includes('"finding"') || prompt.includes('finding')) structured = { finding: 'Practice the base case.', task: { title: 'Trace a recursion example', priority: 'medium' }, draft: null };
    else assert.match(options.body, /Read one chapter/);
    if (structured) return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(structured) }] }, finishReason: 'STOP' }] })}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
    if (String(url).includes(':streamGenerateContent')) {
      const frames = [
        { candidates: [{ content: { parts: [{ text: 'Recall ' }] } }] },
        { candidates: [{ content: { parts: [{ text: 'the base case first.' }] }, finishReason: 'STOP' }] },
      ].map(value => `data: ${JSON.stringify(value)}\n\n`).join('');
      const chunks = frames.split('\n\n').filter(Boolean);
      return new Response(new ReadableStream({ start(controller) {
        controller.enqueue(new TextEncoder().encode(chunks[0] + '\n\n'));
        setTimeout(() => { controller.enqueue(new TextEncoder().encode(chunks[1] + '\n\n')); controller.close(); }, 500);
      } }), { headers: { 'Content-Type': 'text/event-stream' } });
    }
    return Response.json({ candidates: [{ content: { parts: [{ text: 'Try recalling the chapter from memory first.' }] } }] });
  }
  const response = await realFetch(url, options);
  const json = response.json.bind(response);
  response.json = async () => { try { return await json(); } catch { throw new Error(`Expected JSON from ${url}; HTTP ${response.status}, content-type ${response.headers.get('content-type')}`); } };
  return response;
};
shell.openExternal = async url => {
  const id = new URL(url).searchParams.get('id');
  const consent = await fetch(url, { headers: { Cookie: Array.from(browser, ([key, value]) => `${key}=${value}`).join('; ') } });
  assert.equal(consent.status, 200);
  assert.match(await consent.text(), /Connect VidyaSarthi for Mac/);
  const response = await fetch(origin + '/api/desktop/pairings', {
    method: 'PATCH', headers: { Origin: origin, Cookie: Array.from(browser, ([key, value]) => `${key}=${value}`).join('; '), 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  assert.equal(response.status, 200, await response.text());
};
let projectRoot, approveProject = false;
const nativeOpen = dialog.showOpenDialog, nativeMessage = dialog.showMessageBox;
dialog.showOpenDialog = async (...args) => args[1]?.title === 'Choose a source project folder' ? { canceled: false, filePaths: [projectRoot] } : nativeOpen(...args);
dialog.showMessageBox = async (...args) => args[1]?.buttons?.[1] === 'Apply reviewed changes' ? { response: approveProject ? 1 : 0 } : nativeMessage(...args);
require('./providers.cjs').codexProject = async ({ cwd, writable }) => {
  assert.equal(writable, true);
  assert.notEqual(cwd, projectRoot);
  assert.match(await readFile(require('node:path').join(cwd, 'main.js'), 'utf8'), /unstaged/);
  await writeFile(require('node:path').join(cwd, 'main.js'), 'staged\nunstaged\nproposed\n');
  return 'Added the requested line in the isolated copy.';
};
require('./main.cjs');
app.whenReady().then(async () => {
  const watchdog = setTimeout(() => { console.error('Electron smoke timed out'); app.exit(1); }, 300000);
  try {
    const email = `${randomUUID()}@desktop-smoke.test`, password = 'Desktop-proof-only-123';
    const signup = await fetch(origin + '/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Desktop Smoke', email, password }) });
    assert.equal(signup.status, 201, await signup.text());
    const csrf = z.object({ csrfToken: z.string() }).parse(await (await browserFetch('/api/auth/csrf', null, 'GET')).json());
    const login = await browserFetch('/api/auth/callback/credentials', { csrfToken: csrf.csrfToken, email, password, callbackUrl: origin + '/app' });
    assert.equal(login.status, 302);
    const authCookie = Array.from(browser, ([key, value]) => `${key}=${value}`).join('; ');
    const agent = await fetch(origin + '/api/agents/ensure', { method: 'POST', headers: { Origin: origin, Cookie: authCookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ template: 'study-coach' }) });
    assert.equal(agent.status, 200, await agent.text());
    const task = await fetch(origin + '/api/tasks', { method: 'POST', headers: { Origin: origin, Cookie: authCookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Read one chapter' }) });
    assert.equal(task.status, 201, await task.text());
    const window = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().endsWith('/ui/index.html'));
    assert.ok(window);
    if (window.webContents.isLoading()) await new Promise(resolve => window.webContents.once('did-finish-load', resolve));
    const call = source => window.webContents.executeJavaScript(source);
    const initial = await call('desktopProof.status()');
    assert.equal(initial.value.user, null);
    const connection = await call('desktopProof.connect()');
    assert.equal(connection.ok, true, connection.error);
    assert.equal(connection.value.email, email);
    assert.equal(window.isVisible(), false, 'Successful login must hide setup.');
    assert.ok(BrowserWindow.getAllWindows().some(item => item.webContents.getURL().startsWith(origin) && item.isVisible()), 'Successful login must open the workspace.');
    Menu.getApplicationMenu().items[0].submenu.items.find(item => item.label === 'AI Connections').click();
    assert.equal(window.isVisible(), true, 'AI Connections remains available from the app menu.');
    const { serviceConfig } = require('./config.cjs');
    session.fromPartition(serviceConfig({ packaged: false, serviceUrl: origin }).partition).webRequest.onBeforeRequest((details, callback) => {
      for (const data of details.uploadData || []) {
        const body = data.bytes?.toString() || '';
        if (body.includes(testKey)) leaks++;
        if (dropFinalization && details.url.endsWith('/api/desktop/workspace-turns') && body.includes('"action":"finalize"')) {
          dropFinalization = false; callback({ cancel: true }); return;
        }
      }
      callback({});
    });
    const save = await call(`desktopProof.saveKey(${JSON.stringify(testKey)})`);
    assert.equal(save.ok, true, save.error);
    assert.equal((await call('desktopProof.checkGemini()')).ok, true);
    assert.equal(modelChecks, 1);
    assert.equal((await call('desktopProof.preferences({ provider: "gemini", model: "gemini-test" })')).ok, true);
    assert.equal((await call('desktopProof.preferences({ provider: "gemini", model: "invented-model" })')).ok, false);
    const checked = await call('desktopProof.checkCodex()');
    assert.equal(checked.ok, true, checked.error);
    assert.ok(['ready', 'missing', 'unsupported', 'signed-out'].includes(checked.value.kind));
    console.log(`Codex connection status: ${checked.value.kind}; no inference requested.`);
    if (checked.value.kind === 'ready') {
      assert.equal((await call('desktopProof.preferences({ provider: "codex" })')).ok, true);
      assert.equal((await call('desktopProof.status()')).value.connection.provider, 'codex');
      assert.equal((await call('desktopProof.preferences({ provider: "gemini" })')).ok, true);
    }
    assert.equal(checked.value.kind, 'ready', 'Project smoke requires a signed-in supported Codex CLI; inference is stubbed.');
    projectRoot = await mkdtemp(require('node:path').join(require('node:path').dirname(process.env.VIDYASARTHI_USER_DATA), 'project-source.'));
    const git = args => require('node:child_process').execFileSync('/usr/bin/git', ['-C', projectRoot, ...args]);
    git(['init', '-q']);
    await writeFile(require('node:path').join(projectRoot, 'main.js'), 'staged\n');
    git(['add', 'main.js']);
    await writeFile(require('node:path').join(projectRoot, 'main.js'), 'staged\nunstaged\n');
    const indexBefore = git(['ls-files', '--stage', '-z']).toString();
    assert.equal((await call('desktopProof.projectChoose()')).ok, true);
    assert.equal((await call('desktopProof.projectRun({mode:"propose",message:"Add a line",allowCommands:false})')).ok, false);
    const proposed = await call('desktopProof.projectRun({mode:"propose",message:"Add a line",allowCommands:true})');
    assert.equal(proposed.ok, true, proposed.error);
    assert.equal(proposed.value.saved.kind, 'proposal');
    await call('refresh()');
    assert.match(await call('document.getElementById("project-diff").textContent'), /proposed/);
    assert.equal(await readFile(require('node:path').join(projectRoot, 'main.js'), 'utf8'), 'staged\nunstaged\n');
    const apply = `desktopProof.projectApply(${JSON.stringify(proposed.value.saved.id)})`;
    assert.equal((await call(apply)).value, null);
    assert.equal(await readFile(require('node:path').join(projectRoot, 'main.js'), 'utf8'), 'staged\nunstaged\n');
    approveProject = true;
    const applied = await call(apply);
    assert.equal(applied.ok, true, applied.error);
    assert.equal(applied.value.saved.kind, 'applied');
    assert.equal(await readFile(require('node:path').join(projectRoot, 'main.js'), 'utf8'), 'staged\nunstaged\nproposed\n');
    assert.equal(git(['ls-files', '--stage', '-z']).toString(), indexBefore);
    console.log('PASS: native folder IPC, explicit command consent, isolated proposal, rendered diff, cancel/approve apply, dirty source and unchanged Git index. Codex inference supplied by fixture.');
    const result = await call('desktopProof.run({ message: "How should I study today?" })');
    assert.equal(result.ok, true, result.error);
    assert.match(result.value.reply, /recalling/);
    assert.equal(providerCalls, 1);
    assert.equal(leaks, 0);
    const saved = await fetch(origin + `/api/conversations/${result.value.conversationId}`, { headers: { Cookie: authCookie } });
    assert.equal(saved.status, 200);
    const conversation = await saved.json();
    assert.equal(conversation.conversation.messages.filter(message => message.role === 'assistant').length, 1);
    await call('refresh()');
    if (process.env.VIDYASARTHI_SCREENSHOT) await call('Promise.race([new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))), new Promise(resolve => setTimeout(resolve, 1000))])');
    if (process.env.VIDYASARTHI_SCREENSHOT) await writeFile(process.env.VIDYASARTHI_SCREENSHOT, (await window.webContents.capturePage()).toPNG());
    window.close();
    assert.equal(window.isDestroyed(), false);
    assert.equal(window.isVisible(), false);
    for (const item of BrowserWindow.getAllWindows()) if (item.webContents.getURL().startsWith(origin)) item.hide();
    app.emit('activate');
    for (let attempt = 0; attempt < 100 && !BrowserWindow.getAllWindows().some(item => item.webContents.getURL().startsWith(origin) && item.isVisible()); attempt++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(window.isVisible(), false, 'Dock activation must return to the workspace.');
    assert.ok(BrowserWindow.getAllWindows().some(item => item.webContents.getURL().startsWith(origin) && item.isVisible()));
    await new Promise((resolve, reject) => {
      const child = require('node:child_process').spawn(process.execPath, [require('node:path').join(__dirname, 'main.cjs')], { env: process.env, stdio: 'ignore' });
      const deadline = setTimeout(() => { child.kill(); reject(new Error('Second app instance did not exit.')); }, 8000);
      child.once('error', error => { clearTimeout(deadline); reject(error); });
      child.once('exit', code => { clearTimeout(deadline); if (code === 0) resolve(); else reject(new Error(`Second instance exited ${code}`)); });
    });
    assert.equal((await call('desktopProof.workspace()')).ok, true);
    const remoteWindow = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().startsWith(origin));
    assert.ok(remoteWindow);
    assert.equal(await remoteWindow.webContents.executeJavaScript('typeof window.desktopProof'), 'undefined');
    assert.equal(await remoteWindow.webContents.executeJavaScript('typeof require'), 'undefined');
    assert.equal(await remoteWindow.webContents.executeJavaScript('typeof window.vidyasarthiDesktop'), 'object');
    assert.equal(await remoteWindow.webContents.executeJavaScript('typeof window.vidyasarthiDesktop.saveKey'), 'undefined');
    assert.equal(await remoteWindow.webContents.executeJavaScript('typeof window.vidyasarthiDesktop.projectChoose'), 'undefined');
    const agents = await (await fetch(origin + '/api/agents', { headers: { Cookie: authCookie } })).json();
    const coach = agents.agents.find(item => item.template === 'study-coach');
    const created = await fetch(origin + '/api/conversations', { method: 'POST', headers: { Cookie: authCookie, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ agentId: coach.id }) });
    assert.equal(created.status, 201);
    const conversationId = (await created.json()).conversation.id;
    const remoteCall = source => remoteWindow.webContents.executeJavaScript(source);
    await remoteCall('window.desktopUpdates = []; window.vidyasarthiDesktop.onUpdate(value => window.desktopUpdates.push(value)); undefined;');
    const send = async () => {
      const value = { conversationId, request: { kind: 'chat', turnId: randomUUID(), message: 'Explain recursion using my coursework.' } };
      const accepted = await remoteCall(`window.vidyasarthiDesktop.submit(${JSON.stringify(value)})`);
      assert.equal(accepted.ok, true, accepted.error);
      return value;
    };
    const waitFor = async condition => {
      for (let attempt = 0; attempt < 200; attempt++) { if (await condition()) return; await new Promise(resolve => setTimeout(resolve, 100)); }
      throw new Error('Workspace chat did not reach the expected state.');
    };
    await send();
    await waitFor(async () => {
      const result = await fetch(origin + `/api/conversations/${conversationId}?turn=1`, { headers: { Cookie: authCookie } });
      return (await result.json()).turn?.status === 'completed';
    });
    const updates = await remoteCall('window.desktopUpdates');
    assert.ok(updates.some(value => value.text === 'Recall '));
    assert.ok(updates.some(value => value.phase === 'completed'));
    dropFinalization = true;
    await send();
    await waitFor(async () => (await remoteCall(`window.vidyasarthiDesktop.snapshot(${JSON.stringify(conversationId)})`)).value?.phase === 'pending_sync');
    const beforeRecovery = providerCalls;
    const recovered = await remoteCall(`window.vidyasarthiDesktop.recover(${JSON.stringify(conversationId)})`);
    assert.equal(recovered.ok, true, recovered.error);
    assert.equal(providerCalls, beforeRecovery);
    const recoveredThread = await (await fetch(origin + `/api/conversations/${conversationId}?turn=1`, { headers: { Cookie: authCookie } })).json();
    assert.equal(recoveredThread.turn.status, 'completed');
    assert.equal(recoveredThread.conversation.messages.filter(message => message.role === 'assistant').length, 2);
    assert.equal(leaks, 0);
    const profile = await fetch(origin + '/api/profile', { method: 'PATCH', headers: { Cookie: authCookie, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ onboardingDone: true }) });
    assert.equal(profile.status, 200);
    await remoteWindow.loadURL(origin + '/app/agents?' + new URLSearchParams({ agent: coach.id, conversation: conversationId }));
    await waitFor(async () => remoteCall('Boolean(document.querySelector(".agent-messenger-composer textarea") && !document.querySelector(".agent-messenger-composer textarea").disabled)'));
    await remoteCall('document.querySelector(".agent-messenger-composer textarea").focus()');
    await remoteWindow.webContents.insertText('Explain recursion through the workspace composer.');
    await remoteCall('document.querySelector(".agent-messenger-composer").requestSubmit(); undefined');
    await waitFor(async () => (await fetch(origin + `/api/conversations/${conversationId}?turn=1`, { headers: { Cookie: authCookie } }).then(response => response.json())).conversation.messages.filter(message => message.role === 'assistant').length === 3);
    // New feature tests click the real UI; only provider responses are fixtures.
    const jsonApi = async (route, method, body) => {
      const response = await fetch(origin + route, { method, headers: { Cookie: authCookie, Origin: origin, 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) });
      const data = await response.json(); assert.ok(response.ok, JSON.stringify(data)); return data;
    };
    const subject = (await jsonApi('/api/subjects', 'POST', { name: 'Smoke algorithms' })).subject;
    const note = (await jsonApi('/api/notes', 'POST', { title: 'Smoke recursion notes', content: 'Recursion uses a base case to terminate. Each recursive call solves a smaller instance and returns its result to its caller. Read one chapter and trace each call. '.repeat(3), subjectId: subject.id })).note;
    const assignment = (await jsonApi('/api/tasks', 'POST', { title: 'Smoke assignment', subjectId: subject.id, dueDate: new Date().toISOString() })).task;
    await jsonApi(`/api/assignments/${assignment.id}`, 'PATCH', { sourceIds: [note.id] });
    await jsonApi('/api/profile', 'PATCH', { timeZone: 'Asia/Kolkata' });
    await remoteWindow.loadURL(origin + '/app/files');
    await waitFor(() => remoteCall(`Array.from(document.querySelectorAll('button')).some(b => b.textContent === 'Summarize')`));
    for (const [label, text] of [['Summarize', 'Fixture summary of recursion.'], ['Flashcards', 'What stops recursion?'], ['Quiz', 'What stops recursion?']]) {
      await remoteCall(`Array.from(document.querySelectorAll('button')).find(b => b.textContent === ${JSON.stringify(label)}).click(); undefined`);
      await waitFor(() => remoteCall(`document.body.innerText.includes(${JSON.stringify(text)})`));
      await waitFor(async () => !(await call('desktopProof.status()')).value.busy);
    }
    await remoteWindow.loadURL(origin + `/app/assignments/${assignment.id}`);
    await waitFor(() => remoteCall(`Array.from(document.querySelectorAll('button')).some(b => b.textContent === 'Make a short quiz' && !b.disabled)`));
    await remoteCall(`Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Make a short quiz').click(); undefined`);
    await waitFor(() => remoteCall(`document.body.innerText.includes('Why use a base case?')`));
    const todayWindow = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().endsWith('/ui/today.html'));
    assert.ok(todayWindow);
    const todayCall = source => todayWindow.webContents.executeJavaScript(source);
    const today = await todayCall('todayPanel.refresh()'); assert.equal(today.state, 'ready'); assert.equal(today.summary.timeZone, 'Asia/Kolkata');
    assert.equal(today.summary.progress.total, 1);
    nativeTray.emit('click');
    assert.equal(todayWindow.isVisible(), true);
    await waitFor(() => todayCall(`document.body.innerText.includes('0 of 1 due-today tasks completed')`));
    assert.equal(await todayCall('typeof window.desktopProof'), 'undefined');
    assert.equal(await remoteCall('typeof window.todayPanel'), 'undefined');
    const completed = await remoteCall(`fetch('/api/tasks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: ${JSON.stringify(assignment.id)}, status: 'completed' }) }).then(response => response.ok)`);
    assert.equal(completed, true);
    if (todayWindow.isVisible()) nativeTray.emit('click');
    nativeTray.emit('click');
    await waitFor(() => todayCall(`document.body.innerText.includes('1 of 1 due-today tasks completed')`));
    if (process.env.VIDYASARTHI_TODAY_SCREENSHOT) await writeFile(process.env.VIDYASARTHI_TODAY_SCREENSHOT, (await todayWindow.webContents.capturePage()).toPNG());
    todayWindow.hide();
    assert.equal(todayWindow.isVisible(), false);
    remoteWindow.show(); remoteWindow.focus();
    await remoteCall(`document.querySelector('a[href="/app/today"]').click(); undefined`);
    await waitFor(() => remoteCall(`document.body.innerText.includes('1 of 1 due-today tasks completed')`));
    await remoteCall(`document.querySelector('a[href="/app/agents"]').click(); undefined`);
    await waitFor(() => remoteCall('Boolean(document.querySelector("#run-goal"))'));
    await waitFor(() => remoteCall(`Boolean(document.querySelector('.agent-messenger-composer textarea') && !document.querySelector('.agent-messenger-composer textarea').disabled)`));
    await remoteCall(`(() => { document.querySelector('.agent-messenger-run').open = true; const input = document.querySelector('#run-goal'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Review my next study step'); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await waitFor(() => remoteCall(`document.querySelector('#run-goal').value === 'Review my next study step' && !document.querySelector('#run-goal').parentElement.querySelector('button').disabled`));
    await remoteCall(`document.querySelector('#run-goal').parentElement.querySelector('button').click(); undefined`);
    await waitFor(() => remoteCall(`document.body.innerText.includes('Waiting for approval')`));
    await waitFor(async () => !(await call('desktopProof.status()')).value.busy);
    console.log('PASS: real file summary/flashcard/quiz buttons, assignment practice, workspace planning approval, Today IPC/account timezone/progress and full Today agreement. Provider inference is fixture-based.');
    if (process.env.VIDYASARTHI_SMOKE_HOSTED_MOCK === 'true') {
    const legacy = await fetch(origin + `/api/conversations/${conversationId}`, { method: 'POST', headers: { Cookie: authCookie, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Explain a base case in the browser.' }) });
    assert.equal(legacy.status, 200);
    assert.ok(legacy.headers.get('content-type').includes('text/event-stream'));
    assert.ok((await legacy.text()).includes('"type":"done"'));
    }
    remoteWindow.close();
    assert.equal(remoteWindow.isDestroyed(), false);
    assert.equal(remoteWindow.isVisible(), false);
    assert.equal((await call('desktopProof.removeKey()')).ok, true);
    assert.equal((await call('desktopProof.disconnect()')).ok, true);
    assert.equal((await call('desktopProof.status()')).value.user, null);
    assert.equal(window.isVisible(), true, 'Sign-out returns to account setup.');
    assert.equal((await todayCall('todayPanel.refresh()')).state, 'signed-out');
    console.log('PASS: real Electron pairing, protected storage, model discovery, saved defaults, Codex status, isolated workspace, hide/reopen lifecycle, saved turn, workspace composer submission, streaming, optional browser SSE, dropped-save recovery without inference, and sign-out. Gemini response supplied by deterministic fixture.');
    await rm(projectRoot, { recursive: true, force: true });
    clearTimeout(watchdog);
    app.once('will-quit', () => app.emit('activate'));
    app.quit();
  } catch (error) { clearTimeout(watchdog); const debugWindow = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().startsWith(origin)); if (debugWindow) console.error(await debugWindow.webContents.executeJavaScript('document.body.innerText.slice(-2400)').catch(() => 'Unavailable UI')); console.error(rendererErrors); console.error(error); app.exit(1); }
});
