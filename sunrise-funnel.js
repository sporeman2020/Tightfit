/* Sunrise funnel: the walk's arena. The lattice floor is flat in the middle, then curls up all the way round
   (a 360-degree funnel), and towers stand on it in rings, taller toward the rim. The figure's height follows the
   curve (SunriseFunnel.floorY), so walking and orbiting climb the funnel.
   Built once with the scene's THREE and lattice texture; shown or hidden with setVisible. */
(function () {
  "use strict";

  var R_FLAT = 230;     // the flat middle, radius
  var R_OUT = 480;      // the rim, radius
  var WALL_H = 120;     // height of the rim above the middle
  var RINGS = 60, SEG = 180;
  var TOWER_RINGS = [150, 185, 215, 290, 350, 410];   // inner rings stand on the flat middle, so you can hop round them
  var TOWERS_PER_RING = 56;
  var PAL = [0xece5e8, 0xdcd6e8, 0xc4cce2, 0xe6d6dc, 0xbab5cb, 0xaac1da, 0xf2eeec];

  var cx = 0, cz = 0, group = null, towers = [], pieces = [], towerPts = [];

  // The tower base nearest to (x, z), or null if there are none.
  function nearestTower(x, z) {
    var best = null, bd = Infinity;
    towerPts.forEach(function (p) { var d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } });
    return best;
  }

  // Height of the funnel floor at distance r from its centre.
  function floorY(r) {
    if (r <= R_FLAT) return 0;
    var t = Math.min(1, (r - R_FLAT) / (R_OUT - R_FLAT));
    return WALL_H * t * t;
  }

  function rnd(seed) {
    var s = seed;
    return function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  }

  // Build the funnel at (x, z). Returns the group; the caller adds nothing else.
  function build(THREE, sc, tex, x, z) {
    cx = x; cz = z;
    group = new THREE.Group();
    group.visible = false;

    // the curved lattice floor: rings out from the centre, each ring a loop of SEG points
    var pos = [], uv = [], idx = [];
    for (var i = 0; i <= RINGS; i++) {
      var r = R_OUT * i / RINGS, y = floorY(r);
      for (var j = 0; j <= SEG; j++) {
        var a = j / SEG * Math.PI * 2, px = cx + r * Math.cos(a), pz = cz + r * Math.sin(a);
        pos.push(px, y, pz);
        uv.push(px / 4, pz / 4);
      }
    }
    for (i = 0; i < RINGS; i++) for (j = 0; j < SEG; j++) {
      var q0 = i * (SEG + 1) + j, q1 = q0 + SEG + 1;
      idx.push(q0, q1, q0 + 1, q0 + 1, q1, q1 + 1);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    var mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    var floor = new THREE.Mesh(geo, mat);
    floor.frustumCulled = false;
    group.add(floor);
    pieces.push(floor);

    // towers in rings all the way round, on the flat middle and up the curve; taller toward the rim
    var rand = rnd(11);
    var geoB = new THREE.BoxGeometry(1, 1, 1); geoB.translate(0, 0.5, 0);
    var recs = [];
    TOWER_RINGS.forEach(function (rr) {
      for (var k = 0; k < TOWERS_PER_RING; k++) {
        var ang = (k + rand() * 0.6) / TOWERS_PER_RING * Math.PI * 2 + rr * 0.01;
        var px2 = cx + rr * Math.cos(ang), pz2 = cz + rr * Math.sin(ang);
        var t = (rr - TOWER_RINGS[0]) / (TOWER_RINGS[TOWER_RINGS.length - 1] - TOWER_RINGS[0]);
        var h = (14 + rand() * 18 + t * 46) * (0.7 + 0.5 * rand());
        recs.push({ x: px2, y: floorY(rr), z: pz2, w: 12 + rand() * 8, h: h, c: Math.floor(rand() * PAL.length) });
        towerPts.push({ x: px2, z: pz2 });
      }
    });
    var dummy = new THREE.Object3D();
    PAL.forEach(function (c, ci) {
      var list = recs.filter(function (rec) { return rec.c === ci; });
      var mat2 = new THREE.MeshLambertMaterial({ color: c, fog: false });
      var im = new THREE.InstancedMesh(geoB, mat2, list.length);
      im.frustumCulled = false;
      list.forEach(function (rec, n) {
        dummy.position.set(rec.x, rec.y, rec.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(rec.w, rec.h, rec.w);
        dummy.updateMatrix();
        im.setMatrixAt(n, dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      group.add(im);
      towers.push(im);
    });

    sc.add(group);
    return group;
  }

  function setVisible(v) { if (group) group.visible = !!v; }

  var api = { build: build, setVisible: setVisible, floorY: floorY, nearestTower: nearestTower, centre: function () { return { x: cx, z: cz }; } };
  if (typeof window !== "undefined") window.SunriseFunnel = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
