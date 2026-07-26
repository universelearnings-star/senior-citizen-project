import { requireAuthenticated, supabase } from "./supabase.js";

/* ==========================================================
   CONFIG
   Adjust these if your table/column names differ.
   Charts that rely on a missing table/column will simply
   render empty instead of breaking the page (see safeSelect).
========================================================== */
const CONFIG = {
  // Total bed capacity used for the Occupancy card/chart.
  CAPACITY: 100,
  // Column each table uses for its date/timestamp.
  DATE_FIELD: {
    registrations: "created_at",
    donations: "created_at",
    visits: "created_at",
    residents: "created_at",
    volunteers: "created_at",
  },
  // residents table is expected to have: gender, date_of_birth, status
  // volunteers table is expected to have: created_at (join date)
};

const MONTH_LABELS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

const PALETTE = {
  accent: "#63b27b",
  accent2: "#7ddc9b",
  muted: "#97a8b8",
  text: "#eef3f7",
  grid: "rgba(255,255,255,.08)",
  series: ["#63b27b","#7ddc9b","#4a90a4","#e0b354","#c46b6b","#8a7fd1","#5fb8d1"],
};

// Global Chart.js theme so every chart matches the dark dashboard.
Chart.defaults.color = PALETTE.muted;
Chart.defaults.font.family = "Inter, Segoe UI, Arial, sans-serif";
Chart.defaults.plugins.legend.labels.color = PALETTE.text;
Chart.defaults.borderColor = PALETTE.grid;

/* ==========================================================
   Helpers
========================================================== */

// Fetches rows from a table/columns pair. Returns [] and logs a
// warning instead of throwing, so one missing table/column never
// breaks the rest of the dashboard.
async function safeSelect(table, columns) {
  try {
    const { data, error } = await supabase.from(table).select(columns);
    if (error) throw error;
    return data || [];
  } catch (err) {
    console.warn(`[analytics] Could not load "${table}" (${columns}):`, err.message || err);
    return [];
  }
}

function monthBuckets(rows, dateField) {
  const months = new Array(12).fill(0);
  rows.forEach(row => {
    const raw = row[dateField];
    if (!raw) return;
    const d = new Date(raw);
    if (isNaN(d)) return;
    months[d.getMonth()]++;
  });
  return months;
}

function cumulativeByMonth(rows, dateField) {
  // Cumulative resident count across the last 12 months (chronological).
  const now = new Date();
  const buckets = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({ label: `${MONTH_LABELS[d.getMonth()]} '${String(d.getFullYear()).slice(2)}`, year: d.getFullYear(), month: d.getMonth(), count: 0 });
  }
  rows.forEach(row => {
    const raw = row[dateField];
    if (!raw) return;
    const d = new Date(raw);
    if (isNaN(d)) return;
    const idx = buckets.findIndex(b => b.year === d.getFullYear() && b.month === d.getMonth());
    if (idx !== -1) buckets[idx].count++;
    else if (d < new Date(buckets[0].year, buckets[0].month, 1)) buckets[0].count++; // fold older admissions into first bucket
  });
  let running = 0;
  return buckets.map(b => { running += b.count; return { label: b.label, total: running }; });
}

function calcAge(dob) {
  if (!dob) return null;
  const d = new Date(dob);
  if (isNaN(d)) return null;
  const diff = Date.now() - d.getTime();
  return Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
}

function money(n) {
  return "₹" + n.toLocaleString("en-IN");
}

