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
  bikeBtn: document.getElementById('bikeBtn'),
  panelPlay: document.getElementById('panelPlay'),
  customBtn: document.getElementById('customBtn'),
  customPanel: document.getElementById('customPanel'),
  closeCustom: document.getElementById('closeCustom'),
  dist: document.getElementById('dist'),
  level: document.getElementById('level'),
  boostBar: document.getElementById('boostBar'),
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
renderer.setClearColor(0x07060f, 1);

const scene = new THREE.Scene();
const HORIZON = 0x140a26;
scene.fog = new THREE.Fog(HORIZON, 30, 138);

const camera = new THREE.PerspectiveCamera(66, 1, 0.1, 420);

/* ---------------- lights ---------------- */
const hemi = new THREE.HemisphereLight(0x4a3a8c, 0x140a20, 0.95);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xff5ea8, 1.25);
sun.position.set(-16, 20, -6);
scene.add(sun);
const fill = new THREE.DirectionalLight(0x35e6ff, 0.85);
fill.position.set(14, 9, -20);
scene.add(fill);
const faceFill = new THREE.DirectionalLight(0xffd9b0, 0.62);
faceFill.position.set(2.5, 3.2, -12);
scene.add(faceFill);
/* two cheap neon point lights spilling on the road and the runner */
const neonA = new THREE.PointLight(0xff3ea5, 22, 24, 2);
neonA.position.set(-4.4, 2.4, -7);
scene.add(neonA);
const neonB = new THREE.PointLight(0x35e6ff, 22, 24, 2);
neonB.position.set(4.4, 2.4, -15);
scene.add(neonB);
/* garage preview lights: key on her front, pink rim from behind, so the outfit reads on the dark road */
const charKey = new THREE.PointLight(0xfff1e4, 0, 8.0, 2);
charKey.position.set(0.75, 2.15, -3.3);
scene.add(charKey);
const charRim = new THREE.PointLight(0xff5ea8, 0, 6.5, 2);
charRim.position.set(-1.05, 2.25, 1.55);
scene.add(charRim);
const charTop = new THREE.PointLight(0xffdcc0, 0, 6.0, 2);
charTop.position.set(0, 3.0, -1.1);
scene.add(charTop);
/* soft key from the start-screen camera side, so her face reads against the lit horizon */
const faceKey = new THREE.PointLight(0xffe6cf, 0, 9, 2);
faceKey.position.set(0.30, 2.05, 4.1);
scene.add(faceKey);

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

let softShadowMat = null;
function blobShadow(w, d) {
  if (!softShadowMat) {
    softShadowMat = new THREE.MeshBasicMaterial({ map: softShadowTex, transparent: true, depthWrite: false, opacity: 0.9 });
  }
  const s = new THREE.Mesh(shadowGeo, softShadowMat);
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
  grd.addColorStop(0.00, '#04030c');
  grd.addColorStop(0.28, '#080620');
  grd.addColorStop(0.40, '#180c31');
  grd.addColorStop(0.46, '#4a1359');
  grd.addColorStop(0.50, '#a8267f');
  grd.addColorStop(0.53, '#ff5cb8');
  grd.addColorStop(0.60, '#3d1140');
  grd.addColorStop(0.78, '#120718');
  grd.addColorStop(1.00, '#07040e');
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
  g.fillStyle = '#0c0e18'; g.fillRect(0, 0, w, h);
  // speckle
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * w, y = Math.random() * h;
    const a = Math.random() * 0.05;
    g.fillStyle = Math.random() > 0.5 ? `rgba(160,220,255,${a})` : `rgba(0,0,0,${a * 1.8})`;
    g.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  // glowing magenta edge lines
  g.shadowColor = '#ff3ea5'; g.shadowBlur = 26;
  g.fillStyle = '#ff8ccb';
  g.fillRect(w * 0.045, 0, 5, h);
  g.fillRect(w * 0.955 - 5, 0, 5, h);
  // glowing cyan dashed lane dividers, painted at real lane-line scale
  g.shadowColor = '#35e8ff'; g.shadowBlur = 12;
  for (const u of [1 / 3, 2 / 3]) {
    for (let y = 0; y < h; y += h / 2) {
      g.fillStyle = '#cdf9ff';
      g.fillRect(w * u - 2, y + 26, 4, h * 0.26);
    }
  }
  g.shadowBlur = 0;
});
roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
roadTex.repeat.set(1, 42);

/* Cairo daytime versions, kept for the Phase 2 white-hole scene */
const cairoRoadTex = canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = '#41434c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * w, y = Math.random() * h;
    const a = Math.random() * 0.06;
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(0,0,0,' + (a * 1.6) + ')';
    g.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  g.fillStyle = 'rgba(255,255,255,.72)';
  g.fillRect(w * 0.045, 0, 4, h);
  g.fillRect(w * 0.955 - 4, 0, 4, h);
  for (const u of [1 / 3, 2 / 3]) {
    for (let y = 0; y < h; y += h / 2) {
      g.fillStyle = 'rgba(255,255,255,.82)';
      g.fillRect(w * u - 3, y + 18, 6, h * 0.30);
    }
  }
});
cairoRoadTex.wrapS = cairoRoadTex.wrapT = THREE.RepeatWrapping;
cairoRoadTex.repeat.set(1, 42);
const cairoSkyTex = canvasTex(16, 256, (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0.00, '#2f7fd0');
  grd.addColorStop(0.34, '#69b2e6');
  grd.addColorStop(0.60, '#b6dcf2');
  grd.addColorStop(0.80, '#f7dcb4');
  grd.addColorStop(1.00, '#f3c894');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
});

const road = new THREE.Mesh(
  new THREE.PlaneGeometry(CFG.roadHalf * 2, 420),
  new THREE.MeshBasicMaterial({ map: roadTex })
);
road.rotation.x = -Math.PI / 2;
road.position.set(0, 0, -160);
scene.add(road);

/* soft additive strips: fake bloom for the lane edges, no post-processing */
const glowStripTex = canvasTex(64, 8, (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, w, 0);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.5, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
});
const edgeMat = new THREE.MeshBasicMaterial({ map: glowStripTex, color: 0xff3ea5, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
const laneGlowMat = new THREE.MeshBasicMaterial({ map: glowStripTex, color: 0x35e8ff, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
for (const s of [-1, 1]) {
  const q = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 420), edgeMat);
  q.rotation.x = -Math.PI / 2;
  q.position.set(s * (CFG.roadHalf - 0.06), 0.014, -160);
  scene.add(q);
}
/* lane dividers live in the road texture only, so they read as painted lines */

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

/* paved sidewalk strips (kills the open-desert read) */
const paveTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 32) {
    for (let x = 0; x < w; x += 32) {
      const tone = 0.5 + Math.random() * 0.35;
      g.fillStyle = `rgba(${Math.round(150 * tone + 60)},${Math.round(145 * tone + 58)},${Math.round(136 * tone + 54)},1)`;
      g.fillRect(x + 1.5, y + 1.5, 29, 29);
    }
  }
});
paveTex.wrapS = paveTex.wrapT = THREE.RepeatWrapping;
paveTex.repeat.set(3, 90);
for (const sgn of [-1, 1]) {
  const pave = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 430),
    new THREE.MeshLambertMaterial({ map: paveTex })
  );
  pave.rotation.x = -Math.PI / 2;
  pave.position.set(sgn * (CFG.roadHalf + 0.9 + 7), 0.03, -160);
  scene.add(pave);
}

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
const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, color: 0xff4fb0, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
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
  const w = 5 + Math.random() * 5;
  const h = 7 + Math.random() * 9;
  const d = 5 + Math.random() * 4;
  const bases = ['#d9c39a', '#cbb491', '#e3cfae', '#bfa887', '#d2bda0', '#c9b7a4', '#cdb9a8'];
  const tex = buildingTex(bases[(Math.random() * bases.length) | 0]);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 5)));
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ map: tex }));
  body.position.y = h / 2;
  g.add(body);

  /* balconies, roof clutter, satellite dishes and laundry, all merged */
  const parts = [];
  const floors = Math.max(2, Math.floor((h - 1.6) / 2.6));
  for (let f = 0; f < floors; f++) {
    if (Math.random() < 0.25) continue;
    const y = 1.7 + f * 2.6;
    const bw = w * (0.42 + Math.random() * 0.22);
    const bx = (Math.random() - 0.5) * (w - bw - 0.6);
    parts.push({ geo: new THREE.BoxGeometry(bw, 0.10, 0.85), matrix: M4(bx, y, d / 2 + 0.42), color: 0xc9bfa8 });
    parts.push({ geo: new THREE.BoxGeometry(bw, 0.46, 0.08), matrix: M4(bx, y + 0.26, d / 2 + 0.83), color: 0xb9ab92 });
    for (const sx of [-1, 1]) {
      parts.push({ geo: new THREE.BoxGeometry(0.07, 0.46, 0.8), matrix: M4(bx + sx * bw / 2, y + 0.26, d / 2 + 0.43), color: 0xb9ab92 });
    }
    // laundry line under some balconies
    if (Math.random() < 0.3) {
      const lx = bx;
      parts.push({ geo: new THREE.BoxGeometry(bw * 0.8, 0.012, 0.012), matrix: M4(lx, y - 0.30, d / 2 + 0.6), color: 0x8a8a8a });
      const cols = [0xe8634c, 0x3f7fd0, 0xf5c542, 0xffffff, 0x18b3a3];
      for (let k = 0; k < 3; k++) {
        parts.push({
          geo: new THREE.BoxGeometry(0.30, 0.42, 0.02),
          matrix: M4(lx - bw * 0.3 + k * 0.32, y - 0.52, d / 2 + 0.6),
          color: cols[(Math.random() * cols.length) | 0]
        });
      }
    }
  }
  // roof: parapet, water tanks, satellite dishes
  parts.push({ geo: new THREE.BoxGeometry(w * 1.04, 0.45, d * 1.04), matrix: M4(0, h + 0.22, 0), color: 0xb3a58c });
  for (let k = 0; k < 2; k++) {
    if (Math.random() < 0.35) continue;
    const tx = (Math.random() - 0.5) * (w * 0.6);
    const tz = (Math.random() - 0.5) * (d * 0.5);
    parts.push({ geo: new THREE.CylinderGeometry(0.42, 0.42, 0.85, 10), matrix: M4(tx, h + 0.85, tz), color: 0xd8d2c4 });
  }
  for (let k = 0; k < 3; k++) {
    if (Math.random() < 0.45) continue;
    const dx = (Math.random() - 0.5) * (w * 0.7);
    const dz = (Math.random() - 0.5) * (d * 0.6);
    parts.push({ geo: new THREE.CylinderGeometry(0.045, 0.045, 0.5, 6), matrix: M4(dx, h + 0.5, dz), color: 0x8d8d94 });
    parts.push({ geo: new THREE.SphereGeometry(0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), matrix: M4(dx, h + 0.78, dz, -0.9, Math.random() * 3, 0), color: 0xe4e1d8 });
  }
  g.add(new THREE.Mesh(mergeParts(parts), vcMat));
  return g;
}

