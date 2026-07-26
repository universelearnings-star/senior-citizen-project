// volunteers.js — Vanprasth CRM
// Full volunteer management: dashboard cards, search/availability/status filters,
// assigned-visit performance stats (joined from visits by volunteer name),
// pagination, and View/Edit/Activate/Deactivate/Delete actions.

import { requireAuthenticated, supabase } from './supabase.js';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let allVolunteers = [];
let allVisits = [];
let currentMode = 'create'; // 'create' | 'edit' | 'view'
let currentVolunteerId = null;

const PAGE_SIZE = 10;
let currentPage = 1;

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------
const tableBody = document.getElementById('volunteerTable');
const searchInput = document.getElementById('searchVolunteer');
const availabilityFilter = document.getElementById('availabilityFilter');
const statusFilter = document.getElementById('statusFilter');
const refreshBtn = document.getElementById('refreshBtn');
const openFormBtn = document.getElementById('openFormBtn');

const formPanel = document.getElementById('volunteerFormPanel');
const formTitle = document.getElementById('formTitle');
const nameInput = document.getElementById('name');
const phoneInput = document.getElementById('phone');
const emailInput = document.getElementById('email');
const addressInput = document.getElementById('address');
const availabilityInput = document.getElementById('availability');
const statusInput = document.getElementById('status');
const notesInput = document.getElementById('notes');
const saveBtn = document.getElementById('saveVolunteerBtn');
const cancelBtn = document.getElementById('cancelVolunteerBtn');

const totalCountEl = document.getElementById('totalCount');
const activeCountEl = document.getElementById('activeCount');
const assignedCountEl = document.getElementById('assignedCount');
const avgRateEl = document.getElementById('avgRate');

const prevPageBtn = document.getElementById('prevPageBtn');
const nextPageBtn = document.getElementById('nextPageBtn');
const pageInfoEl = document.getElementById('pageInfo');

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
init();

async function init() {
  if (!await requireAuthenticated()) return;
  attachEvents();
  await loadVisits();
  await loadVolunteers();
}

function attachEvents() {
  openFormBtn.addEventListener('click', () => openForm('create'));
  cancelBtn.addEventListener('click', closeForm);
  saveBtn.addEventListener('click', saveVolunteer);

  searchInput.addEventListener('input', () => {
    currentPage = 1;
    renderTable();
  });
  availabilityFilter.addEventListener('change', () => {
    currentPage = 1;
    renderTable();
  });
  statusFilter.addEventListener('change', () => {
    currentPage = 1;
    renderTable();
  });

  refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    await loadVisits();
    await loadVolunteers();
    refreshBtn.disabled = false;
  });

  prevPageBtn.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage -= 1;
      renderTable();
    }
  });
  nextPageBtn.addEventListener('click', () => {
    currentPage += 1;
    renderTable();
  });
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------
async function loadVisits() {
  const { data, error } = await supabase
    .from('visits')
    .select('id, volunteer, status');

  if (error) {
    console.error('Error loading visits for volunteer stats:', error);
    allVisits = [];
    return;
  }

  allVisits = data || [];
}

async function loadVolunteers() {
  tableBody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:40px;">Loading volunteers...</td></tr>`;

  const { data, error } = await supabase
    .from('volunteers')
    .select('id, name, phone, email, address, availability, status, notes')
    .order('name', { ascending: true });

  if (error) {
    console.error('Error loading volunteers:', error);
    tableBody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:40px;">Failed to load volunteers.</td></tr>`;
    return;
  }

  allVolunteers = data || [];
  renderCards();
  renderTable();
}

// ---------------------------------------------------------------------------
// Performance helpers (visits are matched to a volunteer by name)
// ---------------------------------------------------------------------------
function getVolunteerStats(name) {
  const key = (name || '').trim().toLowerCase();
  const assigned = allVisits.filter(
    (v) => (v.volunteer || '').trim().toLowerCase() === key
  );
  const completed = assigned.filter((v) => v.status === 'Completed').length;
  const cancelled = assigned.filter((v) => v.status === 'Cancelled').length;
  const scheduled = assigned.filter((v) => v.status === 'Scheduled').length;
  const rate = assigned.length ? Math.round((completed / assigned.length) * 100) : 0;

  return { assigned: assigned.length, completed, cancelled, scheduled, rate };
}

