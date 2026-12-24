/* PINTURA — motion, configurator state, and the DOM side of the 3D.
   Everything is scroll- or pointer-driven, and every effect is off
   under prefers-reduced-motion. */

(function () {
  'use strict';

  window.PINTURA_MAIN = true;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(hover:hover) and (pointer:fine)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- shared state for the 3D module ---------- */
  const state = {
    pieceW: 45,
    pieceH: 60,
    wallWidth: 2.6,
    tone: 'bone',
    light: 45,
    pos: 0.5
  };
  const listeners = [];
  const PINTURA = (window.PINTURA = {
    state,
    hero: { p: 0 },
    onConfig(fn) { listeners.push(fn); fn(state); },
    emit() { listeners.forEach((fn) => fn(state)); }
  });

  /* ---------- reveal on scroll ---------- */
  const revealables = document.querySelectorAll('[data-reveal]');
  if (reduced) {
    revealables.forEach((el) => el.classList.add('is-in'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.1 }
    );
    revealables.forEach((el) => io.observe(el));
  }

  /* ---------- top bar + progress + hero pin ---------- */
  const bar = document.getElementById('progressBar');
  const topbar = document.querySelector('.topbar');
  const pin = document.querySelector('.hero-pin');
  let queued = false;

  function frame() {
    queued = false;
    const y = window.scrollY || 0;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (bar) bar.style.width = max > 0 ? (clamp(y / max, 0, 1) * 100).toFixed(2) + '%' : '0%';
    if (topbar) topbar.classList.toggle('is-stuck', y > 30);

    if (pin) {
      const pinH = pin.offsetHeight - window.innerHeight;
      const p = clamp(y / Math.max(1, pinH), 0, 1);
      PINTURA.hero.p = p;
      document.documentElement.style.setProperty('--hp', p.toFixed(3));
    }
    parallax(y);
  }

  window.addEventListener('scroll', () => {
    if (!queued) { queued = true; requestAnimationFrame(frame); }
  }, { passive: true });

  /* ---------- parallax ---------- */
  const layers = Array.from(document.querySelectorAll('[data-parallax]')).map((el) => ({
    el, factor: parseFloat(el.dataset.parallax) || 0.05, seen: false
  }));
  if (layers.length) {
    const lo = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const item = layers.find((l) => l.el === e.target);
        if (item) item.seen = e.isIntersecting;
      });
    }, { rootMargin: '20% 0px' });
    layers.forEach((l) => lo.observe(l.el));
  }

  function parallax() {
    if (reduced) return;
    const vh = window.innerHeight;
    layers.forEach((l) => {
      if (!l.seen) { l.el.style.transform = ''; return; }
      const r = l.el.getBoundingClientRect();
      const mid = r.top + r.height / 2 - vh / 2;
      l.el.style.transform = 'translate3d(0,' + clamp(-mid * l.factor, -26, 26).toFixed(2) + 'px,0)';
    });
  }

  /* ---------- nav active ---------- */
  const navLinks = Array.from(document.querySelectorAll('.nav a'));
  const sections = navLinks.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if (sections.length) {
    const nio = new IntersectionObserver((entries) => {
      const hit = entries.filter((e) => e.isIntersecting).pop();
      navLinks.forEach((a) => a.classList.toggle('is-active', !!hit && a.getAttribute('href') === '#' + hit.target.id));
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach((s) => nio.observe(s));
  }

  /* ---------- 3D tilt on frames ---------- */
  if (fine && !reduced) {
    document.querySelectorAll('[data-tilt]').forEach((el) => {
      let raf = null, tx = 0, ty = 0;
      const apply = () => {
        raf = null;
        el.style.transform =
          'perspective(900px) rotateX(' + ty.toFixed(2) + 'deg) rotateY(' + tx.toFixed(2) + 'deg) translateZ(0)';
      };
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        tx = -nx * 7;
        ty = ny * 5;
        el.classList.add('is-tilting');
        if (!raf) raf = requestAnimationFrame(apply);
      });
      el.addEventListener('pointerleave', () => {
        el.classList.remove('is-tilting');
        el.style.transform = '';
      });
    });
  }

  /* ---------- magnetic cursor ---------- */
  const cursor = document.getElementById('cursor');
  if (cursor && fine && !reduced) {
    document.body.classList.add('has-cursor');
    let mx = window.innerWidth / 2, my = window.innerHeight / 2, cx = mx, cy = my, scale = 1;
    let target = null;
    const magnets = Array.from(document.querySelectorAll('[data-magnetic]'));
    const interactive = Array.from(document.querySelectorAll('a,button,input,[data-tilt]'));

    window.addEventListener('pointermove', (e) => {
      mx = e.clientX; my = e.clientY;
      target = null;
      for (const m of magnets) {
        const r = m.getBoundingClientRect();
        const dx = mx - (r.left + r.width / 2);
        const dy = my - (r.top + r.height / 2);
        if (Math.hypot(dx, dy) < Math.max(r.width, r.height) * 0.75) {
          target = { x: r.left + r.width / 2 + dx * 0.45, y: r.top + r.height / 2 + dy * 0.45 };
          break;
        }
      }
      const hot = interactive.some((el) => {
        const r = el.getBoundingClientRect();
        return mx >= r.left && mx <= r.right && my >= r.top && my <= r.bottom;
      });
      scale = hot ? 1.9 : 1;
      cursor.classList.toggle('is-hot', hot);
    }, { passive: true });

    (function loop() {
      const gx = target ? target.x : mx;
      const gy = target ? target.y : my;
      cx += (gx - cx) * 0.18;
      cy += (gy - cy) * 0.18;
      cursor.style.transform = 'translate3d(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px,0) scale(' + scale + ')';
      requestAnimationFrame(loop);
    })();
  }

  /* ---------- configurator: state, readouts, 2D fallback ---------- */
  const el = (id) => document.getElementById(id);
  const wallPlane = el('wallPlane');
  const artwork = el('artwork');
  const stage = el('stage');
  const sliderW = el('wallWidth');
  const sliderX = el('pieceX');
  const sliderL = el('lightAngle');
  const outW = el('wallWidthOut');
  const outX = el('pieceXOut');
  const outL = el('lightOut');
  const outPiece = el('pieceOut');
  const outOf = el('ofWall');
  const outEdge = el('toEdge');
  const chips = Array.from(document.querySelectorAll('.chip'));
  const swatches = Array.from(document.querySelectorAll('.swatch'));
  const stageNote = el('stageNote');

  const TONES = {
    bone: { css: '#EDE7DC', hex: 0xede7dc },
    clay: { css: '#CFC3AE', hex: 0xcfc3ae },
    ink: { css: '#2B2A26', hex: 0x2b2a26 }
  };

  function readouts() {
    const wallCm = state.wallWidth * 100;
    const availCm = Math.max(1, wallCm - state.pieceW);
    outW.textContent = state.wallWidth.toFixed(2) + ' M';
    outX.textContent = Math.round(state.pos * 100) + '%';
    outL.textContent = Math.round(state.light) + '°';
    outPiece.textContent = state.pieceW + ' × ' + state.pieceH + ' CM';
    const share = (state.pieceW / wallCm) * 100;
    outOf.textContent = share.toFixed(share < 10 ? 1 : 0) + '%';
    const near = Math.min(state.pos, 1 - state.pos) * availCm;
    outEdge.textContent = (near / 100).toFixed(2) + ' M';
  }

  /* 2D fallback: true-scale wall, used when WebGL is missing */
  function draw2d() {
    if (!wallPlane || !stage) return;
    const pad = parseFloat(getComputedStyle(stage).paddingLeft) || 0;
    const availW = stage.clientWidth - pad * 2;
    const maxH = clamp(window.innerHeight * 0.46, 190, 430);
    const pxPerM = Math.min(availW / state.wallWidth, maxH / 3);
    const wallPx = state.wallWidth * pxPerM;
    const piecePx = (state.pieceW / 100) * pxPerM;
    const piecePy = (state.pieceH / 100) * pxPerM;

    wallPlane.style.width = wallPx.toFixed(1) + 'px';
    wallPlane.style.height = (3 * pxPerM).toFixed(1) + 'px';
    wallPlane.style.background = TONES[state.tone].css;
    if (artwork) {
      artwork.style.width = piecePx.toFixed(1) + 'px';
      artwork.style.height = piecePy.toFixed(1) + 'px';
      artwork.style.bottom = ((150 - state.pieceH / 2) / 100 * pxPerM).toFixed(1) + 'px';
      artwork.style.left = (state.pos * (wallPx - piecePx)).toFixed(1) + 'px';
      artwork.style.setProperty('--shadow', (state.light / 180 * 100).toFixed(0) + '%');
    }
    const lightEl = wallPlane.querySelector('.wall__light');
    if (lightEl) {
      const a = (state.light - 90) * 1.6;
      lightEl.style.background =
        'radial-gradient(60% 80% at ' + (50 + a * 0.35).toFixed(1) + '% 20%, rgba(255,255,255,.55), rgba(255,255,255,0) 70%)';
    }
    readouts();
  }

  function commit() {
    readouts();
    PINTURA.emit();
    if (!document.documentElement.classList.contains('has-3d')) draw2d();
  }

  if (sliderW) sliderW.addEventListener('input', () => { state.wallWidth = parseFloat(sliderW.value) / 100; commit(); });
  if (sliderX) sliderX.addEventListener('input', () => { state.pos = parseFloat(sliderX.value) / 100; commit(); });
  if (sliderL) sliderL.addEventListener('input', () => { state.light = parseFloat(sliderL.value); commit(); });

  chips.forEach((c) => c.addEventListener('click', () => {
    chips.forEach((o) => { o.classList.toggle('is-on', o === c); o.setAttribute('aria-pressed', String(o === c)); });
    const [w, h] = c.dataset.size.split(',').map(Number);
    state.pieceW = w; state.pieceH = h;
    commit();
  }));

  swatches.forEach((s) => s.addEventListener('click', () => {
    swatches.forEach((o) => { o.classList.toggle('is-on', o === s); o.setAttribute('aria-pressed', String(o === s)); });
    state.tone = s.dataset.tone;
    commit();
  }));

  /* keyboard on the 2D artwork moves it along the wall */
  if (artwork) {
    artwork.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.1 : 0.03;
      if (e.key === 'ArrowRight') state.pos = clamp(state.pos + step, 0, 1);
      else if (e.key === 'ArrowLeft') state.pos = clamp(state.pos - step, 0, 1);
      else if (e.key === 'Home') state.pos = 0;
      else if (e.key === 'End') state.pos = 1;
      else return;
      e.preventDefault();
      if (sliderX) sliderX.value = String(Math.round(state.pos * 100));
      commit();
    });
  }

  /* WebGL absent → keep the composed 2D elevation */
  window.addEventListener('p3d-failed', () => {
    document.documentElement.classList.remove('has-3d');
    if (stageNote) stageNote.hidden = false;
    commit();
  });
  window.addEventListener('p3d-first-frame', () => {
    document.documentElement.classList.add('p3d-live');
  });
  window.addEventListener('p3d-ready', () => {
    document.documentElement.classList.add('has-3d');
    if (stageNote) stageNote.hidden = true;
    readouts();
  });

  let rz;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => { if (!document.documentElement.classList.contains('has-3d')) draw2d(); }, 120);
  });

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!document.documentElement.classList.contains('has-3d')) draw2d(); });
  readouts();
  frame();
})();
