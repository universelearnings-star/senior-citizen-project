/* =========================================================
   VANPRASTH — Interaction Layer
   ========================================================= */
(function () {
    "use strict";

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* ---------- NAV: scrolled state + mobile menu ---------- */
    const nav = document.getElementById("nav");
    const burger = document.getElementById("navBurger");
    const mobileMenu = document.getElementById("mobileMenu");

    function onScrollNav() {
        if (window.scrollY > 40) {
            nav.classList.add("is-scrolled");
        } else {
            nav.classList.remove("is-scrolled");
        }
    }
    window.addEventListener("scroll", onScrollNav, { passive: true });
    onScrollNav();

    burger.addEventListener("click", () => {
        const isOpen = mobileMenu.classList.toggle("is-open");
        burger.setAttribute("aria-expanded", String(isOpen));
    });
    mobileMenu.querySelectorAll("a").forEach((a) =>
        a.addEventListener("click", () => {
            mobileMenu.classList.remove("is-open");
            burger.setAttribute("aria-expanded", "false");
        })
    );

    /* ---------- HERO entrance ---------- */
    window.requestAnimationFrame(() => {
        document.querySelectorAll(".hero .fade-up").forEach((el) => {
            el.classList.add("is-in");
        });
    });

    /* ---------- SCROLL REVEAL (IntersectionObserver) ---------- */
    const revealTargets = document.querySelectorAll(
        ".reveal, .reveal-left, .reveal-right, .why-card, .wellness-card, .gallery__item, .testimonial-card"
    );

    const revealObserver = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("is-in");
                    revealObserver.unobserve(entry.target);
                }
            });
        },
        { threshold: 0.15, rootMargin: "0px 0px -60px 0px" }
    );
    revealTargets.forEach((el) => revealObserver.observe(el));

    /* ---------- SCROLL INDICATOR CLICK ---------- */
    const scrollIndicator = document.getElementById("scrollIndicator");
    scrollIndicator.addEventListener("click", () => {
        const about = document.getElementById("about");
        about.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
    });

    /* ---------- FLOATING LEAVES (hero ambient motion) ---------- */
    const leavesContainer = document.getElementById("heroLeaves");
    if (!prefersReducedMotion) {
        const LEAF_COUNT = 10;
        for (let i = 0; i < LEAF_COUNT; i++) {
            const leaf = document.createElement("span");
            leaf.className = "leaf";
            leaf.textContent = "🌿";
            leaf.style.left = Math.random() * 100 + "%";
            leaf.style.fontSize = 0.7 + Math.random() * 0.9 + "rem";
            leaf.style.animationDuration = 14 + Math.random() * 12 + "s";
            leaf.style.animationDelay = -(Math.random() * 20) + "s";
            leavesContainer.appendChild(leaf);
        }
    }

    /* ---------- SIGNATURE ELEMENT: Day Arc scroll progress ----------
       The sun travels along an arc from dawn to dusk as the visitor
       scrolls through the page — a quiet metaphor for a day, and a life,
       lived at its own unhurried pace.
    ------------------------------------------------------------------- */
    const dayArc = document.querySelector(".day-arc");
    const arcPath = document.getElementById("arcPath");
    const sunDot = document.getElementById("sunDot");
    const pathLength = arcPath ? arcPath.getTotalLength() : 0;

    function updateDayArc() {
        const scrollTop = window.scrollY;
        const docHeight = document.documentElement.scrollHeight - window.innerHeight;
        const progress = docHeight > 0 ? Math.min(Math.max(scrollTop / docHeight, 0), 1) : 0;

        if (scrollTop > window.innerHeight * 0.6) {
            dayArc.classList.add("is-visible");
        } else {
            dayArc.classList.remove("is-visible");
        }

        if (pathLength) {
            const point = arcPath.getPointAtLength(pathLength * progress);
            sunDot.setAttribute("cx", point.x.toFixed(2));
            sunDot.setAttribute("cy", point.y.toFixed(2));
        }
    }
    window.addEventListener("scroll", updateDayArc, { passive: true });
    window.addEventListener("resize", updateDayArc);
    updateDayArc();

    /* ---------- ACCORDION (FAQ) ---------- */
    const triggers = document.querySelectorAll(".accordion__trigger");
    triggers.forEach((trigger) => {
        const panel = trigger.nextElementSibling;

        trigger.addEventListener("click", () => {
            const isOpen = trigger.getAttribute("aria-expanded") === "true";

            // Close all others (single-open accordion)
            triggers.forEach((t) => {
                if (t !== trigger) {
                    t.setAttribute("aria-expanded", "false");
                    t.nextElementSibling.style.maxHeight = null;
                }
            });

            if (isOpen) {
                trigger.setAttribute("aria-expanded", "false");
                panel.style.maxHeight = null;
            } else {
                trigger.setAttribute("aria-expanded", "true");
                panel.style.maxHeight = panel.scrollHeight + "px";
            }
        });
    });

    /* ---------- CONTACT FORM (front-end only) ---------- */
    const contactForm = document.getElementById("contactForm");
    const formNote = document.getElementById("formNote");

    contactForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const name = contactForm.name.value.trim();
        formNote.textContent = name
            ? `Thank you, ${name}. Our team will reach out within one business day.`
            : "Thank you. Our team will reach out within one business day.";
        contactForm.reset();
    });

    /* ---------- LAZY LOAD (for any future <img data-src>) ---------- */
    const lazyImages = document.querySelectorAll("img[data-src]");
    if (lazyImages.length) {
        const imgObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    const img = entry.target;
                    img.src = img.dataset.src;
                    img.removeAttribute("data-src");
                    imgObserver.unobserve(img);
                }
            });
        });
        lazyImages.forEach((img) => imgObserver.observe(img));
    }
})();


