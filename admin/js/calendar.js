// calendar.js — Vanprasth CRM
// Monthly calendar view of visits: month grid with status dots, click-a-date
// to list that day's visits, an "Upcoming Visits" side list, and Edit/Delete
// actions that reuse the same visit form pattern as visits.js.

import { requireAuthenticated, supabase } from './supabase.js';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let allVisits = [];
let allRegistrations = [];
let viewYear;
let viewMonth; // 0-indexed
let selectedDate = null; // 'YYYY-MM-DD'
let currentMode = 'edit'; // 'edit' | 'view'
let currentVisitId = null;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------
const calWeekdaysEl = document.getElementById('calWeekdays');
const calGridEl = document.getElementById('calGrid');
const monthLabelEl = document.getElementById('monthLabel');
const prevMonthBtn = document.getElementById('prevMonthBtn');
const nextMonthBtn = document.getElementById('nextMonthBtn');
const todayBtn = document.getElementById('todayBtn');

const selectedDateLabelEl = document.getElementById('selectedDateLabel');
const selectedDateCountEl = document.getElementById('selectedDateCount');
const dayVisitListEl = document.getElementById('dayVisitList');
const upcomingVisitListEl = document.getElementById('upcomingVisitList');

const todayCountCardEl = document.getElementById('todayCountCard');
const weekCountCardEl = document.getElementById('weekCountCard');
const upcomingCountCardEl = document.getElementById('upcomingCountCard');
const monthCountCardEl = document.getElementById('monthCountCard');

const formPanel = document.getElementById('visitFormPanel');
const formTitle = document.getElementById('formTitle');
const residentSelect = document.getElementById('resident_id');
const visitDateInput = document.getElementById('visit_date');
const visitTimeInput = document.getElementById('visit_time');
const volunteerInput = document.getElementById('volunteer');
const statusSelect = document.getElementById('status');
const notesInput = document.getElementById('notes');
const saveBtn = document.getElementById('saveVisitBtn');
const cancelBtn = document.getElementById('cancelVisitBtn');

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
init();

async function init() {
  if (!await requireAuthenticated()) return;
  const now = new Date();
  viewYear = now.getFullYear();
  viewMonth = now.getMonth();

  attachEvents();
  await loadRegistrations();
  await loadVisits();
}

function attachEvents() {
  prevMonthBtn.addEventListener('click', () => {
    viewMonth -= 1;
    if (viewMonth < 0) {
      viewMonth = 11;
      viewYear -= 1;
    }
    renderCalendar();
  });

  nextMonthBtn.addEventListener('click', () => {
    viewMonth += 1;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear += 1;
    }
    renderCalendar();
  });

  todayBtn.addEventListener('click', () => {
    const now = new Date();
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    renderCalendar();
    selectDate(todayStr());
  });

  cancelBtn.addEventListener('click', closeForm);
  saveBtn.addEventListener('click', saveVisit);
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------
async function loadRegistrations() {
  const { data, error } = await supabase
    .from('registrations')
    .select('id, full_name, phone')
    .order('full_name', { ascending: true });

  if (error) {
    console.error('Error loading registrations:', error);
    allRegistrations = [];
    return;
  }

  allRegistrations = data || [];
  populateResidentSelect();
}

function populateResidentSelect() {
  residentSelect.innerHTML =
    '<option value="">Select resident...</option>' +
    allRegistrations
      .map(
        (r) =>
          `<option value="${r.id}">${escapeHTML(r.full_name)} — ${escapeHTML(
            r.phone || 'N/A'
          )}</option>`
      )
      .join('');
}

async function loadVisits() {
  const { data, error } = await supabase
    .from('visits')
    .select(
      `
      id,
      visit_date,
      visit_time,
      volunteer,
      status,
      notes,
      registration_id,
      registrations ( full_name, phone )
    `
    )
    .order('visit_date', { ascending: true })
    .order('visit_time', { ascending: true });

  if (error) {
    console.error('Error loading visits:', error);
    allVisits = [];
    dayVisitListEl.innerHTML = `<div class="visit-list-empty">Failed to load visits.</div>`;
    upcomingVisitListEl.innerHTML = `<div class="visit-list-empty">Failed to load visits.</div>`;
    return;
  }

  allVisits = data || [];
  renderCards();
  renderCalendar();
  renderUpcomingList();

  if (selectedDate) {
    renderDayList(selectedDate);
  }
}

