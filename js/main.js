// Page behaviour: header, project library, videos, the heat demo, copy buttons,
// and the live release data for Salad Launcher.
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const onWeb = location.protocol.startsWith("http");

  /* ---------- header ---------- */
  const header = document.querySelector(".site-header");
  const onScroll = () => header.classList.toggle("is-scrolled", scrollY > innerHeight * 0.6);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- library: filter ---------- */
  const covers = [...document.querySelectorAll(".cover")];
  const filters = [...document.querySelectorAll(".filter button")];
  const count = $("work-count");
  $("work-total").textContent = covers.length;
  count.dataset.value = count.textContent = covers.length;

  const applyFilter = (button) => {
    const tag = button.dataset.filter;
    const before = new Map(covers.filter((c) => c.offsetParent).map((c) => [c, c.getBoundingClientRect()]));
    filters.forEach((b) => b.setAttribute("aria-pressed", String(b === button)));

    let shown = 0;
    covers.forEach((cover) => {
      const match = tag === "all" || cover.dataset.tags.split(" ").includes(tag);
      cover.classList.toggle("is-hidden", !match);
      if (match) shown++;
    });
    FX.pop(count, shown);
    $("filter-status").textContent = tag === "all"
      ? `Showing all ${covers.length} projects.`
      : `Showing ${shown} of ${covers.length} projects: ${button.textContent}.`;

    // the covers that stay slide to their new places instead of jumping
    if (FX.reduced()) return;
    covers.forEach((cover) => {
      if (cover.classList.contains("is-hidden")) return;
      const from = before.get(cover), to = cover.getBoundingClientRect();
      const frames = from
        ? [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: "none" }]
        : [{ opacity: 0 }, { opacity: 1 }];
      cover.animate(frames, { duration: from ? 420 : 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    });
  };
  filters.forEach((b) => b.addEventListener("click", () => applyFilter(b)));

  /* ---------- library: the picked cover's colours spread out from it ---------- */
  const library = document.querySelector(".library");
  const wash = library.querySelector(".wash");
  const spread = (cover, still) => {
    const area = library.getBoundingClientRect();
    const r = cover.querySelector(".t-tilt").getBoundingClientRect();
    const layer = document.createElement("i");
    const style = getComputedStyle(cover);
    layer.style.setProperty("--x", r.left + r.width / 2 - area.left + "px");
    layer.style.setProperty("--y", r.top + r.height / 2 - area.top + "px");
    layer.style.setProperty("--c", style.getPropertyValue("--c"));
    layer.style.setProperty("--c2", style.getPropertyValue("--c2"));
    if (still || FX.reduced()) layer.className = "is-still";
    // once the new colours cover everything, the ones underneath can go
    const done = () => { while (wash.firstChild && wash.firstChild !== layer) wash.firstChild.remove(); };
    layer.addEventListener("animationend", done);
    if (!wash.classList.contains("is-on")) wash.replaceChildren();
    wash.append(layer);
    wash.classList.add("is-on");
    if (FX.reduced()) done();
  };
  const clearWash = () => wash.classList.remove("is-on");
  covers.forEach((cover) => {
    const link = cover.querySelector("a");
    link.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") spread(cover, false); });
    link.addEventListener("focus", () => { if (link.matches(":focus-visible")) spread(cover, true); });
    link.addEventListener("blur", clearWash);
  });
  document.querySelector(".covers").addEventListener("pointerleave", clearWash);

  /* ---------- YouTube players, loaded on click ----------
     YouTube refuses embeds that arrive without a Referer header, and a page opened
     straight from disk never sends one, so there the video opens in a new tab. */
  const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
  const mountVideo = (button) => {
    const id = button.dataset.id;
    if (!onWeb) {
      button.addEventListener("click", () => open(watchUrl(id), "_blank", "noopener"));
      return;
    }
    button.addEventListener("click", () => {
      const frame = document.createElement("div");
      frame.className = "yt is-loading";
      const title = button.getAttribute("aria-label").replace(/^Play /, "");
      const poster = button.querySelector("img").cloneNode();
      const player = document.createElement("iframe");
      player.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
      player.title = title;
      player.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      player.allowFullscreen = true;
      player.referrerPolicy = "strict-origin-when-cross-origin";
      const shimmer = document.createElement("canvas");
      shimmer.className = "t-organic";
      shimmer.setAttribute("aria-hidden", "true");
      const wait = document.createElement("span");
      wait.className = "yt-wait";
      wait.innerHTML = '<span class="t-shimmer" data-text="Loading the video">Loading the video</span>';
      frame.append(poster, player, shimmer, wait);
      button.replaceWith(frame);

      const light = FX.organic(shimmer);
      light.start();
      let settled = false;
      const settle = () => { settled = true; light.stop(); };
      player.addEventListener("load", () => { if (!settled) { settle(); frame.classList.add("is-ready"); player.focus(); } });
      const blocked = () => {
        if (settled) return;
        settle();
        player.remove();
        wait.innerHTML = `The video didn’t load here. <a href="${watchUrl(id)}">Watch it on YouTube</a>`;
      };
      document.addEventListener("securitypolicyviolation", blocked, { once: true });
      setTimeout(blocked, 12000);
    }, { once: true });
  };
  document.querySelectorAll("button.yt").forEach(mountVideo);

  /* ---------- video tabs ---------- */
  document.querySelectorAll(".video-tabs").forEach((list) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const panel = $(tabs[0].getAttribute("aria-controls"));
    const note = $("ee-note");

    const select = (tab, focus) => {
      tabs.forEach((t) => {
        t.setAttribute("aria-selected", String(t === tab));
        t.tabIndex = t === tab ? 0 : -1;
      });
      panel.setAttribute("aria-labelledby", tab.id);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "yt";
      button.dataset.id = tab.dataset.id;
      button.setAttribute("aria-label", "Play " + tab.dataset.label);
      button.innerHTML = `<img src="${tab.dataset.poster}" alt="" width="1280" height="720"><span class="play" aria-hidden="true"></span>`;
      panel.replaceChildren(button);
      mountVideo(button);
      note.textContent = tab.dataset.note;
      if (focus) tab.focus();
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => { if (tab.getAttribute("aria-selected") !== "true") select(tab); });
      tab.addEventListener("keydown", (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        select(tabs[(i + step + tabs.length) % tabs.length], true);
      });
    });
  });

  /* ---------- the low-heat warning from Ember's Escape ----------
     Below the threshold a vignette closes in and the fire is low-pass filtered. */
  const heat = $("heat");
  if (heat) {
    const stage = document.querySelector(".demo-stage");
    const button = document.querySelector(".demo-sound");
    const label = button.querySelector(".demo-sound-label");
    const THRESHOLD = 0.4;
    let audio = null;

    const update = () => {
      const h = heat.value / 100;
      const warn = Math.min(1, Math.max(0, (THRESHOLD - h) / THRESHOLD));
      stage.style.setProperty("--heat", h.toFixed(3));
      stage.style.setProperty("--warn", warn.toFixed(3));
      stage.classList.toggle("is-critical", h < 0.15);
      $("heat-value").textContent = heat.value;
      if (!audio) return;
      const cutoff = 350 * (9000 / 350) ** (1 - warn); // bright crackle down to a muffled rumble
      audio.filter.frequency.setTargetAtTime(cutoff, audio.ctx.currentTime, 0.05);
      audio.gain.gain.setTargetAtTime(0.5 + 0.5 * h, audio.ctx.currentTime, 0.05);
    };

    const startAudio = () => {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return null;
      const ctx = new Context();

      // two seconds of brown noise, looped, for the body of the fire
      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0, last = 0; i < data.length; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        data[i] = last * 3.2;
      }
      const body = ctx.createBufferSource();
      body.buffer = noise;
      body.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 9000;
      const gain = ctx.createGain();
      const master = ctx.createGain();
      master.gain.value = 0.35;
      body.connect(filter).connect(gain).connect(master).connect(ctx.destination);
      body.start();

      // crackles: very short bursts of white noise at random moments
      const crackle = () => {
        if (ctx.state === "running") {
          const burst = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.012), ctx.sampleRate);
          const d = burst.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
          const source = ctx.createBufferSource();
          const level = ctx.createGain();
          level.gain.value = 0.25 + Math.random() * 0.5;
          source.buffer = burst;
          source.connect(level).connect(filter);
          source.start();
        }
        setTimeout(crackle, 40 + Math.random() * 260 * (1.4 - heat.value / 100));
      };
      crackle();
      return { ctx, filter, gain };
    };

    button.addEventListener("click", async () => {
      const on = button.getAttribute("aria-pressed") !== "true";
      if (on) {
        audio = audio || startAudio();
        if (!audio) { label.textContent = "No sound here"; return; }
        await audio.ctx.resume();
        update();
      } else {
        await audio.ctx.suspend();
      }
      button.setAttribute("aria-pressed", String(on));
      label.textContent = on ? "Sound on" : "Sound off";
      FX.swap(button, on);
    });
    heat.addEventListener("input", update);
    update();
  }

  /* ---------- copy my email ---------- */
  const say = $("copy-status");
  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };
  const copyButton = document.querySelector(".copy");
  const copyMenu = document.querySelector(".menu-copy");
  let copyTimer = 0, menuTimer = 0;

  copyButton.addEventListener("click", async () => {
    const label = copyButton.querySelector(".copy-label");
    const check = copyButton.querySelector(".t-success-check");
    const ok = await copyText(copyButton.dataset.copy);
    label.textContent = say.textContent = ok ? "Email copied" : "Select the address above";
    clearTimeout(copyTimer);
    if (ok) {
      check.dataset.state = "out";
      void check.offsetWidth;      // restart the animation if it is already showing
      check.dataset.state = "in";
      copyButton.classList.add("is-copied");
    }
    copyTimer = setTimeout(() => {
      label.textContent = "Copy email";
      check.dataset.state = "out";
      copyButton.classList.remove("is-copied");
      say.textContent = "";
    }, 2400);
  });

  copyMenu.addEventListener("click", async () => {
    const label = copyMenu.querySelector(".menu-copy-label");
    const ok = await copyText(copyMenu.dataset.copy);
    label.textContent = say.textContent = ok ? "Email copied" : copyMenu.dataset.copy;
    FX.swap(copyMenu, ok);
    clearTimeout(menuTimer);
    menuTimer = setTimeout(() => {
      label.textContent = "Copy my email";
      FX.swap(copyMenu, false);
      say.textContent = "";
    }, ok ? 2400 : 6000);
  });

  /* ---------- resume buttons show up once resume.pdf is on the site ---------- */
  if (onWeb) {
    fetch("resume.pdf", { method: "HEAD" }).then((r) => {
      if (!r.ok) return;
      document.querySelectorAll("[data-resume]").forEach((el) => { el.hidden = false; });
      document.querySelectorAll("[data-no-resume]").forEach((el) => { el.hidden = true; });
    }).catch(() => {});
  }

  /* ---------- Salad Launcher's releases, from GitHub ----------
     The page already lists the releases up to the day it was written. This adds
     newer ones, so the version and the timeline stay right without an edit. */
  const RELEASES = "https://api.github.com/repos/OrianAkash/SaladLauncher/releases?per_page=30";
  const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

  const getReleases = async () => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("releases"));
      if (saved && Date.now() - saved.at < 30 * 60 * 1000) return saved.list;
    } catch { /* storage is off, or nothing saved yet */ }
    const response = await fetch(RELEASES, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error("GitHub answered " + response.status);
    const list = (await response.json())
      .filter((r) => !r.draft && !r.prerelease && /^v?\d+\.\d+\.\d+$/.test(r.tag_name))
      .map((r) => ({ version: r.tag_name.replace(/^v/, ""), at: r.published_at, notes: (r.body || "").slice(0, 600) }))
      .sort((a, b) => a.at.localeCompare(b.at));
    try { sessionStorage.setItem("releases", JSON.stringify({ at: Date.now(), list })); } catch { /* storage is off */ }
    return list;
  };

  // "- Quick launch: press Ctrl + Alt + G anywhere..." becomes "Quick launch"
  const headline = (notes) => {
    const first = (notes.match(/^\s*[-*]\s+(.+)$/m) || [])[1];
    if (!first) return "";
    const plain = first.replace(/[`*_]/g, "");
    const colon = plain.indexOf(":");
    const text = colon > 0 && colon < 42 ? plain.slice(0, colon) : plain.split(/[.,(]/)[0];
    return text.length > 60 ? text.slice(0, 57).replace(/\s+\S*$/, "") + "…" : text;
  };
  const day = (iso, year) => new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: year ? "numeric" : undefined, timeZone: "Asia/Singapore",
  });

  const showReleases = (list) => {
    if (!list.length) return;
    const latest = list[list.length - 1];
    const ol = $("releases");
    const known = new Set([...ol.children].map((li) => li.dataset.v));
    list.filter((r) => !known.has(r.version)).forEach((r) => {
      const li = document.createElement("li");
      li.dataset.v = r.version;
      const b = document.createElement("b"), time = document.createElement("time"), note = document.createElement("span");
      b.textContent = r.version;
      time.dateTime = r.at;
      time.textContent = day(r.at);
      note.textContent = headline(r.notes);
      li.append(b, time, note);
      ol.append(li);
    });
    // room for eight: the first release and the latest seven
    while (ol.children.length > 8) ol.children[1].remove();
    [...ol.children].forEach((li, i) => li.style.setProperty("--n", i));
    $("rel-count").textContent = WORDS[list.length] || list.length;
    $("live-date").textContent = day(latest.at, true);
    return latest.version;
  };

  if (onWeb) {
    const version = $("live-version");
    version.dataset.value = version.textContent;
    getReleases().then((list) => {
      const latest = showReleases(list);
      // let the number change while it is on screen, so the change is seen
      if (latest && latest !== version.dataset.value) FX.near(version, () => FX.pop(version, latest), "0px");
    }).catch(() => { /* offline or rate limited: the page keeps what it was written with */ });
  }
})();
