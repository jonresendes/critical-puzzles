/* Hideaway. Animals hide under the tiles of a coloured grid: exactly one in every row, every column and
   every colour, and no two touching, not even at a corner. Tap a tile to mark it; double-tap to guess an animal beneath it. A wrong guess costs a
   life. A run is twelve dens that grow and get harder, with challenges mixed in; lose every life and it is over.
   Boards come from hideaway-gen.js, fresh every time, each with one answer reachable by reasoning alone. */
(function () {
'use strict';
var GEN = window.HideawayGen, T3 = window.THREE, kit;
var LEVELS = 12;

/* ---------- Tiers ---------- */
var TIERS = {
  E: { name: 'Easy', lives: 5, max: 6, startN: 5, chFrom: 5, hint: 60, mult: 1, auto: true,
       logic: function (l) { return l <= 4 ? [1, 2] : l <= 8 ? [2, 3] : [3, 3]; } },
  M: { name: 'Medium', lives: 3, max: 5, startN: 6, chFrom: 3, hint: 120, mult: 1.5, auto: true,
       logic: function (l) { return l <= 3 ? [2, 2] : l <= 8 ? [2, 3] : [3, 4]; } },
  H: { name: 'Hard', lives: 3, max: 4, startN: 7, chFrom: 2, hint: 250, mult: 2, auto: false,
       logic: function (l) { return l <= 4 ? [3, 3] : l <= 9 ? [3, 4] : [4, 4]; } },
  X: { name: 'Endless 10×10', endless: true, lives: 3, max: 5, startN: 10, chFrom: 1, hint: 150, mult: 1.5, auto: true,
       logic: function () { return [2, 3]; } }
};
function endless() { return !!tier().endless; }
var hi = (function () { try { return JSON.parse(localStorage.getItem('cp-hideaway-hi')) || {}; } catch (e) { return {}; } })();
Object.keys(TIERS).forEach(function (k) { var t = TIERS[k];
  Object.defineProperty(t, 'blurb', { get: function () { if (t.endless) return 'A new 10×10 board every round, all the same difficulty, for as long as your ' + t.lives + ' lives last. A board with no mistakes earns a life back.' +
      (hi[k] ? ' Highest score: ' + hi[k] + (hi.Xn ? ', most boards: ' + hi.Xn : '') + '.' : ''); var a = t.startN, b = Math.min(10, t.startN + 3);
    return LEVELS + ' dens from ' + a + '×' + a + ' to ' + b + '×' + b + '. ' + t.lives + ' lives' + (k === 'H' ? ', no automatic crosses' : '') + '. Challenges from den ' + t.chFrom + '.' +
      (hi[k] ? ' Highest score: ' + hi[k] + '.' : ''); } }); });

var CHALLENGES = {
  fog:    { name: 'Fog', icon: '🌫️', text: 'Some tiles hide their colour. Tap Lantern, then a grey tile, to see it (40 points). Finding an animal next to fog clears it.' },
  clock:  { name: 'Countdown', icon: '⏳', text: 'Beat the clock. If it runs out you lose a life and get 30 more seconds.' },
  night:  { name: 'Night', icon: '🌙', text: 'Only tiles near your lamp show their colour. Touch the board to move the lamp. The dark lines between colours still show.' },
  double: { name: 'High stakes', icon: '🎲', text: 'A wrong guess costs two lives, but every point in this den counts double.' },
  bare:   { name: 'Bare paws', icon: '🐾', text: 'No automatic crosses when you find an animal. Cross out tiles yourself.' }
};

var ANIMALS = {
  wild: ['🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐺', '🦝', '🦔', '🦉', '🐸', '🐵', '🦌', '🦡', '🦦', '🐗'],
  farm: ['🐱', '🐶', '🐰', '🐮', '🐷', '🐔', '🐴', '🐑', '🐐', '🦆', '🐹', '🐭', '🦃', '🐓', '🐕', '🐈'],
  sea:  ['🐙', '🐠', '🐬', '🐳', '🦀', '🐡', '🦈', '🐢', '🦭', '🐧', '🦑', '🦞', '🐚', '🦐', '🐋', '🪼']
};
ANIMALS.mix = ANIMALS.wild.concat(ANIMALS.farm, ANIMALS.sea);
var COLORS = [0x9c6b48, 0xf0d36b, 0x5a6fa8, 0x4fb0a6, 0xf5a9c6, 0xe8962f, 0xc06aa8, 0x8fcf6e, 0xd9574a, 0x7cc4ea];
var FOG = 0xb4b1c2;

/* ---------- State ---------- */
var run, lv, tiles = [], meshes = [], board, borders, undo = [], lantern = false, pulse = null, busy = 0, lamp = { x: 0, z: 0 };
var CELL = { EMPTY: 0, MARK: 1, WRONG: 2, FOUND: 3, AUTO: 4 };

function tier() { return TIERS[kit.setup.tier]; }
function autoOn() { return tier().auto && kit.setup.auto === 'on' && !(lv && lv.ch.bare); }
function mult() { return tier().mult * (lv && lv.ch.double ? 2 : 1); }
function hearts() { return run.lives > 0 ? new Array(run.lives + 1).join('♥') : '0'; }
function stats() { kit.stat('level', endless() ? run.level : run.level + '/' + LEVELS); kit.stat('score', run.score); kit.stat('lives', hearts());
  kit.stat('time', !lv || lv.demo ? '0:00' : lv.ch.clock ? kit.clock(lv.timeLeft) : kit.clock(lv.secs)); var u = kit.button('undo'); if (u) u.disabled = !undo.length; }
function addScore(n) { run.score = Math.max(0, run.score + Math.round(n)); stats(); }

/* ---------- Your own pictures ----------
   Up to ten pictures can hide under the tiles instead of animals. Each is cropped to a square, shrunk to 256 px
   and kept on the device. In a game an entry of the animal list is either an emoji or 'pic:<n>'. */
var MAX_PICS = 10, pics = (function () { try { return JSON.parse(localStorage.getItem('cp-hideaway-pics')) || []; } catch (e) { return []; } })();
function isPic(a) { return typeof a === 'string' && a.indexOf('pic:') === 0; }
function picURL(a) { return pics[+a.slice(4)] || ''; }
function savePics() { try { localStorage.setItem('cp-hideaway-pics', JSON.stringify(pics)); return true; } catch (e) { return false; } }
function zoo(n) { // n different things to hide: your pictures first (in random order), topped up with wild animals
  if (kit.setup.zoo !== 'mine') return kit.shuffle(ANIMALS[kit.setup.zoo].slice()).slice(0, n);
  var mine = kit.shuffle(pics.map(function (_, i) { return 'pic:' + i; })).slice(0, n);
  return mine.concat(kit.shuffle(ANIMALS.wild.slice()).slice(0, n - mine.length));
}
function nameOf(a) { return isPic(a) ? '📷' : a; }

/* ---------- Textures ---------- */
var texCache = {};
function tokenTex(a) { return isPic(a) ? picTex(a) : emojiTex(a); }
function picTex(a) { var key = a + ':' + picURL(a).length; if (texCache[key]) return texCache[key];
  var c = document.createElement('canvas'); c.width = c.height = 256; var t = new T3.CanvasTexture(c); t.encoding = T3.sRGBEncoding; texCache[key] = t;
  var img = new Image(); img.onload = function () { var x = c.getContext('2d'), r = 104;
    x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 14; x.shadowOffsetY = 5; x.fillStyle = '#fff'; x.beginPath(); x.arc(128, 124, r + 10, 0, 7); x.fill(); x.restore();
    x.save(); x.beginPath(); x.arc(128, 124, r, 0, 7); x.clip(); x.drawImage(img, 128 - r, 124 - r, r * 2, r * 2); x.restore(); t.needsUpdate = true; };
  img.src = picURL(a); return t; }
function emojiTex(e) { if (texCache[e]) return texCache[e];
  return (texCache[e] = kit.canvasTex(128, function (x, s) { x.clearRect(0, 0, s, s); x.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = 'rgba(0,0,0,0.45)'; x.shadowBlur = 8; x.shadowOffsetY = 3; x.fillText(e, s / 2, s / 2 + 6); })); }
function crossTex(col) { var k = 'x' + col; if (texCache[k]) return texCache[k];
  return (texCache[k] = kit.canvasTex(128, function (x, s) { x.clearRect(0, 0, s, s); x.lineCap = 'round';
    [['rgba(0,0,0,0.35)', 30], [col, 20]].forEach(function (p) { x.strokeStyle = p[0]; x.lineWidth = p[1]; x.beginPath(); x.moveTo(34, 34); x.lineTo(94, 94); x.moveTo(94, 34); x.lineTo(34, 94); x.stroke(); }); })); }
function fogTex() { if (texCache.fog) return texCache.fog; var r = kit.rng(9);
  return (texCache.fog = kit.canvasTex(128, function (x, s) { x.fillStyle = '#bdbac6'; x.fillRect(0, 0, s, s);
    for (var i = 0; i < 40; i++) { var g = x.createRadialGradient(0, 0, 0, 0, 0, 1); x.save(); x.translate(r() * s, r() * s); x.scale(14 + r() * 26, 10 + r() * 18);
      g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore(); } })); }

/* ---------- Building a den ---------- */
function unit(N) { return Math.min(1.15, 9.2 / N); }
function cellPos(N, i) { var U = unit(N); return [(i % N + 0.5 - N / 2) * U, (((i / N) | 0) + 0.5 - N / 2) * U]; }
var TILE_Y = 0.24, TILE_H = 0.26;

function build(b, opts) {
  var N = b.N, U = unit(N), S = N * U, mat = kit.setup.mat;
  if (board) { kit.root.remove(board); kit.clear(board); }
  board = new T3.Group(); kit.root.add(board); tiles = []; meshes = []; undo = []; pulse = null;
  var frameMat = kit.mat(mat === 'wood' ? 'stone' : 'wood', mat === 'wood' ? 0x77706a : 0x5a3d28);
  board.add(kit.mesh(kit.roundBox(S + 0.7, TILE_Y, S + 0.7, 0.12), frameMat));
  var floor = kit.mesh(new T3.PlaneGeometry(S + 0.1, S + 0.1).rotateX(-Math.PI / 2), new T3.MeshStandardMaterial({ color: 0x17141f, roughness: 0.9 }), false); floor.position.y = TILE_Y + 0.002; board.add(floor);
  var tileGeo = kit.roundBox(U - 0.07, TILE_H, U - 0.07, Math.min(0.1, U * 0.12)), xGeo = new T3.PlaneGeometry(U * 0.62, U * 0.62).rotateX(-Math.PI / 2);
  var white = new T3.MeshBasicMaterial({ map: crossTex('#ffffff'), transparent: true, depthWrite: false, opacity: 0.92 });
  var auto = new T3.MeshBasicMaterial({ map: crossTex('#ffffff'), transparent: true, depthWrite: false, opacity: 0.6 });
  var orange = new T3.MeshBasicMaterial({ map: crossTex('#ff6a2a'), transparent: true, depthWrite: false });
  for (var i = 0; i < N * N; i++) {
    var p = cellPos(N, i), g = b.reg[i], m = kit.mesh(tileGeo, kit.mat(mat, lv.colors[g], { shade: 0.97 + ((i * 7) % 5) / 60 }));
    var grp = new T3.Group(); grp.position.set(p[0], TILE_Y, p[1]); grp.add(m); board.add(grp);
    m.userData.cell = i; meshes.push(m);
    var top = TILE_H + 0.006, xm = new T3.Mesh(xGeo, white), am = new T3.Mesh(xGeo, auto), wm = new T3.Mesh(xGeo, orange);
    [xm, am, wm].forEach(function (q) { q.position.y = top; q.visible = false; q.renderOrder = 2; grp.add(q); });
    tiles.push({ g: grp, m: m, x: xm, a: am, w: wm, base: m.material.color.clone(), light: 1, sprite: null });
  }
  borders = new T3.Group(); board.add(borders); drawBorders();
  kit.setHome({ dist: 2.3 * S }); // step back as the grid grows, so every size fits the screen
  lamp.x = 0; lamp.z = 0; paintAll();
}
/* Dark lines between colours, so shapes read in any light. Lines touching fog are left out. */
function drawBorders() {
  kit.clear(borders); var N = lv.N, U = unit(N), reg = lv.reg, h = TILE_H + 0.03, mat = new T3.MeshStandardMaterial({ color: 0x120f19, roughness: 0.8 });
  var gx = new T3.BoxGeometry(0.075, h, U + 0.02), gz = new T3.BoxGeometry(U + 0.02, h, 0.075);
  for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) { var i = y * N + x;
    if (x + 1 < N && reg[i] !== reg[i + 1] && !lv.fog[i] && !lv.fog[i + 1]) { var m = new T3.Mesh(gx, mat); m.position.set((x + 1 - N / 2) * U, TILE_Y + h / 2, (y + 0.5 - N / 2) * U); borders.add(m); }
    if (y + 1 < N && reg[i] !== reg[i + N] && !lv.fog[i] && !lv.fog[i + N]) { var n = new T3.Mesh(gz, mat); n.position.set((x + 0.5 - N / 2) * U, TILE_Y + h / 2, (y + 1 - N / 2) * U); borders.add(n); } }
}
function paint(i) { var t = tiles[i], s = lv.state[i];
  t.x.visible = s === CELL.MARK; t.a.visible = s === CELL.AUTO; t.w.visible = s === CELL.WRONG;
  var fogged = lv.fog[i], m = t.m.material; m.map = fogged ? fogTex() : (kit.setup.mat === 'wood' || kit.setup.mat === 'stone' ? kit.texture(kit.setup.mat) : null);
  t.base.setHex(fogged ? FOG : lv.colors[lv.reg[i]]).convertSRGBToLinear(); m.needsUpdate = true; tint(i); } // hex colours are sRGB: convert so the tiles match the colour strip
function paintAll() { for (var i = 0; i < tiles.length; i++) paint(i); legend(); }
function tint(i) { var t = tiles[i]; t.m.material.color.copy(t.base).multiplyScalar(t.light); }

/* The strip at the bottom: one swatch per colour, holding its animal once found. */
function legend() {
  if (!lv || lv.demo) return;
  var html = '<div class="hw-legend" aria-label="Colours and their animals">' + lv.colors.map(function (c, g) { var f = lv.found[g] !== undefined;
      return '<span class="hw-sw' + (f ? ' got' : '') + '" style="--c:#' + ('00000' + c.toString(16)).slice(-6) + '" title="' + (f ? 'Found' : 'Still hidden') + '">' + (f ? (isPic(lv.animals[g]) ? '<i class="hw-pic" style="background-image:url(' + picURL(lv.animals[g]) + ')"></i>' : lv.animals[g]) : '') + '</span>'; }).join('') + '</div><div class="sep"></div>' +
    (lv.ch.fog ? '<button type="button" data-act="lantern" aria-pressed="' + lantern + '">🏮 Lantern</button>' : '');
  kit.pad(html);
}

/* ---------- A run and its dens ---------- */
function pickChallenges(level) {
  var t = tier(), ch = {}; if (kit.setup.tier === 'H') ch.bare = true;
  if (level < t.chFrom) return ch;
  var r = Math.random(), n = t.endless ? (r < 0.45 ? 0 : r < 0.9 ? 1 : 2)
    : level === LEVELS ? 2 : level - t.chFrom < 2 ? (r < 0.6 ? 1 : 0) : level >= LEVELS - 3 ? (r < 0.45 ? 2 : 1) : (r < 0.15 ? 0 : r < 0.85 ? 1 : 2);
  var pool = ['fog', 'clock', 'night', 'double']; if (kit.setup.tier !== 'H' && autoSetting()) pool.push('bare');
  pool = pool.filter(function (c) { return chalOn(c); }); // only the challenges switched on in setup
  kit.shuffle(pool);
  for (var k = 0; k < pool.length && n > 0; k++) { var c = pool[k]; if ((c === 'fog' && ch.night) || (c === 'night' && ch.fog)) continue; ch[c] = true; n--; }
  return ch;
}
function chalOn(c) { var m = kit.setup.chal; return !m || m[c] !== false; }
function autoSetting() { return tier().auto && kit.setup.auto === 'on'; }

function startLevel(level) {
  var t = tier(), N = t.endless ? 10 : Math.min(10, t.startN + Math.floor((level - 1) / 3)), lg = t.logic(level), b = GEN.make(N, lg[0], lg[1]);
  var animals = zoo(N), colors = kit.shuffle(COLORS.slice()).slice(0, N);
  lv = { N: N, reg: b.reg, cols: b.cols, rating: b.level, animals: animals, colors: colors, state: new Uint8Array(N * N), fog: new Uint8Array(N * N), found: {},
         ch: pickChallenges(level), mistakes: 0, streak: 0, hints: 0, lanterns: 0, timeLeft: 0, secs: 0, prevN: run.N };
  lv.sol = new Uint8Array(N * N); b.cols.forEach(function (c, y) { lv.sol[y * N + c] = 1; });
  if (lv.ch.fog) { var free = []; for (var i = 0; i < N * N; i++) free.push(i); kit.shuffle(free).slice(0, Math.round(N * N * 0.22)).forEach(function (i) { lv.fog[i] = 1; }); }
  if (lv.ch.clock) lv.timeLeft = Math.round(N * N * 1.7 + 25);
  run.N = N; lantern = false; build(b); kit.restartClock(); stats();
  var names = Object.keys(lv.ch).map(function (k) { return CHALLENGES[k].icon + ' ' + CHALLENGES[k].name; });
  var fresh = Object.keys(lv.ch).filter(function (k) { return !run.seen[k]; }); fresh.forEach(function (k) { run.seen[k] = 1; }); // explain each challenge the first time it comes up in a run
  var of = endless() ? '' : ' of ' + LEVELS;
  if (level === 1) kit.note('Den 1' + of + ' · ' + N + '×' + N, rulesHTML() + chHTML(fresh));
  else if (fresh.length || N !== lv.prevN) kit.note('Den ' + level + of + ' · ' + N + '×' + N, (N !== lv.prevN ? '<p>The grid grows to ' + N + '×' + N + ': ' + N + ' animals to find.</p>' : '') + chHTML(fresh));
  kit.say('Den ' + level + ' · ' + N + '×' + N + (names.length ? ' · ' + names.join(', ') : '') + '.' + (names.length ? '' : ' Tap for ✕, double-tap to guess an animal.'));
}
function rulesHTML() { return '<p>One animal hides in <b>every row</b>, <b>every column</b> and <b>every colour</b>. No two animals touch, <b>not even at a corner</b>.</p>' +
  '<p><b>Tap</b> a tile to put a ✕ on it, for a tile you think is empty. It is free. Drag across tiles to cross out several, or start a drag on a ✕ to clear them. Undo takes marks back.</p>' +
  '<p><b>Double-tap</b> a tile to guess an animal is hiding beneath it. The tile lifts: a wrong guess costs a life. (Tapping a tile that already has a ✕ also lifts it.)</p>' +
  '<p class="small">' + (endless() ? 'Endless: a fresh 10×10 board every round, all the same difficulty. You have ' + run.lives + ' lives for the whole run. How many boards can you clear?' :
    'You have ' + run.lives + ' lives for the whole run of ' + LEVELS + ' dens.') + ' A den with no mistakes earns one back.</p>'; }
function chHTML(list) { if (!list.length) return ''; return list.map(function (k) { var c = CHALLENGES[k]; return '<p class="cluebox"><b>' + c.icon + ' ' + c.name + '.</b> ' + c.text + '</p>'; }).join(''); }

/* ---------- Playing ---------- */
function lift(i) {
  if (busy || kit.isOver()) return; var s = lv.state[i];
  if (s === CELL.FOUND || s === CELL.WRONG) return;
  if (s === CELL.AUTO) { kit.say('No animal can be there: it touches or lines up with one you found.'); kit.fx('deny'); return; }
  var t = tiles[i], good = !!lv.sol[i]; busy++; kit.hit(kit.setup.mat, 0.4, 1.1); kit.buzz(6);
  kit.tween(0.5, function (e, k) { t.g.position.y = TILE_Y + Math.sin(k * Math.PI) * 0.9; t.g.rotation.x = e * Math.PI * 2; }, function () {
    t.g.position.y = TILE_Y; t.g.rotation.x = 0; busy--; kit.hit(kit.setup.mat, 0.6);
    if (good) found(i); else wrong(i); });
}
function found(i) {
  var N = lv.N, g = lv.reg[i]; lv.state[i] = CELL.FOUND; lv.found[g] = i; pulse = null;
  showAnimal(i, 1); kit.fx('chime'); kit.buzz(14);
  var pts = (100 + 20 * lv.streak) * mult(); lv.streak++; addScore(pts);
  var cleared = false; // finding an animal clears the fog on it and the eight tiles around it
  for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var x = i % N + dx, y = ((i / N) | 0) + dy; if (x >= 0 && y >= 0 && x < N && y < N && lv.fog[y * N + x]) { lv.fog[y * N + x] = 0; cleared = true; } }
  if (cleared) drawBorders();
  if (autoOn()) GEN.blocked(N, lv.reg, i).forEach(function (j) { if (lv.state[j] === CELL.EMPTY || lv.state[j] === CELL.MARK) lv.state[j] = CELL.AUTO; });
  paintAll();
  var left = N - Object.keys(lv.found).length;
  kit.say(nameOf(lv.animals[g]) + ' found! +' + Math.round(pts) + (lv.streak > 1 ? ' · streak ' + lv.streak : '') + (left ? ' · ' + left + ' still hiding.' : ''));
  if (!left) setTimeout(clearLevel, 650);
}
function wrong(i) {
  lv.state[i] = CELL.WRONG; lv.streak = 0; lv.mistakes++; run.mistakes++; paint(i); kit.fx('deny'); kit.buzz([30, 40, 30]);
  var cost = lv.ch.double ? 2 : 1; shake();
  loseLife(cost, 'Wrong guess: nothing under that one.');
}
function loseLife(n, why) {
  run.lives = Math.max(0, run.lives - n); stats();
  if (run.lives <= 0) { kit.say(why + ' No lives left.'); setTimeout(gameOver, 500); return; }
  kit.say(why + ' −' + n + (n > 1 ? ' lives' : ' life') + '. ' + run.lives + ' left.');
}
function shake() { var x0 = board.position.x; kit.tween(0.35, function (e, k) { board.position.x = x0 + Math.sin(k * 30) * 0.08 * (1 - k); }, function () { board.position.x = x0; }); }
function showAnimal(i, opacity) {
  var t = tiles[i], g = lv.reg[i], U = unit(lv.N); if (t.sprite) return;
  var sp = new T3.Sprite(new T3.SpriteMaterial({ map: tokenTex(lv.animals[g]), transparent: true, opacity: opacity, depthWrite: false })); sp.center.set(0.5, 0.42); sp.position.y = TILE_H + U * 0.3; sp.renderOrder = 3;
  sp.scale.set(0.01, 0.01, 1); t.g.add(sp); t.sprite = sp; var size = U * 0.95;
  kit.tween(0.45, function (e, k) { var s = size * (k < 0.7 ? k / 0.7 * 1.18 : 1.18 - (k - 0.7) / 0.3 * 0.18); sp.scale.set(s, s, 1); });
}

