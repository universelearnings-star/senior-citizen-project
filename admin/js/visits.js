// visits.js — Vanprasth CRM
// Full visit management: dashboard cards, search/status/date filters,
// join with registrations for resident info, and View/Edit/Complete/Cancel/Delete actions.

import { escapeHTML, requireAuthenticated, showToast, subscribeRealtime, supabase } from './supabase.js';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let allVisits = [];
let allRegistrations = [];
let currentMode = 'create'; // 'create' | 'edit' | 'view'
let currentVisitId = null;
let refreshTimer = null;

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------
const tableBody = document.getElementById('visitTable');
const searchInput = document.getElementById('searchVisit');
const statusFilter = document.getElementById('statusFilter');
const dateFilter = document.getElementById('dateFilter');
const refreshBtn = document.getElementById('refreshBtn');
const openFormBtn = document.getElementById('openFormBtn');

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

const todayCountEl = document.getElementById('todayCount');
const scheduledCountEl = document.getElementById('scheduledCount');
const completedCountEl = document.getElementById('completedCount');
const cancelledCountEl = document.getElementById('cancelledCount');

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
init();

async function init() {
  if (!await requireAuthenticated()) return;
  attachEvents();
  await Promise.all([loadRegistrations(), loadVisits()]);

  const registrationId = new URLSearchParams(window.location.search).get('registration_id');
  if (registrationId && allRegistrations.some((registration) => String(registration.id) === registrationId)) {
    openForm('create');
    residentSelect.value = registrationId;
  }
  subscribeRealtime('visits-list', {
    tables: ['visits', 'registrations'],
    onEvent: () => {
      clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => { void loadVisits(); }, 120);
    },
    onStatus: (status) => { if (status === 'CHANNEL_ERROR') showToast('Live visit updates are reconnecting.', { error: true }); }
  });
}

function attachEvents() {
  openFormBtn?.addEventListener('click', () => openForm('create'));
  cancelBtn?.addEventListener('click', closeForm);
  saveBtn?.addEventListener('click', () => void saveVisit());

  searchInput?.addEventListener('input', renderTable);
  statusFilter?.addEventListener('change', renderTable);
  dateFilter?.addEventListener('change', renderTable);

  refreshBtn?.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    await loadVisits();
    refreshBtn.disabled = false;
  });
  tableBody?.addEventListener('click', (event) => { void handleRowAction(event); });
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
  if (!residentSelect) return;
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
  if (!tableBody) return;
  tableBody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:40px;">Loading visits...</td></tr>`;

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
    .order('visit_date', { ascending: false });

  if (error) {
    console.error('Error loading visits:', error);
    tableBody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:40px;">Failed to load visits.</td></tr>`;
    return;
  }

  allVisits = data || [];
  renderCards();
  renderTable();
}

// ---------------------------------------------------------------------------
// Dashboard cards
// ---------------------------------------------------------------------------
function renderCards() {
  const todayStr = new Date().toISOString().split('T')[0];

  const todayCount = allVisits.filter((v) => v.visit_date === todayStr).length;
  const scheduledCount = allVisits.filter((v) => v.status === 'Scheduled').length;
  const completedCount = allVisits.filter((v) => v.status === 'Completed').length;
  const cancelledCount = allVisits.filter((v) => v.status === 'Cancelled').length;

  if (todayCountEl) todayCountEl.textContent = todayCount;
  if (scheduledCountEl) scheduledCountEl.textContent = scheduledCount;
  if (completedCountEl) completedCountEl.textContent = completedCount;
  if (cancelledCountEl) cancelledCountEl.textContent = cancelledCount;
}

