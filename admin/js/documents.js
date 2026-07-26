import { DOCUMENTS_BUCKET, requireAuthenticated, supabase } from "./supabase.js";

/* ==========================================================
   VANPRASTH CRM - DOCUMENTS MODULE
   Requires supabase.js to be loaded first (exposes `supabase`
   client and DOCUMENTS_BUCKET).

   Expected Supabase schema:

   table: documents
     id           uuid, primary key, default gen_random_uuid()
     resident_id  uuid, references residents(id)
     category     text   -- 'aadhaar' | 'medical' | 'photo' | 'pdf'
     file_name    text
     file_path    text   -- path inside the storage bucket
     file_size    int8   -- bytes
     uploaded_at  timestamptz, default now()

   storage bucket: resident-documents (private)
     path convention: {resident_id}/{category}/{timestamp}_{file_name}
========================================================== */

const state = {
  category: "all",
  search: "",
  residentId: "",
  page: 1,
  pageSize: 10,
};

const CATEGORY_LABELS = {
  aadhaar: "Aadhaar",
  medical: "Medical Reports",
  photo: "Photos",
  pdf: "PDF",
};

const CATEGORY_ICONS = {
  aadhaar: "🪪",
  medical: "🩺",
  photo: "🖼️",
  pdf: "📄",
};

let residentsCache = [];
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_DOCUMENT_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

document.addEventListener("DOMContentLoaded", async () => {
    if (!await requireAuthenticated()) return;
  await loadResidents();
  await refreshStats();
  await loadDocuments();
  bindEvents();
});

/* ---------- Residents (for dropdowns) ---------- */

async function loadResidents() {
  const { data, error } = await supabase
    .from("residents")
    .select("id, full_name")
    .order("full_name", { ascending: true });

  if (error) {
    console.error("Failed to load residents:", error);
    return;
  }

  residentsCache = data || [];

  const filterSelect = document.getElementById("residentFilter");
  const uploadSelect = document.getElementById("uploadResident");

  residentsCache.forEach((r) => {
    const opt1 = document.createElement("option");
    opt1.value = r.id;
    opt1.textContent = r.full_name;
    filterSelect.appendChild(opt1);

    const opt2 = document.createElement("option");
    opt2.value = r.id;
    opt2.textContent = r.full_name;
    uploadSelect.appendChild(opt2);
  });
}

function residentName(id) {
  const r = residentsCache.find((r) => r.id === id);
  return r ? r.full_name : "Unknown";
}

/* ---------- Stats ---------- */

async function refreshStats() {
  const { count: total } = await supabase
    .from("documents")
    .select("*", { count: "exact", head: true });

  const { count: aadhaar } = await supabase
    .from("documents")
    .select("*", { count: "exact", head: true })
    .eq("category", "aadhaar");

  const { count: medical } = await supabase
    .from("documents")
    .select("*", { count: "exact", head: true })
    .eq("category", "medical");

  const { count: photos } = await supabase
    .from("documents")
    .select("*", { count: "exact", head: true })
    .eq("category", "photo");

  document.getElementById("statTotal").textContent = total ?? 0;
  document.getElementById("statAadhaar").textContent = aadhaar ?? 0;
  document.getElementById("statMedical").textContent = medical ?? 0;
  document.getElementById("statPhotos").textContent = photos ?? 0;
}

/* ---------- Load + render documents ---------- */

async function loadDocuments() {
  const from = (state.page - 1) * state.pageSize;
  const to = from + state.pageSize - 1;

  let query = supabase
    .from("documents")
    .select("*, residents(full_name)", { count: "exact" })
    .order("uploaded_at", { ascending: false })
    .range(from, to);

  if (state.category !== "all") {
    query = query.eq("category", state.category);
  }
  if (state.residentId) {
    query = query.eq("resident_id", state.residentId);
  }
  if (state.search) {
    query = query.ilike("file_name", `%${state.search}%`);
  }

  const { data, error, count } = await query;

  if (error) {
    console.error("Failed to load documents:", error);
    return;
  }

  renderTable(data || []);
  renderPagination(count || 0);
}

