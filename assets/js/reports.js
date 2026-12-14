/* assets/js/reports.js — admin Reports tab (loaded by menu.html)
 *
 * Feedback rows (one per item per person) are grouped back into submissions
 * (one per person) using submission_id. Each submission is then laid against the
 * EXACT menu served for that date + session (daily_menu), so every menu item gets
 * Good / Average / Poor:
 *   - item ticked as loved          -> Good
 *   - item with a problem picked    -> Poor (problems go in Remarks)
 *   - any other item on the menu    -> the person's overall smiley (5 Good, 3 Average, 1 Poor),
 *     EXCEPT when the person picked problems for specific items: then only those items are
 *     Poor and the rest are left blank (not rated)
 * Rows saved before submission_id existed are grouped by their insert time, and their
 * session is worked out from the time of day (dinner from 18:00 IST).
 */

const RATING_LEVELS = [
  { key: 'good',    label: 'Good',    color: '#257de0' },
  { key: 'average', label: 'Average', color: '#8a8a8a' },
  { key: 'poor',    label: 'Poor',    color: '#ec4647' }
];
const LEVEL_BY_KEY = Object.fromEntries(RATING_LEVELS.map(l => [l.key, l]));
const REPORT_DINNER_START_MINUTES = 18 * 60;
const SESSION_LABEL = { lunch: 'Lunch', dinner: 'Dinner' };

const overallLevel = rating => (rating >= 4 ? 'good' : rating >= 2 ? 'average' : 'poor');
const itemKey = name => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const titleCase = s => String(s || '').toLowerCase().split(/[\s_-]+/).filter(Boolean)
  .map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- IST date/time helpers ----------
const IST_PARTS_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
function istParts(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d)) return null;
  const p = Object.fromEntries(IST_PARTS_FMT.formatToParts(d).map(x => [x.type, x.value]));
  const hour = Number(p.hour) % 24, minute = Number(p.minute);
  const h12 = hour % 12 || 12;
  return {
    date: `${p.year}-${p.month}-${p.day}`, hour, minute,
    time: `${String(h12).padStart(2, '0')}:${p.minute} ${hour < 12 ? 'AM' : 'PM'}`
  };
}
const istToday = () => istParts(new Date()).date;
const formatDate = iso => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const formatDateLong = iso => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
const hourLabel = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

// ---------- Filters ----------
document.getElementById('report-date').value = istToday();
document.getElementById('report-month').value = istToday().slice(0, 7);

function onReportTypeChange() {
  const type = document.getElementById('report-type').value;
  document.getElementById('report-date').classList.toggle('hidden', type !== 'daily');
  document.getElementById('report-month').classList.toggle('hidden', type !== 'monthly');
  refreshReports();
}

// Inclusive {start, end} YYYY-MM-DD range for the selected report type, or null for all time
function getReportDateRange() {
  const type = document.getElementById('report-type').value;
  if (type === 'daily') {
    const d = document.getElementById('report-date').value;
    return d ? { start: d, end: d } : null;
  }
  if (type === 'monthly') {
    const m = document.getElementById('report-month').value;
    if (!m) return null;
    const [year, month] = m.split('-').map(Number);
    const lastDay = new Date(year, month, 0).getDate();
    return { start: `${m}-01`, end: `${m}-${String(lastDay).padStart(2, '0')}` };
  }
  return null;
}

function describeRange(range) {
  if (!range) return 'All time';
  return range.start === range.end ? formatDateLong(range.start) : `${formatDate(range.start)} – ${formatDate(range.end)}`;
}