// ---------------------------------------------------------------------------
// Table rendering
// ---------------------------------------------------------------------------
function renderTable() {
  if (!tableBody) return;
  const searchTerm = searchInput?.value.trim().toLowerCase() || '';
  const statusVal = statusFilter?.value || '';
  const dateVal = dateFilter?.value || '';

  const filtered = allVisits.filter((v) => {
    const residentName = (v.registrations?.full_name || '').toLowerCase();
    const residentPhone = (v.registrations?.phone || '').toLowerCase();
    const volunteer = (v.volunteer || '').toLowerCase();

    const matchesSearch =
      !searchTerm ||
      residentName.includes(searchTerm) ||
      residentPhone.includes(searchTerm) ||
      volunteer.includes(searchTerm);

    const matchesStatus = !statusVal || v.status === statusVal;
    const matchesDate = !dateVal || v.visit_date === dateVal;

    return matchesSearch && matchesStatus && matchesDate;
  });

  if (!filtered.length) {
    tableBody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:40px;">No visits found.</td></tr>`;
    return;
  }

  tableBody.innerHTML = filtered
    .map(
      (v) => `
    <tr>
      <td>${escapeHTML(v.registrations?.full_name || 'Unknown')}</td>
      <td>${escapeHTML(v.registrations?.phone || '—')}</td>
      <td>${formatDate(v.visit_date)}</td>
      <td>${formatTime(v.visit_time)}</td>
      <td>${escapeHTML(v.volunteer || '—')}</td>
      <td>${statusBadge(v.status)}</td>
      <td>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn-sm" data-action="view" data-id="${v.id}">View</button>
          <button class="btn-sm" data-action="edit" data-id="${v.id}">Edit</button>
          ${
            v.status !== 'Completed'
              ? `<button class="btn-sm" data-action="complete" data-id="${v.id}">Complete</button>`
              : ''
          }
          ${
            v.status !== 'Cancelled'
              ? `<button class="btn-sm" data-action="cancel" data-id="${v.id}">Cancel</button>`
              : ''
          }
          <button class="btn-sm btn-danger" data-action="delete" data-id="${v.id}">Delete</button>
        </div>
      </td>
    </tr>
  `
    )
    .join('');

}

// ---------------------------------------------------------------------------
// Row actions
// ---------------------------------------------------------------------------
async function handleRowAction(e) {
  const button = e.target.closest('button[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  const visit = allVisits.find((v) => String(v.id) === String(id));
  if (!visit) return;

  if (action === 'view') openForm('view', visit);
  if (action === 'edit') openForm('edit', visit);
  if (action === 'complete') await quickStatusUpdate(id, 'Completed');
  if (action === 'cancel') await quickStatusUpdate(id, 'Cancelled');
  if (action === 'delete') await deleteVisit(id);
}

async function quickStatusUpdate(id, status) {
  if (!confirm(`Mark this visit as ${status}?`)) return;

  const { error } = await supabase.from('visits').update({ status }).eq('id', id);

  if (error) {
    console.error('Error updating visit status:', error);
    alert('Failed to update visit status.');
    return;
  }

  await loadVisits();
  showToast(`Visit marked ${status.toLowerCase()}.`);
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
  showToast('Visit deleted.');
}

// ---------------------------------------------------------------------------
// Form (Schedule / Edit / View) — reuses the single panel already in visits.html
// ---------------------------------------------------------------------------
function openForm(mode, visit = null) {
  currentMode = mode;
  currentVisitId = visit ? visit.id : null;

  const isView = mode === 'view';
  residentSelect.disabled = isView;
  visitDateInput.disabled = isView;
  visitTimeInput.disabled = isView;
  volunteerInput.disabled = isView;
  statusSelect.disabled = isView;
  notesInput.disabled = isView;
  saveBtn.style.display = isView ? 'none' : 'inline-block';

  if (mode === 'create') {
    formTitle.textContent = 'Schedule Visit';
    residentSelect.value = '';
    visitDateInput.value = '';
    visitTimeInput.value = '';
    volunteerInput.value = '';
    statusSelect.value = 'Scheduled';
    notesInput.value = '';
  } else {
    formTitle.textContent = mode === 'edit' ? 'Edit Visit' : 'View Visit';
    residentSelect.value = visit.registration_id || '';
    visitDateInput.value = visit.visit_date || '';
    visitTimeInput.value = visit.visit_time || '';
    volunteerInput.value = visit.volunteer || '';
    statusSelect.value = visit.status || 'Scheduled';
    notesInput.value = visit.notes || '';
  }

  formPanel.style.display = 'block';
  formPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeForm() {
  formPanel.style.display = 'none';
  currentMode = 'create';
  currentVisitId = null;
}

async function saveVisit() {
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
  const isEdit = currentMode === 'edit' && Boolean(currentVisitId);

  if (saveBtn.disabled) return;
  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving...';

  try {
    let error;
    if (isEdit) {
      ({ error } = await supabase.from('visits').update(payload).eq('id', currentVisitId));
    } else {
      ({ error } = await supabase.from('visits').insert(payload));
    }
    if (error) throw error;
    closeForm();
    await loadVisits();
    showToast(isEdit ? 'Visit updated.' : 'Visit scheduled.');
  } catch (error) {
    console.error('Error saving visit:', error);
    showToast('Failed to save visit.', { error: true });
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save Visit';
  }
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
  return `<span style="background:${c.bg};color:${c.text};padding:6px 12px;border-radius:20px;font-size:.85rem;font-weight:600;display:inline-block;">${escapeHTML(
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
