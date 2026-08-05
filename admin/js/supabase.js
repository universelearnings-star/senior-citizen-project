import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://ezglbrqqkxutrgopibjf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_gID_i58ETJpA-3YM0rMjkQ_fDPJHcIp";

export const APP_NAME = "Vanprasth CRM";
export const APP_VERSION = "1.0.0";
export const SUPABASE_PROJECT_ID = new URL(SUPABASE_URL).hostname.split(".")[0];
export const DOCUMENTS_BUCKET = "resident-documents";
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    realtime: { params: { eventsPerSecond: 10 } }
});

const THEME_STORAGE_KEY = "vanprasthThemeColor";
const COMPACT_SIDEBAR_STORAGE_KEY = "vanprasthCompactSidebar";
const DEFAULT_THEME_COLOR = "#63b27b";
const AUTOMATION_TABLES = ["registrations", "donations", "visits", "residents", "documents"];
const realtimeState = { channel: null, subscriptions: new Map(), reconnectTimer: null, unloading: false, rebuilding: false };
const notificationClaims = new Set();

function normaliseThemeColor(color) {
    return /^#[0-9a-f]{6}$/i.test(color || "") ? color.toLowerCase() : DEFAULT_THEME_COLOR;
}

function mixColors(hex, target, weight) {
    const source = hex.slice(1);
    const targetHex = target.slice(1);
    const channels = [0, 2, 4].map((index) => {
        const from = Number.parseInt(source.slice(index, index + 2), 16);
        const to = Number.parseInt(targetHex.slice(index, index + 2), 16);
        return Math.round(from + (to - from) * weight).toString(16).padStart(2, "0");
    });
    return `#${channels.join("")}`;
}

export function applyTheme(color, compactSidebar = null) {
    const themeColor = normaliseThemeColor(color);
    const root = document.documentElement;
    root.style.setProperty("--accent", themeColor);
    root.style.setProperty("--accent2", mixColors(themeColor, "#ffffff", 0.22));
    root.style.setProperty("--accent-hover", mixColors(themeColor, "#000000", 0.18));
    root.style.setProperty("--accent-soft", mixColors(themeColor, "#ffffff", 0.12));
    root.style.setProperty("--focus-color", mixColors(themeColor, "#ffffff", 0.28));
    if (compactSidebar !== null) root.classList.toggle("compact-sidebar", Boolean(compactSidebar));
    return themeColor;
}

export function applyStoredTheme() {
    try {
        return applyTheme(localStorage.getItem(THEME_STORAGE_KEY) || DEFAULT_THEME_COLOR, localStorage.getItem(COMPACT_SIDEBAR_STORAGE_KEY) === "true");
    } catch {
        return applyTheme(DEFAULT_THEME_COLOR, false);
    }
}

applyStoredTheme();

export async function syncThemeFromSettings() {
    try {
        const { data, error } = await supabase.from("settings").select("theme_color, compact_sidebar").eq("id", 1).maybeSingle();
        if (error || !data) return;
        const color = applyTheme(data.theme_color, data.compact_sidebar);
        localStorage.setItem(THEME_STORAGE_KEY, color);
        localStorage.setItem(COMPACT_SIDEBAR_STORAGE_KEY, String(Boolean(data.compact_sidebar)));
    } catch {
        // Keep the local theme when the settings row is unavailable.
    }
}

window.addEventListener("storage", (event) => {
    if (event.key === THEME_STORAGE_KEY && event.newValue) applyTheme(event.newValue);
    if (event.key === COMPACT_SIDEBAR_STORAGE_KEY) document.documentElement.classList.toggle("compact-sidebar", event.newValue === "true");
});

export async function requireAuthenticated() {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) {
        window.location.replace("login.html");
        return false;
    }
    await syncThemeFromSettings();
    startNotificationAutomation();
    return true;
}

export function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character]));
}

export function showToast(message, { error = false, duration = 4500 } = {}) {
    let toast = document.getElementById("appToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "appToast";
        toast.className = "app-toast";
        toast.setAttribute("role", "status");
        toast.setAttribute("aria-live", "polite");
        document.body.append(toast);
    }
    toast.textContent = message;
    toast.classList.toggle("error", error);
    toast.setAttribute("role", error ? "alert" : "status");
    toast.classList.add("show");
    clearTimeout(showToast.timeoutId);
    showToast.timeoutId = window.setTimeout(() => toast.classList.remove("show"), duration);
}

function notifySubscribers(payload) {
    realtimeState.subscriptions.forEach(({ tables, onEvent }) => {
        if (tables.has(payload.table)) {
            try { onEvent?.(payload); } catch (error) { console.error("Realtime subscriber failed:", error); }
        }
    });
}

function notifyStatus(status) {
    realtimeState.subscriptions.forEach(({ onStatus }) => {
        try { onStatus?.(status); } catch (error) { console.error("Realtime status handler failed:", error); }
    });
}

function scheduleReconnect() {
    if (realtimeState.unloading || realtimeState.reconnectTimer || !realtimeState.subscriptions.size) return;
    realtimeState.reconnectTimer = window.setTimeout(() => {
        realtimeState.reconnectTimer = null;
        rebuildRealtimeChannel();
    }, 1500);
}

