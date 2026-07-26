import { requireAuthenticated, supabase } from "./supabase.js";

/*
  Schema assumptions:

  rooms
    id            uuid / int8, primary key
    room_number   text, unique
    capacity      int
    created_at    timestamp

  residents (existing table)
    ...
    room          text  -- matches rooms.room_number
    status        text  -- "Active" | "Discharged" | "Deceased"

  A resident "occupies" a room when residents.room = rooms.room_number
  AND residents.status = "Active".
*/

const PAGE_SIZE=10;

let currentPage=0;
let searchTerm="";
let statusFilter="";

let allRooms=[];        // rooms joined with computed occupancy
let filteredRooms=[];

let activeManageRoom=null; // room_number currently open in manage modal

const tbody=document.getElementById("roomsBody");
const pageInfo=document.getElementById("pageInfo");
const prevPageBtn=document.getElementById("prevPageBtn");
const nextPageBtn=document.getElementById("nextPageBtn");

const statTotalRooms=document.getElementById("statTotalRooms");
const statTotalCapacity=document.getElementById("statTotalCapacity");
const statOccupied=document.getElementById("statOccupied");
const statAvailable=document.getElementById("statAvailable");

const roomModalOverlay=document.getElementById("roomModalOverlay");
const roomModalTitle=document.getElementById("roomModalTitle");
const roomForm=document.getElementById("roomForm");
const roomIdInput=document.getElementById("roomId");
const roomNumberInput=document.getElementById("roomNumberInput");
const roomCapacityInput=document.getElementById("roomCapacityInput");

const manageModalOverlay=document.getElementById("manageModalOverlay");
const manageModalTitle=document.getElementById("manageModalTitle");
const manageModalSub=document.getElementById("manageModalSub");
const manageCapacity=document.getElementById("manageCapacity");
const manageOccupied=document.getElementById("manageOccupied");
const manageAvailable=document.getElementById("manageAvailable");
const occupantList=document.getElementById("occupantList");
const candidateList=document.getElementById("candidateList");
const assignSearchInput=document.getElementById("assignSearchInput");

function escapeHtml(str){
    if(str===null||str===undefined) return "";
    return String(str)
        .replaceAll("&","&amp;")
        .replaceAll("<","&lt;")
        .replaceAll(">","&gt;")
        .replaceAll('"',"&quot;")
        .replaceAll("'","&#39;");
}

function roomStatus(room){
    if(room.occupied<=0) return "empty";
    if(room.available<=0) return "full";
    return "available";
}

function statusBadge(status){
    if(status==="full") return `<span class="badge badge-full">Full</span>`;
    if(status==="empty") return `<span class="badge badge-empty">Empty</span>`;
    return `<span class="badge badge-available">Available</span>`;
}

/* ---------------- Data loading ---------------- */

async function fetchRoomsAndOccupancy(){

    const [{data:rooms,error:roomsErr},{data:residents,error:residentsErr}]=await Promise.all([
        supabase.from("rooms").select("*").order("room_number",{ascending:true}),
        supabase.from("residents").select("id,full_name,phone,room,status").eq("status","Active")
    ]);

    if(roomsErr){
        console.error(roomsErr);
        throw roomsErr;
    }
    if(residentsErr){
        console.error(residentsErr);
        throw residentsErr;
    }

    const occupantsByRoom={};
    (residents||[]).forEach(r=>{
        const key=(r.room||"").trim();
        if(!key) return;
        if(!occupantsByRoom[key]) occupantsByRoom[key]=[];
        occupantsByRoom[key].push(r);
    });

    allRooms=(rooms||[]).map(r=>{
        const occupants=occupantsByRoom[r.room_number]||[];
        const capacity=Number(r.capacity)||0;
        const occupied=occupants.length;
        return {
            ...r,
            capacity,
            occupied,
            available:capacity-occupied,
            occupants
        };
    });
}

function computeStats(){
    const totalRooms=allRooms.length;
    const totalCapacity=allRooms.reduce((sum,r)=>sum+r.capacity,0);
    const totalOccupied=allRooms.reduce((sum,r)=>sum+r.occupied,0);
    const totalAvailable=totalCapacity-totalOccupied;

    statTotalRooms.textContent=totalRooms;
    statTotalCapacity.textContent=totalCapacity;
    statOccupied.textContent=totalOccupied;
    statAvailable.textContent=totalAvailable;
}

