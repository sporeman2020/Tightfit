/* Hedron battle: a 2D fight drawn over the sunrise. The figure is marked on screen. The hedron marks spots near
   the figure, each with a warning ring that shrinks in; when it closes, a beam drops on that spot. A beam hits if
   the figure is still standing in it. Hopping (A or D) takes you off the ground and dodges it. Every third wave
   collapses onto the tower nearest the figure instead of the figure.
   Positions come from the game through start(): getPlayer(), getTower(), getPhase(), onHit(). */
(function () {
  "use strict";

  var canvas = null, ctx = null, running = false, raf = 0, nextWave = 0, wave = 0, live = [], shots = [];
  var AIM_R = 200;       // a spell locks onto the nearest strike within this many px of where it was drawn
  var FLIGHT = 0.18;     // seconds a spell takes to reach its target
  var game = null;
  var HIT_R = 22;        // beam hits within this many px of the figure
  var DODGE_AIR = 0.4;   // a figure higher than this (in the game's units) is airborne and dodges

  function clampPhase(p) { return Math.min(Math.max(p || 1, 1), 4) - 1; }
  function gap(p) { return [3.6, 3.0, 2.5, 2.1][clampPhase(p)]; }
  function windup(p) { return [1.6, 1.35, 1.15, 0.95][clampPhase(p)]; }

  function ensure() {
    if (canvas) return;
    canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4560";
    document.body.appendChild(canvas);
    ctx = canvas.getContext("2d");
    size();
    window.addEventListener("resize", size);
  }

  function size() { if (canvas) { canvas.width = window.innerWidth; canvas.height = window.innerHeight; } }

  function spawnWave(phase, collapse) {
    var P = game.getPlayer && game.getPlayer();
    if (!P) return;
    var ax = P.x, ay = P.y, n = collapse ? 5 : 3, t = performance.now() / 1000;
    if (collapse) {
      var T = game.getTower && game.getTower();
      if (T) { ax = T.x; ay = T.y; }
    }
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var r = collapse ? 40 + Math.random() * 60 : 30 + Math.random() * 60;
      live.push({
        x: ax + Math.cos(a) * r, y: ay + Math.sin(a) * r * 0.6,   // flattened: the ground is seen at an angle
        t0: t, dur: windup(phase) * (collapse ? 1.4 : 1), struck: false, strikeAt: 0, dead: false
      });
    }
  }

  function frame() {
    raf = 0;
    if (!running) return;
    var t = performance.now() / 1000;
    if (!nextWave) nextWave = t + 1.5;
    var phase = game.getPhase ? game.getPhase() : 1;
    if (t >= nextWave) {
      wave++;
      spawnWave(phase, wave % 3 === 0);
      nextWave = t + gap(phase);
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var P = game.getPlayer && game.getPlayer();
    if (P) {
      // the figure: a dot with a faint hit ring
      ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(P.x, P.y, HIT_R, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = P.air > DODGE_AIR ? "#c9ff9a" : "#ffffff";
      ctx.beginPath(); ctx.arc(P.x, P.y, 4, 0, Math.PI * 2); ctx.fill();
    }

    live.forEach(function (s) {
      var age = t - s.t0;
      if (!s.struck) {
        var k = Math.min(1, age / s.dur), R = 90 - 74 * k;   // the warning ring closes in
        ctx.fillStyle = "rgba(255,59,59," + (0.10 + 0.15 * k).toFixed(2) + ")";
        ctx.beginPath(); ctx.arc(s.x, s.y, R, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(255,59,59," + (0.5 + 0.45 * k).toFixed(2) + ")"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(s.x, s.y, R, 0, Math.PI * 2); ctx.stroke();
        if (age >= s.dur) {
          s.struck = true; s.strikeAt = t;
          if (P && Math.hypot(P.x - s.x, P.y - s.y) < HIT_R && P.air <= DODGE_AIR && game.onHit) {
            if (shielded > 0) shielded = 0;   // a Shield spell blocks the next hit
            else game.onHit();
          }
        }
      } else {
        var a2 = t - s.strikeAt;
        if (a2 > 0.35) s.dead = true;
        else {
          var fade = 1 - a2 / 0.35;
          ctx.strokeStyle = "rgba(255,230,230," + fade.toFixed(2) + ")"; ctx.lineWidth = 4 + 10 * fade;
          ctx.beginPath(); ctx.moveTo(s.x, 0); ctx.lineTo(s.x, s.y); ctx.stroke();
        }
      }
    });
    live = live.filter(function (s) { return !s.dead; });

    // spells in flight: each runs from where it was drawn to its target, then resolves there
    shots = shots.filter(function (sh) {
      var k = Math.min(1, (t - sh.t0) / FLIGHT);
      var x = sh.x0 + (sh.target.x - sh.x0) * k, y = sh.y0 + (sh.target.y - sh.y0) * k;
      ctx.strokeStyle = sh.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(sh.x0, sh.y0); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = sh.color; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      if (k < 1) return true;
      resolveShot(sh);
      return false;
    });
    raf = requestAnimationFrame(frame);
  }

  // What each spell does to the strike it hits.
  var SPELL_EFFECT = {
    push:   { color: "#ffd0d0", cancel: true,  damage: 25 },   // knocks the strike away and hurts the hedron
    spark:  { color: "#9fd3ff", cancel: true,  damage: 20 },
    slow:   { color: "#ff9ad0", cancel: false, damage: 0, slice: true },  // a Slice: a line cuts every strike in its band
    shield: { color: "#c9ff9a", cancel: true,  damage: 0 }                  // cancels the strike and blocks the next hit
  };

  function resolveShot(sh) {
    var tg = sh.target, e = SPELL_EFFECT[sh.kind];
    if (!e || tg.struck || tg.dead) return;
    if (e.cancel) tg.dead = true;
    if (e.delay) tg.dur += e.delay;
    if (sh.kind === "shield") shielded = 2;
    if (e.damage && game.onCast) game.onCast(sh.kind, e.damage);
  }

  // A Slice: the drawn line cuts every strike whose warning sits along it. Each cut strike is damage to the hedron.
  function slice(stroke) {
    var minx = Infinity, maxx = -Infinity, sy = 0;
    stroke.forEach(function (p) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); sy += p[1]; });
    sy /= stroke.length;
    var cut = 0;
    live.forEach(function (s) {
      if (s.struck || s.dead) return;
      if (s.x >= minx - 30 && s.x <= maxx + 30 && Math.abs(s.y - sy) < 30) { s.dead = true; cut++; }
    });
    if (cut && game.onCast) game.onCast("slice", 10 * cut);
    return cut > 0;
  }

  // Aim a spell at the nearest live strike, from where it was drawn. A Slice cuts along the whole stroke instead.
  // Returns false if there was nothing to hit.
  var shielded = 0;
  function cast(kind, stroke) {
    if (!running || !SPELL_EFFECT[kind] || !stroke || !stroke.length) return false;
    if (SPELL_EFFECT[kind].slice) return slice(stroke);
    var end = stroke[stroke.length - 1], x = end[0], y = end[1];
    var best = null, bd = AIM_R;
    live.forEach(function (s) {
      if (s.struck || s.dead) return;
      var d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = s; }
    });
    if (!best) return false;
    shots.push({ kind: kind, x0: x, y0: y, target: best, t0: performance.now() / 1000, color: SPELL_EFFECT[kind].color });
    return true;
  }

  // game: { getPlayer() -> {x, y, air}, getTower() -> {x, y}, getPhase() -> 1..4, onHit(), onCast(kind, damage) }
  function start(g) {
    ensure();
    game = g || {};
    running = true; live = []; wave = 0; nextWave = 0;
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false; live = [];
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  var api = { start: start, stop: stop, cast: cast };
  if (typeof window !== "undefined") window.HedronBattle = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
