import { requireAuthenticated, supabase } from "./supabase.js";

const params=new URLSearchParams(location.search);
const id=params.get("id");

const fields=[
"full_name",
"email",
"phone",
"age",
"gender",
"address",
"emergency_contact",
"health_notes",
"status"
];

async function loadRegistration(){

    if(!id){
        alert("Missing registration ID.");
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

    fields.forEach(field=>{
        const el=document.getElementById(field);
        if(el){
            el.value=data[field] ?? "";
        }
    });

}

document.getElementById("editForm").addEventListener("submit",async(e)=>{

    e.preventDefault();

    const payload={};

    fields.forEach(field=>{
        payload[field]=document.getElementById(field).value;
    });

    const {error}=await supabase
        .from("registrations")
        .update(payload)
        .eq("id",id);

    if(error){
        alert("Update failed.");
        console.error(error);
        return;
    }

    alert("Registration updated successfully.");

    location.href="registration-view.html?id="+id;

});

document.getElementById("cancelBtn").onclick=()=>{
    location.href="registration-view.html?id="+id;
};

(async()=>{
    if(!await requireAuthenticated()) return;
    await loadRegistration();
})();
