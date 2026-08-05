import { APP_NAME, APP_VERSION, SUPABASE_PROJECT_ID, applyTheme, requireAuthenticated, supabase } from "./supabase.js";

const SETTINGS_ROW_ID = 1;
const SITE_ASSETS_BUCKET = "site-assets";
const REQUIRED_BACKUP_TABLES = ["settings", "registrations", "donations", "visits", "notifications"];
const OPTIONAL_BACKUP_TABLES = ["residents", "volunteers", "documents", "analytics_cache"];
const TABLES_TO_BACKUP = [...REQUIRED_BACKUP_TABLES, ...OPTIONAL_BACKUP_TABLES];
const RESTORE_BATCH_SIZE = 200;
const THEME_STORAGE_KEY = "vanprasthThemeColor";
const COMPACT_SIDEBAR_STORAGE_KEY = "vanprasthCompactSidebar";
const DEFAULT_SETTINGS = Object.freeze({
    id: SETTINGS_ROW_ID,
    website_name: "Vanprasth CRM",
    logo_url: "",
    smtp_host: "",
    smtp_port: 587,
    smtp_username: "",
    smtp_password: "",
    smtp_from_email: "",
    smtp_encryption: "tls",
    theme_color: "#63b27b",
    compact_sidebar: false
});

let currentSettings = { ...DEFAULT_SETTINGS };
let restoreFile = null;
let parsedRestoreData = null;
let isLoadingSettings = false;

document.addEventListener("DOMContentLoaded", initialiseSettingsPage, { once: true });

async function initialiseSettingsPage() {
    if (!await requireAuthenticated()) return;

    wireGeneralSection();
    wireSmtpSection();
    wirePasswordSection();
    wireThemeSection();
    wireBackupSection();
    wireRestoreSection();
    wireDangerZone();
    wireSectionNavHighlight();
    wireLogout();

    await loadSettings();
}

function getElement(id) {
    return document.getElementById(id);
}

function showToast(message, isError = false) {
    const toast = getElement("toast");
    if (!toast) return;

    toast.textContent = message;
    toast.classList.toggle("error", isError);
    toast.setAttribute("role", isError ? "alert" : "status");
    toast.setAttribute("aria-live", isError ? "assertive" : "polite");
    toast.classList.add("show");
    clearTimeout(showToast.timeoutId);
    showToast.timeoutId = window.setTimeout(() => toast.classList.remove("show"), 3500);
}

function setBusy(button, busy, busyLabel = "Working...") {
    if (!button) return;

    if (busy) {
        button.dataset.originalLabel ??= button.textContent;
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        button.innerHTML = `<span class="spinner" aria-hidden="true"></span>${busyLabel}`;
        return;
    }

    button.disabled = false;
    button.removeAttribute("aria-busy");
    button.textContent = button.dataset.originalLabel || button.textContent;
}

function getErrorMessage(error, fallback) {
    if (!error) return fallback;
    if (error.message?.includes("row-level security")) {
        return "You do not have permission to update these settings.";
    }
    return error.message || fallback;
}

function normaliseColor(color) {
    return /^#[0-9a-f]{6}$/i.test(color || "") ? color.toLowerCase() : DEFAULT_SETTINGS.theme_color;
}

function updateThemeStorage(color, compactSidebar) {
    try {
        localStorage.setItem(THEME_STORAGE_KEY, normaliseColor(color));
        localStorage.setItem(COMPACT_SIDEBAR_STORAGE_KEY, String(Boolean(compactSidebar)));
    } catch (error) {
        console.warn("Unable to save theme locally.", error);
    }
}

function applySettingsTheme(color, compactSidebar) {
    const selectedColor = normaliseColor(color);
    applyTheme(selectedColor);
    document.documentElement.classList.toggle("compact-sidebar", Boolean(compactSidebar));
    updateThemeStorage(selectedColor, compactSidebar);

    document.querySelectorAll(".swatch").forEach((swatch) => {
        swatch.classList.toggle("selected", swatch.dataset.color?.toLowerCase() === selectedColor);
        swatch.setAttribute("aria-pressed", String(swatch.classList.contains("selected")));
    });
}

