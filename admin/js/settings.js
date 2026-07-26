import { requireAuthenticated, supabase } from "./supabase.js";

/* ==========================================================
   VANPRASTH CRM - SETTINGS PAGE LOGIC
   Depends on supabase.js being loaded first (provides the
   shared `supabase` client instance).

   ASSUMED SCHEMA (adjust names to match your actual project):

   table: settings
     id              int8   (single row, id = 1)
     website_name    text
     logo_url        text
     smtp_host       text
     smtp_port       int4
     smtp_username   text
     smtp_from_email text
     smtp_encryption text     -- 'tls' | 'ssl' | 'none'
     theme_color     text     -- hex string
     compact_sidebar bool
     updated_at      timestamptz

   NOTE: smtp_password is intentionally NOT stored in this
   client-readable table. It is written via an edge function
   (see saveSmtpSettings) so the anon key never has read access
   to outgoing-mail credentials. If you don't have that function
   yet, stub it out or store it server-side another way.

   storage bucket: site-assets   (for the logo upload)

   Backup/restore covers: settings, residents, documents
   (metadata only, not file bytes). Adjust TABLES_TO_BACKUP
   below to match your real table names.
========================================================== */

const SETTINGS_ROW_ID = 1;
const SITE_ASSETS_BUCKET = "site-assets";
const TABLES_TO_BACKUP = ["settings", "residents", "documents"];

let currentSettings = null;

document.addEventListener("DOMContentLoaded", async () => {
    if (!await requireAuthenticated()) return;
    await loadSettings();
    wireGeneralSection();
    wireSmtpSection();
    wirePasswordSection();
    wireThemeSection();
    wireBackupSection();
    wireRestoreSection();
    wireDangerZone();
    wireSectionNavHighlight();

    document.getElementById("logoutBtn").addEventListener("click", async (e) => {
        e.preventDefault();
        await supabase.auth.signOut();
        window.location.href = "login.html";
    });
});

/* ---------- Toast ---------- */

function showToast(message, isError = false) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.toggle("error", isError);
    toast.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove("show"), 3500);
}

function setBusy(button, busy, busyLabel) {
    if (busy) {
        button.dataset.originalLabel = button.textContent;
        button.disabled = true;
        button.innerHTML = `<span class="spinner"></span>${busyLabel || "Working..."}`;
    } else {
        button.disabled = false;
        button.textContent = button.dataset.originalLabel || button.textContent;
    }
}

/* ---------- Load existing settings ---------- */

async function loadSettings() {
    const { data, error } = await supabase
        .from("settings")
        .select("*")
        .eq("id", SETTINGS_ROW_ID)
        .maybeSingle();

    if (error) {
        console.error(error);
        showToast("Could not load settings.", true);
        return;
    }

    currentSettings = data || {};

    document.getElementById("websiteName").value = currentSettings.website_name || "";
    document.title = `Settings — ${currentSettings.website_name || "Vanprasth CRM"}`;

    renderLogoPreview(currentSettings.logo_url);

    document.getElementById("smtpHost").value = currentSettings.smtp_host || "";
    document.getElementById("smtpPort").value = currentSettings.smtp_port || "";
    document.getElementById("smtpUsername").value = currentSettings.smtp_username || "";
    document.getElementById("smtpFromEmail").value = currentSettings.smtp_from_email || "";
    document.getElementById("smtpEncryption").value = currentSettings.smtp_encryption || "tls";
    // smtp_password is never loaded back into the form.

    applyTheme(currentSettings.theme_color || "#63b27b");
    document.getElementById("compactSidebarToggle").checked = !!currentSettings.compact_sidebar;

    if (currentSettings.updated_at) {
        const label = document.getElementById("lastBackupLabel");
        label.textContent = `Settings last updated ${new Date(currentSettings.updated_at).toLocaleString()}`;
    }
}

function renderLogoPreview(url) {
    const preview = document.getElementById("logoPreview");
    preview.replaceChildren();
    if (url) {
        const image = document.createElement("img");
        image.src = url;
        image.alt = "Logo";
        preview.append(image);
        return;
    }
    const label = document.createElement("span");
    label.textContent = "No logo";
    preview.append(label);
}

