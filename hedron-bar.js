/* Hedron boss bar, in the style of SAO's boss bars: a stack of green, slanted bars on the right side.
   Each bar is a block of HP. Damage drains the bottom-most bar that still has HP; when it empties, the next one
   up takes over and the phase advances (onPhase). Emptying the last bar defeats the boss (onDefeat).
   A pale ghost trails each drop so you can see how much just went. */
(function () {
  "use strict";

  var root = null, cfg = null, bars = [], rows = [], nameEl = null, phaseEl = null, hpEl = null, styled = false;

  function style() {
    if (styled) return;
    styled = true;
    var s = document.createElement("style");
    s.textContent = [
      ".hedbar{position:absolute;right:4vw;top:12vh;width:min(300px,26vw);min-width:180px;z-index:6;pointer-events:none;",
      "font:12px/1.2 'MGPixel','MS Sans Serif',sans-serif;color:#eaf7e0;text-shadow:0 1px 0 #0a1a06;letter-spacing:.08em}",
      ".hedbar[hidden]{display:none}",
      ".hedbar .hb-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px}",
      ".hedbar .hb-name{font-size:14px;color:#c9ff9a}",
      ".hedbar .hb-stack{display:flex;flex-direction:column;gap:6px}",
      ".hedbar .hb-row{position:relative;height:18px;background:rgba(10,24,8,.55);border:1px solid #d8f5b0;transform:skewX(-22deg);box-shadow:0 0 0 1px #0a1a06}",
      ".hedbar .hb-ghost,.hedbar .hb-fill{position:absolute;left:0;top:0;bottom:0}",
      ".hedbar .hb-ghost{background:#eaffd2;width:100%;transition:width .5s linear}",
      ".hedbar .hb-fill{background:linear-gradient(#c8ff7a,#5cb82a 60%,#3d8a18);width:100%;transition:width .2s ease-out;box-shadow:inset 0 1px 0 #ecffd6}",
      ".hedbar .hb-hp{margin-top:6px;text-align:right;color:#b9d8a8;font-size:11px}",
      ".hedbar.pulse{animation:hbPulse .6s ease-out}",
      "@keyframes hbPulse{0%{filter:brightness(2.2)}100%{filter:none}}"
    ].join("");
    document.head.appendChild(s);
  }

  // The bottom-most bar that still has HP, or -1 when every bar is empty.
  function active() {
    for (var i = bars.length - 1; i >= 0; i--) if (bars[i] > 0) return i;
    return -1;
  }

  function render() {
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], w = (bars[i] / cfg.hpPerSegment * 100) + "%";
      if (r.fill.style.width !== w) {
        // the ghost keeps the old width for a moment, then drops to the new one
        var old = r.fill.style.width || "100%";
        r.ghost.style.transition = "none"; r.ghost.style.width = old;
        void r.ghost.offsetWidth;
        r.ghost.style.transition = "";
        r.ghost.style.width = w;
        r.fill.style.width = w;
      }
    }
    var total = bars.reduce(function (a, b) { return a + b; }, 0), max = cfg.hpPerSegment * cfg.segments;
    var left = bars.filter(function (b) { return b > 0; }).length;
    hpEl.textContent = "HP " + total + " / " + max;
    phaseEl.textContent = "PHASE " + Math.min(cfg.segments - left + 1, cfg.segments) + " / " + cfg.segments;
  }

  function pulse() {
    root.classList.remove("pulse"); void root.offsetWidth; root.classList.add("pulse");
  }

  function init(wrap, opts) {
    destroy();
    style();
    cfg = Object.assign({ name: "THE HEDRON", segments: 4, hpPerSegment: 100, onPhase: function () {}, onDefeat: function () {} }, opts || {});
    bars = []; for (var i = 0; i < cfg.segments; i++) bars.push(cfg.hpPerSegment);
    root = document.createElement("div");
    root.className = "hedbar"; root.hidden = true;
    root.innerHTML = '<div class="hb-head"><span class="hb-name"></span><span class="hb-phase"></span></div>' +
      '<div class="hb-stack"></div><div class="hb-hp"></div>';
    nameEl = root.querySelector(".hb-name"); phaseEl = root.querySelector(".hb-phase");
    hpEl = root.querySelector(".hb-hp"); nameEl.textContent = cfg.name;
    var stack = root.querySelector(".hb-stack");
    rows = [];
    for (i = 0; i < cfg.segments; i++) {
      var row = document.createElement("div"); row.className = "hb-row";
      row.innerHTML = '<div class="hb-ghost"></div><div class="hb-fill"></div>';
      stack.appendChild(row);
      rows.push({ ghost: row.querySelector(".hb-ghost"), fill: row.querySelector(".hb-fill") });
    }
    wrap.appendChild(root);
    render();
  }

  function show() { if (root) root.hidden = false; }

  // Move the bar out of the sunrise into the page, so it stays up after the sunrise clears.
  function reveal(parent) {
    if (!root || !parent) return;
    style();
    parent.appendChild(root);
    root.style.zIndex = "4500";
    root.hidden = false;
    pulse();
  }
  function hide() { if (root) root.hidden = true; }

  // Take damage off the active bar; overflow carries into the next one.
  function damage(amount) {
    if (!cfg || !(amount > 0)) return;
    var left = amount;
    while (left > 0) {
      var a = active();
      if (a < 0) return;
      var take = Math.min(bars[a], left);
      bars[a] -= take; left -= take;
      if (bars[a] <= 0) {
        render();
        pulse();
        if (active() >= 0) cfg.onPhase(cfg.segments - bars.filter(function (b) { return b > 0; }).length + 1);
        else { cfg.onDefeat(); return; }
      }
    }
    render();
  }

  function destroy() {
    if (root && root.parentNode) root.parentNode.removeChild(root);
    root = null; cfg = null; bars = []; rows = [];
  }

  var api = { init: init, show: show, hide: hide, reveal: reveal, damage: damage, destroy: destroy, phase: function () { return cfg ? cfg.segments - bars.filter(function (b) { return b > 0; }).length + 1 : 0; } };
  if (typeof window !== "undefined") window.HedronBar = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
