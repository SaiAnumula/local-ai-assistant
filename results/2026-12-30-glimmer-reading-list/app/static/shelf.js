import * as THREE from "./vendor/three.module.js";

const $ = (id) => document.getElementById(id);
const wrap = $("shelf3d-wrap");
const view3d = $("shelf3d");
const mainEl = $("shelves");
const infoEl = $("shelf3d-info");

let renderer = null, scene = null, camera = null;
let groups = []; // {series, group, main, extras[], home: Vector3}
let focusIndex = 0, selected = null, animating = false;
let tweens = [];
let cardRects = new Map(); // series id -> DOMRect snapshot at entry
let rafId = null;
let lastNav = 0;
let built = false;

const BOOK_W = 1.15, BOOK_H = 1.75, BOOK_D = 0.30, SPACING = 1.45;
const SHELF_Y = -0.88;

function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

function tick(now) {
  rafId = null;
  if (!tweens.length) { renderer.render(scene, camera); return; }
  const remaining = [];
  for (const tw of tweens) {
    const t = Math.min(1, (now - tw.start) / tw.duration);
    tw.update(ease(t));
    if (t < 1) remaining.push(tw); else tw.done && tw.done();
  }
  tweens = remaining;
  renderer.render(scene, camera);
  if (tweens.length) rafId = requestAnimationFrame(tick);
}
function animate(duration, update, done) {
  tweens.push({ start: performance.now(), duration, update, done });
  if (!rafId) rafId = requestAnimationFrame(tick);
}
function tweenVec(obj, prop, to, duration, done) {
  const from = obj[prop].clone ? obj[prop].clone() : new THREE.Vector3(...obj[prop]);
  animate(duration, (t) => {
    obj[prop].lerpVectors(from, to, t);
  }, done);
}
function tweenScalar(get, set, to, duration, done) {
  const from = get();
  animate(duration, (t) => set(from + (to - from) * t), done);
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  return [c, c.getContext("2d")];
}
function canvasTexture(c) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function placeholderTexture(title) {
  const [c, ctx] = makeCanvas(256, 384);
  ctx.fillStyle = "#2b2119"; ctx.fillRect(0, 0, 256, 384);
  ctx.fillStyle = "#e8a33d"; ctx.fillRect(0, 0, 256, 8);
  ctx.fillStyle = "#f2ede6"; ctx.font = "bold 30px Georgia, serif";
  ctx.textAlign = "center";
  const lines = [];
  let line = "";
  for (const w of title.split(" ")) {
    if ((line + " " + w).length > 14 && line) { lines.push(line); line = w; }
    else line = line ? line + " " + w : w;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => ctx.fillText(l, 128, 160 + i * 38));
  return canvasTexture(c);
}
function spineTexture(title, vol) {
  const [c, ctx] = makeCanvas(128, 512);
  ctx.fillStyle = "#3a2c22"; ctx.fillRect(0, 0, 128, 512);
  ctx.fillStyle = "#e8a33d"; ctx.fillRect(0, 0, 128, 10); ctx.fillRect(0, 502, 128, 10);
  ctx.save(); ctx.translate(64, 256); ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = "#f2ede6"; ctx.font = "bold 34px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(`${title}${vol ? " — Vol " + vol : ""}`, 0, 12);
  ctx.restore();
  return canvasTexture(c);
}
function pageTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = "#e9e2d4"; ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(120,105,80,0.55)";
  for (let y = 4; y < 128; y += 6) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y); ctx.stroke(); }
  return canvasTexture(c);
}

