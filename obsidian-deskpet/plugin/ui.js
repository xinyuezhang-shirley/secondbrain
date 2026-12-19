'use strict';
const $ = (s) => document.querySelector(s);
const pending = new Map();
let seq = 0;
const queue = [];
window.mycotoBridge = {
  take() { return queue.splice(0); },
  deliver(msg) {
    const item = pending.get(msg.id);
    if (!item) return;
    pending.delete(msg.id);
    clearTimeout(item.timer);
    msg.error ? item.reject(Error(msg.error)) : item.resolve(msg.result);
  },
};
function api(action, payload = {}) {
  if (window.__MYCOTO_PREVIEW) return previewApi(action, payload);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Error('Obsidian did not answer. Keep it open, even if the window is hidden.'));
    }, 90000);
    pending.set(id, { resolve, reject, timer });
    queue.push({ id, action, payload });
    console.debug('mycoto:wake');
  });
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const localDay = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
let remoteMod;
function remoteApi() {
  if (remoteMod !== undefined) return remoteMod;
  remoteMod = null;
  const candidates = ['@electron/remote'];
  try {
    if (typeof process !== 'undefined' && process.resourcesPath) {
      candidates.push(process.resourcesPath + '/app.asar/node_modules/@electron/remote/renderer/index.js');
    }
  } catch {}
  for (const id of candidates) {
    try { remoteMod = require(id); break; } catch {}
  }
  if (!remoteMod) { try { remoteMod = require('electron').remote || null; } catch {} }
  return remoteMod;
}
function osWindow() {
  const remote = remoteApi();
  try { return remote ? remote.getCurrentWindow() : null; } catch { return null; }
}
function cursorPoint() {
  const remote = remoteApi();
  try { return remote ? remote.screen.getCursorScreenPoint() : null; } catch { return null; }
}

const SCALE_MIN = 0.48;
const SCALE_MAX = 1.55;
let scale = 0.7;
const bubble = $('#bubble');
const panel = $('#panel');
const speech = $('#speech');
const stage = $('#stage');
const context = $('#context');
let data = null;
let open = false;
let mode = 'menu';
let draft = null;
let lastSaved = '';
let speechKind = 'status';
let model = null;
let app = null;
let dragging = null;
let resizing = null;
let findTimer = null;
let pollTimer = null;
let agentBusy = false;
const moving = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const moods = { menu: '星星眼', task: '呆', calendar: '⬅wink', diary: '腮红', dream: '爱心眼', idea: '面中腮红', ask: '➡️wink' };
let cal = null;
let calLoading = false;
let calForget = false;
let calView = 'day';
let week = null;
let weekStart = null;
let weekLoading = false;
const HOUR = 30;
const idleFaces = ['腮红', '➡️wink', '⬅wink', '爱心眼', '星星眼', '面中腮红', '旋涡眼', '呆'];
let idleTimer = null;
let gaze = { x: 0, y: 0 };
let gazeQuiet = 0;
let glance = null;
let baseScale = 0.1;

