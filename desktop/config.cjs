const { z } = require('zod');

function serviceConfig({ packaged, serviceUrl }) {
  const url = new URL(serviceUrl || (packaged ? '' : 'http://localhost:3000'));
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('Use a service origin without a path or credentials.');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && !packaged && url.protocol === 'http:')) throw new Error('The service must use HTTPS. HTTP is allowed only for local development.');
  return { origin: url.origin, partition: `persist:vidyasarthi-${packaged ? 'release' : 'development'}-${require('node:crypto').createHash('sha256').update(url.origin).digest('hex').slice(0, 16)}` };
}

const operations = {
  status: z.undefined(), connect: z.undefined(), disconnect: z.undefined(), workspace: z.undefined(), cancel: z.undefined(),
  saveKey: z.object({ key: z.string().trim().min(20).max(512) }).strict(),
  removeKey: z.undefined(), recoverWorkspace: z.undefined(), discardWorkspace: z.undefined(), checkGemini: z.undefined(), checkCodex: z.undefined(), chooseCodex: z.undefined(),
  preferences: z.object({ provider: z.enum(['gemini', 'codex']), model: z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/).optional() }).strict(),
  projectChoose: z.undefined(),
  projectRun: z.object({ mode: z.enum(['review', 'propose']), message: z.string().trim().min(1).max(4000), allowCommands: z.literal(true) }).strict(),
  projectApply: z.object({ proposalId: z.string().uuid() }).strict(),
  projectRestore: z.object({ proposalId: z.string().uuid() }).strict(),
  projectDiscard: z.object({ proposalId: z.string().uuid(), keepCurrent: z.boolean() }).strict(),
  run: z.object({ message: z.string().trim().min(1).max(4000) }).strict(),
};
function trustedSender(event, window, pageUrl) {
  return Boolean(window && !window.isDestroyed() && event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === pageUrl);
}
module.exports = { serviceConfig, operations, trustedSender };
