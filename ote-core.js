/*!
 * ote-core.js — 「王手になったら負け将棋」のルールと相手 (CPU) の考え。DOM を触らないので node でテストできる。
 * ブラウザでは window.Ote、node からは require()、Worker の中では考える係 (postMessage) として動く。
 *
 * ルール: 動かし方・成り・持ち駒・二歩は本将棋と同じ。先に王手をかけた方の勝ち (= 王手されたら負け)。
 * 自分から王手になる手 (相手の利きに王が入る・守りの駒が離れる) は指せない。指せる手が無くなっても負け。
 *
 * 盤は 81 マス (0 = 9一、80 = 1九)。先手の駒は正、後手の駒は負の数。先手 = 1、後手 = -1。
 * 手は 1 つの数: 行き先 | もとのマス<<7 | 成り<<14。打つ手は、もとのマス = 81 + 駒の種類。
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && typeof module.exports === 'object') module.exports = api;
  else root.Ote = api;
  // Worker として読みこまれたとき
  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage = (e) => {
      const d = e.data, g = api.fromMoves(d.moves);
      root.postMessage({ id: d.id, move: api.think(g, d.level) });
    };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const FU = 1, KY = 2, KE = 3, GI = 4, KI = 5, KA = 6, HI = 7, OU = 8;
  // 成ると +8 (と9 杏10 圭11 全12 馬14 龍15)
  const NAME = ['', '歩', '香', '桂', '銀', '金', '角', '飛', '王', 'と', '杏', '圭', '全', '', '馬', '龍'];
  const LONG = ['', '歩', '香車', '桂馬', '銀', '金', '角', '飛車', '王将', 'と金', '成香', '成桂', '成銀', '', '馬', '龍'];

  // 方向 (先手から見て): 0 前 1 後 2 左 3 右 4 左前 5 右前 6 左後 7 右後
  const DR = [-1, 1, 0, 0, -1, -1, 1, 1], DC = [0, 0, -1, 1, -1, 1, -1, 1];
  const FLIP = [1, 0, 2, 3, 6, 7, 4, 5]; // 後手はたてが反対
  const STEP = [], SLIDE = [];
  const gold = [0, 1, 2, 3, 4, 5], all = [0, 1, 2, 3, 4, 5, 6, 7];
  STEP[FU] = [0]; STEP[KY] = []; STEP[KE] = []; STEP[GI] = [0, 4, 5, 6, 7]; STEP[KI] = gold; STEP[KA] = []; STEP[HI] = []; STEP[OU] = all;
  STEP[9] = STEP[10] = STEP[11] = STEP[12] = gold; STEP[14] = [0, 1, 2, 3]; STEP[15] = [4, 5, 6, 7];
  for (let i = 0; i < 16; i++) SLIDE[i] = [];
  SLIDE[KY] = [0]; SLIDE[KA] = SLIDE[14] = [4, 5, 6, 7]; SLIDE[HI] = SLIDE[15] = [0, 1, 2, 3];

  // RAY[マス][方向] = その方向のマスを近い順に
  const RAY = [], KN = { 1: [], '-1': [] };
  for (let s = 0; s < 81; s++) {
    const r0 = s / 9 | 0, c0 = s % 9;
    RAY.push(DR.map((dr, d) => {
      const o = []; let r = r0 + dr, c = c0 + DC[d];
      while (r >= 0 && r < 9 && c >= 0 && c < 9) { o.push(r * 9 + c); r += dr; c += DC[d]; }
      return o;
    }));
    for (const side of [1, -1]) {
      const r = r0 - 2 * side;
      KN[side].push([-1, 1].filter((d) => r >= 0 && r < 9 && c0 + d >= 0 && c0 + d < 9).map((d) => r * 9 + c0 + d));
    }
  }
  const STEPSET = STEP.map((a) => { const m = new Uint8Array(8); (a || []).forEach((d) => { m[d] = 1; }); return m; });
  const SLIDESET = SLIDE.map((a) => { const m = new Uint8Array(8); a.forEach((d) => { m[d] = 1; }); return m; });

  // 同じ局面かどうかを見分ける番号 (Zobrist)
  let seed = 20261230;
  const rnd53 = () => { let v = 0; for (let i = 0; i < 2; i++) { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); v = i ? [v, (t ^ (t >>> 14)) | 0] : (t ^ (t >>> 14)) | 0; } return v; };
  const Z = Array.from({ length: 81 }, () => Array.from({ length: 31 }, rnd53));
  const ZH = [0, 1].map(() => Array.from({ length: 9 }, () => Array.from({ length: 19 }, rnd53)));

  const FIRST = [-KY, -KE, -GI, -KI, -OU, -KI, -GI, -KE, -KY];
  class Game {
    constructor() {
      this.b = new Int8Array(81);
      this.hand = { 1: new Int8Array(9), '-1': new Int8Array(9) };
      this.king = { 1: 76, '-1': 4 };
      this.turn = 1;
      for (let c = 0; c < 9; c++) { this.b[c] = FIRST[c]; this.b[72 + c] = -FIRST[8 - c]; this.b[18 + c] = -FU; this.b[54 + c] = FU; }
      this.b[10] = -HI; this.b[16] = -KA; this.b[64] = KA; this.b[70] = HI;
      this.stack = []; this.rehash();
    }
    rehash() {
      this.h1 = 0; this.h2 = 0;
      for (let s = 0; s < 81; s++) if (this.b[s]) this.x(Z[s][this.b[s] + 15]);
      for (const sd of [1, -1]) for (let t = 1; t < 8; t++) this.x(ZH[sd > 0 ? 0 : 1][t][this.hand[sd][t]]);
    }
    x(z) { this.h1 ^= z[0]; this.h2 ^= z[1]; }
    /** 局面の番号 (手番も入れる) */
    key() { return (this.h1 >>> 0) * 1048576 + ((this.h2 >>> 0) & 0x7ffff) * 2 + (this.turn > 0 ? 1 : 0); }
    setHand(sd, t, n) { const z = ZH[sd > 0 ? 0 : 1][t]; this.x(z[this.hand[sd][t]]); this.hand[sd][t] = n; this.x(z[n]); }

    make(m) {
      const to = m & 127, fr = (m >> 7) & 127, me = this.turn, b = this.b;
      if (fr > 81) {
        const t = fr - 81; this.setHand(me, t, this.hand[me][t] - 1);
        b[to] = me * t; this.x(Z[to][b[to] + 15]); this.stack.push(m, 0);
      } else {
        const p = b[fr], cap = b[to];
        this.x(Z[fr][p + 15]);
        if (cap) { this.x(Z[to][cap + 15]); const a = Math.abs(cap), t = a > 8 ? a - 8 : a; if (t !== OU) this.setHand(me, t, this.hand[me][t] + 1); }
        b[fr] = 0; b[to] = (m >> 14) & 1 ? p + 8 * me : p; this.x(Z[to][b[to] + 15]);
        if (p === OU * me) this.king[me] = to;
        this.stack.push(m, cap);
      }
      this.turn = -me;
    }
    unmake() {
      const cap = this.stack.pop(), m = this.stack.pop(), to = m & 127, fr = (m >> 7) & 127, b = this.b, me = this.turn = -this.turn;
      this.x(Z[to][b[to] + 15]);
      if (fr > 81) { b[to] = 0; const t = fr - 81; this.setHand(me, t, this.hand[me][t] + 1); return; }
      const p = (m >> 14) & 1 ? b[to] - 8 * me : b[to];
      b[fr] = p; this.x(Z[fr][p + 15]); b[to] = cap;
      if (cap) { this.x(Z[to][cap + 15]); const a = Math.abs(cap), t = a > 8 ? a - 8 : a; if (t !== OU) this.setHand(me, t, this.hand[me][t] - 1); }
      if (p === OU * me) this.king[me] = fr;
    }
    /** マス s に、by の駒が利いているか */
    hit(s, by) {
      const b = this.b, R = RAY[s];
      for (let d = 0; d < 8; d++) {
        // s から d へ見て最初の駒。その駒から s への向きは反対なので、by が先手なら FLIP でなく「逆向き」になる
        const ray = R[d], n = ray.length;
        for (let i = 0; i < n; i++) {
          const p = b[ray[i]] * by;
          if (!p) continue;
          if (p > 0) { const q = by > 0 ? BACK[d] : BACKF[d]; if (SLIDESET[p][q] || (!i && STEPSET[p][q])) return true; }
          break;
        }
      }
      for (const q of KN[-by][s]) if (b[q] === KE * by) return true;
      return false;
    }
    /** 王手をかけている駒のマス (画面でビームを出すのに使う) */
    hitters(s, by) {
      const o = [];
      for (let i = 0; i < 81; i++) if (this.b[i] * by > 0 && this.reach(i).includes(s)) o.push(i);
      return o;
    }
    /** マス i の駒が利いているマス */
    reach(i) {
      const v = this.b[i], sd = v > 0 ? 1 : -1, p = Math.abs(v), o = [];
      if (p === KE) return KN[sd][i].slice();
      for (const d0 of STEP[p]) { const s = RAY[i][sd > 0 ? d0 : FLIP[d0]][0]; if (s !== undefined) o.push(s); }
      for (const d0 of SLIDE[p]) for (const s of RAY[i][sd > 0 ? d0 : FLIP[d0]]) { o.push(s); if (this.b[s]) break; }
      return o;
    }
    /** 盤の駒を動かす手 (王手になるかはまだ見ない)。full = 成らない手も全部出す */
    boardMoves(full) {
      const b = this.b, me = this.turn, out = [];
      for (let i = 0; i < 81; i++) {
        if (b[i] * me <= 0) continue;
        const p = b[i] * me, fz = me > 0 ? i < 27 : i > 53;
        for (const s of this.reach(i)) {
          if (b[s] * me > 0) continue;
          const base = s | i << 7, row = me > 0 ? s / 9 | 0 : 8 - (s / 9 | 0);
          if (p < 8 && p !== KI && (fz || row < 3)) {
            out.push(base | 1 << 14);
            if (row < 1 && (p === FU || p === KY) || row < 2 && p === KE) continue;
            if (!full && (p === FU || p === KA || p === HI)) continue;
          }
          out.push(base);
        }
      }
      return out;
    }
    drops() {
      const b = this.b, me = this.turn, h = this.hand[me], out = [];
      let any = false; for (let t = 1; t < 8; t++) if (h[t]) any = true;
      if (!any) return out;
      const nifu = new Uint8Array(9);
      if (h[FU]) for (let i = 0; i < 81; i++) if (b[i] === FU * me) nifu[i % 9] = 1;
      for (let s = 0; s < 81; s++) {
        if (b[s]) continue;
        const row = me > 0 ? s / 9 | 0 : 8 - (s / 9 | 0);
        for (let t = 1; t < 8; t++) {
          if (!h[t] || (t === FU && (row < 1 || nifu[s % 9])) || (t === KY && row < 1) || (t === KE && row < 2)) continue;
          out.push(s | (81 + t) << 7);
        }
      }
      return out;
    }
    /** 指した側の王に利きが当たっていないか (make のあとに見る) */
    selfOk() { return !this.hit(this.king[-this.turn], this.turn); }
    /** 指された側の王に王手がかかっているか (make のあとに見る) */
    isCheck() { return this.hit(this.king[this.turn], -this.turn); }
    legal() { return [...this.boardMoves(true), ...this.drops()].filter((m) => { this.make(m); const ok = this.selfOk(); this.unmake(); return ok; }); }
    /** 手番の側が、いますぐ王手をかけられるか。かけられる手を 1 つ返す (無ければ 0) */
    winMove() {
      const me = this.turn, k = this.king[-me], h = this.hand[me];
      let any = false; for (let t = 1; t < 8; t++) if (h[t]) any = true;
      if (any) { // 打つ王手: 相手の王から見て、利かせられる空きマスがあるか
        const b = this.b;
        for (let d = 0; d < 8; d++) {
          const ray = RAY[k][d], q = me > 0 ? BACK[d] : BACKF[d];
          for (let i = 0; i < ray.length; i++) {
            const s = ray[i]; if (b[s]) break;
            const row = me > 0 ? s / 9 | 0 : 8 - (s / 9 | 0);
            for (let t = 1; t < 8; t++) {
              if (!h[t] || !(SLIDESET[t][q] || (!i && STEPSET[t][q])) || (t < 3 && row < 1)) continue;
              if (t === FU) { let two = false; for (let r = s % 9; r < 81; r += 9) if (b[r] === FU * me) two = true; if (two) continue; }
              return s | (81 + t) << 7;
            }
          }
        }
        if (h[KE]) for (const s of KN[-me][k]) if (!b[s] && (me > 0 ? s > 17 : s < 63)) return s | (81 + KE) << 7;
      }
      for (const m of this.boardMoves(false)) {
        this.make(m); const w = this.isCheck() && this.selfOk(); this.unmake();
        if (w) return m;
      }
      return 0;
    }
    /** 相手に手番をわたしたら王手される状態か。その手を返す (無ければ 0) */
    threat() { this.turn = -this.turn; const m = this.winMove(); this.turn = -this.turn; return m; }
  }
  // 見ている方向 d にいる駒から、こちらへの向き。先手の駒 = BACK、後手の駒 = BACKF
  const BACK = [1, 0, 3, 2, 7, 6, 5, 4], BACKF = BACK.map((d) => FLIP[d]);

  function fromMoves(ms) { const g = new Game(); ms.forEach((m) => g.make(m)); return g; }

  /* ---------- 考える ---------- */
  const VAL = [0, 1, 3, 4, 5, 6, 9, 10, 0, 4, 5, 6, 6, 0, 13, 14];
  const HVAL = [0, 2, 5, 6, 7, 8, 11, 12];
  const NEAR = [0, 8, 8, 6, 5, 3, 2, 1, 0];
  const DIST = Array.from({ length: 81 }, (_, a) => Uint8Array.from({ length: 81 }, (_, c) => Math.max(Math.abs((a / 9 | 0) - (c / 9 | 0)), Math.abs(a % 9 - c % 9))));
  const WIN = 10000;
  function evaluate(g, near) { // 手番の側から見た点
    let v = 0; const b = g.b, me = g.turn;
    for (let i = 0; i < 81; i++) {
      const p = b[i]; if (!p) continue;
      const sd = p > 0 ? 1 : -1, t = p * sd;
      // 相手の王に近い駒ほど少し高く見る (ふつう だけ。無いと飛車を行ったり来たりさせて攻めない。
      // つよい に入れると、前の版に 5 勝 15 敗と弱くなった)
      v += sd * (VAL[t] * 10 + (!near || t === OU ? 0 : NEAR[DIST[g.king[-sd]][i]] * (t === FU ? 1 : 2)));
    }
    for (let t = 1; t < 8; t++) v += (g.hand[1][t] - g.hand[-1][t]) * HVAL[t] * 10;
    // 王のまわりの空きすじ: 飛び道具の王手が通りやすいので、少ない方がよい
    v -= open(g, 1) * 4 - open(g, -1) * 4;
    return v * me;
  }
  function open(g, sd) { let n = 0; const R = RAY[g.king[sd]]; for (let d = 0; d < 8; d++) for (const s of R[d]) { if (g.b[s]) break; n++; } return n; }

  const STOP = {};
  function think(g, level, opt) {
    const R = (opt && opt.rnd) || Math.random, pick = (a) => a[Math.floor(R() * a.length)];
    const legal = g.legal();
    if (!legal.length) return 0;
    const w = g.winMove();
    // よわい: ときどき王手を見のがし、あぶない手も指す
    if (level === 'easy') {
      if (w && R() < 0.75) return w;
      const calm = legal.filter((m) => m !== w);
      const safe = calm.filter((m) => { g.make(m); const bad = g.winMove(); g.unmake(); return !bad; });
      const pool = safe.length && R() < 0.8 ? safe : calm.length ? calm : legal;
      const sc = pool.map((m) => { g.make(m); const s = -evaluate(g) + R() * 60; g.unmake(); return [s, m]; }).sort((a, c) => c[0] - a[0]);
      return pick(sc.slice(0, 4))[1];
    }
    if (w) return w;
    const hard = level === 'hard', ms = (opt && opt.ms) || (hard ? 2600 : 700), t0 = Date.now();
    let end = t0 + ms * (hard ? 0.45 : 1);
    if (hard) { // まず、王手をねらい続けて必ず勝てる手があるか
      const s = solveRoot(g, 6, end);
      if (s.win) return s.move;
    }
    end = t0 + ms;
    const maxD = hard ? 6 : 2, tt = new Map(); let n = 0;
    const search = (d, a, bt, ply) => {
      if ((++n & 63) === 0 && Date.now() > end) throw STOP;
      if (g.winMove()) return WIN - ply;
      if (d === 0) return evaluate(g, !hard);
      const k = g.key(), e = tt.get(k);
      if (e && e.d >= d && (e.f === 0 || (e.f === 1 && e.v >= bt) || (e.f === 2 && e.v <= a))) return e.v;
      const list = order(g, e ? e.m : 0), a0 = a; let best = -WIN + ply + 1, bm = 0;
      for (const m of list) {
        g.make(m);
        if (!g.selfOk()) { g.unmake(); continue; }
        let v; try { v = -search(d - 1, -bt, -a, ply + 1); } finally { g.unmake(); }
        if (v > best || !bm) { best = v; bm = m; }
        if (v > a) a = v;
        if (a >= bt) break;
      }
      tt.set(k, { d, v: best, m: bm, f: best >= bt ? 1 : best <= a0 ? 2 : 0 });
      return best;
    };
    let root = legal.map((m) => ({ m, v: 0 })), done = null;
    for (let i = root.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [root[i], root[j]] = [root[j], root[i]]; }
    try {
      for (let d = 1; d <= maxD; d++) {
        let a = -Infinity;
        for (const r of root) {
          g.make(r.m);
          try { r.nv = -search(d - 1, -Infinity, -(a === -Infinity ? a : a - (hard ? 0 : 25)), 1); } finally { g.unmake(); }
          if (r.nv > a) a = r.nv;
        }
        root.forEach((r) => { r.v = r.nv; }); root.sort((x, y) => y.v - x.v); done = root.slice();
        if (root[0].v > WIN - 100 || root[0].v < -WIN + 100) break;
      }
    } catch (e) { if (e !== STOP) throw e; }
    if (!done) return pick(legal);
    if (!hard) { const t = done.filter((r) => r.v >= done[0].v - 20); return pick(t).m; }
    // つよい: 上から順に、相手に「必ず勝てる手順」ができない手を選ぶ
    const lim = Date.now() + 1200;
    for (const r of done.slice(0, 12)) {
      if (Date.now() > lim || r.v < -WIN + 100) break;
      g.make(r.m); const s = solveRoot(g, 3, Math.min(lim, Date.now() + 400)); g.unmake();
      if (!s.win) return r.m;
    }
    return done[0].m;
  }
  function order(g, first) {
    const b = g.b, sc = (m) => { if (m === first) return 1e6; const fr = (m >> 7) & 127, cap = Math.abs(b[m & 127]); return (cap ? 100 + VAL[cap] * 10 : 0) + ((m >> 14) & 1 ? 50 : 0) - (fr > 81 ? 5 : 0); };
    return [...g.boardMoves(false), ...g.drops()].map((m) => [sc(m), m]).sort((x, y) => y[0] - x[0]).map((x) => x[1]);
  }
  /** 「次に王手」をねらい続けて必ず勝てるか。n 回ねらうまで読む */
  function solveRoot(g, n, end) {
    const memo = new Map(); let cnt = 0;
    const att = (d) => { // 攻める側の番。勝てる手を返す
      const w = g.winMove(); if (w) return w;
      if (d <= 0) return 0;
      const k = g.key(), e = memo.get(k);
      if (e && (e.m || e.d >= d)) return e.m;
      if ((++cnt & 15) === 0 && Date.now() > end) throw STOP;
      let res = 0;
      for (const m of order(g, 0)) {
        g.make(m);
        let ok = false;
        try { ok = g.selfOk() && !!g.threat() && !g.winMove() && allLose(d); } finally { g.unmake(); }
        if (ok) { res = m; break; }
      }
      memo.set(k, { d, m: res });
      return res;
    };
    const allLose = (d) => { // 受ける側の番。どう受けても負けか
      for (const m of order(g, 0)) {
        g.make(m);
        let bad = true;
        try { if (g.selfOk()) bad = !!att(d - 1); } finally { g.unmake(); }
        if (!bad) return false;
      }
      return true;
    };
    try {
      for (let d = 1; d <= n; d++) { const m = att(d); if (m) return { win: true, move: m, depth: d }; }
    } catch (e) { if (e !== STOP) throw e; return { win: false, timeout: true }; }
    return { win: false };
  }

  const KAN = '一二三四五六七八九';
  function label(m, p) { const to = m & 127; return `${9 - to % 9}${KAN[to / 9 | 0]}${NAME[Math.abs(p)]}${(m >> 14) & 1 ? '成' : ''}${((m >> 7) & 127) > 81 ? '打' : ''}`; }

  return { Game, fromMoves, think, solveRoot, evaluate, label, NAME, LONG };
});
