/* ==========================================================
   VANPRASTH CRM
   Reports Module — Registration / Donation / Visit / Resident
   reports, with CSV, Excel, PDF and Print export.
========================================================== */

import { requireAuthenticated, supabase } from "./supabase.js";

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------
const reportTypeGrid = document.getElementById("reportTypeGrid");
const dateFromInput = document.getElementById("dateFrom");
const dateToInput = document.getElementById("dateTo");
const generateBtn = document.getElementById("generateBtn");
const resetFiltersBtn = document.getElementById("resetFiltersBtn");

const resultsPanel = document.getElementById("resultsPanel");
const reportTitleEl = document.getElementById("reportTitle");
const reportSummaryLine = document.getElementById("reportSummaryLine");
const reportThead = document.getElementById("reportThead");
const reportTbody = document.getElementById("reportTbody");
const reportPagination = document.getElementById("reportPagination");
const printSubtitle = document.getElementById("printSubtitle");

const exportCSVBtn = document.getElementById("exportCSVBtn");
const exportExcelBtn = document.getElementById("exportExcelBtn");
const exportPDFBtn = document.getElementById("exportPDFBtn");
const printBtn = document.getElementById("printBtn");

const statResidents = document.getElementById("statResidents");
const statDonations = document.getElementById("statDonations");
const statVisits = document.getElementById("statVisits");
const statLastReport = document.getElementById("statLastReport");

const logoutLink = document.getElementById("logoutLink");

// ---------------------------------------------------------------------------
// Report definitions
// ---------------------------------------------------------------------------
const REPORTS = {
  registrations: {
    title: "Registration Report",
    table: "registrations",
    dateField: "created_at",
    select: "id, full_name, phone, email, status, created_at, emergency_contact",
    order: { column: "created_at", ascending: false },
    columns: [
      { key: "full_name", label: "Name" },
      { key: "phone", label: "Phone" },
      { key: "status", label: "Status" },
      { key: "created_at", label: "Registered", format: formatDate },
      { key: "emergency_contact", label: "Emergency Contact" },
    ],
  },
  donations: {
    title: "Donation Report",
    table: "donations",
    dateField: "created_at",
    select: "id, full_name, donor_name, email, phone, amount, method, preferred_method, created_at",
    order: { column: "created_at", ascending: false },
    columns: [
      { key: "donor", label: "Donor", get: (d) => d.full_name || d.donor_name || "—" },
      { key: "email", label: "Email" },
      { key: "phone", label: "Phone" },
      { key: "amount", label: "Amount", get: (d) => "₹" + Number(d.amount || 0).toLocaleString("en-IN") },
      { key: "method", label: "Method", get: (d) => d.method || d.preferred_method || "—" },
      { key: "created_at", label: "Date", format: formatDate },
    ],
    summary: (rows) => {
      const total = rows.reduce((s, d) => s + (Number(d.amount) || 0), 0);
      return `<strong>${rows.length}</strong> donations totalling <strong>₹${total.toLocaleString("en-IN")}</strong>`;
    },
  },
  visits: {
    title: "Visit Report",
    table: "visits",
    dateField: "visit_date",
    select: "id, visit_date, visit_time, volunteer, status, notes, registration_id, registrations ( full_name, phone )",
    order: { column: "visit_date", ascending: false },
    columns: [
      { key: "resident", label: "Resident", get: (v) => v.registrations?.full_name || "Unknown" },
      { key: "phone", label: "Phone", get: (v) => v.registrations?.phone || "—" },
      { key: "visit_date", label: "Visit Date", format: formatDate },
      { key: "visit_time", label: "Time", format: formatTime },
      { key: "volunteer", label: "Volunteer" },
      { key: "status", label: "Status" },
      { key: "notes", label: "Notes" },
    ],
  },
  residents: {
    title: "Resident Report",
    table: "residents",
    dateField: "admission_date",
    select: "id, full_name, phone, room, blood_group, medical_history, emergency_contact, admission_date",
    order: { column: "full_name", ascending: true },
    columns: [
      { key: "full_name", label: "Resident Name" },
      { key: "phone", label: "Phone" },
      { key: "room", label: "Room" },
      { key: "blood_group", label: "Blood Group" },
      { key: "medical_history", label: "Medical History" },
      { key: "emergency_contact", label: "Emergency Contact" },
      { key: "admission_date", label: "Admission Date", format: formatDate },
    ],
  },
};

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let currentType = "registrations";
let currentRows = [];
let currentPage = 1;
const ROWS_PER_PAGE = 10;

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
init();