function populateSettingsForm() {
    getElement("websiteName").value = currentSettings.website_name || DEFAULT_SETTINGS.website_name;
    document.title = `Settings — ${currentSettings.website_name || DEFAULT_SETTINGS.website_name}`;
    renderLogoPreview(currentSettings.logo_url);

    getElement("smtpHost").value = currentSettings.smtp_host || "";
    getElement("smtpPort").value = currentSettings.smtp_port ?? DEFAULT_SETTINGS.smtp_port;
    getElement("smtpUsername").value = currentSettings.smtp_username || "";
    getElement("smtpFromEmail").value = currentSettings.smtp_from_email || "";
    getElement("smtpEncryption").value = currentSettings.smtp_encryption || DEFAULT_SETTINGS.smtp_encryption;
    getElement("compactSidebarToggle").checked = Boolean(currentSettings.compact_sidebar);
    applySettingsTheme(currentSettings.theme_color, currentSettings.compact_sidebar);

    if (currentSettings.updated_at) {
        getElement("lastBackupLabel").textContent = `Settings last updated ${new Date(currentSettings.updated_at).toLocaleString()}`;
    }
}

async function ensureSettingsRow() {
    const { data, error } = await supabase
        .from("settings")
        .select("*")
        .eq("id", SETTINGS_ROW_ID)
        .maybeSingle();

    if (error) throw error;
    if (data) return data;

    const { error: createError } = await supabase
        .from("settings")
        .upsert({ ...DEFAULT_SETTINGS, updated_at: new Date().toISOString() }, { onConflict: "id" });

    if (createError) throw createError;

    const { data: createdSettings, error: reloadError } = await supabase
        .from("settings")
        .select("*")
        .eq("id", SETTINGS_ROW_ID)
        .single();

    if (reloadError) throw reloadError;
    showToast("Default settings were created.");
    return createdSettings;
}

async function loadSettings() {
    if (isLoadingSettings) return;
    isLoadingSettings = true;

    try {
        const settings = await ensureSettingsRow();
        currentSettings = { ...DEFAULT_SETTINGS, ...settings };
        populateSettingsForm();
    } catch (error) {
        console.error("Unable to load settings:", error);
        currentSettings = { ...DEFAULT_SETTINGS, ...currentSettings };
        populateSettingsForm();
        showToast(getErrorMessage(error, "Could not load settings. Please try again."), true);
    } finally {
        isLoadingSettings = false;
    }
}

async function saveSettings(changes) {
    const payload = {
        ...DEFAULT_SETTINGS,
        ...currentSettings,
        ...changes,
        id: SETTINGS_ROW_ID,
        updated_at: new Date().toISOString()
    };

    const { data, error } = await supabase
        .from("settings")
        .upsert(payload, { onConflict: "id" })
        .select()
        .single();

    if (error) throw error;
    currentSettings = { ...DEFAULT_SETTINGS, ...(data || payload) };
    return currentSettings;
}

function renderLogoPreview(url) {
    const preview = getElement("logoPreview");
    preview.replaceChildren();

    if (url) {
        const image = document.createElement("img");
        image.src = url;
        image.alt = "Current website logo";
        image.addEventListener("error", () => {
            preview.replaceChildren(Object.assign(document.createElement("span"), { textContent: "Logo unavailable" }));
        }, { once: true });
        preview.append(image);
        return;
    }

    preview.append(Object.assign(document.createElement("span"), { textContent: "No logo" }));
}

function wireGeneralSection() {
    const logoInput = getElement("logoInput");

    logoInput.addEventListener("change", () => {
        const file = logoInput.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            logoInput.value = "";
            showToast("Please choose a valid image file.", true);
            return;
        }

        const reader = new FileReader();
        reader.addEventListener("load", () => renderLogoPreview(reader.result), { once: true });
        reader.addEventListener("error", () => showToast("Could not preview the selected logo.", true), { once: true });
        reader.readAsDataURL(file);
    });

    getElement("cancelGeneralBtn").addEventListener("click", () => {
        logoInput.value = "";
        populateSettingsForm();
    });

    getElement("saveGeneralBtn").addEventListener("click", async (event) => {
        const button = event.currentTarget;
        const websiteName = getElement("websiteName").value.trim() || DEFAULT_SETTINGS.website_name;
        setBusy(button, true, "Saving...");

        try {
            let logoUrl = currentSettings.logo_url || "";
            const file = logoInput.files?.[0];
            if (file) logoUrl = await uploadLogo(file);

            await saveSettings({ website_name: websiteName, logo_url: logoUrl });
            document.title = `Settings — ${websiteName}`;
            logoInput.value = "";
            showToast("General settings saved.");
        } catch (error) {
            console.error("Unable to save general settings:", error);
            showToast(getErrorMessage(error, "Failed to save general settings."), true);
        } finally {
            setBusy(button, false);
        }
    });
}