/* ---------- General: Website Name + Logo ---------- */

function wireGeneralSection() {
    const logoInput = document.getElementById("logoInput");
    logoInput.addEventListener("change", () => {
        const file = logoInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            renderLogoPreview(e.target.result);
        };
        reader.readAsDataURL(file);
    });

    document.getElementById("cancelGeneralBtn").addEventListener("click", () => {
        loadSettings();
    });

    document.getElementById("saveGeneralBtn").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        setBusy(btn, true, "Saving...");

        try {
            const websiteName = document.getElementById("websiteName").value.trim();
            let logoUrl = currentSettings?.logo_url || null;

            const file = logoInput.files[0];
            if (file) {
                logoUrl = await uploadLogo(file);
            }

            const { error } = await supabase
                .from("settings")
                .upsert({
                    id: SETTINGS_ROW_ID,
                    website_name: websiteName,
                    logo_url: logoUrl,
                    updated_at: new Date().toISOString()
                });

            if (error) throw error;

            currentSettings = { ...currentSettings, website_name: websiteName, logo_url: logoUrl };
            document.title = `Settings — ${websiteName || "Vanprasth CRM"}`;
            logoInput.value = "";
            showToast("General settings saved.");
        } catch (err) {
            console.error(err);
            showToast(err.message || "Failed to save general settings.", true);
        } finally {
            setBusy(btn, false);
        }
    });
}