function renderTable(rows) {
  const tbody = document.getElementById("docsTableBody");
  const emptyState = document.getElementById("emptyState");
  tbody.innerHTML = "";

  if (rows.length === 0) {
    emptyState.style.display = "block";
    return;
  }
  emptyState.style.display = "none";

  rows.forEach((doc) => {
    const tr = document.createElement("tr");

    const residentLabel = doc.residents?.full_name || residentName(doc.resident_id);
    const sizeLabel = doc.file_size ? formatBytes(doc.file_size) : "";
    const uploadedLabel = doc.uploaded_at
      ? new Date(doc.uploaded_at).toLocaleDateString()
      : "";

    tr.innerHTML = `
      <td>
        <div class="doc-file">
          <div class="doc-icon">${CATEGORY_ICONS[doc.category] || "📎"}</div>
          <div class="doc-name">
            <span>${escapeHtml(doc.file_name)}</span>
            <span class="size">${sizeLabel}</span>
          </div>
        </div>
      </td>
      <td>${escapeHtml(residentLabel)}</td>
      <td><span class="doc-badge">${escapeHtml(CATEGORY_LABELS[doc.category] || doc.category)}</span></td>
      <td>${uploadedLabel}</td>
      <td>
        <div class="row-actions">
          <button data-action="download" data-id="${doc.id}">Download</button>
          <button data-action="delete" data-id="${doc.id}">Delete</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll('button[data-action="download"]').forEach((btn) => {
    btn.addEventListener("click", () => downloadDocument(btn.dataset.id));
  });
  tbody.querySelectorAll('button[data-action="delete"]').forEach((btn) => {
    btn.addEventListener("click", () => deleteDocument(btn.dataset.id));
  });
}

function renderPagination(totalCount) {
  const totalPages = Math.max(1, Math.ceil(totalCount / state.pageSize));
  document.getElementById("pageInfo").textContent = `Page ${state.page} of ${totalPages}`;
  document.getElementById("prevPageBtn").disabled = state.page <= 1;
  document.getElementById("nextPageBtn").disabled = state.page >= totalPages;
}

/* ---------- Upload ---------- */

let selectedFile = null;

function bindEvents() {
  document.getElementById("categoryTabs").addEventListener("click", (e) => {
    if (e.target.tagName !== "BUTTON") return;
    document
      .querySelectorAll("#categoryTabs button")
      .forEach((b) => b.classList.remove("active"));
    e.target.classList.add("active");
    state.category = e.target.dataset.category;
    state.page = 1;
    loadDocuments();
  });

  let searchTimeout;
  document.getElementById("searchInput").addEventListener("input", (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      state.search = e.target.value.trim();
      state.page = 1;
      loadDocuments();
    }, 300);
  });

  document.getElementById("residentFilter").addEventListener("change", (e) => {
    state.residentId = e.target.value;
    state.page = 1;
    loadDocuments();
  });

  document.getElementById("clearFiltersBtn").addEventListener("click", () => {
    state.search = "";
    state.residentId = "";
    state.category = "all";
    state.page = 1;
    document.getElementById("searchInput").value = "";
    document.getElementById("residentFilter").value = "";
    document
      .querySelectorAll("#categoryTabs button")
      .forEach((b) => b.classList.remove("active"));
    document.querySelector('#categoryTabs button[data-category="all"]').classList.add("active");
    loadDocuments();
  });

  document.getElementById("prevPageBtn").addEventListener("click", () => {
    if (state.page > 1) {
      state.page -= 1;
      loadDocuments();
    }
  });

  document.getElementById("nextPageBtn").addEventListener("click", () => {
    state.page += 1;
    loadDocuments();
  });

  const modal = document.getElementById("uploadModal");
  document.getElementById("openUploadBtn").addEventListener("click", () => {
    modal.classList.remove("hidden");
  });
  document.getElementById("cancelUploadBtn").addEventListener("click", closeUploadModal);

  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const dropzoneLabel = document.getElementById("dropzoneLabel");

  dropzone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    selectedFile = fileInput.files[0] || null;
    dropzoneLabel.textContent = selectedFile
      ? selectedFile.name
      : "Click to choose a file or drag it here";
  });
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    selectedFile = e.dataTransfer.files[0] || null;
    dropzoneLabel.textContent = selectedFile
      ? selectedFile.name
      : "Click to choose a file or drag it here";
  });

  document.getElementById("confirmUploadBtn").addEventListener("click", uploadDocument);
}

function closeUploadModal() {
  document.getElementById("uploadModal").classList.add("hidden");
  selectedFile = null;
  document.getElementById("fileInput").value = "";
  document.getElementById("dropzoneLabel").textContent = "Click to choose a file or drag it here";
  const progressBar = document.getElementById("progressBar");
  progressBar.classList.remove("active");
  document.getElementById("progressBarFill").style.width = "0%";
}

async function uploadDocument() {
  const residentId = document.getElementById("uploadResident").value;
  const category = document.getElementById("uploadCategory").value;

  if (!residentId) {
    alert("Please select a resident.");
    return;
  }
  if (!selectedFile) {
    alert("Please choose a file to upload.");
    return;
  }
  if (!ALLOWED_DOCUMENT_TYPES.has(selectedFile.type) || selectedFile.size > MAX_DOCUMENT_BYTES) {
    alert("Upload a PDF, JPG, PNG, or WEBP file no larger than 10 MB.");
    return;
  }

  const progressBar = document.getElementById("progressBar");
  const progressBarFill = document.getElementById("progressBarFill");
  const uploadButton = document.getElementById("confirmUploadBtn");
  uploadButton.disabled = true;
  progressBar.classList.add("active");
  progressBarFill.style.width = "40%";

  const timestamp = Date.now();
  const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `${residentId}/${category}/${timestamp}_${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(storagePath, selectedFile, { upsert: false });

  if (uploadError) {
    console.error("Upload failed:", uploadError);
    alert("Upload failed: " + uploadError.message);
    progressBar.classList.remove("active");
    uploadButton.disabled = false;
    return;
  }

  progressBarFill.style.width = "80%";

  const { error: insertError } = await supabase.from("documents").insert({
    resident_id: residentId,
    category,
    file_name: selectedFile.name,
    file_path: storagePath,
    file_size: selectedFile.size,
  });

  progressBarFill.style.width = "100%";

  if (insertError) {
    console.error("Failed to save document record:", insertError);
    await supabase.storage.from(DOCUMENTS_BUCKET).remove([storagePath]);
    alert("File uploaded but saving its record failed: " + insertError.message);
    progressBar.classList.remove("active");
    uploadButton.disabled = false;
    return;
  }

  setTimeout(async () => {
    closeUploadModal();
    uploadButton.disabled = false;
    await refreshStats();
    await loadDocuments();
  }, 300);
}

/* ---------- Download / Delete ---------- */

async function downloadDocument(id) {
  const { data: doc, error } = await supabase
    .from("documents")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !doc) {
    console.error("Could not find document:", error);
    return;
  }

  const { data, error: urlError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(doc.file_path, 60);

  if (urlError || !data) {
    console.error("Could not create signed URL:", urlError);
    alert("Could not generate a download link for this file.");
    return;
  }

  window.open(data.signedUrl, "_blank");
}

async function deleteDocument(id) {
  if (!confirm("Delete this document? This cannot be undone.")) return;

  const { data: doc, error: fetchError } = await supabase
    .from("documents")
    .select("*")
    .eq("id", id)
    .single();

  if (fetchError || !doc) {
    console.error("Could not find document:", fetchError);
    return;
  }

  const { error: storageError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .remove([doc.file_path]);

  if (storageError) {
    console.error("Failed to delete file from storage:", storageError);
  }

  const { error: deleteError } = await supabase.from("documents").delete().eq("id", id);

  if (deleteError) {
    console.error("Failed to delete document record:", deleteError);
    alert("Failed to delete document: " + deleteError.message);
    return;
  }

  await refreshStats();
  await loadDocuments();
}

/* ---------- Helpers ---------- */

function formatBytes(bytes) {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let val = bytes;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i += 1;
  }
  return `${val.toFixed(val >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}
