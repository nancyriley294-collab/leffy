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
let _playerH = 0;
function playerHeight() {
  if (_playerH) return _playerH;
  const box = new THREE.Box3().setFromObject(player);
  _playerH = Math.max(1.6, Math.min(3.4, box.max.y - box.min.y));
  return _playerH;
}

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
/* ---------------- Phase B garage: sections, catalogue, gems ---------------- */
const THUMB_IMG = {
  a: 'data:image/webp;base64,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',
  b: 'data:image/webp;base64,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',
  c: 'data:image/webp;base64,UklGRlgSAABXRUJQVlA4IEwSAAAwRQCdASqQAJAAPm0skUYkIiGjLRTd+IANiWIAxJP7yEfk+cXbP9dwRBvLZf+w9cW3j8zH7d+sH6cv8R6WPU4+gB0uP9s/6X7Ve09g1vGr9p4Y+bT55M8OM+tWRVlf8stQL2R5q/1fdq2o9A72b+3d9lqs+D/YA+07k9PRPYD/m3+M/53sx/43kS/Rf9j7Bf85/vvXU9KEHnmvAlX1pRA4TJi/vbPZC2IfADZPutUZmfuFD6Gz7NxYEvZpMMRvjoFyh7IykqZ7prutizT31r6uMQn5zR/nyqgD676dNY6ON8fq9utxzKuDr3QTP0s3OOkeWXxU5aIq46/de0pQjqi2/uoJQZHgl4HbcYNdShB5WpOzH1b9KuXNImFclkH6+uVqI0pVcXXBBNlC24PK62sPNbp+jDGZqc1JS9KMTidLa0d4LSQccJH+Z4+ztmD5Y94Q9nkdUHLb/mZjgMD1JLlQPNBrBwkXbtZGvJPCPqrmcrck6fdd3ste9Q2SB3Gnb8v/I3k6tibueHmDk32IdwYvBmsZ0VPs3nL66xUTSRQ36NxDvfTZSbGbhU8/uojbgyNpyy963Au58NdjmhUh0bp2BOA/0bfihJBb4769j0+uGK3Q+p6ZcW+jk+2hlDLXlhNFpW63UCOOqg4MhusXKEOJCaYbJudUpA1iYDPuV+3sItDTYLXnnxofzomLAG68JgaQZa7GZuN9geXY9h71dOnUlyikvrao+8AW83q4IBfa8NZ4AP77Cb9e8NZEAg4Qa5LcJm5QFwRSPJ/1N4+z9W/yxFRxF43o96qdE6xNMq2wvkrHn3RWKLIUO+YXQWLGRVHsNJk9nS8hhTUaVSXv5Y0UjIO3SfILBj9rjfsTWLaiMnUySgJ3KlZMaG7mk0p0NPUaao3aurcRsMDBaYerX4ZNzRV7SO4b3Hqgglg76gP8mMe1BTbziQbYey8ISJrHaJxcdq2qoNX5uzIVbtIG5PTxMJS7SIi68VZnfi9YhFkCbqYlygKJvE+SlKEO9vmsigjxhu5TPhpivNqTbthchZ8eJJzaVH3gb4nbgAsMr16/lHIgy7rUSS8dKPHrv9/14H0rusrCOQlXLCjTXzr4PIebimFj5Ax+SZrfjVTPFXyBN7Z5fwbY9VFJmglnw4b2dvBd+yZVhzFoCz+7xAuyvSq+AUTcl7NZ+2rzkLdswPb0QO5T1TT4lWk+kDzL/lUjHApj5bwAV9fwOV1oBFBfMdNvAuFZg9igaGqEQ8EajOJ+0UDpEk8pc+mcYAjQx09wicio1Leuz1Rr/DVmqCLp6bZydFN6z7/8/Q0E7ub7WVn9NB9Cau0SzlCkB3Jo8340RDPI//YVe1wjA5N+fCtJ7svTIPD5iQ50woml5oiBHMPIeAdkag51Tuqm4q4YkgIIn2oFUna5l6r42b4OKtPys3dfPkmigcu1xsxK6f7IcAwpi5NYz4uWp7qmXVXycHbJJXF/H6eU5VFMjjLwvPlnZrxS/n59uirdCjOlbNFM+nQvzrCWJ5+OQjGcPftx4GUfOojse+FDGgIGgnoHgNTfRXXTOjW7qTA6capN9H3HuauSJAqUgsj2/OYRM2xFJ8qTHrTggrFGH6NxElacLbAy2OffEUKqO2krwtCe0lAvbjvB0NTTmq7kLXCbZ4P2VDqqveExSlfhN1RtuJQz7pOBVBRgmb7ruKwyA2wwZZDlwXxGm85yIgH56FhgQSSYYMOw21W14VgBFvz6akO0iAyIyVbGeYixD5bHtHDfu4W/v6g0UWfSTKPh9n5zmkuSy+1S+HgJaLBhe1TRZK7n/RjZTRqj7qF6Kr4/ohz88fbD/T/rvDVOnVECXvE9IY5rhl3tMoy3NR96q0rQC7K6B55SDaDDxRTaysd7M7WM6cWsmH4m1wDCrhGSYa7Zfzgu1X4/kZw7SfAeUpKxqNgIp3QmLcdbU6DrwqMXNtd39uQsUZKhUOVhbBhUH8i+955BNWaj+Qv62VT8I8QF8EUJZtiPS2jKf71AAYg7YrRHqJoERd2tA0JoIpvo8B/T3FlsE1RhzWvmBfr1tX8O9rsXDa4J4OIrYHfxNDKWwooi3Bw/MJh6443liDjJToGdmSdrH+UGbUeiRsmKotOla/eDNtzPKnHSEq3HrJafGHl61oKJO0aM7mDs4dIfVsMJYAmhP2gPItsj7TuUCS0OLjXal8A0rbi0bgWrgpUmTAAbd4JLtIX2j2jkyFJ213d85o81AJ5NqrejTMvmab4tCh+UrYzhH2FN9U6fgwDrDh+kOGraPPO4GXYHeOYmJk5esLMVLQHOvYshFK/78FTCeJfKEq6BLhddNlJdSsc/LvzJIwdpZl1mBsO8D811KHkKjyRlAOQFj+ODJQin55oOtc5sePsq9ILi1TpYHxj9Oa+EebSabmdLg8JScIPGVr5oaKXSDGwn5o0eoc24/Fq5bkwjajAZo1fxz2H9QaSKaUAJ7ZBEtR0NKf4LSY9jodfVWT5h9tv5VOenAn1Xvug2eKPAkUF5HqnsficGYx2S9f0VWfE57nv2x9w1ZmhfgzMdTYWzJXWbwbGEkWRkCl2NKki2PSFCEFmptLhLV0P+D034HHFqFVtN2LU9bLWumme8rVeXA4Pn6qrmfUtPHghPzO9sn7NFIw57XwHs3mc0kqkxFtwTbNZjjJhIX4mUxYzai0LGg1PYd6S48gA/IBtOHVV8/4PDkIC9dohRwMBuoRYik9X/KeJjh8acyvgg9YhBwwG7Hvu0lHefbyaq2Op88+GTyj16v3/UOgk1+XxEEtrGg/jftLAUGPrSM75tvgQksJE+VuCodUUn1QHvP0lr9jWHQL6BcMn0X4qClyUErfbX2tEFobV0F0nA3SGx/sjKfzWDG0hz8LLvpaJwTwrne0BX6FcDyBP6lDG4Vl5XyTGEwMmhRgPir0zg+67J21ta/IawCiXlYTxztc/nTMDzJiGx5/yP5f1KD7BizHM3cjjbByPZUlU2TUlvNkAzPEPcmYHiFJPsY4lev3Y5s+LOxwXpYYrvYDtOpHnCxLNynUTfGVEd9y5IvJSr9r1OUnvt6ZymkU96wnW2XSOvR+yrFnfwa4UCOeiejYJOUKBQz4zGPcmWmU/Kg7PPqeNkeif2TLWahhhhamCJ5XF6Jpgfbpi8U4GOJIbwIYlO7PcGZYB/u9iZr2fTHygrCMQN2PiJDgOQ1EBq6htl3JyKP1u8hz1GO6FwHtjI9NQ1AT9pHwKLheFVR7vSa/Le5j911adgyE3FYBbmUZy8j6Y3/azEI9xar4zsUYXAwbek5H2z/JoivnTNlORtm6kNWLDkzY8KWLSU71T5QL+/1R3a4TFNT7nTqDyTIh0K+1bJ7C/tMaOp6tJM43pg/kISYd8Ejd/hnyo52Mt8Fb5uzwrHp4MskIjWnTe1GeQ9wJhK/sR28s+2YRpbP0/ZxnYglT2QzVXySpZBol7ocf+/Cuuq2LqYNqtITVCvpN8JV4065oT5nPU3U57kcAQhwjpa+g9Yphzv8dW7671ttO44Af/elZFuBgYL7kJpUtx4S672ejwRMpa4RhstnWb9k0AI65focoyV/AMJ7QOe+Aiupn4gnfF7JLlOcohF4KiurHR7jR2nYVcMUikjVdCTI3SE4uCBtXYbH4akpC3vvzb161Zbe7gCztJVsAXoXVN26+Ff6VEtjoPBqNaxlRLeek/+Kj1rAU7kvJTqWTGSCkVVRJU7E1iR3U7ARuHZLBlKn42qDE5de6hGc33B16FnlisGA7qB1Yj5dRQJEYy2HQ1C6VwgI0RJQY3GXR+TmN1nurvWhzhWNFPg6Dt5jxRC3xOi7qMiXLCQtrDwC07cOmcrIFyiKEV3+r2j+JTlimOFQHJuEPjtEk2e7XOg2leO1KBPYxpv5GxiDX403bvTjRkWpFVOkLTPyxIqqVRGrDbiuHzMl+7/UPloItzq2v4sa5PFzkYf4B9bE2Ul5cz0mFqmTahJ3QxP+RfbMwcvqRRkSRLSZrpWXGWHDhg4TfqewEOX/q/oRhEPNNxCaHN0LlZZpKQxrydst8ni+DyAR+8v24ThDSTw+K5CKe/H/38TPeO1zp+sM59upWmRvkagRwlXyZna9E9g3Yfpc7WIsqhoFJ8QRwpFEAeF5mOM595G0n3An3v7+326+LNVNOvcO7IGpxGCp/0zYMIt0wSgAfH7Kj5/g9p9b278r3fGvIHYf1qWqIXhcJv1bBDDZzSb/l0EDwjths6eiOVGfEZib6yCr2z5qYk42lSaABxEws+uoDlqeGxWbACbc93wtXX67LPCakTmrNAos7ZKgVGt89Xxk+wVr5ystJt7EgefepT9NxWqtRk93nAagQCcOvOlpJFLvH/A1M7p/0nSu0+EUrtuCyIZsxLUWXzTiFxKBfuSJFmaTGc0y7dPIhktZrjv4zuligc1BmPbaSI49vpxLU6cK632EW5AKyi0vy3u3zzoeL2Qmszf7A85RyFyzrV0gT0HYWx75sZuMadnh9gK4c8s6jX2iu6+n+6/Pw2d5z/B5ISpMOLU7OC//h3uta6msIRdqgXd8Y/B9CQP3LPJqm90KvTM/p+hY1GxPuQ6zYzfY41kuUsRMqRkjmCQ+Oz+NtSlI5qQL3qw/zqZLkh9meYWSxHZdqXqLX45YUo1rt8/A7qLywuVGWh1oZ0aarZzN1UP5LHgfPuvhnatmlyeWr6CW+d1UAv2C82/o7EHkWzuo4DSmSMZWy5I1BC63+K7Afx+EtQwfYm5ZwCfQUS1w6Bw0Kg45HhFLAEmyQoXdr+vmHrXNJcmI97+oKJp92vphOF5J+T3WszYwtNE6aq42UpJIm60eSzfjF0PoCJrZb6vm93Z+LwRjy2rOp4WUN2CRtBsEz8bFm7FWTzxi/Ii06jzpiH/WtuwN8ITZCh5Td1beIt2OoihHwbYvFdk53GFEtwHQKLcLzUrozyyovXsXCjstbLT5bQsh2j0EIqrCJu2PUIwBWpa1YDoZta5clHgNzJB7qh5xOu8xV3le6YKOfLCJEChPMHj+PUxrcMgru+RlVnusn81OiNThxustSihctwRtPdL574kgK3a70v0JoBPO+X8jb7D+spg8EmU+18Q1tggDVYZ5t+YjnBh0o59WZsrRo639bSJ8ywp0G9J0reTfTs0TCgFZNrEJSktwdTJjeDdnnUD6s22PYzCPpyDUBKA3SyPqvi1bsnxBirHnDAlZOglG9GdIvavYIiZjrnHweKAptkjfDMmW0G3PkLL/emi+1gxtm21vx8ZOyw5r5HkERhMEHO3bFIc1Vp0JLJuNH9T1hovYwI+D7mpNBP4Rt0B/7OP9fjKf72ggdC/7xJguoqlaMiqK7NzTmZMP8/dsMIrHn/V7OeC3TlNW8rmfVGRxRIEJzaOplH/giWefn2NnP48GfdJ8Xx6h1Flh4ur4UhuAl6u6qBZ0zDWxTKT4z2dxePX42pr3My6Xm5JXtSnzcgXh7eNQ0QP+3mQrsN62toMUNKXW+b7SPF2oihTsvlZVUrnq1QcdSq7dr0OdYjyeOcLohclLmZbIzLtc7CX+g3L4s/7I1ckEqL/BRJ97v86+oOMOfKr7AK9hg7R/V2OcXyoie80B7Si4c6Vxq/rsrd9QqLOi8OSQ6vny5UeecHwAgy0P6UoMuec9r9qAPbEPEYKpDt2W5m/ypQpZLnsF9rjQJJrUfZmxB2p2RX//+KP4UHkMWKUUWxyjqg1bl1/da8iawl905gSRGwEfqmiK8vuev9WNxUOKtUNOY6tHlQWcF6wACj69MfuElwGtIkjyoYys3fAFscAqNq480EWbbjrHGWHgF5/8Eok5pPvADh9huBjBpk51VtxlrWP6yoLP79iXxuIfHlEuKducxI0xsvsy6lLRjf8hox0k4HC9P7vBZ2klUDbosuanE26lu0xYiqG1bPV21UhCe3CCcke8maq3ShtFg55tCZF5jyiRH9G5SQ9C6Fs+zJPG4xfQ6SQJXYyAvnW6esQtASEDDFZhVJOLcEXnA6R0Jw2K1KNBYc+Z/QQ63qckbHv/BRTbrTYcrF+i/cg987LFyan5ojEC64FhiJ27lO/bNZSbLWfru1PnMNJAsqSc69bZZlNnMn7VE+Ofa8QPR7bAliYt3T9j6tEN2T31YgyesEyi/Ks/NNUllBPrOK43iAp9oFa5ejSO/EnOhMnju0O3BGY8nnfXo0hMfrZ0Thu+FHXhqI2gSDHBB9+s/hUju21or5m7W7DC/vNK27BHgg4BQAA',
  d: 'data:image/webp;base64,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',
  e: 'data:image/webp;base64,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',
  f: 'data:image/webp;base64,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',
  g: 'data:image/webp;base64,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',
  h: 'data:image/webp;base64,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',
  i: 'data:image/webp;base64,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',
  j: 'data:image/webp;base64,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',
  k: 'data:image/webp;base64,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',
  l: 'data:image/webp;base64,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',
  m: 'data:image/webp;base64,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',
  n: 'data:image/webp;base64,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',
  o: 'data:image/webp;base64,UklGRl4EAABXRUJQVlA4IFIEAABwGACdASqQAJAAPm02mEgkIyKhpfIo+IANiWcA1PzpVSE36J6IDnjrKDIlUKIiXvuROlKukKsU09d6drMM2oFJr3CvASO6Hab17vIgbBERmnilW5rR4156dWQ8f431EPKzo5/B6fwuUDfY9Wkq5N5e5i009rZ1n1dmE/HAyBCPtw+nsVO/k2q52G7za/0Mgj4/N24oco/CGYhVKhRAzRlc8oriaimtAMARvrx7nw2HtO8mNbuBaGcmNq/kfufI2bfMjG+jJhTE2xhDyAAA/qbOif15x+svdyFa1eYnZZyYvvRqnr8/Mcvx9qr72i7B7HngARKel/8oqeMLPuXi8/+Oe+kJge6SD/CVH+IX0WpP9M5mZX/SsVr4DJO1kzzXwltc/CLnKhQaqIankAbNPH4h+3Z7T/j6hxOQcw/nBh/WqOXjokb8+sYf/dP1y2DZzCa3WOiVIzr0U7P5kX+7UlQ9jwssgdffX3en82Ga9Tdh2k3Y0x5+MnGcVvAr71/dXZ+dI81Lft8aw1s5qrsX1ZqYHWKcddRRdKCAme2qTTbZ+JP+GChvIoUU4TU6Wj66wrGWOjxDF87mgS+rmeF2zo3v0ua8cwKFH+A2pKJpfKsH1wSDM3wYi3iOZaDkirvtUBiETPBaio+Feqo+Zf5JOYkUfeBMuYrIvq2Wgi3Rh2fW4hZ/fpFM9ikq8Kar+/K0kfxKBAI1d6p/3BQahsHoI3ohSwlTCzMPwYVXQyUf5ibo/W1wYD8LxuHSVD5LCLCfYJjTD1jLTUO/HbLjUHLK2twwAz8Wo25Gf51C7hGbRIF3AuJstj6M2of5vFSkP9JNoo9Ffttr9TK/cZr9t/T9Jgb/7esnS7hHbvzgIDo3jXA1MjqNfEkyh9YsUCbxQjMn65ZaQ/vE3n3elNb39IST1ZPbgzfRPcrCnw1HdJAEpXo6+T3uc+u8klgw4/z2Mad34Sr5Uzw6p9JPEOv/II+cNemQTRdzc+f1x4vRNgBIt1EiKssZyViCRrED36gE9ba3pHqK+B6ZDvU3ShZwokfgj8HcZiC7inmLpmzq/rBTp6x4CjN57X9oKoWP3BlMeLW/H2oerB3YK+DAVGCyClSCWY9hi1i8tFyZmzrJj1VEEq5kY95T5TthbfIeg8JlQbJen4tgcE1OS/xJjPCcsK58ANStd8SO6GIiNE3efrpDNUIOI1y2z0mqcvNLJbECcUl0kkcOu/OkytM/8yw0s06oJlCeYHSw+wY2dJWSPMv9a9f0+kZYT0mefCMU8mi9mWJ+7uQTWjhr1wLhR0g6m0uxJCnvcwOZWU19pJT/HgpaXyzpuiUY60SifNiVz4+jfmPHaLLogPcx7hcwL0We9B1vg5ZcgGYYbZdZdLFbaHCkcCWjhv/VBVmVWpTOSN8Xis92xyzOTuHQiXaZliA9CL5hBJ5xi0E5Y+vn4/xXOffFuaLF8btr6gvGNb0GUqgEWJmUxAAAAA=='
};
const THUMBS = {
  'bag:0': THUMB_IMG.a,
  'ear:0': THUMB_IMG.b,
  'eyes:0': THUMB_IMG.c,
  'eyes:1': THUMB_IMG.d,
  'eyes:2': THUMB_IMG.e,
  'hair:0': THUMB_IMG.f,
  'lips:0': THUMB_IMG.g,
  'lips:1': THUMB_IMG.h,
  'lips:2': THUMB_IMG.i,
  'neck:0': THUMB_IMG.j,
  'outfit:0': THUMB_IMG.k,
  'outfit:1': THUMB_IMG.l,
  'outfit:2': THUMB_IMG.m,
  'outfit:3': THUMB_IMG.n,
  'shoes:0': THUMB_IMG.o
};
const G = {
  root: el.customPanel,
  sheet: document.getElementById('gSheet'),
  catRow: document.getElementById('gCatRow'),
  grid: document.getElementById('gGrid'),
  save: document.getElementById('gSave'),
  reset: document.getElementById('gReset'),
  back: document.getElementById('gBack'),
  gear: document.getElementById('gGear'),
  tabBar: document.getElementById('gTabBar'),
  coins: document.getElementById('gCoins'),
  gems: document.getElementById('gGems'),
};
const SECTIONS = [
  { id: 'character', name: 'الشخصية', cats: [{ id: 'hair', name: 'الشعر' }, { id: 'eyes', name: 'العيون' }, { id: 'lips', name: 'الشفايف' }] },
  { id: 'bikes', name: 'الموتوسيكلات', cats: [{ id: 'bike', name: 'الموتوسيكلات' }] },
  { id: 'clothes', name: 'الملابس', cats: [{ id: 'outfit', name: 'الأطقم' }, { id: 'shoes', name: 'الأحذية' }] },
  { id: 'makeup', name: 'الميكاب', cats: [{ id: 'eyes', name: 'العيون' }, { id: 'lips', name: 'الشفايف' }] },
  { id: 'acc', name: 'الاكسسوارات', cats: [{ id: 'bag', name: 'الشنط' }, { id: 'neck', name: 'السلاسل' }, { id: 'ear', name: 'الحلق' }] },
];
/* every category lists what exists and what is still locked behind gems */
const CATALOGUE = {
  hair: { label: 'الشعر', items: [
    { name: 'الأساسي', owned: true }, { name: 'كعكة عالية', owned: false, price: 2 },
    { name: 'موجة طويلة', owned: false, price: 3 }, { name: 'ذيل حصان', owned: false, price: 2 },
    { name: 'كيراتين', owned: false, price: 3 }, { name: 'بوني', owned: false, price: 4 },
    { name: 'خصل جانبية', owned: false, price: 4 }, { name: 'كعكة مزدوجة', owned: false, price: 5 } ] },
  eyes: { label: 'العيون', items: [
    { name: 'طبيعي', owned: true }, { name: 'آيلاينر مجنح', owned: false, price: 2 },
    { name: 'سموكي', owned: false, price: 3 }, { name: 'لامع', owned: false, price: 3 } ] },
  lips: { label: 'الشفايف', items: [
    { name: 'وردي', owned: true }, { name: 'نود', owned: false, price: 2 },
    { name: 'أحمر', owned: false, price: 3 }, { name: 'لمعة', owned: false, price: 3 } ] },
  outfit: { label: 'الأطقم', items: [
    { name: 'اللوك الأساسي', owned: true }, { name: 'وردي', owned: true },
    { name: 'بنفسجي', owned: true }, { name: 'ذهبي', owned: true } ] },
  shoes: { label: 'الأحذية', items: [
    { name: 'سنيكرز أبيض', owned: true }, { name: 'بوت أسود', owned: false, price: 2 },
    { name: 'سنيكرز وردي', owned: false, price: 3 }, { name: 'شبشب', owned: false, price: 3 } ] },
  bag: { label: 'الشنط', items: [
    { name: 'شنطة كتف', owned: true }, { name: 'كلاتش', owned: false, price: 3 } ] },
  neck: { label: 'السلاسل', items: [
    { name: 'سلسلة رقيقة', owned: true }, { name: 'تشوكر', owned: false, price: 2 } ] },
  ear: { label: 'الحلق', items: [
    { name: 'حلقة ذهبية', owned: true }, { name: 'حلقة كبيرة', owned: false, price: 2 } ] },
  bike: { label: 'الموتوسيكلات', items: [
    { name: 'الدراجة الوردية', owned: false, price: 6 }, { name: 'الدراجة الزرقاء', owned: false, price: 8 } ] },
};
const garageState = { section: 'character', cat: 'hair', saved: { outfit: 0, makeup: 0 }, gems: 0, lastLevel: 1 };
const owned = {};   // category -> Set of owned item indexes
for (const key of Object.keys(CATALOGUE)) {
  owned[key] = new Set(CATALOGUE[key].items.map((it, i) => (it.owned ? i : -1)).filter((i) => i >= 0));
}

