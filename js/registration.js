/* =========================================================
   VANPRASTH — Registration Form (Supabase)
   ---------------------------------------------------------
   Connects the existing "Request a Visit" contact form
   (#contactForm) to the "registrations" table in Supabase.

   Note: the current markup only collects name / email /
   phone / message. Age and Gender fields are supported below
   and will be picked up automatically if they are ever added
   to the form (ids: "age", "gender") — no code changes needed.
   ========================================================= */

import { supabase } from "./supabase.js";

(function () {
    "use strict";

    const form = document.getElementById("contactForm");
    if (!form) return;

    const noteEl = document.getElementById("formNote");
    const submitBtn = form.querySelector('button[type="submit"]');
    const defaultLabel = submitBtn ? submitBtn.textContent : "Request a Visit";

    /* ---------- helpers ---------- */

    function getField(name) {
        const el = form.elements.namedItem(name);
        return el ? el.value.trim() : "";
    }

    function showNote(message, isError) {
        if (!noteEl) return;
        noteEl.textContent = message;
        noteEl.classList.toggle("is-error", Boolean(isError));
    }

    function setSubmitting(isSubmitting) {
        if (!submitBtn) return;
        submitBtn.disabled = isSubmitting;
        submitBtn.textContent = isSubmitting ? "Submitting…" : defaultLabel;
    }

    function isValidEmail(value) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    }

    /* ---------- submit handler ---------- */

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const fullName = getField("name");
        const email = getField("email");
        const phone = getField("phone");
        const message = getField("message");
        // Optional fields — only present if the form is extended later.
        const age = getField("age");
        const gender = getField("gender");

        // --- Required field validation ---
        if (!fullName || !email) {
            showNote("Please fill in your name and email address.", true);
            return;
        }
        if (!isValidEmail(email)) {
            showNote("Please enter a valid email address.", true);
            return;
        }

        // Build the row, only including optional fields when present.
        const payload = {
            full_name: fullName,
            email,
            phone: phone || null,
            message: message || null,
        };
        if (age) payload.age = Number(age) || null;
        if (gender) payload.gender = gender;

        setSubmitting(true);
        showNote("", false);

        try {
            const { error } = await supabase.from("registrations").insert([payload]);

            if (error) {
                if (error.code === "23505") {
                    showNote("This email address has already been registered.", true);
                } else {
                    console.error("Registration insert failed:", error.message);
                    showNote("We couldn't submit your request. Please try again.", true);
                }
                return;
            }

            showNote(
                fullName
                    ? `Thank you, ${fullName}. Our team will reach out within one business day.`
                    : "Thank you. Our team will reach out within one business day.",
                false
            );
            form.reset();
        } catch (err) {
            console.error("Registration network error:", err);
            showNote("Network error — please check your connection and try again.", true);
        } finally {
            setSubmitting(false);
        }
    });
}());
