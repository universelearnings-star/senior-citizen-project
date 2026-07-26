import { requireAuthenticated, supabase } from "./supabase.js";

const params=new URLSearchParams(location.search);
const id=params.get("id");

async function load(){
 if(!id){
  alert("Missing registration id.");
  location.href="registrations.html";
  return;
 }

 const {data,error}=await supabase
 .from("registrations")
 .select("*")
 .eq("id",id)
 .single();

 if(error||!data){
  alert("Registration not found.");
  location.href="registrations.html";
  return;
 }

 const fields=["full_name","email","phone","age","gender","status","address","emergency_contact","health_notes"];
 fields.forEach(f=>{
   const el=document.getElementById(f);
   if(el) el.textContent=data[f]??"-";
 });

 document.getElementById("created_at").textContent=
 data.created_at?new Date(data.created_at).toLocaleString():"-";

 document.getElementById("editBtn").onclick=()=>{
   location.href=`registration-edit.html?id=${id}`;
 };

 document.getElementById("scheduleBtn").onclick=()=>{
   location.href=`visits.html?id=${id}`;
 };

 document.getElementById("deleteBtn").onclick=async()=>{
   if(!confirm("Delete this registration?")) return;
   const {error}=await supabase.from("registrations").delete().eq("id",id);
   if(error){ alert("Delete failed."); return; }
   alert("Registration deleted.");
   location.href="registrations.html";
 };
}

(async()=>{
 if(!await requireAuthenticated()) return;
 await load();
})();
