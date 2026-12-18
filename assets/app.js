import * as THREE from './vendor/three.module.min.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, html = '') => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (html) n.innerHTML = html;
  return n;
};
const SVGNS = 'http://www.w3.org/2000/svg';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isPhone = () => matchMedia('(max-width: 820px)').matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hasGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();

const D = await fetch('data/building.json').then(r => r.json());
const roomById = Object.fromEntries(D.rooms.map(r => [r.id, r]));
const plateById = Object.fromEntries(D.plates.map(p => [p.id, p]));
$('#disclaimer').textContent = D.project.disclaimer;

/* ---------- loader ---------- */
const loader = $('#loader');
const loadImg = src => new Promise(res => { const i = new Image(); i.onload = i.onerror = () => res(i); i.src = src; });
(async () => {
  const bar = $('#loaderBar');
  const list = [D.arrival.poster, D.explorer.images.dusk];
  let n = 0;
  await Promise.all(list.map(s => loadImg(s).then(() => { n++; bar.style.width = (n / list.length * 100) + '%'; })));
  await sleep(250);
  loader.classList.add('done');
})();

/* ---------- light states ---------- */
const TIMES = [[0, 14 * 60 + 30], [0.5, 18 * 60 + 45], [1, 21 * 60 + 30]];
function timeLabel(t) {
  const [a, b] = t <= .5 ? [TIMES[0], TIMES[1]] : [TIMES[1], TIMES[2]];
  const m = Math.round((a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0]))) / 5) * 5;
  const h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
  return `${((h + 11) % 12) + 1}:${mm} ${h >= 12 ? 'PM' : 'AM'}`;
}
function makeLayers(box, images, alt) {
  box.innerHTML = '';
  const imgs = D.light_states.map((s, i) => {
    const im = el('img', { src: images[s], alt: i === 1 ? alt : '', decoding: 'async', ...(i === 1 ? {} : { loading: 'lazy' }) });
    if (i === 0) im.className = 'base';
    box.append(im);
    return im;
  });
  return t => {
    imgs[0].style.opacity = 1;
    imgs[1].style.opacity = Math.min(1, t * 2);
    imgs[2].style.opacity = Math.max(0, (t - .5) * 2);
  };
}
function bindLight(input, out, apply) {
  const f = () => { const t = +input.value; apply(t); out.textContent = timeLabel(t); };
  input.addEventListener('input', f); f();
  return f;
}