// ---------- Data loading ----------
// Local fallback (offline): turn the kiosk's local copy into the same row shape as the cloud
function localFeedbackRows() {
  const raw = JSON.parse(localStorage.getItem('canteenFeedback') || '[]');
  const rows = [];
  raw.forEach((entry, i) => {
    if (Array.isArray(entry.rows) && entry.rows.length) { rows.push(...entry.rows); return; }
    const base = { feedback_date: entry.date, rating: entry.rating, created_at: new Date(entry._timestamp || Date.now()).toISOString(), id: `local-${i}` };
    if (entry.reasons && entry.reasons.length) entry.reasons.forEach(r => rows.push({ ...base, feedback_type: 'reason', food_item: r.foodItem, reason: r.reason }));
    else if (entry.goodFood && entry.goodFood.length) entry.goodFood.forEach(f => rows.push({ ...base, feedback_type: 'good_food', food_item: f }));
    else rows.push({ ...base, feedback_type: 'rating_only' });
  });
  return rows;
}

async function loadFeedbackRows(range) {
  const cloud = typeof cloudFetchFeedbackRange === 'function'
    ? await cloudFetchFeedbackRange(range && range.start, range && range.end) : null;
  if (cloud) return { rows: cloud, source: 'cloud' };
  const local = localFeedbackRows().filter(r => !range || (r.feedback_date >= range.start && r.feedback_date <= range.end));
  return { rows: local, source: 'local' };
}

// Map "YYYY-MM-DD_lunch" -> [items] from the cloud, falling back to this device's copy
async function loadMenus() {
  const menus = {};
  const local = JSON.parse(localStorage.getItem('dailyMenus') || '{}');
  Object.entries(local).forEach(([key, items]) => {
    const m = key.match(/^(\d{4}-\d{2}-\d{2})(?:_(lunch|dinner))?$/);
    if (m && Array.isArray(items)) menus[`${m[1]}_${m[2] || 'lunch'}`] = items;
  });
  const cloud = typeof cloudFetchAllDailyMenus === 'function' ? await cloudFetchAllDailyMenus() : null;
  (cloud || []).forEach(row => { menus[`${row.menu_date}_${row.meal_type || 'lunch'}`] = row.items || []; });
  return menus;
}

// ---------- Rows -> submissions ----------
function buildSubmissions(rows) {
  const byId = new Map();
  rows.forEach(r => {
    const key = r.submission_id || `legacy:${r.created_at || r.id}|${r.feedback_date}|${r.rating}`;
    let sub = byId.get(key);
    if (!sub) {
      const when = r.submitted_at || r.created_at || null;
      const ist = when ? istParts(when) : null;
      let meal = r.meal_type, mealGuessed = false;
      if (!meal) {
        meal = ist && (ist.hour * 60 + ist.minute) >= REPORT_DINNER_START_MINUTES ? 'dinner' : 'lunch';
        mealGuessed = true;
      }
      sub = {
        id: key, date: r.feedback_date, rating: r.rating, meal, mealGuessed,
        when, time: ist ? ist.time : '', hour: ist ? ist.hour : null,
        employeeId: r.employee_id || '', name: r.employee_name || '', department: r.employee_department || '',
        liked: new Map(), problems: new Map()
      };
      byId.set(key, sub);
    }
    const name = titleCase(r.food_item);
    if (r.feedback_type === 'good_food' && r.food_item) sub.liked.set(itemKey(name), name);
    if (r.feedback_type === 'reason' && r.food_item) {
      const k = itemKey(name);
      if (!sub.problems.has(k)) sub.problems.set(k, { name, reasons: [] });
      if (r.reason) sub.problems.get(k).reasons.push(r.reason);
    }
  });
  return [...byId.values()].sort((a, b) => (b.date.localeCompare(a.date)) || String(b.when).localeCompare(String(a.when)));
}

// The items on a submission's form: the exact menu for its date + session, plus any
// item the person rated that is not on that menu (e.g. the menu was edited later)
function formItems(sub, menus) {
  const items = []; const seen = new Set();
  (menus[`${sub.date}_${sub.meal}`] || []).forEach(raw => {
    const name = titleCase(raw), k = itemKey(name);
    if (!seen.has(k)) { seen.add(k); items.push(name); }
  });
  [...sub.liked.values(), ...[...sub.problems.values()].map(p => p.name)].forEach(name => {
    const k = itemKey(name);
    if (!seen.has(k)) { seen.add(k); items.push(name); }
  });
  return items;
}

