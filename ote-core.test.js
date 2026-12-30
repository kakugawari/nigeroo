// 王手になったら負け将棋: ルールと相手の考えのテスト
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('./ote-core.js');
const { mulberry32 } = require('./core.js');
const sq = (s, d) => (d - 1) * 9 + 9 - s;
const mv = (a, z, p = 0) => z | a << 7 | p << 14;
const drop = (t, z) => z | (81 + t) << 7;

function perft(g, d) { let n = 0; for (const m of g.legal()) { g.make(m); n += d > 1 ? perft(g, d - 1) : 1; g.unmake(); } return n; }

test('指せる手の数が、本将棋の初期局面の知られた値と合う (30 / 900 / 25470)', () => {
  assert.deepEqual([1, 2, 3].map((d) => perft(new O.Game(), d)), [30, 900, 25470]);
});

test('でたらめに指しても、王手できる手の見つけ方と、局面の番号がくるわない', () => {
  const R = mulberry32(7);
  for (let t = 0; t < 40; t++) {
    const g = new O.Game();
    for (let i = 0; i < 120; i++) {
      const L = g.legal(), wins = L.filter((m) => { g.make(m); const c = g.isCheck(); g.unmake(); return c; }), w = g.winMove();
      assert.equal(!!w, wins.length > 0);
      if (w) assert.ok(wins.includes(w));
      const k = g.key(); g.rehash(); assert.equal(g.key(), k);
      const calm = L.filter((m) => !wins.includes(m)); if (!calm.length) break;
      g.make(calm[Math.floor(R() * calm.length)]);
    }
  }
});

test('▲7六歩 △3四歩 なら ▲3三角成 で王手になる', () => {
  const g = O.fromMoves([mv(sq(7, 7), sq(7, 6)), mv(sq(3, 3), sq(3, 4))]);
  const m = mv(sq(8, 8), sq(3, 3), 1);
  assert.ok(g.legal().includes(m));
  g.make(m); assert.ok(g.isCheck());
  assert.deepEqual(g.hitters(g.king[-1], 1), [sq(3, 3)]);
});

test('二歩は指せない・自分から王手になる手は指せない', () => {
  const g = new O.Game(); g.hand[1][1] = 1; g.rehash();
  assert.ok(!g.legal().some((m) => ((m >> 7) & 127) === 82), 'どの筋にも歩があるので打てない');
  const h = new O.Game(); h.b.fill(0); h.b[sq(5, 9)] = 8; h.b[sq(5, 1)] = -8; h.b[sq(4, 1)] = -7; h.rehash();
  assert.ok(!h.legal().some((m) => (m & 127) % 9 === 9 - 4), '飛車の利いている 4 筋へは動けない');
});

test('ふつう・つよいは、王手できるときは必ず王手し、できるだけ王手されない手を指す', () => {
  const g = O.fromMoves([mv(sq(7, 7), sq(7, 6)), mv(sq(3, 3), sq(3, 4))]);
  for (const lv of ['normal', 'hard']) { const m = O.think(g, lv, { ms: 300 }); g.make(m); assert.ok(g.isCheck()); g.unmake(); }
  const h = O.fromMoves([mv(sq(7, 7), sq(7, 6))]); // つぎに 3三角成 の王手がある
  assert.ok(h.threat());
  for (const lv of ['normal', 'hard']) for (let i = 0; i < 4; i++) { h.make(O.think(h, lv, { ms: 300 })); assert.equal(h.winMove(), 0); h.unmake(); }
});

test('強さの順: ふつうは、よわいに勝ちこす', () => {
  const R = mulberry32(3); let w = 0; const N = 12;
  for (let i = 0; i < N; i++) {
    const g = new O.Game(), nm = i % 2 ? 1 : -1;
    for (let p = 0; p < 200; p++) {
      const t = g.turn, m = O.think(g, t === nm ? 'normal' : 'easy', { ms: 200, rnd: R });
      if (!m) { if (t !== nm) w++; break; }
      g.make(m); assert.ok(g.selfOk());
      if (g.isCheck()) { if (t === nm) w++; break; }
    }
  }
  assert.ok(w >= 8, `${w}/${N}`);
});
