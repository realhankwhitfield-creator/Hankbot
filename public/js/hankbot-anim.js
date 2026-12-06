/* Animated Hankbot face (preview, ?v=anim2: also mounts into the Hankbot helper box avatars). Vanilla JS, no libraries.
   Mounts into every <span class="hankbot-anim" data-hankbot> on the page.
   Approved settings: bob 4 px, tilt 2 deg, always moving.
   Eyes follow mouse/touch, wander when idle, flip every 8-15 s, blink every 3-6 s,
   random shape changes. prefers-reduced-motion: no bob, tilt, flip, wander or shape changes. */
(function () {
  "use strict";
  var V = "anim3";
  var ROOT = "";
  try { if (document.currentScript && document.currentScript.src) ROOT = new URL("../", document.currentScript.src).href; } catch (e) {}
  var BASE = ROOT + "images/hankbot-anim-base.webp?v=anim2", MASK = ROOT + "images/hankbot-anim-mask.png?v=anim2";
  var EYES = {"eyes": [{"cx": 612.5, "cy": 516.1, "rx": 41.4, "ry": 88.2, "rot": -35.3}, {"cx": 755.9, "cy": 449.0, "rx": 26.4, "ry": 88.3, "rot": -35.5}]};
  var SETTINGS = { bob: 4, tilt: 2, mode: "always" };
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function rng(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function ease(x) { return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x); }
  function easeIO(x) { return x <= 0 ? 0 : x >= 1 ? 1 : (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  var SHAPES = { widen: [1.35, 1.0, 1], squint: [1.12, 1, 0.42], taller: [0.85, 1.22, 1], rounder: [1.75, 0.72, 1] };
  var SHAPE_KEYS = ["widen", "squint", "taller", "rounder"];
  var LIM = { left: 70, right: 42, up: 22, down: 80 };
  var FLIP_DUR = 1.25, FLIP_DIST = 430;
  var FLIP_DIRS = [0, 180, -90, 90, -45, -135, 45, 135, -30, 210];

  function makeSchedule(seed) {
    var r = rng(seed), S = { gaze: [{ t: 0, x: 0, y: 0 }], blink: [], shape: [], flip: [], end: 0, _b: 1 + r() * 2, _s: 3 + r() * 4, _f: 5 + r() * 5 };
    S.extend = function (until) {
      while (S.end < until) {
        var t1 = S.end + 30, g = S.gaze[S.gaze.length - 1].t;
        while (g < t1) { g += 0.7 + r() * 1.6; var a = r() * Math.PI * 2, m = r() < .2 ? 0 : Math.sqrt(r()); S.gaze.push({ t: g, x: Math.cos(a) * m, y: Math.sin(a) * m }); }
        while (S._b < t1) { S.blink.push(S._b); if (r() < .28) S.blink.push(S._b + .27); S._b += 3 + r() * 3; }
        while (S._s < t1) { var d = .8 + r() * .9; S.shape.push({ t: S._s, k: SHAPE_KEYS[Math.floor(r() * 4)], d: d }); S._s += d + 3 + r() * 5; }
        while (S._f < t1) { S.flip.push({ t: S._f, a: FLIP_DIRS[Math.floor(r() * FLIP_DIRS.length)] }); S._f += 8 + r() * 7; }
        S.end = t1;
        // drop old events to keep arrays small
        var cut = S.end - 90;
        if (cut > 0) { S.blink = S.blink.filter(function (b) { return b > cut; }); S.shape = S.shape.filter(function (s) { return s.t > cut; }); S.flip = S.flip.filter(function (f) { return f.t > cut; }); if (S.gaze.length > 200) S.gaze = S.gaze.slice(-100); }
      }
    };
    S.extend(60); return S;
  }
  function gazeAt(S, t) { var G = S.gaze, i = 0; while (i + 1 < G.length && G[i + 1].t <= t) i++; var a = G[i], p = i > 0 ? G[i - 1] : a, k = easeIO((t - a.t) / 0.32); return { x: lerp(p.x, a.x, k), y: lerp(p.y, a.y, k) }; }
  function blinkAt(S, t) { var v = 1; S.blink.forEach(function (b) { var d = t - b; if (d >= 0 && d < .16) v = Math.min(v, 1 - 0.92 * Math.sin(Math.PI * d / .16)); }); return v; }
  function shapeAt(S, t) { var o = { sx: 1, sy: 1, vy: 1 }; S.shape.forEach(function (s) { var d = t - s.t; if (d < 0 || d > s.d + .5) return; var k = ease(d / .25) * (1 - ease((d - s.d - .25) / .25)), T = SHAPES[s.k]; o.sx = lerp(1, T[0], k); o.sy = lerp(1, T[1], k); o.vy = lerp(1, T[2], k); }); return o; }
  function flipAt(S, t) {
    for (var i = 0; i < S.flip.length; i++) {
      var f = S.flip[i], d = (t - f.t) / FLIP_DUR; if (d < 0 || d > 1) continue;
      var th = f.a * Math.PI / 180, ux = Math.cos(th), uy = Math.sin(th), dist, sq, vis = 1, p;
      if (d < .42) { p = Math.pow(d / .42, 1.6); dist = FLIP_DIST * p; sq = 1 - .75 * p; }
      else if (d < .58) { vis = 0; dist = 0; sq = .25; }
      else { p = 1 - easeIO((d - .58) / .42); dist = -FLIP_DIST * p; sq = 1 - .75 * p; vis = ease((d - .58) / .12); }
      return { dx: ux * dist, dy: uy * dist, ang: f.a, sq: sq, vis: vis };
    }
    return { dx: 0, dy: 0, ang: 0, sq: 1, vis: 1 };
  }

  var uid = 0, all = [], pointer = null, lastPointer = -99;
  function Hank(el, seed) {
    var id = "hbanim" + (uid++), svgNS = "http://www.w3.org/2000/svg";
    var eyes = EYES.eyes.map(function (e, i) { return '<g id="' + id + 'e' + i + '"><ellipse cx="0" cy="0" rx="' + e.rx + '" ry="' + e.ry + '" fill="#0d0d0d"/></g>'; }).join("");
    el.innerHTML = '<svg xmlns="' + svgNS + '" viewBox="0 0 1000 1000" aria-hidden="true" focusable="false"><defs><mask id="' + id + 'm" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000"><image href="' + MASK + '" x="0" y="0" width="1000" height="1000"/></mask></defs>' +
      '<image href="' + BASE + '" x="0" y="0" width="1000" height="1000"/><g mask="url(#' + id + 'm)">' + eyes + '</g></svg>';
    this.el = el; this.svg = el.querySelector("svg");
    this.eg = EYES.eyes.map(function (e, i) { return el.querySelector("#" + id + "e" + i); });
    this.S = makeSchedule(seed); this.lt = 0; this.hover = false; this.mg = { x: 0, y: 0 }; this.mw = 0; this.phase = (seed % 7) * .37;
    var self = this;
    el.addEventListener("pointerenter", function () { self.hover = true; });
    el.addEventListener("pointerleave", function () { self.hover = false; });
  }
  Hank.prototype.render = function (t, dt, now) {
    var S = this.S; S.extend(t + 30);
    var g = reduce ? { x: 0, y: 0 } : gazeAt(S, t);
    if (pointer && now - lastPointer < 2.5) {
      var r = this.svg.getBoundingClientRect(), cx = r.left + r.width * .68, cy = r.top + r.height * .48;
      var mx = (pointer.x - cx) / (r.width * 1.2), my = (pointer.y - cy) / (r.height * 1.2), m = Math.hypot(mx, my);
      if (m > 1) { mx /= m; my /= m; }
      var k = 1 - Math.pow(.001, dt); this.mg.x += (mx - this.mg.x) * k; this.mg.y += (my - this.mg.y) * k; this.mw = Math.min(1, this.mw + dt * 4);
    } else this.mw = Math.max(0, this.mw - dt * 1.5);
    g = { x: lerp(g.x, this.mg.x, this.mw), y: lerp(g.y, this.mg.y, this.mw) };
    var gm = Math.hypot(g.x, g.y); if (gm > 1) { g.x /= gm; g.y /= gm; }
    var ox = g.x * (g.x < 0 ? LIM.left : LIM.right), oy = g.y * (g.y < 0 ? LIM.up : LIM.down);
    var bl = blinkAt(S, t), sh = reduce ? { sx: 1, sy: 1, vy: 1 } : shapeAt(S, t), fl = reduce ? flipAt({ flip: [] }, t) : flipAt(S, t);
    var self = this;
    EYES.eyes.forEach(function (e, i) {
      var vy = sh.vy * bl;
      self.eg[i].setAttribute("transform", "translate(" + (e.cx + ox + fl.dx).toFixed(1) + " " + (e.cy + oy + fl.dy).toFixed(1) + ") rotate(" + fl.ang + ") scale(" + fl.sq.toFixed(3) + " 1) rotate(" + (-fl.ang) + ") scale(1 " + vy.toFixed(3) + ") rotate(" + e.rot + ") scale(" + sh.sx.toFixed(3) + " " + sh.sy.toFixed(3) + ")");
      self.eg[i].style.opacity = fl.vis;
    });
    var A = reduce ? 0 : SETTINGS.bob, T = reduce ? 0 : SETTINGS.tilt, ph = 2 * Math.PI * (t / 2.4) + this.phase;
    this.svg.style.transform = "translateY(" + (-A * Math.sin(ph)).toFixed(2) + "px) rotate(" + (T * Math.sin(ph / 2)).toFixed(2) + "deg)";
  };

  /* Get Grok Bot push-button press/glow: same logic as bindGrokPushButtons() in hank-bot.js?v=14.
     Only bound when hank-bot.js is not on the page (it binds document-wide itself). */
  function bindGrokPushButtons() {
    if (window.__hankGrokBtnBound) return; window.__hankGrokBtnBound = true;
    var PRESS_MS = 250, NAV_MS = 200;
    function btnFrom(e) { var t = e.target; return t && t.closest ? t.closest(".get-grok-btn") : null; }
    function isModifiedClick(e) { return !!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey); }
    function press(btn) { if (btn) btn.classList.add("is-pressed"); }
    function releaseSoon(btn) { if (!btn) return; window.clearTimeout(btn._grokRelease); btn._grokRelease = window.setTimeout(function () { btn.classList.remove("is-pressed"); }, PRESS_MS); }
    document.addEventListener("mousedown", function (e) { if (e.button !== 0) return; press(btnFrom(e)); });
    document.addEventListener("touchstart", function (e) { press(btnFrom(e)); }, { passive: true });
    document.addEventListener("keydown", function (e) { if (e.key !== "Enter" && e.key !== " ") return; var el = document.activeElement; if (el && el.classList && el.classList.contains("get-grok-btn")) press(el); });
    document.addEventListener("mouseup", function (e) { if (!btnFrom(e)) { var held = document.querySelector(".get-grok-btn.is-pressed"); if (held && !held._grokNavigating) releaseSoon(held); } });
    document.addEventListener("click", function (e) {
      var btn = btnFrom(e); if (!btn) return;
      var href = btn.href || btn.getAttribute("href"); if (!href) return;
      if (isModifiedClick(e) || e.button === 1) { releaseSoon(btn); return; }
      e.preventDefault(); press(btn); btn._grokNavigating = true;
      window.clearTimeout(btn._grokNav);
      btn._grokNav = window.setTimeout(function () { var win = window.open(href, btn.getAttribute("target") || "_blank", "noopener"); if (win) { try { win.opener = null; } catch (err) {} } btn._grokNavigating = false; }, NAV_MS);
      releaseSoon(btn);
    });
  }

  var started = false, frozenT = null;
  function mountAll() {
    var els = document.querySelectorAll("[data-hankbot]:not([data-hb-mounted])");
    for (var i = 0; i < els.length; i++) { els[i].setAttribute("data-hb-mounted", "1"); var h = new Hank(els[i], 11 + all.length * 13); all.push(h); if (frozenT !== null) { h.lt = frozenT; h.render(frozenT, 0, 0); } }
    if (all.length && !started) start();
  }
  function start() {
    started = true;
    function pm(e) { var p = e.touches ? e.touches[0] : e; if (!p) return; pointer = { x: p.clientX, y: p.clientY }; lastPointer = performance.now() / 1000; }
    window.addEventListener("pointermove", pm, { passive: true });
    window.addEventListener("touchmove", pm, { passive: true });
    var q = new URLSearchParams(location.search);
    if (q.has("hbt")) { frozenT = parseFloat(q.get("hbt")) || 0; all.forEach(function (h) { h.lt = frozenT; h.render(frozenT, 0, 0); }); return; } // frozen frame for screenshots
    var last = performance.now() / 1000;
    (function loop() {
      var now = performance.now() / 1000, dt = Math.min(.1, now - last); last = now;
      all.forEach(function (h) {
        if (!h.el.isConnected || !h.el.getClientRects().length) return; // hidden (e.g. folded helper box): skip work
        var active = SETTINGS.mode === "always" || h.hover; if (active) h.lt += dt; h.render(h.lt, active ? dt : 0, now);
      });
      requestAnimationFrame(loop);
    })();
  }
  function init() {
    mountAll();
    var hasHankBotJs = !!document.querySelector('script[src*="hank-bot.js"]');
    if (!hasHankBotJs && document.querySelector(".hankbot-corner .get-grok-btn")) bindGrokPushButtons();
    // the helper box (hank-bot.js) may build after us; pick up its avatar spots
    if (window.MutationObserver) {
      var mo = new MutationObserver(function () { if (document.querySelector("[data-hankbot]:not([data-hb-mounted])")) mountAll(); });
      mo.observe(document.body, { childList: true, subtree: true });
      setTimeout(function () { mo.disconnect(); }, 10000);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