async function rebuildRealtimeChannel() {
    if (realtimeState.rebuilding || realtimeState.unloading) return;
    realtimeState.rebuilding = true;
    const tables = [...new Set([...realtimeState.subscriptions.values()].flatMap((item) => [...item.tables]))];
    try {
        if (realtimeState.channel) await supabase.removeChannel(realtimeState.channel);
        realtimeState.channel = null;
        if (!tables.length) return;
        let channel = supabase.channel("vanprasth-crm-realtime", { config: { broadcast: { self: false } } });
        tables.forEach((table) => {
            channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, (change) => notifySubscribers({ ...change, table }));
        });
        realtimeState.channel = channel.subscribe((status) => {
            notifyStatus(status);
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") scheduleReconnect();
        });
    } catch (error) {
        console.error("Unable to start realtime updates:", error);
        scheduleReconnect();
    } finally {
        realtimeState.rebuilding = false;
    }
}

export function subscribeRealtime(key, { tables, onEvent, onStatus } = {}) {
    if (!key || !Array.isArray(tables)) throw new Error("A realtime key and table list are required.");
    realtimeState.subscriptions.set(key, { tables: new Set(tables.filter(Boolean)), onEvent, onStatus });
    rebuildRealtimeChannel();
    return () => {
        realtimeState.subscriptions.delete(key);
        rebuildRealtimeChannel();
    };
}

function releaseRealtime() {
    realtimeState.unloading = true;
    clearTimeout(realtimeState.reconnectTimer);
    if (realtimeState.channel) void supabase.removeChannel(realtimeState.channel);
    realtimeState.channel = null;
    realtimeState.subscriptions.clear();
}

window.addEventListener("pagehide", releaseRealtime, { once: true });

function readClaim(key) {
    try {
        const createdAt = Number(localStorage.getItem(`vanprasth-notification:${key}`));
        return Number.isFinite(createdAt) && Date.now() - createdAt < 7 * 24 * 60 * 60 * 1000;
    } catch { return false; }
}

function claimNotification(key) {
    if (!key || notificationClaims.has(key) || readClaim(key)) return false;
    notificationClaims.add(key);
    try { localStorage.setItem(`vanprasth-notification:${key}`, String(Date.now())); } catch { /* memory claim remains */ }
    return true;
}

function releaseNotificationClaim(key) {
    notificationClaims.delete(key);
    try { localStorage.removeItem(`vanprasth-notification:${key}`); } catch { /* no storage access */ }
}

export async function createNotificationOnce({ type, title, message, eventKey }) {
    const key = String(eventKey || `${type}:${message}`);
    if (!claimNotification(key)) return null;
    try {
        const { data: existing, error: lookupError } = await supabase.from("notifications").select("id").eq("type", type).eq("message", message).limit(1).maybeSingle();
        if (lookupError && lookupError.code !== "PGRST116") throw lookupError;
        if (existing) return existing;
        let result = await supabase.from("notifications").insert({ type, title, message, is_read: false }).select().single();
        // Existing installations may not yet have the optional title column.
        if (result.error && /title/i.test(result.error.message || "")) result = await supabase.from("notifications").insert({ type, message, is_read: false }).select().single();
        if (result.error) throw result.error;
        return result.data;
    } catch (error) {
        releaseNotificationClaim(key);
        console.error("Unable to create notification:", error);
        return null;
    }
}

function eventLabel(row) {
    return row?.full_name || row?.donor_name || row?.resident_name || row?.name || "A resident";
}

async function visitLabel(row) {
    const directName = eventLabel(row);
    if (directName !== "A resident" || !row?.registration_id) return directName;
    try {
        const { data } = await supabase.from("registrations").select("full_name").eq("id", row.registration_id).maybeSingle();
        return data?.full_name || directName;
    } catch { return directName; }
}

async function createSourceNotification(change) {
    if (change.eventType === "INSERT" && change.table === "registrations") {
        const name = eventLabel(change.new);
        await createNotificationOnce({ type: "registration", title: "New registration", message: `${name} was registered.`, eventKey: `registration:${change.new.id}` });
    }
    if (change.eventType === "INSERT" && change.table === "donations") {
        const amount = Number(change.new?.amount) || 0;
        await createNotificationOnce({ type: "donation", title: "Donation received", message: `A donation of ₹${amount.toLocaleString("en-IN")} was received.`, eventKey: `donation:${change.new.id}` });
    }
    if (change.eventType === "INSERT" && change.table === "visits") {
        const name = await visitLabel(change.new);
        await createNotificationOnce({ type: "visit_upcoming", title: "Visit scheduled", message: `${name} has an upcoming visit scheduled.`, eventKey: `visit-scheduled:${change.new.id}` });
    }
    if (change.eventType === "UPDATE" && change.table === "visits" && String(change.new?.status || "").toLowerCase() === "completed" && String(change.old?.status || "").toLowerCase() !== "completed") {
        const name = await visitLabel(change.new);
        await createNotificationOnce({ type: "visit_completed", title: "Visit completed", message: `${name}'s visit was marked completed.`, eventKey: `visit-completed:${change.new.id}` });
    }
    if (change.eventType === "INSERT" && change.table === "residents") {
        await createNotificationOnce({ type: "resident", title: "Resident added", message: `${eventLabel(change.new)} was added as a resident.`, eventKey: `resident:${change.new.id}` });
    }
    if (change.eventType === "INSERT" && change.table === "documents") {
        await createNotificationOnce({ type: "document", title: "Document uploaded", message: `${change.new?.file_name || change.new?.name || "A document"} was uploaded.`, eventKey: `document:${change.new.id}` });
    }
}

export function startNotificationAutomation() {
    if (realtimeState.subscriptions.has("notification-automation")) return;
    subscribeRealtime("notification-automation", { tables: AUTOMATION_TABLES, onEvent: (change) => { void createSourceNotification(change); } });
}
