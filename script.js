/* =========================================================
   arakesit 3D — sıfır bağımlılıklı 3D yazıcı animasyonu
   Three.js gibi büyük kütüphaneler yerine ~5 KB'lık küçük bir
   canvas motoru: mobilde hızlı açılır, ekranda değilken durur.
   ========================================================= */
(() => {
  'use strict';

  /* ---------- Clickjacking koruması (yedek) ----------
     Asıl koruma sunucu başlığıdır (X-Frame-Options / frame-ancestors, bkz. _headers).
     Statik barındırmada başlık yoksa, sayfa başka bir sitenin iframe'i içindeyse gizlenir. */
  if (window.top !== window.self) {
    document.documentElement.hidden = true;
    try { window.top.location.href = window.self.location.href; } catch (_) { /* cross-origin: gizli kalır */ }
    return;
  }

  /* ---------- Küçük yardımcılar ---------- */
  const $ = (s) => document.querySelector(s);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const yearEl = $('#year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ---------- Scroll reveal ---------- */
  const reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      }
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.1 });
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('is-in'));
  }

  /* ---------- Mobil Instagram butonu: hero geçilince görünür ---------- */
  const fab = $('.fab');
  const hero = $('#hero');
  const cta = $('.cta');
  if (fab && hero && 'IntersectionObserver' in window) {
    let heroVisible = true, ctaVisible = false;
    const update = () => fab.classList.toggle('is-visible', !heroVisible && !ctaVisible);
    new IntersectionObserver(([e]) => { heroVisible = e.isIntersecting; update(); }, { threshold: 0.05 }).observe(hero);
    if (cta) new IntersectionObserver(([e]) => { ctaVisible = e.isIntersecting; update(); }, { threshold: 0.2 }).observe(cta);
  }

  /* ---------- Fareyi takip eden 3D eğilme + parıltı (Hizmetler & Referanslar) ---------- */
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  let activeCard = null, carouselDragging = false;
  function clearTilt() {
    if (!activeCard) return;
    activeCard.classList.remove('is-tilting');
    activeCard.style.setProperty('--rx', '0deg');
    activeCard.style.setProperty('--ry', '0deg');
    activeCard.style.setProperty('--tx', '0px');
    activeCard.style.setProperty('--ty', '0px');
    activeCard = null;
  }
  if (finePointer && !reduceMotion) {
    let tiltQueued = false, px = 0, py = 0;
    const applyTilt = () => {
      tiltQueued = false;
      if (!activeCard || carouselDragging) return;
      const r = activeCard.getBoundingClientRect();
      const nx = (px - r.left) / r.width, ny = (py - r.top) / r.height; // 0..1
      const dx = nx - 0.5, dy = ny - 0.5;
      const isBtn = activeCard.classList.contains('btn--review');
      const k = activeCard.classList.contains('card--xl') ? 0.65 : isBtn ? 1.35 : 1;
      activeCard.style.setProperty('--ry', (dx * 12 * k).toFixed(2) + 'deg');
      activeCard.style.setProperty('--rx', (-dy * 10 * k).toFixed(2) + 'deg');
      activeCard.style.setProperty('--tx', (dx * (isBtn ? 6 : 14)).toFixed(1) + 'px');
      activeCard.style.setProperty('--ty', (dy * (isBtn ? 4 : 10)).toFixed(1) + 'px');
      activeCard.style.setProperty('--mx', (nx * 100).toFixed(1) + '%');
      activeCard.style.setProperty('--my', (ny * 100).toFixed(1) + '%');
    };
    document.querySelectorAll('.bento, #refs-track, .btn--review').forEach((zone) => {
      zone.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse' || carouselDragging) return;
        const card = e.target.closest('.card, .ref, .btn--review');
        if (card !== activeCard) { clearTilt(); activeCard = card; if (card) card.classList.add('is-tilting'); }
        px = e.clientX; py = e.clientY;
        if (!tiltQueued) { tiltQueued = true; requestAnimationFrame(applyTilt); }
      });
      zone.addEventListener('pointerleave', clearTilt);
    });
  }

  /* ---------- Referanslar: butonlar ve fareyle sürükleme ---------- */
  const track = $('#refs-track');
  if (track) {
    const btns = document.querySelectorAll('.refs__btn');

    // Bir kart + boşluk genişliği (kaydırma adımı)
    const step = () => {
      const card = track.querySelector('.ref');
      const gap = parseFloat(getComputedStyle(track).columnGap) || 20;
      return card ? card.offsetWidth + gap : track.clientWidth * 0.8;
    };
    const maxScroll = () => track.scrollWidth - track.clientWidth;

    // Buton durumları (başta / sonda pasif)
    let navQueued = false;
    const updateNav = () => {
      navQueued = false;
      const x = track.scrollLeft, max = maxScroll();
      btns.forEach((b) => { b.disabled = Number(b.dataset.dir) < 0 ? x <= 2 : x >= max - 2; });
    };
    const queueNav = () => { if (!navQueued) { navQueued = true; requestAnimationFrame(updateNav); } };
    track.addEventListener('scroll', queueNav, { passive: true });
    addEventListener('resize', queueNav, { passive: true });
    updateNav();

    btns.forEach((b) => b.addEventListener('click', () => {
      const s = step();
      const idx = Math.round(track.scrollLeft / s) + Number(b.dataset.dir);
      track.scrollTo({ left: Math.max(0, Math.min(idx * s, maxScroll())), behavior: reduceMotion ? 'auto' : 'smooth' });
    }));

    // Fareyle sürükleyerek kaydırma (dokunmatikte tarayıcının kendi kaydırması çalışır)
    let dragging = false, moved = false, startX = 0, startScroll = 0, lastDx = 0;
    track.addEventListener('dragstart', (e) => e.preventDefault());
    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      dragging = true; moved = false; startX = e.clientX; startScroll = track.scrollLeft; lastDx = 0;
    });
    addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 5) { moved = true; carouselDragging = true; track.classList.add('is-dragging'); clearTilt(); }
      if (moved) { lastDx = dx; track.scrollLeft = startScroll - dx; }
    });
    addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false; carouselDragging = false;
      if (!moved) return;
      track.classList.remove('is-dragging');
      // En yakın karta yumuşakça otur (hızlı çekişte çekilen yöne)
      const s = step(), pos = track.scrollLeft / s;
      const idx = lastDx < -40 ? Math.ceil(pos) : lastDx > 40 ? Math.floor(pos) : Math.round(pos);
      track.scrollTo({ left: Math.min(idx * s, maxScroll()), behavior: reduceMotion ? 'auto' : 'smooth' });
    });
    // Sürükleme sonrası yanlışlıkla linke tıklanmasın
    track.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  }

  /* =========================================================
     3D YAZICI ANİMASYONU
     ========================================================= */
  const canvas = $('#printer');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const layerEl = $('#layer-num');

  // Model: [x0, y0, z0, x1, y1, z1] — eksen hizalı kutular (z yukarı)
  const MODEL = [
    [-56, -36, 0, 56, 36, 10],      // taban
    [-44, -26, 10, -8, 10, 78],     // ana gövde
    [-8, -26, 10, 22, 10, 56],      // orta basamak
    [22, -26, 10, 44, 10, 36],      // alçak basamak
    [-44, 14, 10, 44, 30, 24],      // ön tepsi
    [-34, -16, 78, -18, 0, 88],     // üst düğme
  ];
  const H = 88;                 // toplam yükseklik
  const LAYER_MM = 0.12;         // gösterilen katman kalınlığı
  const LINE_STEP = 2.2;        // görsel katman çizgisi aralığı
  const PLATE = [-82, -62, -4, 82, 62, 0];

  // Kamera
  const PHI = 0.52;             // yükseklik açısı (~30°)
  const D = 520;                // kamera uzaklığı
  const ZC = 34;                // dönme merkezi yüksekliği
  const sinP = Math.sin(PHI), cosP = Math.cos(PHI);

  // Zamanlama
  const T_PRINT = 11, T_HOLD = 2.6, T_FADE = 0.7;
  const T_CYCLE = T_PRINT + T_HOLD + T_FADE;

  let W = 0, Hc = 0, cx = 0, cy = 0, scale = 1, dpr = 1;
  let theta = -0.6, sinT = 0, cosT = 1;
  let dragVel = 0, dragging = false, lastX = 0;
  let running = false, visible = true, rafId = 0, last = 0, clock = 0;

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(r.width)); Hc = Math.max(1, Math.round(r.height));
    canvas.width = W * dpr; canvas.height = Hc * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx = W / 2; cy = Hc * 0.55;
    scale = Math.min(W / 215, Hc / 170);
    if (!running) draw();
  }

  // Dünya → ekran
  function P(x, y, z) {
    const pz = z - ZC;
    const rx = x * cosT - y * sinT;
    const ry = x * sinT + y * cosT;
    const sx = rx, sy = ry * sinP + pz * cosP;
    const depth = ry * cosP - pz * sinP + D;
    const k = scale * D / depth;
    return [cx + sx * k, cy - sy * k];
  }

  function poly(pts, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

  // Kutuların doğru çizim sırası (ayırıcı eksen ile ressam algoritması)
  function order(boxes, C) {
    const n = boxes.length;
    const behind = (a, b) => { // -1: a önce, 1: b önce, 0: belirsiz
      for (let k = 0; k < 3; k++) {
        if (a[k + 3] <= b[k] + 1e-6) { if (C[k] >= b[k]) return -1; if (C[k] <= a[k + 3]) return 1; }
        if (b[k + 3] <= a[k] + 1e-6) { if (C[k] >= a[k]) return 1; if (C[k] <= b[k + 3]) return -1; }
      }
      return 0;
    };
    const indeg = new Array(n).fill(0), adj = boxes.map(() => []);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const r = behind(boxes[i], boxes[j]);
      if (r < 0) { adj[i].push(j); indeg[j]++; } else if (r > 0) { adj[j].push(i); indeg[i]++; }
    }
    const out = [], q = [];
    for (let i = 0; i < n; i++) if (!indeg[i]) q.push(i);
    while (q.length) { const i = q.shift(); out.push(boxes[i]); for (const j of adj[i]) if (!--indeg[j]) q.push(j); }
    if (out.length < n) boxes.forEach((b) => { if (!out.includes(b)) out.push(b); });
    return out;
  }

  function drawBox(b, C, L, opts) {
    const [x0, y0, z0, x1, y1, z1] = b;
    const c = opts.color;
    const shade = (nx, ny, nz) => {
      const d = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      const f = opts.ambient + (1 - opts.ambient) * d;
      return rgb(c[0] * f, c[1] * f, c[2] * f, opts.alpha);
    };
    const faces = [];
    if (C[0] < x0) faces.push([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], -1, 0, 0]);
    if (C[0] > x1) faces.push([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], 1, 0, 0]);
    if (C[1] < y0) faces.push([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0]);
    if (C[1] > y1) faces.push([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], 0, 1, 0]);

    for (const f of faces) {
      const pts = [P(...f[0]), P(...f[1]), P(...f[2]), P(...f[3])];
      poly(pts, shade(f[4], f[5], f[6]));
      // katman çizgileri
      if (opts.lines) {
        ctx.beginPath();
        const a = f[0], e = f[1];
        for (let z = z0 + LINE_STEP; z < z1 - 0.3; z += LINE_STEP) {
          const p1 = P(a[0], a[1], z), p2 = P(e[0], e[1], z);
          ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
        }
        ctx.strokeStyle = `rgba(0,0,0,${0.07 * opts.alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    if (C[2] > z1) {
      const top = [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)];
      if (opts.fresh) {
        poly(top, rgb(255, 238, 214, opts.alpha));
        ctx.lineWidth = 2;
        poly(top, null, rgb(255, 159, 10, opts.alpha));
      } else {
        poly(top, shade(0, 0, 1));
      }
    }
  }

  function draw() {
    // Döngü durumu
    let t = reduceMotion ? T_PRINT + 0.01 : clock % T_CYCLE;
    const printing = t < T_PRINT;
    const h = printing ? H * (t / T_PRINT) : H;
    const alpha = t > T_PRINT + T_HOLD ? Math.max(0, 1 - (t - T_PRINT - T_HOLD) / T_FADE) : 1;

    sinT = Math.sin(theta); cosT = Math.cos(theta);
    const C = [-D * cosP * sinT, -D * cosP * cosT, D * sinP + ZC];
    const Lv = [-0.45, -0.62, 0.64];
    const L = [Lv[0] * cosT + Lv[1] * sinT, -Lv[0] * sinT + Lv[1] * cosT, Lv[2]];

    ctx.clearRect(0, 0, W, Hc);
    ctx.lineJoin = 'round';

    // Baskı tablası
    drawBox(PLATE, C, L, { color: [58, 58, 62], ambient: 0.55, alpha: 1, lines: false });
    // tabla ızgarası
    ctx.beginPath();
    for (let x = -70; x <= 70; x += 14) { const a = P(x, -56, 0), b = P(x, 56, 0); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    for (let y = -56; y <= 56; y += 14) { const a = P(-76, y, 0), b = P(76, y, 0); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1; ctx.stroke();

    // Basılmış kısım (h'de kesilmiş)
    const clipped = [];
    const active = [];
    for (const b of MODEL) {
      if (b[2] >= h) continue;
      const z1 = Math.min(b[5], h);
      const box = [b[0], b[1], b[2], b[3], b[4], z1];
      box.fresh = printing && b[5] > h;
      if (box.fresh) active.push(box);
      clipped.push(box);
    }
    for (const b of order(clipped, C)) {
      drawBox(b, C, L, { color: [240, 240, 245], ambient: 0.42, alpha, lines: true, fresh: b.fresh });
    }

    // Nozul + portal
    if (alpha > 0) drawHead(h, active, printing, t, alpha);

    if (layerEl) layerEl.textContent = String(Math.round(h / LAYER_MM)).padStart(3, '0');
  }

  function drawHead(h, active, printing, t, alpha) {
    let nx = 0, ny = 0, nz = h;
    if (printing && active.length) {
      const speed = 1.3;
      const box = active[Math.floor(t * speed) % active.length];
      const f = (t * speed) % 1;
      const [x0, y0, , x1, y1] = box;
      const w = x1 - x0, d = y1 - y0, per = 2 * (w + d);
      let s = f * per;
      if (s < w) { nx = x0 + s; ny = y0; }
      else if ((s -= w) < d) { nx = x1; ny = y0 + s; }
      else if ((s -= d) < w) { nx = x1 - s; ny = y1; }
      else { s -= w; nx = x0; ny = y1 - s; }
    } else {
      // park pozisyonu: yukarı çık
      const k = Math.min(1, (t - T_PRINT) / 0.8);
      nx = 70 * k; ny = -50 * k; nz = H + 22 * k;
    }
    const zr = nz + 14;
    ctx.globalAlpha = alpha;

    // X rayı
    const r1 = P(-88, ny, zr), r2 = P(88, ny, zr);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, scale * 2.2);
    ctx.strokeStyle = 'rgba(160,160,168,0.55)';
    ctx.beginPath(); ctx.moveTo(r1[0], r1[1]); ctx.lineTo(r2[0], r2[1]); ctx.stroke();

    // Kafa gövdesi
    const s = 6;
    const L = [0, 0, 1];
    const C = [-D * cosP * sinT, -D * cosP * cosT, D * sinP + ZC];
    drawBox([nx - s, ny - s, nz + 5, nx + s, ny + s, zr + 4], C, L, { color: [44, 44, 48], ambient: 0.8, alpha: 1, lines: false });

    // Nozul ucu
    const a = P(nx - 2.4, ny, nz + 5), b = P(nx + 2.4, ny, nz + 5), tip = P(nx, ny, nz);
    poly([a, b, tip], '#c9a227');

    // Sıcak uç parıltısı
    if (printing) {
      const g = ctx.createRadialGradient(tip[0], tip[1], 0, tip[0], tip[1], scale * 9);
      g.addColorStop(0, 'rgba(255,170,40,0.95)');
      g.addColorStop(0.3, 'rgba(255,130,20,0.35)');
      g.addColorStop(1, 'rgba(255,120,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(tip[0], tip[1], scale * 9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    clock += dt;
    if (!dragging) {
      theta += dt * 0.28 + dragVel;
      dragVel *= 0.92;
    }
    draw();
    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running || reduceMotion || !visible || document.hidden) return;
    running = true; last = performance.now();
    rafId = requestAnimationFrame(frame);
  }
  function stop() { running = false; cancelAnimationFrame(rafId); }

  // Sürükleyerek döndürme (dikey kaydırmayı engellemez)
  canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; dragVel = 0; });
  addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = (e.clientX - lastX) * 0.008;
    theta += dx; dragVel = dx * 0.5; lastX = e.clientX;
    if (!running) draw();
  });
  const endDrag = () => { dragging = false; };
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);

  // Görünür değilken animasyonu durdur (pil + performans)
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); }).observe(canvas);
  }
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else addEventListener('resize', resize);

  resize();
  start();

  /* =========================================================
     DEĞERLENDİRME MODALI, APPLE SLIDERLAR, KVKK & GİZLİ KAPI
     ========================================================= */
  const LEVEL_LABELS = {
    1: 'Geliştirilmeli',
    2: 'İdare eder',
    3: 'Orta',
    4: 'Çok iyi',
    5: 'Mükemmel',
  };
  const LOCAL_REVIEWS_KEY = 'arakesit3d_local_reviews_v1';
  const GATE_KEY = 'arakesit3d_panel_gate';

  // Top-layer çıkış animasyonu desteği (Firefox & Safari için güvenli geri dönüş)
  let displayTransSupport;
  function canTransitionDisplay() {
    if (displayTransSupport !== undefined) return displayTransSupport;
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) return false;
    const p = document.createElement('div');
    p.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(p);
    getComputedStyle(p).display;
    p.style.display = 'none';
    displayTransSupport = getComputedStyle(p).display === 'block';
    p.remove();
    return displayTransSupport;
  }
  const supportsTopLayerExit = () => Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());

  async function closeModal(dialog) {
    if (!dialog || !dialog.open) return;
    if (!supportsTopLayerExit() && !reduceMotion) {
      dialog.setAttribute('data-closing', '');
      const anims = dialog.getAnimations({ subtree: true });
      if (anims.length) {
        await Promise.race([
          Promise.allSettled(anims.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 400)),
        ]);
      }
      if (!dialog.hasAttribute('data-closing')) return;
      dialog.removeAttribute('data-closing');
    }
    dialog.close();
  }

  // Tüm <dialog> pencereleri için light-dismiss fallback (Safari) + animasyonlu cancel
  const dialogs = document.querySelectorAll('dialog.modal');
  dialogs.forEach((dlg) => {
    dlg.addEventListener('cancel', (e) => {
      if (!supportsTopLayerExit() && !reduceMotion) {
        e.preventDefault();
        closeModal(dlg);
      }
    });
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const outside = (ev) => {
        const r = dlg.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      dlg.addEventListener('pointerdown', (ev) => { pressedOutside = outside(ev); });
      dlg.addEventListener('pointerup', (ev) => { if (pressedOutside && outside(ev)) closeModal(dlg); });
    }
  });

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(document.getElementById(btn.dataset.closeDialog)));
  });

  // Modalları açma
  const reviewDialog = $('#review-dialog');
  const kvkkDialog = $('#kvkk-dialog');
  const openReviewBtn = $('#open-review-btn');
  const openKvkkBtn = $('#open-kvkk-btn');
  const reviewForm = $('#review-form');
  const reviewSuccess = $('#rv-success');
  const reviewSuccessMsg = $('#rv-success-msg');
  const reviewStatus = $('#rv-status');
  const submitBtn = $('#rv-submit');

  let formOpenedAt = 0;

  if (openReviewBtn && reviewDialog) {
    openReviewBtn.addEventListener('click', () => {
      if (reviewForm && reviewSuccess) {
        reviewForm.hidden = false;
        reviewSuccess.hidden = true;
        reviewStatus.textContent = '';
      }
      formOpenedAt = Date.now();
      reviewDialog.showModal();
    });
  }
  if (openKvkkBtn && kvkkDialog) {
    openKvkkBtn.addEventListener('click', () => kvkkDialog.showModal());
  }

  // Hızlı hizmet seçme hapları
  const serviceInput = $('#rv-service');
  const chips = document.querySelectorAll('.service-chips .chip');
  if (serviceInput && chips.length) {
    const syncChips = () => {
      const val = serviceInput.value.trim().toLowerCase();
      chips.forEach((c) => c.classList.toggle('is-selected', c.dataset.service.toLowerCase() === val));
    };
    chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        serviceInput.value = chip.dataset.service;
        serviceInput.dispatchEvent(new Event('input', { bubbles: true }));
        syncChips();
      });
    });
    serviceInput.addEventListener('input', syncChips);
  }

  // Apple tarzı 5 adımlı yumuşak kaydırıcılar (akıcı sürükleme + mıknatıslı oturma)
  const sliderCards = document.querySelectorAll('[data-slider-card]');
  const avgBadge = $('#rv-avg-badge');
  const scoreInputs = ['#rv-process', '#rv-design', '#rv-print'].map((id) => $(id)).filter(Boolean);
  const snapAnims = new WeakMap();

  function updateAverage() {
    if (!avgBadge || !scoreInputs.length) return;
    const sum = scoreInputs.reduce((acc, el) => acc + Math.round(Number(el.value)), 0);
    const avg = sum / scoreInputs.length;
    avgBadge.textContent = `Ortalama ${avg.toFixed(1)} / 5`;
    avgBadge.dataset.perfect = avg >= 4.99 ? 'true' : 'false';
  }

  function syncSliderCard(card, input) {
    const raw = Number(input.value);
    const min = Number(input.min || 1);
    const max = Number(input.max || 5);
    const rounded = Math.max(min, Math.min(max, Math.round(raw)));
    const ratio = (raw - min) / (max - min);
    const goldBlend = Math.max(0, Math.min(1, (raw - 4.15) / 0.85));
    const label = LEVEL_LABELS[rounded] || 'Orta';
    const prevScore = card.dataset.score;

    card.style.setProperty('--p', ratio.toFixed(4));
    card.style.setProperty('--gold', goldBlend.toFixed(3));
    card.dataset.score = String(rounded);
    card.dataset.max = rounded === max ? 'true' : 'false';

    const levelEl = card.querySelector('[data-level-text]');
    const scoreEl = card.querySelector('[data-score-text]');
    if (levelEl && prevScore && prevScore !== String(rounded)) {
      levelEl.textContent = label;
      if (!reduceMotion) {
        levelEl.classList.remove('is-switching');
        void levelEl.offsetWidth;
        levelEl.classList.add('is-switching');
      }
    } else if (levelEl) {
      levelEl.textContent = label;
    }
    if (scoreEl) scoreEl.textContent = `${rounded} / ${max}`;
    input.setAttribute('aria-valuetext', `${max} üzerinden ${rounded} — ${label}`);
    updateAverage();
  }

  function animateSliderTo(card, input, target, duration = 200) {
    const prev = snapAnims.get(input);
    if (prev) cancelAnimationFrame(prev);
    const startVal = Number(input.value);
    if (reduceMotion || Math.abs(target - startVal) < 0.005) {
      input.value = String(target);
      syncSliderCard(card, input);
      return;
    }
    const t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - k, 3); // cubic-out yumuşak oturma
      input.value = (startVal + (target - startVal) * eased).toFixed(3);
      syncSliderCard(card, input);
      if (k < 1) snapAnims.set(input, requestAnimationFrame(tick));
      else { input.value = String(target); syncSliderCard(card, input); snapAnims.delete(input); }
    };
    snapAnims.set(input, requestAnimationFrame(tick));
  }

  sliderCards.forEach((card) => {
    const input = card.querySelector('input[type="range"]');
    if (!input) return;
    syncSliderCard(card, input);

    input.addEventListener('pointerdown', () => {
      const prev = snapAnims.get(input);
      if (prev) { cancelAnimationFrame(prev); snapAnims.delete(input); }
    });
    input.addEventListener('input', () => syncSliderCard(card, input));
    input.addEventListener('change', () => {
      const target = Math.max(1, Math.min(5, Math.round(Number(input.value))));
      animateSliderTo(card, input, target, 190);
    });
    input.addEventListener('keydown', (e) => {
      let delta = 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = 1;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -1;
      if (!delta) return;
      e.preventDefault();
      const target = Math.max(1, Math.min(5, Math.round(Number(input.value)) + delta));
      animateSliderTo(card, input, target, 210);
    });
  });

  document.querySelectorAll('[data-reset-slider]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.resetSlider);
      if (!input) return;
      const card = input.closest('[data-slider-card]');
      if (card) animateSliderTo(card, input, 3, 240);
    });
  });

  // Karakter sayacı
  const commentEl = $('#rv-comment');
  const charCountEl = $('#rv-char-count');
  if (commentEl && charCountEl) {
    const updateCount = () => { charCountEl.textContent = `${commentEl.value.length} / 1000`; };
    commentEl.addEventListener('input', updateCount);
    updateCount();
  }

  // Erişilebilir doğrulama (aria-invalid & aria-describedby senkronizasyonu)
  if (reviewForm) {
    const linkErr = (el, shown) => {
      const errId = el.dataset.error;
      if (!errId) return;
      const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== errId);
      if (shown) ids.push(errId);
      if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
      else el.removeAttribute('aria-describedby');
    };
    const syncFieldAria = (el, forceCheck = false) => {
      if (!el.matches?.('input, textarea')) return;
      const bad = forceCheck ? !el.validity.valid : el.matches(':user-invalid');
      el.classList.toggle('is-invalid', bad);
      el.setAttribute('aria-invalid', bad ? 'true' : 'false');
      linkErr(el, bad);
    };
    reviewForm.querySelectorAll('input, textarea').forEach((el) => {
      if (el.type !== 'range' && !el.classList.contains('hp-field')) el.setAttribute('aria-invalid', 'false');
    });
    reviewForm.addEventListener('blur', (e) => syncFieldAria(e.target), true);
    reviewForm.addEventListener('input', (e) => {
      if (e.target.classList.contains('is-invalid')) syncFieldAria(e.target, true);
    });
    reviewForm.addEventListener('change', (e) => syncFieldAria(e.target), true);

    reviewForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      reviewStatus.textContent = '';

      // Alanları kontrol et ve ilk hatalıya odaklan
      const requiredFields = [...reviewForm.querySelectorAll('[required]')];
      let firstInvalid = null;
      for (const f of requiredFields) {
        const ok = f.validity.valid;
        syncFieldAria(f, true);
        if (!ok && !firstInvalid) firstInvalid = f;
      }
      if (firstInvalid) {
        firstInvalid.focus();
        reviewStatus.textContent = 'Lütfen zorunlu alanları eksiksiz doldur.';
        return;
      }

      // Honeypot & çok hızlı bot koruması
      const hp = reviewForm.elements.website?.value?.trim();
      if (hp || Date.now() - formOpenedAt < 1200) {
        reviewForm.hidden = true;
        reviewSuccess.hidden = false;
        return;
      }

      const payload = {
        action: 'submit',
        website: '',
        name: reviewForm.elements.name.value.trim(),
        service: reviewForm.elements.service.value.trim(),
        process: Math.round(Number(reviewForm.elements.process.value)),
        design: Math.round(Number(reviewForm.elements.design.value)),
        print: Math.round(Number(reviewForm.elements.print.value)),
        comment: reviewForm.elements.comment.value.trim(),
        kvkk: Boolean(reviewForm.elements.kvkk.checked),
        publishConsent: Boolean(reviewForm.elements.publishConsent.checked),
      };

      submitBtn.disabled = true;
      const origLabel = submitBtn.textContent;
      submitBtn.textContent = 'Gönderiliyor...';

      const apiUrl = (window.ARAKESIT_CONFIG?.apiUrl || '').trim();
      try {
        if (apiUrl) {
          const res = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload),
            redirect: 'follow',
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Gönderim başarısız oldu.');
          reviewSuccessMsg.textContent = 'Değerlendirmen başarıyla iletildi. Görüşlerin hizmet kalitemizi geliştirmemize yardımcı oluyor.';
        } else {
          // Yerel test modu (Google Apps Script URL'i henüz girilmediyse)
          const existing = JSON.parse(localStorage.getItem(LOCAL_REVIEWS_KEY) || '[]');
          const avg = Number(((payload.process + payload.design + payload.print) / 3).toFixed(2));
          existing.unshift({
            id: 'RV-' + Math.random().toString(36).slice(2, 10).toUpperCase(),
            date: new Date().toISOString(),
            name: payload.name,
            service: payload.service,
            process: payload.process,
            design: payload.design,
            print: payload.print,
            avg,
            comment: payload.comment,
            kvkk: payload.kvkk,
            publishConsent: payload.publishConsent,
            read: false,
          });
          localStorage.setItem(LOCAL_REVIEWS_KEY, JSON.stringify(existing));
          reviewSuccessMsg.textContent = 'Değerlendirmen kaydedildi! (Şu an yerel test modunda — yönetici panelinden hemen görüntüleyebilirsin.)';
        }

        reviewForm.reset();
        sliderCards.forEach((card) => {
          const inp = card.querySelector('input[type="range"]');
          if (inp) syncSliderCard(card, inp);
        });
        chips.forEach((c) => c.classList.remove('is-selected'));
        if (charCountEl) charCountEl.textContent = '0 / 1000';
        reviewForm.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

        reviewForm.hidden = true;
        reviewSuccess.hidden = false;
      } catch (err) {
        reviewStatus.textContent = err?.message || 'Bağlantı hatası oluştu. Lütfen tekrar dene.';
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = origLabel;
      }
    });
  }

  /* ---------- Yönetici Paneli Gizli Giriş Kapısı ----------
     Doğrudan linkle girilmesini zorlaştırmak için:
     1) Footer'daki "Sameksan" yazısına 5 kez hızlıca tıkla/dokun
     2) Veya bilgisayarda Ctrl + Shift + L kısayoluna bas */
  function openSecretPanel() {
    sessionStorage.setItem(GATE_KEY, String(Date.now()));
    window.location.href = 'panel-k7x9.html';
  }
  const secretGate = $('#secret-gate');
  if (secretGate) {
    let taps = 0, tapTimer = 0;
    secretGate.addEventListener('click', () => {
      taps += 1;
      clearTimeout(tapTimer);
      if (taps >= 5) {
        taps = 0;
        openSecretPanel();
        return;
      }
      tapTimer = setTimeout(() => { taps = 0; }, 1600);
    });
  }
  addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && !e.altKey && (e.key === 'L' || e.key === 'l')) {
      e.preventDefault();
      openSecretPanel();
    }
  });
})();