// ---------------------------------------------------------------------------
// Dashboard cards
// ---------------------------------------------------------------------------
function renderCards() {
  const today = todayStr();
  const in7 = addDaysStr(today, 7);

  const todayCount = allVisits.filter((v) => v.visit_date === today).length;
  const weekCount = allVisits.filter(
    (v) => v.visit_date >= today && v.visit_date <= in7
  ).length;
  const upcomingCount = allVisits.filter(
    (v) => v.visit_date >= today && v.status === 'Scheduled'
  ).length;

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthCount = allVisits.filter((v) =>
    (v.visit_date || '').startsWith(monthPrefix)
  ).length;

  todayCountCardEl.textContent = todayCount;
  weekCountCardEl.textContent = weekCount;
  upcomingCountCardEl.textContent = upcomingCount;
  monthCountCardEl.textContent = monthCount;
}

// ---------------------------------------------------------------------------
// Monthly calendar grid
// ---------------------------------------------------------------------------
function renderCalendar() {
  // Recompute the "this month" card count whenever the visible month changes
  renderCards();

  monthLabelEl.textContent = new Date(viewYear, viewMonth, 1).toLocaleDateString(
    'en-IN',
    { month: 'long', year: 'numeric' }
  );

  calWeekdaysEl.innerHTML = WEEKDAYS.map(
    (d) => `<div class="cal-weekday">${d}</div>`
  ).join('');

  const firstOfMonth = new Date(viewYear, viewMonth, 1);
  const startOffset = firstOfMonth.getDay(); // 0=Sun
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const today = todayStr();

  const visitsByDate = groupVisitsByDate();

  let cellsHtml = '';

  for (let i = 0; i < startOffset; i++) {
    cellsHtml += `<div class="cal-cell cal-empty"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(
      day
    ).padStart(2, '0')}`;
    const dayVisits = visitsByDate[dateStr] || [];

    const isToday = dateStr === today;
    const isSelected = dateStr === selectedDate;

    const statusCounts = {};
    dayVisits.forEach((v) => {
      statusCounts[v.status] = (statusCounts[v.status] || 0) + 1;
    });

    const dotsHtml = Object.keys(statusCounts)
      .slice(0, 4)
      .map((s) => `<span class="cal-dot ${escapeHTML(s)}"></span>`)
      .join('');

    const moreHtml =
      dayVisits.length > 0
        ? `<span class="cal-more">${dayVisits.length} visit${
            dayVisits.length > 1 ? 's' : ''
          }</span>`
        : '';

    cellsHtml += `
      <div class="cal-cell ${isToday ? 'cal-today' : ''} ${
      isSelected ? 'cal-selected' : ''
    }" data-date="${dateStr}">
        <div class="cal-daynum">${day}</div>
        <div class="cal-dots">${dotsHtml}</div>
        ${moreHtml}
      </div>
    `;
  }

  calGridEl.innerHTML = cellsHtml;

  calGridEl.querySelectorAll('.cal-cell[data-date]').forEach((cell) => {
    cell.addEventListener('click', () => selectDate(cell.dataset.date));
  });
}

function groupVisitsByDate() {
  const map = {};
  allVisits.forEach((v) => {
    if (!v.visit_date) return;
    if (!map[v.visit_date]) map[v.visit_date] = [];
    map[v.visit_date].push(v);
  });
  return map;
}

// ---------------------------------------------------------------------------
// Selected day list
// ---------------------------------------------------------------------------
function selectDate(dateStr) {
  selectedDate = dateStr;
  renderCalendar();
  renderDayList(dateStr);
}

function renderDayList(dateStr) {
  const dayVisits = allVisits.filter((v) => v.visit_date === dateStr);

  selectedDateLabelEl.textContent = formatDate(dateStr);
  selectedDateCountEl.textContent = `${dayVisits.length} visit${
    dayVisits.length === 1 ? '' : 's'
  }`;

  if (!dayVisits.length) {
    dayVisitListEl.innerHTML = `<div class="visit-list-empty">No visits scheduled on this date.</div>`;
    return;
  }

  dayVisitListEl.innerHTML = dayVisits.map(renderVisitListItem).join('');
  attachListItemEvents(dayVisitListEl);
}

function renderUpcomingList() {
  const today = todayStr();
  const upcoming = allVisits
    .filter((v) => v.visit_date >= today && v.status === 'Scheduled')
    .sort((a, b) => {
      if (a.visit_date !== b.visit_date) return a.visit_date < b.visit_date ? -1 : 1;
      return (a.visit_time || '').localeCompare(b.visit_time || '');
    })
    .slice(0, 5);

  if (!upcoming.length) {
    upcomingVisitListEl.innerHTML = `<div class="visit-list-empty">No upcoming visits scheduled.</div>`;
    return;
  }

  upcomingVisitListEl.innerHTML = upcoming.map(renderVisitListItem).join('');
  attachListItemEvents(upcomingVisitListEl);
}

