// Bot-strategy simulator for the 4-digit "clicks" duel.
// Feedback = number of positions where guess digit === secret digit (no "right digit, wrong place" info).
// Codes 0000-9999, repeats allowed.  Outputs JSON stats to stdout, progress to stderr.
'use strict';
const N = 10000;
const P = [new Uint8Array(N), new Uint8Array(N), new Uint8Array(N), new Uint8Array(N)];
for (let n = 0; n < N; n++) { P[0][n] = (n / 1000 | 0) % 10; P[1][n] = (n / 100 | 0) % 10; P[2][n] = (n / 10 | 0) % 10; P[3][n] = n % 10; }
const MUL = [1000, 100, 10, 1];

let t0 = Date.now();
const F = new Uint8Array(N * N);
for (let g = 0; g < N; g++) {
  const a = P[0][g], b = P[1][g], c = P[2][g], d = P[3][g], row = g * N;
  for (let s = 0; s < N; s++) F[row + s] = (P[0][s] === a ? 1 : 0) + (P[1][s] === b ? 1 : 0) + (P[2][s] === c ? 1 : 0) + (P[3][s] === d ? 1 : 0);
}
console.error('feedback matrix built in', Date.now() - t0, 'ms');
console.error('check 4444 vs 4024 =', F[4444 * N + 4024], '(expect 2)');
console.error('check 0442 vs 4024 =', F[442 * N + 4024], '(expect 0)');

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rng = mulberry32(20261204);
const ri = n => (rng() * n) | 0;
const ALL = new Int32Array(N); for (let i = 0; i < N; i++) ALL[i] = i;

function filterExact(C, g, k) { const row = g * N, out = []; for (let i = 0; i < C.length; i++) if (F[row + C[i]] === k) out.push(C[i]); return Int32Array.from(out); }
function filterRange(C, g, lo, hi) { const row = g * N, out = []; for (let i = 0; i < C.length; i++) { const f = F[row + C[i]]; if (f >= lo && f <= hi) out.push(C[i]); } return Int32Array.from(out); }
function applyClue(C, cl) { return cl.type === 'exact' ? filterExact(C, cl.g, cl.k) : cl.type === 'range' ? filterRange(C, cl.g, cl.lo, cl.hi) : C; }
function rebuild(clues) { let C = ALL; for (const cl of clues) C = applyClue(C, cl); return C; }
// Defender changed the digit at position p (bot is told which position): wildcard that position.
function expand(C, p) {
  const seen = new Uint8Array(N), out = [], m = MUL[p];
  for (let i = 0; i < C.length; i++) { const c = C[i], d = P[p][c], base = c - d * m; for (let x = 0; x < 10; x++) { if (x === d) continue; const n = base + x * m; if (!seen[n]) { seen[n] = 1; out.push(n); } } }
  return Int32Array.from(out);
}

// ---------- Mega Pro: greedy max-entropy over all 10,000 guesses, candidates win ties ----------
const NL = new Float64Array(N + 1); for (let n = 1; n <= N; n++) NL[n] = n * Math.log2(n);
const mark = new Uint8Array(N), cnt = new Int32Array(5);
function bestGuess(C) {
  const m = C.length; if (m <= 2) return C[0];
  for (let i = 0; i < m; i++) mark[C[i]] = 1;
  let best = -1, bestScore = -1; const lm = Math.log2(m);
  for (let g = 0; g < N; g++) {
    cnt[0] = cnt[1] = cnt[2] = cnt[3] = cnt[4] = 0; const row = g * N;
    for (let i = 0; i < m; i++) cnt[F[row + C[i]]]++;
    const H = lm - (NL[cnt[0]] + NL[cnt[1]] + NL[cnt[2]] + NL[cnt[3]] + NL[cnt[4]]) / m + (mark[g] ? 1e-9 : 0);
    if (H > bestScore + 1e-12) { bestScore = H; best = g; }
  }
  for (let i = 0; i < m; i++) mark[C[i]] = 0;
  return best;
}
const memo = new Map();
function megaGuess(key, C) { let g = memo.get(key); if (g === undefined) { g = bestGuess(C); memo.set(key, g); } return g; }

// Exact distribution for un-hexed Mega Pro over all 10,000 secrets (decision tree).
function megaTree() {
  const dist = new Float64Array(30);
  (function rec(C, depth) {
    const g = bestGuess(C), row = g * N, b = [[], [], [], [], []];
    for (let i = 0; i < C.length; i++) b[F[row + C[i]]].push(C[i]);
    if (b[4].length) dist[depth + 1] += b[4].length;
    for (let k = 0; k < 4; k++) if (b[k].length) rec(Int32Array.from(b[k]), depth + 1);
  })(ALL, 0);
  return dist;
}