function clampScale(n) {
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round(Number(n) * 100) / 100));
}
function measureWindow() {
  const bw = bubble.hidden ? 0 : bubble.offsetWidth;
  const natural = bubble.hidden ? 0 : bubble.offsetHeight - panel.clientHeight + panel.scrollHeight;
  const bh = Math.max(0, natural - 8);
  const cw = context.hidden ? 0 : context.offsetWidth;
  const ch = context.hidden ? 0 : context.offsetHeight + 6;
  return {
    width: Math.max(200, Math.min(720, Math.ceil(Math.max(bw, cw, stage.offsetWidth) + 28))),
    height: Math.max(170, Math.min(1100, Math.ceil(bh + ch + stage.offsetHeight + 28))),
  };
}
function placeWindow(size, anchor) {
  if (dragging) return;
  const planted = anchor && Number.isFinite(anchor.cx) && Number.isFinite(anchor.bottom);
  const parked = anchor && Number.isFinite(anchor.right) && Number.isFinite(anchor.bottom);
  const payload = { width: size.width, height: size.height };
  if (parked) {
    payload.right = anchor.right;
    payload.bottom = anchor.bottom;
  } else if (planted) {
    payload.cx = anchor.cx;
    payload.bottom = anchor.bottom;
  }
  const win = osWindow();
  if (!win) {
    api('layout', payload).catch(() => {});
    return;
  }
  const b = win.getBounds();
  let x;
  let y;
  let width = size.width;
  let height = size.height;
  if (parked) {
    x = Math.round(anchor.right - width);
    y = Math.round(anchor.bottom - height);
  } else if (planted) {
    x = Math.round(anchor.cx - width / 2);
    y = Math.round(anchor.bottom - height);
  } else {
    x = Math.round(b.x + b.width / 2 - width / 2);
    y = Math.round(b.y + b.height - height);
  }
  try {
    const area = remoteApi().screen.getDisplayMatching(b).workArea;
    width = Math.min(width, Math.max(180, area.width - 8));
    height = Math.min(height, Math.max(160, area.height - 8));
    x = Math.min(Math.max(x, area.x), area.x + area.width - width);
    y = Math.min(Math.max(y, area.y), area.y + area.height - height);
  } catch (e) {}
  if (Math.abs(b.x - x) < 2 && Math.abs(b.y - y) < 2 && Math.abs(b.width - width) < 2 && Math.abs(b.height - height) < 2) return;
  win.setBounds({ x, y, width, height });
}
let fitQueued = false;
let fitAnchor = null;
function fitWindow(corner) {
  if (dragging) return;
  if (corner) fitAnchor = corner;
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => {
    fitQueued = false;
    if (dragging) return;
    const anchor = fitAnchor;
    fitAnchor = null;
    placeWindow(measureWindow(), anchor);
  });
}
function setScale(next, persist) {
  scale = clampScale(next);
  document.documentElement.style.setProperty('--pet', String(scale));
  requestAnimationFrame(() => requestAnimationFrame(() => fitWindow()));
  if (!persist) return;
  clearTimeout(setScale.timer);
  setScale.timer = setTimeout(() => api('scale', { scale }).catch(() => {}), 280);
}
window.mycotoApplyScale = (n) => setScale(n, false);
function say(text, expression, kind = 'status') {
  if (typeof text === 'string' && text) {
    speechKind = kind;
    speech.textContent = text;
  }
  if (model && expression) model.expression(expression).catch(() => {});
}
function menuLine() {
  const n = data?.counts?.tasks || 0;
  const p = data?.counts?.promises || 0;
  const promised = p ? ` ${p} ${p === 1 ? 'promise' : 'promises'} too.` : '';
  return n ? `${n} open for ${todayName()}.${promised} What shall we keep?` : (p ? `${p} ${p === 1 ? 'promise' : 'promises'} this week. What shall we keep?` : 'What shall we keep?');
}
function showContext(show) {
  if (Boolean(show) === !context.hidden) return;
  context.hidden = !show;
  if (show) {
    context.innerHTML = '<button data-action="hide">Hide</button><button data-action="park">Corner</button><button data-action="undo">Undo</button>';
  }
  fitWindow();
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function todayName() {
  return data?.week?.day || WEEKDAYS[new Date().getDay()];
}
function taskItems() {
  const items = data?.week?.items || [];
  const open = items.filter((t) => !t.done);
  const done = items.filter((t) => t.done);
  return { shown: [...open, ...done], open: open.length };
}
function taskRow(t, i) {
  const label = clip(t.text.replace(/📅\s*\d{4}-\d{2}-\d{2}/, '').trim(), 90);
  return `<label class="task${t.done ? ' done' : ''}"><input type="checkbox" data-index="${i}" aria-label="${t.done ? 'Mark not done' : 'Complete task'}"${t.done ? ' checked' : ''}><span class="task-body"><p>${esc(label)}</p></span></label>`;
}
function emptyTasks() {
  const week = data?.week;
  if (week?.missing) return '<div class="empty">I could not find Tasks/Weekly Tasks.</div>';
  if (week?.noColumn) return `<div class="empty">Weekly Tasks has no ${esc(todayName())} column.</div>`;
  return `<div class="empty">Nothing planned for ${esc(todayName())}. A nice quiet.</div>`;
}
// Promises: tiny hobby steps from the desktop Mycoto (Tasks/Promises.md). Shown apart from plain tasks.
function promiseItems() {
  const items = data?.promises || [];
  return [...items.filter((t) => !t.done), ...items.filter((t) => t.done)];
}
function promiseLabel(t) {
  return clip(t.text.replace(/[⏳✅📅]\s*\d{4}-\d{2}-\d{2}/g, '').replace(/🆔\s*\S+/g, '').replace(/(^|\s)#promise\b/g, ' ').replace(/\s+/g, ' ').trim(), 90);
}
// Today shows today's promises (and missed ones, marked late); Week groups them by day.
let promiseView = 'day';
const promiseDay = (t) => t.text.match(/⏳\s*(\d{4}-\d{2}-\d{2})/)?.[1] || '';
function dayLabel(ymd, today) {
  if (!ymd) return 'Anytime';
  if (ymd === today) return 'Today';
  const d = ymdDate(ymd), t = ymdDate(today);
  const diff = Math.round((d - t) / 864e5);
  if (diff === 1) return 'Tomorrow';
  const name = WEEKDAYS[d.getDay()].slice(0, 3);
  return diff < 0 ? `Late · was ${name}` : `${name} ${d.getDate()}`;
}
function promiseRow(t, i, late) {
  const tag = late && !t.done ? '<span class="late">late</span>' : '';
  return `<label class="task promise${t.done ? ' done' : ''}"><input type="checkbox" data-promise="${i}" aria-label="${t.done ? 'Mark not kept' : 'Promise kept'}"${t.done ? ' checked' : ''}><span class="task-body"><p>${tag}${esc(promiseLabel(t))}</p></span></label>`;
}
function promiseSection() {
  const all = promiseItems();
  if (!all.length) return '';
  const today = localDay();
  const rows = all.map((t, i) => ({ t, i, d: promiseDay(t) }));
  const seg = `<span class="seg"><button type="button" data-action="promise-view" data-view="day" class="${promiseView === 'day' ? 'on' : ''}">Today</button><button type="button" data-action="promise-view" data-view="week" class="${promiseView === 'week' ? 'on' : ''}">Week</button></span>`;
  if (promiseView === 'day') {
    const shown = rows.filter((r) => (r.t.done ? true : !r.d || r.d <= today));
    const later = rows.filter((r) => !r.t.done && r.d > today).length;
    const open = shown.filter((r) => !r.t.done).length;
    const body = shown.length
      ? shown.map((r) => promiseRow(r.t, r.i, r.d && r.d < today)).join('')
      : '<div class="empty">No promises today.</div>';
    const more = later ? `<button type="button" class="more" data-action="promise-view" data-view="week">${later} later this week ›</button>` : '';
    return `<div class="list-head">🐾 Promises · ${open} today${seg}</div>${body}${more}`;
  }
  const groups = new Map();
  for (const r of [...rows].sort((a, b) => (a.d || '9999').localeCompare(b.d || '9999'))) {
    const key = r.d && r.d < today && !r.t.done ? 'late' : r.d;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const body = [...groups.entries()].map(([key, list]) => {
    const label = key === 'late' ? 'Late' : dayLabel(key, today);
    return `<div class="day-head">${esc(label)}</div>${list.map((r) => promiseRow(r.t, r.i, key === 'late')).join('')}`;
  }).join('');
  return `<div class="list-head">🐾 Promises · this week${seg}</div>${body}`;
}
function taskList() {
  const { shown } = taskItems();
  const tasks = shown.length ? shown.map(taskRow).join('') : emptyTasks();
  return (data?.promises?.length ? `<div class="list-head">Tasks</div>` : '') + tasks + promiseSection();
}
function taskHtml() {
  const { open } = taskItems();
  const day = todayName();
  return `<div class="bar"><button class="back" data-action="menu" type="button">‹</button><span class="grow">${esc(day)} · ${open} open</span><button class="quiet" data-action="open" data-path="Tasks/Weekly Tasks.md" type="button">Week</button></div><div class="list" id="taskList">${taskList()}</div><textarea id="body" rows="2" placeholder="Add to ${esc(day)}…"></textarea><div id="preview" hidden></div><div class="row"><button class="quiet" data-action="menu" type="button">Close</button><button class="primary" id="commit" data-action="preview" type="button">Preview</button></div>`;
}
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function calendarRow(e, now) {
  const past = !e.allDay && e.end <= now;
  const live = !e.allDay && e.start <= now && now < e.end;
  const when = e.allDay ? 'All day' : `${e.startsBefore ? '…' : clock(e.start)}<small>${e.endsAfter ? 'past midnight' : clock(e.end)}</small>`;
  const where = e.location ? `<small>${esc(clip(e.location.split('\n')[0], 60))}</small>` : '';
  return `<div class="event${past ? ' past' : ''}${live ? ' now' : ''}"><span class="when">${when}</span><span class="what"><p>${esc(clip(e.title, 90))}</p>${where}</span></div>`;
}
function calendarList() {
  if (!cal) return `<div class="empty">${calLoading ? 'Looking at your day…' : 'Opening your calendar…'}</div>`;
  const now = Date.now();
  const rows = cal.events.length ? cal.events.map((e) => calendarRow(e, now)).join('') : '<div class="empty">Nothing on the calendar today. All yours.</div>';
  const errs = (cal.errors || []).map((m) => `<div class="empty warn">${esc(m)}</div>`).join('');
  return errs + rows;
}
function calendarSetup() {
  return `<div class="empty setup">Link a Google Calendar once: <b>Google Calendar → Settings → your calendar → Integrate calendar</b>, then copy the <b>Secret address in iCal format</b>. I only read it — titles, times, and places, nothing else.</div><input id="calLink" type="password" placeholder="Paste the iCal link" autocomplete="off" spellcheck="false" aria-label="Calendar iCal link"><div class="row"><button class="quiet" data-action="menu" type="button">Close</button><button class="primary" data-action="cal-add" type="button">Link calendar</button></div>`;
}
function calendarHead() {
  const n = cal?.events?.length || 0;
  return `${todayName()}${cal?.configured ? ` · ${n} ${n === 1 ? 'event' : 'events'}` : ''}`;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ymdDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
function weekLabel(w) {
  const a = ymdDate(w.days[0].date);
  const b = ymdDate(w.days[6].date);
  if (a.getMonth() === b.getMonth()) return `${MON[a.getMonth()]} ${a.getDate()} – ${b.getDate()}, ${b.getFullYear()}`;
  return `${MON[a.getMonth()]} ${a.getDate()} – ${MON[b.getMonth()]} ${b.getDate()}, ${b.getFullYear()}`;
}
function layoutDay(events, dayStart) {
  const ds = new Date(dayStart);
  const dayEnd = new Date(ds.getFullYear(), ds.getMonth(), ds.getDate() + 1).getTime();
  const timed = events.filter((e) => !e.allDay).map((e) => {
    const s = Math.max(e.start, dayStart);
    return { e, s, f: Math.max(Math.min(e.end, dayEnd), s + 20 * 60000) };
  }).sort((a, b) => a.s - b.s || b.f - a.f);
  const out = [];
  let cluster = [];
  let lanes = [];
  let clusterEnd = -Infinity;
  const flush = () => { for (const item of cluster) item.lanes = lanes.length; out.push(...cluster); cluster = []; lanes = []; };
  for (const item of timed) {
    if (item.s >= clusterEnd) { flush(); clusterEnd = -Infinity; }
    let lane = lanes.findIndex((end) => end <= item.s);
    if (lane < 0) { lane = lanes.length; lanes.push(0); }
    lanes[lane] = item.f;
    item.lane = lane;
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.f);
  }
  flush();
  return out;
}
const hoursInto = (ms, dayStart) => {
  const d = new Date(ms);
  const base = new Date(dayStart);
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - base) / 864e5);
  return days * 24 + d.getHours() + d.getMinutes() / 60;
};
function weekGrid() {
  if (!week) return `<div class="empty">${weekLoading ? 'Laying out your week…' : 'Opening your week…'}</div>`;
  const now = Date.now();
  const head = week.days.map((d) => {
    const date = ymdDate(d.date);
    return `<span class="wk-day${d.date === week.today ? ' today' : ''}">${WEEKDAYS[date.getDay()].slice(0, 3)}<b>${date.getDate()}</b></span>`;
  }).join('');
  const hasAllDay = week.days.some((d) => d.events.some((e) => e.allDay));
  const allDay = week.days.map((d) => `<span class="wk-cell">${d.events.filter((e) => e.allDay).map((e) => `<i class="wk-chip" title="${esc(e.title)}">${esc(clip(e.title, 24))}</i>`).join('')}</span>`).join('');
  const hours = Array.from({ length: 24 }, (_, h) => `<span style="top:${h * HOUR}px">${h ? new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' }) : ''}</span>`).join('');
  const cols = week.days.map((d) => {
    const dayStart = ymdDate(d.date).getTime();
    const blocks = layoutDay(d.events, dayStart).map(({ e, s, f, lane, lanes }) => {
      const top = hoursInto(s, dayStart) * HOUR;
      const height = Math.max(16, Math.min(24 * HOUR - top, (hoursInto(f, dayStart) - hoursInto(s, dayStart)) * HOUR) - 2);
      const tip = `${e.startsBefore ? '…' : clock(e.start)} – ${e.endsAfter ? '…' : clock(e.end)} · ${e.title}${e.location ? ' · ' + e.location.split('\n')[0] : ''}`;
      const cls = `wk-ev${e.end <= now ? ' past' : ''}${e.start <= now && now < e.end ? ' now' : ''}${height < 30 ? ' short' : ''}`;
      return `<div class="${cls}" style="top:${top}px;height:${height}px;left:calc(${(lane / lanes) * 100}% + 1px);width:calc(${100 / lanes}% - 3px)" title="${esc(tip)}"><b>${esc(e.title)}</b><small>${esc(clock(s))}</small></div>`;
    }).join('');
    const line = d.date === week.today ? `<div class="wk-now" style="top:${hoursInto(now, dayStart) * HOUR}px"></div>` : '';
    return `<div class="wk-col${d.date === week.today ? ' today' : ''}">${blocks}${line}</div>`;
  }).join('');
  const errs = (week.errors || []).map((m) => `<div class="empty warn">${esc(m)}</div>`).join('');
  return `${errs}<div class="wk"><div class="wk-row wk-head"><span></span>${head}</div>${hasAllDay ? `<div class="wk-row wk-allday"><span class="wk-label">all-day</span>${allDay}</div>` : ''}<div class="wk-body" id="wkBody"><div class="wk-inner" style="height:${24 * HOUR}px"><div class="wk-hours">${hours}</div>${cols}</div></div></div>`;
}
function weekHtml() {
  const label = week ? weekLabel(week) : 'This week';
  const thisWeek = week && week.days.some((d) => d.date === week.today);
  return `<div class="bar"><button class="back" data-action="cal-day" type="button" title="Back to today">‹</button><span class="grow" id="calHead">${esc(label)}</span><button class="quiet" data-action="wk-prev" type="button" aria-label="Previous week">‹</button><button class="quiet" data-action="wk-today" type="button"${thisWeek ? ' disabled' : ''}>Today</button><button class="quiet" data-action="wk-next" type="button" aria-label="Next week">›</button><button class="quiet" data-action="cal-refresh" type="button">Refresh</button></div>${weekGrid()}`;
}
function weekLine() {
  if (!week) return 'Here is your week.';
  const n = week.days.reduce((s, d) => s + d.events.length, 0);
  if (!n) return 'An open week.';
  const busiest = week.days.reduce((a, d) => (d.events.length > a.events.length ? d : a), week.days[0]);
  return `${n} ${n === 1 ? 'event' : 'events'} this week.${busiest.events.length > 2 ? ` ${WEEKDAYS[ymdDate(busiest.date).getDay()]} is the full one.` : ''}`;
}
function scrollWeek(keep) {
  const body = $('#wkBody');
  if (!body || !week) return;
  if (keep != null) { body.scrollTop = keep; return; }
  const today = week.days.find((d) => d.date === week.today);
  let hour = 7.5;
  if (today) hour = Math.max(0, new Date().getHours() + new Date().getMinutes() / 60 - 1.5);
  else {
    const first = week.days.flatMap((d) => d.events.filter((e) => !e.allDay && !e.startsBefore).map((e) => new Date(e.start).getHours())).sort((a, b) => a - b)[0];
    if (first != null) hour = Math.max(0, first - 0.5);
  }
  body.scrollTop = Math.round(hour * HOUR);
}
async function loadWeek(start, force) {
  if (weekLoading) return;
  weekLoading = true;
  const sameWeek = !!(week && start === weekStart);
  const keep = sameWeek ? $('#wkBody')?.scrollTop : null;
  if (!sameWeek) { week = null; if (open && mode === 'calendar' && calView === 'week') render(); }
  try {
    const result = await api('calendar-week', { start, force: !!force });
    week = result;
    weekStart = result.start;
    if (open && mode === 'calendar' && calView === 'week') {
      render();
      scrollWeek(keep);
      if (!sameWeek || force) say(weekLine(), moods.calendar, 'status');
    }
  } catch (err) { report(err); }
  finally { weekLoading = false; }
}
function calendarHtml() {
  if (calView === 'week' && cal?.configured) return weekHtml();
  const head = `<div class="bar"><button class="back" data-action="menu" type="button">‹</button><span class="grow" id="calHead">${esc(calendarHead())}</span>${cal?.configured ? '<button class="quiet" data-action="cal-week" type="button">Week</button><button class="quiet" data-action="cal-refresh" type="button">Refresh</button>' : ''}</div>`;
  if (cal && !cal.configured) return head + calendarSetup();
  const linked = cal?.configured ? `<div class="cal-foot"><span>${cal.calendars} linked</span><button class="quiet" data-action="cal-more" type="button">Add another</button><button class="quiet" data-action="cal-forget" type="button">${calForget ? 'Really forget?' : 'Forget links'}</button></div><div id="calMore" hidden><input id="calLink" type="password" placeholder="Paste another iCal link" autocomplete="off" spellcheck="false" aria-label="Calendar iCal link"><div class="row"><button class="primary" data-action="cal-add" type="button">Link calendar</button></div></div>` : '';
  return `${head}<div class="list" id="calList">${calendarList()}</div>${linked}`;
}
function calendarLine() {
  if (!cal?.configured) return 'Shall we link your calendar?';
  const now = Date.now();
  const next = cal.events.find((e) => !e.allDay && e.start > now);
  const live = cal.events.find((e) => !e.allDay && e.start <= now && now < e.end);
  if (live) return `Now: ${clip(live.title, 40)}.`;
  if (next) return `Next up at ${clock(next.start)}: ${clip(next.title, 36)}.`;
  return cal.events.length ? 'That is everything for today.' : 'A clear day.';
}
async function loadCalendar(force) {
  if (calLoading) return;
  calLoading = true;
  try {
    cal = await api('calendar', { force: !!force });
    if (open && mode === 'calendar') {
      render();
      say(calendarLine(), moods.calendar, 'status');
    } else if (open && mode === 'menu') {
      const hint = bubble.querySelector('[data-action="calendar"] small');
      if (hint) hint.textContent = menuCalendarHint();
    }
  } catch (err) { report(err); }
  finally { calLoading = false; }
}
async function addCalendar() {
  const field = $('#calLink');
  const link = field?.value.trim();
  if (!link) { say('Paste the iCal link first.', '呆', 'reaction'); return; }
  const btn = bubble.querySelector('[data-action="cal-add"]');
  if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
  try {
    cal = await api('calendar-add', { link });
    field.value = '';
    render();
    say(`Linked. Kept in ${cal.storedIn}.`, '星星眼', 'reaction');
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = 'Link calendar'; }
    report(err);
  }
}
function diaryHtml() {
  const today = data?.diary;
  const openToday = today?.exists ? `<button class="card" type="button" data-action="open" data-path="${esc(today.path)}"><span><strong>Open today’s diary</strong><small>${esc(today.path.replace(/\.md$/, ''))}</small></span></button>` : '';
  const saved = lastSaved ? `<button class="card" type="button" data-action="open" data-path="${esc(lastSaved)}"><span><strong>Open what I just saved</strong></span></button>` : '';
  return `<div class="bar"><button class="back" data-action="menu" type="button">‹</button><span class="grow">Diary${today?.exists ? ' · adding to today' : ''}</span></div><textarea id="body" rows="5" placeholder="How was today? What happened?"></textarea><input id="mood" type="text" placeholder="Mood (optional)" autocomplete="off"><input id="date" type="date" value="${localDay()}"><div id="preview" hidden></div><div class="row"><button class="quiet" data-action="menu" type="button">Close</button><button class="primary" id="commit" data-action="preview" type="button">Preview</button></div>${saved || openToday}`;
}
function noteHtml(kind) {
  const recent = (kind === 'dream' ? data?.dreams : data?.creative) || [];
  const cards = recent.slice(0, 3).map((n) => `<button class="card" type="button" data-action="open" data-path="${esc(n.path)}"><span><strong>${esc(n.title)}</strong><small>${esc(n.path.replace(/\.md$/, ''))}</small></span></button>`).join('');
  const saved = lastSaved ? `<button class="card" type="button" data-action="open" data-path="${esc(lastSaved)}"><span><strong>Open what I just saved</strong></span></button>` : '';
  return `<div class="bar"><button class="back" data-action="menu" type="button">‹</button><span class="grow">${kind === 'dream' ? 'Dream' : 'Idea'}</span></div><textarea id="body" rows="4" placeholder="${kind === 'dream' ? 'What happened in the dream?' : 'The thought, in your own words.'}"></textarea><input id="date" type="date" value="${localDay()}"><div id="preview" hidden></div><div class="row"><button class="quiet" data-action="menu" type="button">Close</button><button class="primary" id="commit" data-action="preview" type="button">Preview</button></div>${saved}${cards}`;
}
function askHtml() {
  return `<div class="bar"><button class="back" data-action="menu" type="button">‹</button><span class="grow" id="agentState">Connecting…</span><button class="quiet" data-action="copilot" type="button">Copilot</button></div><div id="attention" class="empty" hidden>Your agent needs a decision in Copilot.</div><div class="messages" id="messages"></div><textarea id="askText" rows="2" placeholder="What should I work on? Or ask your vault."></textarea><div class="row"><button class="quiet" id="stopAgent" data-action="stop" type="button" disabled>Stop</button><button class="primary" id="sendAgent" data-action="send" type="button">Ask</button></div>`;
}
function menuCalendarHint() {
  if (!cal?.configured) return 'Today’s schedule';
  const now = Date.now();
  const next = cal.events.find((e) => !e.allDay && e.end > now);
  if (next) return next.start <= now ? `Now: ${clip(next.title, 18)}` : `Next ${clock(next.start)}`;
  return cal.events.length ? 'Done for today' : 'A clear day';
}
let brainData = null;
let brainBusy = false, brainExpanded = false;
let brainMinutes = 0, brainMode = 'surprise', brainEnergy = null;
const expandedGoals=new Set();
async function loadBrain() {
  brainData = await api('brain-context');
  if (open && ['goals','next'].includes(mode)) render();
}
function brainHeader(title) {
  return `<div class="bar"><button class="back" data-action="menu" aria-label="Back to menu">‹</button><span class="grow">${esc(title)}</span><button class="quiet" data-action="brain-expand" aria-label="${brainExpanded?'Compact':'Expand'} companion">${brainExpanded?'↙':'↗'}</button><button class="quiet" data-action="brain-open">Obsidian ↗</button></div>`;
}
const GOAL_AREAS=[['Creative work',['creative_project']],['Learning & exploring',['learning','exploration','experience']],['Life & career',['outcome','life_admin']],['Everyday practices',['practice']]];
// One "next small piece" per goal, computed by Second Brain; older snapshots fall back to the month's first open step.
function goalPiece(g){
 if(g.next_piece)return g.next_piece;
 const o=brainData.objectives.find(o=>o.goal_id===g.id),month=g.months?.find(m=>m.month===o?.month),done=new Set(g.completed_milestones||[]);
 if(g.next_step)return {text:g.next_step,source:'step',minutes:null,milestone_id:null,done:0,total:0,label:''};
 const steps=(month?.exercises||[]).map(x=>month.month+':'+x.trim()),open=(month?.exercises||[]).find(x=>!done.has(month.month+':'+x.trim()));
 return open?{text:open,source:'month',minutes:null,milestone_id:month.month+':'+open.trim(),done:steps.filter(k=>done.has(k)).length,total:steps.length,label:''}:{text:'',source:'none',minutes:null,milestone_id:null,done:0,total:0,label:''};
}
function goalFocus(g){
 const p=goalPiece(g),o=brainData.objectives.find(o=>o.goal_id===g.id),area=GOAL_AREAS.find(([,t])=>t.includes(g.type))?.[0]||'';
 const when=o?(o.upcoming?'Begins ':'')+new Date(o.year||new Date().getFullYear(),(o.month||1)-1).toLocaleDateString(undefined,{month:'long',year:'numeric'}):'';
 return `<article class="brain-card focus" data-goal="${esc(g.id)}"><span class="eyebrow">${esc([area,when].filter(Boolean).join(' · '))}</span><h3>${esc(g.title)}</h3>${o?`<p class="objective">${esc(o.objective)}</p>`:''}<p class="piece-label">Next small piece</p><p class="piece">${esc(p.text)}${p.minutes?` <small>· ${p.minutes} min</small>`:''}</p>${p.total?`<div class="piece-progress"><progress max="${p.total}" value="${p.done}"></progress><small>${p.done} of ${p.total} done</small></div>`:''}<div class="row">${p.source==='month'&&p.milestone_id?`<button data-action="brain-milestone" data-id="${esc(g.id)}" data-key="${esc(p.milestone_id)}">Done ✓</button>`:''}<button class="quiet" data-action="brain-note" data-target="${esc(g.note||'')}">Open note ↗</button></div></article>`;
}
function goalRow(g){
 const p=goalPiece(g),next=p.source==='none'?(g.type==='practice'?'Keep a rhythm that fits your week.':'No next step yet'):p.text;
 return `<details class="goal-row" data-goal="${esc(g.id)}" ${expandedGoals.has(g.id)?'open':''}><summary><b>${esc(g.title)}</b><span class="${p.source==='none'?'muted':''}">${esc(next)}</span></summary><div class="goal-row-body">${g.progress?`<p>${esc(g.progress)}</p>`:''}<label class="step-label">${g.next_step?'Change the next step':'Set a next step'}<textarea data-step-input="${esc(g.id)}" maxlength="500" rows="2">${esc(g.next_step||'')}</textarea></label><div class="row"><button class="quiet" data-action="brain-next-step" data-id="${esc(g.id)}">Save</button><button class="quiet" data-action="brain-note" data-target="${esc(g.note||'')}">Open note ↗</button></div></div></details>`;
}
function goalsHtml() {
 const d=brainData;if(!d)return brainHeader('My journey')+'<p class="empty">Reading your saved goals…</p>';
 if(!d.available)return brainHeader('My journey')+`<p class="empty">${esc(d.message)}</p>`;
 const active=d.goals.filter(g=>g.status==='active'),rank=g=>{const p=goalPiece(g);return (p.source==='plan'?6:0)+(d.objectives.some(o=>o.goal_id===g.id&&!o.upcoming)?5:0)+(p.source==='step'?3:0)+(p.source==='month'?2:0);};
 const focus=active.filter(g=>goalPiece(g).source!=='none').sort((a,b)=>rank(b)-rank(a)).slice(0,brainExpanded?3:2);
 const rest=active.filter(g=>!focus.includes(g)),waiting=rest.filter(g=>goalPiece(g).source==='none'&&g.type!=='practice').length;
 const areas=GOAL_AREAS.map(([label,types])=>{const gs=rest.filter(g=>types.includes(g.type));return gs.length?`<h4>${label} <small>${gs.length}</small></h4>${gs.map(goalRow).join('')}`:'';}).join('');
 return brainHeader('My journey')+`<div class="brain-scroll">${focus.length?`<h4>This week</h4><div class="focus-grid">${focus.map(goalFocus).join('')}</div>`:'<p class="empty">Nothing is planned yet. Open Second Brain and choose “Suggest first steps”.</p>'}${waiting?`<p class="hint">${waiting} ${waiting===1?'goal has':'goals have'} no next step yet. Set one below, or ask Second Brain for first steps.</p>`:''}${areas}<h4>Recent accomplishments</h4>${d.accomplishments?.length?d.accomplishments.map(a=>`<p class="achievement">✓ ${esc(a.title)}</p>`).join(''):'<p class="empty">Your completed steps will gather here.</p>'}${d.message?`<p class="empty">${esc(d.message)}</p>`:''}</div>`;
}
function nextHtml() {
 const d=brainData,labels={goal:'Work toward a goal',curiosity:'Follow your curiosity',discovery:'Try something different'};
 const choices=(d?.activities||[]).filter(a=>(!brainMinutes||a.minutes<=brainMinutes)&&(brainMode==='surprise'||a.mode===brainMode)&&(!brainEnergy||!a.energy||a.energy===brainEnergy));
 const items=choices.map(a=>`<article class="brain-card activity ${esc(a.lane||'curiosity')}"><div class="eyebrow">${labels[a.lane]||labels.curiosity} <span>· ${esc(a.minutes)} min</span></div>${a.cover_url?`<img class="mini-cover" src="${esc(a.cover_url)}" alt="">`:''}<h3>${esc(a.headline||a.title)}</h3>${a.headline&&a.headline!==a.title?`<p>${esc(a.title.startsWith(a.headline)?a.title.slice(a.headline.length).replace(/^[.;]\s*/,''):a.title)}</p>`:''}${a.reason?`<p class="curator">${esc(a.reason)}</p>`:''}${a.resource_title?`<small>↗ ${esc(a.resource_title)}</small>`:''}<div class="row"><button class="primary" data-action="brain-act" data-id="${esc(a.id)}" data-outcome="accepted">${a.status==='accepted'?'Continue':'Start'}${a.target?' ↗':''}</button><button class="quiet" data-action="brain-act" data-id="${esc(a.id)}" data-outcome="completed">Done</button><details class="activity-more"><summary aria-label="More activity actions">•••</summary><button class="quiet" data-action="brain-act" data-id="${esc(a.id)}" data-outcome="accepted">Save for later</button><button class="quiet" data-action="brain-act" data-id="${esc(a.id)}" data-outcome="added_to_today" ${d?.online?'':'disabled'}>Add to today</button><button class="quiet" data-action="brain-act" data-id="${esc(a.id)}" data-outcome="dismissed">Not today</button></details></div></article>`).join('');
 return brainHeader('A little free time?')+`<div class="time-chips" aria-label="Optional time filter">${[0,5,15,30,60].map(n=>`<button data-action="brain-time" data-minutes="${n}" aria-pressed="${brainMinutes===n}">${n?n===60?'1 hour':n+' min':'Any time'}</button>`).join('')}</div><details class="optional-filters"><summary>Energy & mood</summary><div class="brain-filters"><label>Energy<select id="brain-energy"><option value="">Any energy</option>${['low','medium','high'].map(v=>`<option ${v===brainEnergy?'selected':''}>${v}</option>`).join('')}</select></label><label>Mood<select id="brain-mode">${[['surprise','Anything'],['learn','Learn'],['make','Make'],['relax','Rest'],['goal','A goal'],['new','Something new']].map(([v,t])=>`<option value="${v}" ${brainMode===v?'selected':''}>${t}</option>`).join('')}</select></label></div></details><div class="brain-scroll activity-grid">${d?.paused?'<p class="empty">Suggestions are paused.</p>':items||`<p class="empty">${!d?'Gathering your saved choices…':d.available?'No saved choices match right now. Try another time or refresh.':d.message}</p>`}</div><div class="row brain-refresh"><button class="quiet" data-action="brain-suggest" ${brainBusy||d?.paused||!d?.online?'disabled':''}>${brainBusy?'Finding something…':'↻ Refresh choices'}</button></div>`;
}
function menuHtml() {
  return `<div class="actions"><button type="button" data-action="task"><b>Tasks</b><small>${esc(todayName())}’s plan</small></button><button type="button" data-action="calendar"><b>Calendar</b><small>${esc(menuCalendarHint())}</small></button><button type="button" data-action="diary"><b>Diary</b><small>Write today down</small></button><button type="button" data-action="dream"><b>Dream</b><small>Before it fades</small></button><button type="button" data-action="goals"><b>Long-term goals</b><small>Projects & monthly objectives</small></button><button type="button" data-action="next"><b>What next</b><small>Choose something for now</small></button></div><input id="find" type="search" placeholder="Find a note…" autocomplete="off" aria-label="Find a note"><div id="found"></div>`;
}
function render() {
  draft = null;
  if (mode === 'menu') panel.innerHTML = menuHtml();
  else if (mode === 'task') panel.innerHTML = taskHtml();
  else if (mode === 'calendar') panel.innerHTML = calendarHtml();
  else if (mode === 'diary') panel.innerHTML = diaryHtml();
  else if (mode === 'dream' || mode === 'idea') panel.innerHTML = noteHtml(mode);
  else if (mode === 'ask') panel.innerHTML = askHtml();
  else if (mode === 'goals') panel.innerHTML = goalsHtml();
  else if (mode === 'next') panel.innerHTML = nextHtml();
  syncChrome();
  const body = $('#body');
  if (body) body.focus({ preventScroll: true });
  if (mode === 'ask') $('#askText')?.focus({ preventScroll: true });
  requestAnimationFrame(() => requestAnimationFrame(() => fitWindow()));
}

function syncChrome() {
  document.body.classList.toggle('is-open', open);
  document.body.classList.toggle('brain-expanded',brainExpanded&&['goals','next'].includes(mode));
  document.body.classList.toggle('cal-week', open && mode === 'calendar' && calView === 'week' && !!cal?.configured);
}
function openBubble(next) {
  open = true;
  mode = next || 'menu';
  clearTimeout(idleTimer);
  glance = null;
  context.hidden = true;
  bubble.hidden = false;
  syncChrome();
  calForget = false;
  calView = 'day';
  const lines = { goals:'Let’s see where you’re headed.', next:'Something for this moment.', menu: menuLine(), task: `Here is ${todayName()}.`, calendar: cal ? calendarLine() : 'Let me look at your day.', diary: 'Tell me about today.', dream: 'Tell me before it fades.', idea: 'I will hold onto this.', ask: 'I am listening.' };
  say(lines[mode] || menuLine(), moods[mode] || '星星眼', 'status');
  render();
  api('float').catch(() => {});
  if (!data || staleDay() || Date.now() - dataAt > 30000) refresh().catch(report);
  if (mode === 'ask') pollAgent();
  if (mode === 'goals' || mode === 'next') loadBrain().catch(report);
  if (mode === 'calendar' || (mode === 'menu' && cal?.configured !== false)) loadCalendar(false);
}
function closeBubble() {
  open = false;
  mode = 'menu';
  bubble.hidden = true;
  context.hidden = true;
  syncChrome();
  fitWindow();
  if (model) model.expression('腮红').catch(() => {});
  scheduleIdle();
  osWindow()?.blur();
}
function toggleBubble() {
  if (open) closeBubble();
  else openBubble('menu');
}

function report(err) {
  if (!open) openBubble('menu');
  say(err.message || 'Something snagged.', '流汗', 'reaction');
}
let dataAt = 0;
let newDayTimer = null;
const staleDay = () => !!(data && data.today && data.today !== localDay());
async function refresh() {
  const before = data?.today;
  data = await api('snapshot');
  dataAt = Date.now();
  if (before && before !== data.today && open && mode === 'task' && !draft && !$('#body')?.value) {
    render();
    say(`Here is ${todayName()}.`, moods.task, 'status');
    return;
  }
  if (mode === 'menu' && speechKind === 'status') speech.textContent = menuLine();
  if (mode === 'menu') {
    const hint = bubble.querySelector('[data-action="task"] small');
    if (hint) hint.textContent = `${todayName()}’s plan`;
  }
  if (mode === 'task') {
    const list = $('#taskList');
    if (list) list.innerHTML = taskList();
    const head = list?.parentElement?.querySelector('.bar .grow');
    if (head) head.textContent = `${todayName()} · ${taskItems().open} open`;
    fitWindow();
  }
  if (mode === 'diary' && !draft && !$('#body')?.value) render();
}
function newDay() {
  if (!staleDay()) return;
  cal = null;
  if (week && open && mode === 'calendar' && calView === 'week') loadWeek(null, false);
  refresh().catch(() => {});
  if (open && (mode === 'calendar' || mode === 'menu')) loadCalendar(false);
}
function scheduleNewDay() {
  clearTimeout(newDayTimer);
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  newDayTimer = setTimeout(() => { newDay(); scheduleNewDay(); }, midnight - now);
}
scheduleNewDay();
setInterval(newDay, 60000);

function fields() {
  return {
    kind: mode,
    body: $('#body')?.value || '',
    date: $('#date')?.value || localDay(),
    mood: $('#mood')?.value || '',
    due: !!$('#due')?.checked,
    title: '',
  };
}
async function previewCapture() {
  const entered = fields();
  if (!entered.body.trim()) { say('Write a little first.', '呆', 'reaction'); return; }
  draft = await api('preview', entered);
  const box = $('#preview');
  box.hidden = false;
  box.textContent = draft.path + '\n\n' + draft.content;
  const btn = $('#commit');
  btn.textContent = 'Save';
  btn.dataset.action = 'save';
  say('Here is where it will live.', '呆', 'status');
}
async function saveCapture() {
  if (!draft) return previewCapture();
  const btn = $('#commit');
  btn.disabled = true;
  try {
    const result = await api('save', { id: draft.id });
    lastSaved = result.path;
    draft = null;
    say(mode === 'diary' ? 'Written in your diary.' : mode === 'task' ? `Added to ${todayName()}.` : 'Tucked away.', mode === 'dream' || mode === 'diary' ? '爱心眼' : '星星眼', 'reaction');
    await refresh();
    render();
  } catch (err) {
    report(err);
  } finally {
    btn.disabled = false;
  }
}

async function pollAgent() {
  if (!open || mode !== 'ask') return;
  try {
    const s = await api('agent-status');
    if (!open || mode !== 'ask') return;
    const state = $('#agentState');
    if (state) state.textContent = s.available ? s.status : 'Open Copilot once to connect';
    const attention = $('#attention');
    if (attention) attention.hidden = !s.needsAttention;
    agentBusy = ['running', 'starting', 'awaiting_permission'].includes(s.status);
    const send = $('#sendAgent');
    const stop = $('#stopAgent');
    if (send) send.disabled = agentBusy;
    if (stop) stop.disabled = !agentBusy;
    const html = (s.messages || []).slice(-6).map((m) => `<p class="msg"><b>${m.sender === 'user' ? 'You' : 'Copilot'}</b>${esc(m.text || 'Thinking…')}</p>`).join('');
    const box = $('#messages');
    if (box && box.innerHTML !== html) { box.innerHTML = html || '<div class="empty">Ask in ordinary language.</div>'; box.scrollTop = box.scrollHeight; }
    if (s.needsAttention) say('Your agent has a question. Open Copilot to answer.', '流汗', 'reaction');
    else if (s.error) say(s.error, '流汗', 'reaction');
  } catch (err) {
    const state = $('#agentState');
    if (state) state.textContent = err.message;
  }
}
pollTimer = setInterval(() => { if (open && mode === 'ask' && !document.hidden) pollAgent(); }, 1600);
setInterval(() => {
  if (!open || mode !== 'calendar' || !cal?.configured) return;
  if (bubble.contains(document.activeElement) && document.activeElement.matches('input')) return;
  if (calView === 'week') loadWeek(weekStart, false);
  else loadCalendar(false);
}, 60000);

async function onClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const action = btn.dataset.action;
  try {
    if (action === 'menu') { lastSaved = ''; openBubble('menu'); return; }
    if (['task', 'calendar', 'diary', 'dream', 'idea', 'ask', 'goals', 'next'].includes(action)) { lastSaved = ''; openBubble(action); return; }
    if (action === 'brain-expand') { brainExpanded=!brainExpanded;render();return; }
    if (action === 'brain-time') { brainMinutes=Number(btn.dataset.minutes);render();return; }
    if (action === 'brain-next-step') { const text=[...panel.querySelectorAll('[data-step-input]')].find(el=>el.dataset.stepInput===btn.dataset.id).value;const result=await api('brain-next-step',{id:btn.dataset.id,text});say(result.queued?'Next step queued for Obsidian.':'Next step saved.','星星眼','reaction');await loadBrain();return; }
    if (action === 'brain-milestone') { btn.disabled=true;const result=await api('brain-milestone',{id:btn.dataset.id,key:btn.dataset.key});say(result.queued?'Step saved for Obsidian.':'A step worth remembering.','爱心眼','reaction');await loadBrain();return; }
    if (action === 'brain-open') return await api('brain-open', {mode: mode==='goals'?'goals':'next'});
    if (action === 'brain-note') return await api('brain-open-target', {target:btn.dataset.target});
    if (action === 'brain-suggest') {

      brainBusy=true;render();
      try { brainData=await api('brain-suggest',{minutes:brainMinutes||15,mode:brainMode,energy:brainEnergy}); }
      finally { brainBusy=false;if(mode==='next')render(); }
      return;
    }
    if (action === 'brain-act') {
      btn.disabled=true;
      const result=await api('brain-record',{id:btn.dataset.id,outcome:btn.dataset.outcome});
      if(btn.dataset.outcome==='accepted'&&result.target&&!btn.closest('.activity-more'))await api('brain-open-target',{target:result.target});
      say(result.queued?'Saved for the next time Second Brain opens.':btn.dataset.outcome==='completed'?'Recorded.':'Saved.','星星眼','reaction');
      if(['completed','dismissed'].includes(btn.dataset.outcome))brainData.activities=brainData.activities.filter(a=>a.id!==btn.dataset.id);
      const a=brainData.activities.find(a=>a.id===btn.dataset.id);if(a&&btn.dataset.outcome==='accepted')a.status='accepted';if(mode==='next')render();return;
    }
    if (action === 'promise-view') {
      e.preventDefault();
      promiseView = btn.dataset.view === 'week' ? 'week' : 'day';
      const list = $('#taskList');
      if (list) list.innerHTML = taskList();
      fitWindow();
      return;
    }
    if (action === 'cal-refresh') {
      say('Checking again…', '呆', 'status');
      if (calView === 'week') return await loadWeek(weekStart, true);
      return await loadCalendar(true);
    }
    if (action === 'cal-week') { calView = 'week'; render(); if (week && week.days.some((d) => d.date === localDay())) { scrollWeek(); say(weekLine(), moods.calendar, 'status'); } else loadWeek(null, false); return; }
    if (action === 'cal-day') { calView = 'day'; render(); say(calendarLine(), moods.calendar, 'status'); return; }
    if (action === 'wk-prev') return await loadWeek(week?.prev, false);
    if (action === 'wk-next') return await loadWeek(week?.next, false);
    if (action === 'wk-today') return await loadWeek(null, false);
    if (action === 'cal-add') return await addCalendar();
    if (action === 'cal-more') { const more = $('#calMore'); if (more) { more.hidden = !more.hidden; if (!more.hidden) $('#calLink')?.focus({ preventScroll: true }); fitWindow(); } return; }
    if (action === 'cal-forget') {
      if (!calForget) { calForget = true; btn.textContent = 'Really forget?'; return; }
      calForget = false;
      cal = await api('calendar-clear');
      render();
      say('Forgotten. Link it again any time.', '呆', 'reaction');
      return;
    }
    if (action === 'preview') return await previewCapture();
    if (action === 'save') return await saveCapture();
    if (action === 'open') return await api('open', { path: btn.dataset.path });
    if (action === 'hide') { closeBubble(); showContext(false); await api('hide'); return; }
    if (action === 'park') return park();
    if (action === 'undo') { await api('undo'); say('Undone.', '星星眼', 'reaction'); await refresh(); if (mode === 'task') render(); return; }
    if (action === 'copilot') { await api('copilot-open'); return; }
    if (action === 'stop') { await api('agent-stop'); return pollAgent(); }
    if (action === 'send') return sendAsk();
  } catch (err) { report(err); }
}
bubble.addEventListener('click', onClick);
context.addEventListener('click', onClick);
bubble.addEventListener('input', (e) => {
  if (e.target.id === 'find') {
    const q = e.target.value;
    clearTimeout(findTimer);
    findTimer = setTimeout(() => search(q), 220);
    return;
  }
  if (e.target.matches('textarea, input')) {
    draft = null;
    const btn = $('#commit');
    const box = $('#preview');
    if (btn) { btn.textContent = 'Preview'; btn.dataset.action = 'preview'; }
    if (box) box.hidden = true;
  }
});
bubble.addEventListener('change', async (e) => {
  if (e.target.id === 'due') { const date = $('#date'); if (date) date.hidden = !e.target.checked; return; }
  const pbox = e.target.closest('[data-promise]');
  if (pbox) {
    const promise = promiseItems()[Number(pbox.dataset.promise)];
    if (!promise) return;
    pbox.disabled = true;
    try {
      await api('toggle', promise);
      say(promise.done ? 'Back on the board.' : 'Promise kept. The desk Mycoto will hear about this.', promise.done ? '呆' : '爱心眼', 'reaction');
      await refresh();
    } catch (err) {
      pbox.checked = promise.done;
      pbox.disabled = false;
      report(err);
    }
    return;
  }
  const box = e.target.closest('[data-index]');
  if (!box) return;
  const { shown } = taskItems();
  const task = shown[Number(box.dataset.index)];
  if (!task) return;
  box.disabled = true;
  try {
    await api('toggle', task);
    say(task.done ? 'Back on the list.' : 'A little lighter.', task.done ? '呆' : '星星眼', 'reaction');
    await refresh();
  } catch (err) {
    box.checked = task.done;
    box.disabled = false;
    report(err);
  }
});
bubble.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && mode === 'ask') { e.preventDefault(); sendAsk(); }
  if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'askText') { e.preventDefault(); sendAsk(); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) closeBubble(); });

