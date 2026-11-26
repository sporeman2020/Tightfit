/* Sunrise spells. While you walk toward the hedron, draw an outlined shape with the mouse or a finger.
   A loose shape is recognised by comparing it with a template (a $1-style unistroke matcher). The matcher
   does not rotate strokes, so a caret and a V, or a horizontal and a vertical line, stay apart.
   A recognised spell fires its impact frames (a flash, a shake, a freeze, rays, a trace of the stroke) and
   its game effect. A shape that doesn't match fizzles with a faint grey ring. */
(function () {
  "use strict";

  var N = 64;          // points in a resampled stroke
  var MAX_D = 0.14;    // how far a stroke may sit from its template (strokes are scaled to a unit box)
  var MIN_LEN = 60;    // shorter strokes (px) are taps, not shapes

  // ---- geometry ----

  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  function pathLen(p) {
    var L = 0;
    for (var i = 1; i < p.length; i++) L += dist(p[i - 1], p[i]);
    return L;
  }

  function bbox(p) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < p.length; i++) {
      x0 = Math.min(x0, p[i][0]); y0 = Math.min(y0, p[i][1]);
      x1 = Math.max(x1, p[i][0]); y1 = Math.max(y1, p[i][1]);
    }
    return { x0: x0, y0: y0, x1: x1, y1: y1, w: x1 - x0, h: y1 - y0 };
  }

  // Spread a stroke into n points evenly spaced along its length.
  function resample(pts, n) {
    var L = pathLen(pts);
    if (L === 0) {
      var same = [];
      for (var k = 0; k < n; k++) same.push(pts[0].slice());
      return same;
    }
    var I = L / (n - 1), D = 0, out = [pts[0].slice()];
    var src = pts.map(function (p) { return p.slice(); });
    for (var i = 1; i < src.length; i++) {
      var d = dist(src[i - 1], src[i]);
      if (D + d >= I) {
        var t = (I - D) / d;
        var q = [src[i - 1][0] + t * (src[i][0] - src[i - 1][0]), src[i - 1][1] + t * (src[i][1] - src[i - 1][1])];
        out.push(q);
        src.splice(i, 0, q);
        D = 0;
      } else {
        D += d;
      }
    }
    while (out.length < n) out.push(src[src.length - 1].slice());
    return out.slice(0, n);
  }

  // Resample, scale uniformly so the longer side is 1 (lines keep their angle), and centre on 0,0.
  function normalise(pts) {
    var r = resample(pts, N), b = bbox(r), s = Math.max(b.w, b.h) || 1;
    var cx = 0, cy = 0, i;
    for (i = 0; i < N; i++) { cx += r[i][0]; cy += r[i][1]; }
    cx /= N; cy /= N;
    return r.map(function (p) { return [(p[0] - cx) / s, (p[1] - cy) / s]; });
  }

  // ---- templates: loose outlines in a 0..1 box (y goes down) ----

  var TEMPLATES = [
    { shape: "line-h",   pts: [[0, 0.5], [1, 0.5]] },
    { shape: "line-v",   pts: [[0.5, 0], [0.5, 1]] },
    { shape: "caret",    pts: [[0, 1], [0.5, 0], [1, 1]] },
    { shape: "v",        pts: [[0, 0], [0.5, 1], [1, 0]] },
    { shape: "triangle", pts: [[0.5, 0], [1, 1], [0, 1], [0.5, 0]], closed: true },
    { shape: "square",   pts: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], closed: true },
    { shape: "diamond",  pts: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5], [0.5, 0]], closed: true },
    { shape: "rhombus",  pts: [[0.25, 0], [1, 0.15], [0.75, 1], [0, 0.85], [0.25, 0]], closed: true }
  ];
  TEMPLATES.forEach(function (t) { t.norm = normalise(t.pts); });

  // Returns { shape, dist } for the closest template, or null if nothing is close enough.
  function recognise(stroke) {
    if (!stroke || stroke.length < 4 || pathLen(stroke) < MIN_LEN) return null;
    var b = bbox(stroke);
    var closed = dist(stroke[0], stroke[stroke.length - 1]) < 0.25 * Math.max(b.w, b.h);
    var cand = normalise(stroke), best = null, bestD = Infinity;
    TEMPLATES.forEach(function (t) {
      if (!!t.closed !== closed) return;          // an open stroke never matches a closed outline, and the reverse
      var d = 0;
      for (var i = 0; i < N; i++) d += dist(cand[i], t.norm[i]);
      d /= N;
      if (d < bestD) { bestD = d; best = t; }
    });
    return best && bestD <= MAX_D ? { shape: best.shape, dist: bestD } : null;
  }

  // ---- spells: shape -> spell name, impact style, and game effect ----

  var SPELLS = {
    "caret":    { name: "Push",   impact: "push" },    // a hit-stop, white flash, shake and a red ring
    "line-h":   { name: "Slice",  impact: "slow" },    // pink scanline bars; you walk at 40% speed for 2 s
    "square":   { name: "Shield", impact: "shield" },  // freeze, then a square outline; the core pull can't build for 2 s
    "triangle": { name: "Spark",  impact: "spark" }    // rays out of the centre; you walk at double speed for 1.5 s
  };

  // ---- impact frames: each effect has n frames and a step(ctx, w, h, i) that draws frame i ----

  var host = null, game = null, fx = null, ctx = null, raf = 0, effects = [];
  var drawing = false, stroke = [];

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function impactOf(kind, pts) {
    var b = bbox(pts), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    if (kind === "push") {
      return { n: 8, hitstop: 4, step: function (c, w, h, i) {
        if (i < 2) { c.fillStyle = "rgba(255,255,255," + (0.85 - i * 0.3) + ")"; c.fillRect(0, 0, w, h); return; }
        c.strokeStyle = "rgba(128,0,0," + (1 - i / 8) + ")"; c.lineWidth = 6 * (1 - i / 8);
        c.beginPath(); c.arc(cx, cy, (i - 1) * Math.max(w, h) * 0.09, 0, Math.PI * 2); c.stroke();
      }, shake: true };
    }
    if (kind === "slow") {
      var bars = [];
      for (var k = 0; k < 5; k++) bars.push({ y: rnd(0.1, 0.9), hh: rnd(6, 14) });
      return { n: 6, hitstop: 0, step: function (c, w, h, i) {
        c.fillStyle = "rgba(255,111,180," + (0.7 * (1 - i / 6)) + ")";
        bars.forEach(function (bar) { c.fillRect(0, bar.y * h, w, bar.hh); });
      } };
    }
    if (kind === "shield") {
      return { n: 8, hitstop: 2, step: function (c, w, h, i) {
        if (i < 2) return;                                   // two frozen frames, then the outline
        var s = 220 * (1 + 0.4 * Math.max(0, (4 - (i - 2)) / 4));
        c.strokeStyle = "rgba(128,0,0," + (1 - (i - 2) / 6) + ")"; c.lineWidth = 5;
        c.strokeRect(cx - s / 2, cy - s / 2, s, s);
      } };
    }
    if (kind === "spark") {
      var rays = [];
      for (var r = 0; r < 14; r++) rays.push({ a: r / 14 * Math.PI * 2 + rnd(-0.1, 0.1), col: r % 2 ? "#4c8dff" : "#ff6fb4" });
      return { n: 6, hitstop: 0, step: function (c, w, h, i) {
        rays.forEach(function (ray) {
          var r0 = 20 + i * 40, r1 = r0 + 60;
          c.strokeStyle = ray.col; c.globalAlpha = 1 - i / 6; c.lineWidth = 3;
          c.beginPath(); c.moveTo(cx + Math.cos(ray.a) * r0, cy + Math.sin(ray.a) * r0);
          c.lineTo(cx + Math.cos(ray.a) * r1, cy + Math.sin(ray.a) * r1); c.stroke();
        });
        c.globalAlpha = 1;
      } };
    }
    return null;
  }

  function fizzleOf(pts) {
    var b = bbox(pts), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    return { n: 3, hitstop: 0, step: function (c, w, h, i) {
      c.strokeStyle = "rgba(154,160,166," + (0.4 - i * 0.1) + ")"; c.lineWidth = 2;
      c.beginPath(); c.arc(cx, cy, 20 + i * 10, 0, Math.PI * 2); c.stroke();
    } };
  }

  // The stroke itself, fading out over its frames.
  function traceOf(pts) {
    return { n: 8, hitstop: 0, step: function (c, w, h, i) {
      c.strokeStyle = "rgba(255,255,255," + (1 - i / 8) + ")"; c.lineWidth = 4; c.lineJoin = "round";
      c.beginPath(); pts.forEach(function (p, k) { if (k) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.stroke();
    } };
  }

  function queue(effect) {
    if (!effect) return;
    effect.i = 0;
    effects.push(effect);
    if (effect.hitstop) window.__sunriseHitstop = (window.__sunriseHitstop || 0) + effect.hitstop;
    if (effect.shake) effect.shakeLeft = 6;
    kick();
  }

  function frame() {
    raf = 0;
    ctx.clearRect(0, 0, fx.width, fx.height);
    if (drawing && stroke.length > 1) {
      ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 4; ctx.lineJoin = "round";
      ctx.beginPath(); stroke.forEach(function (p, k) { if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.stroke();
    }
    effects.forEach(function (e) {
      if (e.shake && e.shakeLeft > 0) {
        var k = e.shakeLeft / 6, dx = rnd(-10, 10) * k, dy = rnd(-10, 10) * k;
        host.style.transform = "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px)";
        e.shakeLeft--;
        if (e.shakeLeft === 0) host.style.transform = "";
      }
      if (e.i < e.n) { e.step(ctx, fx.width, fx.height, e.i); e.i++; }
    });
    effects = effects.filter(function (e) { return e.i < e.n || (e.shakeLeft || 0) > 0; });
    if (drawing || effects.length) kick();
  }

  function kick() { if (!raf && ctx) raf = requestAnimationFrame(frame); }

  // ---- input and wiring ----

  function canCast() { return !!(game && game.canCast && game.canCast()); }

  function onDown(e) {
    if (!canCast() || e.button > 0) return;
    drawing = true; stroke = [[e.clientX, e.clientY]];
    kick();
  }
  function onMove(e) {
    if (!drawing) return;
    stroke.push([e.clientX, e.clientY]);
  }
  function onUp() {
    if (!drawing) return;
    drawing = false;
    var hit = recognise(stroke), spell = hit ? SPELLS[hit.shape] : null;
    if (spell) {
      queue(impactOf(spell.impact, stroke));
      queue(traceOf(stroke));
      if (game.apply) game.apply(spell.impact, stroke.slice());   // the whole drawn shape: a line slices along its path, others aim from its end
    } else if (stroke.length > 3) {
      queue(fizzleOf(stroke));
    }
    stroke = [];
    kick();
  }

  // An impact from the middle of the screen, for game events such as a boss phase change.
  function impact(kind) {
    if (!ctx) return;
    var w = fx.width, h = fx.height;
    queue(impactOf(kind, [[w / 2 - 40, h / 2 - 40], [w / 2 + 40, h / 2 + 40]]));
  }

  function resize() {
    if (!fx || !host) return;
    fx.width = host.clientWidth; fx.height = host.clientHeight;
  }

  function init(wrap, gameApi) {
    if (fx) destroy();
    host = wrap; game = gameApi || {};
    fx = document.createElement("canvas");
    fx.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2";
    host.appendChild(fx);
    ctx = fx.getContext("2d");
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function destroy() {
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    if (host) host.style.transform = "";
    if (fx && fx.parentNode) fx.parentNode.removeChild(fx);
    fx = null; ctx = null; host = null; game = null;
    effects = []; drawing = false; stroke = [];
    if (raf) cancelAnimationFrame(raf);
    raf = 0; window.__sunriseHitstop = 0;
  }

  var api = { recognise: recognise, SPELLS: SPELLS, init: init, destroy: destroy, impact: impact };
  if (typeof window !== "undefined") window.SunriseSpells = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