function clearLevel() {
  if (kit.isOver()) return;
  var N = lv.N, secs = lv.secs, m = mult(), nch = Object.keys(lv.ch).length, par = N * N * 1.3;
  var clear = Math.round(200 * (endless() ? 8 : run.level) * (1 + 0.25 * nch) * m), time = Math.round(Math.max(0, par - secs) * 4 * m), perfect = lv.mistakes === 0 ? Math.round(300 * m) : 0;
  var lifeBack = perfect && run.lives < tier().max; if (lifeBack) run.lives++;
  addScore(clear + time + perfect); run.cleared++; if (!lv.mistakes) run.perfect++;
  kit.fx('win');
  if (!endless() && run.level >= LEVELS) { finishRun(true); return; }
  var rows = [['Den cleared', '+' + clear], ['Time bonus', time ? '+' + time + ' (' + kit.clock(secs) + ')' : 'none (' + kit.clock(secs) + ')'], ['No mistakes', perfect ? '+' + perfect : '—'], ['Hints used', lv.hints], ['Score', run.score], ['Lives', hearts()]];
  var body = '<dl class="hw-dl">' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>' + (lifeBack ? '<p class="cluebox"><b>♥ A life back</b> for a den with no mistakes.</p>' : '');
  run.level++; startLevel(run.level);
  // startLevel may have written its own note; put the summary first
  var nt = document.getElementById('note-title'), nb = document.getElementById('note-body'), had = !document.getElementById('note').hidden;
  kit.note('Den ' + (run.level - 1) + ' cleared', body + (had ? '<hr class="hw-hr"><h2>' + kit.esc(nt.textContent) + '</h2>' + nb.innerHTML : '<p class="small">Next: den ' + run.level + ', ' + lv.N + '×' + lv.N + '.</p>'));
}
function gameOver() {
  if (kit.isOver()) return;
  for (var g = 0; g < lv.N; g++) if (lv.found[g] === undefined) { var c = lv.cols.map(function (cc, y) { return y * lv.N + cc; }).filter(function (i) { return lv.reg[i] === g; })[0]; showAnimal(c, 0.6); }
  finishRun(false);
}
function finishRun(won) {
  if (endless()) return finishEndless();
  var k = kit.setup.tier, better = !hi[k] || run.score > hi[k]; if (better) { hi[k] = run.score; kit.store('cp-hideaway-hi', hi); }
  var stars = !won ? 0 : run.mistakes === 0 ? 3 : run.lives >= Math.ceil(tier().lives / 2) ? 2 : 1;
  kit.finish({ won: won, stars: stars, title: won ? 'Every den cleared' : 'Out of lives',
    text: won ? (stars === 3 ? 'Twelve dens without a single wrong lift.' : 'All twelve dens found, with ' + run.lives + (run.lives === 1 ? ' life' : ' lives') + ' to spare.') : 'The run ended in den ' + run.level + ' of ' + LEVELS + '. The animals you missed are showing.',
    stats: [['Score', run.score + (better ? ' (highest)' : '')], ['Dens cleared', run.cleared + ' of ' + LEVELS], ['Perfect dens', run.perfect], ['Wrong lifts', run.mistakes], ['Highest score, ' + tier().name, hi[k]]],
    best: won ? { value: run.score, label: 'Best finished run' } : null });
}

