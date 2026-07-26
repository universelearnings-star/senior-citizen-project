import { escapeHTML, requireAuthenticated, supabase } from "./supabase.js";

const PAGE_SIZE=10;

let currentPage=0;
let searchTerm="";
let bloodGroupFilter="";
let roomFilter="";
let statusFilter="";

const tbody=document.getElementById("residentsBody");
const pageInfo=document.getElementById("pageInfo");
const prevPageBtn=document.getElementById("prevPageBtn");
const nextPageBtn=document.getElementById("nextPageBtn");

async function loadResidents(){

    tbody.innerHTML="<tr><td colspan=\"8\">Loading...</td></tr>";

    let query=supabase
        .from("residents")
        .select("*",{count:"exact"});

    if(searchTerm){
        query=query.or(`full_name.ilike.%${searchTerm}%,phone.ilike.%${searchTerm}%`);
    }

    if(bloodGroupFilter){
        query=query.eq("blood_group",bloodGroupFilter);
    }

    if(roomFilter){
        query=query.ilike("room",`%${roomFilter}%`);
    }

    if(statusFilter){
        query=query.eq("status",statusFilter);
    }

    const from=currentPage*PAGE_SIZE;
    const to=from+PAGE_SIZE-1;

    query=query.order("created_at",{ascending:false}).range(from,to);

    const {data,error,count}=await query;

    if(error){
        tbody.innerHTML="<tr><td colspan=\"8\">Failed to load residents.</td></tr>";
        console.error(error);
        return;
    }

    if(!data||data.length===0){
        tbody.innerHTML="<tr><td colspan=\"8\">No residents found.</td></tr>";
    }else{
        tbody.innerHTML=data.map(r=>`
            <tr>
                <td><img class="thumb" src="${escapeHTML(r.photo_url || "")}" alt="" onerror="this.remove()"></td>
                <td>${escapeHTML(r.full_name)}</td>
                <td>${escapeHTML(r.phone)}</td>
                <td>${escapeHTML(r.blood_group)}</td>
                <td>${escapeHTML(r.room)}</td>
                <td>${r.admission_date?new Date(r.admission_date).toLocaleDateString():"-"}</td>
                <td>${escapeHTML(r.status||"-")}</td>
                <td class="row-actions">
                    <button type="button" data-action="view" data-id="${r.id}">View</button>
                    <button type="button" data-action="edit" data-id="${r.id}">Edit</button>
                    <button type="button" data-action="delete" data-id="${r.id}">Delete</button>
                </td>
            </tr>
        `).join("");
    }

    const totalPages=count?Math.max(1,Math.ceil(count/PAGE_SIZE)):1;
    pageInfo.textContent=`Page ${currentPage+1} of ${totalPages}`;
    prevPageBtn.disabled=currentPage<=0;
    nextPageBtn.disabled=currentPage>=totalPages-1;

}

async function deleteResident(id){
    if(!confirm("Delete this resident?")) return;
    const {error}=await supabase.from("residents").delete().eq("id",id);
    if(error){
        alert("Delete failed.");
        console.error(error);
        return;
    }
    loadResidents();
}

tbody.addEventListener("click",(e)=>{
    const btn=e.target.closest("button[data-action]");
    if(!btn) return;
    const id=btn.dataset.id;
    const action=btn.dataset.action;
    if(action==="view"){
        location.href=`resident-view.html?id=${id}`;
    }else if(action==="edit"){
        location.href=`resident-edit.html?id=${id}`;
    }else if(action==="delete"){
        deleteResident(id);
    }
});

document.getElementById("addBtn").onclick=()=>{
    location.href="resident-edit.html";
};

let searchDebounce;
document.getElementById("searchInput").addEventListener("input",(e)=>{
    clearTimeout(searchDebounce);
    searchDebounce=setTimeout(()=>{
        searchTerm=e.target.value.trim();
        currentPage=0;
        loadResidents();
    },300);
});

document.getElementById("bloodGroupFilter").addEventListener("change",(e)=>{
    bloodGroupFilter=e.target.value;
    currentPage=0;
    loadResidents();
});

document.getElementById("roomFilter").addEventListener("input",(e)=>{
    clearTimeout(searchDebounce);
    searchDebounce=setTimeout(()=>{
        roomFilter=e.target.value.trim();
        currentPage=0;
        loadResidents();
    },300);
});

document.getElementById("statusFilter").addEventListener("change",(e)=>{
    statusFilter=e.target.value;
    currentPage=0;
    loadResidents();
});

document.getElementById("clearFiltersBtn").onclick=()=>{
    searchTerm="";
    bloodGroupFilter="";
    roomFilter="";
    statusFilter="";
    document.getElementById("searchInput").value="";
    document.getElementById("bloodGroupFilter").value="";
    document.getElementById("roomFilter").value="";
    document.getElementById("statusFilter").value="";
    currentPage=0;
    loadResidents();
};

prevPageBtn.onclick=()=>{
    if(currentPage>0){
        currentPage--;
        loadResidents();
    }
};

nextPageBtn.onclick=()=>{
    currentPage++;
    loadResidents();
};

(async()=>{
    if(!await requireAuthenticated()) return;
    await loadResidents();
})();
