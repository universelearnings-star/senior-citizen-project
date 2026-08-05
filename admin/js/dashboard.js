import { escapeHTML, requireAuthenticated, showToast, subscribeRealtime, supabase } from "./supabase.js";

const totalRegistrations = document.getElementById("totalRegistrations");
const todayRegistrations = document.getElementById("todayRegistrations");
const totalDonations = document.getElementById("totalDonations");
const upcomingVisits = document.getElementById("upcomingVisits");
const recentRegistrations = document.getElementById("recentRegistrations");
const logoutButton = document.getElementById("logoutBtn");
let refreshTimer = null;
let loadSequence = 0;

function startOfToday() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today.toISOString();
}

async function loadDashboard() {
    const sequence = ++loadSequence;
    const today = new Date().toISOString().slice(0, 10);
    const [totalResult, todayResult, donationResult, visitResult, recentResult] = await Promise.all([
        supabase.from("registrations").select("id", { count: "exact", head: true }),
        supabase.from("registrations").select("id", { count: "exact", head: true }).gte("created_at", startOfToday()),
        supabase.from("donations").select("amount"),
        supabase.from("visits").select("id", { count: "exact", head: true }).ilike("status", "scheduled").gte("visit_date", today),
        supabase.from("registrations").select("id, full_name, email, phone, created_at").order("created_at", { ascending: false }).limit(5)
    ]);
    if (sequence !== loadSequence) return;
    const errors = [totalResult.error, todayResult.error, donationResult.error, visitResult.error, recentResult.error].filter(Boolean);
    if (totalRegistrations) totalRegistrations.textContent = totalResult.error ? "—" : String(totalResult.count ?? 0);
    if (todayRegistrations) todayRegistrations.textContent = todayResult.error ? "—" : String(todayResult.count ?? 0);
    if (totalDonations) {
        const total = (donationResult.data || []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
        totalDonations.textContent = donationResult.error ? "—" : `₹${total.toLocaleString("en-IN")}`;
    }
    if (upcomingVisits) upcomingVisits.textContent = visitResult.error ? "—" : String(visitResult.count ?? 0);
    renderRecentRegistrations(recentResult.data || [], recentResult.error);
    if (errors.length) console.error("Dashboard data could not be fully loaded:", errors);
}

function renderRecentRegistrations(rows, error) {
    if (!recentRegistrations) return;
    if (error) {
        recentRegistrations.innerHTML = "<tr><td colspan='5'>Unable to load recent activity.</td></tr>";
        return;
    }
    if (!rows.length) {
        recentRegistrations.innerHTML = "<tr><td colspan='5'>No registrations found.</td></tr>";
        return;
    }
    recentRegistrations.innerHTML = rows.map((item) => `<tr>
        <td>${escapeHTML(item.full_name || "-")}</td>
        <td>${escapeHTML(item.email || "-")}</td>
        <td>${escapeHTML(item.phone || "-")}</td>
        <td>${item.created_at ? new Date(item.created_at).toLocaleDateString("en-IN") : "-"}</td>
        <td><span style="color:#63b27b;">New</span></td>
    </tr>`).join("");
}

function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => { void loadDashboard(); }, 150);
}

async function init() {
    if (!await requireAuthenticated()) return;
    await loadDashboard();
    subscribeRealtime("dashboard", {
        tables: ["registrations", "donations", "visits", "notifications"],
        onEvent: scheduleRefresh,
        onStatus: (status) => { if (status === "CHANNEL_ERROR") showToast("Live dashboard updates are reconnecting.", { error: true }); }
    });
    logoutButton?.addEventListener("click", async (event) => {
        event.preventDefault();
        await supabase.auth.signOut();
        window.location.replace("login.html");
    }, { once: true });
}

void init();