function itemVerdict(sub, name) {
  const k = itemKey(name);
  if (sub.problems.has(k)) return { level: 'poor', remarks: sub.problems.get(k).reasons.join(', ') };
  if (sub.liked.has(k)) return { level: 'good', remarks: '' };
  // Problems were picked for other items only: don't mark this one Poor too
  if (sub.problems.size) return { level: null, remarks: '' };
  return { level: overallLevel(sub.rating), remarks: '' };
}

// Per date+session: the menu, and Good/Average/Poor counts + remarks for every item
function buildSessions(subs, menus) {
  const sessions = new Map();
  subs.forEach(sub => {
    const key = `${sub.date}_${sub.meal}`;
    if (!sessions.has(key)) sessions.set(key, { key, date: sub.date, meal: sub.meal, subs: [], items: new Map() });
    const s = sessions.get(key);
    s.subs.push(sub);
    formItems(sub, menus).forEach(name => {
      const k = itemKey(name);
      if (!s.items.has(k)) s.items.set(k, { name, good: 0, average: 0, poor: 0, remarks: new Map() });
      const it = s.items.get(k);
      const v = itemVerdict(sub, name);
      if (v.level) it[v.level]++;
      if (v.remarks) sub.problems.get(k).reasons.forEach(r => it.remarks.set(r, (it.remarks.get(r) || 0) + 1));
    });
  });
  // Newest day first; within a day, lunch before dinner
  return [...sessions.values()].sort((a, b) => b.date.localeCompare(a.date) || (a.meal === b.meal ? 0 : a.meal === 'lunch' ? -1 : 1));
}

const remarksText = remarks => [...remarks.entries()].sort((a, b) => b[1] - a[1])
  .map(([r, n]) => (n > 1 ? `${r} ×${n}` : r)).join(', ');

// Everything the dashboard, downloads and email summary need, for the current filters
async function getReportData() {
  const range = getReportDateRange();
  const sessionFilter = document.getElementById('report-session').value;
  const [{ rows, source }, menus] = await Promise.all([loadFeedbackRows(range), loadMenus()]);
  let subs = buildSubmissions(rows);
  if (sessionFilter !== 'all') subs = subs.filter(s => s.meal === sessionFilter);
  return { range, sessionFilter, source, menus, subs, sessions: buildSessions(subs, menus) };
}

// ---------- Dashboard ----------
let reportCharts = {};
let lastReportData = null;

function destroyCharts() { Object.values(reportCharts).forEach(c => c && c.destroy()); reportCharts = {}; }

const CHART_TEXT = '#191919', CHART_MUTED = '#666666', CHART_GRID = '#e6e6e6';
function baseChartOptions(extra = {}) {
  return {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'nearest', intersect: true },
    plugins: {
      legend: { position: 'top', align: 'start', labels: { color: CHART_TEXT, boxWidth: 12, boxHeight: 12, usePointStyle: true, pointStyle: 'rectRounded' } },
      tooltip: { backgroundColor: '#ffffff', titleColor: CHART_TEXT, bodyColor: CHART_TEXT, borderColor: '#d0d0d0', borderWidth: 1, padding: 10 }
    },
    ...extra
  };
}
const levelDataset = (level, data) => ({
  label: level.label, data, backgroundColor: level.color,
  borderColor: '#ffffff', borderWidth: { right: 2, left: 0, top: 0, bottom: 0 }, borderSkipped: false,
  borderRadius: 0, maxBarThickness: 22
});