function renderVisitListItem(v) {
  return `
    <div class="visit-list-item">
      <div class="vli-top">
        <div>
          <div class="vli-name">${escapeHTML(v.registrations?.full_name || 'Unknown')}</div>
        </div>
        ${statusBadge(v.status)}
      </div>
      <div class="vli-meta">
        ${formatDate(v.visit_date)} · ${formatTime(v.visit_time)}${
    v.volunteer ? ` · ${escapeHTML(v.volunteer)}` : ''
  }
      </div>
      <div class="row-actions">
        <button data-action="view" data-id="${v.id}">View</button>
        <button data-action="edit" data-id="${v.id}">Edit</button>
        <button data-action="delete" data-id="${v.id}">Delete</button>
      </div>
    </div>
  `;
}

function attachListItemEvents(container) {
  container.querySelectorAll('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', handleListAction);
  });
}

async function handleListAction(e) {
  const action = e.currentTarget.dataset.action;
  const id = e.currentTarget.dataset.id;
  const visit = allVisits.find((v) => String(v.id) === String(id));
  if (!visit) return;

  if (action === 'view') openForm('view', visit);
  if (action === 'edit') openForm('edit', visit);
  if (action === 'delete') await deleteVisit(id);
}

async function deleteVisit(id) {
  if (!confirm('Delete this visit permanently? This cannot be undone.')) return;

  const { error } = await supabase.from('visits').delete().eq('id', id);

  if (error) {
    console.error('Error deleting visit:', error);
    alert('Failed to delete visit.');
    return;
  }

  await loadVisits();
}

// ---------------------------------------------------------------------------
// Form (Edit / View) — same field set/behaviour as the Visits page form
// ---------------------------------------------------------------------------
function openForm(mode, visit) {
  currentMode = mode;
  currentVisitId = visit.id;

  const isView = mode === 'view';
  residentSelect.disabled = isView;
  visitDateInput.disabled = isView;
  visitTimeInput.disabled = isView;
  volunteerInput.disabled = isView;
  statusSelect.disabled = isView;
  notesInput.disabled = isView;
  saveBtn.style.display = isView ? 'none' : 'inline-block';

  formTitle.textContent = mode === 'edit' ? 'Edit Visit' : 'View Visit';
  residentSelect.value = visit.registration_id || '';
  visitDateInput.value = visit.visit_date || '';
  visitTimeInput.value = visit.visit_time || '';
  volunteerInput.value = visit.volunteer || '';
  statusSelect.value = visit.status || 'Scheduled';
  notesInput.value = visit.notes || '';

  formPanel.style.display = 'block';
  formPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeForm() {
  formPanel.style.display = 'none';
  currentMode = 'edit';
  currentVisitId = null;
}

async function saveVisit() {
  if (!currentVisitId) return;

  const registration_id = residentSelect.value;
  const visit_date = visitDateInput.value;
  const visit_time = visitTimeInput.value;
  const volunteer = volunteerInput.value.trim();
  const status = statusSelect.value;
  const notes = notesInput.value.trim();

  if (!registration_id) return alert('Please select a resident.');
  if (!visit_date) return alert('Please select a visit date.');
  if (!visit_time) return alert('Please select a visit time.');

  const payload = { registration_id, visit_date, visit_time, volunteer, status, notes };

  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving...';

  const { error } = await supabase.from('visits').update(payload).eq('id', currentVisitId);

  saveBtn.disabled = false;
  saveBtn.textContent = 'Save Visit';

  if (error) {
    console.error('Error saving visit:', error);
    alert('Failed to save visit.');
    return;
  }

  closeForm();
  await loadVisits();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function statusBadge(status) {
  const colors = {
    Scheduled: { bg: 'rgba(99,178,123,0.15)', text: 'var(--accent2)' },
    Completed: { bg: 'rgba(125,220,155,0.20)', text: 'var(--accent2)' },
    Cancelled: { bg: 'rgba(255,99,99,0.15)', text: '#ff8080' },
  };
  const c = colors[status] || { bg: 'rgba(255,255,255,0.08)', text: 'var(--muted)' };
  return `<span style="background:${c.bg};color:${c.text};padding:4px 10px;border-radius:20px;font-size:.78rem;font-weight:600;display:inline-block;white-space:nowrap;">${escapeHTML(
    status || 'Unknown'
  )}</span>`;
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime(timeStr) {
  if (!timeStr) return '—';
  const [h, m] = timeStr.split(':');
  const hour = parseInt(h, 10);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const hour12 = ((hour + 11) % 12) + 1;
  return `${hour12}:${m} ${suffix}`;
}

function todayStr() {
  return new Date().toISOString().split('T')[0];
}

function addDaysStr(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function escapeHTML(str) {
  return String(str).replace(
    /[&<>"']/g,
    (s) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[s])
  );
}
