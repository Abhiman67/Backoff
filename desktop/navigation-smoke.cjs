// Production-mode navigation proof against a disposable loopback service only.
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
    await request('/api/tasks', { title: 'Navigation fixture task', dueDate: new Date().toISOString() });
    await request('/api/projects', { name: 'Navigation fixture project' });
    await request('/api/subjects', { name: 'Navigation fixture subject' });
    await request('/api/notes', { title: 'Navigation fixture note', content: '# Fixture note' });
    const isolated = session.fromPartition(`navigation-${randomUUID()}`);
    for (const [name,value] of jar) await isolated.cookies.set({ url: origin, name, value });
    const calls = [], errors = [];
    isolated.webRequest.onCompleted((details) => {
      if (details.url.startsWith(origin + '/api/')) {
        calls.push({ path: new URL(details.url).pathname + new URL(details.url).search, method: details.method, status: details.statusCode });
        if (details.statusCode >= 400) errors.push(`${details.statusCode} ${details.url}`);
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
    await visit('/app', 'document.body.innerText.includes("Navigation fixture task")');
    await new Promise(resolve => setTimeout(resolve, 1000));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ result:'PASS', checks:['all ten sidebar destinations','populated task/project/subject/note pages','repeat visit avoids project list request','UI write invalidates lists','new data survives cross-tab revisit','no failed API responses'], apiRequests:calls.length }, null, 2));
    clearTimeout(timeout); window.destroy(); app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