async function search(q) {
  const found = $('#found');
  if (!found) return;
  if (!q.trim()) { found.innerHTML = ''; return; }
  try {
    const result = await api('snapshot', { query: q });
    if ($('#find')?.value !== q) return;
    data = result;
    const cards = result.results.slice(0, 4).map((n) => `<button class="card" type="button" data-action="open" data-path="${esc(n.path)}"><span><strong>${esc(n.title)}</strong><small>${esc(clip(n.excerpt, 80))}</small></span></button>`).join('');
    found.innerHTML = cards || '<div class="empty">Nothing under that name.</div>';
  } catch (err) { report(err); }
}
async function sendAsk() {
  const field = $('#askText');
  const text = field?.value.trim();
  if (!text || agentBusy) return;
  const btn = $('#sendAgent');
  if (btn) btn.disabled = true;
  try {
    await api('agent-send', { text });
    field.value = '';
    say('Following the thread…', '呆', 'status');
    await pollAgent();
  } catch (err) {
    report(err);
    if (btn) btn.disabled = false;
  }
}
function park() {
  showContext(false);
  setTimeout(() => api('park').catch(report), 60);
}

let screenGaze = false;
function clampUnit(n) {
  return Math.max(-1, Math.min(1, n));
}
function setGaze(x, y) {
  const nx = clampUnit(x);
  const ny = clampUnit(y);
  if (Math.hypot(nx - gaze.x, ny - gaze.y) > 0.03) gazeQuiet = performance.now();
  gaze.x = nx;
  gaze.y = ny;
}
let lastCursor = null;
let lastBounds = null;
let localGaze = false;
function aimAt(x, y, bx, by) {
  const r = stage.getBoundingClientRect();
  const cx = bx + r.left + r.width / 2;
  const cy = by + r.top + r.height * 0.38;
  setGaze((x - cx) / 280, -(y - cy) / 280);
}
function sampleLocalGaze() {
  const win = osWindow();
  const c = win && cursorPoint();
  if (!c) return false;
  try {
    const b = win.getBounds();
    lastCursor = c;
    lastBounds = b;
    screenGaze = true;
    localGaze = true;
    if (!(dragging && dragging.moved)) aimAt(c.x, c.y, b.x, b.y);
    return true;
  } catch { return false; }
}
window.mycotoCursor = (x, y, bx, by, bw, bh) => {
  if (localGaze) return;
  lastCursor = { x, y };
  lastBounds = { x: bx, y: by, width: bw, height: bh };
  screenGaze = true;
  if (dragging && dragging.moved) return;
  aimAt(x, y, bx, by);
};
function scheduleIdle() {
  clearTimeout(idleTimer);
  if (!moving) return;
  idleTimer = setTimeout(idleBeat, 2800 + Math.random() * 4200);
}
function idleBeat() {
  if (!model || open || dragging || resizing) {
    scheduleIdle();
    return;
  }
  const face = idleFaces[Math.floor(Math.random() * idleFaces.length)];
  model.expression(face).catch(() => {});
  if (performance.now() - gazeQuiet > 1600) {
    glance = {
      x: (Math.random() * 1.6 - 0.8),
      y: (Math.random() * 0.7 - 0.35),
      until: performance.now() + 1100,
    };
  }
  scheduleIdle();
}