async function uploadLogo(file) {
    const extension = file.name.split(".").pop()?.toLowerCase() || "png";
    const path = `logo-${Date.now()}.${extension}`;
    const { error } = await supabase.storage
        .from(SITE_ASSETS_BUCKET)
        .upload(path, file, { upsert: true, contentType: file.type, cacheControl: "3600" });

    if (error) throw error;
    return supabase.storage.from(SITE_ASSETS_BUCKET).getPublicUrl(path).data.publicUrl;
}

function wireSmtpSection() {
    getElement("saveSmtpBtn").addEventListener("click", async (event) => {
        const button = event.currentTarget;
        const smtpPort = Number(getElement("smtpPort").value || DEFAULT_SETTINGS.smtp_port);
        const smtpFromEmail = getElement("smtpFromEmail").value.trim();

        if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
            showToast("SMTP port must be between 1 and 65535.", true);
            getElement("smtpPort").focus();
            return;
        }
        if (smtpFromEmail && !getElement("smtpFromEmail").checkValidity()) {
            showToast("Enter a valid SMTP from email address.", true);
            getElement("smtpFromEmail").focus();
            return;
        }

        setBusy(button, true, "Saving...");
        try {
            const smtpPassword = getElement("smtpPassword").value;
            await saveSettings({
                smtp_host: getElement("smtpHost").value.trim(),
                smtp_port: smtpPort,
                smtp_username: getElement("smtpUsername").value.trim(),
                smtp_password: smtpPassword || currentSettings.smtp_password || "",
                smtp_from_email: smtpFromEmail,
                smtp_encryption: getElement("smtpEncryption").value || DEFAULT_SETTINGS.smtp_encryption
            });
            getElement("smtpPassword").value = "";
            showToast("SMTP settings saved.");
        } catch (error) {
            console.error("Unable to save SMTP settings:", error);
            showToast(getErrorMessage(error, "Failed to save SMTP settings."), true);
        } finally {
            setBusy(button, false);
        }
    });

    getElement("testSmtpBtn").addEventListener("click", async (event) => {
        const button = event.currentTarget;
        const to = currentSettings.smtp_from_email || getElement("smtpFromEmail").value.trim();
        if (!to) {
            showToast("Save a from email address before sending a test email.", true);
            return;
        }

        setBusy(button, true, "Sending...");
        try {
            const { error } = await supabase.functions.invoke("send-test-email", { body: { to } });
            if (error) throw error;
            showToast("Test email sent.");
        } catch (error) {
            console.error("Unable to send test email:", error);
            showToast("Could not send the test email. Check your SMTP settings.", true);
        } finally {
            setBusy(button, false);
        }
    });
}

function wirePasswordSection() {
    getElement("changePasswordBtn").addEventListener("click", async (event) => {
        const button = event.currentTarget;
        const currentPassword = getElement("currentPassword").value;
        const newPassword = getElement("newPassword").value;
        const confirmation = getElement("confirmPassword").value;

        if (!currentPassword) return showToast("Enter your current password.", true);
        if (newPassword.length < 8) return showToast("New password must be at least 8 characters.", true);
        if (newPassword !== confirmation) return showToast("New password and confirmation do not match.", true);

        setBusy(button, true, "Updating...");
        try {
            const { data, error: userError } = await supabase.auth.getUser();
            if (userError) throw userError;
            if (!data.user?.email) throw new Error("No authenticated email address was found.");

            const { error: reauthError } = await supabase.auth.signInWithPassword({
                email: data.user.email,
                password: currentPassword
            });
            if (reauthError) throw new Error("Current password is incorrect.");

            const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
            if (updateError) throw updateError;

            ["currentPassword", "newPassword", "confirmPassword"].forEach((id) => { getElement(id).value = ""; });
            showToast("Password updated.");
        } catch (error) {
            console.error("Unable to update password:", error);
            showToast(getErrorMessage(error, "Failed to update password."), true);
        } finally {
            setBusy(button, false);
        }
    });
}

