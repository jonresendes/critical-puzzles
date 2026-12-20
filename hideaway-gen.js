/* Hideaway puzzle maker. A board is an N x N grid cut into N coloured regions, with one hidden animal in
   every row, every column and every colour, and no two animals touching (corners included).
   make() deals a fresh board with exactly one answer that can be reached by reasoning alone, and rates how
   much reasoning it takes. steps() walks the same reasoning, which the game uses for hints. */
(function (root) {
'use strict';

function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(a, r) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

/* A random answer: one per row and column, no two in neighbouring rows a column or less apart. */
function answer(N, r) {
  var cols = [], used = [];
  function go(row) { if (row === N) return true; var order = shuffle(Array.from({ length: N }, function (_, i) { return i; }), r);
    for (var k = 0; k < N; k++) { var c = order[k]; if (used[c] || (row && Math.abs(c - cols[row - 1]) < 2)) continue; used[c] = 1; cols[row] = c; if (go(row + 1)) return true; used[c] = 0; } return false; }
  return go(0) ? cols.slice() : null;
}

/* Grow N regions outward from the answer cells, one random border cell at a time. */
function grow(N, cols, r) {
  var reg = new Int8Array(N * N).fill(-1), front = [];
  function push(i) { var x = i % N, y = (i / N) | 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var nx = x + d[0], ny = y + d[1]; if (nx >= 0 && ny >= 0 && nx < N && ny < N && reg[ny * N + nx] < 0) front.push([ny * N + nx, reg[i]]); }); }
  for (var y = 0; y < N; y++) { reg[y * N + cols[y]] = y; }
  for (y = 0; y < N; y++) push(y * N + cols[y]);
  while (front.length) { var k = Math.floor(r() * front.length), f = front[k]; front[k] = front[front.length - 1]; front.pop(); if (reg[f[0]] >= 0) continue; reg[f[0]] = f[1]; push(f[0]); }
  return reg;
}

/* Every answer the colours allow, stopping at `cap`. */
function solutions(N, reg, cap, out) {
  var cols = [], usedC = new Uint8Array(N), usedR = new Uint8Array(N), n = 0;
  function go(row) { if (row === N) { n++; if (out && out.length < cap) out.push(cols.slice()); return n >= cap; }
    for (var c = 0; c < N; c++) { var g = reg[row * N + c]; if (usedC[c] || usedR[g] || (row && Math.abs(c - cols[row - 1]) < 2)) continue;
      usedC[c] = usedR[g] = 1; cols[row] = c; if (go(row + 1)) return true; usedC[c] = usedR[g] = 0; } return false; }
  go(0); return n;
}

function connected(N, reg, g, without) { // is region g still one piece if cell `without` leaves it?
  var cells = []; for (var i = 0; i < N * N; i++) if (reg[i] === g && i !== without) cells.push(i);
  if (!cells.length) return false; var seen = {}, st = [cells[0]]; seen[cells[0]] = 1; var cnt = 1;
  while (st.length) { var c = st.pop(), x = c % N, y = (c / N) | 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var nx = x + d[0], ny = y + d[1], j = ny * N + nx;
    if (nx >= 0 && ny >= 0 && nx < N && ny < N && j !== without && reg[j] === g && !seen[j]) { seen[j] = 1; cnt++; st.push(j); } }); }
  return cnt === cells.length;
}

/* ---------- Reasoning ----------
   A state holds which cells could still hide an animal (cand) and which are known (put).
   Each kind of step has a level: 1 = a row, column or colour has one place left; 2 = a colour sits inside
   one row or column (or a row inside one colour), so the rest of that line is empty; 3 = an animal here
   would leave some row, column or colour with nowhere to go; 4 = two or three colours share the same two or
   three lines between them. */