function finishEndless() { // an endless run always ends out of lives; stars for how far it went
  var k = kit.setup.tier, n = run.cleared, better = !hi[k] || run.score > hi[k], most = !hi.Xn || n > hi.Xn;
  if (better) hi[k] = run.score; if (most) hi.Xn = n; kit.store('cp-hideaway-hi', hi);
  var stars = n >= 20 ? 3 : n >= 10 ? 2 : 1;
  kit.finish({ won: n > 0, stars: stars, title: 'Run over · ' + n + (n === 1 ? ' board' : ' boards'),
    text: (n ? 'You cleared ' + n + (n === 1 ? ' board' : ' boards') + ' before the last life went.' : 'No boards cleared this time.') + ' The animals you missed are showing. Stars: 1 board for one, 10 for two, 20 for three.',
    stats: [['Score', run.score + (better ? ' (highest)' : '')], ['Boards cleared', n + (most && n ? ' (most)' : '')], ['Perfect boards', run.perfect], ['Wrong lifts', run.mistakes], ['Highest score', hi[k]], ['Most boards', hi.Xn || 0]] });
}

/* ---------- The picture picker in the Tiles file ---------- */
function picturePicker() {
  var zooBox = document.getElementById('k-x-zoo'); if (!zooBox) return; var grp = zooBox.closest('.group');
  var g = document.createElement('div'); g.className = 'group'; grp.parentNode.insertBefore(g, grp.nextSibling);
  g.innerHTML = '<span class="label">My pictures</span><div class="hw-pics" id="hw-pics"></div>' +
    '<label class="hw-add btn" id="hw-add">＋ Add pictures<input type="file" accept="image/*" multiple hidden id="hw-file"></label>' +
    '<p class="hint" id="hw-pichint"></p>';
  var file = document.getElementById('hw-file');
  function hintText(msg) { document.getElementById('hw-pichint').textContent = msg || ('Up to ' + MAX_PICS + '. Each is cropped to a square from its centre and kept on this device only. Adding a picture picks "My pictures" above.'); }
  function refresh() { var h = document.getElementById('k-xh-zoo'); if (h) h.textContent = kit.setup.zoo === 'mine' ? (pics.length ? pics.length + (pics.length === 1 ? ' picture' : ' pictures') + ' will hide under the tiles' + (pics.length < 10 ? '; on bigger grids wild animals fill the gaps.' : '.') : 'Add some pictures below. Until then, wild animals hide instead.') : '';
    if (kit.setup.zoo === 'mine') demo(); }
  function draw() { var box = document.getElementById('hw-pics'); box.innerHTML = '';
    pics.forEach(function (u, i) { var d = document.createElement('div'); d.className = 'hw-thumb'; d.style.backgroundImage = 'url(' + u + ')';
      var x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Remove picture ' + (i + 1));
      x.onclick = function () { pics.splice(i, 1); savePics(); texCache = {}; draw(); refresh(); hintText(); }; d.appendChild(x); box.appendChild(d); });
    document.getElementById('hw-add').style.display = pics.length >= MAX_PICS ? 'none' : ''; }
  file.onchange = function () { var list = Array.prototype.slice.call(file.files || []).slice(0, MAX_PICS - pics.length), left = list.length, bad = 0; file.value = '';
    if (!left) return; hintText('Adding…');
    list.forEach(function (f) { var url = URL.createObjectURL(f), img = new Image();
      img.onload = function () { var c = document.createElement('canvas'); c.width = c.height = 256; var side = Math.min(img.naturalWidth, img.naturalHeight);
        c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256); URL.revokeObjectURL(url);
        pics.push(c.toDataURL('image/jpeg', 0.85)); done(); };
      img.onerror = function () { URL.revokeObjectURL(url); bad++; done(); }; img.src = url; });
    function done() { if (--left) return;
      if (!savePics()) { pics = pics.slice(0, Math.max(0, pics.length - list.length)); hintText('There is no room left on this device to keep those pictures.'); draw(); return; }
      if (kit.setup.zoo !== 'mine') { var b = Array.prototype.filter.call(document.querySelectorAll('#k-x-zoo button'), function (x) { return x.textContent === 'My pictures'; })[0]; if (b) b.click(); }
      texCache = {}; draw(); refresh(); hintText(bad ? bad + (bad === 1 ? ' file was' : ' files were') + ' not a picture this phone can read.' : ''); } };
  draw(); hintText();
}