/* ground-floor shop with an Arabic sign */
const SHOP_WORDS = ['مطعم', 'بقالة', 'كافيه', 'صيدلية', 'حلاق', 'مكتبة', 'فول وطعمية', 'عصير'];
const shopTexes = SHOP_WORDS.map((word, i) => canvasTex(256, 96, (g, w, h) => {
  const cols = [['#c0392b', '#f6e6c8'], ['#1f6f8b', '#f2f7f5'], ['#2d6a4f', '#f6f3e4'], ['#b5651d', '#fff4e0']];
  const [bg, fg] = cols[i % cols.length];
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.font = 'bold 52px Tahoma, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.direction = 'rtl';
  g.fillText(word, w / 2, h / 2 + 2);
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
}));

function makeShop() {
  const g = new THREE.Group();
  const parts = [];
  const w = 3.4, h = 3.0, d = 3.2;
  parts.push({ geo: new THREE.BoxGeometry(w, h, d), matrix: M4(0, h / 2, 0), color: [0xe0cfae, 0xd6c2a0, 0xcbb794][(Math.random() * 3) | 0] });
  // awning
  parts.push({ geo: new THREE.BoxGeometry(w + 0.5, 0.12, 1.3), matrix: M4(0, 2.28, d / 2 + 0.5, -0.12, 0, 0), color: 0xe8634c });
  // shutter / doorway
  parts.push({ geo: new THREE.BoxGeometry(w * 0.62, 1.75, 0.1), matrix: M4(0, 0.9, d / 2 + 0.02), color: 0x5b6470 });
  g.add(new THREE.Mesh(mergeParts(parts), vcMat));
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.86, 0.72, 0.1),
    new THREE.MeshLambertMaterial({ map: shopTexes[(Math.random() * shopTexes.length) | 0] })
  );
  sign.position.set(0, 2.85, d / 2 + 0.03);
  g.add(sign);
  return g;
}

/* distant minaret */
function makeMinaret() {
  const parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.9, 1.15, 9, 12), matrix: M4(0, 4.5, 0), color: 0xe6dcc6 });
  parts.push({ geo: new THREE.CylinderGeometry(1.35, 1.35, 0.35, 12), matrix: M4(0, 9.1, 0), color: 0xd6c9ac });
  parts.push({ geo: new THREE.CylinderGeometry(0.62, 0.78, 5.5, 12), matrix: M4(0, 12.0, 0), color: 0xe6dcc6 });
  parts.push({ geo: new THREE.CylinderGeometry(1.0, 1.0, 0.28, 12), matrix: M4(0, 14.8, 0), color: 0xd6c9ac });
  parts.push({ geo: new THREE.SphereGeometry(0.95, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), matrix: M4(0, 15.0, 0), color: 0x2f9e8f });
  parts.push({ geo: new THREE.ConeGeometry(0.16, 0.9, 8), matrix: M4(0, 16.1, 0), color: 0xf5c542 });
  parts.push({ geo: new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), matrix: M4(0, 16.6, 0), color: 0xf5c542 });
  return new THREE.Mesh(mergeParts(parts), vcMat);
}

/* pedestrian bridge over the highway */
function makeBridge() {
  const parts = [];
  for (const sx of [-1, 1]) {
    parts.push({ geo: new THREE.BoxGeometry(0.7, 8.0, 0.7), matrix: M4(sx * 5.6, 4.0, 0), color: 0xcfc6b4 });
  }
  parts.push({ geo: new THREE.BoxGeometry(12.6, 0.45, 2.4), matrix: M4(0, 8.2, 0), color: 0xe6dfd0 });
  for (const sz of [-1, 1]) {
    parts.push({ geo: new THREE.BoxGeometry(12.6, 0.75, 0.12), matrix: M4(0, 8.8, sz * 1.2), color: 0x2f9e8f });
    for (let i = 0; i < 5; i++) {
      parts.push({ geo: new THREE.BoxGeometry(0.1, 0.75, 0.1), matrix: M4(-5 + i * 2.5, 8.75, sz * 1.15), color: 0xbfb6a3 });
    }
  }
  return new THREE.Mesh(mergeParts(parts), vcMat);
}

/* roadside bus stop */
function makeBusStop() {
  const parts = [];
  parts.push({ geo: new THREE.BoxGeometry(3.2, 0.16, 1.6), matrix: M4(0, 2.5, 0), color: 0x2f9e8f });
  for (const sx of [-1.5, 1.5]) {
    parts.push({ geo: new THREE.BoxGeometry(0.12, 2.5, 0.12), matrix: M4(sx, 1.25, 0.7), color: 0x9aa0ad });
    parts.push({ geo: new THREE.BoxGeometry(0.12, 2.5, 0.12), matrix: M4(sx, 1.25, -0.7), color: 0x9aa0ad });
  }
  parts.push({ geo: new THREE.BoxGeometry(3.2, 0.1, 0.5), matrix: M4(0, 0.55, -0.5), color: 0xc9b78f });
  parts.push({ geo: new THREE.BoxGeometry(3.2, 0.06, 0.5), matrix: M4(0, 0.5, -0.5), color: 0xa8977a });
  parts.push({ geo: new THREE.BoxGeometry(0.9, 0.7, 0.08), matrix: M4(1.0, 2.0, -0.72), color: 0xf5c542 });
  return new THREE.Mesh(mergeParts(parts), vcMat);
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

const propBuilders = {
  palm: makePalm, building: makeBuilding, billboard: makeBillboard, lamp: makeLamp,
  shop: makeShop, minaret: makeMinaret, bridge: makeBridge, busstop: makeBusStop,
};
const PROP_DIST = { palm: [6.4, 7.8], building: [11, 19], billboard: [7.9, 8.4], lamp: [5.0, 5.2], shop: [8.6, 9.4], minaret: [24, 34], bridge: [0, 0], busstop: [6.3, 6.6], tower: [14, 24], board: [7.8, 8.8], neonlamp: [5.0, 5.2] };
const PROP_WEIGHTS = [['palm', 26], ['building', 34], ['billboard', 9], ['lamp', 14], ['shop', 13], ['minaret', 2], ['bridge', 2], ['busstop', 2]];
const PROP_TOTAL_W = PROP_WEIGHTS.reduce((a, p) => a + p[1], 0);
function pickKind() {
  let r = Math.random() * PROP_TOTAL_W;
  for (const [k, wgt] of PROP_WEIGHTS) { r -= wgt; if (r <= 0) return k; }
  return 'palm';
}

function spawnProp(kind, side, z, env) {
  const g = propBuilders[kind]();
  const range = PROP_DIST[kind] || [7.6, 8];
  const dist = range[0] + Math.random() * (range[1] - range[0]);
  g.position.set(kind === 'bridge' ? 0 : side * dist, 0, z);
  if (kind === 'bridge') g.rotation.y = 0;
  else if (kind === 'minaret' || kind === 'building' || kind === 'tower' || kind === 'board') g.rotation.y = 0;
  else g.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  g.userData = { kind, side, env: env || 'cairo' };
  scene.add(g);
  props.push(g);
  return g;
}

function initProps() {
  let z = -175;
  while (z < CFG.killZ + 20) {
    for (const side of [-1, 1]) {
      spawnProp(pickKind(), side, z + (Math.random() - 0.5) * 5, 'cairo');
    }
    z += 8.5;
  }
}
initProps();

/* ============================================================
   Environments. Two world looks share one road and one runner:
   env 1 'neon'  - the fictional night city the game starts in.
   env 2 'cairo' - the daytime Cairo pass, kept intact for the
                   white-hole scene in Phase 2.
   setEnvironment(name) swaps sky, fog, lights, road texture and
   the prop sets. Nothing else in the game needs to know.
   ============================================================ */
const NEON_COLORS = [0xff3ea5, 0x35e6ff, 0xffb347, 0x9b5cff];
const neonVC = new THREE.MeshBasicMaterial({ vertexColors: true });
const glowHaloTex = canvasTex(128, 128, (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, 'rgba(255,255,255,0.85)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
});

const towerTexCache = new Map();
function towerTex(tint) {
  if (towerTexCache.has(tint)) return towerTexCache.get(tint).clone();
  const t = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#0a0c18'; g.fillRect(0, 0, w, h);
    for (let y = 6; y < h - 4; y += 7) {
      for (let x = 4; x < w - 4; x += 6) {
        const r = Math.random();
        if (r > 0.52) {
          g.fillStyle = r > 0.9 ? '#d6f6ff' : (r > 0.7 ? tint : 'rgba(64,84,140,.55)');
          g.fillRect(x, y, 4, 3);
        }
      }
    }
  });
  towerTexCache.set(tint, t);
  return t;
}

