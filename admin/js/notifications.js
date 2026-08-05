import { escapeHTML, requireAuthenticated, showToast, subscribeRealtime, supabase } from "./supabase.js";

const PAGE_SIZE = 10;
const notifList = document.getElementById("notifList");
const bellBadge = document.getElementById("bellBadge");
const unreadChip = document.getElementById("unreadChip");
const markAllReadBtn = document.getElementById("markAllReadBtn");
const prevPageBtn = document.getElementById("prevPageBtn");
const nextPageBtn = document.getElementById("nextPageBtn");
const pageInfo = document.getElementById("pageInfo");
const tabButtons = [...document.querySelectorAll(".notif-tabs button[data-filter]")];
const logoutBtn = document.getElementById("logoutBtn");

const state = { all: [], filter: "all", page: 1, loading: false, actionIds: new Set() };
const TYPE_META = {
    registration: { icon: "🧑", label: "New registration", cls: "type-registration" },
    donation: { icon: "💰", label: "Donation received", cls: "type-donation" },
    visit_upcoming: { icon: "📅", label: "Visit scheduled", cls: "type-visit-upcoming" },
    visit_completed: { icon: "✅", label: "Visit completed", cls: "type-visit-completed" },
    resident: { icon: "🏠", label: "Resident added", cls: "type-registration" },
    document: { icon: "📄", label: "Document uploaded", cls: "type-donation" }
};

function timeAgo(value) {
    const timestamp = new Date(value).getTime();
    if (!Number.isFinite(timestamp)) return "Unknown time";
    const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (seconds < 60) return "just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
    return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp));
}

function notificationTitle(item) {
    return item.title || TYPE_META[item.type]?.label || "Notification";
}

function filteredNotifications() {
    const sorted = [...state.all].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    if (state.filter === "all") return sorted;
    if (state.filter === "unread") return sorted.filter((item) => !item.is_read);
    return sorted.filter((item) => String(item.type || "").startsWith(state.filter));
}

function updateUnreadCount() {
    const unread = state.all.reduce((count, item) => count + (!item.is_read ? 1 : 0), 0);
    if (unreadChip) unreadChip.textContent = String(unread);
    if (!bellBadge) return;
    bellBadge.textContent = unread > 99 ? "99+" : String(unread);
    bellBadge.style.display = unread ? "grid" : "none";
    bellBadge.setAttribute("aria-label", `${unread} unread notifications`);
}

function renderList() {
    if (!notifList) return;
    if (state.loading) {
        notifList.innerHTML = "<div class='notif-empty' role='status'>Loading notifications…</div>";
        return;
    }
    const items = filteredNotifications();
    const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    state.page = Math.min(Math.max(1, state.page), totalPages);
    const pageItems = items.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
    if (!pageItems.length) {
        notifList.innerHTML = "<div class='notif-empty' role='status'>No notifications to show.</div>";
    } else {
        notifList.innerHTML = pageItems.map((item) => {
            const meta = TYPE_META[item.type] || { icon: "🔔", label: "Notification", cls: "" };
            const busy = state.actionIds.has(String(item.id));
            return `<div class="notif-item${item.is_read ? "" : " unread"}" data-id="${escapeHTML(item.id)}">
                <div class="notif-icon ${meta.cls}" aria-hidden="true">${meta.icon}</div>
                <div class="notif-body"><h4>${escapeHTML(notificationTitle(item))}</h4><p>${escapeHTML(item.message)}</p><div class="notif-meta" title="${escapeHTML(item.created_at || "")}">${escapeHTML(timeAgo(item.created_at))}</div></div>
                <div class="notif-actions">
                    ${item.is_read ? "" : `<button type="button" class="mark-read-btn" data-id="${escapeHTML(item.id)}" ${busy ? "disabled" : ""}>Mark Read</button>`}
                    <button type="button" class="danger delete-btn" data-id="${escapeHTML(item.id)}" ${busy ? "disabled" : ""}>Delete</button>
                </div>
            </div>`;
        }).join("");
    }
    if (pageInfo) pageInfo.textContent = `Page ${state.page} of ${totalPages}`;
    if (prevPageBtn) prevPageBtn.disabled = state.page <= 1;
    if (nextPageBtn) nextPageBtn.disabled = state.page >= totalPages;
    updateUnreadCount();
}

async function loadNotifications() {
    state.loading = true;
    renderList();
    try {
        const { data, error } = await supabase.from("notifications").select("id, type, title, message, is_read, created_at").order("created_at", { ascending: false }).limit(500);
        if (error && /title/i.test(error.message || "")) {
            const fallback = await supabase.from("notifications").select("id, type, message, is_read, created_at").order("created_at", { ascending: false }).limit(500);
            if (fallback.error) throw fallback.error;
            state.all = fallback.data || [];
        } else if (error) throw error;
        else state.all = data || [];
    } catch (error) {
        console.error("Unable to load notifications:", error);
        state.all = [];
        showToast("Could not load notifications. Please try again.", { error: true });
    } finally {
        state.loading = false;
        renderList();
    }
}

