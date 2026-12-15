/* ============================================================
   Leffy / ليفي — Phase 1: 3D endless runner (mobile web)
   Everything is procedural: no external art, audio or fonts.
   ============================================================ */
import * as THREE from './three.module.min.js';

const CFG = {
  laneW: 2.35,
  laneX: [-2.35, 0, 2.35],
  roadHalf: 3.55,
  spawnZ: -155,
  killZ: 15,
  speedStart: 15,
  speedMax: 40,
  speedAccel: 0.42,
  gravity: 30,
  jumpV: 9.4,
  slideTime: 0.62,
  laneRate: 13,
  bannerH: 56,
};

const canvas = document.getElementById('c');
const el = {
  hud: document.getElementById('hud'),
  score: document.getElementById('score'),
  coins: document.getElementById('coins'),
  coinWrap: document.getElementById('coinWrap'),
  start: document.getElementById('start'),
  over: document.getElementById('over'),
  finalScore: document.getElementById('finalScore'),
  finalCoins: document.getElementById('finalCoins'),
  bestScore: document.getElementById('bestScore'),
  loader: document.getElementById('loader'),
  playBtn: document.getElementById('playBtn'),
  againBtn: document.getElementById('againBtn'),
  err: document.getElementById('err'),
};

/* ---------------- renderer ---------------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  el.err.style.display = 'flex';
  el.loader.classList.add('hide');
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x9fd0ee, 1);

const scene = new THREE.Scene();
const HORIZON = 0xf3d3a8;
scene.fog = new THREE.Fog(HORIZON, 55, 175);

const camera = new THREE.PerspectiveCamera(66, 1, 0.1, 420);

/* ---------------- lights ---------------- */
const hemi = new THREE.HemisphereLight(0xdff0ff, 0xc9a878, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d6, 1.5);
sun.position.set(-14, 26, 8);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xa8c8ff, 0.42);
fill.position.set(12, 8, -18);
scene.add(fill);

/* ---------------- material cache ---------------- */
const matCache = new Map();
function mat(color, opts) {
  const key = color + '|' + JSON.stringify(opts || 0);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial(Object.assign({ color }, opts || {}));
    matCache.set(key, m);
  }
  return m;
}
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0a0a12, transparent: true, opacity: 0.22, depthWrite: false });
const shadowGeo = new THREE.CircleGeometry(1, 18);

/* merge a list of {geo, matrix, color} into one vertex-coloured geometry,
   so a whole prop or vehicle costs a single draw call */
function mergeParts(parts) {
  const bufs = [];
  let total = 0;
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (part.matrix) g.applyMatrix4(part.matrix);
    const n = g.attributes.position.count;
    total += n;
    bufs.push({ g, n, color: new THREE.Color(part.color) });
  }
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  let o = 0;
  for (const b of bufs) {
    pos.set(b.g.attributes.position.array, o * 3);
    nor.set(b.g.attributes.normal.array, o * 3);
    for (let i = 0; i < b.n; i++) {
      col[(o + i) * 3] = b.color.r;
      col[(o + i) * 3 + 1] = b.color.g;
      col[(o + i) * 3 + 2] = b.color.b;
    }
    o += b.n;
    b.g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

const M4 = (x, y, z, rx, ry, rz, sx, sy, sz) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
  new THREE.Vector3(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz)
);

const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true });

function blobShadow(w, d) {
  const s = new THREE.Mesh(shadowGeo, shadowMat);
  s.rotation.x = -Math.PI / 2;
  s.scale.set(w, d, 1);
  s.position.y = 0.02;
  s.renderOrder = 1;
  return s;
}

/* ---------------- procedural textures ---------------- */
function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

/* sky: vertical gradient dome */
const skyTex = canvasTex(16, 256, (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0.00, '#2f7fd0');
  grd.addColorStop(0.34, '#69b2e6');
  grd.addColorStop(0.60, '#b6dcf2');
  grd.addColorStop(0.80, '#f7dcb4');
  grd.addColorStop(1.00, '#f3c894');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
});
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(320, 24, 16),
  new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
);
sky.renderOrder = -10;
scene.add(sky);

