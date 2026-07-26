/* =========================================================
   VANPRASTH — Donation Form (Supabase)
   ---------------------------------------------------------
   Connects the donation form (#donationForm) to the
   "donations" table in Supabase. No payment gateway is used
   yet — this only records the donor's intent/details.
   ========================================================= */

import { supabase } from "./supabase.js";

(function () {
    "use strict";

    const form = document.getElementById("donationForm");
    if (!form) return;

    const noteEl = document.getElementById("donationFormNote");
    const submitBtn = form.querySelector('button[type="submit"]');
    const defaultLabel = submitBtn ? submitBtn.textContent : "Submit Donation";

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

        const donorName = getField("donorName");
        const email = getField("donorEmail");
        const phone = getField("donorPhone");
        const amountRaw = getField("donationAmount");
        const message = getField("donationMessage");
        const method = getField("donationMethod");

        // --- Required field validation ---
        if (!donorName || !email || !amountRaw) {
            showNote("Please fill in your name, email and donation amount.", true);
            return;
        }
        if (!isValidEmail(email)) {
            showNote("Please enter a valid email address.", true);
            return;
        }
        const amount = Number(amountRaw);
        if (!Number.isFinite(amount) || amount <= 0) {
            showNote("Please enter a valid donation amount.", true);
            return;
        }

        const payload = {
            donor_name: donorName,
            email,
            phone: phone || null,
            amount,
            message: message || null,
            preferred_method: method || null,
        };

        setSubmitting(true);
        showNote("", false);

        try {
            const { error } = await supabase.from("donations").insert([payload]);

            if (error) {
                if (error.code === "23505") {
                    showNote("It looks like this donation was already submitted.", true);
                } else {
                    console.error("Donation insert failed:", error.message);
                    showNote("We couldn't record your donation. Please try again.", true);
                }
                return;
            }

            showNote(
                `Thank you, ${donorName}. Your generosity means the world to our community.`,
                false
            );
            form.reset();
        } catch (err) {
            console.error("Donation network error:", err);
            showNote("Network error — please check your connection and try again.", true);
        } finally {
            setSubmitting(false);
        }
    });
}());
