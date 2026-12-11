// 利きの計算と問題づくりのテスト (node --test)
// マスの番号は 行*9 + 列。列 0 が 9筋、行 0 が 一段目。たとえば 5五 は 4*9+4 = 40
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./core.js');

const sq = (suji, dan) => (dan - 1) * 9 + (9 - suji);
const board = (pieces) => { const b = Array(81).fill(null); for (const [s, p] of pieces) b[s] = p; return b; };
const enemy = (k) => ({ k, e: 1 });
const king = { k: '王', me: 1 };
const sorted = (set) => [...set].sort((a, b) => a - b);

test('角はななめにどこまでも利く (5五から 16 マス)', () => {
  const s = sq(5, 5), b = board([[s, enemy('角')]]);
  assert.equal(C.attacks(b, s).size, 16);
});

test('飛び駒は駒に当たると止まり、そのマスには利いている', () => {
  const s = sq(5, 5), b = board([[s, enemy('角')], [sq(6, 4), king]]);
  const a = C.attacks(b, s);
  assert.ok(a.has(sq(6, 4)));
  assert.ok(!a.has(sq(7, 3)));
});

test('相手の桂馬は 2 つ下の左右にとぶ (5三 → 6五・4五)', () => {
  const s = sq(5, 3), b = board([[s, enemy('桂')]]);
  assert.deepEqual(sorted(C.attacks(b, s)), sorted([sq(6, 5), sq(4, 5)]));
});

test('相手の金は 6 マスに利く (5三)', () => {
  const s = sq(5, 3), b = board([[s, enemy('金')]]);
  const want = [sq(4, 3), sq(6, 3), sq(5, 2), sq(5, 4), sq(6, 4), sq(4, 4)];
  assert.deepEqual(sorted(C.attacks(b, s)), sorted(want));
});

test('相手の香車は下へどこまでも利く', () => {
  const s = sq(5, 1), b = board([[s, enemy('香')]]);
  const want = [2, 3, 4, 5, 6, 7, 8, 9].map((d) => sq(5, d));
  assert.deepEqual(sorted(C.attacks(b, s)), sorted(want));
});

test('角の王手から、にげられるマスとにげられないマスを正しく分ける', () => {
  const K = sq(5, 5), b = board([[K, king], [sq(3, 3), enemy('角')]]);
  const ok = C.nbrs(K).filter((E) => C.safe(b, K, E));
  assert.deepEqual(sorted(ok), sorted([sq(6, 4), sq(5, 4), sq(6, 5), sq(4, 5), sq(5, 6), sq(4, 6)]));
  // 王手の駒の通り道のつづき (6六) と、もう 1 本のななめ (4四) はだめ
  assert.ok(!C.safe(b, K, sq(6, 6)));
  assert.ok(!C.safe(b, K, sq(4, 4)));
});

test('守られていない相手の駒はとってにげてよい / 守られていればだめ', () => {
  const K = sq(5, 5);
  const free = board([[K, king], [sq(5, 4), enemy('金')]]);
  assert.ok(C.safe(free, K, sq(5, 4)));
  const guarded = board([[K, king], [sq(5, 4), enemy('金')], [sq(5, 1), enemy('香')]]);
  assert.ok(!C.safe(guarded, K, sq(5, 4)));
});

test('問題づくり: どの駒でも、王手がかかっていて、にげ道が必ずあり、駒の数が合う', () => {
  const kinds = [['角'], ['飛'], ['桂'], ['香'], ['銀'], ['金'], ['角', '飛', '桂', '香', '銀', '金']];
  let made = 0;
  for (const ks of kinds) {
    for (let n = 1; n <= 30; n++) {
      const g = C.makeBoard(n, ks, C.mulberry32(n * 7919 + ks.length));
      if (!g) continue; // 置ききれないほど多いときは null (ゲームでは「もう置けないほどよけた！」)
      made++;
      const enemies = g.b.filter((p) => p && p.e);
      assert.equal(enemies.length, n, `${ks} ${n}枚`);
      assert.ok(enemies.every((p) => ks.includes(p.k)));
      assert.ok(C.hitters(g.b, g.K).length > 0, `${ks} ${n}枚: 王手がかかっている`);
      assert.ok(C.nbrs(g.K).some((E) => C.safe(g.b, g.K, E)), `${ks} ${n}枚: にげ道がある`);
      // 桂馬は 7 段目より下、香車は 8 段目より下には置かない (動けない所)
      g.b.forEach((p, i) => { if (p && p.e) assert.ok(C.okRow(p.k, i)); });
    }
  }
  assert.ok(made >= 200, `作れた問題 ${made}`);
});