function makeTower() {
  const g = new THREE.Group();
  const w = 4 + Math.random() * 5, d = 4 + Math.random() * 4, h = 14 + Math.random() * 26;
  const tex = towerTex(Math.random() < 0.5 ? '#ff7ec8' : '#7ff0ff');
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 8)));
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ map: tex }));
  body.position.y = h / 2;
  g.add(body);
  const col = NEON_COLORS[(Math.random() * NEON_COLORS.length) | 0];
  const parts = [];
  for (const sx of [-1, 1]) {
    parts.push({ geo: new THREE.BoxGeometry(0.11, h * 0.92, 0.11), matrix: M4(sx * (w / 2 - 0.05), h / 2, d / 2 - 0.05), color: col });
  }
  parts.push({ geo: new THREE.SphereGeometry(0.24, 8, 6), matrix: M4(0, h + 0.22, 0), color: col });
  g.add(new THREE.Mesh(mergeParts(parts), neonVC));
  return g;
}

function boardTex(col) {
  return canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = 'rgba(10,12,24,0.92)'; g.fillRect(0, 0, w, h);
    const c = '#' + col.toString(16).padStart(6, '0');
    g.globalAlpha = 0.22; g.fillStyle = c; g.fillRect(4, 4, w - 8, h - 8); g.globalAlpha = 1;
    g.strokeStyle = c; g.lineWidth = 5; g.shadowColor = c; g.shadowBlur = 14;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = c;
    const bars = 2 + ((Math.random() * 2) | 0);
    for (let i = 0; i < bars; i++) {
      const bw = w * (0.30 + Math.random() * 0.42);
      g.fillRect(18, 16 + i * 13, bw, 6);
    }
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(w * 0.62, 16, w * 0.22, 6);
  });
}

function makeBoard() {
  const g = new THREE.Group();
  const w = 2.2 + Math.random() * 1.4, h = 1.1 + Math.random() * 0.9;
  const col = NEON_COLORS[(Math.random() * NEON_COLORS.length) | 0];
  const y = 3.1 + h / 2;
  const tex = boardTex(col);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  panel.position.set(0, y, 0.085);
  g.add(panel);
  const parts = [
    { geo: new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.14), matrix: M4(0, y, 0), color: 0x1a1f30 },
    { geo: new THREE.CylinderGeometry(0.10, 0.14, y, 6), matrix: M4(0, y / 2, 0), color: 0x141826 },
  ];
  g.add(new THREE.Mesh(mergeParts(parts), neonVC));
  return g;
}

function makeNeonLamp() {
  const g = new THREE.Group();
  const parts = [
    { geo: new THREE.CylinderGeometry(0.07, 0.11, 5.4, 6), matrix: M4(0, 2.7, 0), color: 0x161a28 },
    { geo: new THREE.BoxGeometry(1.35, 0.10, 0.16), matrix: M4(0.5, 5.35, 0), color: 0xcfeeff },
  ];
  g.add(new THREE.Mesh(mergeParts(parts), neonVC));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshBasicMaterial({
    map: glowHaloTex, color: 0x8fe6ff, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
  }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(0.5, 5.3, 0);
  g.add(glow);
  return g;
}

propBuilders.tower = makeTower;
propBuilders.board = makeBoard;
propBuilders.neonlamp = makeNeonLamp;

function initNeonProps() {
  let z = -175, row = 0;
  while (z < CFG.killZ + 20) {
    for (const side of [-1, 1]) {
      const k = (row + (side > 0 ? 1 : 0)) % 3;
      let kind;
      if (k === 0) kind = 'board';                       // a board every third row, alternating sides
      else if (k === 1) kind = 'tower';
      else kind = row % 2 === 0 ? 'neonlamp' : 'tower';
      spawnProp(kind, side, z + (Math.random() - 0.5) * 4.5, 'neon');
    }
    z += 11;
    row++;
  }
}
initNeonProps();

/* glowing railings lining the road, swapped with the environment */
const neonRailGroup = new THREE.Group();
{
  const parts = [];
  for (const s of [-1, 1]) {
    parts.push({ geo: new THREE.BoxGeometry(0.10, 0.52, 420), matrix: M4(s * (CFG.roadHalf + 0.34), 0.42, -160), color: 0x151b2c });
    parts.push({ geo: new THREE.BoxGeometry(0.09, 0.09, 420), matrix: M4(s * (CFG.roadHalf + 0.34), 0.72, -160), color: 0x35e6ff });
    parts.push({ geo: new THREE.BoxGeometry(0.06, 0.06, 420), matrix: M4(s * (CFG.roadHalf + 0.34), 0.52, -160), color: 0xff3ea5 });
  }
  neonRailGroup.add(new THREE.Mesh(mergeParts(parts), neonVC));
}
neonRailGroup.visible = false;
scene.add(neonRailGroup);

/* lit horizon at the end of the road, so the road runs into light instead of a dark blob */
const horizonGlow = new THREE.Mesh(new THREE.PlaneGeometry(120, 46), new THREE.MeshBasicMaterial({
  map: glowHaloTex, color: 0xff5cb8, transparent: true, opacity: 0.65,
  blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
}));
horizonGlow.position.set(0, 12, -152);
horizonGlow.visible = false;
scene.add(horizonGlow);
const horizonGlow2 = new THREE.Mesh(new THREE.PlaneGeometry(70, 26), new THREE.MeshBasicMaterial({
  map: glowHaloTex, color: 0x7fe8ff, transparent: true, opacity: 0.45,
  blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
}));
horizonGlow2.position.set(0, 6, -150);
horizonGlow2.visible = false;
scene.add(horizonGlow2);

/* distant skyline ring: one merged mesh, fades into the fog */
const skylineGroup = new THREE.Group();
{
  const parts = [];
  for (let i = 0; i < 30; i++) {
    const w = 5 + Math.random() * 9, h = 12 + Math.random() * 30;
    const a = (i / 30) * Math.PI * 2;
    const x = Math.sin(a) * (70 + Math.random() * 70);
    const z = -125 - Math.cos(a) * (25 + Math.random() * 40);
    if (Math.abs(x) < 46) continue;
    parts.push({ geo: new THREE.BoxGeometry(w, h, w), matrix: M4(x, h / 2 - 4, z), color: 0x1a1430 });
    const col = NEON_COLORS[(Math.random() * NEON_COLORS.length) | 0];
    parts.push({ geo: new THREE.BoxGeometry(0.5, h * 0.8, 0.5), matrix: M4(x + w / 2, h / 2 - 4, z), color: col });
  }
  skylineGroup.add(new THREE.Mesh(mergeParts(parts), neonVC));
}
skylineGroup.visible = false;
scene.add(skylineGroup);

const ENVS = {
  neon: {
    clear: 0x07060f, fogColor: 0x1a0d2e, fogNear: 42, fogFar: 175,
    sky: skyTex, road: roadTex,
    hemiSky: 0x4a3a8c, hemiGround: 0x140a20, hemiInt: 0.95,
    sunColor: 0xff5ea8, sunInt: 1.25, fillColor: 0x35e6ff, fillInt: 0.85,
    neonLights: true, skyline: true,
  },
  cairo: {
    clear: 0x9fd0ee, fogColor: 0xf3d3a8, fogNear: 55, fogFar: 175,
    sky: cairoSkyTex, road: cairoRoadTex,
    hemiSky: 0xdff0ff, hemiGround: 0xc9a878, hemiInt: 1.15,
    sunColor: 0xfff2d6, sunInt: 1.5, fillColor: 0xa8c8ff, fillInt: 0.42,
    neonLights: false, skyline: false,
  },
};
let activeEnv = 'neon';
function setEnvironment(name) {
  const e = ENVS[name];
  if (!e) return activeEnv;
  activeEnv = name;
  renderer.setClearColor(e.clear, 1);
  scene.fog.color.setHex(e.fogColor);
  scene.fog.near = e.fogNear;
  scene.fog.far = e.fogFar;
  if (e.sky && sky.material.map !== e.sky) { sky.material.map = e.sky; sky.material.needsUpdate = true; }
  if (e.road && road.material.map !== e.road) { road.material.map = e.road; road.material.needsUpdate = true; }
  hemi.color.setHex(e.hemiSky); hemi.groundColor.setHex(e.hemiGround); hemi.intensity = e.hemiInt;
  sun.color.setHex(e.sunColor); sun.intensity = e.sunInt;
  fill.color.setHex(e.fillColor); fill.intensity = e.fillInt;
  neonA.visible = neonB.visible = e.neonLights;
  if (typeof sunGlow !== 'undefined') sunGlow.visible = e.neonLights;
  skylineGroup.visible = e.skyline;
  neonRailGroup.visible = e.neonLights;
  horizonGlow.visible = horizonGlow2.visible = e.neonLights;
  for (const p of props) p.visible = (p.userData.env || 'cairo') === name;
  return activeEnv;
}
setEnvironment('neon');

/* ============================================================
   Player — cartoon Egyptian girl, ~6.5 heads tall, built from
   tapered cylinders, lathes and spheres. Faces -Z.
   Rigid parts are merged into single vertex-coloured meshes:
   13 meshes for the whole character.
   ============================================================ */
const SKIN = 0xe9b489, SKIN_DK = 0xd79a6c, HAIR = 0x2c1d18, SHIRT = 0x1fb6a6, SHIRT_DK = 0x159d90,
      JEANS = 0x3a3a43, JEANS_DK = 0x2a2a31, SHOE = 0xf8f5ef, SOLE = 0xe8634c, LIP = 0xc0707a, BROW = 0x2a1c17;

const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.87, metalness: 0.02 });
const hairMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.40, metalness: 0.06 });
const eyeMat  = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.0 });