async function refreshReports() {
  const status = document.getElementById('report-status');
  status.textContent = 'Loading feedback…';
  const data = await getReportData();
  lastReportData = data;
  const { subs, sessions, range, source } = data;

  status.textContent = `${describeRange(range)} · ${subs.length} ${subs.length === 1 ? 'person' : 'people'}`
    + (source === 'local' ? ' · offline: showing this device’s copy only' : '');

  // KPI tiles (people, not rows)
  const count = lvl => subs.filter(s => overallLevel(s.rating) === lvl).length;
  const pct = n => (subs.length ? Math.round((n / subs.length) * 100) : 0);
  const good = count('good'), avg = count('average'), poor = count('poor');
  document.getElementById('stat-total').textContent = subs.length;
  document.getElementById('stat-positive').textContent = `${good} (${pct(good)}%)`;
  document.getElementById('stat-average').textContent = `${avg} (${pct(avg)}%)`;
  document.getElementById('stat-negative').textContent = `${poor} (${pct(poor)}%)`;

  // Item totals across every session in the range
  const itemTotals = new Map();
  sessions.forEach(s => s.items.forEach((it, k) => {
    if (!itemTotals.has(k)) itemTotals.set(k, { name: it.name, good: 0, average: 0, poor: 0 });
    const t = itemTotals.get(k); t.good += it.good; t.average += it.average; t.poor += it.poor;
  }));
  const items = [...itemTotals.values()].sort((a, b) => (b.poor - a.poor) || ((b.good + b.average + b.poor) - (a.good + a.average + a.poor)));
  const worst = items.find(i => i.poor > 0);
  document.getElementById('stat-top-complaint').textContent = worst ? `${worst.name} (${worst.poor})` : '-';

  destroyCharts();
  document.getElementById('report-empty').classList.toggle('hidden', subs.length > 0);
  document.getElementById('report-body').classList.toggle('hidden', subs.length === 0);
  if (!subs.length) { renderSessionDetail([]); renderSubmissionTable([]); return; }

  // 1) Menu-wise Good / Average / Poor
  const shown = items.slice(0, 20);
  document.getElementById('itemChartWrap').style.height = `${Math.max(160, shown.length * 34 + 70)}px`;
  document.getElementById('itemChartNote').textContent = items.length > shown.length
    ? `Showing the ${shown.length} items with the most Poor ratings of ${items.length}. All items are in the menu-wise detail below.` : '';
  reportCharts.items = new Chart(document.getElementById('itemChart'), {
    type: 'bar',
    data: { labels: shown.map(i => i.name), datasets: RATING_LEVELS.map(l => levelDataset(l, shown.map(i => i[l.key]))) },
    options: baseChartOptions({
      indexAxis: 'y',
      scales: {
        x: { stacked: true, beginAtZero: true, ticks: { precision: 0, color: CHART_MUTED }, grid: { color: CHART_GRID }, border: { display: false },
             title: { display: true, text: 'Ratings', color: CHART_MUTED } },
        y: { stacked: true, ticks: { color: CHART_TEXT }, grid: { display: false } }
      }
    })
  });

  // 2) Lunch vs dinner, by overall smiley (people)
  const meals = ['lunch', 'dinner'].filter(m => data.sessionFilter === 'all' || data.sessionFilter === m);
  reportCharts.session = new Chart(document.getElementById('sessionChart'), {
    type: 'bar',
    data: {
      labels: meals.map(m => SESSION_LABEL[m]),
      datasets: RATING_LEVELS.map(l => levelDataset(l, meals.map(m => subs.filter(s => s.meal === m && overallLevel(s.rating) === l.key).length)))
    },
    options: baseChartOptions({
      indexAxis: 'y',
      scales: {
        x: { stacked: true, beginAtZero: true, ticks: { precision: 0, color: CHART_MUTED }, grid: { color: CHART_GRID }, border: { display: false },
             title: { display: true, text: 'People', color: CHART_MUTED } },
        y: { stacked: true, ticks: { color: CHART_TEXT }, grid: { display: false } }
      }
    })
  });

  // 3) When feedback was given (people per hour, IST)
  const hours = subs.filter(s => s.hour !== null).map(s => s.hour);
  const minH = hours.length ? Math.min(...hours) : 11, maxH = hours.length ? Math.max(...hours) : 22;
  const hourRange = Array.from({ length: maxH - minH + 1 }, (_, i) => minH + i);
  reportCharts.time = new Chart(document.getElementById('timeChart'), {
    type: 'bar',
    data: {
      labels: hourRange.map(hourLabel),
      datasets: [{ label: 'People', data: hourRange.map(h => hours.filter(x => x === h).length),
        backgroundColor: '#257de0', borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 28 }]
    },
    options: baseChartOptions({
      plugins: { ...baseChartOptions().plugins, legend: { display: false } },
      scales: {
        x: { ticks: { color: CHART_MUTED }, grid: { display: false }, title: { display: true, text: 'Hour (IST)', color: CHART_MUTED } },
        y: { beginAtZero: true, ticks: { precision: 0, color: CHART_MUTED }, grid: { color: CHART_GRID }, border: { display: false },
             title: { display: true, text: 'People', color: CHART_MUTED } }
      }
    })
  });

  renderSessionDetail(sessions);
  renderSubmissionTable(subs);
}