function wireThemeSection() {
    document.querySelectorAll(".swatch").forEach((swatch) => {
        swatch.setAttribute("role", "button");
        swatch.setAttribute("tabindex", "0");
        swatch.setAttribute("aria-label", `Use ${swatch.dataset.color} as the theme color`);
        const chooseSwatch = () => applySettingsTheme(swatch.dataset.color, getElement("compactSidebarToggle").checked);
        swatch.addEventListener("click", chooseSwatch);
        swatch.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                chooseSwatch();
            }
        });
    });

    getElement("compactSidebarToggle").addEventListener("change", (event) => {
        const selected = document.querySelector(".swatch.selected")?.dataset.color || currentSettings.theme_color;
        applySettingsTheme(selected, event.currentTarget.checked);
    });

    getElement("saveThemeBtn").addEventListener("click", async (event) => {
        const button = event.currentTarget;
        const themeColor = document.querySelector(".swatch.selected")?.dataset.color || DEFAULT_SETTINGS.theme_color;
        const compactSidebar = getElement("compactSidebarToggle").checked;
        setBusy(button, true, "Saving...");

        try {
            await saveSettings({ theme_color: normaliseColor(themeColor), compact_sidebar: compactSidebar });
            applySettingsTheme(currentSettings.theme_color, currentSettings.compact_sidebar);
            showToast("Theme saved.");
        } catch (error) {
            console.error("Unable to save theme:", error);
            applySettingsTheme(currentSettings.theme_color, currentSettings.compact_sidebar);
            showToast(getErrorMessage(error, "Failed to save theme."), true);
        } finally {
            setBusy(button, false);
        }
    });
}

function wireBackupSection() {
    getElement("downloadBackupBtn").addEventListener("click", async (event) => {
        const button = event.currentTarget;
        setBusy(button, true, "Preparing...");

        try {
            const responses = await Promise.all(TABLES_TO_BACKUP.map((table) => readBackupTable(table)));
            const tables = Object.fromEntries(responses);
            const backupDate = new Date().toISOString();
            const backup = {
                applicationName: APP_NAME,
                version: APP_VERSION,
                backupDate,
                supabaseProjectId: SUPABASE_PROJECT_ID,
                recordCounts: Object.fromEntries(TABLES_TO_BACKUP.map((table) => [table, tables[table]?.length || 0])),
                tables
            };
            const timestamp = backupDate.replace("T", "_").replace(/:/g, "-").slice(0, 16);
            downloadFile(JSON.stringify(backup, null, 2), `Vanprasth_Backup_${timestamp}.json`, "application/json");
            getElement("lastBackupLabel").textContent = `Last backup generated ${new Date().toLocaleString()}`;
            showToast("Backup downloaded.");
        } catch (error) {
            console.error("Unable to generate backup:", error);
            showToast(getErrorMessage(error, "Failed to generate backup."), true);
        } finally {
            setBusy(button, false);
        }
    });
}

async function readBackupTable(table) {
    const { data, error } = await supabase.from(table).select("*");
    if (!error) return [table, data || []];
    if (OPTIONAL_BACKUP_TABLES.includes(table) && isMissingTableError(error)) return [table, []];
    throw new Error(`Failed to read ${table}: ${error.message}`);
}

function isMissingTableError(error) {
    return error?.code === "42P01" || /does not exist|could not find the table|schema cache/i.test(error?.message || "");
}

function downloadFile(content, filename, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = Object.assign(document.createElement("a"), { href: url, download: filename });
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function wireRestoreSection() {
    const dropzone = getElement("restoreDropzone");
    const input = getElement("restoreInput");
    const restoreButton = getElement("restoreBtn");
    const zoneText = getElement("restoreDropzoneText");

    dropzone.addEventListener("click", () => input.click());
    dropzone.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            input.click();
        }
    });
    dropzone.addEventListener("dragover", (event) => { event.preventDefault(); dropzone.classList.add("dragover"); });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
    dropzone.addEventListener("drop", (event) => {
        event.preventDefault();
        dropzone.classList.remove("dragover");
        handleRestoreFile(event.dataTransfer.files?.[0]);
    });
    input.addEventListener("change", () => handleRestoreFile(input.files?.[0]));

    async function handleRestoreFile(file) {
        if (!file) return;
        if (!file.name.toLowerCase().endsWith(".json")) {
            showToast("Please select a JSON backup file.", true);
            return;
        }
        try {
            const parsed = validateBackup(JSON.parse(await file.text()));
            restoreFile = file;
            parsedRestoreData = parsed;
            zoneText.textContent = `${file.name} — ready to restore`;
            restoreButton.disabled = false;
            renderRestorePreview(parsed);
        } catch (error) {
            restoreFile = null;
            parsedRestoreData = null;
            restoreButton.disabled = true;
            renderRestorePreview(null);
            zoneText.textContent = "Drag a backup file here, or click to browse";
            showToast("That file is not a valid Vanprasth backup.", true);
        }
    }

    restoreButton.addEventListener("click", () => {
        if (!restoreFile || !parsedRestoreData) return;
        openConfirmModal({
            title: "Restore from backup?",
            body: `Restore ${Object.values(parsedRestoreData.recordCounts).reduce((total, count) => total + count, 0)} records from ${new Date(parsedRestoreData.backupDate).toLocaleString()}? A rollback will run automatically if the restore fails.`,
            onConfirm: runRestore
        });
    });
}