async function uploadLogo(file) {
    const ext = file.name.split(".").pop();
    const path = `logo-${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
        .from(SITE_ASSETS_BUCKET)
        .upload(path, file, { upsert: true });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from(SITE_ASSETS_BUCKET).getPublicUrl(path);
    return data.publicUrl;
}

/* ---------- SMTP ---------- */

function wireSmtpSection() {
    document.getElementById("saveSmtpBtn").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        setBusy(btn, true, "Saving...");

        try {
            const payload = {
                id: SETTINGS_ROW_ID,
                smtp_host: document.getElementById("smtpHost").value.trim(),
                smtp_port: Number(document.getElementById("smtpPort").value) || null,
                smtp_username: document.getElementById("smtpUsername").value.trim(),
                smtp_from_email: document.getElementById("smtpFromEmail").value.trim(),
                smtp_encryption: document.getElementById("smtpEncryption").value,
                updated_at: new Date().toISOString()
            };

            const { error } = await supabase.from("settings").upsert(payload);
            if (error) throw error;

            const smtpPassword = document.getElementById("smtpPassword").value;
            if (smtpPassword) {
                // Route the secret through an edge function rather than the
                // client-readable settings table.
                const { error: fnError } = await supabase.functions.invoke("set-smtp-password", {
                    body: { password: smtpPassword }
                });
                if (fnError) throw fnError;
                document.getElementById("smtpPassword").value = "";
            }

            currentSettings = { ...currentSettings, ...payload };
            showToast("SMTP settings saved.");
        } catch (err) {
            console.error(err);
            showToast(err.message || "Failed to save SMTP settings.", true);
        } finally {
            setBusy(btn, false);
        }
    });

    document.getElementById("testSmtpBtn").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        setBusy(btn, true, "Sending...");

        try {
            const { error } = await supabase.functions.invoke("send-test-email", {
                body: { to: currentSettings?.smtp_from_email || "" }
            });
            if (error) throw error;
            showToast("Test email sent.");
        } catch (err) {
            console.error(err);
            showToast("Could not send test email. Check your SMTP settings.", true);
        } finally {
            setBusy(btn, false);
        }
    });
}

/* ---------- Password ---------- */

function wirePasswordSection() {
    document.getElementById("changePasswordBtn").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        const current = document.getElementById("currentPassword").value;
        const next = document.getElementById("newPassword").value;
        const confirm = document.getElementById("confirmPassword").value;

        if (!next || next.length < 8) {
            showToast("New password must be at least 8 characters.", true);
            return;
        }
        if (next !== confirm) {
            showToast("New password and confirmation do not match.", true);
            return;
        }

        setBusy(btn, true, "Updating...");

        try {
            if (!current) throw new Error("Enter your current password.");

            const { data: userData, error: userError } = await supabase.auth.getUser();
            if (userError) throw userError;
            if (!userData.user?.email) throw new Error("No authenticated email address was found.");

            // Re-authenticate with the current password before allowing the change.
            const { error: reauthError } = await supabase.auth.signInWithPassword({
                email: userData.user.email,
                password: current
            });
            if (reauthError) throw new Error("Current password is incorrect.");

            const { error: updateError } = await supabase.auth.updateUser({ password: next });
            if (updateError) throw updateError;

            document.getElementById("currentPassword").value = "";
            document.getElementById("newPassword").value = "";
            document.getElementById("confirmPassword").value = "";
            showToast("Password updated.");
        } catch (err) {
            console.error(err);
            showToast(err.message || "Failed to update password.", true);
        } finally {
            setBusy(btn, false);
        }
    });
}

/* ---------- Theme ---------- */

function applyTheme(color) {
    document.documentElement.style.setProperty("--accent", color);
    document.querySelectorAll(".swatch").forEach((s) => {
        s.classList.toggle("selected", s.dataset.color.toLowerCase() === color.toLowerCase());
    });
}

function wireThemeSection() {
    document.querySelectorAll(".swatch").forEach((swatch) => {
        swatch.addEventListener("click", () => applyTheme(swatch.dataset.color));
    });

    document.getElementById("saveThemeBtn").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        setBusy(btn, true, "Saving...");

        try {
            const selected = document.querySelector(".swatch.selected");
            const payload = {
                id: SETTINGS_ROW_ID,
                theme_color: selected ? selected.dataset.color : "#63b27b",
                compact_sidebar: document.getElementById("compactSidebarToggle").checked,
                updated_at: new Date().toISOString()
            };

            const { error } = await supabase.from("settings").upsert(payload);
            if (error) throw error;

            currentSettings = { ...currentSettings, ...payload };
            showToast("Theme saved.");
        } catch (err) {
            console.error(err);
            showToast(err.message || "Failed to save theme.", true);
        } finally {
            setBusy(btn, false);
        }
    });
}

/* ---------- Backup ---------- */

function wireBackupSection() {
    document.getElementById("downloadBackupBtn").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        setBusy(btn, true, "Preparing...");

        try {
            const backup = { generated_at: new Date().toISOString(), tables: {} };

            for (const table of TABLES_TO_BACKUP) {
                const { data, error } = await supabase.from(table).select("*");
                if (error) throw new Error(`Failed to read table "${table}": ${error.message}`);
                backup.tables[table] = data;
            }

            const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `vanprasth-backup-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);

            document.getElementById("lastBackupLabel").textContent =
                `Last backup generated ${new Date().toLocaleString()}`;
            showToast("Backup downloaded.");
        } catch (err) {
            console.error(err);
            showToast(err.message || "Failed to generate backup.", true);
        } finally {
            setBusy(btn, false);
        }
    });
}

/* ---------- Restore ---------- */

let restoreFile = null;
let parsedRestoreData = null;

function wireRestoreSection() {
    const dropzone = document.getElementById("restoreDropzone");
    const input = document.getElementById("restoreInput");
    const restoreBtn = document.getElementById("restoreBtn");
    const zoneText = document.getElementById("restoreDropzoneText");

    dropzone.addEventListener("click", () => input.click());

    dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
    dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.classList.remove("dragover");
        if (e.dataTransfer.files[0]) handleRestoreFile(e.dataTransfer.files[0]);
    });

    input.addEventListener("change", () => {
        if (input.files[0]) handleRestoreFile(input.files[0]);
    });

    function handleRestoreFile(file) {
        if (file.type !== "application/json" && !file.name.endsWith(".json")) {
            showToast("Please select a .json backup file.", true);
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                parsedRestoreData = JSON.parse(e.target.result);
                restoreFile = file;
                zoneText.textContent = `${file.name} — ready to restore`;
                restoreBtn.disabled = false;
            } catch (err) {
                showToast("That file is not valid JSON.", true);
                parsedRestoreData = null;
                restoreBtn.disabled = true;
            }
        };
        reader.readAsText(file);
    }

    restoreBtn.addEventListener("click", () => {
        if (!parsedRestoreData) return;
        openConfirmModal({
            title: "Restore from backup?",
            body: "Records with matching IDs will be overwritten. This cannot be undone.",
            onConfirm: runRestore
        });
    });
}

