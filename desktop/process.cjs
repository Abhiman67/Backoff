const { spawn } = require('node:child_process');
const { homedir, tmpdir } = require('node:os');

function captureProcess(executable, args, { signal, cwd, input = '', onEvent = () => {}, onStdout = () => {}, timeoutMs = 180000 }) {
  if (signal?.aborted) return Promise.reject(new Error('Run cancelled.'));
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd, shell: false, detached: process.platform !== 'win32',
      env: { HOME: homedir(), PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin', TMPDIR: tmpdir(), LANG: 'en_US.UTF-8' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '', size = 0, stopped, finished = false, killTimer;
    const sendSignal = name => {
      if (!child.pid) return;
      try { process.kill(-child.pid, name); } catch { child.kill(name); }
    };
    const stop = reason => {
      if (finished || stopped) return;
      stopped = reason;
      sendSignal('SIGTERM');
      killTimer = setTimeout(() => sendSignal('SIGKILL'), 1500);
    };
    const abort = () => stop('Run cancelled.');
    const timeout = setTimeout(() => stop('The process timed out. Try again or check Codex in Terminal.'), timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    const collect = target => chunk => {
      size += Buffer.byteLength(chunk);
      if (size > 2 * 1024 * 1024) { stop('Process output exceeded the limit.'); return; }
      if (target === 'stdout') { stdout += chunk; onEvent(); try { onStdout(chunk); } catch { stop('The provider returned an invalid event stream.'); } } else stderr += chunk;
    };
    child.stdout.setEncoding('utf8').on('data', collect('stdout'));
    child.stderr.setEncoding('utf8').on('data', collect('stderr'));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
    const cleanup = () => {
      finished = true;
      clearTimeout(timeout);
      if (!stopped) clearTimeout(killTimer);
      signal?.removeEventListener('abort', abort);
    };
    child.on('error', () => { cleanup(); reject(new Error('Could not launch Codex CLI. Check the installation.')); });
    child.on('close', code => {
      cleanup();
      if (stopped) reject(new Error(stopped)); else resolve({ code, stdout, stderr });
    });
    if (signal?.aborted) abort();
  });
}
async function execute(executable, args, options) {
  const result = await captureProcess(executable, args, options);
  if (result.code !== 0) throw new Error('Codex did not complete. Check its sign-in and sandbox configuration in Terminal.');
  return result.stdout;
}
module.exports = { execute, captureProcess };
