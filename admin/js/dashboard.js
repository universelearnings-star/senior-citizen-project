/* ==========================================================
   VANPRASTH CRM
   Dashboard Controller
========================================================== */

import { escapeHTML, requireAuthenticated, supabase } from "./supabase.js";

const totalRegistrations = document.getElementById("totalRegistrations");
const todayRegistrations = document.getElementById("todayRegistrations");
const totalDonations = document.getElementById("totalDonations");
const upcomingVisits = document.getElementById("upcomingVisits");
const recentRegistrations = document.getElementById("recentRegistrations");
const logoutButton = document.getElementById("logoutBtn");

async function loadRegistrationStats() {
    const { count, error } = await supabase
        .from("registrations")
        .select("*", { count: "exact", head: true });

    if (!error && totalRegistrations) {
        totalRegistrations.textContent = count ?? 0;
    }
}

async function loadTodayStats() {
    const today = new Date();
    today.setHours(0,0,0,0);

    const { count } = await supabase
        .from("registrations")
        .select("*", { count: "exact", head: true })
        .gte("created_at", today.toISOString());

    if (todayRegistrations) {
        todayRegistrations.textContent = count ?? 0;
    }
}

async function loadRecentRegistrations() {

    const { data, error } = await supabase
        .from("registrations")
        .select("*")
        .order("created_at",{ascending:false})
        .limit(5);

    if(error){
        console.error(error);
        return;
    }

    if (!recentRegistrations) return;
    recentRegistrations.innerHTML="";

    if(!data.length){
        recentRegistrations.innerHTML="<tr><td colspan='5'>No registrations found.</td></tr>";
        return;
    }

    data.forEach(item=>{

        const row=document.createElement("tr");

        row.innerHTML=`
            <td>${escapeHTML(item.full_name || "-")}</td>
            <td>${escapeHTML(item.email || "-")}</td>
            <td>${escapeHTML(item.phone || "-")}</td>
            <td>${new Date(item.created_at).toLocaleDateString()}</td>
            <td><span style="color:#63b27b;">New</span></td>
        `;

        recentRegistrations.appendChild(row);

    });

}

async function loadDonationStats(){

    const { data,error } = await supabase
        .from("donations")
        .select("amount");

    if(error){
        if(totalDonations) totalDonations.textContent="₹0";
        return;
    }

    const total=data.reduce((sum,row)=>sum+(Number(row.amount)||0),0);

    if(totalDonations){
        totalDonations.textContent="₹"+total.toLocaleString("en-IN");
    }

}

async function loadVisitStats(){
    const today = new Date().toISOString().slice(0, 10);
    const { count, error } = await supabase
        .from("visits")
        .select("*", { count: "exact", head: true })
        .eq("status", "Scheduled")
        .gte("visit_date", today);

    if (error) {
        console.error("Failed to load upcoming visit count:", error);
        return;
    }
    if(upcomingVisits) upcomingVisits.textContent = count ?? 0;
}

async function init(){

    if (!await requireAuthenticated()) return;

    await Promise.all([
        loadRegistrationStats(),
        loadTodayStats(),
        loadDonationStats(),
        loadRecentRegistrations(),
        loadVisitStats()
    ]);

    logoutButton?.addEventListener("click", async (event) => {
        event.preventDefault();
        await supabase.auth.signOut();
        window.location.replace("login.html");
    });

}

init();
