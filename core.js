/*!
 * core.js — 利きの計算と問題づくり。DOM を触らないので node でテストできる。
 * ブラウザでは window.Core、node からは require() で使う。
 *
 * 盤は 81 マスの配列 (0 = 9一、8 = 1一、80 = 1九)。駒は {k:'角', e:1} (相手) / {k:'王', me:1} (自分)。
 * 相手 (後手) は上から下へ攻めてくるので、先手向きの動き (MV) のたての向きを反対にして使う。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && typeof module.exports === 'object') module.exports = factory();
  else root.Core = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
const D=[[-1,-1],[-1,1],[1,-1],[1,1]],O=[[-1,0],[1,0],[0,-1],[0,1]];
// 先手(下から上)向きの動き。相手(後手)はたての向きを反対にして使う
const MV={角:{s:D,t:[]},飛:{s:O,t:[]},香:{s:[[-1,0]],t:[]},桂:{s:[],t:[[-2,-1],[-2,1]],j:1},銀:{s:[],t:[[-1,-1],[-1,0],[-1,1],[1,-1],[1,1]]},金:{s:[],t:[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,0]]}};
const inB=(r,c)=>r>=0&&r<9&&c>=0&&c<9;
/* 利きの計算 */
function attacks(b,i){ // マスiにいる相手の駒が利いているマス
  const p=b[i],m=MV[p.k],r0=i/9|0,c0=i%9,out=new Set();
  for(const[dr,dc]of m.s){let r=r0-dr,c=c0+dc;while(inB(r,c)){out.add(r*9+c);if(b[r*9+c])break;r-=dr;c+=dc}}
  for(const[dr,dc]of m.t){const r=r0-dr,c=c0+dc;if(inB(r,c))out.add(r*9+c)}
  return out;
}
const hitters=(b,sq)=>b.map((p,i)=>p&&p.e&&attacks(b,i).has(sq)?i:-1).filter(i=>i>=0);
function moveKing(b,K,E){const n=b.slice();n[E]=n[K];n[K]=null;return n}
const nbrs=K=>{const r=K/9|0,c=K%9,o=[];for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if((dr||dc)&&inB(r+dr,c+dc))o.push((r+dr)*9+c+dc);return o};
const safe=(b,K,E)=>!(b[E]&&!b[E].e)&&hitters(moveKing(b,K,E),E).length===0;
const okRow=(k,i)=>!((k==='桂'&&(i/9|0)>6)||(k==='香'&&(i/9|0)>7));

/* 問題づくり: 王手がかかっていて、にげられるマスが必ず1つはある */
function makeBoard(n,kinds,rng){
  const rnd=rng||Math.random,R=m=>Math.floor(rnd()*m),pick=a=>a[R(a.length)];
  for(let tries=0;tries<400;tries++){
    const b=Array(81).fill(null),K=R(81);b[K]={k:'王',me:1};
    const ns=nbrs(K),E=pick(ns),sim=()=>moveKing(b,K,E);
    let k=pick(kinds),cand=[];
    for(let i=0;i<81;i++){if(b[i]||i===E||!okRow(k,i))continue;b[i]={k,e:1};if(attacks(b,i).has(K)&&!attacks(sim(),i).has(E))cand.push(i);b[i]=null}
    if(!cand.length)continue;
    b[pick(cand)]={k,e:1};
    let ok=true;
    for(let j=1;j<n&&ok;j++){
      let placed=false;
      for(let t=0;t<300&&!placed;t++){
        const i=R(81),kk=pick(kinds);if(b[i]||i===E||!okRow(kk,i))continue;
        b[i]={k:kk,e:1};
        if(!attacks(sim(),i).has(E)&&hitters(b,K).length)placed=true;else b[i]=null;
      }
      if(!placed)ok=false;
    }
    if(ok&&safe(b,K,E))return{b,K};
  }
  return null;
}

  /** 決まった順番で数を出す乱数 (mulberry32)。テストで問題を固定するのに使う */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  return { MV, inB, attacks, hitters, moveKing, nbrs, safe, okRow, makeBoard, mulberry32 };
});
