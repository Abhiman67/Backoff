const api = window.todayPanel;
let serial = 0, lastRefresh, refreshTimer;
const $ = id => document.getElementById(id);
function section(title, items, total, renderItem) {
  const heading = document.createElement('h2'); heading.textContent = `${title} · ${total}`; $('content').append(heading);
  if (!items.length) { const empty = document.createElement('p'); empty.textContent = 'Nothing due here.'; $('content').append(empty); return; }
  const list = document.createElement('ul');
  for (const item of items) {
    const row = document.createElement('li'), detail = document.createElement('span');
    row.textContent = item.title; detail.className = 'detail'; detail.textContent = renderItem(item); row.append(detail); list.append(row);
  }
  $('content').append(list);
  if (total > items.length) { const more = document.createElement('p'); more.textContent = `${total - items.length} more in the workspace`; $('content').append(more); }
}
function render(value, current) {
  if (current !== serial) return;
  $('content').replaceChildren(); $('message').textContent = '';
  if (value.state !== 'ready') {
    if (value.state === 'signed-out') lastRefresh = undefined;
    $('connection').textContent = value.state === 'signed-out' ? 'Signed out' : 'Connection unavailable';
    $('message').textContent = value.error || 'Connect to refresh your workspace.';
    $('updated').textContent = lastRefresh ? `Last refreshed ${new Date(lastRefresh).toLocaleTimeString()}` : 'No summary loaded';
    return;
  }
  const summary = value.summary; lastRefresh = summary.refreshedAt;
  $('connection').textContent = `${value.user.name} · ${summary.timeZone} · ${value.offline ? 'Offline · ' : ''}${value.provider === 'codex' ? 'Codex CLI' : 'Gemini'} · ${value.configured}`;
  const progress = document.createElement('p'); progress.textContent = `${summary.progress.completed} of ${summary.progress.total} due-today tasks completed`; $('content').append(progress);
  const bar = document.createElement('progress'); bar.max = summary.progress.total || 1; bar.value = summary.progress.completed; bar.setAttribute('aria-label', progress.textContent); $('content').append(bar);
  const time = iso => new Date(iso).toLocaleString([], { timeZone: summary.timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  section('Overdue', summary.overdue, summary.counts.overdue, item => `${time(item.dueDate)} · ${item.priority}`);
  section('Due today', summary.dueToday, summary.counts.dueToday, item => `${time(item.dueDate)} · ${item.priority}`);
  section('Revision sessions', summary.sessions, summary.counts.sessions, item => `${time(item.scheduledFor)} · ${item.durationMin} min · ${item.subjectName}`);
  if (!value.offline) refreshTimer = setTimeout(() => void refresh(), Math.min(60000, Math.max(1000, new Date(summary.end).getTime() - Date.now() + 200)));
  $('updated').textContent = `Last refreshed ${new Date(lastRefresh).toLocaleTimeString()}`;
}
async function refresh() {
  const current = ++serial;
  clearTimeout(refreshTimer);
  $('content').replaceChildren(); $('message').textContent = ''; $('connection').textContent = 'Refreshing workspace…'; $('refresh').disabled = true;
  try { render(await api.refresh(), current); }
  catch { if (current === serial) { $('connection').textContent = 'Connection unavailable'; $('message').textContent = 'Refresh to try again.'; } }
  finally { if (current === serial) $('refresh').disabled = false; }
}
$('refresh').onclick = () => void refresh();
$('workspace').onclick = () => void api.workspace();
$('settings').onclick = () => void api.settings();
api.onRefresh(() => void refresh());
api.onData(value => { const current = ++serial; render(value, current); $('refresh').disabled = false; });
window.addEventListener('online', () => void refresh());
window.addEventListener('offline', () => { serial++; $('content').replaceChildren(); $('connection').textContent = 'Offline · checking saved summary'; $('refresh').disabled = false; });