function validateBackup(parsed) {
    if (!parsed || typeof parsed !== "object" || !parsed.tables || typeof parsed.tables !== "object") throw new Error("Missing backup tables");
    const currentFormat = parsed.applicationName === APP_NAME && typeof parsed.version === "string" && typeof parsed.backupDate === "string";
    const legacyFormat = typeof parsed.generated_at === "string";
    if (!currentFormat && !legacyFormat) throw new Error("Backup metadata is missing");
    const tables = {};
    TABLES_TO_BACKUP.forEach((table) => {
        const rows = parsed.tables[table] ?? [];
        if (!Array.isArray(rows)) throw new Error(`Invalid ${table} data`);
        tables[table] = rows;
    });
    REQUIRED_BACKUP_TABLES.forEach((table) => {
        if (!Object.hasOwn(parsed.tables, table)) throw new Error(`Missing required ${table} data`);
    });
    const backupDate = currentFormat ? parsed.backupDate : parsed.generated_at;
    if (!Number.isFinite(new Date(backupDate).getTime())) throw new Error("Invalid backup date");
    return {
        applicationName: parsed.applicationName || APP_NAME,
        version: parsed.version || "Legacy backup",
        backupDate,
        supabaseProjectId: parsed.supabaseProjectId || "Unknown",
        tables,
        recordCounts: Object.fromEntries(TABLES_TO_BACKUP.map((table) => [table, tables[table].length]))
    };
}

function escapeText(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character]));
}

function renderRestorePreview(backup) {
    let preview = getElement("restorePreview");
    if (!preview) {
        preview = document.createElement("div");
        preview.id = "restorePreview";
        preview.className = "empty-state";
        getElement("restoreDropzone")?.after(preview);
    }
    if (!backup) {
        preview.hidden = true;
        preview.replaceChildren();
        return;
    }
    preview.hidden = false;
    const total = Object.values(backup.recordCounts).reduce((sum, value) => sum + value, 0);
    preview.innerHTML = `<strong>${escapeText(backup.applicationName)}</strong><br>Backup date: ${escapeText(new Date(backup.backupDate).toLocaleString())}<br>Version: ${escapeText(backup.version)}<br>Records: ${total}<br>${TABLES_TO_BACKUP.map((table) => `${escapeText(table)}: ${backup.recordCounts[table]}`).join(" · ")}`;
}

function updateRestoreProgress(completed, total) {
    let progress = getElement("restoreProgress");
    if (!progress) {
        progress = document.createElement("div");
        progress.id = "restoreProgress";
        progress.className = "progress-bar";
        progress.innerHTML = '<div class="progress-bar-fill"></div>';
        getElement("restoreBtn")?.closest(".panel-actions")?.after(progress);
    }
    progress.classList.toggle("active", total > 0 && completed < total);
    const fill = progress.querySelector(".progress-bar-fill");
    if (fill) fill.style.width = `${total ? Math.round((completed / total) * 100) : 0}%`;
}

async function runRestore() {
    const button = getElement("restoreBtn");
    setBusy(button, true, "Restoring...");
    const snapshot = {};
    try {
        const availableTables = await Promise.all(TABLES_TO_BACKUP.map(async (table) => {
            const [name, rows] = await readBackupTable(table);
            snapshot[name] = rows;
            return name;
        }));
        const total = availableTables.reduce((count, table) => count + parsedRestoreData.tables[table].length, 0);
        let completed = 0;
        updateRestoreProgress(0, total);
        for (const table of availableTables) {
            const rows = parsedRestoreData.tables[table];
            for (let offset = 0; offset < rows.length; offset += RESTORE_BATCH_SIZE) {
                const { error } = await supabase.from(table).upsert(rows.slice(offset, offset + RESTORE_BATCH_SIZE));
                if (error) throw new Error(`Failed to restore ${table}: ${error.message}`);
                completed += Math.min(RESTORE_BATCH_SIZE, rows.length - offset);
                updateRestoreProgress(completed, total);
            }
        }
        updateRestoreProgress(total, total);
        showToast("Restore complete. Reloading...");
        window.setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
        console.error("Unable to restore backup:", error);
        const rollbackErrors = await rollbackRestore(snapshot);
        updateRestoreProgress(0, 0);
        showToast(rollbackErrors.length ? "Restore failed and some rollback operations could not be completed." : "Restore failed. Your previous data was restored.", true);
        setBusy(button, false);
    }
}