function applyFiltersAndRender(){

    filteredRooms=allRooms.filter(r=>{
        if(searchTerm && !r.room_number.toLowerCase().includes(searchTerm.toLowerCase())) return false;
        if(statusFilter && roomStatus(r)!==statusFilter) return false;
        return true;
    });

    const totalPages=filteredRooms.length?Math.max(1,Math.ceil(filteredRooms.length/PAGE_SIZE)):1;
    if(currentPage>totalPages-1) currentPage=totalPages-1;
    if(currentPage<0) currentPage=0;

    const from=currentPage*PAGE_SIZE;
    const pageRooms=filteredRooms.slice(from,from+PAGE_SIZE);

    if(pageRooms.length===0){
        tbody.innerHTML="<tr><td colspan=\"6\">No rooms found.</td></tr>";
    }else{
        tbody.innerHTML=pageRooms.map(r=>{
            const status=roomStatus(r);
            const pct=r.capacity>0?Math.min(100,Math.round((r.occupied/r.capacity)*100)):0;
            return `
            <tr>
                <td>${escapeHtml(r.room_number)}</td>
                <td>${r.capacity}</td>
                <td class="occ-cell">
                    ${r.occupied}
                    <div class="occ-bar"><div class="occ-bar-fill${status==="full"?" full":""}" style="width:${pct}%"></div></div>
                </td>
                <td>${r.available}</td>
                <td>${statusBadge(status)}</td>
                <td class="row-actions">
                    <button type="button" class="primary" data-action="manage" data-room="${escapeHtml(r.room_number)}">Manage</button>
                    <button type="button" data-action="edit" data-id="${r.id}">Edit</button>
                    <button type="button" class="danger" data-action="delete" data-id="${r.id}">Delete</button>
                </td>
            </tr>
            `;
        }).join("");
    }

    pageInfo.textContent=`Page ${currentPage+1} of ${totalPages}`;
    prevPageBtn.disabled=currentPage<=0;
    nextPageBtn.disabled=currentPage>=totalPages-1;
}

async function loadRooms(){
    tbody.innerHTML="<tr><td colspan=\"6\">Loading...</td></tr>";
    try{
        await fetchRoomsAndOccupancy();
        computeStats();
        applyFiltersAndRender();
    }catch(error){
        tbody.innerHTML="<tr><td colspan=\"6\">Failed to load rooms.</td></tr>";
    }
}

/* ---------------- Add / Edit room modal ---------------- */

function openRoomModal(room){
    roomForm.reset();
    if(room){
        roomModalTitle.textContent="Edit Room";
        roomIdInput.value=room.id;
        roomNumberInput.value=room.room_number;
        roomCapacityInput.value=room.capacity;
    }else{
        roomModalTitle.textContent="Add Room";
        roomIdInput.value="";
    }
    roomModalOverlay.classList.add("open");
}

function closeRoomModal(){
    roomModalOverlay.classList.remove("open");
}

document.getElementById("addRoomBtn").onclick=()=>openRoomModal(null);
document.getElementById("roomModalCloseBtn").onclick=closeRoomModal;
document.getElementById("roomFormCancelBtn").onclick=closeRoomModal;
roomModalOverlay.addEventListener("click",(e)=>{
    if(e.target===roomModalOverlay) closeRoomModal();
});

roomForm.addEventListener("submit",async(e)=>{
    e.preventDefault();

    const payload={
        room_number:roomNumberInput.value.trim(),
        capacity:Number(roomCapacityInput.value)
    };

    if(!payload.room_number || !payload.capacity || payload.capacity<1){
        alert("Please enter a valid room number and capacity.");
        return;
    }

    let error;
    if(roomIdInput.value){
        ({error}=await supabase.from("rooms").update(payload).eq("id",roomIdInput.value));
    }else{
        ({error}=await supabase.from("rooms").insert(payload));
    }

    if(error){
        console.error(error);
        alert("Failed to save room. The room number may already exist.");
        return;
    }

    closeRoomModal();
    await loadRooms();
});

async function deleteRoom(id){
    const room=allRooms.find(r=>String(r.id)===String(id));
    if(room && room.occupied>0){
        alert(`Cannot delete room ${room.room_number}: it still has ${room.occupied} resident(s) assigned. Reassign or remove them first.`);
        return;
    }
    if(!confirm("Delete this room?")) return;

    const {error}=await supabase.from("rooms").delete().eq("id",id);
    if(error){
        console.error(error);
        alert("Delete failed.");
        return;
    }
    await loadRooms();
}

/* ---------------- Manage / Assign modal ---------------- */

function openManageModal(roomNumber){
    activeManageRoom=roomNumber;
    manageModalOverlay.classList.add("open");
    assignSearchInput.value="";
    renderManageModal();
    loadCandidates();
}

function closeManageModal(){
    manageModalOverlay.classList.remove("open");
    activeManageRoom=null;
}

document.getElementById("manageModalCloseBtn").onclick=closeManageModal;
manageModalOverlay.addEventListener("click",(e)=>{
    if(e.target===manageModalOverlay) closeManageModal();
});