function latheGeo(profile, segments) {
  const pts = profile.map((pt) => new THREE.Vector2(pt[1], pt[0]));
  return new THREE.LatheGeometry(pts, segments || 20);
}

/* soft contact shadow texture (shared by the player and the traffic) */
const softShadowTex = canvasTex(128, 128, (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, 'rgba(8,8,14,0.55)');
  grd.addColorStop(0.45, 'rgba(8,8,14,0.32)');
  grd.addColorStop(1, 'rgba(8,8,14,0)');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
});

function buildPlayer() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const hips = new THREE.Group();
  hips.position.y = 1.12;
  body.add(hips);

  /* ---------------- torso: pelvis, shirt, shoulders, neck ---------------- */
  const torsoParts = [];
  torsoParts.push({
    geo: latheGeo([[-0.10, 0.088], [-0.05, 0.114], [0.02, 0.122], [0.07, 0.113]], 20),
    matrix: M4(0, 0, 0, 0, 0, 0, 1, 1, 0.80), color: JEANS
  });
  torsoParts.push({
    geo: latheGeo([[0.05, 0.113], [0.12, 0.096], [0.21, 0.103], [0.31, 0.122], [0.40, 0.130], [0.45, 0.112]], 22),
    matrix: M4(0, 0, 0, 0, 0, 0, 1, 1, 0.76), color: SKIN
  });
  for (const sx of [-1, 1]) {
    torsoParts.push({ geo: new THREE.SphereGeometry(0.050, 14, 10), matrix: M4(sx * 0.122, 0.428, 0, 0, 0, 0, 1, 0.94, 0.92), color: SKIN });
  }
  torsoParts.push({ geo: new THREE.CylinderGeometry(0.042, 0.05, 0.10, 12), matrix: M4(0, 0.50, 0.004), color: SKIN });
  torsoParts.push({ geo: new THREE.TorusGeometry(0.050, 0.010, 6, 16), matrix: M4(0, 0.468, 0.004, Math.PI / 2, 0, 0), color: SKIN });
  // waist band
  torsoParts.push({ geo: new THREE.CylinderGeometry(0.118, 0.116, 0.022, 20), matrix: M4(0, 0.062, 0, 0, 0, 0, 1, 1, 0.80), color: JEANS_DK });
  // closed seat of the shorts, so no body shows through the garment from below
  torsoParts.push({ geo: new THREE.CylinderGeometry(0.093, 0.079, 0.10, 20), matrix: M4(0, -0.052, 0, 0, 0, 0, 1, 1, 0.86), color: JEANS });
  torsoParts.push({ geo: new THREE.SphereGeometry(0.081, 18, 12), matrix: M4(0, -0.100, 0, 0, 0, 0, 1.06, 0.62, 0.90), color: JEANS });

  const chest = new THREE.Group();
  chest.add(new THREE.Mesh(mergeParts(torsoParts), bodyMat));
  hips.add(chest);

  /* ---------------- head ---------------- */
  const head = new THREE.Group();
  head.position.set(0, 0.60, 0);
  chest.add(head);

  const headParts = [];
  headParts.push({ geo: new THREE.SphereGeometry(0.112, 22, 18), matrix: M4(0, 0.018, 0, 0, 0, 0, 0.95, 1.02, 0.96), color: SKIN });
  headParts.push({ geo: new THREE.SphereGeometry(0.076, 18, 14), matrix: M4(0, -0.050, -0.012, 0, 0, 0, 0.94, 0.86, 0.96), color: SKIN });
  for (const sx of [-1, 1]) {
    headParts.push({ geo: new THREE.SphereGeometry(0.030, 10, 8), matrix: M4(sx * 0.108, -0.002, 0.012, 0, 0, 0, 0.5, 1.05, 0.85), color: SKIN });
    headParts.push({ geo: new THREE.BoxGeometry(0.040, 0.0072, 0.010), matrix: M4(sx * 0.045, 0.0435, -0.0985, 0, sx * 0.10, sx * 0.07), color: BROW });
  }
  headParts.push({ geo: new THREE.SphereGeometry(0.0135, 12, 10), matrix: M4(0, -0.021, -0.1035, 0, 0, 0, 0.80, 1.10, 0.80), color: SKIN_DK });
  headParts.push({ geo: new THREE.SphereGeometry(0.024, 16, 12), matrix: M4(0, -0.0625, -0.0905, 0, 0, 0, 1.0, 0.20, 0.42), color: LIP });
  headParts.push({ geo: new THREE.BoxGeometry(0.030, 0.0045, 0.006), matrix: M4(0, -0.0555, -0.0965), color: 0x8f3b34 });
  head.add(new THREE.Mesh(mergeParts(headParts), bodyMat));

  /* eyes: white + iris + pupil, glossy */
  const eyeParts = [];
  for (const sx of [-1, 1]) {
    eyeParts.push({ geo: new THREE.SphereGeometry(0.0135, 16, 12), matrix: M4(sx * 0.045, 0.012, -0.0985, 0, 0, 0, 1, 0.95, 0.45), color: 0xf4ece2 });
    eyeParts.push({ geo: new THREE.SphereGeometry(0.0094, 14, 10), matrix: M4(sx * 0.045, 0.0105, -0.1045, 0, 0, 0, 1, 1, 0.45), color: 0x33200f });
    eyeParts.push({ geo: new THREE.SphereGeometry(0.0042, 10, 8), matrix: M4(sx * 0.045, 0.0105, -0.1095, 0, 0, 0, 1, 1, 0.45), color: 0x120c09 });
    eyeParts.push({ geo: new THREE.BoxGeometry(0.029, 0.0042, 0.008), matrix: M4(sx * 0.045, 0.0225, -0.1005, 0, sx * 0.08, sx * 0.09), color: 0x2a1c17 });
    /* winged liner: a small flick at the outer corner */
    eyeParts.push({ geo: new THREE.BoxGeometry(0.016, 0.0032, 0.006), matrix: M4(sx * 0.062, 0.0255, -0.0965, 0, 0, sx * 0.55), color: 0x1b1214 });
    eyeParts.push({ geo: new THREE.BoxGeometry(0.020, 0.0028, 0.006), matrix: M4(sx * 0.048, 0.0155, -0.1015, 0, 0, sx * 0.05), color: 0x1b1214 });
  }
  head.add(new THREE.Mesh(mergeParts(eyeParts), eyeMat));

  /* hair: cap at the hairline, fringe, back mass, side locks */
  const HAIR_HI = 0x3d2a22;
  const hairParts = [];
  /* cap over the skull, pulled back off the forehead */
  hairParts.push({ geo: new THREE.SphereGeometry(0.121, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), matrix: M4(0, 0.030, 0.006, 0.34, 0, 0), color: HAIR });
  /* volume on top: the swept-up mass of the updo */
  hairParts.push({ geo: new THREE.SphereGeometry(0.112, 18, 14), matrix: M4(0, 0.086, 0.010, 0, 0, 0, 1.04, 0.60, 0.98), color: HAIR });
  hairParts.push({ geo: new THREE.SphereGeometry(0.086, 16, 12), matrix: M4(-0.018, 0.130, 0.006, 0, 0, 0.22, 1.02, 0.56, 0.92), color: HAIR });
  /* extra crown volume so the updo has a soft mass instead of a cap */
  hairParts.push({ geo: new THREE.SphereGeometry(0.100, 18, 14), matrix: M4(-0.006, 0.104, 0.028, 0.10, 0, 0.12, 1.08, 0.74, 1.00), color: HAIR });
  hairParts.push({ geo: new THREE.SphereGeometry(0.062, 14, 10), matrix: M4(0.034, 0.126, 0.030, 0, 0, -0.30, 1.02, 0.66, 0.94), color: HAIR_HI });
  /* bun at the crown-back */
  hairParts.push({ geo: new THREE.SphereGeometry(0.060, 16, 12), matrix: M4(0.004, 0.196, 0.044, 0.26, 0, 0.10, 1.02, 0.98, 1.0), color: HAIR });
  hairParts.push({ geo: new THREE.SphereGeometry(0.040, 14, 10), matrix: M4(-0.040, 0.212, 0.050, 0, 0, 0.32, 1.0, 0.92, 1.0), color: HAIR_HI });
  hairParts.push({ geo: new THREE.SphereGeometry(0.032, 12, 10), matrix: M4(0.044, 0.220, 0.054, 0, 0, -0.26, 1.0, 0.90, 1.0), color: HAIR });
  /* the twist where the hair is gathered */
  hairParts.push({ geo: new THREE.TorusGeometry(0.030, 0.010, 6, 12), matrix: M4(0.006, 0.152, 0.050, 1.20, 0, 0.20), color: HAIR_HI });
  /* wavy sweep lines across the top so the volume reads as hair, not a helmet */
  for (let i = 0; i < 3; i++) {
    hairParts.push({
      geo: new THREE.CylinderGeometry(0.013, 0.020, 0.150, 8),
      matrix: M4(-0.030 + i * 0.030, 0.108, -0.026 + i * 0.020, 1.15, 0, -0.35 + i * 0.18),
      color: i === 1 ? HAIR_HI : HAIR,
    });
  }
  /* swept fringe so the hairline is not a hard line across the forehead */
  hairParts.push({ geo: new THREE.SphereGeometry(0.058, 14, 10), matrix: M4(0.024, 0.052, -0.062, 0.30, 0.20, 0.30, 1.15, 0.40, 0.72), color: HAIR });
  hairParts.push({ geo: new THREE.SphereGeometry(0.044, 12, 10), matrix: M4(-0.040, 0.058, -0.052, 0.24, -0.15, -0.35, 1.05, 0.34, 0.62), color: HAIR_HI });
  /* loose strands framing the face on both sides */
  /* face-framing strands: two flat tapered ribbons per side that hug the head down to the jaw */
  const strandSpecs = [
    { x: 0.098, y: 0.048, z: -0.060, len: 0.120, tilt: 0.10, roll: 0.10 },
    { x: 0.106, y: 0.042, z: -0.014, len: 0.148, tilt: 0.05, roll: -0.05 },
  ];
  for (const sx of [-1, 1]) {
    for (const sp of strandSpecs) {
      hairParts.push({
        geo: new THREE.CylinderGeometry(0.022, 0.005, sp.len, 6),
        matrix: M4(sx * sp.x, sp.y - sp.len / 2, sp.z, sp.tilt * 0.4, 0, sx * sp.roll, 1, 1, 0.32),
        color: sp.len > 0.14 ? HAIR_HI : HAIR,
      });
    }
    /* side lock */
    hairParts.push({ geo: new THREE.SphereGeometry(0.030, 10, 8), matrix: M4(sx * 0.096, -0.040, -0.010, 0, 0, 0, 0.58, 1.55, 0.80), color: HAIR });
  }
  /* back mass below the bun */
  hairParts.push({ geo: new THREE.SphereGeometry(0.098, 16, 12), matrix: M4(0, -0.006, 0.052, 0, 0, 0, 0.96, 0.92, 0.84), color: HAIR });
  head.add(new THREE.Mesh(mergeParts(hairParts), hairMat));

  /* ponytail: own group so it can swing */
  const pony = new THREE.Group();
  pony.position.set(0, 0.050, 0.098);
  head.add(pony);
  const ponyParts = [];
  ponyParts.push({ geo: new THREE.TorusGeometry(0.026, 0.011, 6, 12), matrix: M4(0, -0.008, 0.008, Math.PI / 2, 0, 0), color: SOLE });
  ponyParts.push({ geo: new THREE.CylinderGeometry(0.030, 0.040, 0.10, 12), matrix: M4(0, -0.072, 0.042, 0.42, 0, 0), color: HAIR });
  ponyParts.push({ geo: new THREE.CylinderGeometry(0.019, 0.032, 0.12, 12), matrix: M4(0, -0.160, 0.098, 0.52, 0, 0), color: HAIR });
  ponyParts.push({ geo: new THREE.SphereGeometry(0.024, 10, 8), matrix: M4(0, -0.218, 0.140, 0, 0, 0, 1, 1.25, 1), color: HAIR });
  pony.add(new THREE.Mesh(mergeParts(ponyParts), hairMat));

  /* ---------------- limbs ---------------- */
  function segment(rTop, rBot, len, color, extras) {
    const parts = [];
    parts.push({ geo: new THREE.SphereGeometry(rTop, 14, 10), matrix: M4(0, 0, 0), color });
    parts.push({ geo: new THREE.CylinderGeometry(rTop, rBot, len, 14, 1), matrix: M4(0, -len / 2, 0), color });
    parts.push({ geo: new THREE.SphereGeometry(rBot, 14, 10), matrix: M4(0, -len, 0), color });
    if (extras) for (const ex of extras) parts.push(ex);
    return new THREE.Mesh(mergeParts(parts), bodyMat);
  }

  const thighTop = 0.082, thighBot = 0.062, thighLen = 0.52;
  const shinTop = 0.058, shinBot = 0.040, shinLen = 0.48;

  function makeThigh(side) {
    return segment(thighTop, thighBot, thighLen, SKIN, [
      /* baggy jean: hip block all the way to the knee, so no skin shows at the joint */
      { geo: new THREE.SphereGeometry(thighTop + 0.008, 16, 12), matrix: M4(0, 0.028, 0, 0, 0, 0, 1.04, 0.90, 1.10), color: JEANS },
      /* one continuous tube from hip past the knee, so there is no seam across the leg */
      { geo: new THREE.CylinderGeometry(thighTop + 0.008, thighBot + 0.031, thighLen + 0.10, 18, 1), matrix: M4(0, -(thighLen + 0.10) / 2 + 0.05, 0, 0, 0, 0, 1.0, 1.0, 1.08), color: JEANS },
      /* cargo pocket on the outer front of the thigh, where it shows from the front */
      { geo: new THREE.BoxGeometry(0.050, 0.100, 0.028), matrix: M4(side * 0.060, -thighLen * 0.46, -0.080), color: JEANS_DK },
      { geo: new THREE.BoxGeometry(0.054, 0.018, 0.024), matrix: M4(side * 0.060, -thighLen * 0.34, -0.082), color: 0x45454e },
    ]);
  }
  function makeShin() {
    return segment(shinTop, shinBot, shinLen, SKIN, [
      { geo: new THREE.CylinderGeometry(shinTop + 0.035, shinBot + 0.059, shinLen + 0.02, 18, 1), matrix: M4(0, -shinLen * 0.5, 0, 0, 0, 0, 1.0, 1.0, 1.08), color: JEANS },
      /* frayed hem sitting on the sneaker */
      { geo: new THREE.CylinderGeometry(shinBot + 0.061, shinBot + 0.055, 0.028, 18, 1), matrix: M4(0, -(shinLen - 0.002), 0, 0, 0, 0, 1.0, 1.0, 1.08), color: 0x3a3a42 },
      { geo: new THREE.CylinderGeometry(shinBot + 0.010, shinBot + 0.007, 0.045, 12), matrix: M4(0, -(shinLen - 0.020), 0), color: 0xf3f1ec },
      /* sneaker: white upper with a toe, a heel and a dark sole */
      { geo: new THREE.BoxGeometry(0.096, 0.056, 0.200), matrix: M4(0, -(shinLen + 0.036), -0.034), color: SHOE },
      { geo: new THREE.SphereGeometry(0.052, 14, 10), matrix: M4(0, -(shinLen + 0.040), -0.126, 0, 0, 0, 0.94, 0.80, 1.10), color: SHOE },
      { geo: new THREE.SphereGeometry(0.048, 12, 10), matrix: M4(0, -(shinLen + 0.046), 0.056, 0, 0, 0, 0.96, 0.78, 0.80), color: SHOE },
      { geo: new THREE.BoxGeometry(0.102, 0.020, 0.230), matrix: M4(0, -(shinLen + 0.066), -0.038), color: 0x24242a },
      { geo: new THREE.BoxGeometry(0.030, 0.016, 0.062), matrix: M4(0, -(shinLen + 0.006), -0.062, 0.18, 0, 0), color: 0xe9e5dd },
    ]);
  }
  function makeUpperArm() {
    return segment(0.050, 0.041, 0.28, SKIN, [
      { geo: new THREE.SphereGeometry(0.066, 14, 12), matrix: M4(0, -0.005, 0, 0, 0, 0, 1, 0.92, 0.95), color: SKIN },
      { geo: new THREE.CylinderGeometry(0.065, 0.056, 0.165, 16, 1), matrix: M4(0, -0.082, 0), color: SKIN },
      { geo: new THREE.CylinderGeometry(0.057, 0.055, 0.016, 16, 1), matrix: M4(0, -0.168, 0), color: SKIN_DK },
    ]);
  }
  function makeForearm() {
    return segment(0.040, 0.029, 0.26, SKIN, [
      { geo: new THREE.SphereGeometry(0.043, 12, 10), matrix: M4(0, -0.288, -0.006, 0, 0, 0, 0.80, 1.10, 0.58), color: SKIN },
    ]);
  }

  function makeLeg(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.094, -0.030, 0);
    pivot.add(makeThigh(side));
    const joint = new THREE.Group();
    joint.position.y = -thighLen;
    joint.add(makeShin());
    pivot.add(joint);
    hips.add(pivot);
    return { pivot, joint };
  }
  function makeArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.132, 0.415, 0);
    pivot.add(makeUpperArm());
    const joint = new THREE.Group();
    joint.position.y = -0.28;
    joint.add(makeForearm());
    pivot.add(joint);
    chest.add(pivot);
    return { pivot, joint };
  }

  const legL = makeLeg(1), legR = makeLeg(-1);
  const armL = makeArm(1), armR = makeArm(-1);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: softShadowTex, transparent: true, depthWrite: false, opacity: 0.9 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  shadow.scale.set(0.95, 1.1, 1);
  shadow.renderOrder = 1;
  root.add(shadow);

  root.userData = { body, hips, chest, head, pony, legL, legR, armL, armR, shadow };
  return root;
}

