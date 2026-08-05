import { escapeHTML, requireAuthenticated, showToast, subscribeRealtime, supabase } from "./supabase.js";

const tableBody = document.getElementById("registrationTable");
const searchInput = document.getElementById("searchRegistration");
const statusFilter = document.getElementById("statusFilter");
const exportButton = document.getElementById("exportCSV");

let registrations = [];
let searchTimer;

function render(rows = registrations) {
    if (!rows.length) {
        tableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;">No registrations found.</td></tr>';
        return;
    }

    tableBody.innerHTML = rows.map((registration) => {
        const id = encodeURIComponent(registration.id);
        return `
            <tr>
                <td>${escapeHTML(registration.full_name || "-")}</td>
                <td>${escapeHTML(registration.phone || "-")}</td>
                <td>${escapeHTML(registration.status || "New")}</td>
                <td><button type="button" data-action="view" data-id="${id}">View</button></td>
                <td><button type="button" data-action="edit" data-id="${id}">Edit</button></td>
                <td><button type="button" data-action="schedule" data-id="${id}">Schedule</button></td>
                <td><button type="button" data-action="delete" data-id="${id}">Delete</button></td>
            </tr>`;
    }).join("");
}

function applyFilters() {
    const search = searchInput?.value.trim().toLowerCase() || "";
    const status = statusFilter?.value || "";

    render(registrations.filter((registration) => {
        const searchable = [registration.full_name, registration.email, registration.phone]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
        return (!search || searchable.includes(search)) && (!status || registration.status === status);
    }));
}

async function loadRegistrations() {
    if (!tableBody) return;
    tableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;">Loading registrations...</td></tr>';

    const { data, error } = await supabase
        .from("registrations")
        .select("id, full_name, email, phone, status, created_at")
        .order("created_at", { ascending: false });

    if (error) {
        console.error("Failed to load registrations:", error);
        tableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;">Unable to load registrations.</td></tr>';
        return;
    }

    registrations = data || [];
    applyFilters();
}

async function deleteRegistration(id) {
    if (!window.confirm("Delete this registration? This cannot be undone.")) return;

    const { error } = await supabase.from("registrations").delete().eq("id", id);
    if (error) {
        console.error("Failed to delete registration:", error);
        window.alert("Unable to delete this registration.");
        return;
    }

    await loadRegistrations();
    showToast("Registration deleted.");
}

function exportCSV() {
    const rows = registrations.filter((registration) => {
        const search = searchInput?.value.trim().toLowerCase() || "";
        const status = statusFilter?.value || "";
        const searchable = [registration.full_name, registration.email, registration.phone].filter(Boolean).join(" ").toLowerCase();
        return (!search || searchable.includes(search)) && (!status || registration.status === status);
    });

    const csv = [["Name", "Email", "Phone", "Status", "Registered"], ...rows.map((registration) => [
        registration.full_name,
        registration.email,
        registration.phone,
        registration.status,
        registration.created_at
    ])].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "registrations.csv";
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

function bindEvents() {
    searchInput?.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = window.setTimeout(applyFilters, 200);
    });
    statusFilter?.addEventListener("change", applyFilters);
    exportButton?.addEventListener("click", exportCSV);

    tableBody?.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-action]");
        if (!button) return;

        const id = decodeURIComponent(button.dataset.id);
        switch (button.dataset.action) {
            case "view":
                window.location.href = `registration-view.html?id=${encodeURIComponent(id)}`;
                break;
            case "edit":
                window.location.href = `registration-edit.html?id=${encodeURIComponent(id)}`;
                break;
            case "schedule":
                window.location.href = `visits.html?registration_id=${encodeURIComponent(id)}`;
                break;
            case "delete":
                deleteRegistration(id);
                break;
            default:
                break;
        }
    });
}

async function init() {
    if (!await requireAuthenticated()) return;
    bindEvents();
    await loadRegistrations();
    subscribeRealtime("registrations-list", {
        tables: ["registrations"],
        onEvent: () => { void loadRegistrations(); },
        onStatus: (status) => { if (status === "CHANNEL_ERROR") showToast("Live registration updates are reconnecting.", { error: true }); }
    });
}

init();