// ---------------------------------------------------------------------------
// Dashboard cards
// ---------------------------------------------------------------------------
function renderCards() {
  const totalCount = allVolunteers.length;
  const activeCount = allVolunteers.filter((v) => v.status === 'Active').length;

  const statsList = allVolunteers.map((v) => getVolunteerStats(v.name));
  const assignedCount = statsList.reduce((sum, s) => sum + s.assigned, 0);
  const ratedList = statsList.filter((s) => s.assigned > 0);
  const avgRate = ratedList.length
    ? Math.round(ratedList.reduce((sum, s) => sum + s.rate, 0) / ratedList.length)
    : 0;

  totalCountEl.textContent = totalCount;
  activeCountEl.textContent = activeCount;
  assignedCountEl.textContent = assignedCount;
  avgRateEl.textContent = `${avgRate}%`;
}

// ---------------------------------------------------------------------------
// Table rendering (with pagination)
// ---------------------------------------------------------------------------
function renderTable() {
  const searchTerm = searchInput.value.trim().toLowerCase();
  const availabilityVal = availabilityFilter.value;
  const statusVal = statusFilter.value;

  const filtered = allVolunteers.filter((v) => {
    const name = (v.name || '').toLowerCase();
    const phone = (v.phone || '').toLowerCase();
    const email = (v.email || '').toLowerCase();

    const matchesSearch =
      !searchTerm ||
      name.includes(searchTerm) ||
      phone.includes(searchTerm) ||
      email.includes(searchTerm);

    const matchesAvailability = !availabilityVal || v.availability === availabilityVal;
    const matchesStatus = !statusVal || v.status === statusVal;

    return matchesSearch && matchesAvailability && matchesStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  pageInfoEl.textContent = `Page ${currentPage} of ${totalPages}`;
  prevPageBtn.disabled = currentPage <= 1;
  nextPageBtn.disabled = currentPage >= totalPages;

  if (!pageItems.length) {
    tableBody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:40px;">No volunteers found.</td></tr>`;
    return;
  }

  tableBody.innerHTML = pageItems
    .map((v) => {
      const stats = getVolunteerStats(v.name);
      return `
    <tr>
      <td>${escapeHTML(v.name)}</td>
      <td>${escapeHTML(v.phone || '—')}</td>
      <td>${escapeHTML(v.email || '—')}</td>
      <td><span class="avail-badge">${escapeHTML(v.availability || '—')}</span></td>
      <td>${stats.assigned}</td>
      <td>${stats.completed}</td>
      <td>
        <div class="rate-bar-wrap">
          <div class="rate-bar"><div class="rate-bar-fill" style="width:${stats.rate}%;"></div></div>
          <span>${stats.rate}%</span>
        </div>
      </td>
      <td>${statusBadge(v.status)}</td>
      <td>
        <div class="row-actions">
          <button class="btn-sm" data-action="view" data-id="${v.id}">View</button>
          <button class="btn-sm" data-action="edit" data-id="${v.id}">Edit</button>
          ${
            v.status === 'Active'
              ? `<button class="btn-sm" data-action="deactivate" data-id="${v.id}">Deactivate</button>`
              : `<button class="btn-sm" data-action="activate" data-id="${v.id}">Activate</button>`
          }
          <button class="btn-sm btn-danger" data-action="delete" data-id="${v.id}">Delete</button>
        </div>
      </td>
    </tr>
  `;
    })
    .join('');

  tableBody.querySelectorAll('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', handleRowAction);
  });
}

// ---------------------------------------------------------------------------
// Row actions
// ---------------------------------------------------------------------------
async function handleRowAction(e) {
  const action = e.currentTarget.dataset.action;
  const id = e.currentTarget.dataset.id;
  const volunteer = allVolunteers.find((v) => String(v.id) === String(id));
  if (!volunteer) return;

  if (action === 'view') openForm('view', volunteer);
  if (action === 'edit') openForm('edit', volunteer);
  if (action === 'activate') await quickStatusUpdate(id, 'Active');
  if (action === 'deactivate') await quickStatusUpdate(id, 'Inactive');
  if (action === 'delete') await deleteVolunteer(id);
}