const player = buildPlayer();
player.position.set(0, 0, 0);
player.scale.setScalar(1.11);
scene.add(player);

const P = player.userData;

/* ---------------- the reference outfit: white butterfly tank, black biker jacket ---------------- */
function butterfly(g, cx, cy, s, col, ys = 1) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s * ys);
  g.fillStyle = col;
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, -6);
    g.bezierCurveTo(sx * 26, -30, sx * 40, -6, sx * 10, 4);
    g.bezierCurveTo(sx * 34, 8, sx * 22, 30, sx * 2, 12);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(sx * 2, 6);
    g.bezierCurveTo(sx * 18, 12, sx * 16, 26, sx * 3, 22);
    g.closePath();
    g.fill();
  }
  g.fillRect(-2, -12, 4, 26);
  g.restore();
}

const tankTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#f7f4ef'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,0.10)'; g.lineWidth = 2;
  g.strokeRect(1, 1, w - 2, h - 2);
  butterfly(g, w / 2, h * 0.30, 0.62, '#161219', 1.18);
  g.strokeStyle = 'rgba(20,16,24,0.55)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 2); g.lineTo(w, 2); g.stroke();
});
const tankMat = new THREE.MeshStandardMaterial({ map: tankTex, roughness: 0.85, metalness: 0.0, side: THREE.DoubleSide, emissive: 0x4a453f, emissiveIntensity: 1 });
const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.130, 0.106, 0.360, 24, 1, true), tankMat);
tank.scale.z = 0.82;
tank.position.set(0, 0.266, 0);
P.chest.add(tank);
for (const sx of [-1, 1]) {
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.070, 0.014), tankMat);
  strap.position.set(sx * 0.066, 0.462, -0.014);
  strap.rotation.set(0.10, 0, sx * -0.26);
  P.chest.add(strap);
}

