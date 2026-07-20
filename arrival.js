document.addEventListener("DOMContentLoaded", () => {
    "use strict";

    const arrival = document.querySelector(".arrival");
    if (!arrival) return;

    const scene = arrival.querySelector(".scene-world");
    const layers = {
        sky: arrival.querySelector(".layer-sky"),
        trees: arrival.querySelector(".layer-trees"),
        background: arrival.querySelector(".layer-background"),
        foreground: arrival.querySelector(".foreground"),
        light: arrival.querySelector(".scene-light"),
        particles: arrival.querySelector(".scene-particles"),
        gateLeft: arrival.querySelector(".gate-left"),
        gateRight: arrival.querySelector(".gate-right")
    };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clamp = value => Math.min(1, Math.max(0, value));
    const ease = value => value < .5
        ? 2 * value * value
        : 1 - Math.pow(-2 * value + 2, 2) / 2;
    let start = 0;
    let travel = 1;
    let queued = false;

    function measure() {
        start = arrival.offsetTop;
        travel = Math.max(1, arrival.offsetHeight - window.innerHeight);
    }

    function render() {
        const progress = clamp((window.scrollY - start) / travel);
        const camera = ease(progress);
        const gateOpen = ease(clamp((progress - .46) / .34));
        const atmosphere = ease(clamp((progress - .18) / .54));

        arrival.classList.toggle("is-in", progress < .28);
        arrival.classList.toggle("entered", progress > .25);
        arrival.classList.toggle("is-complete", progress > .83);
        arrival.style.setProperty("--arrival-progress", progress.toFixed(3));

        if (!reducedMotion) {
            // One virtual camera: all scene elements share this restrained push-in.
            scene.style.transform = `scale(${(1.012 + camera * .038).toFixed(4)})`;

            // Tiny offsets give depth without making individual PNGs drift.
            layers.sky.style.transform = `translate3d(0, ${(-camera * 5).toFixed(2)}px, 0)`;
            layers.trees.style.transform = `translate3d(0, ${(-camera * 10).toFixed(2)}px, 0)`;
            layers.background.style.transform = `translate3d(0, ${(-camera * 16).toFixed(2)}px, 0)`;
            layers.foreground.style.transform = `translate3d(0, ${(camera * 8).toFixed(2)}px, 0)`;

            // Gate transforms are rotation-only. Hinge placement belongs entirely to CSS.
            layers.gateLeft.style.transform = `rotateY(${(-gateOpen * 70).toFixed(2)}deg)`;
            layers.gateRight.style.transform = `rotateY(${(gateOpen * 70).toFixed(2)}deg)`;
            layers.light.style.opacity = (.16 + atmosphere * .58).toFixed(3);
            layers.particles.style.opacity = (ease(clamp((progress - .30) / .34)) * .52).toFixed(3);
        }

        queued = false;
    }

    function requestRender() {
        if (!queued) {
            queued = true;
            window.requestAnimationFrame(render);
        }
    }

    window.addEventListener("scroll", requestRender, { passive: true });
    window.addEventListener("resize", () => {
        measure();
        requestRender();
    }, { passive: true });

    measure();
    render();
});
