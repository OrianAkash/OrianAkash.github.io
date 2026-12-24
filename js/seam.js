// The live resize demo. js/seam-carver.js is the C++ from
// github.com/PotatoElijahhh/Algo-Assignment2 compiled to WebAssembly (the wrapper is
// wasm/seam_web.cpp). It finds every seam once and records, for each pixel, the step at
// which it goes. After that, any width is only a lookup, which is what this file does.
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const stage = $("seam-stage");
  if (!stage) return;
  const canvas = $("seam-canvas"), slider = $("seam-width"), status = $("seam-status");
  const ctx = canvas.getContext("2d");
  const modes = [...document.querySelectorAll("#seam-carving [data-mode]")];
  const WIDTH = 450, HEIGHT = 253, MIN = 230;

  let mode = "carve";
  let picture = null;   // the original pixels, RGBA
  let order = null;     // the step at which each pixel is removed, 0 = never
  let original = null;  // the picture as a canvas, for the squashed version

  const draw = () => {
    const width = Number(slider.value);
    const removed = WIDTH - width;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    if (mode === "squash") {
      ctx.drawImage(original, 0, 0, width, HEIGHT);
    } else if (mode === "seams") {
      const out = new ImageData(new Uint8ClampedArray(picture), WIDTH, HEIGHT);
      for (let i = 0; i < order.length; i++) {
        if (order[i] === 0 || order[i] > removed) continue;
        out.data[i * 4] = 255;
        out.data[i * 4 + 1] = 92;
        out.data[i * 4 + 2] = 70;
      }
      ctx.putImageData(out, 0, 0);
    } else {
      // keep a pixel if it is never removed, or only at a later step
      const out = ctx.createImageData(width, HEIGHT);
      const from = new Uint32Array(picture.buffer), to = new Uint32Array(out.data.buffer);
      for (let i = 0, j = 0; i < order.length; i++) if (order[i] === 0 || order[i] > removed) to[j++] = from[i];
      ctx.putImageData(out, 0, 0);
    }
    status.textContent = removed === 0
      ? "450 pixels wide, nothing removed"
      : mode === "seams" ? `${removed} seams to remove for ${width} pixels`
      : mode === "squash" ? `${width} pixels wide, squashed`
      : `${width} pixels wide, ${removed} seams removed`;
    slider.setAttribute("aria-valuetext", status.textContent);
  };

  /* ---------- moving the edge ---------- */
  let glide = 0;
  const glideTo = (target, ms) => {
    cancelAnimationFrame(glide);
    const from = Number(slider.value), start = performance.now();
    if (FX.reduced()) { slider.value = target; draw(); return; }
    const step = (now) => {
      const t = Math.min(1, (now - start) / ms);
      slider.value = Math.round(from + (target - from) * (1 - (1 - t) ** 3));
      draw();
      if (t < 1) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  };

  const ready = (steps) => {
    order = steps;
    slider.disabled = false;
    modes.forEach((b) => { b.disabled = false; });
    draw();
    stage.classList.add("is-ready");

    slider.addEventListener("input", () => { cancelAnimationFrame(glide); draw(); });
    modes.forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.mode;
      modes.forEach((m) => m.setAttribute("aria-pressed", String(m === b)));
      draw();
      // at full width all three look the same, so make room for a difference
      if (Number(slider.value) > 420) glideTo(320, 700);
    }));

    // show once what the handle does
    if (FX.reduced()) return;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      if (Number(slider.value) === WIDTH) glideTo(330, 1500);
    }, { threshold: 0.75 });
    io.observe(stage);
  };

  /* ---------- finding the seams ---------- */
  const progress = (done, total) => {
    const text = `Finding seams ${Math.round(done / total * 100)}%`;
    let shimmer = status.querySelector(".t-shimmer");
    if (!shimmer) {
      shimmer = document.createElement("span");
      shimmer.className = "t-shimmer";
      status.replaceChildren(shimmer);
    }
    shimmer.textContent = shimmer.dataset.text = text;
  };

  const inWorker = (rgb) => new Promise((resolve, reject) => {
    const worker = new Worker("js/seam-worker.js"); // throws on file://
    worker.onmessage = ({ data }) => {
      if (data.total) { progress(data.done, data.total); return; }
      worker.terminate();
      if (data.order) resolve(data.order); else reject(new Error(data.error));
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || "The worker did not start")); };
    worker.postMessage({ width: WIDTH, height: HEIGHT, rgb, min: MIN });
  });

  const onPage = async (rgb) => {
    await FX.loadScript("js/seam-carver.js");
    const seam = await createSeam({ onProgress() {} });
    await new Promise((r) => setTimeout(r, 60)); // let the loading state paint first
    seam.HEAPU8.set(rgb, seam._seam_image(WIDTH, HEIGHT));
    const at = seam._seam_order(MIN) >> 2;
    return seam.HEAP32.slice(at, at + WIDTH * HEIGHT);
  };

  modes.forEach((b) => { b.disabled = true; });
  FX.near(stage, async () => {
    const light = FX.organic(stage.querySelector(".t-organic"));
    light.start();
    progress(0, 1);
    try {
      // the picture comes as data, because a page opened from disk may not read image files
      await FX.loadScript("js/seam-data.js");
      const img = new Image();
      img.src = window.SEAM_IMAGE;
      await img.decode();
      original = document.createElement("canvas");
      original.width = WIDTH;
      original.height = HEIGHT;
      const octx = original.getContext("2d");
      octx.drawImage(img, 0, 0);
      picture = octx.getImageData(0, 0, WIDTH, HEIGHT).data;

      const rgb = new Uint8Array(WIDTH * HEIGHT * 3);
      for (let i = 0, j = 0; i < picture.length; i += 4) {
        rgb[j++] = picture[i];
        rgb[j++] = picture[i + 1];
        rgb[j++] = picture[i + 2];
      }
      ready(await inWorker(rgb).catch(() => onPage(rgb)));
    } catch (error) {
      console.error(error);
      status.textContent = "The live demo needs WebAssembly, and this browser didn’t start it.";
    }
    light.stop();
  });
})();