function buildBook(series, volNum) {
  const geo = new THREE.BoxGeometry(BOOK_W, BOOK_H, BOOK_D);
  const coverMat = new THREE.MeshStandardMaterial({ map: placeholderTexture(series.title), roughness: 0.6 });
  const spineMat = new THREE.MeshStandardMaterial({ map: spineTexture(series.title, volNum), roughness: 0.7 });
  const pageMat = new THREE.MeshStandardMaterial({ map: pageTexture(), roughness: 0.9 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0x2b2119, roughness: 0.8 });
  // Box order: +x right (pages), -x left (spine), +y top (pages), -y bottom, +z front (cover), -z back
  const mesh = new THREE.Mesh(geo, [pageMat, spineMat, pageMat, backMat, coverMat, backMat]);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.userData.seriesId = series.id;
  if (series.cover) {
    // Load through our own server so WebGL never depends on AniList CORS.
    new THREE.TextureLoader().load(`/api/cover?url=${encodeURIComponent(series.cover)}`, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      coverMat.map = tex; coverMat.needsUpdate = true;
      if (renderer) renderer.render(scene, camera);
    }, undefined, () => { /* keep placeholder */ });
  }
  return mesh;
}

function buildScene() {
  if (renderer) { renderer.dispose(); wrap.innerHTML = ""; }
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  wrap.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x171412);
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0.6, 5.4);

  scene.add(new THREE.HemisphereLight(0xfff2e0, 0x332211, 0.85));
  const key = new THREE.DirectionalLight(0xffe8c0, 2.0);
  key.position.set(3, 5, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0005;
  key.shadow.camera.left = -8; key.shadow.camera.right = 8;
  key.shadow.camera.top = 6; key.shadow.camera.bottom = -4;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd0ff, 0.4);
  fill.position.set(-4, 2, 3);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 10),
    new THREE.MeshStandardMaterial({ color: 0x211d19, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.15;
  ground.receiveShadow = true;
  scene.add(ground);

  const seriesList = window.Glimmer ? window.Glimmer.series : [];
  groups = seriesList.map((s, i) => {
    const group = new THREE.Group();
    const home = new THREE.Vector3(i * SPACING, 0, 0);
    const main = buildBook(s, s.current_volume || 1);
    group.add(main);
    const extras = [];
    const extraCount = s.volumes_total ? Math.min(Math.max(s.volumes_total - 1, 0), 4) : 0;
    for (let v = 1; v <= extraCount; v++) {
      const b = buildBook(s, v);
      b.position.z = -0.34 * v;
      group.add(b);
      extras.push(b);
    }
    group.position.copy(home);
    scene.add(group);
    return { series: s, group, main, extras, home };
  });

  const plankLen = Math.max(3, groups.length * SPACING + 1.2);
  const plank = new THREE.Mesh(
    new THREE.BoxGeometry(plankLen, 0.14, 1.4),
    new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.85 })
  );
  plank.position.set((groups.length - 1) * SPACING / 2, SHELF_Y, -0.2);
  plank.castShadow = true; plank.receiveShadow = true;
  scene.add(plank);

  resize();
  built = true;
  renderer.render(scene, camera);
}

function resize() {
  if (!renderer) return;
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera); // resizing clears the buffer; redraw even when idle
}
new ResizeObserver(resize).observe(wrap);

function focusCamera(index, duration = 450) {
  if (!groups.length) return;
  focusIndex = Math.max(0, Math.min(groups.length - 1, index));
  const targetX = groups[focusIndex].home.x;
  const from = camera.position.clone();
  animate(duration, (t) => {
    camera.position.set(from.x + (targetX - from.x) * t, 0.6, 5.4);
    camera.lookAt(camera.position.x, 0, 0);
  });
}

function step(dir) {
  if (animating || selected || !groups.length) return;
  const now = performance.now();
  if (now - lastNav < 350) return;
  lastNav = now;
  focusCamera(focusIndex + dir);
}

let coverRects = new Map(); // series id -> {card, img} DOMRect snapshots at entry

