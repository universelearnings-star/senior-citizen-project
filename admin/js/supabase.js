import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://ezglbrqqkxutrgopibjf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_gID_i58ETJpA-3YM0rMjkQ_fDPJHcIp";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
export const DOCUMENTS_BUCKET = "resident-documents";

export async function requireAuthenticated() {
    const { data, error } = await supabase.auth.getSession();

    if (error || !data.session) {
        window.location.replace("login.html");
        return false;
    }

    return true;
}

export function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    }[character]));
}