function units(N, reg) {
  var u = [];
  for (var y = 0; y < N; y++) { var row = []; for (var x = 0; x < N; x++) row.push(y * N + x); u.push({ kind: 'row', i: y, cells: row }); }
  for (x = 0; x < N; x++) { var col = []; for (y = 0; y < N; y++) col.push(y * N + x); u.push({ kind: 'col', i: x, cells: col }); }
  for (var g = 0; g < N; g++) { var cs = []; for (var i = 0; i < N * N; i++) if (reg[i] === g) cs.push(i); u.push({ kind: 'reg', i: g, cells: cs }); }
  return u;
}
function blocked(N, reg, c) { // every cell an animal at c rules out
  var x = c % N, y = (c / N) | 0, out = [];
  for (var i = 0; i < N * N; i++) { if (i === c) continue; var ix = i % N, iy = (i / N) | 0;
    if (ix === x || iy === y || reg[i] === reg[c] || (Math.abs(ix - x) <= 1 && Math.abs(iy - y) <= 1)) out.push(i); }
  return out;
}
function newState(N) { return { cand: new Uint8Array(N * N).fill(1), put: new Uint8Array(N * N), n: 0 }; }
function place(N, reg, s, c) { s.put[c] = 1; s.cand[c] = 0; s.n++; blocked(N, reg, c).forEach(function (i) { s.cand[i] = 0; }); }
function unitDone(s, u) { for (var k = 0; k < u.cells.length; k++) if (s.put[u.cells[k]]) return true; return false; }
function cands(s, u) { return u.cells.filter(function (i) { return s.cand[i]; }); }

/* The next thing that can be worked out, or null. {level, place: cell} or {level, clear: [cells], why: {...}} */
function nextStep(N, reg, s, U) {
  var k, u, c;
  for (k = 0; k < U.length; k++) { u = U[k]; if (unitDone(s, u)) continue; c = cands(s, u); if (c.length === 0) return { dead: true, unit: u };
    if (c.length === 1) return { level: 1, place: c[0], unit: u }; }
  // level 2: a colour inside one line, or a line inside one colour
  for (k = 0; k < U.length; k++) { u = U[k]; if (unitDone(s, u)) continue; c = cands(s, u);
    var kinds = u.kind === 'reg' ? ['row', 'col'] : ['reg'];
    for (var q = 0; q < kinds.length; q++) { var key = kinds[q], v = lineOf(N, reg, c[0], key);
      if (!c.every(function (i) { return lineOf(N, reg, i, key) === v; })) continue;
      var other = U.filter(function (w) { return w.kind === key && w.i === v; })[0];
      var clear = cands(s, other).filter(function (i) { return c.indexOf(i) < 0; });
      if (clear.length) return { level: 2, clear: clear, unit: u, into: other }; } }
  // level 3: a cell that would empty some unit
  for (c = 0; c < N * N; c++) { if (!s.cand[c]) continue; var b = blocked(N, reg, c), bset = {}; b.forEach(function (i) { bset[i] = 1; });
    for (k = 0; k < U.length; k++) { u = U[k]; if (unitDone(s, u) || u.cells.indexOf(c) >= 0) continue; var left = cands(s, u);
      if (left.length && left.every(function (i) { return bset[i]; })) return { level: 3, clear: [c], unit: u }; } }
  // level 4: k colours inside k lines (or k lines inside k colours), k = 2 or 3
  var open = function (kind) { return U.filter(function (w) { return w.kind === kind && !unitDone(s, w); }); };
  var pairs = [['reg', 'row'], ['reg', 'col'], ['row', 'reg'], ['col', 'reg']];
  for (var p = 0; p < pairs.length; p++) { var A = open(pairs[p][0]), key2 = pairs[p][1];
    for (var size = 2; size <= 3; size++) { var res = combos(A, size, function (set) {
        var lines = {}; set.forEach(function (w) { cands(s, w).forEach(function (i) { lines[lineOf(N, reg, i, key2)] = 1; }); });
        var ls = Object.keys(lines); if (ls.length !== size) return null;
        var inSet = {}; set.forEach(function (w) { w.cells.forEach(function (i) { inSet[i] = 1; }); });
        var clear = []; ls.forEach(function (l) { U.filter(function (w) { return w.kind === key2 && w.i === +l; })[0].cells.forEach(function (i) { if (s.cand[i] && !inSet[i]) clear.push(i); }); });
        return clear.length ? { level: 4, clear: clear, set: set, lines: ls.map(Number), lineKind: key2 } : null; });
      if (res) return res; } }
  return null;
}
function lineOf(N, reg, i, key) { return key === 'row' ? (i / N) | 0 : key === 'col' ? i % N : reg[i]; }
function combos(arr, k, fn) { var pick = []; function go(start) { if (pick.length === k) return fn(pick.slice()); for (var i = start; i < arr.length; i++) { pick.push(arr[i]); var r = go(i + 1); pick.pop(); if (r) return r; } return null; } return go(0); }
function apply(N, reg, s, st) { if (st.place !== undefined) place(N, reg, s, st.place); else st.clear.forEach(function (i) { s.cand[i] = 0; }); }