// Project a world point to client (page) pixels via the real camera/canvas.
function projectToClient(v) {
  const r = wrap.getBoundingClientRect();
  const p = v.clone().project(camera);
  return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
}
// Inverse: unproject a client point onto a world plane at depth z.
function screenToWorld(clientX, clientY, depthZ) {
  const r = wrap.getBoundingClientRect();
  const nx = ((clientX - r.left) / r.width) * 2 - 1;
  const ny = -((clientY - r.top) / r.height) * 2 + 1;
  const vec = new THREE.Vector3(nx, ny, 0.5).unproject(camera);
  const dir = vec.sub(camera.position).normalize();
  const dist = (depthZ - camera.position.z) / dir.z;
  return camera.position.clone().add(dir.multiplyScalar(dist));
}
// Where a book must sit (and how big) to land exactly on its cover image.
// Height is solved iteratively: projection is non-linear in Y (tilted camera),
// so a linear scale estimate is off by several pixels.
function coverStartFor(entry) {
  const cx = entry.img.left + entry.img.width / 2;
  const cy = entry.img.top + entry.img.height / 2;
  const pos = screenToWorld(cx, cy, 3.0);
  let scale = 1;
  for (let i = 0; i < 4; i++) {
    const top = projectToClient(new THREE.Vector3(pos.x, pos.y + (BOOK_H * scale) / 2, pos.z));
    const bottom = projectToClient(new THREE.Vector3(pos.x, pos.y - (BOOK_H * scale) / 2, pos.z));
    scale *= entry.img.height / Math.abs(top.y - bottom.y);
  }
  return { pos, scale };
}

function enter3D() {
  if (!window.Glimmer) return;
  // Key fly-start positions by series id, not DOM order: the API sorts by
  // shelf alphabetically, the grid displays Reading first — they differ.
  cardRects = new Map();
  coverRects = new Map();
  document.querySelectorAll("#shelves .card").forEach((el) => {
    const id = Number(el.dataset.seriesId);
    if (!id) return;
    cardRects.set(id, el.getBoundingClientRect());
    const img = el.querySelector("img");
    coverRects.set(id, { card: el.getBoundingClientRect(), img: img ? img.getBoundingClientRect() : el.getBoundingClientRect() });
  });

  try {
    buildScene();
  } catch (e) {
    $("shelf3d-fallback").hidden = false;
    view3d.hidden = false;
    mainEl.hidden = false;
    return;
  }
  view3d.hidden = false;
  mainEl.hidden = true;
  setPressed(true);
  window.scrollTo({ top: 0, behavior: "instant" });
  // Park the camera on the first book first, so unprojecting covers is exact.
  if (groups.length) {
    camera.position.set(groups[0].home.x, 0.6, 5.4);
    camera.lookAt(groups[0].home.x, 0, 0);
  }
  // Fly books from their grid covers to the shelf. Covers above the canvas
  // unproject to world points above the view — books start off-canvas and
  // fly in, but their projected centres still match the covers exactly.
  const starts = [];
  groups.forEach((g, i) => {
    const entry = coverRects.get(g.series.id);
    const start = entry ? coverStartFor(entry) : { pos: new THREE.Vector3(g.home.x, 3.5, 3.0), scale: 1 };
    g.group.position.copy(start.pos);
    g.group.scale.setScalar(start.scale);
    const projected = projectToClient(g.group.position);
    const topP = projectToClient(new THREE.Vector3(start.pos.x, start.pos.y + (BOOK_H * start.scale) / 2, start.pos.z));
    const botP = projectToClient(new THREE.Vector3(start.pos.x, start.pos.y - (BOOK_H * start.scale) / 2, start.pos.z));
    starts.push({
      id: g.series.id, title: g.series.title,
      projectedX: projected.x, projectedY: projected.y,
      projectedHeight: Math.abs(topP.y - botP.y),
      coverX: entry ? entry.img.left + entry.img.width / 2 : null,
      coverY: entry ? entry.img.top + entry.img.height / 2 : null,
      coverHeight: entry ? entry.img.height : null,
    });
    setTimeout(() => {
      tweenVec(g.group, "position", g.home.clone(), 650);
      tweenScalar(() => g.group.scale.x, (v) => g.group.scale.setScalar(v), 1, 650);
    }, i * 70);
  });
  window.__glimmer3d.lastStarts = starts;
  focusCamera(0, 650);
}

