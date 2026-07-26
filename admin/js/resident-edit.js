import { requireAuthenticated, supabase } from "./supabase.js";

const PHOTO_BUCKET="resident-photos";

const params=new URLSearchParams(location.search);
const id=params.get("id");
const isNew=!id;

const fields=[
"full_name",
"phone",
"blood_group",
"room",
"admission_date",
"emergency_contact",
"medical_history",
"status"
];

let existingPhotoUrl=null;

function formatDateForInput(value){
    if(!value) return "";
    const d=new Date(value);
    if(isNaN(d.getTime())) return "";
    return d.toISOString().slice(0,10);
}

async function loadResident(){

    document.getElementById("formTitle").textContent="Add Resident";

    if(isNew){
        return;
    }

    document.getElementById("formTitle").textContent="Edit Resident";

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

    fields.forEach(field=>{
        const el=document.getElementById(field);
        if(!el) return;
        if(field==="admission_date"){
            el.value=formatDateForInput(data[field]);
        }else{
            el.value=data[field] ?? "";
        }
    });

    existingPhotoUrl=data.photo_url||null;
    if(existingPhotoUrl){
        document.getElementById("photoPreview").src=existingPhotoUrl;
    }

}

document.getElementById("photo_file").addEventListener("change",(e)=>{
    const file=e.target.files[0];
    if(!file) return;
    if(!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>5*1024*1024){
        e.target.value="";
        alert("Choose a JPG, PNG, or WEBP image no larger than 5 MB.");
        return;
    }
    const reader=new FileReader();
    reader.onload=()=>{
        document.getElementById("photoPreview").src=reader.result;
    };
    reader.readAsDataURL(file);
});

async function uploadPhotoIfNeeded(residentId){

    const fileInput=document.getElementById("photo_file");
    const file=fileInput.files[0];

    if(!file){
        return existingPhotoUrl;
    }

    const ext=file.name.split(".").pop();
    const path=`${residentId}/${Date.now()}.${ext}`;

    const {error:uploadError}=await supabase
        .storage
        .from(PHOTO_BUCKET)
        .upload(path,file,{upsert:true});

    if(uploadError){
        console.error(uploadError);
        alert("Photo upload failed, saving other details without updating photo.");
        return existingPhotoUrl;
    }

    const {data}=supabase
        .storage
        .from(PHOTO_BUCKET)
        .getPublicUrl(path);

    return data.publicUrl;

}

document.getElementById("editForm").addEventListener("submit",async(e)=>{

    e.preventDefault();
    const submitButton=e.currentTarget.querySelector('button[type="submit"]');
    submitButton.disabled=true;

    const payload={};

    fields.forEach(field=>{
        payload[field]=document.getElementById(field).value;
    });

    if(isNew){

        const {data,error}=await supabase
            .from("residents")
            .insert(payload)
            .select()
            .single();

        if(error||!data){
            alert("Create failed.");
            console.error(error);
            submitButton.disabled=false;
            return;
        }

        const photoUrl=await uploadPhotoIfNeeded(data.id);

        if(photoUrl){
            const {error: photoError}=await supabase.from("residents").update({photo_url:photoUrl}).eq("id",data.id);
            if(photoError){
                console.error(photoError);
                alert("Resident was saved, but the photo could not be linked.");
            }
        }

        alert("Resident added successfully.");
        location.href="resident-view.html?id="+data.id;

    }else{

        const photoUrl=await uploadPhotoIfNeeded(id);
        payload.photo_url=photoUrl;

        const {error}=await supabase
            .from("residents")
            .update(payload)
            .eq("id",id);

        if(error){
            alert("Update failed.");
            console.error(error);
            submitButton.disabled=false;
            return;
        }

        alert("Resident updated successfully.");
        location.href="resident-view.html?id="+id;

    }

});

document.getElementById("cancelBtn").onclick=()=>{
    location.href=isNew?"residents.html":"resident-view.html?id="+id;
};

(async()=>{
    if(!await requireAuthenticated()) return;
    await loadResident();
})();