function renderManageModal(){
    const room=allRooms.find(r=>r.room_number===activeManageRoom);
    if(!room){
        closeManageModal();
        return;
    }

    manageModalTitle.textContent=`Manage Room ${room.room_number}`;
    manageModalSub.textContent="Assign or remove residents for this room.";
    manageCapacity.textContent=room.capacity;
    manageOccupied.textContent=room.occupied;
    manageAvailable.textContent=room.available;

    if(room.occupants.length===0){
        occupantList.innerHTML=`<div class="empty-note">No residents currently assigned to this room.</div>`;
    }else{
        occupantList.innerHTML=room.occupants.map(o=>`
            <div class="occupant-row">
                <div class="who">
                    <strong>${escapeHtml(o.full_name)}</strong>
                    <small>${escapeHtml(o.phone||"")}</small>
                </div>
                <button type="button" class="danger" data-remove-id="${o.id}">Remove</button>
            </div>
        `).join("");
    }
}

occupantList.addEventListener("click",async(e)=>{
    const btn=e.target.closest("button[data-remove-id]");
    if(!btn) return;
    if(!confirm("Remove this resident from the room?")) return;

    const {error}=await supabase.from("residents").update({room:null}).eq("id",btn.dataset.removeId);
    if(error){
        console.error(error);
        alert("Failed to remove resident.");
        return;
    }
    await loadRooms();
    renderManageModal();
    loadCandidates();
});

async function loadCandidates(){
    candidateList.innerHTML=`<div class="empty-note">Loading residents...</div>`;

    const {data,error}=await supabase
        .from("residents")
        .select("id,full_name,phone,room,status")
        .eq("status","Active")
        .or("room.is.null,room.eq.");

    if(error){
        console.error(error);
        candidateList.innerHTML=`<div class="empty-note">Failed to load residents.</div>`;
        return;
    }

    renderCandidates(data||[]);
}

function renderCandidates(candidates){
    const term=assignSearchInput.value.trim().toLowerCase();
    const room=allRooms.find(r=>r.room_number===activeManageRoom);
    const roomFull=room?room.available<=0:false;

    const filtered=candidates.filter(c=>{
        if(!term) return true;
        return (c.full_name||"").toLowerCase().includes(term) || (c.phone||"").toLowerCase().includes(term);
    });

    if(filtered.length===0){
        candidateList.innerHTML=`<div class="empty-note">No unassigned active residents found.</div>`;
        return;
    }

    candidateList.innerHTML=filtered.map(c=>`
        <div class="candidate-row">
            <div class="who">
                <strong>${escapeHtml(c.full_name)}</strong>
                <small>${escapeHtml(c.phone||"")}</small>
            </div>
            <button type="button" class="primary" data-assign-id="${c.id}" ${roomFull?"disabled":""}>
                ${roomFull?"Room Full":"Assign"}
            </button>
        </div>
    `).join("");

    candidateList._raw=candidates;
}

assignSearchInput.addEventListener("input",()=>{
    const raw=candidateList._raw||[];
    renderCandidates(raw);
});

candidateList.addEventListener("click",async(e)=>{
    const btn=e.target.closest("button[data-assign-id]");
    if(!btn || btn.disabled) return;

    const {error}=await supabase.from("residents").update({room:activeManageRoom}).eq("id",btn.dataset.assignId);
    if(error){
        console.error(error);
        alert("Failed to assign resident.");
        return;
    }
    await loadRooms();
    renderManageModal();
    loadCandidates();
});

/* ---------------- Table row actions ---------------- */

tbody.addEventListener("click",(e)=>{
    const btn=e.target.closest("button[data-action]");
    if(!btn) return;
    const action=btn.dataset.action;

    if(action==="manage"){
        openManageModal(btn.dataset.room);
    }else if(action==="edit"){
        const room=allRooms.find(r=>String(r.id)===String(btn.dataset.id));
        openRoomModal(room);
    }else if(action==="delete"){
        deleteRoom(btn.dataset.id);
    }
});

/* ---------------- Filters + pagination ---------------- */

let searchDebounce;
document.getElementById("searchInput").addEventListener("input",(e)=>{
    clearTimeout(searchDebounce);
    searchDebounce=setTimeout(()=>{
        searchTerm=e.target.value.trim();
        currentPage=0;
        applyFiltersAndRender();
    },300);
});

document.getElementById("statusFilter").addEventListener("change",(e)=>{
    statusFilter=e.target.value;
    currentPage=0;
    applyFiltersAndRender();
});

document.getElementById("clearFiltersBtn").onclick=()=>{
    searchTerm="";
    statusFilter="";
    document.getElementById("searchInput").value="";
    document.getElementById("statusFilter").value="";
    currentPage=0;
    applyFiltersAndRender();
};

prevPageBtn.onclick=()=>{
    if(currentPage>0){
        currentPage--;
        applyFiltersAndRender();
    }
};

nextPageBtn.onclick=()=>{
    currentPage++;
    applyFiltersAndRender();
};

(async()=>{
    if(!await requireAuthenticated()) return;
    await loadRooms();
})();
