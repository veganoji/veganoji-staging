/* home-lab · mock-up page only. No tracking, nothing is sent anywhere. */
(function () {
  'use strict';
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  window.addEventListener('load', function () { setTimeout(function () { document.documentElement.classList.add('hl-ready'); }, 60); });

  /* ---------------- lab: picks + copy bar ---------------- */
  var NAMES = { A: 'A 王子の肖像', B: 'B 王子の世界', C: 'C 王子メディア' };
  var cur = '';
  var curEl = document.getElementById('hl-cur');
  var noteEl = document.getElementById('hl-note');
  var copyBtn = document.getElementById('hl-copy');
  function store(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function setPick(v) {
    cur = v;
    document.querySelectorAll('.hl-variant').forEach(function (s) {
      var on = s.getAttribute('data-v') === v;
      s.classList.toggle('is-picked', on);
      var b = s.querySelector('.hl-pick');
      if (b) b.textContent = on ? '選択中 ✓' : 'これにする';
    });
    curEl.textContent = v || 'まだ';
    store('homelab-pick', v || null);
  }
  document.querySelectorAll('.hl-pick').forEach(function (b) {
    b.addEventListener('click', function () {
      var v = b.getAttribute('data-v');
      setPick(cur === v ? '' : v);
    });
  });
  noteEl.value = load('homelab-note');
  noteEl.addEventListener('input', function () { store('homelab-note', noteEl.value); });
  setPick(load('homelab-pick'));

  function summary() {
    var s = 'ホーム案: ' + (cur ? NAMES[cur] : '未選択');
    var n = noteEl.value.trim();
    if (n) s += '\nメモ: ' + n;
    return s;
  }
  function fallbackCopy(t) {
    var ta = document.createElement('textarea');
    ta.value = t; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta); return ok;
  }
  function done(ok) {
    copyBtn.textContent = ok ? 'コピーしました' : 'コピーできません';
    copyBtn.classList.toggle('is-done', ok);
    setTimeout(function () { copyBtn.textContent = 'コピー'; copyBtn.classList.remove('is-done'); }, 1800);
  }
  copyBtn.addEventListener('click', function () {
    var t = summary();
    window.__homelabLastCopy = t;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(t).then(function () { done(true); }, function () { done(fallbackCopy(t)); });
    } else { done(fallbackCopy(t)); }
  });

  /* ---------------- mock headers: burger ---------------- */
  document.querySelectorAll('.mk-head').forEach(function (h) {
    var b = h.querySelector('.mk-burger');
    b.addEventListener('click', function () {
      var open = !h.classList.contains('is-open');
      h.classList.toggle('is-open', open);
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    h.querySelectorAll('.mk-nav a').forEach(function (a) {
      a.addEventListener('click', function () { h.classList.remove('is-open'); });
    });
    var lang = h.querySelector('.mk-lang');
    lang.addEventListener('click', function () { lang.classList.toggle('is-en'); });
  });

  /* ---------------- helper: canvas that runs only on screen ---------------- */
  function liveCanvas(canvas, host, api) {
    var ctx = canvas.getContext('2d');
    var w = 0, h = 0, running = false, visible = false, raf = 0, last = 0;
    function size() {
      var r = canvas.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width)); h = Math.max(1, Math.round(r.height));
      canvas.width = Math.round(w * DPR); canvas.height = Math.round(h * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      api.resize(w, h, ctx);
      if (REDUCED || !running) api.draw(ctx, w, h, 0);
    }
    function loop(t) {
      if (!running) return;
      var dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
      last = t;
      api.step(dt, w, h);
      api.draw(ctx, w, h, t);
      raf = requestAnimationFrame(loop);
    }
    function update() {
      var want = visible && !document.hidden && !REDUCED;
      if (want && !running) { running = true; last = 0; raf = requestAnimationFrame(loop); }
      else if (!want && running) { running = false; cancelAnimationFrame(raf); }
      host.classList.toggle('is-off', !visible);
    }
    var io = new IntersectionObserver(function (es) { visible = es[0].isIntersecting; update(); }, { rootMargin: '80px' });
    io.observe(canvas);
    document.addEventListener('visibilitychange', update);
    if (window.ResizeObserver) {
      var rt = 0;
      new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(size, 120); }).observe(canvas);
    } else { window.addEventListener('resize', size); }
    size();
    return { get w() { return w; }, get h() { return h; }, isRunning: function () { return running; } };
  }

  /* ======================================================================
     A · gold leaves drifting + greeting in six languages
     ====================================================================== */
  (function () {
    var canvas = document.querySelector('.va-canvas');
    if (!canvas) return;
    var host = document.getElementById('vA');
    var leaves = [], px = 0, py = 0;
    var COLORS = ['rgba(212,168,71,', 'rgba(108,149,96,', 'rgba(201,34,58,'];
    function mk(w, h, scatter) {
      return {
        x: Math.random() * w, y: scatter ? Math.random() * h : -30,
        s: 9 + Math.random() * 14, a: Math.random() * 6.28, va: (Math.random() - .5) * 1.2,
        vy: 14 + Math.random() * 22, sway: Math.random() * 6.28, sw: .6 + Math.random() * .8,
        c: COLORS[Math.random() < .62 ? 0 : (Math.random() < .75 ? 1 : 2)], o: .35 + Math.random() * .4,
        z: .6 + Math.random() * .8
      };
    }
    var api = {
      resize: function (w, h) {
        var n = Math.round(Math.min(34, Math.max(14, w * h / 26000)));
        leaves = []; for (var i = 0; i < n; i++) leaves.push(mk(w, h, true));
      },
      step: function (dt, w, h) {
        for (var i = 0; i < leaves.length; i++) {
          var l = leaves[i];
          l.sway += dt * l.sw; l.y += l.vy * dt * l.z; l.x += Math.sin(l.sway) * 18 * dt; l.a += l.va * dt;
          if (l.y > h + 30) leaves[i] = mk(w, h, false);
        }
      },
      draw: function (ctx, w, h) {
        ctx.clearRect(0, 0, w, h);
        for (var i = 0; i < leaves.length; i++) {
          var l = leaves[i], s = l.s * l.z;
          ctx.save();
          ctx.translate(l.x + px * 12 * l.z, l.y + py * 8 * l.z);
          ctx.rotate(l.a);
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.quadraticCurveTo(s * .75, -s * .2, 0, s);
          ctx.quadraticCurveTo(-s * .75, -s * .2, 0, -s);
          ctx.fillStyle = l.c + l.o + ')';
          ctx.fill();
          ctx.beginPath(); ctx.moveTo(0, -s * .8); ctx.lineTo(0, s * .85);
          ctx.strokeStyle = 'rgba(255,249,238,' + (l.o * .8) + ')'; ctx.lineWidth = 1; ctx.stroke();
          ctx.restore();
        }
      }
    };
    liveCanvas(canvas, host, api);
    host.querySelector('.va-hero').addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = e.currentTarget.getBoundingClientRect();
      px = (e.clientX - r.left) / r.width - .5; py = (e.clientY - r.top) / r.height - .5;
    });

    // greeting rotation (only while the variant is on screen)
    var G = [['こんにちは。', '日本語'], ['Hello.', 'ENGLISH'], ['Bonjour.', 'FRANÇAIS'], ['¡Hola!', 'ESPAÑOL'], ['Hallo.', 'DEUTSCH'], ['你好。', '中文 · 勉強中']];
    var gw = host.querySelector('.va-greet-w'), gl = host.querySelector('.va-greet-l'), gi = 0;
    if (!REDUCED) setInterval(function () {
      if (host.classList.contains('is-off') || document.hidden) return;
      gw.classList.add('is-out');
      setTimeout(function () {
        gi = (gi + 1) % G.length; gw.textContent = G[gi][0]; gl.textContent = G[gi][1];
        gw.classList.remove('is-out');
      }, 450);
    }, 2600);
  })();

  /* ======================================================================
     B · vegetable rain with simple circle physics
     ====================================================================== */
  (function () {
    var canvas = document.querySelector('.vb-canvas');
    if (!canvas) return;
    var host = document.getElementById('vB');
    var hero = host.querySelector('.vb-hero');
    var B = [], W = 0, H = 0, FL = 0, G = 1500, popT = 0;
    var stage = host.querySelector('.vb-stage');
    var TYPES = ['tomato', 'carrot', 'broccoli', 'eggplant', 'onigiri', 'lemon', 'mushroom', 'tomato', 'broccoli', 'carrot'];

    function body(w, i, n, fromTop) {
      var base = Math.max(14, Math.min(25, w / 40));
      var r = base * (.8 + Math.random() * .45);
      return {
        x: r + Math.random() * (w - 2 * r),
        y: fromTop ? -r - Math.random() * H * 1.3 - i * 6 : r + Math.random() * (H * .6),
        vx: (Math.random() - .5) * 60, vy: 0, r: r,
        a: Math.random() * 6.28, va: 0, t: TYPES[(Math.random() * TYPES.length) | 0]
      };
    }
    function populate(w, h) {
      var n = Math.round(Math.max(24, Math.min(46, w * (FL || h) / 12000)));
      B = []; for (var i = 0; i < n; i++) B.push(body(w, i, n, true));
    }
    function step(dt) {
      var sub = 3, d = dt / sub;
      for (var s = 0; s < sub; s++) {
        var i, j, b, c;
        for (i = 0; i < B.length; i++) {
          b = B[i];
          b.vy += G * d;
          b.vx *= .999; b.vy *= .999;
          b.x += b.vx * d; b.y += b.vy * d;
          b.a += b.va * d; b.va *= .995;
          if (b.y > FL - b.r) { b.y = FL - b.r; if (b.vy > 0) b.vy *= -.28; b.vx *= .96; b.va = b.vx / b.r; }
          if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * .5; }
          if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * .5; }
        }
        for (i = 0; i < B.length; i++) {
          b = B[i];
          for (j = i + 1; j < B.length; j++) {
            c = B[j];
            var dx = c.x - b.x, dy = c.y - b.y, rr = b.r + c.r;
            if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
            var d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr || d2 === 0) continue;
            var dist = Math.sqrt(d2), nx = dx / dist, ny = dy / dist, ov = (rr - dist) * .5;
            b.x -= nx * ov; b.y -= ny * ov; c.x += nx * ov; c.y += ny * ov;
            var rv = (c.vx - b.vx) * nx + (c.vy - b.vy) * ny;
            if (rv < 0) {
              var imp = -(1.25) * rv * .5;
              b.vx -= imp * nx; b.vy -= imp * ny; c.vx += imp * nx; c.vy += imp * ny;
              var tx = -ny, ty = nx, tv = (c.vx - b.vx) * tx + (c.vy - b.vy) * ty;
              b.va += tv * .02 / b.r * 10; c.va -= tv * .02 / c.r * 10;
            }
          }
        }
      }
    }
    function kick(x, y, R, power) {
      for (var i = 0; i < B.length; i++) {
        var b = B[i], dx = b.x - x, dy = b.y - y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d > R) continue;
        var f = power * (1 - d / R);
        b.vx += dx / d * f; b.vy += dy / d * f - f * .6; b.va += (Math.random() - .5) * 8;
      }
    }

    /* --- drawing: flat shapes, ink outline (chibi sticker language) --- */
    var INK = '#1F1812';
    function outline(ctx, lw) { ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke(); }
    function draw1(ctx, b) {
      var r = b.r, lw = Math.max(1.6, r * .09);
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      switch (b.t) {
        case 'tomato':
          ctx.beginPath(); ctx.arc(0, 0, r * .95, 0, 6.283); ctx.fillStyle = '#E0393E'; ctx.fill(); outline(ctx, lw);
          ctx.beginPath(); ctx.arc(-r * .35, -r * .35, r * .2, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
          ctx.beginPath();
          for (var k = 0; k < 5; k++) { var an = k * 1.2566 - 1.57; ctx.moveTo(0, -r * .55); ctx.lineTo(Math.cos(an) * r * .42, -r * .55 + Math.sin(an) * r * .3); }
          ctx.strokeStyle = '#3F6A3A'; ctx.lineWidth = lw * 1.4; ctx.stroke();
          break;
        case 'carrot':
          ctx.beginPath(); ctx.moveTo(-r * .45, -r * .6); ctx.quadraticCurveTo(0, -r * .9, r * .45, -r * .6); ctx.lineTo(0, r * 1.05); ctx.closePath();
          ctx.fillStyle = '#F08A24'; ctx.fill(); outline(ctx, lw);
          ctx.beginPath(); ctx.moveTo(-r * .2, -r * .25); ctx.lineTo(r * .05, -r * .2); ctx.moveTo(-r * .1, r * .2); ctx.lineTo(r * .12, r * .22);
          ctx.strokeStyle = 'rgba(31,24,18,.5)'; ctx.lineWidth = lw * .8; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(-r * .2, -r * .95, r * .14, r * .32, -.4, 0, 6.283); ctx.ellipse(r * .2, -r * .95, r * .14, r * .32, .4, 0, 6.283);
          ctx.fillStyle = '#6C9560'; ctx.fill(); outline(ctx, lw * .8);
          break;
        case 'broccoli':
          ctx.beginPath(); ctx.moveTo(-r * .22, 0); ctx.lineTo(-r * .28, r * .95); ctx.lineTo(r * .28, r * .95); ctx.lineTo(r * .22, 0); ctx.closePath();
          ctx.fillStyle = '#9CC27E'; ctx.fill(); outline(ctx, lw);
          ctx.beginPath(); ctx.arc(-r * .45, -r * .15, r * .42, 0, 6.283); ctx.arc(r * .45, -r * .15, r * .42, 0, 6.283); ctx.arc(0, -r * .5, r * .48, 0, 6.283);
          ctx.fillStyle = '#4E8A44'; ctx.fill();
          ctx.beginPath(); ctx.arc(-r * .45, -r * .15, r * .42, 0, 6.283); outline(ctx, lw);
          ctx.beginPath(); ctx.arc(r * .45, -r * .15, r * .42, 0, 6.283); outline(ctx, lw);
          ctx.beginPath(); ctx.arc(0, -r * .5, r * .48, 0, 6.283); ctx.fillStyle = '#4E8A44'; ctx.fill(); outline(ctx, lw);
          break;
        case 'eggplant':
          ctx.beginPath(); ctx.ellipse(0, r * .1, r * .62, r * .9, 0, 0, 6.283); ctx.fillStyle = '#5B3A7A'; ctx.fill(); outline(ctx, lw);
          ctx.beginPath(); ctx.ellipse(-r * .22, -r * .05, r * .1, r * .3, .2, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fill();
          ctx.beginPath(); ctx.moveTo(-r * .5, -r * .62); ctx.quadraticCurveTo(0, -r * .35, r * .5, -r * .62); ctx.lineTo(0, -r * .95); ctx.closePath();
          ctx.fillStyle = '#3F6A3A'; ctx.fill(); outline(ctx, lw * .8);
          break;
        case 'onigiri':
          ctx.beginPath(); ctx.moveTo(0, -r * .95); ctx.quadraticCurveTo(r * .2, -r * .95, r * .9, r * .55);
          ctx.quadraticCurveTo(r * .95, r * .8, r * .6, r * .8); ctx.lineTo(-r * .6, r * .8);
          ctx.quadraticCurveTo(-r * .95, r * .8, -r * .9, r * .55); ctx.quadraticCurveTo(-r * .2, -r * .95, 0, -r * .95); ctx.closePath();
          ctx.fillStyle = '#FFFDF6'; ctx.fill(); outline(ctx, lw);
          ctx.beginPath(); ctx.rect(-r * .38, r * .2, r * .76, r * .6); ctx.fillStyle = '#23302A'; ctx.fill();
          break;
        case 'lemon':
          ctx.beginPath(); ctx.ellipse(0, 0, r * .95, r * .72, 0, 0, 6.283); ctx.fillStyle = '#F4C542'; ctx.fill(); outline(ctx, lw);
          ctx.beginPath(); ctx.arc(r * .95, 0, r * .1, 0, 6.283); ctx.fillStyle = '#E0A92A'; ctx.fill();
          ctx.beginPath(); ctx.ellipse(-r * .35, -r * .25, r * .2, r * .1, -.4, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
          break;
        case 'mushroom':
          ctx.beginPath(); ctx.rect(-r * .24, -r * .05, r * .48, r * .9); ctx.fillStyle = '#F3E4C8'; ctx.fill(); outline(ctx, lw);
          ctx.beginPath(); ctx.moveTo(-r * .95, r * .05); ctx.quadraticCurveTo(-r * .95, -r * .9, 0, -r * .9); ctx.quadraticCurveTo(r * .95, -r * .9, r * .95, r * .05); ctx.closePath();
          ctx.fillStyle = '#8A5A3B'; ctx.fill(); outline(ctx, lw);
          ctx.beginPath(); ctx.arc(-r * .35, -r * .45, r * .1, 0, 6.283); ctx.arc(r * .3, -r * .55, r * .08, 0, 6.283); ctx.fillStyle = 'rgba(255,240,220,.7)'; ctx.fill();
          break;
      }
      ctx.restore();
    }
    var api = {
      resize: function (w, h) {
        var first = !W; W = w; H = h;
        FL = h;
        if (w < 700 && stage) { // phone: veggies pile at the foot of the arch, on the first screen
          var cr = canvas.getBoundingClientRect(), sr = stage.getBoundingClientRect();
          FL = Math.min(h, sr.bottom - cr.top + 40);
        }
        if (first || REDUCED) {
          populate(w, h);
          if (REDUCED) { for (var i = 0; i < 520; i++) step(1 / 60); }
        } else {
          for (var k = 0; k < B.length; k++) { B[k].x = Math.min(w - B[k].r, Math.max(B[k].r, B[k].x)); }
        }
      },
      step: function (dt) {
        step(dt);
        popT += dt;
        if (popT > 3.2) { // a veggie hops now and then, so the scene stays alive
          popT = 0;
          var b = B[(Math.random() * B.length) | 0];
          if (b && b.y > FL * .5) { b.vy = -(700 + Math.random() * 350); b.vx += (Math.random() - .5) * 300; b.va = (Math.random() - .5) * 10; }
        }
      },
      draw: function (ctx, w, h) {
        ctx.clearRect(0, 0, w, h);
        for (var i = 0; i < B.length; i++) draw1(ctx, B[i]);
      }
    };
    var lc = liveCanvas(canvas, host, api);

    hero.addEventListener('pointerdown', function (e) {
      if (e.target.closest('a,button')) return;
      var r = canvas.getBoundingClientRect();
      kick(e.clientX - r.left, e.clientY - r.top, Math.max(160, r.width * .22), 1100);
    });
    hero.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = canvas.getBoundingClientRect();
      kick(e.clientX - r.left, e.clientY - r.top, 60, 60);
    });
    var lastY = window.scrollY;
    window.addEventListener('scroll', function () {
      var y = window.scrollY, dy = y - lastY; lastY = y;
      if (!lc.isRunning()) return;
      var f = Math.min(420, Math.abs(dy) * 9);
      if (f < 40) return;
      for (var i = 0; i < B.length; i++) if (B[i].y > FL * .55) { B[i].vy -= f * (.5 + Math.random() * .5); B[i].vx += (Math.random() - .5) * f * .3; }
    }, { passive: true });
  })();

  /* ======================================================================
     C · dot map of Japan: routes from Tokyo, glowing stores, city pins
     ====================================================================== */
  (function () {
    var canvas = document.querySelector('.vc-canvas');
    if (!canvas) return;
    var host = document.getElementById('vC');
    // coarse outlines (lon, lat): enough for a dot-matrix look
    var LAND = [
      [[140.0,41.45],[140.1,42.0],[139.8,42.4],[140.4,43.2],[141.4,43.3],[141.6,44.3],[141.7,45.4],[142.5,45.0],[143.3,44.3],[144.4,43.95],[145.3,44.3],[145.1,43.6],[145.6,43.3],[144.4,42.95],[143.3,41.95],[142.0,42.5],[141.0,42.35],[140.5,42.6],[140.3,42.2],[140.9,41.75],[140.0,41.45]],
      [[141.2,41.5],[141.5,40.5],[142.0,39.6],[141.6,38.3],[141.0,37.8],[141.0,36.9],[140.6,36.3],[140.85,35.7],[140.4,35.2],[139.9,34.9],[139.75,35.5],[139.2,35.2],[138.85,34.6],[138.5,35.0],[137.5,34.6],[136.9,34.6],[136.8,34.3],[135.8,33.45],[135.1,34.2],[135.3,34.65],[134.5,34.75],[133.5,34.5],[132.5,34.3],[131.8,34.0],[130.9,33.95],[131.2,34.4],[132.0,34.9],[132.6,35.5],[133.5,35.5],[134.5,35.6],[135.3,35.7],[135.8,35.6],[136.0,35.9],[136.2,36.3],[136.7,36.8],[136.8,37.3],[137.3,37.5],[137.0,36.8],[137.6,36.95],[138.2,37.1],[138.8,37.8],[139.5,38.5],[139.9,39.5],[140.0,40.3],[139.9,40.6],[140.3,41.2],[140.9,41.0],[141.2,41.5]],
      [[132.5,33.2],[133.0,32.75],[133.6,33.5],[134.2,33.25],[134.7,33.8],[134.6,34.2],[133.9,34.4],[133.0,34.1],[132.5,33.9],[132.0,33.35],[132.5,33.2]],
      [[130.9,33.95],[131.5,33.6],[132.0,33.25],[131.7,32.5],[131.4,31.4],[130.7,31.0],[130.2,31.3],[130.3,31.9],[130.1,32.3],[130.4,32.7],[129.8,32.7],[129.6,33.2],[130.3,33.6],[130.9,33.95]]
    ];
    var CITIES = [
      ['東京', 139.69, 35.69], ['札幌', 141.35, 43.06], ['函館', 140.73, 41.77], ['仙台', 140.87, 38.27],
      ['名古屋', 136.91, 35.18], ['京都', 135.77, 35.01], ['大阪', 135.5, 34.69], ['広島', 132.46, 34.39],
      ['福岡', 130.4, 33.59], ['金沢', 136.65, 36.56], ['静岡', 138.38, 34.98]
    ];
    var QUIET = ['京都', '名古屋', '金沢', '静岡'];
    var ROUTE = [6, 1, 8, 5, 2, 7, 3, 4, 9, 10]; // destinations from Tokyo, in turn
    var LON0 = 129.3, LON1 = 145.9, LAT0 = 31.0, LAT1 = 45.6, KX = Math.cos(38 * Math.PI / 180);
    var S = 1, OX = 0, OY = 0, dots = [], base = null, stores = [], ri = 0, rt = 0, flashes = {};
    function P(lon, lat) { return [OX + (lon - LON0) * KX * S, OY + (LAT1 - lat) * S]; }
    function inside(pt, poly) {
      var x = pt[0], y = pt[1], c = false;
      for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c;
      }
      return c;
    }
    function bake(w, h) {
      var phone = w < 700;
      var regionW = w * (phone ? .97 : .78), regionH = h * .96;
      S = Math.min(regionW / ((LON1 - LON0) * KX), regionH / (LAT1 - LAT0));
      OX = phone ? (w - (LON1 - LON0) * KX * S) / 2 : w * .02; OY = (h - (LAT1 - LAT0) * S) / 2;
      var gap = phone ? 7 : 9;
      dots = [];
      for (var y = OY; y < OY + (LAT1 - LAT0) * S; y += gap) {
        for (var x = OX; x < OX + (LON1 - LON0) * KX * S; x += gap) {
          var lon = LON0 + (x - OX) / (KX * S), lat = LAT1 - (y - OY) / S;
          for (var k = 0; k < LAND.length; k++) if (inside([lon, lat], LAND[k])) { dots.push([x, y]); break; }
        }
      }
      base = document.createElement('canvas');
      base.width = Math.round(w * DPR); base.height = Math.round(h * DPR);
      var b = base.getContext('2d'); b.setTransform(DPR, 0, 0, DPR, 0, 0);
      // faint grid
      b.strokeStyle = 'rgba(245,237,224,.05)'; b.lineWidth = 1;
      for (var gx = 0; gx < w; gx += 48) { b.beginPath(); b.moveTo(gx + .5, 0); b.lineTo(gx + .5, h); b.stroke(); }
      for (var gy = 0; gy < h; gy += 48) { b.beginPath(); b.moveTo(0, gy + .5); b.lineTo(w, gy + .5); b.stroke(); }
      b.fillStyle = 'rgba(245,237,224,.28)';
      var dr = phone ? 1.5 : 1.8;
      for (var i = 0; i < dots.length; i++) { b.beginPath(); b.arc(dots[i][0], dots[i][1], dr, 0, 6.283); b.fill(); }
      stores = [];
      for (var s = 0; s < Math.min(70, dots.length / 6); s++) stores.push(newStore(true));
    }
    function newStore(rand) {
      // stores cluster near cities, like the real map
      var c = CITIES[(Math.random() * CITIES.length) | 0], p = P(c[1], c[2]);
      var best = dots[(Math.random() * dots.length) | 0] || [0, 0], bd = 1e9;
      for (var t = 0; t < 6; t++) {
        var d = dots[(Math.random() * dots.length) | 0]; if (!d) break;
        var dd = (d[0] - p[0]) * (d[0] - p[0]) + (d[1] - p[1]) * (d[1] - p[1]);
        if (dd < bd) { bd = dd; best = d; }
      }
      return { x: best[0], y: best[1], life: rand ? Math.random() * 4 : 0, max: 2.5 + Math.random() * 3 };
    }
    function curve(a, b) {
      var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
      return [mx + dy * .25, my - dx * .25];
    }
    function qp(a, c, b, t) {
      var u = 1 - t;
      return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
    }
    var api = {
      resize: function (w, h) { bake(w, h); },
      step: function (dt) {
        for (var i = 0; i < stores.length; i++) { stores[i].life += dt; if (stores[i].life > stores[i].max) stores[i] = newStore(false); }
        rt += dt / 1.9;
        if (rt >= 1) { flashes[ROUTE[ri]] = 1.6; rt = 0; ri = (ri + 1) % ROUTE.length; }
        for (var k in flashes) { flashes[k] -= dt; if (flashes[k] <= 0) delete flashes[k]; }
      },
      draw: function (ctx, w, h, t) {
        ctx.clearRect(0, 0, w, h);
        if (base) ctx.drawImage(base, 0, 0, w, h);
        var phone = w < 700, i;
        // stores
        for (i = 0; i < stores.length; i++) {
          var s = stores[i], f = Math.sin(Math.min(1, s.life / s.max) * Math.PI);
          ctx.beginPath(); ctx.arc(s.x, s.y, (phone ? 2 : 2.6) + f * 1.2, 0, 6.283);
          ctx.fillStyle = 'rgba(232,74,94,' + (f * .95).toFixed(3) + ')'; ctx.fill();
        }
        var tokyo = P(CITIES[0][1], CITIES[0][2]);
        // finished routes (faint)
        ctx.lineWidth = 1;
        for (i = 0; i < ROUTE.length; i++) {
          var dst = CITIES[ROUTE[i]], b2 = P(dst[1], dst[2]), c2 = curve(tokyo, b2);
          ctx.beginPath(); ctx.moveTo(tokyo[0], tokyo[1]); ctx.quadraticCurveTo(c2[0], c2[1], b2[0], b2[1]);
          ctx.strokeStyle = 'rgba(212,168,71,.16)'; ctx.stroke();
        }
        // active route
        if (!REDUCED) {
          var d = CITIES[ROUTE[ri]], b = P(d[1], d[2]), c = curve(tokyo, b);
          var e = rt < .5 ? 2 * rt * rt : 1 - Math.pow(-2 * rt + 2, 2) / 2, N = 28;
          for (var k = 0; k < N; k++) {
            var t0 = e * k / N, t1 = e * (k + 1) / N, p0 = qp(tokyo, c, b, t0), p1 = qp(tokyo, c, b, t1);
            ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
            ctx.strokeStyle = 'rgba(212,168,71,' + (.15 + .85 * k / N).toFixed(3) + ')'; ctx.lineWidth = 2.2; ctx.stroke();
          }
          var hd = qp(tokyo, c, b, e);
          ctx.beginPath(); ctx.arc(hd[0], hd[1], 4.5, 0, 6.283); ctx.fillStyle = '#F7D98A'; ctx.fill();
          ctx.beginPath(); ctx.arc(hd[0], hd[1], 10, 0, 6.283); ctx.fillStyle = 'rgba(247,217,138,.25)'; ctx.fill();
        }
        // city pins + labels
        ctx.font = '700 ' + (phone ? 13 : 14) + 'px "Noto Sans JP", sans-serif';
        ctx.textBaseline = 'middle';
        for (i = 0; i < CITIES.length; i++) {
          var cp = P(CITIES[i][1], CITIES[i][2]), fl = flashes[i] || 0, home = i === 0;
          var pulse = home ? (1 + Math.sin((t || 0) / 380) * .5) : 0;
          if (fl > 0 || home) {
            ctx.beginPath(); ctx.arc(cp[0], cp[1], 7 + (home ? pulse * 6 : (1.6 - fl) * 14), 0, 6.283);
            ctx.strokeStyle = 'rgba(212,168,71,' + (home ? .45 : fl / 1.6 * .8).toFixed(3) + ')'; ctx.lineWidth = 1.5; ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(cp[0], cp[1], home ? 5.5 : 3.6, 0, 6.283);
          ctx.fillStyle = home ? '#F7D98A' : (fl > 0 ? '#F7D98A' : 'rgba(245,237,224,.85)'); ctx.fill();
          if (home || fl > 0 || (!phone && QUIET.indexOf(CITIES[i][0]) < 0)) {
            ctx.fillStyle = home || fl > 0 ? 'rgba(247,217,138,.95)' : 'rgba(245,237,224,.55)';
            var lx = cp[0] + 9, ly = cp[1];
            if (CITIES[i][0] === '大阪' || CITIES[i][0] === '広島' || CITIES[i][0] === '福岡') { lx = cp[0] - 9 - ctx.measureText(CITIES[i][0]).width; }
            if (CITIES[i][0] === '京都') ly -= 12;
            ctx.fillText(CITIES[i][0], lx, ly);
          }
        }
      }
    };
    liveCanvas(canvas, host, api);

    // count-up of the numbers once, when they first come into view
    var nums = host.querySelectorAll('[data-count]');
    if (!REDUCED) {
      var seen = false;
      new IntersectionObserver(function (es, ob) {
        if (!es[0].isIntersecting || seen) return; seen = true; ob.disconnect();
        var t0 = performance.now();
        (function tick(now) {
          var p = Math.min(1, (now - t0) / 1400), e = 1 - Math.pow(1 - p, 3);
          nums.forEach(function (n) { n.textContent = Math.round(+n.getAttribute('data-count') * e).toLocaleString('ja-JP'); });
          if (p < 1) requestAnimationFrame(tick);
        })(t0);
      }, { threshold: .4 }).observe(host.querySelector('.vc-stats'));
    }
  })();
})();
