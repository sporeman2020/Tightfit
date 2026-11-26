/* Hedron volleys: the boss lobs particles that arc through the air and land near you. You are the cursor.
   Each particle is a simple ballistic lob: it leaves the hedron's bar, follows a parabola under gravity, and
   lands on a point near the target. Aim is solved so it arrives on time: pick a flight time t, then
   v0 = (target - origin - 0.5*g*t^2) / t. A landing within the hit radius of the target counts as a hit.
   Later phases fire more particles, fly faster, and aim tighter. */
(function () {
  "use strict";

  var G = 1400;              // gravity, px/s^2
  var HIT_R = 64;            // a landing this close to the target is a hit, px
  var VOLLEY_MS = 2600;      // time between volleys

  var canvas = null, ctx = null, running = false, parts = [], lastT = 0, raf = 0, nextVolley = 0;
  var game = null, pointer = { x: window.innerWidth / 2, y: window.innerHeight * 0.7 };
  var styled = false;

  function onPointer(e) { pointer.x = e.clientX; pointer.y = e.clientY; }

  function resize() {
    if (!canvas) return;
    canvas.width = window.innerWidth; canvas.height = window.innerHeight;
  }

  // Phase 1..4: more particles, shorter flights, tighter aim.
  function tuning(phase) {
    var p = Math.min(Math.max(phase, 1), 4);
    return {
      count: 2 + p,                        // 3, 4, 5, 6 particles
      flight: [1.5, 1.25, 1.05, 0.9][p - 1],   // seconds in the air
      spread: [170, 130, 95, 70][p - 1]        // aim error around the target, px
    };
  }

  // Launch one particle from (ox, oy) so it lands near (tx, ty) after t seconds.
  function launch(ox, oy, tx, ty, t, spread) {
    var ax = tx + (Math.random() * 2 - 1) * spread, ay = ty + (Math.random() * 2 - 1) * spread;
    var vx = (ax - ox) / t;
    var vy = (ay - oy - 0.5 * G * t * t) / t;
    return { ox: ox, oy: oy, vx: vx, vy: vy, t: t, age: 0, lx: ax, ly: ay, trail: [] };
  }

  function volley(phase) {
    var origin = (game.origin && game.origin()) || { x: window.innerWidth * 0.85, y: window.innerHeight * 0.2 };
    var tu = tuning(phase);
    for (var i = 0; i < tu.count; i++) {
      var t = tu.flight * (0.85 + Math.random() * 0.3);
      parts.push(launch(origin.x + (Math.random() * 2 - 1) * 14, origin.y, pointer.x, pointer.y, t, tu.spread));
    }
  }

  function step(now) {
    raf = 0;
    if (!running) return;
    var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0;
    lastT = now;
    if (now >= nextVolley) {
      volley(game.phase ? game.phase() : 1);
      nextVolley = now + VOLLEY_MS;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // the aim point: a faint ring so you can see where the lobs are heading
    ctx.strokeStyle = "rgba(201,255,154,0.35)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(pointer.x, pointer.y, HIT_R, 0, Math.PI * 2); ctx.stroke();

    parts = parts.filter(function (p) {
      p.age += dt;
      var s = Math.min(p.age, p.t);
      var x = p.ox + p.vx * s, y = p.oy + p.vy * s + 0.5 * G * s * s;
      p.trail.push([x, y]);
      if (p.trail.length > 12) p.trail.shift();
      // trail
      for (var k = 0; k < p.trail.length; k++) {
        var a = (k + 1) / p.trail.length;
        ctx.fillStyle = "rgba(201,255,154," + (a * 0.6).toFixed(2) + ")";
        ctx.beginPath(); ctx.arc(p.trail[k][0], p.trail[k][1], 1 + a * 3, 0, Math.PI * 2); ctx.fill();
      }
      // head
      ctx.fillStyle = "#eaffd2";
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      if (p.age >= p.t) {
        var d = Math.hypot(p.lx - pointer.x, p.ly - pointer.y);
        if (Math.hypot(x - pointer.x, y - pointer.y) <= HIT_R || d <= HIT_R) { game.onHit && game.onHit(); }
        else { game.onMiss && game.onMiss(); }
        return false;
      }
      return true;
    });
    raf = requestAnimationFrame(step);
  }

  function style() {
    if (styled) return;
    styled = true;
  }

  function start(g) {
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4550";
      document.body.appendChild(canvas);
      ctx = canvas.getContext("2d");
      window.addEventListener("resize", resize);
      window.addEventListener("pointermove", onPointer);
    }
    style();
    resize();
    game = g || {};
    running = true; parts = []; lastT = 0; nextVolley = performance.now() + 1200;
    raf = requestAnimationFrame(step);
  }

  function stop() {
    running = false; parts = [];
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  var api = { start: start, stop: stop, tuning: tuning };
  if (typeof window !== "undefined") window.HedronVolley = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
