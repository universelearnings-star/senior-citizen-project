/* ==========================================================
   VANPRASTH CRM
   Donations Module
========================================================== */

import { escapeHTML, requireAuthenticated, supabase } from "./supabase.js";

const table = document.getElementById("donationTable");
const search = document.getElementById("searchDonation");
const filter = document.getElementById("paymentFilter");
const exportBtn = document.getElementById("exportDonationsCSV");

const totalEl = document.getElementById("donationTotal");
const donorEl = document.getElementById("donorCount");
const avgEl = document.getElementById("averageDonation");

let donations = [];

async function loadDonations(){
    table.innerHTML="<tr><td colspan='7'>Loading...</td></tr>";

    const { data, error } = await supabase
        .from("donations")
        .select("*")
        .order("created_at",{ascending:false});

    if(error){
        console.error(error);
        table.innerHTML="<tr><td colspan='7'>Unable to load donations.</td></tr>";
        return;
    }

    donations = data || [];
    updateSummary();
    render(donations);
}

function updateSummary(){
    const total = donations.reduce((s,d)=>s+(Number(d.amount)||0),0);
    const donors = donations.length;
    const avg = donors ? total/donors : 0;

    totalEl.textContent = "₹"+total.toLocaleString("en-IN");
    donorEl.textContent = donors;
    avgEl.textContent = "₹"+Math.round(avg).toLocaleString("en-IN");
}

function render(rows){
    table.innerHTML="";

    if(rows.length===0){
        table.innerHTML="<tr><td colspan='7'>No donations found.</td></tr>";
        return;
    }

    rows.forEach(d=>{
        const tr=document.createElement("tr");
        tr.innerHTML=`
        <td>${escapeHTML(d.full_name||d.donor_name||"-")}</td>
        <td>${escapeHTML(d.email||"-")}</td>
        <td>${escapeHTML(d.phone||"-")}</td>
        <td>₹${Number(d.amount||0).toLocaleString("en-IN")}</td>
        <td>${escapeHTML(d.method||d.preferred_method||"-")}</td>
        <td>${d.created_at?new Date(d.created_at).toLocaleDateString():"-"}</td>
        <td><button class="deleteBtn" data-id="${d.id}">Delete</button></td>`;
        table.appendChild(tr);
    });

    document.querySelectorAll(".deleteBtn").forEach(btn=>{
        btn.onclick = async ()=>{
            if(!confirm("Delete this donation?")) return;
            const { error } = await supabase.from("donations").delete().eq("id",btn.dataset.id);
            if(error){
                alert("Delete failed.");
                return;
            }
            loadDonations();
        };
    });
}

function applyFilters(){
    const q = search.value.toLowerCase();
    const method = filter.value;

    const rows = donations.filter(d=>{
        const text = `${d.full_name||d.donor_name||""} ${d.email||""} ${d.phone||""}`.toLowerCase();
        const methodOk = !method || (d.method===method || d.preferred_method===method);
        return text.includes(q) && methodOk;
    });

    render(rows);
}

function exportCSV(){
    if(!donations.length) return;

    const header=["Donor","Email","Phone","Amount","Method","Date"];
    const body=donations.map(d=>[
        d.full_name||d.donor_name||"",
        d.email||"",
        d.phone||"",
        d.amount||0,
        d.method||d.preferred_method||"",
        d.created_at||""
    ]);

    const csv=[header,...body].map(row => row.map(csvCell).join(",")).join("\n");

    const blob=new Blob([csv],{type:"text/csv"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;
    a.download="donations.csv";
    a.click();
    URL.revokeObjectURL(url);
}

search.addEventListener("input",applyFilters);
filter.addEventListener("change",applyFilters);
exportBtn.addEventListener("click",exportCSV);

function csvCell(value){
    return `"${String(value ?? "").replaceAll('"','""')}"`;
}

(async()=>{
    if(!await requireAuthenticated()) return;
    await loadDonations();
})();