async function init() {
  if (!await requireAuthenticated()) return;
  attachEvents();
  await loadSummaryCards();
}

function attachEvents() {
  reportTypeGrid.querySelectorAll(".report-type-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      reportTypeGrid.querySelectorAll(".report-type-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentType = btn.dataset.type;
    });
  });

  generateBtn.addEventListener("click", generateReport);

  resetFiltersBtn.addEventListener("click", () => {
    dateFromInput.value = "";
    dateToInput.value = "";
  });

  exportCSVBtn.addEventListener("click", exportCSV);
  exportExcelBtn.addEventListener("click", exportExcel);
  exportPDFBtn.addEventListener("click", exportPDF);
  printBtn.addEventListener("click", () => window.print());

  if (logoutLink) {
    logoutLink.addEventListener("click", async (e) => {
      e.preventDefault();
      await supabase.auth.signOut();
      window.location.href = "login.html";
    });
  }
}

// ---------------------------------------------------------------------------
// Summary cards
// ---------------------------------------------------------------------------
async function loadSummaryCards() {
  const [{ count: residentCount }, { data: donationRows }, { count: visitCount }] = await Promise.all([
    supabase.from("registrations").select("id", { count: "exact", head: true }),
    supabase.from("donations").select("amount"),
    supabase.from("visits").select("id", { count: "exact", head: true }),
  ]);

  statResidents.textContent = residentCount ?? "0";

  const totalDonations = (donationRows || []).reduce((s, d) => s + (Number(d.amount) || 0), 0);
  statDonations.textContent = "₹" + totalDonations.toLocaleString("en-IN");

  statVisits.textContent = visitCount ?? "0";
}

// ---------------------------------------------------------------------------
// Report generation
// ---------------------------------------------------------------------------
async function generateReport() {
  const config = REPORTS[currentType];
  generateBtn.disabled = true;
  generateBtn.textContent = "Generating...";

  try {
    let query = supabase.from(config.table).select(config.select);

    const from = dateFromInput.value;
    const to = dateToInput.value;

    if (from) query = query.gte(config.dateField, from);
    if (to) query = query.lte(config.dateField, to);

    query = query.order(config.order.column, { ascending: config.order.ascending });

    const { data, error } = await query;

    if (error) {
      console.error("Error generating report:", error);
      alert("Failed to generate report.");
      return;
    }

    currentRows = data || [];
    currentPage = 1;
    renderReport();

    statLastReport.textContent = config.title.replace(" Report", "");
  } finally {
    generateBtn.disabled = false;
    generateBtn.textContent = "Generate Report";
  }
}

function renderReport() {
  const config = REPORTS[currentType];
  resultsPanel.style.display = "block";
  reportTitleEl.textContent = config.title;

  const from = dateFromInput.value ? formatDate(dateFromInput.value) : "the beginning";
  const to = dateToInput.value ? formatDate(dateToInput.value) : "today";
  printSubtitle.textContent = `${config.title} · ${from} to ${to} · Generated ${new Date().toLocaleString("en-IN")}`;

  reportSummaryLine.innerHTML = config.summary
    ? config.summary(currentRows)
    : `<strong>${currentRows.length}</strong> records found`;

  reportThead.innerHTML = `<tr>${config.columns.map((c) => `<th>${escapeHTML(c.label)}</th>`).join("")}</tr>`;

  if (!currentRows.length) {
    reportTbody.innerHTML = `<tr><td colspan="${config.columns.length}" class="empty-state">No records found for the selected range.</td></tr>`;
    reportPagination.innerHTML = "";
    return;
  }

  renderPage();
}

