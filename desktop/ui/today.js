const api = window.todayPanel;
let serial = 0, lastRefresh, refreshTimer;
const $ = id => document.getElementById(id);
function section(title, items, total, render) {
  const heading = document.createElement('h2'); heading.textContent = `${title} · ${total}`; $('content').append(heading);
  if (!items.length) { const empty = document.createElement('p'); empty.textContent = 'Nothing due here.'; $('content').append(empty); return; }
  const list = document.createElement('ul');
  for (const item of items) {
    const row = document.createElement('li'), detail = document.createElement('span');
    row.textContent = item.title; detail.className = 'detail'; detail.textContent = render(item); row.append(detail); list.append(row);
  }
  $('content').append(list);
  if (total > items.length) { const more = document.createElement('p'); more.textContent = `${total - items.length} more in the workspace`; $('content').append(more); }
}
async function refresh() {
  const current = ++serial;
  clearTimeout(refreshTimer);
  $('content').replaceChildren(); $('message').textContent = ''; $('connection').textContent = 'Refreshing connection…'; $('refresh').disabled = true;
  try {
    const value = await api.refresh(); if (current !== serial) return;
    if (value.state !== 'ready') { if (value.state === 'signed-out') lastRefresh = undefined; $('connection').textContent = value.state === 'signed-out' ? 'Signed out' : 'Connection unavailable · summary is stale'; $('message').textContent = value.error; return; }
    const s = value.summary;
    lastRefresh = s.refreshedAt;
    $('connection').textContent = `${value.user.name} · ${s.timeZone} · ${value.provider === 'codex' ? 'Codex CLI' : 'Gemini'} · ${value.configured}`;
    const progress = document.createElement('p'); progress.textContent = `${s.progress.completed} of ${s.progress.total} due-today tasks completed`; $('content').append(progress);
    const bar = document.createElement('progress'); bar.max = s.progress.total || 1; bar.value = s.progress.completed; bar.setAttribute('aria-label', progress.textContent); $('content').append(bar);
    const time = iso => new Date(iso).toLocaleString([], { timeZone: s.timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    section('Overdue', s.overdue, s.counts.overdue, item => `${time(item.dueDate)} · ${item.priority}`);
    section('Due today', s.dueToday, s.counts.dueToday, item => `${time(item.dueDate)} · ${item.priority}`);
    section('Revision sessions', s.sessions, s.counts.sessions, item => `${time(item.scheduledFor)} · ${item.durationMin} min · ${item.subjectName}`);
    refreshTimer = setTimeout(() => void refresh(), Math.min(60000, Math.max(1000, new Date(s.end).getTime() - Date.now() + 200)));
  } catch { if (current === serial) { $('connection').textContent = 'Connection unavailable'; $('message').textContent = 'Refresh to try again.'; } }
  finally { if (current === serial) { $('refresh').disabled = false; $('updated').textContent = lastRefresh ? `Last refreshed ${new Date(lastRefresh).toLocaleTimeString()}` : 'No summary loaded'; } }
}
$('refresh').onclick = () => void refresh();
$('workspace').onclick = () => void api.workspace();
$('settings').onclick = () => void api.settings();
api.onRefresh(() => void refresh());
window.addEventListener('online', () => void refresh());
window.addEventListener('offline', () => { serial++; $('content').replaceChildren(); $('connection').textContent = 'Offline · summary is stale'; $('refresh').disabled = false; });
void refresh();