/* ---------- arrival film (scroll scrub) ---------- */
const arrival = $('#arrival'), av = $('#arrivalVideo'), holdsBox = $('#holds');
const holds = D.arrival.holds.map((h, i) => {
  const n = el('div', { class: 'hold' }, `${i === 0 ? `<h1>${h.title}</h1>` : `<h2>${h.title}</h2>`}<p>${h.line}</p>`);
  holdsBox.append(n); return n;
});
function arrivalProgress() {
  const r = arrival.getBoundingClientRect();
  const span = r.height - innerHeight;
  return Math.min(1, Math.max(0, -r.top / span));
}
function setHolds(p) {
  let on = 0;
  D.arrival.holds.forEach((h, i) => { if (p >= h.at - .02) on = i; });
  holds.forEach((n, i) => n.classList.toggle('on', i === on));
  $('#scrollCue').style.opacity = p > .04 ? 0 : 1;
}
if (!reduced) {
  av.src = isPhone() ? D.arrival.film.replace('.mp4', '-sm.mp4') : D.arrival.film;
  let target = 0, cur = 0, ready = false;
  av.addEventListener('loadeddata', () => { ready = true; av.classList.add('ready'); av.pause(); });
  const tick = () => {
    const p = arrivalProgress();
    setHolds(p);
    av.style.opacity = ready ? Math.min(1, Math.max(0, (p - .008) / .03)) : 0;
    if (ready && av.duration) {
      target = p * (av.duration - 0.05);
      cur += (target - cur) * 0.18;
      if (Math.abs(av.currentTime - cur) > 1 / 60 && !av.seeking) av.currentTime = cur;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
} else {
  setHolds(0); addEventListener('scroll', () => setHolds(arrivalProgress()), { passive: true });
}

/* ---------- tower explorer ---------- */
const zonesSvg = $('#zones'), card = $('#zoneCard'), zoneList = $('#zoneList');
const applyExplorer = { f: null };
let zoneEls = [];
function buildExplorer() {
  const phone = isPhone();
  const imgs = phone ? D.explorer.phone : D.explorer.images;
  applyExplorer.f = makeLayers($('#explorerLayers'), imgs, 'The Solenne tower at dusk on the Dubai Water Canal');
  // phone image is an 860x1530 crop at x=930 of the 2720x1530 master
  const [W, H] = phone ? [860, 1530] : D.explorer.size;
  const map = phone ? ([x, y]) => [x * 2720 - 930, y * 1530] : ([x, y]) => [x * W, y * H];
  zonesSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  zonesSvg.innerHTML = '';
  zoneEls = D.explorer.zones.map(z => {
    const a = document.createElementNS(SVGNS, 'a');
    a.setAttribute('href', '#'); a.setAttribute('role', 'button');
    a.setAttribute('aria-label', `${z.label}, ${z.floors}`);
    a.dataset.zone = z.id;
    const poly = document.createElementNS(SVGNS, 'polygon');
    poly.setAttribute('points', z.polygon.map(map).map(p => p.join(',')).join(' '));
    poly.classList.add('outline');
    a.append(poly);
    (z.slices || []).forEach(sl => {
      const s = document.createElementNS(SVGNS, 'polygon');
      s.setAttribute('points', sl.map(map).map(p => p.join(',')).join(' '));
      s.classList.add('slice');
      s.addEventListener('mouseenter', () => s.classList.add('on'));
      s.addEventListener('mouseleave', () => s.classList.remove('on'));
      a.append(s);
    });
    zonesSvg.append(a);
    a.addEventListener('mouseenter', () => hotZone(z.id));
    a.addEventListener('focus', () => hotZone(z.id));
    a.addEventListener('mouseleave', () => hotZone(null));
    a.addEventListener('click', e => { e.preventDefault(); openZone(z); });
    return a;
  });
  bindLight($('#lightExplorer'), $('#lightExplorerOut'), t => applyExplorer.f(t));
}
D.explorer.zones.forEach(z => {
  const li = el('li');
  const b = el('button', { type: 'button', 'data-zone': z.id }, `<span>${z.label}</span><span>${z.floors}</span>`);
  b.addEventListener('mouseenter', () => hotZone(z.id));
  b.addEventListener('mouseleave', () => hotZone(null));
  b.addEventListener('click', () => openZone(z));
  li.append(b); zoneList.append(li);
});
let cardTimer;
function hotZone(id) {
  zoneEls.forEach(a => a.classList.toggle('hot', a.dataset.zone === id));
  zoneList.querySelectorAll('button').forEach(b => b.classList.toggle('hot', b.dataset.zone === id));
  clearTimeout(cardTimer);
  if (!id) { cardTimer = setTimeout(() => { if (!card.matches(':hover')) card.hidden = true; }, 260); return; }
  const z = D.explorer.zones.find(z => z.id === id);
  card.innerHTML = `<p class="zfloors">${z.floors}</p><h3>${z.label}</h3><ul>${z.facts.map(f => `<li>${f.replace(/ ~/g, "\u00a0~").replace(/ m²/g, "\u00a0m²")}</li>`).join('')}</ul>
    <div class="row">${z.journey ? `<button class="btn btn-solid" data-act="journey">Take the journey</button>` : ''}
    <button class="btn" data-act="floor">See the floor</button></div>`;
  card.querySelector('[data-act=journey]')?.addEventListener('click', () => startJourney(z.journey));
  card.querySelector('[data-act=floor]').addEventListener('click', () => goPlate(z.plate));
  card.hidden = false;
  const a = zoneEls.find(a => a.dataset.zone === id);
  const r = a.getBoundingClientRect(), f = $('#explorerFigure').getBoundingClientRect();
  const x = Math.min(r.right - f.left + 28, f.width - card.offsetWidth - 24);
  const y = Math.min(Math.max(r.top - f.top + r.height / 2 - card.offsetHeight / 2, 80), f.height - card.offsetHeight - 24);
  card.style.left = x + 'px'; card.style.top = y + 'px';
}
card.addEventListener('mouseleave', () => hotZone(null));
function openZone(z) { if (z.journey) startJourney(z.journey); else goPlate(z.plate); }
buildExplorer();
let wasPhone = isPhone();
addEventListener('resize', () => { if (isPhone() !== wasPhone) { wasPhone = isPhone(); buildExplorer(); } layoutPlate(); });

/* ---------- 360 viewer ---------- */
class Pano {
  constructor(stage, { onYaw } = {}) {
    this.stage = stage; this.onYaw = onYaw;
    this.lon = 180; this.lat = 0; this.fov = 75; this.vx = 0; this.vy = 0; this.active = false;
    if (!hasGL) return;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    stage.prepend(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.fov, 1, 1, 1100);
    const g = new THREE.SphereGeometry(500, 64, 32); g.scale(-1, 1, 1);
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.scene.add(new THREE.Mesh(g, this.mat));
    this.loader = new THREE.TextureLoader();
    this.bind(); this.resize();
    new ResizeObserver(() => this.resize()).observe(stage);
    const loop = () => { if (this.active) this.frame(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  bind() {
    const s = this.stage; let down = null;
    s.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, lon: this.lon, lat: this.lat, t: performance.now() }; s.setPointerCapture(e.pointerId); this.vx = this.vy = 0; this.touched = true; });
    s.addEventListener('pointermove', e => {
      if (!down) return;
      const k = this.fov / s.clientHeight;
      const nlon = down.lon - (e.clientX - down.x) * k, nlat = down.lat + (e.clientY - down.y) * k;
      this.vx = nlon - this.lon; this.vy = nlat - this.lat;
      this.lon = nlon; this.lat = Math.max(-80, Math.min(80, nlat));
    });
    const up = () => { down = null; };
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
    s.addEventListener('wheel', e => { e.preventDefault(); this.fov = Math.max(40, Math.min(90, this.fov + e.deltaY * .04)); this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }, { passive: false });
    s.tabIndex = 0;
    s.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
      if (d) { e.preventDefault(); this.lon += d[0]; this.lat = Math.max(-80, Math.min(80, this.lat + d[1])); }
    });
  }
  resize() {
    if (!this.renderer) return;
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  async load(lg, sm, yaw = 0) {
    this.lon = 180 + yaw; this.lat = 0;
    if (!this.renderer) return;
    const get = url => new Promise((res, rej) => this.loader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }, undefined, rej));
    const token = (this.token = Symbol());
    const small = await get(sm);
    if (token !== this.token) return;
    this.setTex(small);
    get(lg).then(t => { if (token === this.token) this.setTex(t); }).catch(() => {});
  }
  setTex(t) { const old = this.mat.map; this.mat.map = t; this.mat.needsUpdate = true; if (old) old.dispose(); }
  setFov(f) { this.fov = f; if (this.camera) { this.camera.fov = f; this.camera.updateProjectionMatrix(); } }
  /* scripted camera move: turn to yaw (degrees, 0 = image centre, + = right) and zoom to fov */
  tween({ yaw, fov = this.fov, ms = 2000 }) {
    this.touched = true; this.vx = this.vy = 0;
    const l0 = this.lon, f0 = this.fov, la0 = this.lat;
    let dl = ((180 + yaw - l0) % 360 + 540) % 360 - 180;
    const t0 = performance.now();
    return new Promise(res => {
      const step = now => {
        const k = Math.min(1, (now - t0) / ms), e = k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
        this.lon = l0 + dl * e; this.lat = la0 * (1 - e); this.setFov(f0 + (fov - f0) * e);
        if (k < 1 && this.tweening) requestAnimationFrame(step); else res();
      };
      this.tweening = true; requestAnimationFrame(step);
    });
  }
  frame() {
    if (!this.touched && !reduced) this.lon += 0.012;
    this.vx *= .92; this.vy *= .92;
    this.lon += this.vx * .5; this.lat = Math.max(-80, Math.min(80, this.lat + this.vy * .5));
    const phi = THREE.MathUtils.degToRad(90 - this.lat), th = THREE.MathUtils.degToRad(this.lon);
    this.camera.lookAt(500 * Math.sin(phi) * Math.cos(th), 500 * Math.cos(phi), 500 * Math.sin(phi) * Math.sin(th));
    this.renderer.render(this.scene, this.camera);
    if (this.onYaw) { const y = ((Math.round(this.lon - 180) % 360) + 360) % 360; if (y !== this.lastYaw) { this.lastYaw = y; this.onYaw(y); } }
  }
}