function exit3D() {
  if (selected) putBack();
  if (window.Glimmer) window.Glimmer.load(); // grid shows the latest progress/ratings
  const rectsById = new Map();
  document.querySelectorAll("#shelves .card").forEach((el) => {
    const id = Number(el.dataset.seriesId);
    if (id) rectsById.set(id, el.getBoundingClientRect());
  });
  groups.forEach((g) => {
    const entry = coverRects.get(g.series.id);
    const target = entry ? coverStartFor(entry) : { pos: new THREE.Vector3(g.home.x, 3.5, 3.0), scale: 1 };
    g.coverTarget = target;
    tweenVec(g.group, "position", target.pos, 550);
    tweenScalar(() => g.group.scale.x, (v) => g.group.scale.setScalar(v), target.scale, 550);
  });
  if (groups.length) {
    setTimeout(() => {
      view3d.hidden = true;
      mainEl.hidden = false;
      setPressed(false);
    }, 600);
  } else {
    view3d.hidden = true;
    mainEl.hidden = false;
    setPressed(false);
  }
}

function setPressed(is3d) {
  $("view-3d-btn").setAttribute("aria-pressed", String(is3d));
  $("view-grid-btn").setAttribute("aria-pressed", String(!is3d));
}

function showInfo(g) {
  const s = g.series;
  $("shelf3d-title").textContent = s.title;
  $("shelf3d-meta").innerHTML = `<strong>${s.author || "Unknown author"}</strong>${s.format ? " · " + s.format : ""}${s.publication_status ? " · " + s.publication_status : ""}`;
  $("shelf3d-progress").innerHTML = `<strong>Progress:</strong> volume ${s.current_volume}${s.volumes_total ? " / " + s.volumes_total : ""}`;
  $("shelf3d-rating").innerHTML = `<strong>Rating:</strong> ${s.rating ? window.Glimmer.stars(s.rating) : "not rated yet"}`;
  $("shelf3d-notes").innerHTML = `<strong>Notes:</strong> ${s.notes ? s.notes.replace(/</g, "&lt;") : "no notes yet"}`;
  infoEl.hidden = false;
}

function pickUp(g) {
  if (selected || animating) return;
  selected = g;
  animating = true;
  showInfo(g); // unhide first so the panel's real rect can be measured
  const canvasR = wrap.getBoundingClientRect();
  const panelR = infoEl.getBoundingClientRect();
  const onRight = window.innerWidth >= 641;
  const free = onRight
    ? { x0: canvasR.left, y0: canvasR.top, x1: panelR.left - 12, y1: canvasR.bottom }
    : { x0: canvasR.left, y0: canvasR.top, x1: canvasR.right, y1: panelR.top - 12 };
  const fanStep = 0.5;
  // World bounding box of main book + fanned extras (local coords).
  const pts = [[0, 0]];
  for (let i = 0; i < g.extras.length; i++) pts.push([-fanStep * (i + 1), 0.1 * (i + 1)]);
  const minX = Math.min(...pts.map((p) => p[0] - BOOK_W / 2));
  const maxX = Math.max(...pts.map((p) => p[0] + BOOK_W / 2));
  const minY = Math.min(...pts.map((p) => p[1] - BOOK_H / 2));
  const maxY = Math.max(...pts.map((p) => p[1] + BOOK_H / 2));
  const bcx = (minX + maxX) / 2, bcy = (minY + maxY) / 2;
  // Project the bbox at scale 1 at the free-rect centre to get px-per-unit.
  const anchor = screenToWorld((free.x0 + free.x1) / 2, (free.y0 + free.y1) / 2, 3.0);
  const corners = [
    projectToClient(new THREE.Vector3(anchor.x + minX, anchor.y + minY, 3.0)),
    projectToClient(new THREE.Vector3(anchor.x + maxX, anchor.y + maxY, 3.0)),
  ];
  const pxW = Math.abs(corners[1].x - corners[0].x), pxH = Math.abs(corners[1].y - corners[0].y);
  const targetScale = Math.min((free.x1 - free.x0) / pxW, (free.y1 - free.y0) / pxH) * 0.94;
  const front = new THREE.Vector3(anchor.x - bcx * targetScale, anchor.y - bcy * targetScale, 3.0);
  tweenVec(g.group, "position", front, 550);
  tweenScalar(() => g.group.scale.x, (v) => g.group.scale.setScalar(v), targetScale, 550);
  tweenScalar(() => g.group.rotation.y, (v) => { g.group.rotation.y = v; }, -0.3, 550);
  // Fan to the LEFT, away from the info panel (right on desktop, bottom on phone).
  g.extras.forEach((b, i) => {
    const to = new THREE.Vector3(-fanStep * (i + 1), 0.1 * (i + 1), -0.15 * i);
    const from = b.position.clone();
    animate(550, (t) => {
      b.position.lerpVectors(from, to, t);
      b.rotation.y = 0.38 * (i + 1) * t;
    });
  });
  setTimeout(() => { animating = false; }, 560);
}

