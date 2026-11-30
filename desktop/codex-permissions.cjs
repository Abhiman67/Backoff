const { realpath } = require('node:fs/promises');
const path = require('node:path');
async function codexPermissions(cwd, executable, { writable = false } = {}) {
  const runtime = path.dirname(await realpath(executable));
  const filesystem = `{ ":root" = "none", ":minimal" = "read", ":slash_tmp" = "none", ":tmpdir" = "none", ${JSON.stringify(runtime)} = "read", ${JSON.stringify(await realpath(cwd))} = "${writable ? 'write' : 'read'}", ${JSON.stringify(path.join(await realpath(cwd), '.git'))} = "none", ${JSON.stringify(path.join(await realpath(cwd), '.codex'))} = "none" }`;
  return ['-c', 'approval_policy="never"', '-c', 'default_permissions="vidyasarthi_chat"', '-c', `permissions.vidyasarthi_chat.filesystem=${filesystem}`, '-c', 'permissions.vidyasarthi_chat.network.enabled=false'];
}
module.exports = { codexPermissions };