const viewer = $('#viewer'), fadeBlack = el('div', { class: 'fade-black' });
document.body.append(fadeBlack);
const vp = new Pano($('#viewerStage'), { onYaw: y => { $('#viewerCompass').textContent = `${y}° · 360° live view`; } });
let currentRoom = null, lastFocus = null;
const panoUrls = name => ({ lg: `media/pano/${name}.jpg`, sm: `media/pano/${name}-sm.jpg` });
const unitLabel = u => u ? D.units[u].type : null;
function plateForRoom(r) { return r.floor === 'G' ? 'P0' : r.unit === 'U3' ? 'P2' : 'P1'; }
async function openRoom(id, { fromBlack = false } = {}) {
  const r = roomById[id]; if (!r) return;
  currentRoom = r;
  if (viewer.hidden) { lastFocus = document.activeElement; viewer.hidden = false; requestAnimationFrame(() => viewer.classList.add('on')); document.documentElement.style.overflow = 'hidden'; }
  else if (!fromBlack) { fadeBlack.classList.add('on'); await sleep(350); }
  const u = panoUrls(r.pano);
  $('#viewerFallback').src = hasGL ? '' : `media/flat/${r.pano}.jpg`;
  $('#viewerFallback').alt = hasGL ? '' : r.label;
  $('#viewerFallback').hidden = hasGL;
  vp.touched = false; vp.active = true;
  await vp.load(u.lg, u.sm, 0);
  $('#viewerWhere').innerHTML = `<small>${[unitLabel(r.unit), r.floor === 'G' ? 'Ground' : r.floor].filter(Boolean).join(' · ')}</small>${r.label}`;
  const group = D.rooms.filter(x => x.floor === r.floor && (r.unit ? (x.unit === r.unit || (x.unit === null && r.unit !== 'U3')) : true));
  const pills = $('#roomPills'); pills.innerHTML = '';
  group.forEach(g => {
    const b = el('button', { class: 'tab', role: 'tab', 'aria-selected': String(g.id === r.id) }, g.label);
    b.addEventListener('click', () => g.id !== currentRoom.id && openRoom(g.id));
    pills.append(b);
  });
  $('#viewerHint').classList.remove('off'); setTimeout(() => $('#viewerHint').classList.add('off'), 2200);
  fadeBlack.classList.remove('on');
  $('#viewerClose').focus({ preventScroll: true });
}
function closeViewer() {
  viewer.classList.remove('on'); vp.active = false;
  setTimeout(() => { viewer.hidden = true; }, 400);
  document.documentElement.style.overflow = '';
  lastFocus?.focus?.({ preventScroll: true });
}
$('#viewerClose').addEventListener('click', closeViewer);
$('#viewerBook').addEventListener('click', () => closeViewer());
$('#viewerFloor').addEventListener('click', () => { const p = plateForRoom(currentRoom); closeViewer(); goPlate(p); });
addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#journey').hidden) endJourney(); else if (!viewer.hidden) closeViewer(); } });