// ---------- generic duel play for Pro / Mega with an optional hex on the bot ----------
function play(strategy, secret, hex) {
  let s = secret, C = ALL, clues = [], key = '';
  for (let turn = 1; turn <= 120; turn++) {
    const g = strategy === 'mega' ? megaGuess(key, C) : C[ri(C.length)];
    const k = F[g * N + s];
    if (k === 4) return turn;
    let cl = { g, type: 'exact', k };
    if (hex.type === 'smoke' && turn === hex.at) cl = { g, type: 'none' };
    if (hex.type === 'static' && (turn === hex.at || turn === hex.at + 1)) {
      const up = rng() < 0.5; let lo = up ? k : k - 1, hi = up ? k + 1 : k;
      if (lo < 0) { lo = 0; hi = 1; } if (hi > 3) { lo = 2; hi = 3; }
      cl = { g, type: 'range', lo, hi };
    }
    clues.push(cl); C = applyClue(C, cl);
    key += '|' + g + ':' + (cl.type === 'exact' ? cl.k : cl.type === 'none' ? '?' : cl.lo + '-' + cl.hi);
    if (hex.type === 'blindfold' && turn === hex.at) { const j = ri(clues.length); clues.splice(j, 1); C = rebuild(clues); key += 'B' + j; }
    if (hex.type === 'rekey' && turn === hex.at) {
      const p = ri(4), digs = [P[0][s], P[1][s], P[2][s], P[3][s]]; let nd; do { nd = ri(10); } while (nd === digs[p]);
      digs[p] = nd; s = digs[0] * 1000 + digs[1] * 100 + digs[2] * 10 + digs[3];
      C = expand(C, p); key += 'R' + p;
    }
    if (hex.type === 'jam' && turn === hex.at) turn++; // loses next turn
  }
  return 121;
}

// ---------- Noob: digit census (1111, 2222...) then random consistent arrangements, sometimes sloppy ----------
function noobPlay(secret, pSloppy) {
  const order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = 9; i > 0; i--) { const j = ri(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  let total = 0, probed = 0, turn = 0; const clues = [];
  for (const d of order) {
    if (total === 4 || probed === 9) break; // 10th digit count is implied
    const g = d * 1111; turn++; probed++;
    const k = F[g * N + secret]; if (k === 4) return turn;
    total += k; clues.push({ g, type: 'exact', k });
  }
  const Cms = rebuild(clues); let C = Cms;
  while (turn < 300) {
    turn++;
    const g = rng() < pSloppy ? Cms[ri(Cms.length)] : C[ri(C.length)];
    const k = F[g * N + secret]; if (k === 4) return turn;
    C = filterExact(C, g, k);
  }
  return turn;
}

// ---------- Random-ish: only respects its last `mem` clues ----------
function goldfishPlay(secret, mem) {
  const clues = [];
  for (let turn = 1; turn <= 400; turn++) {
    const last = clues.slice(-mem); let g = 0;
    for (let tries = 0; tries < 500000; tries++) { const c = ri(N); let ok = true; for (const cl of last) if (F[cl.g * N + c] !== cl.k) { ok = false; break; } if (ok) { g = c; break; } }
    const k = F[g * N + secret]; if (k === 4) return turn;
    clues.push({ g, k });
  }
  return 401;
}

function stats(turns) {
  const a = Float64Array.from(turns).sort(), n = a.length, mean = a.reduce((x, y) => x + y, 0) / n;
  const q = p => a[Math.min(n - 1, Math.floor(p * n))];
  const cdf = []; for (let t = 1; t <= 30; t++) { let c = 0; for (const x of a) if (x <= t) c++; cdf.push(+(c / n).toFixed(4)); }
  return { n, mean: +mean.toFixed(2), median: q(0.5), p10: q(0.1), p90: q(0.9), max: a[n - 1], cdf };
}
function distStats(dist) { const turns = []; dist.forEach((c, t) => { for (let i = 0; i < c; i++) turns.push(t); }); return stats(turns); }
const randSecret = () => ri(N);
const out = {};
function run(name, fn, games) { const t = Date.now(); const r = []; for (let i = 0; i < games; i++) r.push(fn(randSecret())); out[name] = stats(r); console.error(name, JSON.stringify({ mean: out[name].mean, median: out[name].median, p90: out[name].p90, max: out[name].max }), (Date.now() - t) + 'ms'); }

t0 = Date.now();
out.mega = distStats(megaTree());
console.error('mega (exact, all 10k secrets)', JSON.stringify({ mean: out.mega.mean, median: out.mega.median, p90: out.mega.p90, max: out.mega.max }), (Date.now() - t0) + 'ms');

run('pro', s => play('pro', s, {}), 20000);
run('noob_clean', s => noobPlay(s, 0), 20000);
run('noob_sloppy30', s => noobPlay(s, 0.3), 20000);
run('noob_sloppy50', s => noobPlay(s, 0.5), 20000);
run('goldfish1', s => goldfishPlay(s, 1), 3000);
run('goldfish2', s => goldfishPlay(s, 2), 3000);

for (const [name, hex] of [['smoke@3', { type: 'smoke', at: 3 }], ['static@3-4', { type: 'static', at: 3 }], ['blindfold@5', { type: 'blindfold', at: 5 }], ['rekey@5', { type: 'rekey', at: 5 }], ['jam@4', { type: 'jam', at: 4 }]]) {
  run('pro+' + name, s => play('pro', s, hex), 20000);
  run('mega+' + name, s => play('mega', s, hex), 1500);
}
run('mega_pergame_check', s => play('mega', s, {}), 1500);
process.stdout.write(JSON.stringify(out));
