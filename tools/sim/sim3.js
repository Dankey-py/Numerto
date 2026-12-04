'use strict';
const N = 10000, P = [0,1,2,3].map(() => new Uint8Array(N));
for (let n = 0; n < N; n++) { P[0][n] = (n/1000|0)%10; P[1][n] = (n/100|0)%10; P[2][n] = (n/10|0)%10; P[3][n] = n%10; }
const F = new Uint8Array(N*N);
for (let g = 0; g < N; g++) { const a=P[0][g],b=P[1][g],c=P[2][g],d=P[3][g],row=g*N; for (let s=0;s<N;s++) F[row+s]=(P[0][s]===a?1:0)+(P[1][s]===b?1:0)+(P[2][s]===c?1:0)+(P[3][s]===d?1:0); }
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const rng = mulberry32(99), ri = n => (rng()*n)|0;
const ALL = Int32Array.from({length:N}, (_, i) => i);
const filt = (C, g, k) => { const row=g*N, o=[]; for (let i=0;i<C.length;i++) if (F[row+C[i]]===k) o.push(C[i]); return Int32Array.from(o); };
const NL = new Float64Array(N+1); for (let n=1;n<=N;n++) NL[n]=n*Math.log2(n);
const mark = new Uint8Array(N), cnt = new Int32Array(5);
function bestGuess(C){ const m=C.length; if(m<=2) return C[0]; for(let i=0;i<m;i++) mark[C[i]]=1; let best=-1,bs=-1; const lm=Math.log2(m);
  for(let g=0;g<N;g++){ cnt[0]=cnt[1]=cnt[2]=cnt[3]=cnt[4]=0; const row=g*N; for(let i=0;i<m;i++) cnt[F[row+C[i]]]++;
    const H=lm-(NL[cnt[0]]+NL[cnt[1]]+NL[cnt[2]]+NL[cnt[3]]+NL[cnt[4]])/m+(mark[g]?1e-9:0); if(H>bs+1e-12){bs=H;best=g;} }
  for(let i=0;i<m;i++) mark[C[i]]=0; return best; }

// ---- combos + score model: score = (comboLoot + 10*clicks) * (streak + comboHeat), duds score 0 ----
function combo(g){ const d=[P[0][g],P[1][g],P[2][g],P[3][g]], c={}; d.forEach(x=>c[x]=(c[x]||0)+1); const v=Object.values(c).sort((a,b)=>b-a).join('');
  if(v==='4') return ['Quad',50,3]; if(v==='31') return ['Triple',35,2];
  if(v==='22') return (d[0]===d[3]&&d[1]===d[2]) ? ['Mirror',30,2] : ['Two Pair',25,1];
  if(v==='211') return ['Pair',15,1];
  const up=d.every((x,i)=>i===0||x===d[i-1]+1), dn=d.every((x,i)=>i===0||x===d[i-1]-1); return (up||dn) ? ['Run',35,2] : ['Spread',10,0]; }
function scoreSeq(gs, ks){ let streak=0, total=0, byCrack=0; gs.forEach((g,i)=>{ const k=ks[i]; if(k>0){ streak++; const [,L,H]=combo(g); total+=(L+10*k)*(streak+H); } else streak=0; }); return total; }

function pro(s){ let C=ALL; const gs=[],ks=[]; for(;;){ const g=C[ri(C.length)], k=F[g*N+s]; gs.push(g); ks.push(k); if(k===4) return [gs,ks]; C=filt(C,g,k); } }
function noob(s, ps, mem){ const order=[0,1,2,3,4,5,6,7,8,9]; for(let i=9;i>0;i--){const j=ri(i+1);[order[i],order[j]]=[order[j],order[i]];}
  let total=0, probed=0, C=ALL; const gs=[],ks=[];
  for(const d of order){ if(total===4||probed===9) break; const g=d*1111, k=F[g*N+s]; probed++; gs.push(g); ks.push(k); if(k===4) return [gs,ks]; total+=k; C=filt(C,g,k); }
  const Cms=C; const arr=[];
  for(let t=0;t<300;t++){ let pool=Cms; if(mem!==undefined){ for(const [g,k] of arr.slice(-mem)) pool=filt(pool,g,k); } else pool=C;
    const g = rng()<ps ? Cms[ri(Cms.length)] : pool[ri(pool.length)], k=F[g*N+s]; gs.push(g); ks.push(k); if(k===4) return [gs,ks];
    arr.push([g,k]); C=filt(C,g,k); }
  return [gs,ks]; }