function putBack() {
  if (!selected) return;
  const g = selected;
  selected = null;
  animating = true;
  infoEl.hidden = true;
  tweenVec(g.group, "position", g.home.clone(), 550);
  tweenScalar(() => g.group.scale.x, (v) => g.group.scale.setScalar(v), 1, 550);
  tweenScalar(() => g.group.rotation.y, (v) => { g.group.rotation.y = v; }, 0, 550);
  tweenScalar(() => g.group.rotation.x, (v) => { g.group.rotation.x = v; }, 0, 550);
  g.extras.forEach((b, i) => {
    const from = b.position.clone();
    const to = new THREE.Vector3(0, 0, -0.34 * (i + 1));
    animate(550, (t) => {
      b.position.lerpVectors(from, to, t);
      b.rotation.y = (0.38 * (i + 1)) * (1 - t);
    });
  });
  setTimeout(() => { animating = false; }, 560);
}

// Raycasting: pick up on click (not drag), drag selected book to turn it.
let dragState = null;
function bindPointer() {
  const el = renderer.domElement;
  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  const pick = (e) => {
    const r = el.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const meshes = [];
    groups.forEach((g) => { g.group.traverse((o) => { if (o.isMesh) meshes.push(o); }); });
    const hits = ray.intersectObjects(meshes, false);
    if (!hits.length) return null;
    return groups.find((g) => g.group === hits[0].object.parent || g.group.children.includes(hits[0].object) || g.main === hits[0].object || g.extras.includes(hits[0].object)) || null;
  };
  el.addEventListener("pointerdown", (e) => {
    const g = pick(e);
    dragState = { x: e.clientX, y: e.clientY, g, dragging: false };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    if (!dragState || !selected || dragState.g !== selected) return;
    const dx = e.clientX - dragState.x, dy = e.clientY - dragState.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) dragState.dragging = true;
    if (dragState.dragging) {
      selected.group.rotation.y += (e.movementX || 0) * 0.008;
      selected.group.rotation.x = Math.max(-0.4, Math.min(0.4, selected.group.rotation.x + (e.movementY || 0) * 0.004));
      renderer.render(scene, camera);
    }
  });
  el.addEventListener("pointerup", (e) => {
    if (!dragState) return;
    const moved = Math.hypot(e.clientX - dragState.x, e.clientY - dragState.y);
    const wasDrag = dragState.dragging;
    const g = dragState.g;
    dragState = null;
    // A swipe (touch or mouse) that travelled is navigation, not a tap:
    // let the touch/wheel handler move one book and don't pick anything up.
    if (wasDrag || moved > 12) return;
    if (selected && g === selected) { putBack(); return; }
    if (g) {
      focusIndex = groups.indexOf(g);
      focusCamera(focusIndex, 250);
      setTimeout(() => pickUp(g), 260);
    }
  });
  el.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (selected) return;
    step(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  let touchStartX = null;
  el.addEventListener("touchstart", (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (touchStartX === null || selected) { touchStartX = null; return; }
    const dx = e.changedTouches[0].clientX - touchStartX;
    touchStartX = null;
    if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
  });
}
let pointerBound = false;