/* ---------- floor explorer ---------- */
const plateTabs = $('#plateTabs'), plateFig = $('#plateFigure');
let plate = null, applyPlate = null;
D.plates.forEach(p => {
  const b = el('button', { class: 'tab', role: 'tab', 'aria-selected': 'false', 'data-plate': p.id }, `${p.label} <span style="opacity:.6">· ${p.floors}</span>`);
  b.addEventListener('click', () => selectPlate(p.id));
  plateTabs.append(b);
});
function selectPlate(id) {
  const p = plateById[id]; if (plate === p) return;
  const first = !plate;
  plate = p;
  plateTabs.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.plate === id)));
  const swap = () => {
    applyPlate = makeLayers($('#plateLayers'), p.images, `Cut-away of the ${p.label} at ${p.floors}`);
    applyPlate(+$('#lightPlate').value);
    const svg = $('#unitsSvg'); svg.setAttribute('viewBox', '0 0 1 1'); svg.setAttribute('preserveAspectRatio', 'none'); svg.innerHTML = '';
    p.units.forEach(u => {
      const poly = document.createElementNS(SVGNS, 'polygon');
      poly.setAttribute('points', u.polygon.map(q => q.join(',')).join(' ')); poly.dataset.unit = u.id; svg.append(poly);
    });
    p.hotspots.forEach(h => {   /* one outline per room, projected from the plan */
      if (!h.polygon) return;
      const poly = document.createElementNS(SVGNS, 'polygon');
      poly.setAttribute('points', h.polygon.map(q => q.join(',')).join(' ')); poly.dataset.room = h.room; poly.classList.add('room'); svg.append(poly);
    });
    const hs = $('#hotspots'); hs.innerHTML = '';
    p.hotspots.forEach(h => {
      const r = roomById[h.room];
      const b = el('button', { class: 'hotspot', type: 'button', 'aria-label': `Open ${r.label} in 360` }, `<b>${h.n}</b><span>${r.label}</span>`);
      b.style.left = h.xy[0] * 100 + '%'; b.style.top = h.xy[1] * 100 + '%';
      b.addEventListener('mouseenter', () => { hotRoom(h.room); new Image().src = panoUrls(r.pano).sm; });
      b.addEventListener('mouseleave', () => hotRoom(null));
      b.addEventListener('focus', () => hotRoom(h.room)); b.addEventListener('blur', () => hotRoom(null));
      b.addEventListener('click', () => zoomTo(h));
      hs.append(b);
    });
    const leg = $('#unitLegend'); leg.innerHTML = '';
    p.units.forEach(u => {
      const b = el('button', { class: 'tab', type: 'button' }, u.type);
      b.addEventListener('mouseenter', () => hotUnit(u.id)); b.addEventListener('mouseleave', () => hotUnit(null));
      b.addEventListener('click', () => openRoom(D.units[u.id].start));
      leg.append(b);
    });
    layoutPlate();
  };
  if (first) swap();
  else { plateFig.style.transition = 'opacity .4s'; plateFig.style.opacity = 0; setTimeout(() => { swap(); plateFig.style.opacity = 1; }, 400); }
}
function hotUnit(id) { $('#unitsSvg').querySelectorAll('polygon[data-unit]').forEach(p => p.classList.toggle('hot', p.dataset.unit === id)); }
function hotRoom(id) { $('#unitsSvg').querySelectorAll('polygon.room').forEach(p => p.classList.toggle('hot', p.dataset.room === id)); }
function layoutPlate() {
  if (!plate) return;
  const f = plateFig.getBoundingClientRect(), [W, H] = plate.size;
  const s = Math.min(f.width / W, f.height / H), w = W * s, h = H * s;
  for (const n of [$('#plateLayers'), $('#unitsSvg'), $('#hotspots')]) Object.assign(n.style, { left: (f.width - w) / 2 + 'px', top: (f.height - h) / 2 + 'px', width: w + 'px', height: h + 'px', right: 'auto', bottom: 'auto' });
}
async function zoomTo(h) {
  const parts = [$('#plateLayers'), $('#unitsSvg'), $('#hotspots')];
  if (!reduced) {
    plateFig.classList.add('zooming');
    parts.forEach(n => { n.style.transformOrigin = `${h.xy[0] * 100}% ${h.xy[1] * 100}%`; n.style.transform = 'scale(2.5)'; });
    await sleep(600);
  }
  await openRoom(h.room);
  parts.forEach(n => { n.style.transform = ''; });
  setTimeout(() => plateFig.classList.remove('zooming'), 650);
}
function goPlate(id) { selectPlate(id); $('#floors').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); }
bindLight($('#lightPlate'), $('#lightPlateOut'), t => applyPlate && applyPlate(t));
selectPlate('P2');

