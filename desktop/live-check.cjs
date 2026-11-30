// Public synthetic input only. Never load .env or print a provider credential.
const { codex, codexStatus, gemini } = require('./providers.cjs');
const { writeFile } = require('node:fs/promises');
async function main() {
  const provider = process.argv.includes('--gemini') ? 'gemini' : 'codex';
  const input = { system: 'This is a connectivity check. Do not run commands, read files, or change anything. Reply only VIDYASARTHI_LIVE_OK.', message: 'Return the requested connectivity marker.', context: 'Public synthetic test. No student data.', history: [] };
  let result;
  try {
    const signal = AbortSignal.timeout(60000);
    if (provider === 'codex') {
      const status = await codexStatus(undefined, signal);
      if (status.kind !== 'ready') throw new Error(`Codex status: ${status.kind}`);
      const reply = await codex({ input, signal, executable: status.executable });
      if (reply.trim() !== 'VIDYASARTHI_LIVE_OK') throw new Error('The live response did not match the connectivity marker.');
      result = { provider, state: 'passed', version: status.version };
    } else {
      if (!process.env.VIDYASARTHI_LIVE_GEMINI_KEY || !process.env.VIDYASARTHI_LIVE_GEMINI_MODEL) throw new Error('No explicit live Gemini key and model supplied. Set VIDYASARTHI_LIVE_GEMINI_KEY and VIDYASARTHI_LIVE_GEMINI_MODEL without logging them.');
      const reply = await gemini({ key: process.env.VIDYASARTHI_LIVE_GEMINI_KEY, model: process.env.VIDYASARTHI_LIVE_GEMINI_MODEL, input, signal });
      if (reply.trim() !== 'VIDYASARTHI_LIVE_OK') throw new Error('The live response did not match the connectivity marker.');
      result = { provider, state: 'passed', model: process.env.VIDYASARTHI_LIVE_GEMINI_MODEL };
    }
  } catch (error) { result = { provider, state: 'not-verified', reason: error.message.slice(0, 300) }; process.exitCode = 1; }
  result.checkedAt = new Date().toISOString();
  if (process.env.VIDYASARTHI_LIVE_REPORT) await writeFile(process.env.VIDYASARTHI_LIVE_REPORT, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(result));
}
main();