async function rollbackRestore(snapshot) {
    const results = await Promise.all(Object.entries(snapshot).map(async ([table, rows]) => {
        try {
            if (rows.length) {
                const { error } = await supabase.from(table).upsert(rows);
                if (error) throw error;
            }
            const originalIds = new Set(rows.map((row) => row?.id).filter((id) => id !== undefined && id !== null).map(String));
            const backupIds = new Set((parsedRestoreData.tables[table] || []).map((row) => row?.id).filter((id) => id !== undefined && id !== null).map(String));
            const insertedIds = [...backupIds].filter((id) => !originalIds.has(id));
            if (insertedIds.length) {
                const { error } = await supabase.from(table).delete().in("id", insertedIds);
                if (error) throw error;
            }
            return null;
        } catch (rollbackError) {
            console.error(`Rollback failed for ${table}:`, rollbackError);
            return rollbackError;
        }
    }));
    return results.filter(Boolean);
}

function wireDangerZone() {
    getElement("resetSettingsBtn").addEventListener("click", () => {
        openConfirmModal({
            title: "Reset all settings?",
            body: "This restores the website name, logo, SMTP and theme to their defaults. This cannot be undone.",
            onConfirm: async () => {
                try {
                    await saveSettings({ ...DEFAULT_SETTINGS });
                    applySettingsTheme(DEFAULT_SETTINGS.theme_color, DEFAULT_SETTINGS.compact_sidebar);
                    showToast("Settings reset to default. Reloading...");
                    window.setTimeout(() => window.location.reload(), 1200);
                } catch (error) {
                    console.error("Unable to reset settings:", error);
                    showToast(getErrorMessage(error, "Failed to reset settings."), true);
                }
            }
        });
    });
}

function openConfirmModal({ title, body, onConfirm }) {
    const overlay = getElement("confirmModal");
    const okButton = getElement("confirmModalOk");
    const cancelButton = getElement("confirmModalCancel");
    getElement("confirmModalTitle").textContent = title;
    getElement("confirmModalBody").textContent = body;
    overlay.classList.remove("hidden");
    okButton.focus();

    const close = () => {
        overlay.classList.add("hidden");
        okButton.removeEventListener("click", confirm);
        cancelButton.removeEventListener("click", cancel);
        overlay.removeEventListener("click", dismissOnOverlay);
        document.removeEventListener("keydown", dismissOnEscape);
    };
    const confirm = () => { close(); void onConfirm(); };
    const cancel = () => close();
    const dismissOnOverlay = (event) => { if (event.target === overlay) close(); };
    const dismissOnEscape = (event) => { if (event.key === "Escape") close(); };

    okButton.addEventListener("click", confirm, { once: true });
    cancelButton.addEventListener("click", cancel, { once: true });
    overlay.addEventListener("click", dismissOnOverlay);
    document.addEventListener("keydown", dismissOnEscape);
}

function wireSectionNavHighlight() {
    const navLinks = [...document.querySelectorAll(".settings-nav a")];
    const sections = navLinks.map((link) => getElement(link.getAttribute("href").slice(1))).filter(Boolean);
    let frameId = null;
    const updateActiveLink = () => {
        frameId = null;
        let activeSection = sections[0]?.id;
        sections.forEach((section) => {
            if (section.getBoundingClientRect().top <= 120) activeSection = section.id;
        });
        navLinks.forEach((link) => link.classList.toggle("active", link.getAttribute("href") === `#${activeSection}`));
    };

    window.addEventListener("scroll", () => {
        if (frameId === null) frameId = requestAnimationFrame(updateActiveLink);
    }, { passive: true });
    updateActiveLink();

    navLinks.forEach((link) => link.addEventListener("click", (event) => {
        event.preventDefault();
        getElement(link.getAttribute("href").slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
    }));
}

function wireLogout() {
    getElement("logoutBtn").addEventListener("click", async (event) => {
        event.preventDefault();
        try {
            await supabase.auth.signOut();
        } finally {
            window.location.replace("login.html");
        }
    });
}