/* ---------- journeys ---------- */
const J = $('#journey'), vA = $('#journeyVideoA'), vB = $('#journeyVideoB');
let jRun = 0;
function playClip(src, line) {
  return new Promise(res => {
    const run = jRun;
    const on = vA.classList.contains('on') ? vB : vA, off = on === vA ? vB : vA;
    on.src = src; on.currentTime = 0;
    const go = () => {
      on.play().catch(() => {});
      on.classList.add('on'); setTimeout(() => off.classList.remove('on'), 360);
      if (line !== undefined) showLine(line);
    };
    on.addEventListener('canplay', go, { once: true });
    on.addEventListener('ended', () => res(run === jRun), { once: true });
    on.addEventListener('error', () => res(run === jRun), { once: true });
  });
}
function showLine(t) { const n = $('#journeyLine'); n.classList.remove('on'); if (!t) return; setTimeout(() => { n.textContent = t; n.classList.add('on'); }, 600); }
async function liftRide(core, floor) {
  const L = $('#lift'); $('#liftDoors').src = D.cores[core].doors; $('#liftLabel').textContent = D.cores[core].label;
  const f = $('#liftFloor'); f.textContent = 'G'; showLine('');
  L.hidden = false; await sleep(20); L.classList.add('on'); await sleep(500);
  const n = Math.min(floor, 30), dur = 1400;
  const t0 = performance.now();
  await new Promise(res => {
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      f.textContent = k === 0 ? 'G' : String(Math.max(1, Math.round(e * n)));
      if (k < 1) requestAnimationFrame(step); else { f.textContent = String(floor); res(); }
    };
    requestAnimationFrame(step);
  });
  await sleep(600);
  L.classList.remove('on'); await sleep(400); L.hidden = true;
}
/* Indoors the journey never cuts to a separately generated space: it moves the camera inside the
   room's own 360 (the same image the viewer shows), so every wall, door and lift is where the plan has it. */