function levelCell(n, total, level) {
  if (!n) return '<td class="num muted">0</td>';
  return `<td class="num"><span class="lvl-dot" style="background:${LEVEL_BY_KEY[level].color}"></span>${n}<span class="muted"> (${Math.round(n / total * 100)}%)</span></td>`;
}

function renderSessionDetail(sessions) {
  const host = document.getElementById('session-detail');
  if (!sessions.length) { host.innerHTML = ''; return; }
  host.innerHTML = sessions.map(s => {
    const people = s.subs.length;
    const guessed = s.subs.some(x => x.mealGuessed);
    const rows = [...s.items.values()].map((it, i) => {
      const total = it.good + it.average + it.poor;
      return `<tr><td class="num">${i + 1}</td><td>${escapeHtml(it.name)}</td>${levelCell(it.good, total, 'good')}${levelCell(it.average, total, 'average')}${levelCell(it.poor, total, 'poor')}<td>${escapeHtml(remarksText(it.remarks)) || '<span class="muted">—</span>'}</td></tr>`;
    }).join('');
    return `<section class="session-card">
      <header><h4><i class="bi ${s.meal === 'dinner' ? 'bi-moon-stars' : 'bi-sun'}"></i> ${formatDateLong(s.date)} · ${SESSION_LABEL[s.meal]}</h4>
        <span class="muted">${people} ${people === 1 ? 'person' : 'people'}${guessed ? ' · some older feedback has no session saved; worked out from the time' : ''}</span></header>
      ${rows ? `<table class="report-table"><thead><tr><th>S.No</th><th>Menu item</th><th>Good</th><th>Average</th><th>Poor</th><th>Remarks</th></tr></thead><tbody>${rows}</tbody></table>`
             : '<p class="muted">No menu was saved for this session, and no items were rated.</p>'}
    </section>`;
  }).join('');
}

function renderSubmissionTable(subs) {
  const body = document.getElementById('submission-table-body');
  body.innerHTML = subs.map(s => {
    const loved = [...s.liked.values()].join(', ');
    const problems = [...s.problems.values()].map(p => `${p.name}: ${p.reasons.join(', ')}`).join('; ');
    const lvl = LEVEL_BY_KEY[overallLevel(s.rating)];
    return `<tr><td>${formatDate(s.date)}</td><td>${escapeHtml(s.time) || '—'}</td><td>${SESSION_LABEL[s.meal]}</td>
      <td>${escapeHtml(s.employeeId) || '—'}</td><td>${escapeHtml(s.name) || '—'}</td><td>${escapeHtml(s.department) || '—'}</td>
      <td class="num"><span class="lvl-dot" style="background:${lvl.color}"></span>${lvl.label}</td>
      <td>${escapeHtml(loved) || '—'}</td><td>${escapeHtml(problems) || '—'}</td></tr>`;
  }).join('') || '<tr><td colspan="9" class="muted">No feedback for this selection.</td></tr>';
}

// ---------- Downloads ----------
function downloadName(data, ext) {
  const r = data.range;
  const span = !r ? 'All' : r.start === r.end ? r.start : `${r.start}_to_${r.end}`;
  const sess = data.sessionFilter === 'all' ? '' : `_${SESSION_LABEL[data.sessionFilter]}`;
  return `Canteen_Feedback_${span}${sess}.${ext}`;
}