const goldMat = new THREE.MeshStandardMaterial({ color: 0xd8a94a, roughness: 0.30, metalness: 0.85 });
const chainMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.80 });
const bagMat = new THREE.MeshStandardMaterial({ color: 0x121218, roughness: 0.55, metalness: 0.05 });

/* ---------------- Leffy garage: outfits, makeup and temporary bikes ---------------- */
const cosmetics = {
  outfit: 0,
  makeup: 0,
  rideTime: 0,
  rideDuration: 8,
};
const outfitColors = [0x15151b, 0xe65b8a, 0x7456c8, 0xe6a52e];
const outfitNames = ['اللوك الأساسي', 'وردي', 'بنفسجي', 'ذهبي'];
const makeupNames = ['طبيعي', 'سهرة', 'بدون مكياج'];
/* accessories: gold hoops, chain necklace with a pendant, quilted chain bag worn cross-body */
const accParts = [];
for (const sx of [-1, 1]) {
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0035, 6, 14), goldMat);
  hoop.position.set(sx * 0.100, -0.030, -0.004);
  hoop.rotation.y = Math.PI / 2;
  P.head.add(hoop); accParts.push(hoop);
}
const necklace = new THREE.Mesh(new THREE.TorusGeometry(0.050, 0.0028, 6, 20), chainMat);
necklace.position.set(0, 0.452, -0.006);
necklace.rotation.x = Math.PI / 2 - 0.18;
P.chest.add(necklace); accParts.push(necklace);
const pendant = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.022, 0.006), goldMat);
pendant.position.set(0, 0.402, -0.086);
P.chest.add(pendant); accParts.push(pendant);
const bagBody = new THREE.Mesh(new THREE.BoxGeometry(0.090, 0.064, 0.034), bagMat);
bagBody.position.set(0.098, 0.086, -0.052);
bagBody.rotation.set(0.10, -0.28, 0.10);
P.chest.add(bagBody); accParts.push(bagBody);
const bagFlap = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.026, 0.038), bagMat);
bagFlap.position.set(0.098, 0.112, -0.053);
bagFlap.rotation.set(0.10, -0.28, 0.10);
P.chest.add(bagFlap); accParts.push(bagFlap);
const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.014, 0.008), goldMat);
clasp.position.set(0.098, 0.100, -0.074);
P.chest.add(clasp); accParts.push(clasp);
/* bag chain: a short dark strap from the hip up over one shoulder, hugging the body */
const strapA = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.240, 0.008), bagMat);
strapA.position.set(0.100, 0.240, 0.028);
strapA.rotation.set(0.0, 0.0, 0.30);
P.chest.add(strapA); accParts.push(strapA);

const jacketMat = new THREE.MeshStandardMaterial({ color: outfitColors[0], roughness: 0.42, metalness: 0.18 });
const jacketTrimMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.30, metalness: 0.65 });
const lapelMat = new THREE.MeshStandardMaterial({ color: 0x24242c, roughness: 0.26, metalness: 0.42 });
const jacketParts = [];
/* biker jacket worn off the shoulders: open shell, no shoulder caps, collar up, sleeves dropped down the arms */
/* the body of the jacket covers her back and sides only, so the white tank runs down the centre front */
const jacketBack = new THREE.Mesh(new THREE.CylinderGeometry(0.150, 0.144, 0.325, 20, 1, true, -Math.PI * 0.47, Math.PI * 0.94), jacketMat);
jacketBack.scale.z = 0.86;
jacketBack.position.set(0, 0.278, 0.006);
P.chest.add(jacketBack); jacketParts.push(jacketBack);
for (const sx of [-1, 1]) {
  /* front panel hanging open down her side */
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.292, 0.022), jacketMat);
  panel.position.set(sx * 0.120, 0.288, -0.026);
  panel.rotation.set(0.03, -sx * 0.92, sx * -0.02);
  P.chest.add(panel); jacketParts.push(panel);
  /* lapel: the folded edge of that panel, angled out over the tank */
  /* notched lapel folded back over the chest, in a slightly shinier black so the fold catches light */
  const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.168, 0.013), lapelMat);
  lapel.position.set(sx * 0.084, 0.360, -0.086);
  lapel.rotation.set(0.04, -sx * 1.34, sx * -0.30);
  P.chest.add(lapel); jacketParts.push(lapel);
  /* the notch: the upper corner of the lapel turned back */
  const notch = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.058, 0.013), lapelMat);
  notch.position.set(sx * 0.058, 0.424, -0.060);
  notch.rotation.set(0.05, -sx * 1.34, sx * -0.66);
  P.chest.add(notch); jacketParts.push(notch);
  /* two silver studs at the lapel edge */
  for (let i = 0; i < 2; i++) {
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.0072, 8, 6), jacketTrimMat);
    stud.position.set(sx * (0.084 - i * 0.006), 0.352 - i * 0.052, -0.094 + i * 0.004);
    P.chest.add(stud); jacketParts.push(stud);
  }
  /* belt tab at the hem with a small buckle */
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.026, 0.016), lapelMat);
  tab.position.set(sx * 0.104, 0.150, -0.048);
  tab.rotation.set(0, -sx * 0.92, 0);
  P.chest.add(tab); jacketParts.push(tab);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.008), jacketTrimMat);
  buckle.position.set(sx * 0.118, 0.150, -0.062);
  buckle.rotation.set(0, -sx * 0.92, 0);
  P.chest.add(buckle); jacketParts.push(buckle);
}
/* collar standing at the back of her neck */
const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.092, 0.098, 18, 1, true, -Math.PI * 0.44, Math.PI * 0.88), jacketMat);
collar.position.set(0, 0.458, 0.012);
collar.rotation.x = -0.12;
P.chest.add(collar); jacketParts.push(collar);
/* silver zip line down one panel edge */
const zipLine = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.268, 0.010), jacketTrimMat);
zipLine.position.set(0.080, 0.286, -0.080);
zipLine.rotation.set(0.03, -0.92, 0);
P.chest.add(zipLine); jacketParts.push(zipLine);
for (const arm of [P.armL, P.armR]) {
  /* sleeve starts under the bare shoulder and runs down the arm as one piece with the body */
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 12), jacketMat);
  cap.position.set(0, -0.062, 0);
  cap.scale.set(1.0, 0.94, 1.0);
  arm.pivot.add(cap); jacketParts.push(cap);
  /* upper sleeve, tapering in toward the elbow */
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.057, 0.215, 16, 1), jacketMat);
  upper.position.set(0, -0.170, 0);
  arm.pivot.add(upper); jacketParts.push(upper);
  /* forearm sleeve, angled a few degrees so the arm reads bent */
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.057, 0.047, 0.205, 16, 1), jacketMat);
  lower.position.set(0, -0.372, -0.020);
  lower.rotation.x = -0.14;
  arm.pivot.add(lower); jacketParts.push(lower);
  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.057, 12, 10), jacketMat);
  elbow.position.set(0, -0.272, 0);
  arm.pivot.add(elbow); jacketParts.push(elbow);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.009, 6, 16), jacketTrimMat);
  cuff.rotation.x = Math.PI / 2 - 0.14;
  cuff.position.set(0, -0.472, -0.034);
  arm.pivot.add(cuff); jacketParts.push(cuff);
}

