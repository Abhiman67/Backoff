const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { utilityProcess } = require('electron');
const { setTimeout: delay } = require('node:timers/promises');
const { once } = require('node:events');
const path = require('node:path');

const MAX_API_BODY = 80 * 1024 * 1024;

async function freePort() {
  const server = http.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function collect(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_API_BODY) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function headersForApi(request, origin) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined || ['host', 'connection', 'content-length', 'cookie', 'origin', 'referer', 'accept-encoding', 'authorization'].includes(key.toLowerCase())) continue;
    if (Array.isArray(value)) headers.set(key, value.join(', '));
    else headers.set(key, value);
  }
  headers.set('Origin', origin);
  headers.set('Referer', `${origin}/app`);
  return headers;
}

function copyApiHeaders(response, localOrigin, serviceOrigin) {
  const result = {};
  for (const name of ['content-type', 'content-disposition', 'cache-control', 'www-authenticate', 'retry-after']) {
    const value = response.headers.get(name);
    if (value) result[name] = value;
  }
  const location = response.headers.get('location');
  if (location) {
    try {
      const url = new URL(location, serviceOrigin);
      result.location = url.origin === serviceOrigin ? `${localOrigin}${url.pathname}${url.search}${url.hash}` : url.href;
    } catch { result.location = location; }
  }
  return result;
}

async function proxyApi(request, response, { session, serviceOrigin, localOrigin }) {
  if (!['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE' }).end();
    return;
  }
  if (request.headers.origin && request.headers.origin !== localOrigin) {
    response.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Cross-origin workspace request denied.' }));
    return;
  }
  const destination = new URL(request.url, serviceOrigin);
  if (destination.origin !== serviceOrigin || !destination.pathname.startsWith('/api/')) {
    response.writeHead(404).end();
    return;
  }
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await collect(request);
  const remote = await session.fetch(destination.href, {
    method: request.method,
    headers: headersForApi(request, serviceOrigin),
    ...(body ? { body } : {}),
    redirect: 'manual',
    signal: AbortSignal.timeout(120_000),
  });
  response.writeHead(remote.status, copyApiHeaders(remote, localOrigin, serviceOrigin));
  if (!remote.body || request.method === 'HEAD') { response.end(); return; }
  const reader = remote.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!response.write(Buffer.from(value))) await new Promise(resolve => response.once('drain', resolve));
    }
    response.end();
  } catch (error) {
    response.destroy(error);
  } finally { reader.releaseLock(); }
}

function proxyNext(request, response, port) {
  const headers = { ...request.headers, host: `127.0.0.1:${port}`, 'x-forwarded-host': request.headers.host, 'x-forwarded-proto': 'http' };
  const upstream = http.request({ host: '127.0.0.1', port, path: request.url, method: request.method, headers }, result => {
    response.writeHead(result.statusCode || 502, result.headers);
    result.pipe(response);
  });
  upstream.on('error', error => { if (!response.headersSent) response.writeHead(502, { 'Content-Type': 'text/plain' }); response.end(`Local workspace server error: ${error.message}`); });
  request.pipe(upstream);
}

async function startLocalWorkspace({ webRoot, session, serviceOrigin }) {
  const nextPort = await freePort();
  const serverPath = path.join(webRoot, 'server.js');
  const env = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL', 'LC_CTYPE']
    .filter(key => process.env[key])
    .map(key => [key, process.env[key]]));
  const child = utilityProcess.fork(serverPath, [], {
    cwd: webRoot,
    env: { ...env, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(nextPort), NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_VIDYASARTHI_DESKTOP: '1', VIDYASARTHI_DESKTOP_BUILD: '1', AUTH_SECRET: randomBytes(32).toString('base64url') },
    stdio: ['ignore', 'pipe', 'pipe'],
    serviceName: 'VidyaSarthi Workspace',
  });
  let output = '';
  const rememberOutput = stream => stream.setEncoding('utf8').on('data', chunk => { output = (output + chunk).slice(-8000); });
  rememberOutput(child.stdout);
  rememberOutput(child.stderr);
  let exited;
  child.once('exit', code => { exited = new Error(`Local Next.js server exited (${code}). ${output}`); });
  const stopChild = async () => {
    if (exited) return;
    const finished = once(child, 'exit');
    child.kill();
    await Promise.race([finished, delay(3000)]);
  };

  const nextOrigin = `http://127.0.0.1:${nextPort}`;
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (exited) throw exited;
    try {
      const result = await fetch(`${nextOrigin}/`, { signal: AbortSignal.timeout(500) });
      if (result.status) { ready = true; break; }
    } catch { await delay(200); }
  }
  if (!ready) { await stopChild(); throw new Error(`Local Next.js server did not become ready. ${output}`); }
  try {
    const page = await fetch(`${nextOrigin}/app`, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
    if (!page.ok) {
      const location = page.headers.get('location');
      const detail = location ? ` Redirected to ${location}.` : '';
      const body = (await page.text()).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 1200);
      throw new Error(`Local Next.js /app route returned ${page.status}.${detail} ${body} ${output}`);
    }
  } catch (error) {
    await stopChild();
    throw error instanceof Error ? error : new Error(`Local Next.js /app route failed. ${output}`);
  }

  const gateway = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname.startsWith('/api/')) {
      void proxyApi(request, response, { session, serviceOrigin, localOrigin }).catch(error => {
        if (response.headersSent) { response.destroy(error); return; }
        const status = Number.isInteger(error.status) ? error.status : 502;
        response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ error: error.message || 'Workspace service unavailable.' }));
      });
      return;
    }
    proxyNext(request, response, nextPort);
  });
  await new Promise((resolve, reject) => gateway.once('error', reject).listen(0, '127.0.0.1', resolve));
  const address = gateway.address();
  const localOrigin = `http://127.0.0.1:${address.port}`;
  return {
    origin: localOrigin,
    stop: async () => {
      await new Promise(resolve => gateway.close(resolve));
      await stopChild();
    },
  };
}

module.exports = { startLocalWorkspace };
