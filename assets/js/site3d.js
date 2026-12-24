/* PINTURA — the 3D layer.
   Two small three.js scenes: the hero elevation (camera flies in on
   scroll, raking light) and the wall configurator. Everything is
   procedural except the artwork textures, which are their own photos.
   If WebGL is unavailable the page keeps its composed 2D fallback. */

// three is pulled in dynamically, after the page has painted, so the first
// screen is always there before a byte of the engine is parsed.
let THREE = null;

const PINTURA = window.PINTURA || (window.PINTURA = { state: {}, hero: { p: 0 }, onConfig() {}, emit() {} });
const S = PINTURA.state;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isMobile = matchMedia('(max-width: 820px)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TONES = { bone: 0xede7dc, clay: 0xcfc3ae, ink: 0x2b2a26 };

function fail(reason) {
  window.dispatchEvent(new CustomEvent('p3d-failed', { detail: reason }));
}

/* ---------- procedural plaster ---------- */
function plasterTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  x.fillStyle = '#808080';
  x.fillRect(0, 0, size, size);
  const img = x.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = 128 + (Math.random() - 0.5) * 90;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = n;
  }
  x.putImageData(img, 0, 0);
  // a few soft trowel strokes
  for (let i = 0; i < 26; i++) {
    x.strokeStyle = 'rgba(255,255,255,' + (0.02 + Math.random() * 0.05) + ')';
    x.lineWidth = 2 + Math.random() * 8;
    x.beginPath();
    const y0 = Math.random() * size;
    x.moveTo(-20, y0);
    x.bezierCurveTo(size * 0.3, y0 + (Math.random() - 0.5) * 60, size * 0.7, y0 + (Math.random() - 0.5) * 60, size + 20, y0);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

function shadowTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,.55)');
  g.addColorStop(0.34, 'rgba(0,0,0,.2)');
  g.addColorStop(0.66, 'rgba(0,0,0,.05)');
  g.addColorStop(0.92, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

let plaster, contactTex;
function sharedTextures() {
  if (!plaster) { plaster = plasterTexture(); contactTex = shadowTexture(); }
}

/* ---------- renderer ---------- */
function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    alpha: true,
    powerPreference: 'high-performance',
    failIfMajorPerformanceCaveat: false
  });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.3 : 1.8));
  r.setClearAlpha(0);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.18;
  return r;
}

function loadTexture(url) {
  return new Promise((res, rej) => {
    new THREE.TextureLoader().load(
      url,
      (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); },
      undefined,
      rej
    );
  });
}

/* =========================================================
   HERO — one wall, one piece, camera flies in
   ========================================================= */
