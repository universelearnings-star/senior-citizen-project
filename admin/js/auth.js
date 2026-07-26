/* ==========================================================
   VANPRASTH CRM
   Authentication
========================================================== */

import { supabase } from "./supabase.js";

/* ==========================================================
   ELEMENTS
========================================================== */

const form =
    document.getElementById("loginForm");

const emailInput =
    document.getElementById("email");

const passwordInput =
    document.getElementById("password");

const loginButton =
    document.getElementById("loginButton");

const loginMessage =
    document.getElementById("loginMessage");

/* ==========================================================
   HELPERS
========================================================== */

function showMessage(message, error = true) {

    loginMessage.textContent = message;

    loginMessage.style.color =
        error
            ? "#ff6868"
            : "#67d38b";

}

function setLoading(state) {

    loginButton.disabled = state;

    loginButton.textContent =
        state
            ? "Signing In..."
            : "Sign In";

}

/* ==========================================================
   CHECK EXISTING SESSION
========================================================== */

async function checkSession() {

    const { data, error } =
        await supabase.auth.getSession();

    if (!error && data.session) {

        window.location.href =
            "index.html";

    }

}

checkSession();

/* ==========================================================
   LOGIN
========================================================== */

form.addEventListener(
    "submit",
    async (event) => {

        event.preventDefault();

        showMessage("", false);

        const email =
            emailInput.value.trim();

        const password =
            passwordInput.value;

        if (!email || !password) {

            showMessage(
                "Please fill all fields."
            );

            return;

        }

        setLoading(true);

        try {

            const { error } =
                await supabase.auth.signInWithPassword({

                    email,

                    password

                });

            if (error) {

                showMessage(error.message);

                setLoading(false);

                return;

            }

            showMessage(
                "Login Successful.",
                false
            );

            setTimeout(() => {

                window.location.href =
                    "index.html";

            }, 600);

        }

        catch (err) {

            console.error(err);

            showMessage(
                "Unexpected Error."
            );

        }

        finally {

            setLoading(false);

        }

    }
);

/* ==========================================================
   SESSION LISTENER
========================================================== */

const { data: authListener } = supabase.auth.onAuthStateChange(

    (event, session) => {

        if (
            event === "SIGNED_IN" &&
            session
        ) {

            window.location.href =
                "index.html";

        }

    }

);

window.addEventListener("pagehide", () => authListener.subscription.unsubscribe(), { once: true });