const makeupGroup = new THREE.Group();
P.head.add(makeupGroup);
const blushMat = new THREE.MeshStandardMaterial({ color: 0xe2a0a6, roughness: 0.95, transparent: true, opacity: 0.34, depthWrite: false });
const linerMat = new THREE.MeshStandardMaterial({ color: 0x24151a, roughness: 0.55 });
const shadowMatMakeup = new THREE.MeshStandardMaterial({ color: 0xb0839a, roughness: 0.9, transparent: true, opacity: 0.30, depthWrite: false });
for (const side of [-1, 1]) {
  const blush = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 12, 8), blushMat);
  blush.scale.set(1.20, 0.85, 0.28);
  blush.position.set(side * 0.056, -0.031, -0.094);
  blush.renderOrder = 3;
  makeupGroup.add(blush);
  const liner = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.0042, 0.007), linerMat);
  liner.position.set(side * 0.046, 0.034, -0.101);
  liner.rotation.z = side * -0.10;
  makeupGroup.add(liner);
  const shadow = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.0065, 0.005), shadowMatMakeup);
  shadow.position.set(side * 0.046, 0.0285, -0.099);
  shadow.renderOrder = 3;
  makeupGroup.add(shadow);
}
function applyCosmetics() {
  jacketMat.color.setHex(outfitColors[cosmetics.outfit]);
  const jacketOn = true;
  for (const part of jacketParts) part.visible = jacketOn;
  makeupGroup.visible = cosmetics.makeup !== 2;
  makeupGroup.scale.setScalar(cosmetics.makeup === 1 ? 1.05 : 0.85);
  if (cosmetics.makeup === 1) {
    blushMat.color.setHex(0xc96a83);
    blushMat.opacity = 0.46;
    shadowMatMakeup.color.setHex(0x7d4a68);
    shadowMatMakeup.opacity = 0.46;
  } else {
    blushMat.color.setHex(0xe2a0a6);
    blushMat.opacity = 0.30;
    shadowMatMakeup.color.setHex(0xb0839a);
    shadowMatMakeup.opacity = 0.24;
  }
}
applyCosmetics();

/* Procedural 3D motorcycles. The player rides for a short boost window. */
function buildMotorcycle(color = 0xe94b35, style = 0) {
  const bike = new THREE.Group();
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17191f, roughness: 0.94 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9c4cf, metalness: 0.72, roughness: 0.28 });
  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.28, roughness: 0.34 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x242936, roughness: 0.62 });
  const wheelGeo = new THREE.TorusGeometry(0.30, 0.075, 10, 24);
  for (const z of [-0.68, 0.68]) {
    const wheel = new THREE.Mesh(wheelGeo, rubber);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(0, 0.34, z);
    bike.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.13, 16), metal);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(0, 0.34, z);
    bike.add(hub);
  }
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.85), metal);
  frame.position.set(0, 0.62, 0.02);
  bike.add(frame);
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 12), paint);
  tank.scale.set(0.78, 0.66, 1.15);
  tank.position.set(0, 0.78, -0.13);
  bike.add(tank);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.10, style === 1 ? 0.62 : 0.48), dark);
  seat.position.set(0, 0.88, style === 1 ? 0.32 : 0.36);
  bike.add(seat);
  if (style === 0) {
    // Sport bike: aerodynamic side fairings.
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.28, 0.42), paint);
    fairing.position.set(0, 0.61, -0.20);
    fairing.rotation.x = -0.12;
    bike.add(fairing);
  } else if (style === 1) {
    // City scooter: broad front shield and step-through footboard.
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.48, 0.18), paint);
    shield.position.set(0, 0.72, -0.49);
    shield.rotation.x = -0.12;
    bike.add(shield);
    const footboard = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.48), dark);
    footboard.position.set(0, 0.43, 0.05);
    bike.add(footboard);
  } else {
    // Classic motorcycle: visible side covers and a longer fuel tank.
    tank.scale.set(0.90, 0.72, 1.38);
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.30), paint);
    cover.position.set(0, 0.57, 0.39);
    bike.add(cover);
  }
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.68, 10), metal);
  fork.position.set(0, 0.62, -0.56);
  fork.rotation.x = -0.18;
  bike.add(fork);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 10), dark);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(0, 1.02, -0.60);
  bike.add(handle);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), new THREE.MeshStandardMaterial({ color: 0xfff0bd, emissive: 0x6b4a1c }));
  lamp.position.set(0, 0.83, -0.70);
  bike.add(lamp);
  const rear = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.24), paint);
  rear.position.set(0, 0.68, 0.70);
  bike.add(rear);
  bike.position.y = 0.02;
  bike.visible = false;
  scene.add(bike);
  return bike;
}
const bikes = [buildMotorcycle(0xe94b35, 0), buildMotorcycle(0x258bd0, 1), buildMotorcycle(0x292d38, 2)];
let activeBike = 0;
function activateBike() {
  if (state.mode !== 'playing' || cosmetics.rideTime > 0) return;
  cosmetics.rideTime = cosmetics.rideDuration;
  activeBike = (activeBike + 1) % bikes.length;
  bikes.forEach((b, i) => b.visible = i === activeBike);
  player.visible = true;
  if (el.bikeBtn) el.bikeBtn.textContent = '🏍️ ' + cosmetics.rideDuration + 'ث';
}
function chooseOutfit(index) {
  cosmetics.outfit = index % outfitColors.length;
  applyCosmetics();
  document.querySelectorAll('[data-outfit]').forEach((b, i) => b.classList.toggle('selected', i === cosmetics.outfit));
}
function chooseMakeup(index) {
  cosmetics.makeup = index % makeupNames.length;
  applyCosmetics();
  document.querySelectorAll('[data-makeup]').forEach((b, i) => b.classList.toggle('selected', i === cosmetics.makeup));
}
if (el.bikeBtn) el.bikeBtn.addEventListener('click', activateBike);

/* ---- garage open/close: camera reframes so the whole character stays visible ---- */
const garage = { open: false, top: 0.56 };
function syncGarageCamera() {
  if (!el.customPanel) return;
  const rect = el.customPanel.getBoundingClientRect();
  garage.top = Math.max(0.30, Math.min(0.85, rect.top / window.innerHeight));
}
function openGarage() {
  if (!el.customPanel) return;
  el.customPanel.classList.remove('hide');
  document.body.classList.add('garage-open');
  garage.open = true;
  syncGarageCamera();
}
function closeGarage() {
  if (!el.customPanel) return;
  el.customPanel.classList.add('hide');
  document.body.classList.remove('garage-open');
  garage.open = false;
}
if (el.customBtn && el.customPanel) el.customBtn.addEventListener('click', openGarage);
if (el.closeCustom && el.customPanel) el.closeCustom.addEventListener('click', closeGarage);
if (el.panelPlay) el.panelPlay.addEventListener('click', () => { closeGarage(); startGame(); });
document.querySelectorAll('[data-outfit]').forEach((b, i) => b.addEventListener('click', () => chooseOutfit(i)));
document.querySelectorAll('[data-makeup]').forEach((b, i) => b.addEventListener('click', () => chooseMakeup(i)));