async function quickStatusUpdate(id, status) {
  if (!confirm(`Mark this volunteer as ${status}?`)) return;

  const { error } = await supabase.from('volunteers').update({ status }).eq('id', id);

  if (error) {
    console.error('Error updating volunteer status:', error);
    alert('Failed to update volunteer status.');
    return;
  }

  await loadVolunteers();
}

async function deleteVolunteer(id) {
  if (!confirm('Delete this volunteer permanently? This cannot be undone.')) return;

  const { error } = await supabase.from('volunteers').delete().eq('id', id);

  if (error) {
    console.error('Error deleting volunteer:', error);
    alert('Failed to delete volunteer.');
    return;
  }

  await loadVolunteers();
}

// ---------------------------------------------------------------------------
// Form (Add / Edit / View) — reuses the single panel already in volunteers.html
// ---------------------------------------------------------------------------
function openForm(mode, volunteer = null) {
  currentMode = mode;
  currentVolunteerId = volunteer ? volunteer.id : null;

  const isView = mode === 'view';
  nameInput.disabled = isView;
  phoneInput.disabled = isView;
  emailInput.disabled = isView;
  addressInput.disabled = isView;
  availabilityInput.disabled = isView;
  statusInput.disabled = isView;
  notesInput.disabled = isView;
  saveBtn.style.display = isView ? 'none' : 'inline-block';

  if (mode === 'create') {
    formTitle.textContent = 'Add Volunteer';
    nameInput.value = '';
    phoneInput.value = '';
    emailInput.value = '';
    addressInput.value = '';
    availabilityInput.value = 'Weekdays';
    statusInput.value = 'Active';
    notesInput.value = '';
  } else {
    formTitle.textContent = mode === 'edit' ? 'Edit Volunteer' : 'View Volunteer';
    nameInput.value = volunteer.name || '';
    phoneInput.value = volunteer.phone || '';
    emailInput.value = volunteer.email || '';
    addressInput.value = volunteer.address || '';
    availabilityInput.value = volunteer.availability || 'Weekdays';
    statusInput.value = volunteer.status || 'Active';
    notesInput.value = volunteer.notes || '';
  }

  formPanel.style.display = 'block';
  formPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeForm() {
  formPanel.style.display = 'none';
  currentMode = 'create';
  currentVolunteerId = null;
}

async function saveVolunteer() {
  const name = nameInput.value.trim();
  const phone = phoneInput.value.trim();
  const email = emailInput.value.trim();
  const address = addressInput.value.trim();
  const availability = availabilityInput.value;
  const status = statusInput.value;
  const notes = notesInput.value.trim();

  if (!name) return alert('Please enter the volunteer name.');
  if (!phone) return alert('Please enter a phone number.');

  const payload = { name, phone, email, address, availability, status, notes };

  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving...';

  let error;
  if (currentMode === 'edit' && currentVolunteerId) {
    ({ error } = await supabase.from('volunteers').update(payload).eq('id', currentVolunteerId));
  } else {
    ({ error } = await supabase.from('volunteers').insert(payload));
  }

  saveBtn.disabled = false;
  saveBtn.textContent = 'Save Volunteer';

  if (error) {
    console.error('Error saving volunteer:', error);
    alert('Failed to save volunteer.');
    return;
  }

  closeForm();
  await loadVolunteers();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function statusBadge(status) {
  const colors = {
    Active: { bg: 'rgba(99,178,123,0.15)', text: 'var(--accent2)' },
    Inactive: { bg: 'rgba(255,99,99,0.15)', text: '#ff8080' },
  };
  const c = colors[status] || { bg: 'rgba(255,255,255,0.08)', text: 'var(--muted)' };
  return `<span style="background:${c.bg};color:${c.text};padding:6px 12px;border-radius:20px;font-size:.85rem;font-weight:600;display:inline-block;">${escapeHTML(
    status || 'Unknown'
  )}</span>`;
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