function bindGrip() {
  const grip = $('#grip');
  if (!grip) return;
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const win = osWindow();
    const b = win && win.getBounds ? win.getBounds() : lastBounds;
    const c = cursorPoint();
    resizing = {
      x: c ? c.x : e.screenX,
      y: c ? c.y : e.screenY,
      real: !!c,
      scale,
      cx: b && b.width ? b.x + b.width / 2 : null,
      bottom: b && b.height ? b.y + b.height : null,
    };
    grip.setPointerCapture?.(e.pointerId);
  });
  grip.addEventListener('pointermove', (e) => {
    if (!resizing) return;
    const c = resizing.real ? cursorPoint() : null;
    const px = c ? c.x : e.screenX;
    const py = c ? c.y : e.screenY;
    const delta = ((px - resizing.x) + (py - resizing.y)) / 2;
    scale = clampScale(resizing.scale + delta / 160);
    document.documentElement.style.setProperty('--pet', String(scale));
    const anchor = Number.isFinite(resizing.cx) ? { cx: resizing.cx, bottom: resizing.bottom } : null;
    placeWindow(measureWindow(), anchor);
  });
  const finish = () => {
    if (!resizing) return;
    const anchor = Number.isFinite(resizing.cx) ? { cx: resizing.cx, bottom: resizing.bottom } : null;
    resizing = null;
    api('scale', { scale }).catch(() => {});
    requestAnimationFrame(() => placeWindow(measureWindow(), anchor));
  };
  grip.addEventListener('pointerup', (e) => { e.stopPropagation(); finish(); });
  grip.addEventListener('pointercancel', finish);
}