// Excel: one row per person per menu item (the paper form as a table), plus summaries
async function downloadFeedbackExcel() {
  if (typeof XLSX === 'undefined') { alert('The Excel library did not load. Check the internet connection and try again.'); return; }
  const data = await getReportData();
  if (!data.subs.length) { alert('No feedback for this selection.'); return; }

  const formRows = [];
  data.subs.slice().reverse().forEach(sub => {
    const items = formItems(sub, data.menus);
    (items.length ? items : ['(no menu saved)']).forEach((name, i) => {
      const v = items.length ? itemVerdict(sub, name) : { level: overallLevel(sub.rating), remarks: '' };
      formRows.push({
        Date: formatDate(sub.date), Time: sub.time, Session: SESSION_LABEL[sub.meal],
        'E.No': sub.employeeId, Name: sub.name, Department: sub.department,
        'Overall': LEVEL_BY_KEY[overallLevel(sub.rating)].label,
        'S.No': i + 1, Description: name,
        Good: v.level === 'good' ? '✓' : '', Average: v.level === 'average' ? '✓' : '', Poor: v.level === 'poor' ? '✓' : '',
        Remarks: v.remarks
      });
    });
  });

  const summaryRows = [];
  data.sessions.slice().reverse().forEach(s => [...s.items.values()].forEach((it, i) => summaryRows.push({
    Date: formatDate(s.date), Session: SESSION_LABEL[s.meal], People: s.subs.length, 'S.No': i + 1, 'Menu item': it.name,
    Good: it.good, Average: it.average, Poor: it.poor, Remarks: remarksText(it.remarks)
  })));

  const menuRows = data.sessions.slice().reverse().map(s => ({
    Date: formatDate(s.date), Session: SESSION_LABEL[s.meal],
    'Menu served': (data.menus[`${s.date}_${s.meal}`] || []).map(titleCase).join(', ') || '(no menu saved)'
  }));

  const wb = XLSX.utils.book_new();
  const add = (rows, name, widths) => { const ws = XLSX.utils.json_to_sheet(rows); ws['!cols'] = widths.map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name); };
  add(formRows, 'Feedback forms', [11, 9, 8, 10, 18, 16, 8, 5, 24, 6, 8, 6, 40]);
  add(summaryRows, 'Menu summary', [11, 8, 7, 5, 24, 6, 8, 6, 50]);
  add(menuRows, 'Menus served', [11, 8, 90]);
  XLSX.writeFile(wb, downloadName(data, 'xlsx'));
}