const jStage = $('#journeyPano'), jp = new Pano(jStage);
function showPano(on) {
  jStage.classList.toggle('on', on);
  if (on) setTimeout(() => [vA, vB].forEach(v => { v.pause(); v.classList.remove('on'); }), 500);
}
async function panoStep(s, alive) {
  const u = panoUrls(s.pano);
  jp.tweening = false; jp.active = true; jp.touched = true; jp.setFov(s.fov || 70);
  await jp.load(u.lg, u.sm, s.yaw || 0);
  if (!alive()) return false;
  showPano(true); showLine(s.line || '');
  await sleep(450);
  for (const t of s.to || []) { await jp.tween(t); if (!alive()) return false; }
  return true;
}
async function startJourney(id) {
  const j = D.journeys[id]; if (!j) return;
  const final = j.room || j.steps.find(s => s.choice)?.choice.options.at(-1).room;
  if (reduced || !hasGL) return openRoom(final);
  const run = ++jRun;
  lastFocus = document.activeElement;
  J.hidden = false; document.documentElement.style.overflow = 'hidden';
  $('#journeyClose').onclick = () => { endJourney(); openRoom(final); };
  $('#journeyClose').focus({ preventScroll: true });
  const alive = () => run === jRun;
  j.steps.forEach(s => { if (s.pano) new Image().src = panoUrls(s.pano).sm; });
  for (const s of j.steps) {
    if (s.clip) { showPano(false); if (!(await playClip(s.clip, s.line ?? '')) || !alive()) return; }
    else if (s.pano) { if (!(await panoStep(s, alive))) return; }
    else if (s.lift) { await liftRide(s.lift, s.floor); if (!alive()) return; }
    else if (s.choice) {
      showLine('');
      const c = $('#choice'); c.innerHTML = `<p>${s.choice.prompt}</p><div></div>`;
      const pick = await new Promise(res => { s.choice.options.forEach((o, k) => {
        const b = el('button', { class: k ? 'btn btn-solid' : 'btn' }, o.label); b.onclick = () => res(o); c.lastChild.append(b);
      }); c.hidden = false; });
      c.hidden = true; if (!alive()) return;
      if (pick.yaw !== undefined) { await jp.tween({ yaw: pick.yaw, fov: 70, ms: 1600 }); await jp.tween({ yaw: pick.yaw, fov: 36, ms: 1300 }); }
      if (!alive()) return;
      return handToRoom(pick.room);
    }
  }
  handToRoom(j.room);
}
async function handToRoom(room) {
  fadeBlack.classList.add('on'); await sleep(350);
  endJourney(true);
  await openRoom(room, { fromBlack: true });
}
function endJourney(keepScrollLock) {
  jRun++;
  jp.tweening = false; jp.active = false; jStage.classList.remove('on');
  [vA, vB].forEach(v => { v.pause(); v.classList.remove('on'); v.removeAttribute('src'); v.load(); });
  $('#lift').hidden = true; $('#lift').classList.remove('on'); $('#choice').hidden = true; showLine('');
  J.hidden = true;
  if (!keepScrollLock) document.documentElement.style.overflow = '';
}