/* ==========================================================
   Main
========================================================== */
(async () => {

  if (!await requireAuthenticated()) return;

  const [
    registrations,
    donations,
    visits,
    residents,
    volunteers,
  ] = await Promise.all([
    safeSelect("registrations", `${CONFIG.DATE_FIELD.registrations}`),
    safeSelect("donations", `amount, ${CONFIG.DATE_FIELD.donations}`),
    safeSelect("visits", `status, ${CONFIG.DATE_FIELD.visits}`),
    safeSelect("residents", `gender, date_of_birth, status, ${CONFIG.DATE_FIELD.residents}`),
    safeSelect("volunteers", `${CONFIG.DATE_FIELD.volunteers}`),
  ]);

  /* ---------- Summary cards ---------- */
  document.getElementById("totalRegistrations").textContent = registrations.length;
  document.getElementById("totalVisits").textContent = visits.length;

  const totalDonations = donations.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  document.getElementById("totalDonations").textContent = money(totalDonations);

  document.getElementById("totalResidents").textContent = residents.length;
  document.getElementById("totalVolunteers").textContent = volunteers.length;

  const activeResidents = residents.filter(r => !r.status || r.status.toLowerCase() === "active").length;
  const occupancyPct = CONFIG.CAPACITY > 0 ? Math.round((activeResidents / CONFIG.CAPACITY) * 100) : 0;
  document.getElementById("occupancyRate").textContent = occupancyPct + "%";
  document.getElementById("occupancySub").textContent = `${activeResidents} / ${CONFIG.CAPACITY} beds`;

  /* ---------- Monthly Registrations ---------- */
  const regMonths = monthBuckets(registrations, CONFIG.DATE_FIELD.registrations);
  new Chart(document.getElementById("registrationChart"), {
    type: "bar",
    data: {
      labels: MONTH_LABELS,
      datasets: [{ label: "Registrations", data: regMonths, backgroundColor: PALETTE.accent, borderRadius: 6 }],
    },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: PALETTE.grid } }, x: { grid: { display: false } } } },
  });

  /* ---------- Monthly Donations ---------- */
  const donationTotalsByMonth = new Array(12).fill(0);
  donations.forEach(x => {
    const raw = x[CONFIG.DATE_FIELD.donations];
    if (!raw) return;
    const d = new Date(raw);
    if (isNaN(d)) return;
    donationTotalsByMonth[d.getMonth()] += Number(x.amount) || 0;
  });
  new Chart(document.getElementById("donationChart"), {
    type: "line",
    data: {
      labels: MONTH_LABELS,
      datasets: [{
        label: "Donations (₹)",
        data: donationTotalsByMonth,
        borderColor: PALETTE.accent2,
        backgroundColor: "rgba(125,220,155,.15)",
        fill: true,
        tension: .35,
        pointBackgroundColor: PALETTE.accent2,
      }],
    },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: PALETTE.grid } }, x: { grid: { display: false } } } },
  });

  /* ---------- Visits By Status ---------- */
  const statusCount = { Scheduled: 0, Completed: 0, Cancelled: 0 };
  visits.forEach(x => { statusCount[x.status] = (statusCount[x.status] || 0) + 1; });
  new Chart(document.getElementById("visitChart"), {
    type: "pie",
    data: {
      labels: Object.keys(statusCount),
      datasets: [{ data: Object.values(statusCount), backgroundColor: PALETTE.series }],
    },
  });

  /* ---------- Visit Trend ---------- */
  const visitMonths = monthBuckets(visits, CONFIG.DATE_FIELD.visits);
  new Chart(document.getElementById("visitTrendChart"), {
    type: "line",
    data: {
      labels: MONTH_LABELS,
      datasets: [{
        label: "Visits",
        data: visitMonths,
        borderColor: PALETTE.series[2],
        backgroundColor: "rgba(74,144,164,.15)",
        fill: true,
        tension: .35,
        pointBackgroundColor: PALETTE.series[2],
      }],
    },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: PALETTE.grid } }, x: { grid: { display: false } } } },
  });

  /* ---------- Resident Growth (cumulative, last 12 months) ---------- */
  const growth = cumulativeByMonth(residents, CONFIG.DATE_FIELD.residents);
  new Chart(document.getElementById("residentGrowthChart"), {
    type: "line",
    data: {
      labels: growth.map(g => g.label),
      datasets: [{
        label: "Total Residents",
        data: growth.map(g => g.total),
        borderColor: PALETTE.accent,
        backgroundColor: "rgba(99,178,123,.15)",
        fill: true,
        tension: .3,
        pointBackgroundColor: PALETTE.accent,
      }],
    },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: PALETTE.grid } }, x: { grid: { display: false } } } },
  });

  /* ---------- Occupancy ---------- */
  const vacant = Math.max(CONFIG.CAPACITY - activeResidents, 0);
  new Chart(document.getElementById("occupancyChart"), {
    type: "doughnut",
    data: {
      labels: ["Occupied", "Available"],
      datasets: [{ data: [activeResidents, vacant], backgroundColor: [PALETTE.accent, PALETTE.grid] }],
    },
    options: { cutout: "70%" },
  });

  /* ---------- Age Distribution ---------- */
  const ageBuckets = { "Below 60": 0, "60–69": 0, "70–79": 0, "80–89": 0, "90+": 0 };
  residents.forEach(r => {
    const age = calcAge(r.date_of_birth);
    if (age === null) return;
    if (age < 60) ageBuckets["Below 60"]++;
    else if (age < 70) ageBuckets["60–69"]++;
    else if (age < 80) ageBuckets["70–79"]++;
    else if (age < 90) ageBuckets["80–89"]++;
    else ageBuckets["90+"]++;
  });
  new Chart(document.getElementById("ageChart"), {
    type: "bar",
    data: {
      labels: Object.keys(ageBuckets),
      datasets: [{ label: "Residents", data: Object.values(ageBuckets), backgroundColor: PALETTE.series[3], borderRadius: 6 }],
    },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: PALETTE.grid } }, x: { grid: { display: false } } } },
  });

  /* ---------- Gender Distribution ---------- */
  const genderCount = {};
  residents.forEach(r => {
    const g = r.gender ? r.gender.trim() : "Unspecified";
    genderCount[g] = (genderCount[g] || 0) + 1;
  });
  new Chart(document.getElementById("genderChart"), {
    type: "pie",
    data: {
      labels: Object.keys(genderCount),
      datasets: [{ data: Object.values(genderCount), backgroundColor: PALETTE.series }],
    },
  });

  /* ---------- Volunteer Statistics (monthly sign-ups) ---------- */
  const volMonths = monthBuckets(volunteers, CONFIG.DATE_FIELD.volunteers);
  new Chart(document.getElementById("volunteerChart"), {
    type: "bar",
    data: {
      labels: MONTH_LABELS,
      datasets: [{ label: "New Volunteers", data: volMonths, backgroundColor: PALETTE.series[5], borderRadius: 6 }],
    },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: PALETTE.grid } }, x: { grid: { display: false } } } },
  });

})();
