/* ==========================================================
   VANPRASTH CRM - Donations Module
========================================================== */

import { escapeHTML, requireAuthenticated, showToast, subscribeRealtime, supabase } from "./supabase.js";

const table = document.getElementById("donationTable");
const search = document.getElementById("searchDonation");
const filter = document.getElementById("paymentFilter");
const exportButton = document.getElementById("exportDonationsCSV");
const totalElement = document.getElementById("donationTotal");
const donorElement = document.getElementById("donorCount");
const averageElement = document.getElementById("averageDonation");
const currencyFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

let donations = [];
let loadRequestId = 0;
let refreshTimer = null;

function setTableMessage(message) {
    table.innerHTML = `<tr><td colspan="7">${escapeHTML(message)}</td></tr>`;
}

function formatCurrency(value) {
    return `₹${currencyFormatter.format(Number(value) || 0)}`;
}

function updateSummary() {
    const total = donations.reduce((sum, donation) => sum + (Number(donation.amount) || 0), 0);
    const donors = donations.length;
    totalElement.textContent = formatCurrency(total);
    donorElement.textContent = String(donors);
    averageElement.textContent = formatCurrency(donors ? total / donors : 0);
}

async function loadDonations() {
    const requestId = ++loadRequestId;
    table.setAttribute("aria-busy", "true");
    setTableMessage("Loading donations...");

    try {
        const { data, error } = await supabase
            .from("donations")
            .select("id, full_name, donor_name, email, phone, amount, method, preferred_method, created_at")
            .order("created_at", { ascending: false });

        if (error) throw error;
        if (requestId !== loadRequestId) return;

        donations = data || [];
        updateSummary();
        applyFilters();
    } catch (error) {
        console.error("Unable to load donations:", error);
        if (requestId === loadRequestId) {
            donations = [];
            updateSummary();
            setTableMessage("Unable to load donations. Please refresh and try again.");
        }
    } finally {
        if (requestId === loadRequestId) table.setAttribute("aria-busy", "false");
    }
}

function render(rows) {
    if (!rows.length) {
        setTableMessage("No donations found.");
        return;
    }

    table.innerHTML = rows.map((donation) => {
        const donor = donation.full_name || donation.donor_name || "-";
        const method = donation.method || donation.preferred_method || "-";
        const date = donation.created_at ? new Date(donation.created_at).toLocaleDateString("en-IN") : "-";
        return `<tr>
            <td>${escapeHTML(donor)}</td>
            <td>${escapeHTML(donation.email || "-")}</td>
            <td>${escapeHTML(donation.phone || "-")}</td>
            <td>${formatCurrency(donation.amount)}</td>
            <td>${escapeHTML(method)}</td>
            <td>${escapeHTML(date)}</td>
            <td><button class="deleteBtn" type="button" data-id="${escapeHTML(donation.id)}" aria-label="Delete donation from ${escapeHTML(donor)}">Delete</button></td>
        </tr>`;
    }).join("");
}

function applyFilters() {
    const query = search.value.trim().toLowerCase();
    const selectedMethod = filter.value;
    const rows = donations.filter((donation) => {
        const searchable = `${donation.full_name || donation.donor_name || ""} ${donation.email || ""} ${donation.phone || ""}`.toLowerCase();
        const matchesMethod = !selectedMethod || donation.method === selectedMethod || donation.preferred_method === selectedMethod;
        return searchable.includes(query) && matchesMethod;
    });
    render(rows);
}

async function deleteDonation(button) {
    const id = button.dataset.id;
    if (!id || !window.confirm("Delete this donation?")) return;

    const originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = "Deleting...";

    try {
        const { error } = await supabase.from("donations").delete().eq("id", id);
        if (error) throw error;
        await loadDonations();
        showToast("Donation deleted.");
    } catch (error) {
        console.error("Unable to delete donation:", error);
        window.alert("The donation could not be deleted. Please try again.");
        button.disabled = false;
        button.textContent = originalLabel;
    }
}

function exportCSV() {
    if (!donations.length) {
        window.alert("There are no donations to export.");
        return;
    }

    const rows = donations.map((donation) => [
        donation.full_name || donation.donor_name || "",
        donation.email || "",
        donation.phone || "",
        donation.amount || 0,
        donation.method || donation.preferred_method || "",
        donation.created_at || ""
    ]);
    const csv = [["Donor", "Email", "Phone", "Amount", "Method", "Date"], ...rows]
        .map((row) => row.map(csvCell).join(","))
        .join("\n");
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "donations.csv" });
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function csvCell(value) {
    return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function initialise() {
    if (!table || !search || !filter || !exportButton) return;
    table.setAttribute("aria-live", "polite");
    search.addEventListener("input", applyFilters);
    filter.addEventListener("change", applyFilters);
    exportButton.addEventListener("click", exportCSV);
    table.addEventListener("click", (event) => {
        const button = event.target.closest(".deleteBtn");
        if (button) void deleteDonation(button);
    });
}

(async () => {
    if (!await requireAuthenticated()) return;
    initialise();
    await loadDonations();
    subscribeRealtime("donations-list", {
        tables: ["donations"],
        onEvent: () => {
            clearTimeout(refreshTimer);
            refreshTimer = window.setTimeout(() => { void loadDonations(); }, 120);
        },
        onStatus: (status) => { if (status === "CHANNEL_ERROR") showToast("Live donation updates are reconnecting.", { error: true }); }
    });
})();