function summarize(name, games, play){ const T=[], S=[]; for(let i=0;i<games;i++){ const [gs,ks]=play(ri(N)); T.push(gs.length); S.push(scoreSeq(gs,ks)); }
  T.sort((a,b)=>a-b); S.sort((a,b)=>a-b); const q=(a,p)=>a[Math.min(a.length-1,Math.floor(p*a.length))], mean=a=>+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(2);
  const le=t=>+(T.filter(x=>x<=t).length/T.length).toFixed(3);
  console.log(JSON.stringify({name, mean:mean(T), med:q(T,.5), p90:q(T,.9), max:T[T.length-1], le10:le(10), le12:le(12), le15:le(15), score_med:q(S,.5), score_p75:q(S,.75), score_p90:q(S,.9)}));
  return T; }

// Noob tuning candidates (target: mean ~15, so a methodical beginner can win)
const out = {};
for (const ps of [0.7, 0.85, 1.0]) out['noob_sloppy'+ps] = summarize('noob census + sloppy '+ps, 6000, s=>noob(s,ps));
out.noob_mem1 = summarize('noob census + remembers last 1 arrangement clue', 6000, s=>noob(s,0,1));
out.noob_mem1_s30 = summarize('noob census + last-1 memory + 30% sloppy', 6000, s=>noob(s,0.3,1));
summarize('pro (scoring reference)', 6000, pro);
summarize('noob sloppy 0.3 (scoring reference)', 6000, s=>noob(s,0.3));

// Mega Pro streak behaviour (exact tree over all 10k secrets): how often would it chain clicks against you?
let reach3=0, reach4=0, duds=0, picks=0, lead=0;
(function rec(C, seq){ const g=bestGuess(C), row=g*N, b=[[],[],[],[],[]]; for(let i=0;i<C.length;i++) b[F[row+C[i]]].push(C[i]);
  if(b[4].length){ const pre=seq; let s=0,m=0,f3=-1; pre.forEach((k,j)=>{ if(k>0){s++; if(s===3&&f3<0) f3=j;} else s=0; m=Math.max(m,s); if(k===0) duds++; }); picks+=pre.length; if(m>=3){reach3++; lead+=pre.length-f3;} if(m>=4) reach4++; }
  for(let k=0;k<4;k++) if(b[k].length) rec(Int32Array.from(b[k]), seq.concat([k])); })(ALL, []);
console.log(JSON.stringify({name:'mega streaks', dudRate:+(duds/picks).toFixed(3), pReach3:+(reach3/N).toFixed(3), pReach4:+(reach4/N).toFixed(3), picksLeftAfterStreak3:+(lead/reach3).toFixed(2)}));

// Targeted Blindfold late: at pick 7 remove the rival's highest-click clue
function playTB(strategy, s){ let C=ALL; const clues=[]; const memo=playTB.memo||(playTB.memo=new Map()); let key='';
  for(let t=1;t<=60;t++){ let g; if(strategy==='mega'){ g=memo.get(key); if(g===undefined){ g=bestGuess(C); memo.set(key,g);} } else g=C[ri(C.length)];
    const k=F[g*N+s]; if(k===4) return t; clues.push([g,k]); C=filt(C,g,k); key+='|'+g+':'+k;
    if(t===7){ let j=0; clues.forEach((c,i)=>{ if(c[1]>clues[j][1]) j=i; }); clues.splice(j,1); C=ALL; for(const [cg,ck] of clues) C=filt(C,cg,ck); key+='B'+j; } }
  return 61; }
for (const st of ['pro','mega']) { const T=[]; for(let i=0;i<(st==='mega'?1500:8000);i++) T.push(playTB(st, ri(N))); console.log(JSON.stringify({name:st+' + targeted blindfold@7', mean:+(T.reduce((a,b)=>a+b,0)/T.length).toFixed(2)})); }
require('fs').writeFileSync('sim3_out.json', JSON.stringify(Object.fromEntries(Object.entries(out).map(([k,T])=>[k, Array.from({length:30},(_,i)=>+(T.filter(x=>x<=i+1).length/T.length).toFixed(4))]))));