/* ---------- Challenge switches in the Difficulty file ---------- */
function challengeSwitches() { // one card per challenge: its description, and tapping it switches the challenge on or off
  var box = document.getElementById('k-tiers'); if (!box) return; var body = box.closest('.fbody'), best = document.getElementById('k-best');
  var g = document.createElement('div'); g.className = 'group'; g.innerHTML = '<span class="label">Challenges that can come up</span><p class="hint" id="hw-chalhint"></p><div class="hw-chlist" id="hw-chlist"></div>';
  body.insertBefore(g, best);
  if (!kit.setup.chal) kit.setup.chal = {};
  function draw() { var list = document.getElementById('hw-chlist'); list.innerHTML = '';
    Object.keys(CHALLENGES).forEach(function (k) { var c = CHALLENGES[k], on = chalOn(k), b = document.createElement('button'); b.type = 'button'; b.className = 'hw-ch' + (on ? '' : ' off');
      b.setAttribute('aria-pressed', String(on));
      b.innerHTML = '<span class="hw-chhead"><b>' + c.icon + ' ' + c.name + '</b><span class="hw-sw2">' + (on ? 'On' : 'Off') + '</span></span><span class="hw-chtext">' + c.text + '</span>';
      b.onclick = function () { kit.setup.chal[k] = !chalOn(k); kit.store('cp-hideaway-setup', kit.setup); draw(); }; list.appendChild(b); });
    var off = Object.keys(CHALLENGES).filter(function (k) { return !chalOn(k); });
    document.getElementById('hw-chalhint').textContent = 'Tap a challenge to switch it on or off.' + (off.length === 5 ? ' All off: plain boards only.' : '') + ' Hard always plays without automatic crosses.'; }
  draw();
}

