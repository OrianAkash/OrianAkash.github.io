// The hero: a small engine viewport drawn on a 2D canvas.
// Hand-rolled perspective projection, back-face culling and painter's sorting.
// Every object on the grid stands for a project. They are drawn as grey hidden-line
// meshes and get their colours when you point at them or at their label.
//
// Drag to orbit, O auto-orbit, P pause, T theme. The HUD shows measured numbers.
// Click an object, or its label, to open its project.
(() => {
  "use strict";

  const canvas = document.getElementById("scene");
  // ctx is the canvas being drawn on: the scene's own, or for a moment while a
  // project opens, the one that holds its object above the colours
  let ctx = canvas && canvas.getContext && canvas.getContext("2d");
  if (!ctx) return;

  const reduced = FX.reduced();
  const $ = (id) => document.getElementById(id);
  const hud = {
    fps: $("hud-fps"), ms: $("hud-ms"), draws: $("hud-draws"), tris: $("hud-tris"),
    selected: $("hud-selected"), orbit: $("hud-orbit"), pause: $("hud-pause"), theme: $("hud-theme"),
  };

  const FLOOR = -0.55;
  const GRID = 2.2;   // half the grid's size, in world units
  const DIST = 5.4;   // camera distance

  /* ---------- colours, read from the stylesheet ---------- */

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const css = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  let C = {};
  const readColours = () => {
    const style = getComputedStyle(document.documentElement);
    const v = (name) => style.getPropertyValue(name).trim();
    const dark = document.documentElement.dataset.theme === "dark";
    C = {
      ink: v("--ink"), line: v("--line"), muted: v("--muted"), signal: v("--signal"),
      lit: dark ? [58, 58, 57] : [236, 236, 233],     // a face turned to the light
      shade: dark ? [27, 27, 27] : [172, 172, 168],   // a face turned away from it
    };
  };
  readColours();

  /* ---------- meshes ----------
     v: vertices, f: faces as vertex indices, wound so they face outwards,
     c: one colour per face, used when the object is lit up. */

  const box = (x0, y0, z0, x1, y1, z1, colour) => ({
    v: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    f: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]],
    c: Array(6).fill(colour),
  });

  // a flat outline (counter-clockwise, in x and y) pushed out along z
  const extrude = (outline, z0, z1, colour) => {
    const n = outline.length;
    const v = [...outline.map(([x, y]) => [x, y, z0]), ...outline.map(([x, y]) => [x, y, z1])];
    const front = outline.map((_, i) => n + i);
    const back = outline.map((_, i) => n - 1 - i);
    const sides = outline.map((_, i) => [i, (i + 1) % n, n + ((i + 1) % n), n + i]);
    return { v, f: [front, back, ...sides], c: Array(n + 2).fill(colour) };
  };

  const merge = (...parts) => {
    const out = { v: [], f: [], c: [] };
    parts.forEach((p) => {
      const base = out.v.length;
      out.v.push(...p.v);
      out.f.push(...p.f.map((f) => f.map((i) => i + base)));
      out.c.push(...p.c);
    });
    return out;
  };

  /* Salad Launcher: its window, with a banner and a row of covers */
  const launcherMesh = (k) => {
    const lift = 0.02 + k * 0.05;
    const tile = (x0, y0, x1, y1, colour) => box(x0, y0, 0.03, x1, y1, 0.03 + lift, rgb(colour));
    const mesh = merge(
      box(-0.6, 0.02, -0.03, 0.6, 0.8, 0.03, rgb("#22384a")),
      tile(-0.52, 0.45, 0.52, 0.7, "#c5301d"),
      tile(-0.52, 0.1, -0.29, 0.39, "#3f9f4a"),
      tile(-0.25, 0.1, -0.02, 0.39, "#e59a3c"),
      tile(0.02, 0.1, 0.25, 0.39, "#2f93ad"),
      tile(0.29, 0.1, 0.52, 0.39, "#7a4fc9"),
    );
    mesh.layer = mesh.f.map((_, i) => (i < 6 ? 0 : 1));
    return mesh;
  };

  /* Ember's Escape: a flame, turned on a lathe and pushed around by the air */
  const flameMesh = (t) => {
    const ROWS = 9, SIDES = 12, H = 0.98 + 0.03 * Math.sin(t * 3.1), R = 0.33;
    const v = [], f = [], c = [];
    for (let i = 0; i <= ROWS; i++) {
      const u = i / ROWS;
      const r = R * (u < 0.3 ? Math.sqrt(1 - ((0.3 - u) / 0.3) ** 2) : Math.cos(((u - 0.3) / 0.7) * Math.PI / 2) ** 1.3);
      const dx = 0.13 * u * u * Math.sin(t * 2.3 - u * 3.2) + 0.03 * u * Math.sin(t * 5.2 - u * 6);
      const dz = 0.08 * u * u * Math.sin(t * 1.9 - u * 2.6 + 1.3);
      for (let j = 0; j < SIDES; j++) {
        const a = (j / SIDES) * Math.PI * 2;
        v.push([Math.cos(a) * r + dx, 0.05 + u * H, Math.sin(a) * r + dz]);
      }
    }
    const low = [255, 214, 104], mid = [255, 138, 44], tip = [222, 62, 28];
    for (let i = 0; i < ROWS; i++) for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES);
      f.push([a, a + SIDES, b + SIDES, b]);
      const u = (i + 0.5) / ROWS;
      c.push(u < 0.4 ? mix(low, mid, u / 0.4) : mix(mid, tip, (u - 0.4) / 0.6));
    }
    return { v, f, c };
  };

  /* GOAP: the outpost the agents defend */
  const outpostMesh = merge(
    box(-0.27, 0, -0.27, 0.27, 0.24, 0.27, rgb("#287846")),
    box(-0.13, 0.24, -0.13, 0.13, 0.56, 0.13, rgb("#5ac878")),
  );

  /* Atelier3D: code blocks that snap together. The top one keeps trying. */
  const block = (y, w, colour) => {
    const h = 0.2, d = 0.035;
    return extrude([
      [0, y], [0.1, y], [0.13, y - d], [0.22, y - d], [0.25, y], [w, y],
      [w, y + h], [0.25, y + h], [0.22, y + h - d], [0.13, y + h - d], [0.1, y + h], [0, y + h],
    ].map(([x, yy]) => [x - 0.36, yy]), -0.09, 0.09, rgb(colour));
  };
  const blocksMesh = (t) => merge(
    block(0.04, 0.56, "#8a5be0"),
    block(0.24, 0.78, "#4a6cf0"),
    block(0.44 + 0.2 * Math.max(0, Math.sin(t * 0.8)) ** 4, 0.62, "#f2b632"),
  );

  /* Seam carving: a picture's energy as a landscape. The line is the cheapest way
     across it, found with the same dynamic programming the project uses. */
  const NX = 15, NZ = 10, SX = 1.25, SZ = 0.86;
  const energyMesh = (t) => {
    const hills = [
      [0.3 + 0.12 * Math.sin(t * 0.31), 0.35 + 0.18 * Math.cos(t * 0.27), 0.036, 0.42],
      [0.74 + 0.1 * Math.cos(t * 0.23), 0.6 + 0.2 * Math.sin(t * 0.33), 0.03, 0.5],
      [0.55 + 0.3 * Math.sin(t * 0.17 + 2), 0.1, 0.022, 0.3],
    ];
    const height = (u, w) => hills.reduce((h, [x, z, s, a]) => h + a * Math.exp(-((u - x) ** 2 + (w - z) ** 2) / s), 0.07 + 0.02 * Math.sin(u * 19 + w * 7));
    const at = (i, j) => j * (NX + 1) + i;
    const v = [], f = [], c = [], e = [];
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const y = height(i / NX, j / NZ);
      e.push(y);
      v.push([(i / NX - 0.5) * SX, y, (j / NZ - 0.5) * SZ]);
    }
    const cold = [24, 122, 126], hot = [214, 52, 70];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      f.push([at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]);
      c.push(mix(cold, hot, Math.min(1, (e[at(i, j)] + e[at(i + 1, j + 1)]) * 0.95)));
    }
    // walls down to the floor, so it reads as a cut-out block
    const base = v.length;
    const ring = [];
    for (let i = 0; i <= NX; i++) ring.push(at(i, NZ));
    for (let j = NZ - 1; j >= 0; j--) ring.push(at(NX, j));
    for (let i = NX - 1; i >= 0; i--) ring.push(at(i, 0));
    for (let j = 1; j < NZ; j++) ring.push(at(0, j));
    ring.forEach((i) => v.push([v[i][0], 0, v[i][2]]));
    const wall = (from, to) => {
      const top = ring.slice(from, to + 1), low = top.map((_, k) => base + ((from + k) % ring.length));
      if (to === ring.length) { top.push(ring[0]); low.push(base); }
      f.push([...low, ...top.reverse()]);
      c.push([20, 84, 88]);
    };
    wall(0, NX); wall(NX, NX + NZ); wall(NX + NZ, 2 * NX + NZ); wall(2 * NX + NZ, ring.length);

    // cheapest path from the front edge to the back edge, moving at most one column per row
    const cost = e.slice(0, NX + 1), from = [];
    for (let j = 1; j <= NZ; j++) {
      const prev = cost.slice();
      for (let i = 0; i <= NX; i++) {
        let best = i;
        if (i > 0 && prev[i - 1] < prev[best]) best = i - 1;
        if (i < NX && prev[i + 1] < prev[best]) best = i + 1;
        from.push(best);
        cost[i] = prev[best] + e[at(i, j)];
      }
    }
    let col = cost.indexOf(Math.min(...cost));
    const seam = [];
    for (let j = NZ; j >= 0; j--) {
      seam.push(at(col, j));
      if (j) col = from[(j - 1) * (NX + 1) + col];
    }
    return { v, f, c, seam };
  };

  // look: the view an object is opened from, as yaw (null keeps the camera's own), pitch and distance
  const objects = [
    { id: "launcher", name: "Salad Launcher", pos: [-1.15, -0.55], turn: Math.PI + 0.45, top: 0.84, fine: 1, look: [0.75, 0.24, 3], mesh: (t, k) => launcherMesh(k) },
    { id: "ember", name: "Ember’s Escape", pos: [-0.05, 0.55], turn: 0, top: 1.08, fine: 0.5, look: [null, 0.3, 3], mesh: (t) => flameMesh(t) },
    { id: "goap", name: "GOAP", pos: [0.25, -1.05], turn: 0.2, top: 0.6, fine: 1, ring: 0.6, look: [null, 0.62, 3.1], mesh: () => outpostMesh },
    { id: "seam", name: "Seam Carving", pos: [1.35, -0.15], turn: -0.1, top: 0.5, fine: 0.45, look: [null, 0.74, 3], mesh: (t) => energyMesh(t) },
    { id: "atelier", name: "Atelier3D", pos: [-1.3, 1.25], turn: Math.PI + 0.3, top: 0.72, fine: 1, look: [0.55, 0.3, 2.8], mesh: (t) => blocksMesh(t) },
  ];
  objects.forEach((o) => {
    o.k = 0;
    o.link = document.querySelector(`.scene-links [data-object="${o.id}"]`);
    o.label = { x: 0, y: 0, placed: false };
    o.link.addEventListener("pointerenter", () => { o.pointed = true; wake(); });
    o.link.addEventListener("pointerleave", () => { o.pointed = false; wake(); });
    o.link.addEventListener("focus", () => { o.focused = true; wake(); });
    o.link.addEventListener("blur", () => { o.focused = false; wake(); });
    o.link.addEventListener("click", (e) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;  // a new tab, as usual
      e.preventDefault();
      openProject(o);
    });
  });

  /* ---------- agents that wander, avoid the objects and run from the cursor ---------- */
  const agents = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * Math.PI * 2;
    return { x: Math.cos(a) * 1.7, z: Math.sin(a) * 1.7, h: a + Math.PI / 2, wander: 0, trail: [] };
  });

  /* ---------- camera ---------- */
  let w = 0, h = 0, f = 1, cx = 0, cy = 0, ceiling = 0;
  // auto-orbit is a slow swing to either side, so the fronts of things stay in view
  const SWING = 0.7, SWING_SPEED = 0.12;
  let swing = -0.9;
  let yaw = 0.1 + SWING * Math.sin(swing), pitch = 0.47;
  let sinY = 0, cosY = 1, sinP = 0, cosP = 1;
  // the point the camera turns around, how far back it sits, how far it is zoomed in
  // and how far that point is moved on the screen. These only change while a project opens.
  const REST = { x: 0, y: 0, z: 0, dist: DIST, zoom: 1, ox: 0, oy: 0 };
  const cam = { ...REST };
  const NEAR = 0.2;   // anything closer to the camera than this is not drawn
  let F = 1, CX = 0, CY = 0;
  let opening = null, ghost = 0;   // see "opening a project" at the end
  let orbit = !reduced, paused = false;
  let time = 0, last = performance.now(), born = last;
  let pointer = null, hover = null, selected = null;
  let dragging = false, moved = 0, dragX = 0, dragY = 0;
  let visible = true, raf = 0;
  let fpsTime = 0, fpsFrames = 0, msAvg = 16.7, hudTime = 0, draws = 0, tris = 0;

  const aim = () => {
    sinY = Math.sin(yaw); cosY = Math.cos(yaw); sinP = Math.sin(pitch); cosP = Math.cos(pitch);
    F = f * cam.zoom; CX = cx + cam.ox; CY = cy + cam.oy;
  };

  // world -> camera space: across, up, and the distance in front of the camera
  const view = (x, y, z) => {
    x -= cam.x; y -= cam.y; z -= cam.z;
    const x1 = x * cosY - z * sinY, z1 = x * sinY + z * cosY;
    return [x1, y * cosP + z1 * sinP, z1 * cosP - y * sinP + cam.dist];
  };
  // camera space -> screen; the third value is the depth, used for sorting
  const toScreen = ([x, y, d]) => {
    const s = F / Math.max(NEAR, d);
    return [CX + x * s, CY - y * s, d];
  };
  const project = (x, y, z) => toScreen(view(x, y, z));
  const behind = (pts) => pts.some((p) => p[2] < NEAR);

  // screen -> the point on the floor under it, or null
  const toFloor = (sx, sy) => {
    const back = ([x, y, z]) => {
      const y1 = y * cosP - z * sinP, z1 = y * sinP + z * cosP;
      return [x * cosY + z1 * sinY, y1, -x * sinY + z1 * cosY];
    };
    const o = back([0, 0, -cam.dist]), d = back([(sx - CX) / F, (CY - sy) / F, 1]);
    o[0] += cam.x; o[1] += cam.y; o[2] += cam.z;
    if (Math.abs(d[1]) < 1e-5) return null;
    const t = (FLOOR - o[1]) / d[1];
    const x = o[0] + d[0] * t, z = o[2] + d[2] * t;
    return t > 0 && Math.abs(x) <= GRID && Math.abs(z) <= GRID ? [x, z] : null;
  };

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = r.width; h = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (w > 640) {
      f = Math.min(w * (w > h ? 0.66 : 0.9), h * 1.1);
      cx = w * (w > 900 ? 0.54 : 0.5);
      cy = h * 0.5;
      ceiling = 0;
    } else {
      // on phones the scene sits between the text at the top and the two big words
      ceiling = document.querySelector(".vp-top").getBoundingClientRect().bottom - r.top + 6;
      const room = document.querySelector(".vp-bottom").getBoundingClientRect().top - r.top - ceiling;
      f = Math.min(w * 1.08, room * 1.4);
      cx = w * 0.5;
      cy = ceiling + room * 0.5;
    }
    objects.forEach((o) => { o.label.w = o.link.offsetWidth; o.label.h = o.link.offsetHeight; o.label.placed = false; });
    wake();
  };

  /* ---------- drawing ---------- */
  const stroke = () => { ctx.stroke(); draws++; };
  const line = (pts, close) => {
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    if (close) ctx.closePath();
  };
  const circle = (x, z, r) => {
    const pts = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      pts.push(project(x + Math.cos(a) * r, FLOOR, z + Math.sin(a) * r));
    }
    if (behind(pts)) return;
    ctx.beginPath();
    line(pts, true);
    stroke();
  };
  // a straight line in the world, cut off where it passes behind the camera
  const segment = (a, b) => {
    let p = view(a[0], a[1], a[2]), q = view(b[0], b[1], b[2]);
    if (p[2] < NEAR && q[2] < NEAR) return;
    if (p[2] < NEAR || q[2] < NEAR) {
      const t = (NEAR - p[2]) / (q[2] - p[2]);
      const cut = p.map((v, i) => v + (q[i] - v) * t);
      if (p[2] < NEAR) p = cut; else q = cut;
    }
    line([toScreen(p), toScreen(q)]);
  };

  const LIGHT = [-0.42, 0.78, -0.46];
  // alpha fades the object out; marks is false where the selection corners don't belong
  const drawObject = (o, alpha = 1, marks = true) => {
    const mesh = o.mesh(time, o.k);
    const s = Math.sin(o.turn), c = Math.cos(o.turn);
    const world = mesh.v.map(([x, y, z]) => [x * c + z * s + o.pos[0], y + FLOOR, -x * s + z * c + o.pos[1]]);
    const pts = world.map((p) => project(p[0], p[1], p[2]));

    if (o.ring) {
      ctx.lineWidth = 1;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = o.k > 0.02 ? css(mix(rgb(C.muted), [90, 200, 120], o.k)) : C.muted;
      circle(o.pos[0], o.pos[1], o.ring);
      ctx.globalAlpha = 1;
    }

    const facing = s * sinY + c * cosY < 0 ? 1 : -1;
    const list = [];
    mesh.f.forEach((face, i) => {
      // back-face culling by the winding on screen
      let area = 0, depth = 0;
      for (let a = 0; a < face.length; a++) {
        const p = pts[face[a]], q = pts[face[(a + 1) % face.length]];
        area += p[0] * q[1] - q[0] * p[1];
        depth += p[2];
      }
      if (area <= 0 || face.some((j) => pts[j][2] < NEAR)) return;
      // parts mounted on a panel are drawn after it, or before it when seen from behind
      const layer = mesh.layer ? mesh.layer[i] * facing : 0;
      list.push([depth / face.length, face, i, layer]);
    });
    // seam segments are sorted in with the faces, so hills in front hide them
    if (mesh.seam) for (let i = 1; i < mesh.seam.length; i++) {
      const a = pts[mesh.seam[i - 1]], b = pts[mesh.seam[i]];
      if (behind([a, b])) continue;
      list.push([(a[2] + b[2]) / 2 - 0.075, null, 0, 0, a, b]);
    }
    list.sort((a, b) => a[3] - b[3] || b[0] - a[0]);

    ctx.lineWidth = 1;
    list.forEach(([, face, i, , a, b]) => {
      ctx.beginPath();
      if (!face) {
        ctx.strokeStyle = o.k > 0.5 ? "#ffffff" : C.signal;
        ctx.lineWidth = 2.6;
        ctx.globalAlpha = alpha;
        line([a, b]);
        stroke();
        ctx.lineWidth = 1;
        ctx.globalAlpha = 1;
        return;
      }
      const [p, q, r] = [world[face[0]], world[face[1]], world[face[2]]];
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], m = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const n = [u[1] * m[2] - u[2] * m[1], u[2] * m[0] - u[0] * m[2], u[0] * m[1] - u[1] * m[0]];
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      const lit = 0.5 + 0.5 * (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / len;
      const grey = mix(C.shade, C.lit, lit);
      const full = mesh.c[i].map((v) => v * (0.66 + 0.4 * lit)).map((v) => Math.min(255, v));
      ctx.fillStyle = css(o.k > 0.01 ? mix(grey, full, o.k) : grey);
      line(face.map((j) => pts[j]), true);
      ctx.globalAlpha = alpha;
      ctx.fill();
      ctx.globalAlpha = o.fine * (1 - 0.55 * o.k) * alpha;
      ctx.strokeStyle = C.ink;
      ctx.stroke();
      ctx.globalAlpha = 1;
      draws++;
      tris += face.length - 2;
    });

    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
    o.bounds = [x0, y0, x1, y1];

    if (marks && o === selected) {
      const L = 12;
      ctx.strokeStyle = C.signal;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      [[x0 - 9, y0 - 9, 1, 1], [x1 + 9, y0 - 9, -1, 1], [x0 - 9, y1 + 9, 1, -1], [x1 + 9, y1 + 9, -1, -1]].forEach(([x, y, dx, dy]) => {
        ctx.moveTo(x + dx * L, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * L);
      });
      stroke();
    }
  };

  // Labels float over their objects. The ones nearer the camera are placed first and
  // the rest move up out of the way, with a line back to the object.
  const placeLabels = (dt) => {
    const taken = [];
    objects
      .map((o) => ({ o, at: project(o.pos[0], FLOOR + o.top + 0.06, o.pos[1]) }))
      .sort((a, b) => a.at[2] - b.at[2])
      .forEach(({ o, at }) => {
        if (at[2] < NEAR) return;
        const L = o.label;
        const x = Math.min(w - L.w - 8, Math.max(8, at[0] - L.w / 2));
        let y = at[1] - L.h - 4;
        for (let guard = 0; guard < 6; guard++) {
          const hit = taken.find((t) => x < t.x + t.w + 6 && x + L.w + 6 > t.x && y < t.y + t.h + 2 && y + L.h + 2 > t.y);
          if (!hit) break;
          y = hit.y - L.h - 3;
        }
        y = Math.max(ceiling, y);
        taken.push({ x, y, w: L.w, h: L.h });
        const ease = L.placed && dt ? 1 - Math.exp(-dt * 14) : 1;
        L.x += (x - L.x) * ease;
        L.y += (y - L.y) * ease;
        o.link.style.transform = `translate(${L.x.toFixed(1)}px, ${L.y.toFixed(1)}px)`;
        if (!L.placed) { L.placed = true; o.link.style.visibility = "visible"; }
        if (at[1] - (L.y + L.h) > 12) {
          ctx.strokeStyle = C.muted;
          ctx.lineWidth = 1;
          ctx.beginPath();
          line([[at[0], at[1] + 2], [Math.min(L.x + L.w - 6, Math.max(L.x + 6, at[0])), L.y + L.h]]);
          stroke();
        }
      });
  };

  const render = (dt = 0) => {
    aim();
    draws = 0;
    tris = 0;
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    for (const [step, alpha] of [[0.275, 0.4], [1.1, 1]]) {
      ctx.strokeStyle = C.line;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let g = -GRID; g <= GRID + 1e-6; g += step) {
        segment([g, FLOOR, -GRID], [g, FLOOR, GRID]);
        segment([-GRID, FLOOR, g], [GRID, FLOOR, g]);
      }
      stroke();
    }
    ctx.globalAlpha = 1;

    // the axes, at the world origin
    ctx.lineWidth = 2;
    ctx.font = "700 11px Urbanist, system-ui, sans-serif";
    [["X", [0.32, FLOOR, 0], "#c8473f"], ["Y", [0, FLOOR + 0.32, 0], "#3f9a57"], ["Z", [0, FLOOR, 0.32], C.signal]].forEach(([name, p, colour]) => {
      const q = project(p[0], p[1], p[2]);
      ctx.strokeStyle = ctx.fillStyle = colour;
      ctx.beginPath();
      segment([0, FLOOR, 0], p);
      stroke();
      if (q[2] >= NEAR) ctx.fillText(name, q[0] + 4, q[1] - 4);
    });

    // while a project opens, everything but its object fades away
    const keep = 1 - ghost;
    if (keep > 0.01) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = C.muted;
      ctx.globalAlpha = 0.35 * keep;
      agents.forEach((a) => {
        if (a.trail.length < 2) return;
        const pts = a.trail.map(([x, z]) => project(x, FLOOR, z));
        if (behind(pts)) return;
        ctx.beginPath();
        line(pts);
        stroke();
      });
      ctx.globalAlpha = keep;
      ctx.fillStyle = C.ink;
      ctx.beginPath();
      agents.forEach((a) => {
        const s = 0.06, fx = Math.cos(a.h), fz = Math.sin(a.h);
        const pts = [
          project(a.x + fx * s * 1.6, FLOOR, a.z + fz * s * 1.6),
          project(a.x - fx * s - fz * s, FLOOR, a.z - fz * s + fx * s),
          project(a.x - fx * s + fz * s, FLOOR, a.z - fz * s - fx * s),
        ];
        if (!behind(pts)) line(pts, true);
      });
      ctx.fill();
      draws++;

      if (pointer) {
        ctx.strokeStyle = C.signal;
        ctx.globalAlpha = 0.6 * keep;
        circle(pointer[0], pointer[1], 0.5);
      }
      ctx.globalAlpha = 1;
    }

    const lifted = opening && opening.lifted ? opening.o : null;
    objects
      .map((obj) => [project(obj.pos[0], FLOOR, obj.pos[1])[2], obj])
      .sort((a, b) => b[0] - a[0])
      .forEach(([, obj]) => {
        const alpha = opening && obj === opening.o ? 1 : keep;
        if (obj !== lifted && alpha > 0.01) drawObject(obj, alpha);
      });
    if (lifted) drawLifted(lifted);
    placeLabels(dt);
  };

  // while the colours spread, the opened object is drawn above them, on a canvas of its own
  const drawLifted = (o) => {
    const { pen, layer, rect, dpr } = opening;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, layer.width, layer.height);
    pen.setTransform(dpr, 0, 0, dpr, rect.left * dpr, rect.top * dpr);
    const own = ctx;
    ctx = pen;
    drawObject(o, 1, false);
    ctx = own;
  };

  /* ---------- simulation ---------- */
  const stepAgents = (dt) => {
    agents.forEach((a) => {
      a.wander += (Math.random() - 0.5) * 3 * dt;
      let dx = Math.cos(a.h + a.wander * 0.6), dz = Math.sin(a.h + a.wander * 0.6), speed = 0.42;
      const push = (x, z, reach, force) => {
        const px = a.x - x, pz = a.z - z, d = Math.hypot(px, pz);
        if (d >= reach || d === 0) return false;
        dx += (px / d) * (reach - d) * force;
        dz += (pz / d) * (reach - d) * force;
        return true;
      };
      if (Math.max(Math.abs(a.x), Math.abs(a.z)) > GRID - 0.3) { dx -= a.x * 1.5; dz -= a.z * 1.5; }
      objects.forEach((o) => push(o.pos[0], o.pos[1], 0.72, 7));
      agents.forEach((b) => { if (b !== a) push(b.x, b.z, 0.3, 4); });
      if (pointer && push(pointer[0], pointer[1], 0.9, 8)) speed = 1.1;

      const turn = Math.atan2(dz, dx) - a.h;
      a.h += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 4);
      a.x += Math.cos(a.h) * speed * dt;
      a.z += Math.sin(a.h) * speed * dt;
      a.trail.push([a.x, a.z]);
      if (a.trail.length > 40) a.trail.shift();
    });
  };

  // once, shortly after the page opens, the projects light up one by one and settle back
  const introLit = (o, now) => {
    const t = (now - born) / 1000;
    return !reduced && t > 0.7 + objects.indexOf(o) * 0.28 && t < 3.9;
  };
  const isHot = (o, now) => o === hover || o === selected || o.pointed || o.focused || introLit(o, now);

  const tick = (now) => {
    const frame = now - last;
    const dt = Math.min(0.05, frame / 1000);
    last = now;
    if (!paused) { time += dt; stepAgents(dt); }
    if (orbit && !dragging && !opening) {
      swing += dt * SWING_SPEED;
      yaw += dt * SWING * SWING_SPEED * Math.cos(swing);
    }
    const flying = opening && !opening.landed;
    if (flying) fly(now);
    objects.forEach((o) => {
      const hot = isHot(o, now);
      o.k += ((hot ? 1 : 0) - o.k) * (1 - Math.exp(-dt * (hot ? 11 : 6)));
      if (o.k < 0.002) o.k = 0;
      o.link.classList.toggle("is-on", hot);
    });
    render(dt);
    if (flying) spread(now);

    fpsTime += frame; fpsFrames++; hudTime += frame;
    msAvg += (frame - msAvg) * 0.1;
    if (hudTime > 250) {
      hud.fps.textContent = Math.round(1000 / (fpsTime / fpsFrames));
      hud.ms.textContent = msAvg.toFixed(1) + " ms";
      hud.draws.textContent = draws;
      hud.tris.textContent = tris;
      fpsTime = fpsFrames = hudTime = 0;
    }
    raf = visible ? requestAnimationFrame(tick) : 0;
  };

  // with reduced motion there is no loop: draw one frame whenever something changes
  function wake() {
    if (!reduced || !w) return;
    objects.forEach((o) => {
      const hot = isHot(o, 0);
      o.k = hot ? 1 : 0;
      o.link.classList.toggle("is-on", hot);
    });
    render();
    hud.draws.textContent = draws;
    hud.tris.textContent = tris;
  }

  /* ---------- controls ---------- */
  const flag = (button, on) => {
    button.setAttribute("aria-pressed", String(on));
    button.querySelector("b").textContent = on ? "On" : "Off";
  };
  const setOrbit = (on) => { orbit = on; flag(hud.orbit, on); };
  const setPaused = (on) => { paused = on; flag(hud.pause, on); };
  const toggleTheme = () => document.querySelector(".theme-toggle").click();
  const syncTheme = () => { hud.theme.querySelector("b").textContent = document.documentElement.dataset.theme === "dark" ? "Dark" : "Light"; };
  const select = (o) => {
    selected = o;
    hud.selected.textContent = o ? o.name : "None";
    wake();
  };

  hud.orbit.addEventListener("click", () => setOrbit(!orbit));
  hud.pause.addEventListener("click", () => setPaused(!paused));
  hud.theme.addEventListener("click", toggleTheme);
  document.addEventListener("themechange", () => { readColours(); syncTheme(); wake(); });
  syncTheme();
  setOrbit(orbit);

  document.addEventListener("keydown", (e) => {
    if (opening) {
      // keys don't reach the page under the colours; after the first moments they skip to the end
      if (!opening.landed) e.preventDefault();
      if (!e.repeat) skip();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || !visible) return;
    if (e.target.closest("input, textarea, select, [contenteditable]")) return;
    const key = e.key.toLowerCase();
    if (key === "o") setOrbit(!orbit);
    else if (key === "p") setPaused(!paused);
    else if (key === "t") toggleTheme();
    else if (key === "escape" && selected) select(null);
  });

  const pick = (x, y) => {
    let best = null, bestDistance = Infinity;
    objects.forEach((o) => {
      if (!o.bounds) return;
      const [x0, y0, x1, y1] = o.bounds;
      if (x < x0 - 6 || x > x1 + 6 || y < y0 - 6 || y > y1 + 6) return;
      const d = Math.hypot(x - (x0 + x1) / 2, y - (y0 + y1) / 2);
      if (d < bestDistance) { bestDistance = d; best = o; }
    });
    return best;
  };
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  canvas.addEventListener("pointermove", (e) => {
    const [x, y] = local(e);
    if (dragging) {
      moved += Math.abs(e.clientX - dragX) + Math.abs(e.clientY - dragY);
      yaw += (e.clientX - dragX) * 0.006;
      pitch = Math.min(1.5, Math.max(0.12, pitch + (e.clientY - dragY) * 0.004));
      dragX = e.clientX; dragY = e.clientY;
    }
    if (e.pointerType === "mouse") { pointer = toFloor(x, y); hover = pick(x, y); }
    canvas.classList.toggle("is-dragging", dragging);
    canvas.style.cursor = !dragging && hover ? "pointer" : "";
    wake();
  });
  canvas.addEventListener("pointerleave", () => { pointer = null; hover = null; wake(); });
  canvas.addEventListener("pointerdown", (e) => {
    dragging = true; moved = 0; dragX = e.clientX; dragY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  const release = (e) => {
    if (dragging && moved < 5 && e.type === "pointerup" && !opening) {
      const hit = pick(...local(e));
      if (hit) openProject(hit);
      else select(null);
    }
    dragging = false;
    canvas.classList.remove("is-dragging");
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  /* ---------- opening a project ----------
     The camera frames the object the way an editor frames a selection, and the rest
     of the scene fades. The project's colours, the ones its cover in Work uses,
     spread out from behind the object until they fill the screen. The object comes
     at the camera and gives way to the project's name. Under the colours the page
     moves to the project, and the colours close down onto its heading, with the
     name settling into it. After the first moments a key or a click skips to the end. */
  const OPEN = {
    frame: 680,          // the camera turns to the object and moves in
    flood: [260, 460],   // the colours spread out from behind it: start, length
    dive: [500, 320],    // the object comes at the camera and fades
    name: [540, 280],    // the name comes into focus
    land: 840,           // the page moves to the project, out of sight
    settle: 640,         // the colours close onto the heading, then wipe off it
    hold: 450,           // skipping works from here on
  };
  const LANDING = "cubic-bezier(0.22, 1, 0.36, 1)";
  const viewport = canvas.closest(".viewport");
  const lerp = (a, b, t) => a + (b - a) * t;
  const span = (t, [start, length]) => Math.min(1, Math.max(0, (t - start) / length));
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const glide = (t) => 0.5 - Math.cos(Math.PI * t) / 2;   // the camera's move: gentle at both ends

  // where the words of a heading are on the screen, and on how many lines
  const textBox = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0);
    if (!rects.length) return null;
    const left = Math.min(...rects.map((r) => r.left)), right = Math.max(...rects.map((r) => r.right));
    const top = Math.min(...rects.map((r) => r.top)), bottom = Math.max(...rects.map((r) => r.bottom));
    return { left, right, top, bottom, width: right - left, lines: new Set(rects.map((r) => Math.round(r.bottom))).size };
  };

  // The name is set like the heading it turns into, and larger when that is one line
  // that still fits. Returns how much larger.
  const fitName = (name, heading, room) => {
    const style = getComputedStyle(heading);
    const size = parseFloat(style.fontSize);
    const box = textBox(heading);
    const oneLine = box && box.lines === 1;
    const grow = oneLine ? Math.min(1.45, Math.max(1, (room * 0.86) / box.width)) : 1;
    const spacing = parseFloat(style.letterSpacing);
    Object.assign(name.style, {
      fontFamily: style.fontFamily,
      fontWeight: style.fontWeight,
      fontSize: size * grow + "px",
      lineHeight: String(parseFloat(style.lineHeight) / size || 1.1),
      letterSpacing: spacing ? spacing / size + "em" : "normal",
    });
    if (!oneLine) {
      name.style.whiteSpace = "normal";
      name.style.width = heading.clientWidth + "px";
    }
    return grow;
  };

  function openProject(o) {
    if (opening) return;
    const hash = o.link.getAttribute("href");
    const section = document.getElementById(hash.slice(1));
    if (!section || !section.animate) { location.hash = hash; return; }
    const heading = section.querySelector("h2, h3");
    select(o);

    // the colours, a canvas for the object above them, and the name
    const el = document.createElement("div");
    el.className = "portal";
    el.setAttribute("aria-hidden", "true");
    const fill = document.createElement("div");
    fill.className = "portal-fill";
    const name = document.createElement("p");
    name.className = "portal-name";
    name.textContent = heading ? heading.textContent.trim() : o.name;
    const cover = document.querySelector(`.cover a[href="${hash}"]`);
    if (cover) {
      const style = getComputedStyle(cover.closest(".cover"));
      el.style.setProperty("--c", style.getPropertyValue("--c"));
      el.style.setProperty("--c2", style.getPropertyValue("--c2"));
    }
    el.append(fill, name);
    document.body.append(el);
    const vw = el.clientWidth, vh = el.clientHeight;
    const grow = heading ? fitName(name, heading, vw) : 1;
    name.style.left = (vw - name.offsetWidth) / 2 + "px";
    name.style.top = (vh - name.offsetHeight) / 2 + "px";

    const rect = canvas.getBoundingClientRect();
    // t0 is set by the first frame, so that frame is the start
    const op = (opening = { o, hash, section, heading, el, fill, name, grow, vw, vh, rect, t0: null, at: performance.now(), anims: [] });
    viewport.classList.add("is-opening");
    el.addEventListener("pointerdown", skip);
    // the page stays where it is until the colours have covered it
    const still = (e) => { if (!op.landed) e.preventDefault(); };
    el.addEventListener("wheel", still, { passive: false });
    el.addEventListener("touchmove", still, { passive: false });

    if (reduced) {
      // no camera move and no spreading: the colours and the name fade in, and out again
      const show = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease", fill: "forwards" });
      show.onfinish = land;
      op.anims = [show];
      return;
    }

    const dpr = Math.min(devicePixelRatio || 1, 2);
    const layer = document.createElement("canvas");
    layer.className = "portal-object";
    layer.width = Math.round(vw * dpr);
    layer.height = Math.round(vh * dpr);
    el.insertBefore(layer, name);
    const pen = layer.getContext("2d");
    pen.lineJoin = pen.lineCap = "round";
    fill.style.clipPath = "circle(0px at 50% 50%)";
    name.style.opacity = "0";

    // the view it is opened from, turned the short way round
    const [lookYaw, lookPitch, lookDist] = o.look;
    let toYaw = lookYaw ?? yaw + (orbit && Math.cos(swing) < 0 ? -0.35 : 0.35);
    toYaw += Math.round((yaw - toYaw) / (Math.PI * 2)) * Math.PI * 2;
    const centre = [o.pos[0], FLOOR + o.top * 0.5, o.pos[1]];
    Object.assign(op, {
      layer, pen, dpr, centre,
      from: { ...cam, yaw, pitch },
      // the object ends up in the middle of the screen
      to: {
        x: centre[0], y: centre[1], z: centre[2], dist: lookDist, zoom: 1.28,
        ox: vw / 2 - rect.left - cx, oy: vh / 2 - rect.top - cy, yaw: toYaw, pitch: lookPitch,
      },
    });
  }

  // the camera's part, before each frame is drawn
  function fly(now) {
    const op = opening;
    if (op.t0 === null) op.t0 = now;
    const t = now - op.t0;
    const k = glide(Math.min(1, Math.max(0, t / OPEN.frame)));
    ["x", "y", "z", "dist", "ox", "oy"].forEach((key) => { cam[key] = lerp(op.from[key], op.to[key], k); });
    cam.zoom = lerp(op.from.zoom, op.to.zoom, k) * (1 + 2.4 * span(t, OPEN.dive) ** 2);
    yaw = lerp(op.from.yaw, op.to.yaw, k);
    pitch = lerp(op.from.pitch, op.to.pitch, k);
    ghost = 1 - (1 - span(t, [0, 260])) ** 2;
    op.lifted = t >= OPEN.flood[0];
  }

  // the colours, the object's canvas and the name, once the frame is drawn
  function spread(now) {
    const op = opening, t = now - op.t0;
    if (op.lifted) {
      // a circle centred on the object, starting out hidden behind it
      const c = project(...op.centre);
      const x = c[0] + op.rect.left, y = c[1] + op.rect.top;
      const [x0, y0, x1, y1] = op.o.bounds;
      const r = lerp(0.35 * Math.max(x1 - x0, y1 - y0), Math.hypot(Math.max(x, op.vw - x), Math.max(y, op.vh - y)) + 2, span(t, OPEN.flood) ** 2);
      op.fill.style.clipPath = `circle(${r.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`;
      op.fill.style.setProperty("--x", x.toFixed(1) + "px");
      op.fill.style.setProperty("--y", y.toFixed(1) + "px");
      op.layer.style.opacity = String(1 - span(t, OPEN.dive) ** 1.5);
    }
    const n = easeInOut(span(t, OPEN.name));
    op.name.style.opacity = String(n);
    op.name.style.filter = n < 1 ? `blur(${((1 - n) * 10).toFixed(2)}px)` : "";
    op.name.style.transform = n < 1 ? `scale(${(1.04 - 0.04 * n).toFixed(4)})` : "";
    if (t >= OPEN.land) land();
  }

  function land() {
    const op = opening;
    if (!op || op.landed) return;
    op.landed = true;
    op.lifted = false;
    if (op.layer) op.layer.remove();
    op.fill.style.clipPath = "";
    Object.assign(op.name.style, { opacity: "", filter: "", transform: "" });

    // out of sight, go to the project in one step, to where the link would have scrolled
    const root = document.documentElement;
    if (location.hash !== op.hash) history.pushState(null, "", op.hash);
    root.style.scrollBehavior = "auto";
    op.section.scrollIntoView({ block: "start" });
    root.style.scrollBehavior = "";
    if (!op.section.hasAttribute("tabindex")) op.section.tabIndex = -1;
    op.section.focus({ preventScroll: true });

    // the viewport goes back to how it was before the click, ready for the way back
    Object.assign(cam, REST);
    if (op.from) { yaw = op.from.yaw; pitch = op.from.pitch; }
    ghost = 0;
    viewport.classList.remove("is-opening");
    objects.forEach((obj) => { obj.label.placed = false; });
    render();

    settle(op);
  }

  // the colours close down onto the heading while the name moves into it, then wipe off it
  function settle(op) {
    const { el, name, heading, vw, vh } = op;
    el.style.pointerEvents = "none";   // the page can be used as soon as it is there
    const hurry = () => op.anims.forEach((a) => a.finish());
    const done = () => {
      el.remove();
      removeEventListener("wheel", hurry);
      removeEventListener("touchstart", hurry);
      if (opening === op) opening = null;
    };
    addEventListener("wheel", hurry, { passive: true });
    addEventListener("touchstart", hurry, { passive: true });

    const box = heading && textBox(heading);
    if (reduced || !box || box.bottom < 0 || box.top > vh) {
      const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: reduced ? 120 : 0, easing: "ease", fill: "forwards" });
      fade.onfinish = done;
      op.anims = [fade];
      return;
    }

    const size = parseFloat(getComputedStyle(heading).fontSize);
    const top = Math.max(0, box.top - size * 0.06), bottom = Math.max(0, vh - box.bottom - size * 0.06);
    const left = Math.max(0, box.left - size * 0.12), right = Math.max(0, vw - box.right - size * 0.12);
    const inset = (l) => `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${l.toFixed(1)}px round 4px)`;
    const shut = el.animate([
      { clipPath: "inset(0px 0px 0px 0px round 0px)", easing: LANDING },
      { clipPath: inset(left), offset: 0.74, easing: "cubic-bezier(0.65, 0, 0.35, 1)" },
      { clipPath: inset(vw - right) },
    ], { duration: OPEN.settle, fill: "forwards" });

    const from = name.getBoundingClientRect(), to = heading.getBoundingClientRect(), s = 1 / op.grow;
    const dx = to.left + (from.width * s) / 2 - (from.left + from.width / 2);
    const dy = to.top + (from.height * s) / 2 - (from.top + from.height / 2);
    const move = name.animate(
      [{ transform: "none" }, { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s.toFixed(4)})` }],
      { duration: OPEN.settle * 0.74, easing: LANDING, fill: "forwards" },
    );
    shut.onfinish = done;
    op.anims = [shut, move];
  }

  function skip() {
    const op = opening;
    if (!op || performance.now() - op.at < OPEN.hold) return;
    land();
    op.anims.forEach((a) => a.finish());
  }

  addEventListener("resize", resize);
  resize();
  if (document.fonts) document.fonts.ready.then(resize);

  if (reduced) {
    hud.fps.textContent = hud.ms.textContent = "Idle";
    hud.orbit.hidden = hud.pause.hidden = true;
  } else {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    }).observe(canvas);
    raf = requestAnimationFrame(tick);
  }
})();
