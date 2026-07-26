/* =========================================================
   VANPRASTH — Supabase Client
   ---------------------------------------------------------
   Single, shared Supabase client instance used by every
   backend module (registration.js, donation.js, etc).

   Only the PUBLIC "publishable" key is used here. This key
   is safe to expose in the browser — it can only do what
   your Row Level Security (RLS) policies in Supabase allow
   it to do. The service_role key must NEVER be used in
   front-end code and is not referenced anywhere in this app.
   ========================================================= */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://ezglbrqqkxutrgopibjf.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_gID_i58ETJpA-3YM0rMjkQ_fDPJHcIp";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
