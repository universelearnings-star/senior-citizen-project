import { requireAuthenticated, supabase } from "./supabase.js";

const params=new URLSearchParams(location.search);
const id=params.get("id");

async function load(){
 if(!id){
  alert("Missing resident id.");
  location.href="residents.html";
  return;
 }

 const {data,error}=await supabase
 .from("residents")
 .select("*")
 .eq("id",id)
 .single();

 if(error||!data){
  alert("Resident not found.");
  location.href="residents.html";
  return;
 }

 const fields=["full_name","phone","blood_group","room","status","emergency_contact","medical_history"];
 fields.forEach(f=>{
   const el=document.getElementById(f);
   if(el) el.textContent=data[f]??"-";
 });

 document.getElementById("admission_date").textContent=
 data.admission_date?new Date(data.admission_date).toLocaleDateString():"-";

 document.getElementById("created_at").textContent=
 data.created_at?new Date(data.created_at).toLocaleString():"-";

 const photoEl=document.getElementById("photo");
 photoEl.src=data.photo_url||"";
 photoEl.alt=data.full_name ? `${data.full_name} photo` : "Resident photo";

 document.getElementById("editBtn").onclick=()=>{
   location.href=`resident-edit.html?id=${id}`;
 };

 document.getElementById("scheduleBtn").onclick=()=>{
   location.href=`visits.html?resident_id=${id}`;
 };

 document.getElementById("deleteBtn").onclick=async()=>{
   if(!confirm("Delete this resident?")) return;
   const {error}=await supabase.from("residents").delete().eq("id",id);
   if(error){ alert("Delete failed."); return; }
   alert("Resident deleted.");
   location.href="residents.html";
 };
}

(async()=>{
 if(!await requireAuthenticated()) return;
 await load();
})();