let playerTris = 0, playerMeshes = 0;
player.traverse((o) => {
  if (o.isMesh && o.geometry) {
    const g = o.geometry;
    playerTris += Math.round((g.index ? g.index.count : g.attributes.position.count) / 3);
    playerMeshes++;
  }
});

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
  road.material.map.offset.y += dz / 10;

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
      p.position.z -= 165 + Math.random() * 30;
      const kind = p.userData.kind;
      const range = PROP_DIST[kind] || [7.6, 8];
      const dist = range[0] + Math.random() * (range[1] - range[0]);
      if (kind !== 'bridge') p.position.x = Math.sign(p.position.x || 1) * dist;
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
let lastScore = -1, lastCoins = -1, lastDist = -1, lastLevel = -1;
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
  const d = Math.floor(state.dist);
  if (d !== lastDist) {
    if (el.dist) el.dist.textContent = String(d);
    lastDist = d;
  }
  const lv = 1 + Math.floor(state.dist / 400);
  if (lv !== lastLevel) {
    if (el.level) el.level.textContent = String(lv);
    lastLevel = lv;
  }
  if (el.boostBar) {
    const p = THREE.MathUtils.clamp((state.speed - CFG.speedStart) / (CFG.speedMax - CFG.speedStart), 0, 1);
    el.boostBar.style.transform = 'scaleX(' + (0.10 + 0.90 * p).toFixed(3) + ')';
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
  cosmetics.rideTime = 0;
  player.visible = true;
  bikes.forEach((b) => b.visible = false);
  if (el.bikeBtn) el.bikeBtn.textContent = '🏍️ اركبي';
  player.rotation.set(0, 0, 0);
  P.body.rotation.set(0, 0, 0);
  P.body.position.set(0, 0, 0);
  P.body.scale.set(1, 1, 1);
  el.start.classList.add('hide');
  if (el.customPanel) el.customPanel.classList.add('hide');
  if (el.bikeBtn) el.bikeBtn.style.display = 'block';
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
  if (el.bikeBtn) el.bikeBtn.style.display = 'none';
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
const CAM_Z = 6.6, CAM_Y = 3.45;
let camTargetZ = null;

function updateCamera(dt, instant) {
  const aspect = camera.aspect;
  const wantFov = THREE.MathUtils.radToDeg(2 * Math.atan(CFG.roadHalf / (CAM_Z * Math.max(0.25, aspect))));
  camera.fov = THREE.MathUtils.clamp(wantFov, 52, 82);

  const show = state.mode === 'ready';
  faceKey.intensity = show ? 14 : 0;
  charKey.intensity = garage.open ? 26 : 0;
  charRim.intensity = garage.open ? 13 : 0;
  charTop.intensity = garage.open ? 12 : 0;

  /* with the wardrobe open, fit the whole character into the band above the sheet */
  if (garage.open) {
    const fovV = 46;
    const H = 2.40;                                   // her height in world units
    const bandTop = 0.055;                            // leave room for the sound buttons
    const band = Math.max(0.24, garage.top - 0.03 - bandTop);   // the strip above the wardrobe sheet
    const visibleH = (H / band) * 1.02;               // a hair of headroom
    const bandCentre = bandTop + band / 2;
    const dist = visibleH / (2 * Math.tan(THREE.MathUtils.degToRad(fovV / 2)));
    const lookY = H * 0.5 + (bandCentre - 0.5) * visibleH;   // put her mid-body on the band centre
    camTargetZ = -dist;
    /* warm her up in the garage: the scene's cyan fill turns bare skin green otherwise */
    fill.intensity = 0.26; sun.intensity = 0.95; neonA.intensity = 7; neonB.intensity = 5;
    camera.fov = fovV;
    const k0 = instant ? 1 : 1 - Math.exp(-dt * 7.5);
    camera.position.x += (0.34 - camera.position.x) * k0;
    camera.position.y += (1.18 - camera.position.y) * k0;
    camera.position.z += (camTargetZ - camera.position.z) * k0;
    camLook.x += (0 - camLook.x) * k0;
    camLook.y += (lookY - camLook.y) * k0;
    camLook.z += (0 - camLook.z) * k0;
    camera.lookAt(camLook);
    camera.updateProjectionMatrix();
    return;
  }

  camTargetZ = null;
  fill.intensity = 0.85; sun.intensity = 1.25; neonA.intensity = 22; neonB.intensity = 22;
  const tx = show ? 0.92 : 0;
  const ty = show ? 1.62 : CAM_Y;
  const tz = show ? 4.35 : CAM_Z;
  const lx = 0, ly = show ? 1.08 : 1.0, lz = show ? -2.2 : -6.5;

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
window.addEventListener('resize', () => { resize(); syncGarageCamera(); });
window.addEventListener('orientationchange', () => setTimeout(() => { resize(); syncGarageCamera(); }, 120));

/* ---------------- per-frame update ---------------- */
function animatePlayer(dt) {
  const cyc = state.t * (6.5 + state.speed * 0.22);
  const s = Math.sin(cyc), c = Math.cos(cyc);

  if (state.mode === 'crash' || state.mode === 'over') {
    const k = Math.min(1, state.crashT * 3.2);
    P.body.rotation.x = -1.10 * k;
    P.body.position.y = -0.30 * k;
    player.rotation.z = 0.55 * k;
    return;
  }

  if (cosmetics.rideTime > 0 && state.mode === 'playing') {
    const bob = Math.sin(state.t * 11) * 0.006;
    P.body.rotation.x = 0.06;
    P.body.position.y = bob;
    P.hips.rotation.set(0, 0, 0);
    P.chest.rotation.set(0.30, 0, 0);
    P.legL.pivot.rotation.set(-1.32, 0, 0.16); P.legL.joint.rotation.x = 1.48;
    P.legR.pivot.rotation.set(-1.26, 0, -0.16); P.legR.joint.rotation.x = 1.42;
    P.armL.pivot.rotation.set(-1.16, 0, 0.22); P.armR.pivot.rotation.set(-1.16, 0, -0.22);
    P.armL.joint.rotation.x = -0.34; P.armR.joint.rotation.x = -0.34;
    P.pony.rotation.x += (-0.52 - P.pony.rotation.x) * Math.min(1, dt * 8);
    P.pony.rotation.z = Math.sin(state.t * 3.4) * 0.13;
    return;
  }

  if (state.mode === 'ready') {
    P.body.position.y = Math.sin(state.t * 1.6) * 0.012;
    P.body.rotation.x = 0;
    P.hips.rotation.set(0, Math.sin(state.t * 0.7) * 0.04, 0);
    P.chest.rotation.set(0.02, Math.sin(state.t * 0.9) * 0.06, 0);
    P.legL.pivot.rotation.x = 0.03; P.legR.pivot.rotation.x = -0.05;
    P.legL.joint.rotation.x = 0.06; P.legR.joint.rotation.x = 0.11;
    P.armL.pivot.rotation.set(0.05, 0, 0.17); P.armR.pivot.rotation.set(-0.02, 0, -0.17);
    P.armL.joint.rotation.x = -0.10; P.armR.joint.rotation.x = -0.14;
    P.pony.rotation.x += (-0.12 - P.pony.rotation.x) * Math.min(1, dt * 6);
    P.pony.rotation.z = Math.sin(state.t * 1.1) * 0.05;
    return;
  }

  if (state.sliding > 0) {
    P.body.position.y = -0.34;
    P.body.rotation.x = -0.42;
    P.legL.pivot.rotation.x = -1.25; P.legL.joint.rotation.x = 0.30;
    P.legR.pivot.rotation.x = 0.55;  P.legR.joint.rotation.x = 1.85;
    P.armL.pivot.rotation.x = 0.90;  P.armR.pivot.rotation.x = 0.75;
    P.armL.joint.rotation.x = -0.50; P.armR.joint.rotation.x = -0.50;
    P.armL.pivot.rotation.z = 0.45;  P.armR.pivot.rotation.z = -0.45;
    P.chest.rotation.set(0.15, 0, 0);
    P.hips.rotation.set(0, 0.10, 0);
    P.pony.rotation.x += (-0.55 - P.pony.rotation.x) * Math.min(1, dt * 12);
    return;
  }

  P.body.rotation.x = 0;

  if (state.y > 0.001) {
    P.body.position.y = 0;
    P.legL.pivot.rotation.x = -0.95; P.legL.joint.rotation.x = 1.45;
    P.legR.pivot.rotation.x = 0.30;  P.legR.joint.rotation.x = 1.15;
    P.armL.pivot.rotation.x = -2.05; P.armR.pivot.rotation.x = -1.85;
    P.armL.joint.rotation.x = -0.35; P.armR.joint.rotation.x = -0.35;
    P.armL.pivot.rotation.z = 0.55;  P.armR.pivot.rotation.z = -0.55;
    P.hips.rotation.set(0, 0, 0);
    P.chest.rotation.set(-0.10, 0, 0);
    P.pony.rotation.x += (-0.75 - P.pony.rotation.x) * Math.min(1, dt * 9);
    return;
  }

  /* run cycle */
  P.body.position.y = Math.abs(Math.sin(cyc)) * 0.045 - 0.012;
  P.hips.rotation.set(0, s * 0.13, -s * 0.04);
  P.chest.rotation.set(0.06 + Math.abs(c) * 0.02, -s * 0.10, 0);

  P.legL.pivot.rotation.x = s * 0.85;
  P.legR.pivot.rotation.x = -s * 0.85;
  P.legL.joint.rotation.x = Math.max(0, -s) * 1.35;
  P.legR.joint.rotation.x = Math.max(0, s) * 1.35;

  P.armL.pivot.rotation.x = -s * 0.95;
  P.armR.pivot.rotation.x = s * 0.95;
  P.armL.joint.rotation.x = -0.55 - Math.max(0, -s) * 0.5;
  P.armR.joint.rotation.x = -0.55 - Math.max(0, s) * 0.5;
  P.armL.pivot.rotation.z = 0.14;
  P.armR.pivot.rotation.z = -0.14;

  /* ponytail follow-through: lags the stride */
  const tgt = -0.30 + Math.sin(cyc - 0.9) * 0.30;
  P.pony.rotation.x += (tgt - P.pony.rotation.x) * Math.min(1, dt * 11);
  P.pony.rotation.z = Math.sin(cyc * 0.5 + 0.4) * 0.20;
  P.pony.rotation.y = -s * 0.10;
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

    // temporary motorcycle ride: short collision shield
    if (cosmetics.rideTime > 0) {
      cosmetics.rideTime = Math.max(0, cosmetics.rideTime - dt);
      if (el.bikeBtn) el.bikeBtn.textContent = '🏍️ ' + Math.ceil(cosmetics.rideTime) + 'ث';
      if (cosmetics.rideTime <= 0) {
        bikes.forEach((b) => b.visible = false);
        player.visible = true;
        if (el.bikeBtn) el.bikeBtn.textContent = '🏍️ اركبي';
      }
    }

    // collisions
    for (const o of obstacles) {
      if (cosmetics.rideTime > 0) break;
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
  for (const bike of bikes) {
    bike.position.x = state.x;
    bike.position.z = -0.26;
    bike.position.y = 0.04;
    bike.scale.set(1.2, 1.2, 0.95);
    bike.rotation.z = -state.lean * 0.10;
    bike.rotation.y = -state.lean * 0.12;
  }
  state.lean += (0 - state.lean) * Math.min(1, dt * 6);
  player.rotation.z = -state.lean * 0.18;
  const wantFace = (state.mode === 'ready' && !garage.open) ? Math.PI : 0;
  state.face = state.face === undefined ? wantFace : state.face + (wantFace - state.face) * Math.min(1, dt * 6);
  player.rotation.y = state.face - state.lean * 0.25;

  // shadow under player
  const sh = P.shadow;
  const fade = THREE.MathUtils.clamp(1 - state.y / 2.6, 0.35, 1);
  sh.scale.set(1.05 * fade, 1.25 * fade, 1);
  sh.material.opacity = 0.9 * fade;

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
      fps: Math.round(fpsValue), drawCalls: renderer.info.render.calls, playerTris, playerMeshes,
      triangles: renderer.info.render.triangles,
    };
  },
  start: startGame,
  ride: activateBike,
  outfit: chooseOutfit,
  makeup: chooseMakeup,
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
  coinsNear: () => coins.filter((c) => c.active).map((c) => [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)]).slice(0, 6),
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
  setEnvironment,
  get camera() { return { x: camera.position.x, y: camera.position.y, z: camera.position.z, fov: camera.fov, lookX: camLook.x, lookY: camLook.y, lookZ: camLook.z, top: garage.top, targetZ: camTargetZ }; },
  get environment() { return activeEnv; },
  setSpeed(v) { state.speed = v; },
  clearWorld,
};
