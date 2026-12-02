const { mkdir, readFile, rename, rm, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { z } = require('zod');
const { summary: todaySummary } = require('./today.cjs');

const taskSchema = z.object({
  id: z.string().max(200),
  title: z.string().max(1000),
  status: z.string().max(40),
  priority: z.string().max(40),
  dueDate: z.string().datetime().nullable().optional(),
  projectId: z.string().max(200).nullable().optional(),
  subjectId: z.string().max(200).nullable().optional(),
});
const projectSchema = z.object({
  id: z.string().max(200),
  name: z.string().max(1000),
  description: z.string().max(10000).optional().default(''),
  type: z.string().max(40),
  targetDate: z.string().datetime().nullable().optional(),
  tasks: z.array(z.object({ status: z.string().max(40) })).max(100).default([]),
});
const snapshotSchema = z.object({
  user: z.object({ id: z.string().max(200), name: z.string().max(300), email: z.string().max(320) }),
  savedAt: z.string().datetime(),
  tasks: z.array(taskSchema).max(100),
  projects: z.array(projectSchema).max(100),
  today: todaySummary,
});
const taskListSchema = z.object({ tasks: z.array(taskSchema).max(101) });
const projectListSchema = z.object({ projects: z.array(projectSchema).max(101) });
function settledValue(result) { if (result.status === 'rejected') throw result.reason; return result.value; }

function todayFromTasks(tasks, now = new Date()) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const active = tasks.filter(task => !['completed', 'cancelled'].includes(task.status) && task.dueDate);
  const overdue = active.filter(task => new Date(task.dueDate).getTime() < start);
  const dueToday = active.filter(task => { const due = new Date(task.dueDate).getTime(); return due >= start && due < end; });
  const completed = tasks.filter(task => task.status === 'completed' && task.dueDate && new Date(task.dueDate).getTime() >= start && new Date(task.dueDate).getTime() < end).length;
  return todaySummary.parse({
    date, timeZone, refreshedAt: now.toISOString(), start: new Date(start).toISOString(), end: new Date(end).toISOString(),
    progress: { completed, total: completed + dueToday.length },
    counts: { overdue: overdue.length, dueToday: dueToday.length, sessions: 0 },
    overdue: overdue.slice(0, 20).map(task => ({ id: task.id, title: task.title, dueDate: task.dueDate, priority: task.priority })),
    dueToday: dueToday.slice(0, 20).map(task => ({ id: task.id, title: task.title, dueDate: task.dueDate, priority: task.priority })),
    sessions: [],
  });
}

function createWorkspaceData({ root, safeStorage, account, service }) {
  const cachePath = path.join(root, 'workspace-cache.enc');
  let loaded;
  let writing = Promise.resolve();
  let generation = 0;

  async function readCache() {
    if (loaded) return loaded;
    loaded = (async () => {
      if (!safeStorage.isEncryptionAvailable()) return null;
      try {
        const encrypted = await readFile(cachePath);
        return snapshotSchema.parse(JSON.parse(safeStorage.decryptString(encrypted)));
      } catch { return null; }
    })();
    return loaded;
  }

  async function save(snapshot) {
    if (!safeStorage.isEncryptionAvailable()) return;
    const validated = snapshotSchema.parse(snapshot);
    const encrypted = safeStorage.encryptString(JSON.stringify(validated));
    writing = writing.then(async () => {
      await mkdir(root, { recursive: true });
      const temp = `${cachePath}.${process.pid}.tmp`;
      await writeFile(temp, encrypted, { mode: 0o600 });
      await rename(temp, cachePath);
    });
    await writing;
    loaded = Promise.resolve(validated);
  }

  async function refresh() {
    const current = generation;
    try {
      const user = await account();
      const [taskResult, projectResult, todayResult] = await Promise.allSettled([
        service('/api/tasks?take=100'),
        service('/api/projects?take=100'),
        service('/api/desktop/today'),
      ]);
      const old = await readCache();
      const cached = old?.user.id === user.id ? old : null;
      const warnings = [];
      let tasks, projects, today, tasksFresh = true;
      try { tasks = taskListSchema.parse(settledValue(taskResult)).tasks.slice(0, 100); }
      catch (error) {
        if (!cached) throw new Error(`Tasks: ${error.message}`);
        tasks = cached.tasks; tasksFresh = false; warnings.push('Tasks could not be refreshed. Showing the saved copy.');
      }
      try { projects = projectListSchema.parse(settledValue(projectResult)).projects.slice(0, 100); }
      catch {
        projects = cached?.projects || []; warnings.push('Projects could not be refreshed. Showing the saved copy.');
      }
      try { today = todaySummary.parse(settledValue(todayResult)); }
      catch { today = todayFromTasks(tasks); warnings.push('Today’s progress is estimated from the synced task list.'); }
      const snapshot = snapshotSchema.parse({
        user,
        savedAt: new Date().toISOString(),
        tasks,
        projects,
        today,
      });
      if (current !== generation) return { state: 'signed-out', user: null, tasks: [], projects: [], today: null };
      if (tasksFresh) await save(snapshot);
      return { state: 'ready', connection: tasksFresh ? 'online' : 'partial', syncWarning: warnings.join(' '), ...snapshot };
    } catch (error) {
      if (error.code === 'SIGNED_OUT') return { state: 'signed-out', user: null, tasks: [], projects: [], today: null };
      const cached = await readCache();
      if (cached) return { state: 'ready', connection: 'offline', ...cached };
      return { state: 'unavailable', user: null, tasks: [], projects: [], today: null, error: error instanceof z.ZodError ? 'The service returned workspace data in a format this app does not recognize.' : `Workspace sync failed: ${error.message}` };
    }
  }

  async function cached() {
    const current = generation;
    const snapshot = await readCache();
    return snapshot && current === generation ? { state: 'ready', connection: 'offline', ...snapshot } : null;
  }

  async function completeTask(taskId) {
    const id = z.string().min(1).max(200).parse(taskId);
    const user = await account();
    const cached = await readCache();
    if (cached && cached.user.id !== user.id) throw new Error('Refresh the workspace for this account before changing tasks.');
    await service('/api/tasks', { id, status: 'completed' }, undefined, 'PATCH');
    if (cached) {
      const task = cached.tasks.find(item => item.id === id);
      if (task) task.status = 'completed';
      cached.savedAt = new Date().toISOString();
      await save(cached);
    }
    return refresh();
  }

  async function createTask(title) {
    const cleanTitle = z.string().trim().min(1).max(500).parse(title);
    const user = await account();
    const result = await service('/api/tasks', { title: cleanTitle, priority: 'medium' }, undefined, 'POST');
    const created = taskSchema.parse(result.task);
    const cached = await readCache();
    if (cached) {
      if (cached.user.id !== user.id) throw new Error('Refresh the workspace for this account before changing tasks.');
      cached.tasks.unshift(created);
      cached.tasks = cached.tasks.slice(0, 100);
      cached.savedAt = new Date().toISOString();
      await save(cached);
    }
    return refresh();
  }

  async function clear() {
    generation++;
    await writing;
    await rm(cachePath, { force: true });
    loaded = Promise.resolve(null);
  }

  return { refresh, cached, completeTask, createTask, readCache, clear };
}

module.exports = { createWorkspaceData, snapshotSchema };
