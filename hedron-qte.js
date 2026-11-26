/* Hedron boss fight: quick time events. Once the bar is on the page, the hedron throws prompts one at a time.
   Each prompt is either a key (an arrow) or a shape to draw (a caret, a line, a square or a triangle). Hit it in
   time and the game's onHit runs; miss it and onMiss runs. The window shrinks with each phase of the bar.
   Shape prompts use the spell recogniser from sunrise-spells.js. */
(function () {
  "use strict";

  var SHAPES = [
    { shape: "caret", label: "Draw a caret ^" },
    { shape: "line-h", label: "Draw a line —" },
    { shape: "square", label: "Draw a square" },
    { shape: "triangle", label: "Draw a triangle" }
  ];
  var KEYS = [
    { key: "ArrowLeft", label: "Press ←" },
    { key: "ArrowRight", label: "Press →" },
    { key: "ArrowUp", label: "Press ↑" },
    { key: "ArrowDown", label: "Press ↓" }
  ];
  var GAP_MS = 1100;   // a breath between prompts

  var root = null, promptEl = null, timerEl = null, canvas = null, ctx = null, styled = false;
  var game = null, running = false, current = null, timeout = 0, gap = 0, stroke = [], drawing = false;
  var shakeEl = null;

  function style() {
    if (styled) return;
    styled = true;
    var s = document.createElement("style");
    s.textContent = [
      ".hqte{position:fixed;inset:0;z-index:4600;pointer-events:none;font:16px/1.2 'MGPixel','MS Sans Serif',sans-serif;color:#eaf7e0;text-shadow:0 1px 0 #0a1a06}",
      ".hqte[hidden]{display:none}",
      ".hqte .hq-prompt{position:absolute;left:50%;top:22%;transform:translateX(-50%);font-size:clamp(20px,3vw,34px);letter-spacing:.08em;color:#c9ff9a;white-space:nowrap}",
      ".hqte .hq-timer{position:absolute;left:50%;top:calc(22% + 52px);transform:translateX(-50%);width:min(360px,70vw);height:8px;background:rgba(10,24,8,.6);border:1px solid #d8f5b0}",
      ".hqte .hq-timer i{display:block;height:100%;width:100%;background:linear-gradient(#c8ff7a,#5cb82a);transition:width linear}",
      ".hqte canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}",
      ".hqte.draw canvas{pointer-events:auto;cursor:crosshair}"
    ].join("");
    document.head.appendChild(s);
  }

  function build() {
    if (root) return;
    style();
    root = document.createElement("div");
    root.className = "hqte"; root.hidden = true;
    root.innerHTML = '<div class="hq-prompt"></div><div class="hq-timer"><i></i></div>';
    promptEl = root.querySelector(".hq-prompt"); timerEl = root.querySelector(".hq-timer i");
    canvas = document.createElement("canvas");
    root.appendChild(canvas);
    ctx = canvas.getContext("2d");
    document.body.appendChild(root);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    shakeEl = document.body;
  }

  function resize() {
    if (!canvas) return;
    canvas.width = window.innerWidth; canvas.height = window.innerHeight;
  }

  // The window for a prompt shrinks as the boss goes through its phases.
  function windowMs(phase) { return [2600, 2100, 1700, 1300][Math.min(Math.max(phase, 1), 4) - 1]; }

  function nextPrompt() {
    if (!running) return;
    var phase = game.phase ? game.phase() : 1;
    var ms = windowMs(phase);
    var useKey = Math.random() < 0.4;
    current = useKey
      ? { type: "key", key: KEYS[Math.floor(Math.random() * KEYS.length)] }
      : { type: "draw", shape: SHAPES[Math.floor(Math.random() * SHAPES.length)] };
    promptEl.textContent = current.type === "key" ? current.key.label : current.shape.label;
    root.classList.toggle("draw", current.type === "draw");
    stroke = []; drawing = false;
    root.hidden = false;
    timerEl.style.transition = "none"; timerEl.style.width = "100%";
    void timerEl.offsetWidth;
    timerEl.style.transition = "width " + ms + "ms linear"; timerEl.style.width = "0%";
    clearTimeout(timeout);
    timeout = setTimeout(function () { resolve(false); }, ms);
  }

  function resolve(hit) {
    if (!current) return;
    clearTimeout(timeout);
    current = null; stroke = []; drawing = false;
    root.classList.remove("draw");
    if (hit) { game.onHit && game.onHit(); }
    else { game.onMiss && game.onMiss(); shake(); }
    promptEl.textContent = hit ? "HIT" : "MISS";
    gap = setTimeout(function () { if (running) nextPrompt(); }, GAP_MS);
  }

  function shake() {
    if (!shakeEl) return;
    shakeEl.animate([
      { transform: "translate(0,0)" }, { transform: "translate(-8px,4px)" },
      { transform: "translate(7px,-5px)" }, { transform: "translate(0,0)" }
    ], { duration: 320, easing: "linear" });
  }

  function onKey(e) {
    if (!running || !current || current.type !== "key") return;
    if (e.key === current.key.key) { e.preventDefault(); resolve(true); }
  }

  function onDown(e) {
    if (!running || !current || current.type !== "draw") return;
    drawing = true; stroke = [[e.clientX, e.clientY]];
    canvas.setPointerCapture(e.pointerId);
  }
  function onMove(e) {
    if (!drawing) return;
    stroke.push([e.clientX, e.clientY]);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#c9ff9a"; ctx.lineWidth = 4; ctx.lineJoin = "round";
    ctx.beginPath(); stroke.forEach(function (p, k) { if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.stroke();
  }
  function onUp() {
    if (!drawing) return;
    drawing = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var hit = window.SunriseSpells && window.SunriseSpells.recognise(stroke);
    if (current && hit && hit.shape === current.shape.shape) resolve(true);
  }

  function start(g) {
    build(); resize();
    window.addEventListener("resize", resize);
    game = g || {};
    running = true;
    gap = setTimeout(nextPrompt, 600);
  }

  function stop() {
    running = false; current = null;
    clearTimeout(timeout); clearTimeout(gap);
    if (root) root.hidden = true;
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    window.removeEventListener("resize", resize);
  }

  var api = { start: start, stop: stop };
  if (typeof window !== "undefined") window.HedronQTE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