/* asphalt with lane markings; 1 repeat = 10 world units */
const roadTex = canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = '#41434c'; g.fillRect(0, 0, w, h);
  // speckle
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * w, y = Math.random() * h;
    const a = Math.random() * 0.06;
    g.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.6})`;
    g.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  // solid edge lines
  g.fillStyle = 'rgba(255,255,255,.72)';
  g.fillRect(w * 0.045, 0, 4, h);
  g.fillRect(w * 0.955 - 4, 0, 4, h);
  // dashed lane dividers (two per repeat)
  for (const u of [1 / 3, 2 / 3]) {
    for (let y = 0; y < h; y += h / 2) {
      g.fillStyle = 'rgba(255,255,255,.82)';
      g.fillRect(w * u - 3, y + 18, 6, h * 0.30);
    }
  }
});
roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
roadTex.repeat.set(1, 42);

const road = new THREE.Mesh(
  new THREE.PlaneGeometry(CFG.roadHalf * 2, 420),
  new THREE.MeshLambertMaterial({ map: roadTex })
);
road.rotation.x = -Math.PI / 2;
road.position.set(0, 0, -160);
scene.add(road);

/* sand ground beyond the road */
const groundTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#cda86e'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
});
groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
groundTex.repeat.set(24, 60);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(340, 460),
  new THREE.MeshLambertMaterial({ map: groundTex })
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -0.06, -160);
scene.add(ground);

/* sidewalks / curbs */
const curbMat = mat(0xb9b2a4);
for (const s of [-1, 1]) {
  const sw = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 420), curbMat);
  sw.position.set(s * (CFG.roadHalf + 0.75), 0.02, -160);
  scene.add(sw);
  const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 420), mat(0x8d8779));
  kerb.position.set(s * (CFG.roadHalf + 0.06), 0.05, -160);
  scene.add(kerb);
}

/* sun */
const sunTex = canvasTex(128, 128, (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, 'rgba(255,255,248,1)');
  grd.addColorStop(0.28, 'rgba(255,247,214,.9)');
  grd.addColorStop(0.6, 'rgba(255,232,175,.32)');
  grd.addColorStop(1, 'rgba(255,225,165,0)');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
});
const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, fog: false }));
sunGlow.scale.set(95, 95, 1);
sunGlow.position.set(-62, 54, -250);
scene.add(sunGlow);

/* ---------------- roadside props ---------------- */
const props = [];
const PROP_KINDS = ['palm', 'palm', 'palm', 'building', 'building', 'billboard', 'lamp'];

const palmGeo = (() => {
  const parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.15, 0.32, 4.8, 7), matrix: M4(0, 2.4, 0), color: 0x8a5a34 });
  const frond = new THREE.ConeGeometry(0.46, 2.9, 4, 1);
  frond.translate(0, 1.45, 0);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const m = new THREE.Matrix4().makeTranslation(0, 4.7, 0)
      .multiply(new THREE.Matrix4().makeRotationY(a))
      .multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2 - 0.28 - Math.random() * 0.18))
      .multiply(new THREE.Matrix4().makeScale(1, 1, 0.22));
    parts.push({ geo: frond, matrix: m, color: i % 2 ? 0x3f9c4a : 0x2f8340 });
  }
  parts.push({ geo: new THREE.SphereGeometry(0.3, 8, 6), matrix: M4(0, 4.65, 0), color: 0x2f7a38 });
  return mergeParts(parts);
})();

function makePalm() {
  return new THREE.Mesh(palmGeo, vcMat);
}

function buildingTex(base) {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, 'rgba(255,255,255,.12)');
    grd.addColorStop(1, 'rgba(0,0,0,.14)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    for (let y = 12; y < h - 10; y += 24) {
      for (let x = 9; x < w - 9; x += 21) {
        const r = Math.random();
        g.fillStyle = r > 0.79 ? 'rgba(255,242,196,.92)' : r > 0.6 ? 'rgba(122,152,182,.6)' : 'rgba(44,58,78,.65)';
        g.fillRect(x, y, 12, 14);
      }
    }
  });
}

function makeBuilding() {
  const g = new THREE.Group();
  const w = 4.5 + Math.random() * 5;
  const h = 6 + Math.random() * 8;
  const d = 4.5 + Math.random() * 4;
  const bases = ['#d9c39a', '#cbb491', '#e3cfae', '#bfa887', '#d2bda0', '#c9b7a4'];
  const tex = buildingTex(bases[(Math.random() * bases.length) | 0]);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 5)));
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ map: tex }));
  body.position.y = h / 2;
  g.add(body);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, 0.4, d * 1.05), mat(0xb3a58c));
  cap.position.y = h + 0.2;
  g.add(cap);
  if (Math.random() > 0.4) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.3, 1.1, d * 0.3), mat(0x9c9184));
    box.position.set(w * 0.15, h + 0.75, d * 0.1);
    g.add(box);
  }
  return g;
}

function makeBillboard() {
  const g = new THREE.Group();
  const frameGeo = (() => {
    const parts = [];
    for (const x of [-1.5, 1.5]) {
      parts.push({ geo: new THREE.BoxGeometry(0.18, 5.2, 0.18), matrix: M4(x, 2.6, 0), color: 0x6f7480 });
    }
    parts.push({ geo: new THREE.BoxGeometry(4.5, 2.4, 0.1), matrix: M4(0, 5.6, -0.06), color: 0x3b3f4a });
    return mergeParts(parts);
  })();
  g.add(new THREE.Mesh(frameGeo, vcMat));
  const panelTex = canvasTex(256, 128, (c, w, h) => {
    const cols = [['#ff6b5a', '#ffb03a'], ['#18b3a3', '#2f7fd0'], ['#7a4bd0', '#ff6b9d'], ['#f5a623', '#e94f37']];
    const [a, b] = cols[(Math.random() * cols.length) | 0];
    const grd = c.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, a); grd.addColorStop(1, b);
    c.fillStyle = grd; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      c.arc(28 + i * 52, 64, 14 + Math.random() * 10, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.fillRect(0, h - 18, w, 4);
  });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.1, 0.14), new THREE.MeshLambertMaterial({ map: panelTex }));
  panel.position.set(0, 5.6, 0);
  g.add(panel);
  return g;
}

const lampGeo = (() => {
  const parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.1, 0.14, 6.4, 6), matrix: M4(0, 3.2, 0), color: 0x5a6070 });
  parts.push({ geo: new THREE.BoxGeometry(1.5, 0.12, 0.12), matrix: M4(-0.75, 6.35, 0), color: 0x5a6070 });
  parts.push({ geo: new THREE.BoxGeometry(0.7, 0.16, 0.34), matrix: M4(-1.45, 6.28, 0), color: 0xfff2c0 });
  return mergeParts(parts);
})();

function makeLamp() {
  return new THREE.Mesh(lampGeo, vcMat);
}

const propBuilders = { palm: makePalm, building: makeBuilding, billboard: makeBillboard, lamp: makeLamp };

function spawnProp(kind, side, z) {
  const g = propBuilders[kind]();
  const dist = kind === 'building' ? 17 + Math.random() * 13 : kind === 'palm' ? 6.4 + Math.random() * 1.4 : 7.8;
  g.position.set(side * dist, 0, z);
  g.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  if (kind === 'building') g.rotation.y = 0;
  g.userData = { kind, side, z };
  scene.add(g);
  props.push(g);
  return g;
}

function initProps() {
  let z = -170;
  while (z < CFG.killZ + 20) {
    for (const side of [-1, 1]) {
      const kind = PROP_KINDS[(Math.random() * PROP_KINDS.length) | 0];
      const p = spawnProp(kind, side, z + (Math.random() - 0.5) * 6);
      p.userData.baseGap = kind === 'building' ? 16 : kind === 'palm' ? 11 : 34;
    }
    z += 9;
  }
}
initProps();

/* ============================================================
   Player — cartoon Egyptian girl built from primitives
   She faces -Z (away from the chase camera).
   ============================================================ */
const SKIN = 0xe0a878, HAIR = 0x2a1c17, SHIRT = 0x17b3a3, JEANS = 0x2f5aa8, SHOE = 0xfafafa, CORAL = 0xff6b5a;

function buildPlayer() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skinM = mat(SKIN), hairM = mat(HAIR), shirtM = mat(SHIRT), jeansM = mat(JEANS), shoeM = mat(SHOE), coralM = mat(CORAL);

  // torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.34, 4, 12), shirtM);
  torso.position.y = 1.02;
  torso.scale.set(1.05, 1, 0.82);
  body.add(torso);

  // waist band
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.19, 0.1, 12), jeansM);
  waist.position.y = 0.75;
  body.add(waist);

  // backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.2), coralM);
  pack.position.set(0, 1.04, 0.22);
  body.add(pack);
  const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.06), mat(0xff8f7d));
  packPocket.position.set(0, 0.96, 0.33);
  body.add(packPocket);

  // ---- head
  const head = new THREE.Group();
  head.position.set(0, 1.5, 0);
  body.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 16), skinM);
  skull.scale.set(1, 1.06, 0.98);
  head.add(skull);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 8), skinM);
  neck.position.y = -0.26;
  head.add(neck);

  // hair: cap + back mass + ponytail
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.265, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), hairM);
  cap.rotation.x = 0.16;
  cap.position.set(0, 0.028, 0.012);
  head.add(cap);
  const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), hairM);
  fringe.position.set(0.03, 0.115, -0.185);
  fringe.scale.set(1.05, 0.5, 0.55);
  fringe.rotation.z = -0.18;
  head.add(fringe);
  const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.235, 16, 12), hairM);
  backHair.position.set(0, -0.03, 0.11);
  backHair.scale.set(0.98, 0.95, 0.75);
  head.add(backHair);
  const pony = new THREE.Group();
  pony.position.set(0, 0.06, 0.21);
  const ponyTail = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 4, 8), hairM);
  ponyTail.position.set(0, -0.16, 0.05);
  ponyTail.rotation.x = -0.35;
  pony.add(ponyTail);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.028, 6, 10), coralM);
  band.position.set(0, 0.02, 0.03);
  band.rotation.x = Math.PI / 2;
  pony.add(band);
  head.add(pony);

  // headband
  const headband = new THREE.Mesh(new THREE.TorusGeometry(0.248, 0.032, 6, 20), coralM);
  headband.rotation.x = Math.PI / 2 - 0.34;
  headband.position.set(0, 0.075, 0.01);
  head.add(headband);

  // face (front = -Z)
  const eyeWhiteM = mat(0xffffff), eyeM = mat(0x241a16);
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), eyeWhiteM);
    w.position.set(sx * 0.088, 0.008, -0.221);
    w.scale.set(0.95, 1.15, 0.5);
    head.add(w);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), eyeM);
    p.position.set(sx * 0.09, 0.004, -0.243);
    p.scale.set(1, 1.1, 0.55);
    head.add(p);
    const lash = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.013, 0.02), eyeM);
    lash.position.set(sx * 0.09, 0.052, -0.232);
    lash.rotation.z = sx * 0.08;
    head.add(lash);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.016, 0.02), eyeM);
    brow.position.set(sx * 0.093, 0.096, -0.226);
    brow.rotation.z = sx * 0.12;
    head.add(brow);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), skinM);
    ear.position.set(sx * 0.235, -0.005, 0.015);
    ear.scale.set(0.5, 1, 0.8);
    head.add(ear);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.0075, 6, 12, Math.PI * 0.8), mat(0x9c4a3c));
  smile.position.set(0, -0.078, -0.231);
  smile.rotation.z = Math.PI + Math.PI * 0.1;
  head.add(smile);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.027, 8, 6), mat(0xd79c6e));
  nose.position.set(0, -0.026, -0.241);
  nose.scale.set(1, 0.8, 0.65);
  head.add(nose);

  // ---- limbs
  function limb(px, py, upperR, upperL, lowerR, lowerL, endGeo, endMat, endPos) {
    const pivot = new THREE.Group();
    pivot.position.set(px, py, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(upperR, upperL, 4, 8), skinM);
    upper.position.y = -(upperL / 2 + upperR * 0.5);
    pivot.add(upper);
    const joint = new THREE.Group();
    joint.position.y = -(upperL + upperR);
    pivot.add(joint);
    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(lowerR, lowerL, 4, 8), skinM);
    lower.position.y = -(lowerL / 2 + lowerR * 0.5);
    joint.add(lower);
    if (endGeo) {
      const end = new THREE.Mesh(endGeo, endMat);
      end.position.set(0, -(lowerL + lowerR * 1.4), 0);
      if (endPos) end.position.add(endPos);
      joint.add(end);
    }
    return { pivot, joint };
  }

  const legL = limb(0.13, 0.74, 0.095, 0.24, 0.08, 0.22, new THREE.BoxGeometry(0.15, 0.1, 0.3), shoeM, new THREE.Vector3(0, 0.03, -0.05));
  const legR = limb(-0.13, 0.74, 0.095, 0.24, 0.08, 0.22, new THREE.BoxGeometry(0.15, 0.1, 0.3), shoeM, new THREE.Vector3(0, 0.03, -0.05));
  body.add(legL.pivot, legR.pivot);
  // jean shorts over upper legs
  for (const lg of [legL, legR]) {
    const short = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.14, 4, 8), jeansM);
    short.position.y = -0.13;
    lg.pivot.add(short);
  }

  const armL = limb(0.255, 1.24, 0.072, 0.2, 0.062, 0.18, new THREE.SphereGeometry(0.072, 10, 8), skinM, new THREE.Vector3(0, 0.02, 0));
  const armR = limb(-0.255, 1.24, 0.072, 0.2, 0.062, 0.18, new THREE.SphereGeometry(0.072, 10, 8), skinM, new THREE.Vector3(0, 0.02, 0));
  body.add(armL.pivot, armR.pivot);
  // short sleeves
  for (const ar of [armL, armR]) {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.088, 0.12, 10), shirtM);
    sleeve.position.y = -0.07;
    ar.pivot.add(sleeve);
  }

  root.add(blobShadow(0.42, 0.5));
  root.userData = { body, head, pony, legL, legR, armL, armR, shadow: root.children[root.children.length - 1] };
  return root;
}

const player = buildPlayer();
player.position.set(0, 0, 0);
player.scale.setScalar(1.12);
scene.add(player);
const P = player.userData;

/* ============================================================
   Traffic, barriers, coins
   ============================================================ */
function carGeo(color) {
  const parts = [];
  parts.push({ geo: new THREE.BoxGeometry(1.68, 0.58, 3.2), matrix: M4(0, 0.62, 0), color });
  parts.push({ geo: new THREE.BoxGeometry(1.6, 0.26, 3.0), matrix: M4(0, 0.34, 0), color: 0x2b2f3a });
  parts.push({ geo: new THREE.BoxGeometry(1.5, 0.54, 1.66), matrix: M4(0, 1.14, -0.06), color });
  parts.push({ geo: new THREE.BoxGeometry(1.52, 0.4, 1.5), matrix: M4(0, 1.16, -0.06), color: 0x2b3f57 });
  parts.push({ geo: new THREE.BoxGeometry(1.46, 0.1, 1.4), matrix: M4(0, 1.43, -0.06), color });
  for (const [x, z] of [[0.84, 1.05], [-0.84, 1.05], [0.84, -1.05], [-0.84, -1.05]]) {
    parts.push({ geo: new THREE.CylinderGeometry(0.3, 0.3, 0.2, 10), matrix: M4(x, 0.3, z, 0, 0, Math.PI / 2), color: 0x22252e });
  }
  for (const x of [0.56, -0.56]) {
    parts.push({ geo: new THREE.BoxGeometry(0.34, 0.16, 0.08), matrix: M4(x, 0.72, 1.62), color: 0xfff3c0 });
    parts.push({ geo: new THREE.BoxGeometry(0.3, 0.13, 0.06), matrix: M4(x * 1.07, 0.74, -1.62), color: 0xd93b3b });
  }
  return mergeParts(parts);
}

function busGeo(color) {
  const parts = [];
  parts.push({ geo: new THREE.BoxGeometry(1.9, 1.35, 4.9), matrix: M4(0, 1.0, 0), color });
  parts.push({ geo: new THREE.BoxGeometry(1.84, 0.42, 4.7), matrix: M4(0, 0.32, 0), color: 0x2b2f3a });
  parts.push({ geo: new THREE.BoxGeometry(1.94, 0.5, 4.0), matrix: M4(0, 1.35, 0.1), color: 0x2b3f57 });
  parts.push({ geo: new THREE.BoxGeometry(1.96, 0.14, 4.4), matrix: M4(0, 0.86, 0), color: 0xf5e6c8 });
  parts.push({ geo: new THREE.BoxGeometry(1.7, 0.62, 0.08), matrix: M4(0, 1.3, 2.45), color: 0x35506b });
  for (const [x, z] of [[0.92, 1.55], [-0.92, 1.55], [0.92, -1.5], [-0.92, -1.5]]) {
    parts.push({ geo: new THREE.CylinderGeometry(0.36, 0.36, 0.22, 10), matrix: M4(x, 0.36, z, 0, 0, Math.PI / 2), color: 0x22252e });
  }
  for (const x of [0.62, -0.62]) {
    parts.push({ geo: new THREE.BoxGeometry(0.36, 0.18, 0.08), matrix: M4(x, 0.75, 2.46), color: 0xfff3c0 });
  }
  return mergeParts(parts);
}

function tukGeo(color) {
  const parts = [];
  parts.push({ geo: new THREE.BoxGeometry(1.05, 0.8, 1.5), matrix: M4(0, 0.62, 0.15), color });
  parts.push({ geo: new THREE.BoxGeometry(1.12, 0.1, 1.7), matrix: M4(0, 1.32, 0), color: 0x2b2f3a });
  for (const [x, z] of [[0.5, 0.68], [-0.5, 0.68], [0.5, -0.6], [-0.5, -0.6]]) {
    parts.push({ geo: new THREE.BoxGeometry(0.07, 0.72, 0.07), matrix: M4(x, 0.96, z), color: 0x2b2f3a });
  }
  parts.push({ geo: new THREE.BoxGeometry(0.9, 0.45, 0.06), matrix: M4(0, 0.95, 0.9), color: 0x35506b });
  parts.push({ geo: new THREE.CylinderGeometry(0.28, 0.28, 0.16, 10), matrix: M4(0, 0.28, 1.0, 0, 0, Math.PI / 2), color: 0x22252e });
  for (const x of [0.55, -0.55]) {
    parts.push({ geo: new THREE.CylinderGeometry(0.24, 0.24, 0.14, 10), matrix: M4(x, 0.24, -0.62, 0, 0, Math.PI / 2), color: 0x22252e });
  }
  parts.push({ geo: new THREE.SphereGeometry(0.1, 8, 6), matrix: M4(0, 0.85, 0.95), color: 0xfff3c0 });
  return mergeParts(parts);
}

const barrierGeom = (() => {
  const parts = [];
  for (let i = 0; i < 8; i++) {
    parts.push({ geo: new THREE.BoxGeometry(0.25, 0.62, 0.42), matrix: M4(-0.875 + i * 0.25, 0.5, 0), color: i % 2 ? 0xe8503a : 0xf4f4f4 });
  }
  for (const x of [-0.85, 0.85]) {
    parts.push({ geo: new THREE.BoxGeometry(0.14, 0.5, 0.5), matrix: M4(x, 0.25, 0), color: 0x9aa0ad });
  }
  return mergeParts(parts);
})();

const gateGeom = (() => {
  const parts = [];
  for (const x of [-1.05, 1.05]) {
    parts.push({ geo: new THREE.BoxGeometry(0.16, 2.2, 0.16), matrix: M4(x, 1.1, 0), color: 0x8d939f });
  }
  for (let i = 0; i < 9; i++) {
    parts.push({ geo: new THREE.BoxGeometry(0.245, 0.5, 0.3), matrix: M4(-0.98 + i * 0.245, 1.42, 0), color: i % 2 ? 0xe8503a : 0xf4f4f4 });
  }
  parts.push({ geo: new THREE.BoxGeometry(0.9, 0.34, 0.06), matrix: M4(0, 1.98, 0.1), color: 0xffd54a });
  return mergeParts(parts);
})();

/* ---------------- coins (instanced) ---------------- */
const MAX_COINS = 90;
const coinGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.075, 14);
coinGeo.rotateX(Math.PI / 2);
const coinMat = new THREE.MeshPhongMaterial({ color: 0xffc93c, emissive: 0x6b4300, shininess: 90, specular: 0xfff3c0 });
const coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, MAX_COINS);
coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
coinMesh.frustumCulled = false;
coinMesh.count = MAX_COINS;
scene.add(coinMesh);

const coins = [];
for (let i = 0; i < MAX_COINS; i++) coins.push({ active: false, x: 0, y: 0, z: 0, spin: Math.random() * 6.28 });
const dummy = new THREE.Object3D();
const zeroScale = new THREE.Matrix4().makeScale(0, 0, 0);
for (let i = 0; i < MAX_COINS; i++) coinMesh.setMatrixAt(i, zeroScale);
coinMesh.instanceMatrix.needsUpdate = true;

function spawnCoin(x, y, z) {
  for (let i = 0; i < MAX_COINS; i++) {
    if (!coins[i].active) {
      coins[i].active = true; coins[i].x = x; coins[i].y = y; coins[i].z = z;
      return coins[i];
    }
  }
  return null;
}

/* ============================================================
   Audio — 100% generated with the Web Audio API (zero file weight)
   Music is a step sequencer: tabla, riq, clap, bass, mizmar.
   ============================================================ */
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/* Hijaz on D — the "eastern" colour. One track per environment;
   adding a metro track later is just another entry here. */
const TRACKS = {
  highway: {
    bpm: 104,
    root: 38,                                  // D2
    dum: [0, 6, 8, 14],
    tak: [3, 11],
    clap: [4, 12],
    riq: [0, 2, 4, 6, 8, 10, 12, 14],
    bass: [[0, 0, 8], [8, 5, 8]],
    // [step(0-63), midi note, length in 16ths]
    melody: [
      [0, 74, 5], [6, 72, 2], [8, 70, 3], [12, 69, 3],
      [16, 67, 4], [20, 66, 2], [22, 67, 2], [24, 69, 5], [30, 70, 2],
      [32, 74, 4], [36, 72, 2], [38, 70, 2], [40, 69, 5], [46, 67, 2],
      [48, 66, 3], [52, 67, 2], [54, 69, 2], [56, 62, 7],
    ],
  },
};

const AUDIO = {
  ctx: null, master: null, musicBus: null, sfxBus: null, ambBus: null,
  noiseBuf: null, ready: false, started: false,
  musicOn: true, sfxOn: true, track: 'highway',
  timer: null, step: 0, nextTime: 0,
  amb: null, eng: null, hornTimer: 5,

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.85; this.master.connect(c.destination);
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.musicOn ? 0.30 : 0.0001; this.musicBus.connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = this.sfxOn ? 1 : 0.0001; this.sfxBus.connect(this.master);
    this.ambBus = c.createGain(); this.ambBus.gain.value = this.sfxOn ? 1 : 0.0001; this.ambBus.connect(this.master);
    const len = Math.floor(c.sampleRate * 2);
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.ready = true;
  },

  /* ---------------- music ---------------- */
  setTrack(name) {
    if (!TRACKS[name]) return;
    this.track = name;
    if (this.timer) this.startMusic();
  },
  startMusic() {
    if (!this.ready || !this.musicOn) return;
    this.stopScheduler();
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.08;
    this.timer = setInterval(() => this.schedule(), 60);
    this.schedule();
  },
  stopScheduler() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  },
  schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const T = TRACKS[this.track];
    const sixteenth = 60 / T.bpm / 4;
    const horizon = this.ctx.currentTime + 0.25;
    let guard = 0;
    while (this.nextTime < horizon && guard++ < 48) {
      this.playStep(this.step % 64, this.nextTime, T, sixteenth);
      this.step++;
      this.nextTime += sixteenth;
    }
  },
  playStep(i, t, T, sixteenth) {
    const bar = i % 16;
    if (T.dum.indexOf(bar) >= 0) this.tablaDum(t);
    if (T.tak.indexOf(bar) >= 0) this.tablaTak(t);
    if (T.clap.indexOf(bar) >= 0) this.clap(t);
    if (T.riq.indexOf(bar) >= 0) this.riq(t);
    for (let k = 0; k < T.bass.length; k++) {
      const [st, deg, dur] = T.bass[k];
      if (st === i) this.bassNote(t, midiHz(T.root + deg), dur * sixteenth);
    }
    for (let k = 0; k < T.melody.length; k++) {
      const [st, m, dur] = T.melody[k];
      if (st === i) this.mizmar(t, midiHz(m), Math.max(0.12, dur * sixteenth * 0.94));
    }
  },

  tablaDum(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(155, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.17);
    g.gain.setValueAtTime(0.85, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
    o.connect(g).connect(this.musicBus);
    o.start(t); o.stop(t + 0.26);
  },
  tablaTak(t) {
    const c = this.ctx, src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf; src.playbackRate.value = 1.7;
    bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.2;
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07);
    src.connect(bp).connect(g).connect(this.musicBus);
    src.start(t); src.stop(t + 0.09);
  },
  clap(t) {
    const c = this.ctx, src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf; src.playbackRate.value = 1.2;
    bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 0.9;
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.1);
    src.connect(bp).connect(g).connect(this.musicBus);
    src.start(t); src.stop(t + 0.12);
  },
  riq(t) {
    const c = this.ctx, src = c.createBufferSource(), hp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf; src.playbackRate.value = 2.4;
    hp.type = 'highpass'; hp.frequency.value = 6500;
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
    src.connect(hp).connect(g).connect(this.musicBus);
    src.start(t); src.stop(t + 0.06);
  },
  bassNote(t, freq, dur) {
    const c = this.ctx, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    lp.type = 'lowpass'; lp.frequency.value = 420;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(0.12, dur));
    o.connect(lp).connect(g).connect(this.musicBus);
    o.start(t); o.stop(t + Math.max(0.12, dur) + 0.05);
  },
  mizmar(t, freq, dur) {
    const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter();
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    const lfo = c.createOscillator(), lfoG = c.createGain();
    o1.type = 'sawtooth'; o1.frequency.value = freq;
    o2.type = 'sawtooth'; o2.frequency.value = freq * 1.006;
    lfo.frequency.value = 5.4; lfoG.gain.value = freq * 0.006;
    lfo.connect(lfoG); lfoG.connect(o1.frequency); lfoG.connect(o2.frequency);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1000, t);
    lp.frequency.linearRampToValueAtTime(2700, t + 0.07);
    lp.frequency.linearRampToValueAtTime(1500, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.045);
    g.gain.setValueAtTime(0.115, t + Math.max(0.06, dur * 0.72));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o1.connect(lp); o2.connect(lp); lp.connect(g).connect(this.musicBus);
    o1.start(t); o2.start(t); lfo.start(t);
    const end = t + dur + 0.06;
    o1.stop(end); o2.stop(end); lfo.stop(end);
  },

  /* ---------------- sfx ---------------- */
  blip(t, f1, f2, dur, vol, type) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t); o.stop(t + dur + 0.02);
  },
  coin() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.blip(t, 1150, 1500, 0.06, 0.075, 'triangle');
    this.blip(t + 0.055, 1720, 2000, 0.07, 0.055, 'triangle');
  },
  jump() { if (this.ready) this.blip(this.ctx.currentTime, 300, 720, 0.13, 0.06, 'sine'); },
  slide() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf; src.playbackRate.value = 0.8;
    bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.exponentialRampToValueAtTime(500, t + 0.2);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
    src.connect(bp).connect(g).connect(this.sfxBus);
    src.start(t); src.stop(t + 0.24);
  },
  crash() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf;
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.35);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    src.connect(lp).connect(g).connect(this.sfxBus);
    src.start(t); src.stop(t + 0.44);
    this.blip(t, 110, 42, 0.3, 0.22, 'sine');
  },

  /* ---------------- ambience + traffic ---------------- */
  startAmbience() {
    if (!this.ready || this.amb) return;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 75;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.8;
    const g = c.createGain(); g.gain.value = 0.0001;
    src.connect(hp).connect(lp).connect(g).connect(this.ambBus);
    src.start();
    g.gain.setTargetAtTime(0.03, c.currentTime, 0.5);
    this.amb = { src, lp, g };
  },
  stopAmbience() {
    if (!this.amb) return;
    const c = this.ctx, { src, g } = this.amb;
    try {
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setTargetAtTime(0.0001, c.currentTime, 0.08);
      src.stop(c.currentTime + 0.35);
    } catch (e) {}
    this.amb = null;
  },
  startEngine() {
    if (!this.ready || this.eng) return;
    const c = this.ctx;
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 62;
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 31;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const g = c.createGain(); g.gain.value = 0.0001;
    o1.connect(lp); o2.connect(lp); lp.connect(g).connect(this.sfxBus);
    o1.start(); o2.start();
    this.eng = { o1, o2, lp, g };
  },
  stopEngine() {
    if (!this.eng) return;
    const c = this.ctx, e = this.eng;
    try {
      e.g.gain.setTargetAtTime(0.0001, c.currentTime, 0.05);
      e.o1.stop(c.currentTime + 0.3); e.o2.stop(c.currentTime + 0.3);
    } catch (err) {}
    this.eng = null;
  },
  setEngine(p) {
    if (!this.eng) return;
    const t = this.ctx.currentTime;
    this.eng.g.gain.setTargetAtTime(0.0001 + p * 0.075, t, 0.08);
    this.eng.o1.frequency.setTargetAtTime(58 + p * 72, t, 0.12);
    this.eng.o2.frequency.setTargetAtTime(29 + p * 36, t, 0.12);
    this.eng.lp.frequency.setTargetAtTime(300 + p * 950, t, 0.12);
  },
  horn() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2400;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.085, t + 0.02);
    g.gain.setValueAtTime(0.085, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    g.connect(lp).connect(this.sfxBus);
    for (const f of [392, 466]) {
      const o = c.createOscillator();
      o.type = 'square'; o.frequency.value = f;
      o.connect(g); o.start(t); o.stop(t + 0.36);
    }
  },

  update(dt, playing, speed, nearestZ) {
    if (!this.ready) return;
    if (playing) {
      if (!this.amb) this.startAmbience();
      if (!this.eng) this.startEngine();
      const p = nearestZ == null ? 0 : THREE.MathUtils.clamp(1 - Math.abs(nearestZ) / 45, 0, 1);
      this.setEngine(p);
      if (this.amb) {
        const t = this.ctx.currentTime;
        this.amb.lp.frequency.setTargetAtTime(300 + speed * 14, t, 0.25);
        this.amb.g.gain.setTargetAtTime(0.016 + Math.min(0.05, speed * 0.0013), t, 0.25);
      }
      this.hornTimer -= dt;
      if (this.hornTimer <= 0) {
        this.hornTimer = 5 + Math.random() * 7;
        if (p > 0.22) this.horn();
      }
    } else {
      this.stopAmbience();
      this.stopEngine();
    }
  },

  /* ---------------- toggles ---------------- */
  setMusic(on) {
    this.musicOn = !!on;
    if (this.ready) this.musicBus.gain.setTargetAtTime(this.musicOn ? 0.30 : 0.0001, this.ctx.currentTime, 0.05);
    if (!this.musicOn) this.stopScheduler();
    else if (this.started) this.startMusic();
  },
  setSfx(on) {
    this.sfxOn = !!on;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.sfxBus.gain.setTargetAtTime(this.sfxOn ? 1 : 0.0001, t, 0.05);
    this.ambBus.gain.setTargetAtTime(this.sfxOn ? 1 : 0.0001, t, 0.05);
  },
  pause() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); },
  resume() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.timer) this.nextTime = this.ctx.currentTime + 0.08;
  },
};

const sfx = AUDIO;   // call sites use sfx.coin() / sfx.jump() / ...

/* toggles: remembered locally, never autoplay */
const musicBtn = document.getElementById('musicBtn');
const sfxBtn = document.getElementById('sfxBtn');
function readPref(key, dflt) {
  try { const v = localStorage.getItem(key); return v === null ? dflt : v === '1'; } catch (e) { return dflt; }
}
function writePref(key, val) { try { localStorage.setItem(key, val ? '1' : '0'); } catch (e) {} }
AUDIO.musicOn = readPref('leffy.music', true);
AUDIO.sfxOn = readPref('leffy.sfx', true);
function paintToggles() {
  musicBtn.setAttribute('aria-pressed', AUDIO.musicOn ? 'true' : 'false');
  sfxBtn.setAttribute('aria-pressed', AUDIO.sfxOn ? 'true' : 'false');
}
musicBtn.addEventListener('click', () => {
  AUDIO.init();
  AUDIO.setMusic(!AUDIO.musicOn);
  writePref('leffy.music', AUDIO.musicOn);
  paintToggles();
});
sfxBtn.addEventListener('click', () => {
  AUDIO.init();
  AUDIO.setSfx(!AUDIO.sfxOn);
  writePref('leffy.sfx', AUDIO.sfxOn);
  paintToggles();
});
paintToggles();

/* ============================================================
   Game state
   ============================================================ */
const CAR_COLORS = [0xe94f37, 0x2f7fd0, 0xf5a623, 0x18b3a3, 0xd94f8a, 0x7a4bd0, 0xf2f2f2, 0x2b2f3a];
const BUS_COLORS = [0xf5f0e6, 0x2f7fd0, 0xe94f37, 0xffd54a];
const TUK_COLORS = [0x2fae6a, 0xf5a623, 0x18b3a3];

const state = {
  mode: 'ready',            // ready | playing | crash | over
  t: 0, dist: 0, speed: 8,
  score: 0, coins: 0,
  lane: 1, x: 0, y: 0, vy: 0, sliding: 0,
  best: 0, crashT: 0, shake: 0,
  rowTimer: 0, coinTimer: 0, nearestZ: null,
  lean: 0,
};

try { state.best = parseInt(localStorage.getItem('leffy.best') || '0', 10) || 0; } catch (e) { state.best = 0; }

const obstacles = [];
const pools = new Map();          // "type:variant" -> mesh[]

const OBSTACLE_SPEC = {
  car:      { variants: () => CAR_COLORS.map(carGeo),  halfW: 0.92, halfD: 1.72, rule: 'dodge', sw: 1.0, sd: 1.8 },
  microbus: { variants: () => BUS_COLORS.map(busGeo),  halfW: 1.02, halfD: 2.55, rule: 'dodge', sw: 1.1, sd: 2.5 },
  tuktuk:   { variants: () => TUK_COLORS.map(tukGeo),  halfW: 0.66, halfD: 1.1,  rule: 'dodge', sw: 0.65, sd: 0.95 },
  barrier:  { variants: () => [barrierGeom],           halfW: 1.0,  halfD: 0.4,  rule: 'jump',  sw: 1.0, sd: 0.35 },
  gate:     { variants: () => [gateGeom],              halfW: 1.1,  halfD: 0.32, rule: 'slide', sw: 1.1, sd: 0.4 },
};
const geoCache = {};

function takeObstacle(type) {
  const spec = OBSTACLE_SPEC[type];
  if (!geoCache[type]) geoCache[type] = spec.variants();
  const list = geoCache[type];
  const vi = (Math.random() * list.length) | 0;
  const key = type + ':' + vi;
  let arr = pools.get(key);
  if (!arr) { arr = []; pools.set(key, arr); }
  let mesh = arr.pop();
  if (!mesh) {
    mesh = new THREE.Mesh(list[vi], vcMat);
    mesh.add(blobShadow(spec.sw, spec.sd));
  }
  mesh.visible = true;
  scene.add(mesh);
  const o = { type, key, mesh, x: 0, z: 0, halfW: spec.halfW, halfD: spec.halfD, rule: spec.rule, active: true };
  obstacles.push(o);
  return o;
}

function releaseObstacle(o) {
  o.active = false;
  o.mesh.visible = false;
  scene.remove(o.mesh);
  const arr = pools.get(o.key);
  if (arr) arr.push(o.mesh);
}

function clearWorld() {
  for (const o of obstacles) if (o.active) releaseObstacle(o);
  obstacles.length = 0;
  for (const c of coins) c.active = false;
}

/* ---------------- spawning ---------------- */
function spawnRow() {
  const lanes = [0, 1, 2];
  // shuffle
  for (let i = 2; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }

  const twoBlock = Math.random() < 0.34 + Math.min(0.26, state.speed / 130);
  const nBlocked = twoBlock ? 2 : 1;
  const blocked = lanes.slice(0, nBlocked);
  const free = lanes.slice(nBlocked);

  for (const lane of blocked) {
    const r = Math.random();
    let type;
    if (r < 0.14) type = 'barrier';
    else if (r < 0.26) type = 'gate';
    else if (r < 0.44) type = 'tuktuk';
    else if (r < 0.62) type = 'microbus';
    else type = 'car';

    const o = takeObstacle(type);
    o.x = CFG.laneX[lane];
    o.z = CFG.spawnZ - Math.random() * 6;
    o.mesh.position.set(o.x, 0, o.z);
    o.mesh.rotation.y = (Math.random() - 0.5) * 0.06;

    if (type === 'barrier') {
      // coins arcing over the barrier
      const n = 4;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        spawnCoin(o.x, 0.85 + Math.sin(Math.PI * t) * 1.15, o.z + 3.2 - i * 2.1);
      }
    }
  }

  // coins down a free lane
  if (free.length && Math.random() < 0.72) {
    const lane = free[(Math.random() * free.length) | 0];
    const n = 4 + ((Math.random() * 4) | 0);
    const z0 = CFG.spawnZ + 4;
    for (let i = 0; i < n; i++) spawnCoin(CFG.laneX[lane], 0.85, z0 - i * 2.2);
  }
}

/* ---------------- movement of the world ---------------- */
function moveWorld(dz) {
  roadTex.offset.y += dz / 10;

  for (const o of obstacles) {
    if (!o.active) continue;
    o.z += dz;
    o.mesh.position.z = o.z;
    if (o.z > CFG.killZ) releaseObstacle(o);
  }

  for (let i = obstacles.length - 1; i >= 0; i--) if (!obstacles[i].active) obstacles.splice(i, 1);

  for (const c of coins) {
    if (!c.active) continue;
    c.z += dz;
    if (c.z > CFG.killZ) c.active = false;
  }

  for (const p of props) {
    p.position.z += dz;
    if (p.position.z > CFG.killZ + 16) {
      p.position.z -= 150 + Math.random() * 40;
      p.position.x = Math.sign(p.position.x) * (
        p.userData.kind === 'building' ? 17 + Math.random() * 13 :
        p.userData.kind === 'palm' ? 6.4 + Math.random() * 1.4 : 7.8);
    }
  }
}

/* ---------------- coin instancing ---------------- */
function renderCoins() {
  let n = 0;
  for (let i = 0; i < MAX_COINS; i++) {
    const c = coins[i];
    if (!c.active) { coinMesh.setMatrixAt(i, zeroScale); continue; }
    dummy.position.set(c.x, c.y, c.z);
    dummy.rotation.set(0, c.spin + state.t * 3.2, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    coinMesh.setMatrixAt(i, dummy.matrix);
    n++;
  }
  coinMesh.instanceMatrix.needsUpdate = true;
  return n;
}

/* ---------------- HUD ---------------- */
let lastScore = -1, lastCoins = -1;
function updateHud() {
  const s = Math.floor(state.dist) + state.coins * 10;
  state.score = s;
  if (s !== lastScore) {
    el.score.firstChild.nodeValue = String(s);
    lastScore = s;
  }
  if (state.coins !== lastCoins) {
    el.coins.textContent = String(state.coins);
    lastCoins = state.coins;
  }
}
function popCoins() {
  el.coinWrap.classList.remove('pop');
  void el.coinWrap.offsetWidth;
  el.coinWrap.classList.add('pop');
}

/* ---------------- flow ---------------- */
function startGame() {
  sfx.init();
  AUDIO.started = true;
  AUDIO.setTrack('highway');
  AUDIO.startMusic();
  clearWorld();
  state.mode = 'playing';
  state.t = 0; state.dist = 0; state.speed = CFG.speedStart;
  state.coins = 0; state.score = 0; state.lane = 1; state.x = 0;
  state.y = 0; state.vy = 0; state.sliding = 0; state.crashT = 0; state.shake = 0;
  state.rowTimer = 0.85; state.lean = 0;
  player.rotation.set(0, 0, 0);
  P.body.rotation.set(0, 0, 0);
  P.body.position.set(0, 0, 0);
  P.body.scale.set(1, 1, 1);
  el.start.classList.add('hide');
  el.over.classList.add('hide');
  el.hud.classList.add('on');
  lastScore = -1; lastCoins = -1;
  updateHud();
}

function crash() {
  if (state.mode !== 'playing') return;
  state.mode = 'crash';
  state.crashT = 0;
  state.shake = 0.55;
  sfx.crash();
  if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) {} }
}

function gameOver() {
  state.mode = 'over';
  const score = Math.floor(state.dist) + state.coins * 10;
  if (score > state.best) {
    state.best = score;
    try { localStorage.setItem('leffy.best', String(score)); } catch (e) {}
  }
  el.finalScore.textContent = String(score);
  el.finalCoins.textContent = String(state.coins);
  el.bestScore.textContent = String(state.best);
  el.hud.classList.remove('on');
  el.over.classList.remove('hide');
}

/* ---------------- input ---------------- */
function moveLane(dir) {
  if (state.mode !== 'playing') return;
  const next = Math.max(0, Math.min(2, state.lane + dir));
  if (next !== state.lane) {
    state.lean = dir * 0.9;
    state.lane = next;
  }
}
function doJump() {
  if (state.mode !== 'playing') return;
  if (state.y > 0.01) return;
  state.vy = CFG.jumpV;
  state.y = 0.02;
  state.sliding = 0;
  sfx.jump();
}
function doSlide() {
  if (state.mode !== 'playing') return;
  if (state.y > 0.01) { state.vy = Math.min(state.vy, -6); return; } // fast fall
  state.sliding = CFG.slideTime;
  sfx.slide();
}

let pointer = null;
canvas.addEventListener('pointerdown', (e) => {
  pointer = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
  sfx.init();
}, { passive: true });

canvas.addEventListener('pointerup', (e) => {
  if (!pointer) return;
  const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
  const adx = Math.abs(dx), ady = Math.abs(dy);
  pointer = null;
  const TH = 22;
  if (adx < TH && ady < TH) { if (state.mode === 'ready') startGame(); return; }
  if (adx > ady) moveLane(dx > 0 ? 1 : -1);
  else if (dy < 0) doJump();
  else doSlide();
}, { passive: true });

canvas.addEventListener('pointercancel', () => { pointer = null; }, { passive: true });

window.addEventListener('keydown', (e) => {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { moveLane(-1); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { moveLane(1); e.preventDefault(); }
  else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') { doJump(); e.preventDefault(); }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { doSlide(); e.preventDefault(); }
  else if (k === 'Enter' && (state.mode === 'ready' || state.mode === 'over')) { startGame(); e.preventDefault(); }
});

el.playBtn.addEventListener('click', () => startGame());
el.againBtn.addEventListener('click', () => startGame());

document.addEventListener('visibilitychange', () => {
  last = performance.now();
  if (document.hidden) AUDIO.pause(); else AUDIO.resume();
});
window.addEventListener('focus', () => { last = performance.now(); AUDIO.resume(); });

/* ---------------- camera ---------------- */
const camLook = new THREE.Vector3(0, 1.0, -6.5);
const CAM_Z = 8.8, CAM_Y = 4.0;

function updateCamera(dt, instant) {
  const aspect = camera.aspect;
  const wantFov = THREE.MathUtils.radToDeg(2 * Math.atan(CFG.roadHalf / (CAM_Z * Math.max(0.25, aspect))));
  camera.fov = THREE.MathUtils.clamp(wantFov, 52, 82);

  const show = state.mode === 'ready';
  const tx = show ? 1.78 : 0;
  const ty = show ? 1.68 : CAM_Y;
  const tz = show ? -3.05 : CAM_Z;
  const lx = 0, ly = show ? 1.02 : 1.0, lz = show ? 0.05 : -6.5;

  const k = instant ? 1 : 1 - Math.exp(-dt * 7.5);
  camera.position.x += (tx - camera.position.x) * k;
  camera.position.y += (ty - camera.position.y) * k;
  camera.position.z += (tz - camera.position.z) * k;

  if (state.shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * state.shake * 0.5;
    camera.position.y += (Math.random() - 0.5) * state.shake * 0.35;
  }

  camLook.x += (lx - camLook.x) * k;
  camLook.y += (ly - camLook.y) * k;
  camLook.z += (lz - camLook.z) * k;
  camera.lookAt(camLook);
  camera.updateProjectionMatrix();
}

/* ---------------- resize ---------------- */
function resize() {
  const stage = canvas.parentElement;
  const w = Math.max(1, stage.clientWidth);
  const h = Math.max(1, stage.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));

/* ---------------- per-frame update ---------------- */
function animatePlayer(dt) {
  const cyc = state.t * (7 + state.speed * 0.24);
  const s = Math.sin(cyc);

  if (state.mode === 'crash' || state.mode === 'over') {
    const k = Math.min(1, state.crashT * 3.4);
    P.body.rotation.x = -1.15 * k;
    P.body.position.y = -0.28 * k;
    player.rotation.z = 0.5 * k;
    return;
  }

  if (state.sliding > 0) {
    P.body.scale.set(1, 0.5, 1);
    P.body.position.y = -0.02;
    P.body.rotation.x = -0.45;
    P.legL.pivot.rotation.x = 1.25; P.legR.pivot.rotation.x = 0.95;
    P.legL.joint.rotation.x = 0.35; P.legR.joint.rotation.x = 0.5;
    P.armL.pivot.rotation.x = -0.9; P.armR.pivot.rotation.x = -0.9;
    P.armL.pivot.rotation.z = 0.35; P.armR.pivot.rotation.z = -0.35;
    return;
  }

  P.body.scale.set(1, 1, 1);
  P.body.rotation.x = 0;

  if (state.y > 0.001) {
    // airborne: tuck
    P.body.position.y = 0;
    P.legL.pivot.rotation.x = -0.75; P.legR.pivot.rotation.x = 0.55;
    P.legL.joint.rotation.x = 1.0; P.legR.joint.rotation.x = 0.35;
    P.armL.pivot.rotation.x = -1.5; P.armR.pivot.rotation.x = -1.35;
    P.armL.pivot.rotation.z = 0.5; P.armR.pivot.rotation.z = -0.5;
  } else {
    P.body.position.y = Math.abs(Math.sin(cyc)) * 0.055;
    P.legL.pivot.rotation.x = s * 0.9;
    P.legR.pivot.rotation.x = -s * 0.9;
    P.legL.joint.rotation.x = Math.max(0, -s) * 1.25;
    P.legR.joint.rotation.x = Math.max(0, s) * 1.25;
    P.armL.pivot.rotation.x = -s * 0.8;
    P.armR.pivot.rotation.x = s * 0.8;
    P.armL.pivot.rotation.z = 0.16;
    P.armR.pivot.rotation.z = -0.16;
  }

  P.pony.rotation.x = Math.sin(cyc * 0.5) * 0.14 - 0.08;
  P.pony.rotation.z = Math.sin(cyc * 0.5 + 1) * 0.12;
}

let fpsAcc = 0, fpsFrames = 0, fpsValue = 60;

function update(dt) {
  state.t += dt;

  if (state.mode === 'playing') {
    state.speed = Math.min(CFG.speedMax, state.speed + CFG.speedAccel * dt);
    const dz = state.speed * dt;
    state.dist += dz;
    moveWorld(dz);

    state.rowTimer -= dt;
    if (state.rowTimer <= 0) {
      spawnRow();
      const base = Math.max(0.62, 1.18 - state.speed * 0.013);
      state.rowTimer = base * (0.86 + Math.random() * 0.4);
    }

    // lateral
    const tx = CFG.laneX[state.lane];
    state.x += (tx - state.x) * Math.min(1, dt * CFG.laneRate);

    // jump
    if (state.y > 0 || state.vy !== 0) {
      state.vy -= CFG.gravity * dt;
      state.y += state.vy * dt;
      if (state.y <= 0) { state.y = 0; state.vy = 0; }
    }

    if (state.sliding > 0) state.sliding = Math.max(0, state.sliding - dt);

    // collisions
    for (const o of obstacles) {
      if (!o.active) continue;
      if (Math.abs(o.z) > o.halfD + 0.5) continue;
      if (Math.abs(o.x - state.x) > o.halfW + 0.38) continue;
      if (o.rule === 'jump' && state.y > 0.6) continue;
      if (o.rule === 'slide' && state.sliding > 0) continue;
      crash();
      break;
    }

    // coins
    const py = state.y + 0.9;
    for (const c of coins) {
      if (!c.active) continue;
      if (Math.abs(c.z) > 1.0) continue;
      if (Math.abs(c.x - state.x) > 0.85) continue;
      if (Math.abs(c.y - py) > 1.35) continue;
      c.active = false;
      state.coins++;
      sfx.coin();
      popCoins();
    }

    let nearest = null;
    for (const o of obstacles) {
      if (o.active && o.z < 0 && (nearest === null || o.z > nearest)) nearest = o.z;
    }
    state.nearestZ = nearest;

    updateHud();
  } else if (state.mode === 'ready') {
    const dz = 9 * dt;
    state.dist += dz * 0.0;
    moveWorld(dz);
  } else if (state.mode === 'crash') {
    state.crashT += dt;
    state.speed *= Math.max(0, 1 - dt * 4.5);
    moveWorld(state.speed * dt);
    state.shake = Math.max(0, state.shake - dt * 1.6);
    if (state.crashT > 0.85) gameOver();
  } else {
    // over: world still, camera idle
    state.shake = Math.max(0, state.shake - dt * 1.6);
  }

  // player transform
  player.position.x = state.x;
  player.position.y = state.y;
  state.lean += (0 - state.lean) * Math.min(1, dt * 6);
  player.rotation.z = -state.lean * 0.18;
  player.rotation.y = -state.lean * 0.25;

  // shadow under player
  const sh = P.shadow;
  const fade = THREE.MathUtils.clamp(1 - state.y / 2.4, 0.25, 1);
  sh.scale.set(0.42 * fade, 0.5 * fade, 1);
  sh.material = shadowMat;

  animatePlayer(dt);
  renderCoins();
  updateCamera(dt, false);
}

/* ---------------- main loop ---------------- */
let last = performance.now();
let started = false;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.0005, (now - last) / 1000));
  last = now;

  fpsAcc += dt; fpsFrames++;
  if (fpsAcc > 0.5) { fpsValue = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }

  update(dt);
  AUDIO.update(dt, state.mode === 'playing', state.speed, state.nearestZ);
  renderer.render(scene, camera);

  if (!started) {
    started = true;
    el.loader.classList.add('hide');
    updateCamera(0.016, true);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

resize();
updateCamera(0.016, true);
renderer.render(scene, camera);
requestAnimationFrame(frame);

/* ---------------- debug hook (harmless in production) ---------------- */
window.__leffy = {
  get state() {
    return {
      mode: state.mode, score: Math.floor(state.dist) + state.coins * 10,
      coins: state.coins, lane: state.lane, x: +state.x.toFixed(3), y: +state.y.toFixed(3),
      sliding: +state.sliding.toFixed(3), speed: +state.speed.toFixed(2), dist: Math.floor(state.dist),
      best: state.best, obstacles: obstacles.filter((o) => o.active).length,
      nearest: (() => { let n = -999; for (const o of obstacles) if (o.active && o.z > n && o.z < 0) n = o.z; return n === -999 ? null : +n.toFixed(1); })(),
      activeCoins: coins.filter((c) => c.active).length,
      fps: Math.round(fpsValue), drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    };
  },
  start: startGame,
  lane: moveLane, jump: doJump, slide: doSlide,
  audio() {
    return {
      ctx: AUDIO.ctx ? AUDIO.ctx.state : 'none',
      musicOn: AUDIO.musicOn, sfxOn: AUDIO.sfxOn,
      scheduler: !!AUDIO.timer, ambience: !!AUDIO.amb, engine: !!AUDIO.eng,
      track: AUDIO.track, step: AUDIO.step,
    };
  },
  level() {
    if (!AUDIO.ready) return null;
    if (!AUDIO._an) {
      AUDIO._an = AUDIO.ctx.createAnalyser();
      AUDIO._an.fftSize = 2048;
      AUDIO.master.connect(AUDIO._an);
      AUDIO._buf = new Float32Array(AUDIO._an.fftSize);
    }
    AUDIO._an.getFloatTimeDomainData(AUDIO._buf);
    let sum = 0;
    for (let i = 0; i < AUDIO._buf.length; i++) sum += AUDIO._buf[i] * AUDIO._buf[i];
    return Math.sqrt(sum / AUDIO._buf.length);
  },
  toggleMusic: () => { musicBtn.click(); return AUDIO.musicOn; },
  toggleSfx: () => { sfxBtn.click(); return AUDIO.sfxOn; },
  spawnCoin: (x, y, z) => spawnCoin(x, y, z),
  spawnRow,
  place(type, lane, z) {
    const o = takeObstacle(type);
    o.x = CFG.laneX[lane]; o.z = z;
    o.mesh.position.set(o.x, 0, o.z);
    return true;
  },
  coinLine(lane, z, n) {
    for (let i = 0; i < (n || 5); i++) spawnCoin(CFG.laneX[lane], 0.85, z - i * 2.2);
  },
  setPixelRatio(r) { renderer.setPixelRatio(r); resize(); return r; },
  setSpeed(v) { state.speed = v; },
  clearWorld,
};