function renderPage() {
  const config = REPORTS[currentType];
  const totalPages = Math.max(1, Math.ceil(currentRows.length / ROWS_PER_PAGE));
  currentPage = Math.min(currentPage, totalPages);

  const start = (currentPage - 1) * ROWS_PER_PAGE;
  const pageRows = currentRows.slice(start, start + ROWS_PER_PAGE);

  reportTbody.innerHTML = pageRows
    .map((row) => {
      const cells = config.columns
        .map((c) => `<td>${escapeHTML(getCellValue(row, c))}</td>`)
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");

  reportPagination.innerHTML = `
    <button id="prevPageBtn" ${currentPage === 1 ? "disabled" : ""}>Prev</button>
    <span>Page ${currentPage} of ${totalPages}</span>
    <button id="nextPageBtn" ${currentPage === totalPages ? "disabled" : ""}>Next</button>
  `;

  document.getElementById("prevPageBtn").addEventListener("click", () => {
    currentPage--;
    renderPage();
  });
  document.getElementById("nextPageBtn").addEventListener("click", () => {
    currentPage++;
    renderPage();
  });
}

function getCellValue(row, col) {
  const raw = col.get ? col.get(row) : row[col.key];
  if (col.format) return col.format(raw ?? row[col.key]);
  return raw ?? "—";
}

// ---------------------------------------------------------------------------
// Export: CSV
// ---------------------------------------------------------------------------
function exportCSV() {
  const config = REPORTS[currentType];
  if (!currentRows.length) return alert("Generate a report before exporting.");

  const header = config.columns.map((c) => c.label);
  const body = currentRows.map((row) => config.columns.map((c) => csvSafe(getCellValue(row, c))));

  const csv = [header.join(","), ...body.map((r) => r.join(","))].join("\n");

  const blob = new Blob([csv], { type: "text/csv" });
  triggerDownload(blob, `${currentType}-report.csv`);
}

function csvSafe(value) {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// ---------------------------------------------------------------------------
// Export: Excel (via SheetJS, loaded on demand)
// ---------------------------------------------------------------------------
async function exportExcel() {
  const config = REPORTS[currentType];
  if (!currentRows.length) return alert("Generate a report before exporting.");

  exportExcelBtn.disabled = true;
  exportExcelBtn.textContent = "Preparing...";

  try {
    const XLSX = await import("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm");

    const rows = currentRows.map((row) => {
      const obj = {};
      config.columns.forEach((c) => (obj[c.label] = getCellValue(row, c)));
      return obj;
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, config.title.slice(0, 31));
    XLSX.writeFile(workbook, `${currentType}-report.xlsx`);
  } catch (err) {
    console.error("Excel export failed:", err);
    alert("Failed to export Excel file.");
  } finally {
    exportExcelBtn.disabled = false;
    exportExcelBtn.textContent = "Export Excel";
  }
}

// ---------------------------------------------------------------------------
// Export: PDF (via jsPDF + autotable, loaded on demand)
// ---------------------------------------------------------------------------
async function exportPDF() {
  const config = REPORTS[currentType];
  if (!currentRows.length) return alert("Generate a report before exporting.");

  exportPDFBtn.disabled = true;
  exportPDFBtn.textContent = "Preparing...";

  try {
    const { jsPDF } = await import("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/+esm");
    const autoTableModule = await import("https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/+esm");
    const autoTable = autoTableModule.default;

    const doc = new jsPDF({ orientation: config.columns.length > 5 ? "landscape" : "portrait" });

    doc.setFontSize(14);
    doc.text("Vanprasth CRM", 14, 15);
    doc.setFontSize(11);
    doc.text(config.title, 14, 22);
    doc.setFontSize(9);
    doc.setTextColor(120);
    doc.text(`Generated ${new Date().toLocaleString("en-IN")}`, 14, 28);

    autoTable(doc, {
      head: [config.columns.map((c) => c.label)],
      body: currentRows.map((row) => config.columns.map((c) => String(getCellValue(row, c)))),
      startY: 34,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [99, 178, 123] },
    });

    doc.save(`${currentType}-report.pdf`);
  } catch (err) {
    console.error("PDF export failed:", err);
    alert("Failed to export PDF file.");
  } finally {
    exportPDFBtn.disabled = false;
    exportPDFBtn.textContent = "Export PDF";
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatDate(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(String(dateStr).length <= 10 ? dateStr + "T00:00:00" : dateStr);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatTime(timeStr) {
  if (!timeStr) return "—";
  const [h, m] = String(timeStr).split(":");
  const hour = parseInt(h, 10);
  if (isNaN(hour)) return "—";
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = ((hour + 11) % 12) + 1;
  return `${hour12}:${m} ${suffix}`;
}

function escapeHTML(str) {
  return String(str ?? "—").replace(
    /[&<>"']/g,
    (s) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[s])
  );
}