/* ===========================
new arrival section 
=================================*/
(function () {
    'use strict';
    const $ = (selector, context = document) => context.querySelector(selector);
    const $$ = (selector, context = document) => [...context.querySelectorAll(selector)];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const header = $('[data-header]');
    const menuButton = $('[data-menu-button]');
    const menu = $('[data-menu]');
    let ticking = false;

    $('[data-year]').textContent = new Date().getFullYear();
    const revealObserver = new IntersectionObserver((entries) => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); revealObserver.unobserve(entry.target); } }), { threshold: .12 });
    $$('.reveal').forEach(item => revealObserver.observe(item));

    menuButton.addEventListener('click', () => {
        const open = menuButton.getAttribute('aria-expanded') === 'true';
        menuButton.setAttribute('aria-expanded', String(!open)); menu.classList.toggle('is-open', !open); document.body.classList.toggle('menu-open', !open);
    });
    $$('a', menu).forEach(link => link.addEventListener('click', () => { menuButton.setAttribute('aria-expanded', 'false'); menu.classList.remove('is-open'); document.body.classList.remove('menu-open'); }));

    const arrival = $('[data-arrival]');
    const arrivalLayers = arrival ? {
        sky: $('.arrival-sky', arrival), mountains: $('.arrival-hills', arrival), trees: $('.forest-back', arrival),
        architecture: $('.arrival-estate', arrival), foreground: $('.forest-front', arrival), ground: $('.arrival-ground', arrival),
        sunlight: $('.arrival-light', arrival), particles: $('.arrival-dust', arrival), copy: $('.arrival-copy', arrival),
        progress: $('.arrival-progress span', arrival), gates: $$('.gate', arrival)
    } : null;
    let arrivalStart = 0;
    let arrivalTravel = 1;
    const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
    const easeInOut = value => value < .5 ? 2 * value * value : 1 - Math.pow(-2 * value + 2, 2) / 2;
    const measureArrival = () => {
        if (!arrival) return;
        arrivalStart = arrival.offsetTop;
        arrivalTravel = Math.max(1, arrival.offsetHeight - window.innerHeight);
    };
    const heroMedia = $('.hero-media');
    function updateScroll() {
        const y = window.scrollY;
        header.classList.toggle('is-fixed', y > 60);
        if (!reducedMotion && heroMedia) heroMedia.style.transform = `translate3d(0,${Math.min(y * .12, 80)}px,0)`;
        if (arrivalLayers) {
            const p = clamp((y - arrivalStart) / arrivalTravel);
            const camera = easeInOut(p);
            const gateOpen = easeInOut(clamp((p - .52) / .24));
            const atmosphere = easeInOut(clamp((p - .24) / .34));
            const exit = easeInOut(clamp((p - .93) / .07));
            if (!reducedMotion) {
                // Deliberate depth: each layer moves subtly within one fixed composition.
                arrivalLayers.sky.style.transform = `scale(${1.02 + camera * .02}) translate3d(0,${camera * -2}%,0)`;
                arrivalLayers.mountains.style.transform = `scale(${1.05 + camera * .025}) translate3d(0,${camera * -5}%,0)`;
                arrivalLayers.trees.style.transform = `scale(${1.1 + camera * .055}) translate3d(0,${camera * -10}%,0)`;
                arrivalLayers.architecture.style.transform = `scale(${1.15 + camera * .085}) translate3d(0,${camera * -15}%,0)`;
                arrivalLayers.foreground.style.transform = `scale(${1.15 + camera * .1}) translate3d(0,${camera * 25}%,0)`;
                arrivalLayers.ground.style.transform = `perspective(300px) rotateX(51deg) scale(${1.1 + camera * .06}) translate3d(0,${camera * 18}%,0)`;
                // The gates never translate or scale: their only motion is rotation at the hinges.
                arrivalLayers.gates[0].style.transform = `rotateY(${-gateOpen * 76}deg)`;
                arrivalLayers.gates[1].style.transform = `rotateY(${gateOpen * 76}deg)`;
                arrivalLayers.sunlight.style.opacity = String(atmosphere * .82);
                arrivalLayers.particles.style.opacity = String(easeInOut(clamp((p - .36) / .3)) * .7);
            }
            arrival.style.setProperty('--arrival-exit', exit.toFixed(3));
            arrivalLayers.progress.style.transform = `scaleX(${p})`;
            arrivalLayers.copy.classList.toggle('is-in', p > .1 && p < .94);
            arrivalLayers.copy.classList.toggle('is-quote', p > .77 && p < .94);
        }
        ticking = false;
    }
    window.addEventListener('scroll', () => { if (!ticking) { requestAnimationFrame(updateScroll); ticking = true; } }, { passive: true });
    window.addEventListener('resize', () => { measureArrival(); updateScroll(); }, { passive: true });
    measureArrival();
    updateScroll();
    const form = $('[data-contact-form]');
    form.addEventListener('submit', event => { event.preventDefault(); const message = $('.form-message', form); if (!form.checkValidity()) { form.reportValidity(); return; } message.textContent = 'Thank you. Our resident experience team will be in touch shortly.'; form.reset(); });
}());
