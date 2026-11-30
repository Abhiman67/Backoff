// Checks actual process exit with a signed-in disposable workspace.
const assert = require('node:assert/strict');
const { app, BrowserWindow, session, Menu } = require('electron');
const { randomUUID } = require('node:crypto');
const origin = process.env.VIDYASARTHI_SERVICE_URL;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin || '') || !process.env.VIDYASARTHI_USER_DATA?.startsWith('/tmp/')) throw new Error('Use a disposable loopback service and /tmp user data.');
app.setPath('userData', process.env.VIDYASARTHI_USER_DATA);
for (const name of ['before-quit', 'will-quit', 'quit', 'window-all-closed']) app.on(name, () => console.log('Lifecycle:', name));
setTimeout(() => { console.error('FAIL: signed-in app did not exit'); app.exit(1); }, 45000).unref();
app.whenReady().then(async () => {
  try {
    const jar = new Map();
    async function request(path, body, form = false) {
      const response = await fetch(origin + path, {
        method: body ? (path === '/api/profile' ? 'PATCH' : 'POST') : 'GET', redirect: 'manual',
        headers: { Origin: origin, Cookie: [...jar].map(([k,v]) => `${k}=${v}`).join('; '), 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
        ...(body ? { body: form ? new URLSearchParams(body).toString() : JSON.stringify(body) } : {}),
      });
      for (const cookie of response.headers.getSetCookie()) { const pair=cookie.split(';')[0], i=pair.indexOf('='); jar.set(pair.slice(0,i),pair.slice(i+1)); }
      assert.ok(response.status < 400, `${path}: ${response.status}`);
      return response;
    }
    const email=`${randomUUID()}@quit-fixture.test`, password='Quit-fixture-only-123';
    await request('/api/auth/signup', { name:'Quit Fixture', email, password });
    const { csrfToken } = await (await request('/api/auth/csrf')).json();
    await request('/api/auth/callback/credentials', { csrfToken,email,password,callbackUrl:origin+'/app' },true);
    await request('/api/profile', { onboardingDone:true });
    const { serviceConfig } = require('./config.cjs');
    const isolated=session.fromPartition(serviceConfig({ packaged:false,serviceUrl:origin }).partition);
    for (const [name,value] of jar) await isolated.cookies.set({url:origin,name,value});
    app.on('browser-window-created', (_event, window) => {
      window.on('closed', () => console.log('Window closed'));
      window.webContents.on('will-prevent-unload', () => console.log('Renderer prevented unload'));
    });
    require('./main.cjs');
    const deadline=Date.now()+25000;
    while (Date.now()<deadline) {
      const workspace=BrowserWindow.getAllWindows().find(window=>window.webContents.getURL().startsWith(origin) && window.isVisible());
      if (workspace) { console.log('Signed-in workspace is visible; requesting Quit.');
        if (process.env.VIDYASARTHI_QUIT_RACE === 'true') {
          let shuttingDown = false;
          app.on('before-quit', () => { shuttingDown = true; });
          app.on('browser-window-created', () => {
            if (shuttingDown) { console.error('FAIL: a delayed activation created a window during shutdown'); app.exit(1); }
          });
          const network = isolated.fetch.bind(isolated);
          isolated.fetch = async (...args) => {
            const response = await network(...args);
            await new Promise(resolve => setTimeout(resolve, 100));
            return response;
          };
          // Hold the native process after windows close so a pending account read can settle.
          app.once('will-quit', event => { event.preventDefault(); setTimeout(() => app.quit(), 400); });
          app.emit('activate');
        }
        if (process.env.VIDYASARTHI_QUIT_NATIVE === 'true') Menu.sendActionToFirstResponder('terminate:');
        else app.quit();
        return; }
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw new Error('Signed-in workspace did not open');
  } catch(error) { console.error(error); app.exit(1); }
});
