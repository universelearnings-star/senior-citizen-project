/* ==========================================================
   VANPRASTH CRM
   Notifications Controller (Supabase Realtime)
========================================================== */

import { escapeHTML, requireAuthenticated, supabase } from "./supabase.js";

const PAGE_SIZE = 10;

const notifList = document.getElementById("notifList");
const bellBadge = document.getElementById("bellBadge");
const unreadChip = document.getElementById("unreadChip");
const markAllReadBtn = document.getElementById("markAllReadBtn");
const prevPageBtn = document.getElementById("prevPageBtn");
const nextPageBtn = document.getElementById("nextPageBtn");
const pageInfo = document.getElementById("pageInfo");
const tabButtons = document.querySelectorAll(".notif-tabs button[data-filter]");
const logoutBtn = document.getElementById("logoutBtn");

const state = {
    all: [],
    filter: "all",
    page: 1
};

const TYPE_META = {
    registration: { icon: "🧑", label: "New Registration", cls: "type-registration" },
    donation: { icon: "💰", label: "New Donation", cls: "type-donation" },
    visit_upcoming: { icon: "📅", label: "Upcoming Visit", cls: "type-visit-upcoming" },
    visit_completed: { icon: "✅", label: "Completed Visit", cls: "type-visit-completed" }
};

function timeAgo(dateStr) {
    const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
    if (diff < 60) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + "m ago";
    if (diff < 86400) return Math.floor(diff / 3600) + "h ago";
    return Math.floor(diff / 86400) + "d ago";
}

function getFiltered() {
    if (state.filter === "all") return state.all;
    if (state.filter === "unread") return state.all.filter(n => !n.is_read);
    return state.all.filter(n => n.type.startsWith(state.filter));
}

function updateUnreadCount() {
    const unread = state.all.filter(n => !n.is_read).length;

    unreadChip.textContent = unread;

    if (unread > 0) {
        bellBadge.style.display = "grid";
        bellBadge.textContent = unread > 99 ? "99+" : unread;
    } else {
        bellBadge.style.display = "none";
    }
}

function renderList() {

    const filtered = getFiltered();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

    if (state.page > totalPages) state.page = totalPages;

    const start = (state.page - 1) * PAGE_SIZE;
    const pageItems = filtered.slice(start, start + PAGE_SIZE);

    notifList.innerHTML = "";

    if (!pageItems.length) {
        notifList.innerHTML = "<div class='notif-empty'>No notifications to show.</div>";
    }

    pageItems.forEach(item => {

        const meta = TYPE_META[item.type] ?? { icon: "🔔", label: item.type, cls: "" };

        const row = document.createElement("div");
        row.className = "notif-item" + (item.is_read ? "" : " unread");

        row.innerHTML = `
            <div class="notif-icon ${meta.cls}">${meta.icon}</div>
            <div class="notif-body">
                <h4>${meta.label}</h4>
                <p>${escapeHTML(item.message)}</p>
                <div class="notif-meta">${timeAgo(item.created_at)}</div>
            </div>
            <div class="notif-actions">
                ${item.is_read ? "" : `<button class="mark-read-btn" data-id="${item.id}">Mark Read</button>`}
                <button class="danger delete-btn" data-id="${item.id}">Delete</button>
            </div>
        `;

        notifList.appendChild(row);

    });

    pageInfo.textContent = `Page ${state.page} of ${totalPages}`;
    prevPageBtn.disabled = state.page <= 1;
    nextPageBtn.disabled = state.page >= totalPages;

    updateUnreadCount();
}

async function loadNotifications() {

    const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);

    if (error) {
        console.error(error);
        notifList.innerHTML = "<div class='notif-empty'>Could not load notifications.</div>";
        return;
    }

    state.all = data ?? [];
    renderList();
}

async function markAsRead(id) {

    // optimistic update
    const item = state.all.find(n => n.id === id);
    if (item) item.is_read = true;
    renderList();

    const { error } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", id);

    if (error) console.error(error);
}

async function markAllRead() {

    const unreadIds = state.all.filter(n => !n.is_read).map(n => n.id);
    if (!unreadIds.length) return;

    state.all.forEach(n => n.is_read = true);
    renderList();

    const { error } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .in("id", unreadIds);

    if (error) console.error(error);
}

async function deleteNotification(id) {

    state.all = state.all.filter(n => n.id !== id);
    renderList();

    const { error } = await supabase
        .from("notifications")
        .delete()
        .eq("id", id);

    if (error) console.error(error);
}

async function pushNotification(type, message) {

    const { error } = await supabase
        .from("notifications")
        .insert({ type, message, is_read: false });

    if (error) console.error(error);
}

function bindListEvents() {

    notifList.addEventListener("click", (e) => {

        const readBtn = e.target.closest(".mark-read-btn");
        if (readBtn) {
            markAsRead(readBtn.dataset.id);
            return;
        }

        const delBtn = e.target.closest(".delete-btn");
        if (delBtn) {
            deleteNotification(delBtn.dataset.id);
            return;
        }

    });
}

function bindTabEvents() {

    tabButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            tabButtons.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            state.filter = btn.dataset.filter;
            state.page = 1;
            renderList();
        });
    });
}

function bindPaginationEvents() {

    prevPageBtn.addEventListener("click", () => {
        if (state.page > 1) {
            state.page -= 1;
            renderList();
        }
    });

    nextPageBtn.addEventListener("click", () => {
        state.page += 1;
        renderList();
    });

}

/* ==========================================================
   REALTIME SUBSCRIPTIONS
========================================================== */

function subscribeToNotifications() {

    return supabase
        .channel("notifications-changes")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (payload) => {
            state.all.unshift(payload.new);
            renderList();
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications" }, (payload) => {
            const idx = state.all.findIndex(n => n.id === payload.new.id);
            if (idx !== -1) state.all[idx] = payload.new;
            renderList();
        })
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "notifications" }, (payload) => {
            state.all = state.all.filter(n => n.id !== payload.old.id);
            renderList();
        })
        .subscribe();

}

function subscribeToSourceTables() {

    // Auto-generate notifications from live CRM activity.
    // If DB triggers already insert into "notifications", this simply
    // provides a fallback so the center stays useful either way.

    supabase
        .channel("registrations-changes")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "registrations" }, (payload) => {
            const name = payload.new.full_name ?? "A new resident";
            pushNotification("registration", `${name} was registered.`);
        })
        .subscribe();

    supabase
        .channel("donations-changes")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "donations" }, (payload) => {
            const amount = Number(payload.new.amount) || 0;
            pushNotification("donation", `A donation of ₹${amount.toLocaleString("en-IN")} was received.`);
        })
        .subscribe();

    supabase
        .channel("visits-changes")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "visits" }, (payload) => {
            const who = payload.new.resident_name ?? "A resident";
            pushNotification("visit_upcoming", `${who} has an upcoming visit scheduled.`);
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "visits" }, (payload) => {
            if (payload.new.status === "completed" && payload.old.status !== "completed") {
                const who = payload.new.resident_name ?? "A resident";
                pushNotification("visit_completed", `${who}'s visit was marked completed.`);
            }
        })
        .subscribe();

}

async function init() {

    if (!await requireAuthenticated()) return;

    bindListEvents();
    bindTabEvents();
    bindPaginationEvents();

    markAllReadBtn.addEventListener("click", markAllRead);

    if (logoutBtn) {
        logoutBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            await supabase.auth.signOut();
            window.location.href = "login.html";
        });
    }

    await loadNotifications();

    const channel = subscribeToNotifications();
    window.addEventListener("pagehide", () => supabase.removeChannel(channel), { once: true });

}

init();