async function runRestore() {
    const btn = document.getElementById("restoreBtn");
    setBusy(btn, true, "Restoring...");

    try {
        const tables = parsedRestoreData?.tables || {};
        for (const [table, rows] of Object.entries(tables)) {
            if (!TABLES_TO_BACKUP.includes(table)) continue;
            if (!Array.isArray(rows) || rows.length === 0) continue;

            const { error } = await supabase.from(table).upsert(rows);
            if (error) throw new Error(`Failed to restore table "${table}": ${error.message}`);
        }

        showToast("Restore complete. Reloading...");
        setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
        console.error(err);
        showToast(err.message || "Restore failed.", true);
        setBusy(btn, false);
    }
}

/* ---------- Danger zone ---------- */

function wireDangerZone() {
    document.getElementById("resetSettingsBtn").addEventListener("click", () => {
        openConfirmModal({
            title: "Reset all settings?",
            body: "This restores the website name, logo, SMTP and theme to their defaults. This cannot be undone.",
            onConfirm: async () => {
                try {
                    const { error } = await supabase
                        .from("settings")
                        .upsert({
                            id: SETTINGS_ROW_ID,
                            website_name: "Vanprasth CRM",
                            logo_url: null,
                            smtp_host: null,
                            smtp_port: null,
                            smtp_username: null,
                            smtp_from_email: null,
                            smtp_encryption: "tls",
                            theme_color: "#63b27b",
                            compact_sidebar: false,
                            updated_at: new Date().toISOString()
                        });
                    if (error) throw error;
                    showToast("Settings reset to default. Reloading...");
                    setTimeout(() => window.location.reload(), 1200);
                } catch (err) {
                    console.error(err);
                    showToast(err.message || "Failed to reset settings.", true);
                }
            }
        });
    });
}

/* ---------- Shared confirm modal ---------- */

function openConfirmModal({ title, body, onConfirm }) {
    const overlay = document.getElementById("confirmModal");
    document.getElementById("confirmModalTitle").textContent = title;
    document.getElementById("confirmModalBody").textContent = body;
    overlay.classList.remove("hidden");

    const okBtn = document.getElementById("confirmModalOk");
    const cancelBtn = document.getElementById("confirmModalCancel");

    const close = () => overlay.classList.add("hidden");

    const handleOk = () => {
        close();
        onConfirm();
        cleanup();
    };
    const handleCancel = () => {
        close();
        cleanup();
    };
    function cleanup() {
        okBtn.removeEventListener("click", handleOk);
        cancelBtn.removeEventListener("click", handleCancel);
    }

    okBtn.addEventListener("click", handleOk);
    cancelBtn.addEventListener("click", handleCancel);
}

/* ---------- Section nav highlight on scroll ---------- */

function wireSectionNavHighlight() {
    const navLinks = document.querySelectorAll(".settings-nav a");
    const sections = Array.from(navLinks).map((a) =>
        document.getElementById(a.getAttribute("href").slice(1))
    );

    window.addEventListener("scroll", () => {
        let currentIndex = 0;
        sections.forEach((section, i) => {
            if (section && section.getBoundingClientRect().top <= 120) {
                currentIndex = i;
            }
        });
        navLinks.forEach((link, i) => link.classList.toggle("active", i === currentIndex));
    });

    navLinks.forEach((link) => {
        link.addEventListener("click", (e) => {
            e.preventDefault();
            const target = document.getElementById(link.getAttribute("href").slice(1));
            target?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
    });
}