/* ---------- Marks ---------- */
function setMark(i, on, batch) { var s = lv.state[i]; if (s !== CELL.EMPTY && s !== CELL.MARK) return false; var want = on ? CELL.MARK : CELL.EMPTY; if (s === want) return false;
  batch.push([i, s]); lv.state[i] = want; paint(i); kit.hit('plastic', 0.15, 1.6); return true; }

/* ---------- Hints: the next step of reasoning from what is known ---------- */
function hint() {
  var N = lv.N, reg = lv.reg, s = GEN.newState(N), U = GEN.units(N, reg), i;
  for (i = 0; i < N * N; i++) if (lv.state[i] === CELL.WRONG) s.cand[i] = 0;
  for (var g in lv.found) GEN.place(N, reg, s, lv.found[g]);
  for (var guard = 0; guard < 400; guard++) {
    var st = GEN.nextStep(N, reg, s, U); if (!st || st.dead) break;
    if (st.place !== undefined) { if (lv.state[st.place] !== CELL.FOUND) return give(st); }
    else if (st.clear.some(function (c) { return lv.state[c] === CELL.EMPTY; })) return give(st);
    GEN.apply(N, reg, s, st);
  }
  kit.say('No hint needed: everything left follows from your marks.');
}
function unitName(u) { return u.kind === 'row' ? 'row ' + (u.i + 1) : u.kind === 'col' ? 'column ' + (u.i + 1) : 'this colour'; }
function give(st) {
  var cost = tier().hint; if (run.score < cost) { kit.say('A hint costs ' + cost + ' points. Find a few animals first.'); kit.fx('deny'); return; } addScore(-cost); lv.hints++; kit.fx('ding');
  var cells = st.place !== undefined ? [st.place] : st.clear, fogged = cells.some(function (c) { return lv.fog[c]; });
  cells.forEach(function (c) { lv.fog[c] = 0; }); if (fogged) drawBorders();
  if (st.place !== undefined) { pulse = { cells: [st.place], t: 0 }; paintAll();
    kit.say('Hint (−' + cost + '): ' + (st.unit.kind === 'reg' ? 'the lit colour' : unitName(st.unit)) + ' has only one place left. Double-tap the glowing tile.'); return; }
  var batch = []; cells.forEach(function (c) { if (lv.state[c] === CELL.EMPTY) { batch.push([c, CELL.EMPTY]); lv.state[c] = CELL.MARK; } }); if (batch.length) undo.push(batch);
  pulse = { cells: cells, t: 0 }; paintAll(); stats();
  var why = st.level === 2 ? (st.unit.kind === 'reg' ? 'every free tile of one colour sits in ' + unitName(st.into) + ', so the rest of ' + unitName(st.into) + ' is empty.' : 'every free tile of ' + unitName(st.unit) + ' is the same colour, so the rest of that colour is empty.')
    : st.level === 3 ? 'an animal on the lit tile would leave ' + unitName(st.unit) + ' with nowhere to hide.'
    : st.set.length + (st.lineKind === 'reg' ? ' lines fill ' + st.set.length + ' colours between them' : ' colours fill ' + st.set.length + ' ' + (st.lineKind === 'row' ? 'rows' : 'columns') + ' between them') + ', so nothing else fits there.';
  kit.say('Hint (−' + cost + '): marked ' + batch.length + (batch.length === 1 ? ' tile' : ' tiles') + '. ' + why.charAt(0).toUpperCase() + why.slice(1));
}