function bindCharacter() {
  let dragFrame = 0;
  const follow = () => {
    dragFrame = 0;
    if (!dragging || !dragging.local) return;
    const c = cursorPoint();
    if (c) {
      const x = Math.round(c.x - dragging.gx);
      const y = Math.round(c.y - dragging.gy);
      if (x !== dragging.x || y !== dragging.y) {
        dragging.x = x;
        dragging.y = y;
        try { dragging.win.setPosition(x, y); } catch {}
      }
    }
    dragFrame = requestAnimationFrame(follow);
  };
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest && e.target.closest('#grip')) return;
    dragging = { gx: e.clientX, gy: e.clientY, moved: false };
    stage.setPointerCapture?.(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!dragging || dragging.moved) return;
    if (Math.hypot(e.clientX - dragging.gx, e.clientY - dragging.gy) <= 4) return;
    dragging.moved = true;
    const win = osWindow();
    if (win && cursorPoint()) {
      dragging.local = true;
      dragging.win = win;
      follow();
    } else {
      api('drag-start', { gx: dragging.gx, gy: dragging.gy }).catch(() => {});
    }
  });
  const booted = Date.now();
  const endDrag = (e) => {
    if (e && e.button === 2) return null;
    const d = dragging;
    const moved = !!(d && d.moved);
    dragging = null;
    if (dragFrame) cancelAnimationFrame(dragFrame);
    dragFrame = 0;
    if (moved && !d.local) api('drag-end').catch(() => {});
    return moved;
  };
  stage.addEventListener('lostpointercapture', () => { if (dragging && dragging.moved) endDrag(); });
  window.addEventListener('pointerup', () => { if (dragging && dragging.moved) endDrag(); });
  window.addEventListener('blur', () => { if (dragging && dragging.moved) endDrag(); });
  stage.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    const moved = endDrag(e);
    if (moved === null || moved) return;
    if (!context.hidden) { showContext(false); return; }
    toggleBubble();
  });
  stage.addEventListener('pointercancel', () => endDrag());
  stage.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (Date.now() - booted < 900) return;
    if (open) closeBubble();
    showContext(context.hidden);
  });
  window.addEventListener('pointermove', (e) => {
    if (screenGaze) return;
    const r = stage.getBoundingClientRect();
    const nx = (e.clientX - r.left - r.width / 2) / 150;
    const ny = (e.clientY - r.top - r.height * 0.38) / 150;
    setGaze(nx, -ny);
  });
}

