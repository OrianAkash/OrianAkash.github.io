// The live planner. js/goap-sim.js is the C++ from github.com/OrianAkash/GOAP compiled
// to WebAssembly (the wrapper is wasm/goap_web.cpp). The simulation, the goals and the
// plans all come from there. This file draws the state and forwards the buttons.
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const canvas = $("goap-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const stage = canvas.parentElement;
  const status = $("goap-status"), why = $("goap-why");
  const goalEl = $("goap-goal"), planEl = $("goap-plan"), costEl = $("goap-cost");
  const tools = [...document.querySelectorAll("#goap [data-do]")];
  const tabs = [...document.querySelectorAll("#goap [data-agent]")];

  const OUTPOST = 0, PATROL_POINT = 1, WEAPON = 2, THREAT = 3; // EntityType in contract/Contract.h
  const ACTING = 3, DEAD = 4;                                   // AgentPhase
  const COLOUR = { agent: "#50bedc", threat: "#e0564a", weapon: "#e6c83c", outpost: "#287846", edge: "#5ac878", dead: "#6a6a70" };
  const HEAL_ZONE = 100, SPEED = 1.3;

  let sim = null, state = null;
  let paused = FX.reduced(), visible = false, raf = 0, last = 0;
  let follow = 1, pinned = false;
  let flood = false;
  let effects = [];
  let health = new Map();
  let greeted = false;

  /* ---------- words ---------- */
  // "GoToWeapon" -> "Go to weapon"
  const words = (name) => name.replace(/([a-z])([A-Z])/g, (_, a, b) => a + " " + b.toLowerCase());
  const planCost = (agent) => agent.plan.reduce((sum, [, cost]) => sum + cost, 0);
  const agentById = (id) => state.agents.find((a) => a.id === id) || state.agents[0];
  const count = (type) => state.things.filter((t) => t[0] === type).length;
  const threats = () => count(THREAT);

  /* ---------- drawing ---------- */
  let W = 0, H = 0, scale = 1, offX = 0, offY = 0;
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    // the world is 1280 x 720; narrow screens get a slightly closer view of the middle
    scale = W / (W / H > 1.6 ? 1280 : 1090);
    offX = W / 2 - 640 * scale;
    offY = H / 2 - 360 * scale;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (state) draw(0);
  };
  const X = (x) => offX + x * scale;
  const Y = (y) => offY + y * scale;

  const disc = (x, y, r, fill, line, width = 1.5) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke(); }
  };
  const bar = (x, y, w, h, part, colour) => {
    ctx.fillStyle = "rgba(0,0,0,.55)";
    ctx.fillRect(x - w / 2, y, w, h);
    ctx.fillStyle = colour;
    ctx.fillRect(x - w / 2, y, w * Math.max(0, part), h);
  };

  const draw = (dt) => {
    const small = W < 620;
    const R = Math.max(12.5 * scale, small ? 7 : 9);       // agents and threats
    const font = small ? 11 : 13;
    ctx.fillStyle = "#1c2027";
    ctx.fillRect(0, 0, W, H);

    // a faint 80 px grid, so movement is easy to read
    ctx.strokeStyle = "rgba(255,255,255,.045)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let g = 640 % 80 - 160; g <= 1440; g += 80) { ctx.moveTo(X(g), 0); ctx.lineTo(X(g), H); }
    for (let g = 360 % 80 - 160; g <= 880; g += 80) { ctx.moveTo(0, Y(g)); ctx.lineTo(W, Y(g)); }
    ctx.stroke();

    const points = state.things.filter((t) => t[0] === PATROL_POINT);
    ctx.setLineDash([2, 7]);
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,.2)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    points.forEach(([, x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    points.forEach(([, x, y]) => disc(X(x), Y(y), R * 0.55, "#1c2027", "#7c7c82"));

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `650 ${font}px Urbanist, system-ui, sans-serif`;

    state.things.forEach(([type, x, y, hp]) => {
      const sx = X(x), sy = Y(y);
      if (type === OUTPOST) {
        disc(sx, sy, HEAL_ZONE * scale, "rgba(60,140,90,.13)", "rgba(90,200,120,.45)");
        const s = 30 * scale;
        ctx.fillStyle = COLOUR.outpost;
        ctx.fillRect(sx - s, sy - s, s * 2, s * 2);
        ctx.strokeStyle = COLOUR.edge;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx - s, sy - s, s * 2, s * 2);
        bar(sx, sy - s - 10, s * 2, 4, hp / 100, COLOUR.edge);
        if (!small) { ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.fillText("Outpost", sx, sy); }
      } else if (type === WEAPON) {
        const s = R * 1.05;
        ctx.beginPath();
        ctx.moveTo(sx, sy - s); ctx.lineTo(sx + s * 0.95, sy + s * 0.7); ctx.lineTo(sx - s * 0.95, sy + s * 0.7);
        ctx.closePath();
        ctx.fillStyle = COLOUR.weapon;
        ctx.fill();
        if (!small) { ctx.fillStyle = "rgba(255,255,255,.62)"; ctx.fillText("Weapon", sx, sy + s + 11); }
      }
    });

    // where each agent is heading
    ctx.setLineDash([1, 6]);
    ctx.lineWidth = 1.5;
    state.agents.forEach((a) => {
      if (a.tx === undefined) return;
      ctx.strokeStyle = a.id === follow ? "rgba(255,255,255,.75)" : "rgba(255,255,255,.28)";
      ctx.beginPath();
      ctx.moveTo(X(a.x), Y(a.y));
      ctx.lineTo(X(a.tx), Y(a.ty));
      ctx.stroke();
    });
    ctx.setLineDash([]);

    state.things.forEach(([type, x, y, hp]) => {
      if (type !== THREAT) return;
      disc(X(x), Y(y), R * 0.92, COLOUR.threat);
      if (hp < 99.5) bar(X(x), Y(y) - R - 7, R * 2.4, 3, hp / 100, COLOUR.threat);
    });

    state.agents.forEach((a) => {
      const sx = X(a.x), sy = Y(a.y);
      if (a.phase === DEAD) {
        ctx.strokeStyle = COLOUR.dead;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(sx - 6, sy - 6); ctx.lineTo(sx + 6, sy + 6);
        ctx.moveTo(sx + 6, sy - 6); ctx.lineTo(sx - 6, sy + 6);
        ctx.stroke();
        return;
      }
      if (a.id === follow) disc(sx, sy, R + 5, null, "#fff", 2);
      disc(sx, sy, R, a.hp < 35 ? "#e88a7f" : COLOUR.agent);
      ctx.fillStyle = "#0d1a1f";
      ctx.font = `800 ${Math.round(R * 1.2)}px Urbanist, system-ui, sans-serif`;
      ctx.fillText(a.id, sx, sy + 0.5);
      ctx.font = `650 ${font}px Urbanist, system-ui, sans-serif`;
      if (a.gun) disc(sx + R * 0.86, sy - R * 0.86, R * 0.42, COLOUR.weapon, "#1c2027", 1.5);
      if (a.hp < 99.5) bar(sx, sy + R + 6, R * 2.6, 3, a.hp / 100, a.hp < 35 ? COLOUR.threat : COLOUR.edge);
    });

    // hits and kills
    effects = effects.filter((e) => (e.life -= dt * 2.6) > 0);
    effects.forEach((e) => {
      ctx.globalAlpha = e.life;
      if (e.from) {
        ctx.strokeStyle = COLOUR.weapon;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(X(e.from[0]), Y(e.from[1]));
        ctx.lineTo(X(e.x), Y(e.y));
        ctx.stroke();
      }
      disc(X(e.x), Y(e.y), R * (e.kill ? 1 + (1 - e.life) * 2.4 : 1.25), null, e.kill ? COLOUR.threat : "#fff", 2);
      ctx.globalAlpha = 1;
    });

    // what the followed agent is doing right now, drawn last so nothing covers it
    const a = agentById(follow);
    if (a && a.phase !== DEAD && a.plan.length) {
      const text = words(a.plan[Math.min(a.step, a.plan.length - 1)][0]);
      const tw = ctx.measureText(text).width + 14, th = font + 9;
      const tx = Math.min(W - tw / 2 - 6, Math.max(tw / 2 + 6, X(a.x)));
      const ty = Math.max(th / 2 + 6, Y(a.y) - R - 10 - th / 2);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.roundRect(tx - tw / 2, ty - th / 2, tw, th, 3);
      ctx.fill();
      ctx.fillStyle = "#14171c";
      ctx.fillText(text, tx, ty + 0.5);
    }
  };

  // compare threats with the previous frame to find out who was hit
  const findHits = () => {
    const now = new Map();
    state.things.forEach(([type, x, y, hp, id]) => { if (type === THREAT) now.set(id, { x, y, hp }); });
    health.forEach((before, id) => {
      const t = now.get(id);
      if (t && t.hp >= before.hp) return;
      const at = t || before;
      const shooter = state.agents.find((a) => a.gun && a.phase !== DEAD && Math.hypot(a.x - at.x, a.y - at.y) < 190
        && (!a.plan.length || a.phase === ACTING));
      effects.push({ x: at.x, y: at.y, life: 1, kill: !t, from: shooter ? [shooter.x, shooter.y] : null });
    });
    health = now;
  };

  /* ---------- the receipt: the plan being followed ---------- */
  let shownPlan = "", shownCost = null, emptyFor = 0;
  const showPlan = (dt, force) => {
    const a = agentById(follow);
    tabs.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.agent) === follow)));
    // plans are replaced in one step, so ignore the single empty frame in between
    emptyFor = a.plan.length ? 0 : emptyFor + dt;
    if (!a.plan.length && emptyFor < 0.35 && !force) return;

    const goal = a.phase === DEAD ? "Down, back in 5 seconds" : a.goal === "None" ? "Deciding" : words(a.goal);
    if (goalEl.textContent !== goal) goalEl.textContent = goal;

    const key = follow + "|" + a.step + "|" + a.plan.map((p) => p.join(":")).join(",");
    if (key !== shownPlan) {
      shownPlan = key;
      planEl.replaceChildren(...a.plan.map(([name, cost], i) => {
        const li = document.createElement("li");
        if (i === a.step) { li.className = "is-now"; li.setAttribute("aria-current", "step"); }
        else if (i < a.step) li.className = "is-done";
        const label = document.createElement("span"), price = document.createElement("b");
        label.textContent = words(name);
        price.textContent = cost;
        li.append(label, price);
        return li;
      }));
    }
    const cost = planCost(a);
    if (cost !== shownCost) { shownCost = cost; FX.pop(costEl, cost); }
  };

  // unless the visitor picked one, follow an agent that has something to do
  const chooseAgent = () => {
    if (pinned) return;
    const now = agentById(follow);
    if (now.phase !== DEAD && now.goal !== "Patrol" && now.goal !== "None") return;
    const busy = state.agents.find((a) => a.id <= 3 && a.phase !== DEAD && a.goal !== "Patrol" && a.goal !== "None");
    if (busy) follow = busy.id;
  };

  /* ---------- the loop ---------- */
  const read = () => { state = JSON.parse(sim.UTF8ToString(sim._goap_state())); };
  const tick = (now) => {
    raf = visible && !paused ? requestAnimationFrame(tick) : 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    const before = threats();
    sim._goap_tick(dt * SPEED);
    read();
    findHits();
    if (before && !threats() && !flood) {
      clearTimeout(whyTimer);
      say("All clear. The goal is met, so the agents drop what they were doing and go back on patrol.");
    }
    chooseAgent();
    showPlan(dt);
    draw(dt);
  };
  const run = () => {
    if (!sim || raf || paused || !visible) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };
  // while paused, a command still has to reach the planner and the picture
  const settle = () => {
    if (!paused) return;
    for (let i = 0; i < 24; i++) sim._goap_tick(1 / 60);
    read();
    chooseAgent();
    showPlan(1, true);
    draw(0);
  };

  /* ---------- explaining what just happened ---------- */
  let whyTimer = 0;
  const say = (text) => { why.textContent = text; };
  // give the planner a moment, then describe the plan it really made
  const explain = (fn) => {
    clearTimeout(whyTimer);
    if (paused) { settle(); say(fn(agentById(follow))); return; }
    whyTimer = setTimeout(() => say(fn(agentById(follow))), 420);
  };

  const aboutPlan = (a) => {
    const names = a.plan.map(([name]) => name), cost = planCost(a);
    if (names.includes("PickUpWeapon")) {
      return `Agent ${a.id} is unarmed. Nobody told it to fetch a weapon first: the planner worked out that a detour for one (cost ${cost}) beats fighting bare-handed (${state.cheap ? 4 : 23}).`;
    }
    if (names.includes("ShootThreat")) return `Agent ${a.id} already has a weapon, so its plan is short: get in range and shoot, for a cost of ${cost}.`;
    if (names.includes("MeleeThreat")) {
      return state.cheap
        ? `Agent ${a.id} goes straight in. At this price, fighting up close costs ${cost} in total and beats every other plan.`
        : `Agent ${a.id} has no weapon it can use, so the only plan left is to fight up close, for a cost of ${cost}.`;
    }
    if (names.includes("HealAtOutpost")) return `Agent ${a.id} is busy surviving: under 35 health, that goal comes before every other.`;
    if (names.includes("CallReinforcements")) return `Agent ${a.id} is calling for reinforcements. At three threats for every agent, that comes before fighting.`;
    if (a.phase === DEAD) return `Agent ${a.id} is down. It comes back at the outpost, without a weapon.`;
    return `Agent ${a.id} has nothing to fight, so it patrols. Even that is a plan, with a cost of ${cost}.`;
  };

  const throwThreat = (x, y) => {
    sim._goap_threat(x, y);
    explain(aboutPlan);
  };

  const actions = {
    threat() {
      // somewhere on the edge, away from the outpost
      const side = Math.random() * 4 | 0, r = Math.random();
      throwThreat(...[[140 + r * 1000, 60], [1200, 80 + r * 560], [140 + r * 1000, 660], [80, 80 + r * 560]][side]);
    },
    disarm() {
      sim._goap_disarm();
      explain((a) => threats()
        ? (a.gun
          ? `The weapons on the field are gone. Agent ${a.id} keeps the one it is carrying, so its plan still works.`
          : `The weapon is gone, so agent ${a.id}’s plan stopped making sense. It threw the plan away and found the only one left: fight up close, for a cost of ${planCost(a)}.`)
        : "The weapons on the field are gone. Send a threat and see what an unarmed agent comes up with.");
    },
    melee(button) {
      sim._goap_melee();
      read();
      button.setAttribute("aria-pressed", String(!!state.cheap));
      explain((a) => state.cheap
        ? "One number changed: fighting up close now costs 1 instead of 20. Even an agent with a weapon would rather punch, because 4 is less than 5." + (threats() ? "" : " Send a threat to see it.")
        : "Fighting up close costs 20 again" + (a.gun ? `, so agent ${a.id} would rather shoot.`
          : count(WEAPON) ? ", so a weapon is worth the walk."
          : ". With no weapons left to fetch, an unarmed agent still has no other way."));
    },
    injure() {
      const a = agentById(follow);
      sim._goap_injure(a.x, a.y);
      explain(() => `Agent ${a.id} dropped to 20 health. Below 35, “Survive” outranks every other goal, so it goes home, heals up to 90 and then picks up where the squad is.`);
    },
    flood(button) {
      flood = !flood;
      sim._goap_rate(flood ? 1.6 : 0);
      button.setAttribute("aria-pressed", String(flood));
      if (flood) for (let i = 0; i < 4; i++) actions.threat();
      explain(() => flood
        ? "Threats keep coming. At two for every agent the squad falls back and defends the outpost. At three, someone calls for reinforcements."
        : "No new threats from here. The squad goes back out once it is no longer outnumbered.");
    },
    pause(button) {
      paused = !paused;
      showPause(button);
      if (paused) { cancelAnimationFrame(raf); raf = 0; } else run();
    },
    reset() {
      sim._goap_reset();
      flood = false;
      pinned = false;
      follow = 1;
      effects = [];
      health = new Map();
      tools.filter((b) => b.dataset.do === "flood" || b.dataset.do === "melee").forEach((b) => b.setAttribute("aria-pressed", "false"));
      read();
      explain(() => "Three agents, two weapons, no threats. With nothing to fight, the cheapest useful plan is to patrol.");
    },
  };
  const showPause = (button) => {
    button.setAttribute("aria-pressed", String(paused));
    button.querySelector("[data-label]").textContent = paused ? "Play" : "Pause";
    FX.swap(button, paused);
  };

  /* ---------- start ---------- */
  const start = () => {
    status.textContent = "";
    for (let i = 0; i < 3; i++) sim._goap_tick(1 / 60); // long enough to pick a goal and a plan
    read();
    showPlan(1, true);
    tools.forEach((b) => {
      b.disabled = false;
      b.addEventListener("click", () => actions[b.dataset.do](b));
    });
    tabs.forEach((b) => {
      b.disabled = false;
      b.addEventListener("click", () => {
        follow = Number(b.dataset.agent);
        pinned = true;
        showPlan(1, true);
        draw(0);
        clearTimeout(whyTimer);
        say(aboutPlan(agentById(follow)));
      });
    });
    canvas.addEventListener("click", (e) => {
      const r = canvas.getBoundingClientRect();
      throwThreat((e.clientX - r.left - offX) / scale, (e.clientY - r.top - offY) / scale);
    });
    showPause(tools.find((b) => b.dataset.do === "pause"));
    new ResizeObserver(resize).observe(canvas);
    resize();
    if (document.fonts) document.fonts.ready.then(() => draw(0));

    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      run();
      // the first threat arrives on its own, once the demo is properly in view
      if (entry.intersectionRatio > 0.6 && !greeted && !paused) {
        greeted = true;
        setTimeout(() => { if (!threats()) throwThreat(1130, 110); }, 1300);
      }
    }, { threshold: [0, 0.65] }).observe(canvas);
  };

  tools.forEach((b) => { b.disabled = true; });
  tabs.forEach((b) => { b.disabled = true; });
  FX.near(stage, async () => {
    const light = FX.organic(stage.querySelector(".t-organic"));
    light.start();
    status.innerHTML = '<span class="t-shimmer" data-text="Loading the planner">Loading the planner</span>';
    try {
      await FX.loadScript("js/goap-sim.js");
      sim = await createGoap();
      start();
    } catch (error) {
      console.error(error);
      status.textContent = "The live demo needs WebAssembly, and this browser didn’t start it. The source on GitHub runs on Windows.";
    }
    light.stop();
  });
})();