// Debug/testing hook (read-only).
window.__glimmer3d = {
  get groups() { return groups; },
  get selected() { return selected; },
  get focusIndex() { return focusIndex; },
  lastStarts: null,
  coverStartFor,
  // Project every book's centre and height; compare with its cover (px).
  measureLanding() {
    return groups.map((g) => {
      const entry = coverRects.get(g.series.id);
      const c = projectToClient(g.group.position);
      const top = projectToClient(new THREE.Vector3(g.group.position.x, g.group.position.y + (BOOK_H * g.group.scale.x) / 2, g.group.position.z));
      const bot = projectToClient(new THREE.Vector3(g.group.position.x, g.group.position.y - (BOOK_H * g.group.scale.x) / 2, g.group.position.z));
      return {
        id: g.series.id, title: g.series.title,
        projectedX: c.x, projectedY: c.y, projectedHeight: Math.abs(top.y - bot.y),
        coverX: entry ? entry.img.left + entry.img.width / 2 : null,
        coverY: entry ? entry.img.top + entry.img.height / 2 : null,
        coverHeight: entry ? entry.img.height : null,
      };
    });
  },
  // Every corner of every book in the picked-up group, in client px.
  measureFit() {
    if (!selected) return null;
    const canvas = wrap.getBoundingClientRect();
    const panel = infoEl.getBoundingClientRect();
    const corners = (mesh) => {
      mesh.updateWorldMatrix(true, false);
      const pts = [];
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
        const local = new THREE.Vector3(dx * BOOK_W / 2, dy * BOOK_H / 2, dz * BOOK_D / 2);
        pts.push(projectToClient(local.clone().applyMatrix4(mesh.matrixWorld)));
      }
      return pts;
    };
    return {
      canvas: { left: canvas.left, top: canvas.top, right: canvas.right, bottom: canvas.bottom },
      panel: { left: panel.left, top: panel.top, right: panel.right, bottom: panel.bottom },
      books: [selected.main, ...selected.extras].map((m) => corners(m)),
      plusVisible: (() => {
        const p = document.querySelector("#shelf3d-plus").getBoundingClientRect();
        return p.bottom <= panel.bottom && p.top >= panel.top && infoEl.scrollHeight <= infoEl.clientHeight + 1;
      })(),
    };
  },
};

// Rebind pointer handlers after each rebuild (renderer DOM is recreated).
const _origBuild = buildScene;
buildScene = function () {
  _origBuild();
  if (!pointerBound) { bindPointer(); pointerBound = true; }
  else {
    // bindPointer attaches to the new canvas; old canvas is discarded.
    bindPointer();
  }
};

document.addEventListener("keydown", (e) => {
  if (view3d.hidden) return;
  if (e.key === "Escape" && selected) { putBack(); return; }
  if (selected) return;
  if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
  if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
});
$("view-3d-btn").addEventListener("click", () => { if (view3d.hidden) enter3D(); });
$("view-grid-btn").addEventListener("click", () => { if (!view3d.hidden) exit3D(); });
$("shelf3d-putback").addEventListener("click", putBack);
$("shelf3d-close").addEventListener("click", putBack);
$("shelf3d-plus").addEventListener("click", async () => {
  if (!selected) return;
  try {
    const updated = await window.Glimmer.api(`/api/series/${selected.series.id}/progress`, {
      method: "POST", body: JSON.stringify({ delta: 1 }),
    });
    selected.series = updated;
    await window.Glimmer.load(); // refresh the grid's copy, or its Save would overwrite this
    showInfo(selected);
    window.Glimmer.toast(`${updated.title} — now on volume ${updated.current_volume}`);
  } catch (err) { window.Glimmer.toast(err.message); }
});