async function heroScene(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  scene.background = null;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 120);
  const shadows = false;
  renderer.shadowMap.enabled = false;

  sharedTextures();

  const tex = await loadTexture('assets/img/w01.jpg');
  tex.repeat.set(1, 0.88); tex.offset.set(0, 0.06);
  const edge = new THREE.MeshStandardMaterial({ color: 0x241f1a, roughness: 0.75, metalness: 0 });
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.02 });
  const art = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.05, 0.05), [edge, edge, edge, edge, face, edge]);
  art.castShadow = shadows;
  art.position.set(0, 0, 0.04);
  scene.add(art);

  const shadowMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, opacity: 0.5, depthWrite: false, color: 0x5b5145 });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), shadowMat);
  contact.position.set(0.07, -0.12, -0.05);
  scene.add(contact);

  scene.add(new THREE.HemisphereLight(0xfffaf0, 0xd9cfbc, 1.85));
  const key = new THREE.DirectionalLight(0xfff3e2, 2.4);
  key.position.set(-3.4, 4.2, 5.2);
  if (shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -2.2; key.shadow.camera.right = 2.2;
    key.shadow.camera.top = 2.2; key.shadow.camera.bottom = -2.2;
    key.shadow.radius = 8;
    key.shadow.bias = -0.0008;
  }
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xdfe8ea, 0.5);
  rim.position.set(2.5, 0.4, 2);
  scene.add(rim);

  let mx = 0, my = 0, tmx = 0, tmy = 0;
  if (!isMobile) {
    window.addEventListener('pointermove', (e) => {
      tmx = (e.clientX / window.innerWidth - 0.5) * 2;
      tmy = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let firstFrame = false;
  function draw(t) {
    const p = reduce ? 0.35 : PINTURA.hero.p || 0;
    const e = p * p * (3 - 2 * p); // smoothstep
    mx += (tmx - mx) * 0.05;
    my += (tmy - my) * 0.05;

    const z = 3.5 - 1.75 * e;
    const x = 0.55 - 0.42 * e + mx * 0.12;
    const y = 0.16 - 0.1 * e - my * 0.09;
    camera.position.set(x, y, z);
    camera.lookAt(mx * 0.045, -my * 0.035, 0);

    // raking light travels with the scroll
    key.position.set(-3.4 + 5.6 * e, 4.2 - 1.6 * e, 5.2 - 1.4 * e);
    key.intensity = 1.15 + 0.75 * e;

    renderer.render(scene, camera);
    if (!firstFrame) {
      firstFrame = true;
      window.dispatchEvent(new CustomEvent('p3d-first-frame'));
    }
  }

  return { draw, resize, dispose() { ro.disconnect(); renderer.dispose(); } };
}

/* =========================================================
   CONFIGURATOR — wall, piece, tone, light, position
   ========================================================= */
async function wallScene(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdfd6c5);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
  const shadows = !isMobile && window.innerWidth >= 900;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  sharedTextures();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xede7dc, roughness: 1, metalness: 0, bumpMap: plaster, bumpScale: 0.03 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wallMat);
  wall.receiveShadow = shadows;
  scene.add(wall);

  const floorMat = new THREE.MeshStandardMaterial({ color: 0xd8cfbe, roughness: 1, metalness: 0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 3);
  floor.receiveShadow = shadows;
  scene.add(floor);

  scene.add(new THREE.HemisphereLight(0xfffaf0, 0xd9cfbc, 1.7));
  const key = new THREE.DirectionalLight(0xfff2df, 1.15);
  if (shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -6; key.shadow.camera.right = 6;
    key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
    key.shadow.radius = 4;
    key.shadow.bias = -0.0008;
  }
  scene.add(key);

  const tex = await loadTexture('assets/img/w02.jpg');
  const edge = new THREE.MeshStandardMaterial({ color: 0x2a2521, roughness: 0.7, metalness: 0 });
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.02 });
  const artMats = [edge, edge, edge, edge, face, edge];
  let art = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.6, 0.045), artMats);
  art.castShadow = shadows;
  scene.add(art);

  const contactMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, opacity: 0.2, depthWrite: false, color: 0x6b6154 });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), contactMat);
  scene.add(contact);

  let lastKey = '';

  function rebuild() {
    const w = S.pieceW / 100;
    const h = S.pieceH / 100;
    art.geometry.dispose();
    art.geometry = new THREE.BoxGeometry(w, h, 0.045);
    contact.scale.set(w * 1.3, h * 1.3, 1);
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  rebuild();

  function draw(t) {
    const key2 = S.pieceW + '|' + S.pieceH + '|' + S.wallWidth + '|' + S.tone;
    if (key2 !== lastKey) { lastKey = key2; rebuild(); }

    const W = S.wallWidth;
    const H = 3;
    wall.scale.set(W, H, 1);
    wall.position.set(0, H / 2, 0);
    wallMat.color.setHex(TONES[S.tone] != null ? TONES[S.tone] : 0xede7dc);
    floorMat.color.setHex(S.tone === 'ink' ? 0x3a3833 : 0xd8cfbe);
    scene.background.setHex(S.tone === 'ink' ? 0x22211d : S.tone === 'clay' ? 0xc9bda6 : 0xdfd6c5);

    const pw = S.pieceW / 100, ph = S.pieceH / 100;
    const travel = Math.max(0, W - pw);
    const px = -W / 2 + pw / 2 + S.pos * travel;
    art.position.set(px, 1.5, 0.04);
    contact.position.set(px, 1.5 - ph / 2 - 0.16, 0.02);

    // frame the wall like an elevation photograph: it fills the width,
    // the top may crop, and at least 2.2 m of height stays visible
    const vFov = (camera.fov * Math.PI) / 180;
    const tanH = Math.tan(vFov / 2);
    const distW = (W / 2) / (tanH * Math.max(0.55, camera.aspect) * 0.9);
    const distH = 1.12 / tanH;
    const dist = Math.max(distW, distH) * 1.02;
    camera.position.set(W * 0.03, 1.3, dist);
    camera.lookAt(0, 1.16, 0);

    const a = (S.light / 180) * Math.PI;
    key.position.set(Math.sin(a) * 5.2, 3.6, Math.cos(a) * 3.2 + 2.4);
    key.intensity = 1.0 + Math.cos(a) * 0.55;

    renderer.render(scene, camera);
  }

  return { draw, resize, dispose() { ro.disconnect(); renderer.dispose(); } };
}

/* =========================================================
   boot
   ========================================================= */
async function boot() {
  const heroCanvas = document.getElementById('heroCanvas');
  const wallCanvas = document.getElementById('wallCanvas');
  if (!heroCanvas || !wallCanvas) return;

  // WebGL probe
  let gl = null;
  try {
    const probe = document.createElement('canvas');
    gl = probe.getContext('webgl2') || probe.getContext('webgl');
  } catch (e) { gl = null; }
  if (!gl) { fail('no-webgl'); return; }

  try {
    THREE = await import('../vendor/three.module.min.js');
    const hero = await heroScene(heroCanvas);
    const wall = await wallScene(wallCanvas);

    const visible = { hero: true, wall: false };
    const obs = (canvas, key) => {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => { visible[key] = e.isIntersecting; });
      }, { rootMargin: '120px' });
      io.observe(canvas);
    };
    obs(heroCanvas, 'hero');
    obs(wallCanvas, 'wall');

    let last = 0;
    function tick(t) {
      requestAnimationFrame(tick);
      if (document.hidden) return;
      // hero is cheap and needs to feel alive; wall only when on screen
      if (visible.hero) hero.draw(t);
      if (visible.wall) wall.draw(t);
      last = t;
    }
    requestAnimationFrame(tick);

    heroCanvas.addEventListener('webglcontextlost', () => fail('context-lost'));
    wallCanvas.addEventListener('webglcontextlost', () => fail('context-lost'));

    window.dispatchEvent(new CustomEvent('p3d-ready'));
  } catch (err) {
    fail(err && err.message ? err.message : 'init-failed');
  }
}

/* start after the browser has painted the page, then wait for idle */
function start() {
  const go = () => boot();
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 });
  else setTimeout(go, 60);
}
if (document.readyState === 'complete') requestAnimationFrame(() => requestAnimationFrame(start));
else window.addEventListener('load', () => requestAnimationFrame(() => requestAnimationFrame(start)), { once: true });