function replaceNotification(item) {
    const index = state.all.findIndex((entry) => String(entry.id) === String(item.id));
    if (index < 0) state.all.unshift(item);
    else state.all[index] = { ...state.all[index], ...item };
}

async function withAction(id, operation) {
    const key = String(id);
    if (state.actionIds.has(key)) return;
    state.actionIds.add(key);
    renderList();
    try { await operation(); } finally { state.actionIds.delete(key); renderList(); }
}

async function markAsRead(id) {
    const original = state.all.find((item) => String(item.id) === String(id));
    if (!original || original.is_read) return;
    await withAction(id, async () => {
        replaceNotification({ ...original, is_read: true });
        renderList();
        const { error } = await supabase.from("notifications").update({ is_read: true }).eq("id", id).eq("is_read", false);
        if (error) {
            replaceNotification(original);
            throw error;
        }
    }).catch((error) => { console.error("Unable to mark notification read:", error); showToast("Could not mark that notification as read.", { error: true }); });
}

async function markAllRead() {
    const unreadIds = state.all.filter((item) => !item.is_read).map((item) => item.id);
    if (!unreadIds.length) return;
    markAllReadBtn.disabled = true;
    const original = state.all.map((item) => ({ ...item }));
    state.all = state.all.map((item) => ({ ...item, is_read: true }));
    renderList();
    try {
        const { error } = await supabase.from("notifications").update({ is_read: true }).in("id", unreadIds).eq("is_read", false);
        if (error) throw error;
        showToast("All notifications marked as read.");
    } catch (error) {
        state.all = original;
        renderList();
        console.error("Unable to mark all read:", error);
        showToast("Could not mark all notifications as read.", { error: true });
    } finally { markAllReadBtn.disabled = false; }
}

async function deleteNotification(id) {
    const original = state.all.find((item) => String(item.id) === String(id));
    if (!original) return;
    await withAction(id, async () => {
        state.all = state.all.filter((item) => String(item.id) !== String(id));
        renderList();
        const { error } = await supabase.from("notifications").delete().eq("id", id);
        if (error) {
            state.all.push(original);
            throw error;
        }
    }).catch((error) => { console.error("Unable to delete notification:", error); showToast("Could not delete that notification.", { error: true }); });
}

async function clearAll() {
    if (!state.all.length || !window.confirm("Clear all notifications? This cannot be undone.")) return;
    const original = [...state.all];
    const clearButton = document.getElementById("clearAllNotificationsBtn");
    clearButton.disabled = true;
    state.all = [];
    renderList();
    try {
        const { error } = await supabase.from("notifications").delete().not("id", "is", null);
        if (error) throw error;
        showToast("All notifications cleared.");
    } catch (error) {
        state.all = original;
        renderList();
        console.error("Unable to clear notifications:", error);
        showToast("Could not clear notifications.", { error: true });
    } finally { clearButton.disabled = false; }
}

function bindEvents() {
    notifList?.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-id]");
        if (!button) return;
        if (button.classList.contains("mark-read-btn")) void markAsRead(button.dataset.id);
        if (button.classList.contains("delete-btn")) void deleteNotification(button.dataset.id);
    });
    tabButtons.forEach((button) => button.addEventListener("click", () => {
        tabButtons.forEach((item) => item.classList.toggle("active", item === button));
        state.filter = button.dataset.filter || "all";
        state.page = 1;
        renderList();
    }));
    prevPageBtn?.addEventListener("click", () => { state.page -= 1; renderList(); });
    nextPageBtn?.addEventListener("click", () => { state.page += 1; renderList(); });
    markAllReadBtn?.addEventListener("click", () => void markAllRead());
    if (markAllReadBtn && !document.getElementById("clearAllNotificationsBtn")) {
        const clearButton = document.createElement("button");
        clearButton.type = "button";
        clearButton.id = "clearAllNotificationsBtn";
        clearButton.textContent = "Clear all";
        clearButton.addEventListener("click", () => void clearAll());
        markAllReadBtn.after(clearButton);
    }
    logoutBtn?.addEventListener("click", async (event) => { event.preventDefault(); await supabase.auth.signOut(); window.location.replace("login.html"); }, { once: true });
}

function handleRealtime(change) {
    if (change.eventType === "INSERT") {
        if (state.all.some((item) => String(item.id) === String(change.new.id))) return;
        state.all.unshift(change.new);
        if (document.visibilityState === "visible") showToast(notificationTitle(change.new));
    }
    if (change.eventType === "UPDATE") replaceNotification(change.new);
    if (change.eventType === "DELETE") state.all = state.all.filter((item) => String(item.id) !== String(change.old.id));
    renderList();
}

async function init() {
    if (!await requireAuthenticated()) return;
    bindEvents();
    await loadNotifications();
    subscribeRealtime("notification-center", {
        tables: ["notifications"],
        onEvent: handleRealtime,
        onStatus: (status) => { if (status === "CHANNEL_ERROR") showToast("Live notification updates are reconnecting.", { error: true }); }
    });
}

void init();