// Printable forms in the paper layout (save as PDF from the print dialog)
async function downloadFeedbackForms() {
  // Open the window inside the click so pop-up blockers allow it, then fill it
  const win = window.open('', '_blank');
  if (!win) { alert('Allow pop-ups for this page to download the feedback forms.'); return; }
  win.document.write('<p style="font-family:sans-serif;padding:20px">Preparing feedback forms…</p>');
  const data = await getReportData();
  if (!data.subs.length) { win.close(); alert('No feedback for this selection.'); return; }

  const tick = on => (on ? '✓' : '');
  const forms = data.subs.slice().reverse().map(sub => {
    const items = formItems(sub, data.menus);
    const rows = items.length ? items.map((name, i) => {
      const v = itemVerdict(sub, name);
      return `<tr><td class="c">${i + 1}</td><td>${escapeHtml(name)}</td><td class="c tick">${tick(v.level === 'good')}</td><td class="c tick">${tick(v.level === 'average')}</td><td class="c tick">${tick(v.level === 'poor')}</td><td>${escapeHtml(v.remarks)}</td></tr>`;
    }).join('') : `<tr><td class="c">1</td><td>Overall meal (no menu saved)</td><td class="c tick">${tick(sub.rating >= 4)}</td><td class="c tick">${tick(sub.rating >= 2 && sub.rating < 4)}</td><td class="c tick">${tick(sub.rating < 2)}</td><td></td></tr>`;
    return `<div class="form">
      <h2>${SESSION_LABEL[sub.meal]} Feed Back Form</h2>
      <div class="top">
        <div class="when"><div><b>Date</b> ${formatDate(sub.date)}</div><div><b>Time</b> ${escapeHtml(sub.time)}</div></div>
        <table class="who"><tr><th>E.No</th><td>${escapeHtml(sub.employeeId)}</td></tr><tr><th>Name</th><td>${escapeHtml(sub.name)}</td></tr><tr><th>Dept</th><td>${escapeHtml(sub.department)}</td></tr></table>
      </div>
      <table class="items"><thead><tr><th class="sno">S.No</th><th>Description</th><th class="lv">Good</th><th class="lv">Average</th><th class="lv">Poor</th><th class="rm">Remarks</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="sign">Signature</div>
    </div>`;
  }).join('');

  win.document.open();
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(downloadName(data, 'pdf').replace(/\.pdf$/, ''))}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Calibri, Arial, sans-serif; color: #000; margin: 0; }
    .sheet { max-width: 190mm; margin: 0 auto; padding: 0 4mm; }
    .bar { position: sticky; top: 0; background: #f3f6f9; border-bottom: 1px solid #ccd; padding: 10px 14px; font-size: 14px; }
    .bar button { font-size: 14px; padding: 6px 14px; margin-right: 10px; cursor: pointer; }
    .form { break-inside: avoid; page-break-inside: avoid; padding: 6mm 0 8mm; border-bottom: 1px dashed #bbb; }
    .form:last-child { border-bottom: none; }
    h2 { text-align: center; font-size: 15px; text-decoration: underline; margin: 0 0 8px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; font-size: 13px; }
    .when div { margin-bottom: 4px; }
    table { border-collapse: collapse; }
    .who th, .who td { border: 1px solid #000; padding: 3px 8px; font-size: 12px; text-align: left; }
    .who td { min-width: 150px; }
    .items { width: 100%; font-size: 12px; }
    .items th, .items td { border: 1px solid #000; padding: 4px 6px; vertical-align: top; }
    .items th { text-align: left; }
    .sno { width: 38px; } .lv { width: 58px; text-align: center !important; } .rm { width: 32%; }
    .c { text-align: center; } .tick { font-size: 14px; font-weight: bold; }
    .sign { text-align: right; margin-top: 18px; font-size: 12px; font-weight: bold; padding-right: 40px; }
    .sign::before { content: ''; display: inline-block; width: 140px; border-bottom: 1px solid #000; margin-right: 8px; vertical-align: bottom; }
    @media print { .bar { display: none; } .form { border-bottom: none; } }
  </style></head><body>
  <div class="bar"><button onclick="print()">Save as PDF / Print</button>${data.subs.length} form(s) · ${escapeHtml(describeRange(data.range))}${data.sessionFilter === 'all' ? '' : ' · ' + SESSION_LABEL[data.sessionFilter]}</div>
  <div class="sheet">${forms}</div>
  <script>setTimeout(() => print(), 400);<\/script>
  </body></html>`);
  win.document.close();
}

// Flat CSV (kept for the "Download Feedback" button on the menu tab)
async function exportFeedbackCsv() {
  const data = await getReportData();
  if (!data.subs.length) { alert('No feedback available to download.'); return; }
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Date', 'Time', 'Session', 'E.No', 'Name', 'Department', 'Overall', 'Menu item', 'Rating', 'Remarks'].map(q).join(',')];
  data.subs.slice().reverse().forEach(sub => {
    const items = formItems(sub, data.menus);
    (items.length ? items : ['']).forEach(name => {
      const v = name ? itemVerdict(sub, name) : { level: overallLevel(sub.rating), remarks: '' };
      lines.push([formatDate(sub.date), sub.time, SESSION_LABEL[sub.meal], sub.employeeId, sub.name, sub.department,
        LEVEL_BY_KEY[overallLevel(sub.rating)].label, name, (v.level ? LEVEL_BY_KEY[v.level].label : 'Not rated'), v.remarks].map(q).join(','));
    });
  });
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob); link.download = downloadName(data, 'csv');
  document.body.appendChild(link); link.click(); document.body.removeChild(link);
}