/* ---------- Setup preview ---------- */
function demo() {
  var b = GEN.make(6, 1, 2, 4242), colors = COLORS.slice(0, 6);
  lv = { N: 6, reg: b.reg, cols: b.cols, animals: zoo(6), colors: colors, state: new Uint8Array(36), fog: new Uint8Array(36), found: {}, ch: {}, demo: true };
  build(b); [0, 3].forEach(function (y) { var i = y * 6 + b.cols[y]; lv.state[i] = CELL.FOUND; showAnimal(i, 1); GEN.blocked(6, b.reg, i).forEach(function (j) { if (!lv.state[j]) lv.state[j] = CELL.AUTO; }); });
  lv.state[2 * 6 + ((b.cols[2] + 3) % 6)] = lv.state[2 * 6 + ((b.cols[2] + 3) % 6)] || CELL.WRONG; paintAll();
}

window.__hideaway = { get lv() { return lv; }, get run() { return run; }, get meshes() { return meshes; }, get busy() { return busy; }, jump: function (l) { run.level = l; startLevel(l); } };

/* ---------- The kit ---------- */
window.CPKit.start({
  id: 'hideaway', name: ['Hide', 'away'], startLabel: 'Start a run', nextLabel: 'New run', env: 'forest', mat: 'plastic', matLabel: 'Tiles', lookName: 'The tiles', mats: window.CPKit.MATS,
  lede: 'Animals hide under the tiles: one in every row, every column and every colour, and none touching. Tap a tile to mark it with an ✕. Double-tap to guess an animal is beneath it. Every wrong guess costs a life.',
  aria: 'A grid of coloured tiles with animals hidden underneath. Tap a tile to mark it with an ✕, double-tap to guess an animal beneath it. Drag beside the grid to look around, pinch to zoom.',
  tiers: TIERS,
  extras: [
    { key: 'auto', label: 'Automatic crosses', file: 'tier', list: [['on', 'On'], ['off', 'Off']], def: 'on',
      hint: function (v) { return kit && kit.setup.tier === 'H' ? 'Hard never crosses tiles for you.' : v === 'on' ? 'Finding an animal crosses out every tile it rules out.' : 'You cross out tiles yourself. Bare paws can no longer come up as a challenge.'; } },
    { key: 'zoo', label: 'Animals', list: [['wild', 'Wild'], ['farm', 'Farm'], ['sea', 'Sea'], ['mix', 'All mixed'], ['mine', 'My pictures']], def: 'wild',
      hint: function (v) { return v !== 'mine' ? '' : !pics.length ? 'Add some pictures below. Until then, wild animals hide instead.' : pics.length + (pics.length === 1 ? ' picture' : ' pictures') + ' will hide under the tiles' + (pics.length < 10 ? '; on bigger grids wild animals fill the gaps.' : '.'); } }
  ],
  stats: [['level', 'Den'], ['score', 'Score'], ['lives', 'Lives'], ['time', 'Time']],
  buttons: [['hint', 'Hint'], ['undo', 'Undo']],
  view: { yaw: 0, pitch: 1.2, dist: 13.2, y: 0, tableR: 6.2, minPitch: 0.45 },
  bestText: function (b) { return 'Best finished run: ' + b + ' points.'; },
  init: function (k) { kit = k; challengeSwitches(); picturePicker(); },
  newGame: function (k, o) {
    if (o.demo) { run = { level: 1, score: 0, lives: 3, N: 6, seen: {} }; demo(); return; }
    run = { level: 1, score: 0, lives: tier().lives, mistakes: 0, cleared: 0, perfect: 0, N: 0, seen: {} };
    startLevel(1);
  },
  button: function (id) {
    if (busy) return;
    if (id === 'lantern') { lantern = !lantern; legend(); kit.say(lantern ? 'Lantern lit: tap a grey tile to see its colour (−40).' : 'Lantern put away.'); }
    if (id === 'hint') hint();
    if (id === 'undo' && undo.length) { var b = undo.pop(); b.forEach(function (u) { if (lv.state[u[0]] === CELL.MARK || lv.state[u[0]] === CELL.EMPTY) lv.state[u[0]] = u[1]; paint(u[0]); }); stats(); kit.say('Marks taken back.'); }
  },
  pick: function (ray) {
    var h = kit.hits(meshes); if (!h.length) return null; var i = h[0].object.userData.cell, p = cellPos(lv.N, i); lamp.x = p[0]; lamp.z = p[1];
    if (lantern) return null;
    var st = lv.state[i]; if (st !== CELL.EMPTY && st !== CELL.MARK) return { end: function () {} };
    // a tap is handled in tap(); a drag that leaves this tile crosses out (or, started on a cross, clears) every tile it passes
    var on = st === CELL.EMPTY, batch = [], started = false;
    return { move: function () { var hh = kit.hits(meshes); if (!hh.length) return; var j = hh[0].object.userData.cell, q = cellPos(lv.N, j); lamp.x = q[0]; lamp.z = q[1];
        if (j !== i && !started) { started = true; setMark(i, on, batch); } if (started && setMark(j, on, batch)) kit.buzz(3); },
      end: function () { if (batch.length) { undo.push(batch); stats(); } } };
  },
  tap: function () {
    var h = kit.hits(meshes); if (!h.length) return false; var i = h[0].object.userData.cell;
    if (lantern) { if (!lv.fog[i]) { kit.say('That tile is not fogged.'); return true; } lv.fog[i] = 0; lv.lanterns++; lantern = false; addScore(-40); drawBorders(); paint(i); legend(); kit.fx('ding'); kit.say('The lantern shows its colour (−40).'); return true; }
    if (busy) return true;
    var st = lv.state[i];
    if (st === CELL.EMPTY) { var batch = []; if (setMark(i, true, batch)) { undo.push(batch); stats(); kit.buzz(4); } return true; }
    if (st === CELL.MARK) { lift(i); return true; }
    if (st === CELL.AUTO) { kit.say('No animal can be there: it touches or lines up with one you found.'); kit.fx('deny'); }
    return true;
  },
  key: function (k) { if (k === 'h') { this.button('hint'); return true; } if (k === 'z' || k === 'u') { this.button('undo'); return true; } return false; },
  frame: function (dt, live) {
    if (!lv || !tiles.length) return;
    var noteOpen = !document.getElementById('note').hidden;
    if (live && !lv.demo) {
      if (lv.ch.clock && !noteOpen && !busy) { lv.timeLeft -= dt; if (lv.timeLeft <= 0) { lv.timeLeft = 30; lv.streak = 0; kit.fx('deny'); loseLife(1, 'Time ran out.'); } }
      if (!noteOpen) lv.secs += dt; // the den clock stands still while a card is open
      stats();
    }
    var N = lv.N, U = unit(N), night = lv.ch.night, R = (N >= 8 ? 2.1 : 1.7) * U;
    for (var i = 0; i < tiles.length; i++) { var t = tiles[i], want = 1;
      if (night && lv.state[i] !== CELL.FOUND) { var p = cellPos(N, i), d = Math.hypot(p[0] - lamp.x, p[1] - lamp.z); want = d < R ? 1 : Math.max(0.045, 1 - (d - R) / (U * 0.9)); }
      if (Math.abs(want - t.light) > 0.005) { t.light += (want - t.light) * Math.min(1, dt * 8); tint(i); }
      if (t.sprite) t.sprite.position.y = TILE_H + U * 0.3 + Math.max(0, Math.sin(performance.now() / 600 + i)) * 0.04; }
    if (pulse) { pulse.t += dt; var on = pulse.t < 3;
      pulse.cells.forEach(function (c) { var m = tiles[c] && tiles[c].m.material; if (!m) return; m.emissive.setHex(on ? 0xf0b03a : 0); m.emissiveIntensity = on ? 0.35 + 0.35 * Math.sin(pulse.t * 8) : 0; });
      if (!on) pulse = null; }
  },
  context: function () { return lv && { level: run.level, score: run.score, lives: run.lives, N: lv.N, rating: lv.rating, ch: lv.ch, state: Array.prototype.slice.call(lv.state), reg: Array.prototype.slice.call(lv.reg) }; }
});
})();