async function initModel() {
  try {
    app = new PIXI.Application({
      view: $('#avatar'),
      resizeTo: stage,
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    model = await PIXI.live2d.Live2DModel.from('model/mycoto.model3.json', { autoInteract: false });
    app.stage.addChild(model);
    model.anchor.set(0.5, 0.62);
    const natural = { w: model.width, h: model.height };
    const fit = () => {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const s = Math.min(w * 0.86 / natural.w, h * 0.86 / natural.h);
      baseScale = Number.isFinite(s) && s > 0 ? s : 0.1;
      model.scale.set(baseScale);
      model.x = w / 2;
      model.y = h * 0.56;
    };
    new ResizeObserver(fit).observe(stage);
    fit();
    $('#modelFallback').hidden = true;
    model.interactive = false;
    if ('eventMode' in model) model.eventMode = 'none';
    if (PIXI.live2d && PIXI.live2d.config) PIXI.live2d.config.expressionFadingDuration = 220;
    const focus = model.internalModel && model.internalModel.focusController;
    if (focus) {
      focus.update = function (dt) {
        const t = Math.min(48, Math.max(1, dt || 16));
        const k = 1 - Math.exp(-t / 38);
        this.x += (this.targetX - this.x) * k;
        this.y += (this.targetY - this.y) * k;
      };
    }
    let t = 0;
    app.ticker.add(() => {
      const dt = app.ticker.deltaMS || 16;
      if (moving) {
        t += dt * 0.001;
        model.rotation = Math.sin(t * 1.25) * 0.02;
        if (baseScale > 0) model.scale.set(baseScale * (1 + Math.sin(t * 1.6) * 0.014));
      }
      if (!dragging && !resizing && localGaze !== null) {
        if (!sampleLocalGaze() && !localGaze) localGaze = null;
      }
      if (glance && performance.now() - gazeQuiet < 200) glance = null;
      if (!focus) return;
      const now = performance.now();
      const looking = glance && now < glance.until && !open ? glance : gaze;
      focus.focus(looking.x, looking.y);
    });
    document.addEventListener('visibilitychange', () => document.hidden ? app.stop() : app.start());
    model.expression('腮红').catch(() => {});
    scheduleIdle();
  } catch (err) {
    $('#modelFallback').textContent = 'I could not wake up. The bubble still works.';
    console.error('Mycoto model:', err);
  }
}

function previewApi(action, payload) {
  if (action.startsWith('brain-') && window.__MYCOTO_BRAIN_FIXTURE) return window.__MYCOTO_BRAIN_FIXTURE(action, payload);
  if (action === 'snapshot') {
    return Promise.resolve({
      counts: { tasks: 6, notes: 12, dreams: 4 },
      week: { day: WEEKDAYS[new Date().getDay()], path: 'Tasks/Weekly Tasks.md', items: ['Finish CS 147 reading', 'Problem set 3', 'Call grandma', 'Gym', 'Laundry', 'Sketch the next pose', 'Reply to the studio email', 'Water the plants', 'Plan the weekend'].map((text, i) => ({ week: true, path: 'Tasks/Weekly Tasks.md', line: 8, col: 1, part: i * 2, fingerprint: 'p' + i, text, done: i === 8 })) },
      diary: { path: `Diary/${localDay()}.md`, exists: false },
      tasks: [
        { path: 'Tasks/Task Inbox.md', line: 16, fingerprint: 'preview', text: 'Write the dream down', done: false, due: localDay(), recurring: false },
        { path: 'Tasks/Task Inbox.md', line: 17, fingerprint: 'preview2', text: 'Sketch the next pose', done: false, due: '', recurring: false },
        { path: 'Tasks/Task Inbox.md', line: 18, fingerprint: 'preview3', text: 'Reply to the studio email', done: false, due: '', recurring: false },
        { path: 'Tasks/Task Inbox.md', line: 19, fingerprint: 'preview4', text: 'Pick a song for the walk', done: false, due: '', recurring: false },
        { path: 'Tasks/Task Inbox.md', line: 20, fingerprint: 'preview5', text: 'Water the plants', done: false, due: '', recurring: false },
        { path: 'Tasks/Task Inbox.md', line: 21, fingerprint: 'preview6', text: 'Note the interview question', done: false, due: '', recurring: false },
      ],
      results: [{ path: 'Creative/OCs/mycoto.md', title: 'Mycoto', excerpt: 'A small companion.' }],
      dreams: [{ path: 'Inner Life/Dreams/example.md', title: 'The train platform' }],
      creative: [],
      copilot: true,
    });
  }
  if (action === 'preview') return Promise.resolve({ id: 'preview', path: payload.kind === 'task' ? 'Tasks/Task Inbox.md' : 'Inner Life/Dreams/today.md', content: payload.body || '' });
  if (action === 'save') return Promise.resolve({ path: 'Tasks/Task Inbox.md' });
  if (action === 'agent-status') return Promise.resolve({ available: true, status: 'idle', messages: [{ id: '1', sender: 'user', text: 'What should I work on?' }, { id: '2', sender: 'assistant', text: 'Start with the dream from last night.' }] });
  if (action === 'agent-send') return Promise.resolve({ available: true, status: 'idle', messages: [] });
  if (action === 'calendar-week') {
    const base = payload.start ? ymdDate(payload.start) : new Date();
    const first = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay());
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const plan = [[], [[9.5, 10.83, 'CS 147 lecture', 'Hewlett 200'], [13, 14, 'Coffee with Anna', 'Blue Bottle']], [[10, 11, 'Studio crit'], [10.5, 12, 'Advisor 1:1'], [11, 11.5, 'Quick sync'], [18, 19, 'Gym']], [[9.5, 10.83, 'CS 147 lecture'], [15, 16.5, 'Research group']], [[8, 8.5, 'Standup'], [19, 21, 'Studio']], [[12, 13, 'Lunch with Mom'], [23, 25, 'Late flight']], [[11, 12.5, 'Brunch']]];
    const days = plan.map((items, i) => {
      const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
      const at = (h) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, h * 60).getTime();
      const events = items.map(([s, f, title, location]) => ({ title, location: location || '', allDay: false, start: at(s), end: at(f), endsAfter: f > 24 }));
      if (i === 2) events.unshift({ title: 'Birthday', allDay: true, start: null, end: null, location: '' });
      return { date: iso(d), events };
    });
    return Promise.resolve({ configured: true, today: localDay(), start: days[0].date, prev: iso(new Date(first.getFullYear(), first.getMonth(), first.getDate() - 7)), next: iso(new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7)), days, errors: [] });
  }
  if (action === 'calendar' || action === 'calendar-add') {
    const at = (h, m) => new Date().setHours(h, m, 0, 0);
    return Promise.resolve({ configured: true, calendars: 1, storedIn: 'preview', errors: [], events: [
      { title: 'Birthday', allDay: true, start: null, end: null, location: '' },
      { title: 'CS 147 lecture', allDay: false, start: at(9, 30), end: at(10, 50), location: 'Hewlett 200' },
      { title: 'Coffee with Anna', allDay: false, start: at(13, 0), end: at(14, 0), location: 'Blue Bottle' },
      { title: 'Studio', allDay: false, start: at(19, 0), end: at(21, 0), location: '' },
    ] });
  }
  return Promise.resolve(true);
}
function scrollsInside(el, dy) {
  for (let node = el; node && node !== bubble.parentElement; node = node.parentElement) {
    if (!(node instanceof HTMLElement)) continue;
    const style = getComputedStyle(node);
    if (!/(auto|scroll)/.test(style.overflowY) || node.scrollHeight <= node.clientHeight + 1) continue;
    if (dy < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true;
  }
  return false;
}
document.addEventListener('wheel', (e) => {
  if (bubble.contains(e.target) && scrollsInside(e.target, e.deltaY)) return;
  e.preventDefault();
}, { passive: false });
const pinPage = () => {
  for (const el of [document.scrollingElement, document.documentElement, document.body]) {
    if (el && (el.scrollTop || el.scrollLeft)) { el.scrollTop = 0; el.scrollLeft = 0; }
  }
};
document.addEventListener('scroll', (e) => {
  if (e.target === document || e.target === document.body || e.target === document.documentElement) pinPage();
}, true);
window.addEventListener('scroll', pinPage);
bindGrip();
bindCharacter();
initModel();
if (location.search.includes('preview') && !osWindow()) {
  window.__MYCOTO_PREVIEW = true;
  document.body.style.background = '#9aa8b8';
  openBubble('menu');
}

panel.addEventListener('toggle',e=>{const id=e.target.dataset?.goal;if(id){if(e.target.open)expandedGoals.add(id);else expandedGoals.delete(id);}},true);
panel.addEventListener('change',e=>{if(e.target.id==='brain-energy'){brainEnergy=e.target.value||null;render();}if(e.target.id==='brain-mode'){brainMode=e.target.value;render();}});

panel.addEventListener('error',e=>{if(e.target.matches?.('.mini-cover'))e.target.remove();},true);