/* How hard a board is: the highest level of step needed, and how many steps of level 2 and up. 0 = stuck. */
function rate(N, reg) {
  var s = newState(N), U = units(N, reg), hi = 0, hard = 0, guard = 0;
  while (s.n < N && guard++ < 500) { var st = nextStep(N, reg, s, U); if (!st || st.dead) return { level: 0, hard: hard }; hi = Math.max(hi, st.level); if (st.level >= 2) hard++; apply(N, reg, s, st); }
  return { level: s.n === N ? hi : 0, hard: hard };
}

/* One board with exactly one answer. Regions are nudged one cell at a time until the colours allow only one answer. */
function oneBoard(N, r) {
  for (var tries = 0; tries < 40; tries++) {
    var cols = answer(N, r); if (!cols) continue; var reg = grow(N, cols, r), seeds = {};
    for (var y = 0; y < N; y++) seeds[y * N + cols[y]] = 1;
    for (var step = 0; step < 90; step++) {
      var alts = []; var n = solutions(N, reg, 2, alts);
      if (n === 1) return { N: N, reg: reg, cols: cols };
      var alt = alts[0].join() === cols.join() ? alts[1] : alts[0], moved = false;
      var cells = shuffle(alt.map(function (c, yy) { return yy * N + c; }).filter(function (i) { return !seeds[i]; }), r);
      for (var k = 0; k < cells.length && !moved; k++) { var c = cells[k], x = c % N, yy = (c / N) | 0, g = reg[c];
        var opts = shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]].map(function (d) { var nx = x + d[0], ny = yy + d[1]; return nx >= 0 && ny >= 0 && nx < N && ny < N ? reg[ny * N + nx] : -1; })
          .filter(function (h) { return h >= 0 && h !== g; }), r);
        if (opts.length && connected(N, reg, g, c)) { reg[c] = opts[0]; moved = true; } }
      if (!moved) break;
    }
  }
  return null;
}

/* A board for the given size, aiming for a reasoning level between lo and hi (1 to 4). */
function make(N, lo, hi, seed, budgetMs) {
  var r = rng(seed === undefined ? (Math.random() * 4294967296) >>> 0 : seed), best = null, bestGap = 99, t0 = Date.now(), budget = budgetMs || 350;
  for (var i = 0; i < 400; i++) {
    var b = oneBoard(N, r); if (!b) continue; var rt = rate(N, b.reg); if (!rt.level) continue;
    b.level = rt.level; b.hard = rt.hard;
    var gap = rt.level < lo ? lo - rt.level : rt.level > hi ? rt.level - hi : 0;
    if (gap < bestGap || (gap === bestGap && gap === 0 && rt.hard > best.hard)) { best = b; bestGap = gap; }
    if (gap === 0 && (rt.level < hi || rt.hard >= 2)) break;
    if (Date.now() - t0 > budget && best) break;
  }
  return best;
}

var api = { make: make, rate: rate, solutions: solutions, units: units, blocked: blocked, newState: newState, place: place, nextStep: nextStep, apply: apply, cands: cands, unitDone: unitDone, rng: rng };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HideawayGen = api;
})(this);
