// Streak analysis: how often do human-like players chain clicking picks (>=1 click) before cracking?
'use strict';
const N = 10000, P = [0,1,2,3].map(() => new Uint8Array(N));
for (let n = 0; n < N; n++) { P[0][n] = (n/1000|0)%10; P[1][n] = (n/100|0)%10; P[2][n] = (n/10|0)%10; P[3][n] = n%10; }
const fb = (a, b) => (P[0][a]===P[0][b]) + (P[1][a]===P[1][b]) + (P[2][a]===P[2][b]) + (P[3][a]===P[3][b]);
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const rng = mulberry32(7), ri = n => (rng()*n)|0;
const ALL = Array.from({length:N}, (_, i) => i);
const filt = (C, g, k) => C.filter(c => fb(g, c) === k);
function pro(secret) { let C = ALL, seq = []; for (;;) { const g = C[ri(C.length)], k = fb(g, secret); seq.push(k); if (k === 4) return seq; C = filt(C, g, k); } }
function noob(secret, ps) {
  const order = [0,1,2,3,4,5,6,7,8,9]; for (let i = 9; i > 0; i--) { const j = ri(i+1); [order[i], order[j]] = [order[j], order[i]]; }
  let total = 0, probed = 0, seq = [], C = ALL;
  for (const d of order) { if (total === 4 || probed === 9) break; const g = d*1111, k = fb(g, secret); probed++; seq.push(k); if (k === 4) return seq; total += k; C = filt(C, g, k); }
  const Cms = C;
  for (;;) { const g = rng() < ps ? Cms[ri(Cms.length)] : C[ri(C.length)], k = fb(g, secret); seq.push(k); if (k === 4) return seq; C = filt(C, g, k); }
}
function analyse(name, play, games) {
  let reach3 = 0, reach4 = 0, reach5 = 0, lead3 = 0, lead3n = 0, duds = 0, picks = 0; const maxS = new Array(12).fill(0);
  for (let i = 0; i < games; i++) {
    const seq = play(ri(N)); const pre = seq.slice(0, -1); // picks before the cracking pick
    let s = 0, m = 0, first3 = -1;
    pre.forEach((k, j) => { if (k > 0) { s++; if (s === 3 && first3 < 0) first3 = j; } else s = 0; m = Math.max(m, s); if (k === 0) duds++; });
    picks += pre.length; maxS[Math.min(11, m)]++;
    if (m >= 3) { reach3++; lead3 += pre.length - first3; lead3n++; } if (m >= 4) reach4++; if (m >= 5) reach5++;
  }
  console.log(JSON.stringify({ name, games, dudRate: +(duds/picks).toFixed(3), pReach3: +(reach3/games).toFixed(3), pReach4: +(reach4/games).toFixed(3), pReach5: +(reach5/games).toFixed(3), picksLeftAfterStreak3: +(lead3/lead3n).toFixed(2), maxStreakDist: maxS.map(x => +(x/games).toFixed(3)) }));
}
analyse('pro (fits every clue)', pro, 3000);
analyse('noob (census, 30% sloppy)', s => noob(s, 0.3), 3000);