const garage = { open: false, top: 0.56, bandTop: 0.11, snap: false };
function measureGarageTop() {
  if (!G.sheet) return;
  const rect = G.sheet.getBoundingClientRect();
  const vh = window.innerHeight || 1;
  garage.top = Math.max(0.30, Math.min(0.85, rect.top / vh));
  const bar = document.querySelector('#customPanel .gTop');
  const barBottom = bar ? bar.getBoundingClientRect().bottom : 0;
  /* keep the top of her head clear of the top bar, with a little air */
  garage.bandTop = Math.max(0.06, Math.min(0.34, barBottom / vh + 0.022));
  garage.snap = true;
}
function currentSection() { return SECTIONS.find((s) => s.id === garageState.section) || SECTIONS[0]; }

function selectedIndexFor(cat) {
  if (cat === 'outfit') return cosmetics.outfit;
  if (cat === 'eyes' || cat === 'lips') return cosmetics.makeup === 0 ? 0 : cosmetics.makeup;
  return 0;
}
function renderCats() {
  if (!G.catRow) return;
  G.catRow.innerHTML = '';
  for (const c of currentSection().cats) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gCat' + (c.id === garageState.cat ? ' selected' : '');
    b.textContent = c.name;
    b.addEventListener('click', () => { garageState.cat = c.id; renderCats(); renderGrid(); });
    G.catRow.appendChild(b);
    if (c.id === garageState.cat) setTimeout(() => { try { b.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) {} }, 60);
  }
}
function renderGrid() {
  if (!G.grid) return;
  const cat = CATALOGUE[garageState.cat];
  if (!cat) { G.grid.innerHTML = ''; return; }
  G.grid.innerHTML = '';
  const sel = selectedIndexFor(garageState.cat);
  cat.items.forEach((item, i) => {
    const isOwned = owned[garageState.cat].has(i);
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'gTile' + (isOwned && i === sel ? ' selected' : '') + (isOwned ? '' : ' locked');
    const thumb = THUMBS[garageState.cat + ':' + i];
    if (thumb) {
      tile.classList.add('hasThumb');
      const img = document.createElement('img');
      img.src = thumb; img.alt = item.name;
      tile.appendChild(img);
    } else {
      const icon = document.createElement('span');
      icon.className = 'gLock';
      icon.innerHTML = isOwned ? '\u2726' : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8.4 10.5V8a3.6 3.6 0 017.2 0v2.5"/></svg>';
      tile.appendChild(icon);
    }
    const label = document.createElement('span');
    label.className = 'gName';
    label.textContent = item.name;
    tile.appendChild(label);
    if (!isOwned) {
      const price = document.createElement('span');
      price.className = 'gPrice';
      price.innerHTML = '<i class="gemIcon"></i>' + (item.price || 2);
      tile.appendChild(price);
    }
    tile.addEventListener('click', () => pickItem(garageState.cat, i));
    G.grid.appendChild(tile);
  });
  requestAnimationFrame(() => {
    const first = G.grid.firstElementChild;
    if (!first) return;
    const cs = getComputedStyle(G.grid);
    const gap = parseFloat(cs.columnGap) || 9;
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const tileH = Math.max(64, Math.floor((G.grid.clientWidth - pad - gap * 2) / 3));
    G.grid.style.gridAutoRows = tileH + 'px';
    const rows = Math.min(2, Math.ceil(G.grid.children.length / 3));
    G.grid.style.maxHeight = (tileH * rows + gap * (rows - 1)) + 'px';
    G.grid.scrollTop = 0;
  });
}
function pickItem(cat, i) {
  const item = CATALOGUE[cat] && CATALOGUE[cat].items[i];
  if (!item) return;
  if (!owned[cat].has(i)) {
    const price = item.price || 2;
    if (garageState.gems < price) { flashGems(); return; }
    garageState.gems -= price;
    owned[cat].add(i);
    syncGems();
  }
  if (cat === 'outfit') chooseOutfit(i);
  else if (cat === 'eyes' || cat === 'lips') chooseMakeup(garageState.cat === 'eyes' ? (i === 0 ? 0 : i) : (i === 0 ? 0 : 2));
  renderGrid();
}
function syncGems() {
  if (G.gems) G.gems.textContent = String(garageState.gems);
  if (G.coins) G.coins.textContent = String(Math.floor(state.coins || 0));
}
function flashGems() {
  if (!G.gems) return;
  G.gems.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 320 });
}
let sheetObserver = null;
function watchSheet() {
  if (sheetObserver || !G.sheet || typeof ResizeObserver === 'undefined') return;
  sheetObserver = new ResizeObserver(() => { if (garage.open) measureGarageTop(); });
  sheetObserver.observe(G.sheet);
}
function openGarage() {
  if (!el.customPanel) return;
  el.customPanel.classList.remove('hide');
  document.body.classList.add('garage-open');
  garage.open = true;
  garage.snap = true;
  garageState.saved = { outfit: cosmetics.outfit, makeup: cosmetics.makeup };
  renderCats(); renderGrid(); syncGems();
  requestAnimationFrame(measureGarageTop);
  watchSheet();
}
function closeGarage() {
  if (!el.customPanel) return;
  el.customPanel.classList.add('hide');
  document.body.classList.remove('garage-open');
  garage.open = false;
}
function resetGarage() {
  chooseOutfit(0); chooseMakeup(0);
  garageState.section = 'character'; garageState.cat = 'hair';
  for (const t of G.tabBar ? G.tabBar.querySelectorAll('.gTab') : []) t.classList.toggle('selected', t.dataset.sec === 'character');
  renderCats(); renderGrid();
}
if (G.back) G.back.addEventListener('click', closeGarage);
if (G.save) G.save.addEventListener('click', closeGarage);
if (G.reset) G.reset.addEventListener('click', resetGarage);
if (G.gear) G.gear.addEventListener('click', () => { /* settings live in the start screen toggles */ closeGarage(); });
if (G.tabBar) {
  G.tabBar.querySelectorAll('.gTab').forEach((t) => t.addEventListener('click', () => {
    garageState.section = t.dataset.sec;
    garageState.cat = currentSection().cats[0].id;
    G.tabBar.querySelectorAll('.gTab').forEach((o) => o.classList.toggle('selected', o === t));
    renderCats(); renderGrid();
  }));
}
if (el.customBtn && el.customPanel) el.customBtn.addEventListener('click', openGarage);
window.addEventListener('resize', () => { if (garage.open) measureGarageTop(); });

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
    if (lv > lastLevel && garageState.lastLevel === lastLevel) { garageState.gems += 1; garageState.lastLevel = lv; syncGems(); }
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
    const H = playerHeight();                         // measured from her bounding box
    const bandTop = garage.bandTop;                   // just under the top bar
    const band = Math.max(0.22, garage.top - 0.012 - bandTop);   // the strip above the wardrobe sheet
    const visibleH = (H / band) * 1.10;               // air above the bun and below her feet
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
window.addEventListener('resize', () => { resize(); if (garage.open) { renderGrid(); measureGarageTop(); } });
window.addEventListener('orientationchange', () => setTimeout(() => { resize(); if (garage.open) { renderGrid(); measureGarageTop(); } }, 120));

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
  updateCamera(dt, garage.snap);
  garage.snap = false;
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
