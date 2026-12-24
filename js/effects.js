// Motion helpers shared by the page. Styles are in css/transitions.css, which
// also says which effects come from transitions.dev and which were written here.
window.FX = (() => {
  "use strict";

  const root = document.documentElement;
  const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () => motionQuery.matches;

  /* ---------- number pop-in ----------
     pop(element, "12") swaps the digits that changed. Both numbers are lined up
     from the right, so going from 9 to 10 brings the 1 in and swaps the 9. */
  const pop = (el, value) => {
    const next = String(value);
    const prev = el.dataset.value ?? el.textContent.trim();
    if (next === prev && el.dataset.value !== undefined) return;
    el.dataset.value = next;

    const drum = document.createElement("span");
    drum.setAttribute("aria-hidden", "true");
    let changed = 0;
    // digits the shorter number no longer has leave from a slot without width
    [...prev.slice(0, Math.max(0, prev.length - next.length))].reverse().forEach((char, i) => {
      const slot = document.createElement("span");
      slot.className = "t-digit-slot is-leaving";
      slot.style.setProperty("--from-right", i);
      slot.innerHTML = '<span class="t-digit-old"></span>&#8203;';
      slot.firstChild.textContent = char;
      drum.append(slot);
    });
    [...next].forEach((char, i) => {
      const old = prev[prev.length - next.length + i];
      const digit = document.createElement("span");
      digit.className = "t-digit";
      digit.textContent = char;
      if (old === char) {
        digit.dataset.same = "";
        drum.append(digit);
        return;
      }
      const slot = document.createElement("span");
      slot.className = "t-digit-slot";
      slot.dataset.stagger = Math.min(changed++, 2);
      if (old !== undefined) {
        const gone = document.createElement("span");
        gone.className = "t-digit-old";
        gone.textContent = old;
        slot.append(gone);
      }
      slot.append(digit);
      drum.append(slot);
    });

    // screen readers get the number as one piece of text
    const spoken = document.createElement("span");
    spoken.className = "sr-only";
    spoken.textContent = next;

    el.classList.remove("is-animating");
    el.replaceChildren(spoken, drum);
    void el.offsetWidth;
    el.classList.add("is-animating");
  };

  /* ---------- icon swap ---------- */
  const swap = (container, second) => {
    const icon = container.matches(".t-icon-swap") ? container : container.querySelector(".t-icon-swap");
    if (icon) icon.dataset.state = second ? "b" : "a";
  };

  /* ---------- 3D tilt ---------- */
  const TILT = 11; // degrees at the edge of a cover
  document.querySelectorAll(".t-tilt").forEach((wrap) => {
    const card = wrap.querySelector(".t-tilt-card");
    const reset = () => {
      card.classList.remove("is-tilting");
      wrap.classList.remove("is-hover");
      card.style.setProperty("--tilt-rx", "0deg");
      card.style.setProperty("--tilt-ry", "0deg");
    };
    wrap.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || reduced()) return;
      const r = wrap.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      card.classList.add("is-tilting");
      wrap.classList.add("is-hover");
      card.style.setProperty("--tilt-ry", ((x - 0.5) * 2 * TILT).toFixed(2) + "deg");
      card.style.setProperty("--tilt-rx", ((0.5 - y) * 2 * TILT).toFixed(2) + "deg");
      card.style.setProperty("--tilt-gx", (x * 100).toFixed(1) + "%");
      card.style.setProperty("--tilt-gy", (y * 100).toFixed(1) + "%");
    });
    wrap.addEventListener("pointerleave", reset);
    wrap.addEventListener("pointercancel", reset);
  });

  /* ---------- menu morph ---------- */
  document.querySelectorAll(".t-morph").forEach((morph) => {
    const toggle = morph.querySelector(".t-morph-toggle");
    const menu = morph.querySelector(".t-morph-menu");

    const setOpen = (open) => {
      if (open) {
        const width = Math.min(290, innerWidth - 24);
        morph.style.setProperty("--open-w", width + "px");
        morph.style.setProperty("--open-h", menu.offsetHeight + "px");
      }
      morph.dataset.open = String(open);
      toggle.setAttribute("aria-expanded", String(open));
      menu.inert = !open;
    };
    const isOpen = () => morph.dataset.open === "true";

    toggle.addEventListener("click", () => setOpen(!isOpen()));
    menu.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
    document.addEventListener("pointerdown", (e) => { if (isOpen() && !morph.contains(e.target)) setOpen(false); });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !isOpen()) return;
      setOpen(false);
      toggle.focus();
    });
    morph.addEventListener("focusout", (e) => {
      if (isOpen() && e.relatedTarget && !morph.contains(e.relatedTarget)) setOpen(false);
    });
  });

  /* ---------- card stack ----------
     Hovering fans the cards out, picking one springs it to the front. The row of
     buttons underneath does the same job for touch and keyboard. */
  document.querySelectorAll(".stack").forEach((stack) => {
    const cards = [...stack.querySelectorAll(".shot")];
    const figure = stack.closest("figure");
    const tabs = figure.querySelector(".stack-tabs");
    const note = figure.querySelector(".stack-note");
    let order = cards.slice();
    const buttons = [];

    const layout = () => {
      order.forEach((card, i) => {
        card.style.setProperty("--p", i);
        card.toggleAttribute("data-front", i === 0);
      });
      buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(cards[i] === order[0])));
      note.textContent = order[0].dataset.note;
    };
    const show = (card) => { order = [card, ...order.filter((c) => c !== card)]; layout(); };
    const next = () => { order = [...order.slice(1), order[0]]; layout(); };

    cards.forEach((card) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = card.dataset.label;
      b.addEventListener("click", () => show(card));
      tabs.append(b);
      buttons.push(b);
      card.tabIndex = -1;
      card.addEventListener("click", () => (card === order[0] ? next() : show(card)));
    });
    layout();
  });

  /* ---------- organic shimmer ----------
     A band of light with a wavy edge drifts across while something loads, and the
     rim glows as it passes. Drawn at a fraction of the size and scaled up, so the
     softness is free. */
  const organic = (canvas) => {
    const ctx = canvas.getContext("2d");
    const W = 112, H = 64;
    canvas.width = W;
    canvas.height = H;
    const img = ctx.createImageData(W, H);
    let raf = 0, started = 0, lastDraw = 0;

    const draw = (t) => {
      const px = img.data;
      const travel = ((t / 2600) % 1) * 2.5 - 0.55;
      let i = 0;
      for (let y = 0; y < H; y++) {
        const v = y / H;
        for (let x = 0; x < W; x++, i += 4) {
          const u = x / W;
          const wave = 0.075 * Math.sin(v * 6.1 + t * 0.0013)
                     + 0.045 * Math.sin(v * 12.7 - t * 0.0009 + u * 3.3)
                     + 0.03 * Math.sin((u + v) * 9.2 + t * 0.0017);
          const d = u + v * 0.42 + wave - travel;
          const band = Math.exp(-(d * d) / 0.022);
          const wide = Math.exp(-(d * d) / 0.13);
          const edge = Math.min(u, 1 - u, v * 0.57, (1 - v) * 0.57);
          const rim = Math.exp(-edge / 0.028) * (0.12 + 0.88 * wide);
          px[i] = 196 + 59 * band;
          px[i + 1] = 206 + 49 * band;
          px[i + 2] = 255;
          px[i + 3] = 255 * Math.min(0.62, band * 0.26 + rim * 0.55);
        }
      }
      ctx.putImageData(img, 0, 0);
    };
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      if (now - lastDraw < 30) return;
      lastDraw = now;
      draw(now - started);
    };
    return {
      start() {
        canvas.classList.add("is-on");
        if (reduced()) { draw(1300); return; }
        if (raf) return;
        started = performance.now();
        raf = requestAnimationFrame(tick);
      },
      stop() {
        canvas.classList.remove("is-on");
        setTimeout(() => { cancelAnimationFrame(raf); raf = 0; }, 450);
      },
    };
  };

  /* ---------- scroll reveal ---------- */
  document.querySelectorAll(".releases li").forEach((li, i) => li.style.setProperty("--n", i));
  const seen = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("in");
      seen.unobserve(entry.target);
    });
  }, { threshold: 0.25 });
  document.querySelectorAll(".reveal").forEach((el) => seen.observe(el));

  /* ---------- theme ---------- */
  const themeButton = document.querySelector(".theme-toggle");
  const syncTheme = () => {
    const dark = root.dataset.theme === "dark";
    themeButton.setAttribute("aria-pressed", String(dark));
    swap(themeButton, dark);
  };
  themeButton.addEventListener("click", () => {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("theme", root.dataset.theme); } catch { /* storage is off */ }
    syncTheme();
    document.dispatchEvent(new Event("themechange"));
  });
  syncTheme();

  /* ---------- run something shortly before it scrolls into view ---------- */
  const near = (el, fn, margin = "700px") => {
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      fn();
    }, { rootMargin: margin });
    io.observe(el);
  };

  const loadScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("Could not load " + src));
    document.head.append(s);
  });

  return { pop, swap, organic, near, loadScript, reduced };
})();