/* ---------- skyline (flat wide views, drag to pan) ---------- */
const skyStage = $('#skyStage');
skyStage.innerHTML = '';
const skyTrack = el('div', { class: 'sky-track' });
skyStage.append(skyTrack);
const skyImgs = {};
let skyX = 0, skyV = 0, skyDrag = null, skyOn = false, skyTouched = false, skyCur = null;
D.skyline.forEach(s => {
  const im = el('img', { alt: `The view from ${s.label}, dusk`, decoding: 'async', draggable: 'false' });
  im.dataset.src = s.view;
  skyImgs[s.id] = im; skyTrack.append(im);
});
function skyBounds() { const w = skyTrack.offsetWidth, sw = skyStage.clientWidth; return Math.max(0, w - sw); }
function skyApply() {
  const m = skyBounds(); skyX = Math.max(-m, Math.min(0, skyX));
  skyTrack.style.transform = `translate3d(${skyX}px,0,0)`;
  const k = m ? -skyX / m : .5, deg = Math.round(-55 + k * 110);
  $('#skyCompass').textContent = `${deg > 0 ? '+' : ''}${deg}° · ${Math.abs(deg) < 18 ? 'Burj Khalifa' : deg < 0 ? 'Towards the Gulf' : 'Downtown east'}`;
}
function selectSky(id) {
  $('#skyTabs').querySelectorAll('.tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.id === id)));
  Object.entries(skyImgs).forEach(([k, im]) => { if (k === id && !im.src) im.src = im.dataset.src; im.classList.toggle('on', k === id); });
  if (!skyCur) { const go = () => { skyX = -skyBounds() / 2; skyApply(); }; skyImgs[id].complete ? go() : skyImgs[id].addEventListener('load', go, { once: true }); }
  skyCur = id;
}
skyStage.addEventListener('pointerdown', e => { skyDrag = { x: e.clientX, sx: skyX }; skyV = 0; skyTouched = true; skyStage.setPointerCapture(e.pointerId); });
skyStage.addEventListener('pointermove', e => { if (!skyDrag) return; const n = skyDrag.sx + (e.clientX - skyDrag.x); skyV = n - skyX; skyX = n; skyApply(); });
const skyUp = () => { skyDrag = null; };
skyStage.addEventListener('pointerup', skyUp); skyStage.addEventListener('pointercancel', skyUp);
skyStage.tabIndex = 0;
skyStage.addEventListener('keydown', e => { const d = { ArrowLeft: 60, ArrowRight: -60 }[e.key]; if (d) { e.preventDefault(); skyX += d; skyApply(); } });
(function skyLoop() {
  if (skyOn && !skyDrag) {
    if (Math.abs(skyV) > .1) { skyX += skyV; skyV *= .92; skyApply(); }
    else if (!skyTouched && !reduced) { skyX -= .25; if (skyX <= -skyBounds()) skyTouched = true; skyApply(); }
  }
  requestAnimationFrame(skyLoop);
})();
addEventListener('resize', skyApply);
D.skyline.forEach(s => {
  const b = el('button', { class: 'tab', role: 'tab', 'aria-selected': 'false', 'data-id': s.id }, s.label);
  b.addEventListener('click', () => selectSky(s.id));
  $('#skyTabs').append(b);
});
new IntersectionObserver(([e]) => { skyOn = e.isIntersecting; if (e.isIntersecting && !skyCur) selectSky('mid'); }, { rootMargin: '300px' }).observe(skyStage);

/* ---------- compare ---------- */
const unitTabs = $('#unitTabs'), compare = $('#compare');
function selectUnit(id) {
  const u = D.units[id];
  unitTabs.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.id === id)));
  compare.innerHTML = `
    <figure class="photo swap"><img src="${u.flat}" alt="${u.type} residence, living room" loading="lazy"></figure>
    <figure class="plan swap"><img src="${u.plan}" alt="Floor plan of the ${u.type} residence" loading="lazy"></figure>
    <div class="facts swap">
      <dl><div><dt>Residence</dt><dd>${u.type}</dd></div><div><dt>Area (illustrative)</dt><dd>${u.area}</dd></div>
      <div><dt>Floors</dt><dd>${u.floors}</dd></div><div><dt>Arrival</dt><dd>${u.lift}</dd></div></dl>
      <div class="actions"><button class="btn" data-act="tour">Tour in 360°</button>
      <button class="btn btn-solid" data-act="journey">Take the journey</button></div>
    </div>`;
  compare.querySelector('[data-act=tour]').onclick = () => openRoom(u.start);
  compare.querySelector('[data-act=journey]').onclick = () => startJourney(id === 'U3' ? 'sky' : 'res');
}
Object.entries(D.units).forEach(([id, u]) => {
  const b = el('button', { class: 'tab', role: 'tab', 'aria-selected': 'false', 'data-id': id }, u.type);
  b.addEventListener('click', () => selectUnit(id));
  unitTabs.append(b);
});
selectUnit('U3');

/* ---------- nav + form ---------- */
const nav = $('#nav');
addEventListener('scroll', () => nav.classList.toggle('solid', scrollY > arrival.offsetHeight - innerHeight * 1.1), { passive: true });
const links = [...document.querySelectorAll('.pills a')];
new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
}), { threshold: .45 }).observe($('#explore'));
['#floors', '#view', '#residences'].forEach(s => {
  new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
  }), { threshold: .3 }).observe($(s));
});
$('#bookForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, note = $('#formNote');
  if (!f.checkValidity()) { note.textContent = 'Please add your name and a valid email.'; f.reportValidity(); return; }
  note.textContent = `Thank you, ${f.name.value.split(' ')[0]}. This is a concept, so nothing was sent — but this is where your viewing would be confirmed.`;
  f.reset();
});
