// Navigation proof against a disposable loopback service only.
const { app, BrowserWindow, session } = require('electron');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const origin = process.env.VIDYASARTHI_SERVICE_URL;
const userData = process.env.VIDYASARTHI_USER_DATA;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin || '') || !userData?.startsWith('/tmp/')) throw new Error('Requires loopback service and disposable /tmp user data.');
app.setPath('userData', userData);
app.whenReady().then(async () => {
  console.log("Navigation fixture started");
  const timeout = setTimeout(() => app.exit(1), 180000);
  try {
    const jar = new Map();
    async function request(path, body, form = false) {
      console.log('Fixture request', path);
      const response = await fetch(origin + path, {
        method: body ? (path === '/api/profile' ? 'PATCH' : 'POST') : 'GET', redirect: 'manual',
        headers: { Origin: origin, Cookie: [...jar].map(([k,v]) => `${k}=${v}`).join('; '), 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
        ...(body ? { body: form ? new URLSearchParams(body).toString() : JSON.stringify(body) } : {}),
      });
      for (const cookie of response.headers.getSetCookie()) {
        const pair = cookie.split(';')[0], index = pair.indexOf('='); jar.set(pair.slice(0,index),pair.slice(index+1));
      }
      assert.ok(response.status < 400, `${path}: ${response.status} ${await response.clone().text()}`);
      return response;
    }
    const email = `${randomUUID()}@navigation.test`, password = 'Navigation-fixture-only-123';
    await request('/api/auth/signup', { name: 'Navigation Fixture', email, password });
    const { csrfToken } = await (await request('/api/auth/csrf')).json();
    await request('/api/auth/callback/credentials', { email, password, csrfToken, callbackUrl: origin + '/app' }, true);
    await request('/api/profile', { onboardingDone: true });
    await request('/api/agents/ensure', { template: 'study-coach' });
    const { task } = await (await request('/api/tasks', { title: 'Navigation fixture task', dueDate: new Date().toISOString() })).json();
    const { project } = await (await request('/api/projects', { name: 'Navigation fixture project' })).json();
    const { subject } = await (await request('/api/subjects', { name: 'Navigation fixture subject', topics: ['Fixture topic'] })).json();
    const { note } = await (await request('/api/notes', { title: 'Navigation fixture note', content: '# Fixture note' })).json();
    await request('/api/notes', { title: 'Navigation linked note', content: 'Related: [[Navigation fixture note]]' });
    const { goal } = await (await request('/api/career/goals', { title: 'Navigation fixture career goal', targetRole: 'Product designer' })).json();
    const { agents } = await (await request('/api/agents?view=roster')).json();
    const studyCoach = agents.find(agent => agent.template === 'study-coach');
    assert.ok(studyCoach, 'Study Coach fixture must exist.');
    const isolated = session.fromPartition(`navigation-${randomUUID()}`);
    for (const [name,value] of jar) await isolated.cookies.set({ url: origin, name, value });
    const calls = [], errors = [], expectedClassroomDisconnects = [];
    isolated.webRequest.onCompleted((details) => {
      if (details.url.startsWith(origin + '/api/')) {
        const pathname = new URL(details.url).pathname;
        calls.push({ path: pathname + new URL(details.url).search, method: details.method, status: details.statusCode });
        if (details.statusCode === 404 && ['/api/integrations/classroom/courses', '/api/integrations/classroom/materials'].includes(pathname)) expectedClassroomDisconnects.push(pathname);
        else if (details.statusCode >= 400) errors.push(`${details.statusCode} ${details.url}`);
      }
    });
    const window = new BrowserWindow({ show: false, webPreferences: { session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    window.webContents.on('render-process-gone', (_event, details) => errors.push(details.reason));
    const js = (code) => window.webContents.executeJavaScript(code);
    async function waitFor(code) {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        if (await js(code)) return;
        await new Promise(resolve => setTimeout(resolve, 40));
      }
      throw new Error(`Timed out: ${code}; ${await js('document.body.innerText.slice(0,1500)')}`);
    }
    async function visit(path, ready) {
      console.log('Visit', path);
      await js(`document.querySelector('.dash-nav a[href="${path}"]').click()`);
      await waitFor(`location.pathname === ${JSON.stringify(path)} && (${ready})`);
    }
    async function visitNested(path, ready = '!!document.querySelector("h1")') {
      console.log('Visit', path);
      await window.loadURL(origin + path);
      await waitFor(`location.pathname === ${JSON.stringify(path)} && (${ready})`);
    }
    await window.loadURL(origin + '/app/projects');
    await waitFor('document.body.innerText.includes("Navigation fixture project")');
    const projectCalls = () => calls.filter(call => call.method === 'GET' && call.path === '/api/projects').length;
    const initial = projectCalls();
    await visit('/app/tasks', 'document.body.innerText.includes("Navigation fixture task")');
    await visit('/app/projects', 'document.body.innerText.includes("Navigation fixture project")');
    assert.equal(projectCalls(), initial, 'Revisiting Projects must reuse its recent list.');
    // Exercise a real UI mutation, then revisit both affected tabs.
    await js(`(() => { const input = document.querySelector('#project-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Created during navigation proof'); input.dispatchEvent(new Event('input', { bubbles:true })); })()`);
    await js(`Array.from(document.querySelectorAll('button')).find(button => button.textContent.includes('New project')).click()`);
    await waitFor('document.body.innerText.includes("Created during navigation proof")');
    assert.ok(projectCalls() > initial, 'A project write must refresh its list.');
    await visit('/app/tasks', 'document.body.innerText.includes("Navigation fixture task")');
    await visit('/app/projects', 'document.body.innerText.includes("Created during navigation proof")');
    await visit('/app/learning', 'document.body.innerText.includes("Navigation fixture subject")');
    await visit('/app/knowledge', 'document.body.innerText.includes("Navigation fixture note")');
    await visit('/app/career', '!!document.querySelector("h1")');
    await visit('/app/responsibilities', '!!document.querySelector("h1")');
    await visit('/app/settings', '!!document.querySelector("h1")');
    await visit('/app/today', 'document.body.innerText.includes("Navigation fixture task")');
    await visit('/app/agents', '!!document.querySelector("h1")');
    for (const path of [
      '/app/projects/new',
      `/app/projects/${project.id}`,
      `/app/learning/${subject.id}`,
      `/app/assignments/${task.id}`,
      `/app/agents/${studyCoach.id}`,
      `/app/career/${goal.id}`,
      [`/app/classroom/${subject.id}`, 'document.body.innerText.includes("Google Classroom is not connected")'],
      '/app/knowledge/graph',
      '/app/knowledge/folders',
      '/app/knowledge/templates',
      `/app/knowledge/${note.id}/history`,
      '/app/settings/profile',
      '/app/settings/integrations',
      '/app/settings/memory',
      '/app/settings/privacy',
      '/app/settings/audit',
      '/app/approvals',
      '/app/notifications',
      '/app/progress',
      '/app/files',
      '/app/usage',
    ]) await visitNested(...(Array.isArray(path) ? path : [path]));
    await visit('/app', 'document.body.innerText.includes("Navigation fixture task")');
    await new Promise(resolve => setTimeout(resolve, 1000));
    assert.deepEqual(errors, []);
    assert.equal(expectedClassroomDisconnects.length, 2, 'The unconnected Classroom page must report both required connections as unavailable.');
    const publicSession = session.fromPartition(`public-navigation-${randomUUID()}`);
    const publicErrors = [];
    publicSession.webRequest.onCompleted((details) => {
      if (details.url.startsWith(origin + '/api/') && details.statusCode >= 400) publicErrors.push(`${details.statusCode} ${details.url}`);
    });
    const publicWindow = new BrowserWindow({ show: false, webPreferences: { session: publicSession, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    publicWindow.webContents.on('render-process-gone', (_event, details) => publicErrors.push(details.reason));
    const publicJs = (code) => publicWindow.webContents.executeJavaScript(code);
    async function visitPublic(path, ready = 'document.body.innerText.length > 50') {
      console.log('Visit public', path);
      await publicWindow.loadURL(origin + path);
      await waitForPublic(`location.pathname === ${JSON.stringify(path)} && (${ready})`);
    }
    async function waitForPublic(code) {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        if (await publicJs(code)) return;
        await new Promise(resolve => setTimeout(resolve, 40));
      }
      throw new Error(`Timed out: ${code}; ${await publicJs('document.body.innerText.slice(0,1500)')}`);
    }
    for (const path of [
      '/', '/agents', '/how-it-works', '/pricing', '/prototype', '/login', '/signup',
      '/forgot-password', '/invite/accept', '/privacy', '/terms', '/security', '/accessibility',
    ]) await visitPublic(path);
    await visitPublic('/status', 'document.body.innerText.includes("Operational")');
    await publicWindow.loadURL(origin + '/app');
    await waitForPublic('location.pathname === "/login"');
    assert.deepEqual(publicErrors, []);
    console.log(JSON.stringify({ result:'PASS', checks:['all ten sidebar destinations','21 nested workspace routes rendered including disconnected Classroom state','populated task/project/subject/note pages','repeat visit avoids project list request','UI write invalidates lists','new data survives cross-tab revisit','14 public pages rendered','signed-out /app redirects to sign-in','no unexpected API failures'], apiRequests:calls.length, expectedClassroomDisconnects:expectedClassroomDisconnects.length, publicApiErrors:publicErrors.length }, null, 2));
    publicWindow.destroy();
    clearTimeout(timeout); window.destroy(); app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
