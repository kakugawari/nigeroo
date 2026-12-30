/*
 * ブラウザで実際に動かして確かめるテスト。
 *
 *   npm i -D playwright && npm run test:ui
 *
 * 画面まわりの不具合は node のテストでは捕まらない。ここでは本物の
 * ブラウザを立ち上げ、指の操作をそのまま再現して確かめる。
 *
 * ★ アプリを作ったら「ここにアプリごとの確認を足す」に書き足すこと。
 *   直した不具合には、かならず見張り役をここに置く。
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const http = require('node:http');
const fs = require('node:fs');

const PORT = Number(process.env.PORT || 8123);
const URL = `http://localhost:${PORT}/`;
const ROOT = __dirname;
const CHROMIUM = process.env.CHROMIUM_PATH;   // 手元の Chromium を使いたいとき

let passed = 0;
let failed = 0;

function ok(condition, message) {
  if (condition) {
    passed++;
    console.log('  \x1b[32m✓\x1b[0m ' + message);
  } else {
    failed++;
    console.log('  \x1b[31m✗ FAIL\x1b[0m ' + message);
  }
}

function skip(message) {
  console.log('  \x1b[90m- とばした: ' + message + '\x1b[0m');
}

function section(name) {
  console.log('\n' + name);
}

function waitForServer() {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      http.get(URL, (res) => { res.resume(); resolve(); })
        .on('error', () => {
          if (Date.now() - started > 10000) reject(new Error('サーバーが起動しない'));
          else setTimeout(tick, 100);
        });
    };
    tick();
  });
}

/**
 * 何かした直後に、その要素が本来の場所からどれだけずれるかを
 * 1 フレームずつ測る。「置いた瞬間に一瞬とぶ」たぐいの不具合はこれで見つかる。
 *
 * @returns {Promise<number>} 最大のずれ (px)
 */
function measureJump(page, selector, act) {
  return page.evaluate(async ({ sel, code }) => {
    const before = document.querySelector(sel).getBoundingClientRect();
    // eslint-disable-next-line no-new-func
    new Function(code)();
    let worst = 0;
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const el = document.querySelector(sel);
      if (!el) { worst = Infinity; break; }
      const now = el.getBoundingClientRect();
      worst = Math.max(worst, Math.abs(now.left - before.left), Math.abs(now.top - before.top));
    }
    return Math.round(worst);
  }, { sel: selector, code: act });
}

async function run() {
  let chromium;
  let devices;
  try {
    ({ chromium, devices } = require('playwright'));
  } catch (e) {
    console.error('playwright が必要です:  npm i -D playwright');
    process.exit(1);
  }

  const server = spawn(process.execPath, [path.join(ROOT, 'serve.js'), String(PORT)], {
    stdio: 'ignore'
  });
  await waitForServer();

  const browser = await chromium.launch(CHROMIUM ? { executablePath: CHROMIUM } : {});
  const errors = [];

  try {
    // ------------------------------------------------ スマホで開く
    section('スマホで開く');
    const context = await browser.newContext({ ...devices['iPhone 13'] });
    const phone = await context.newPage();
    phone.on('pageerror', (e) => errors.push('スマホ: ' + e.message));
    phone.on('console', (m) => { if (m.type() === 'error') errors.push('スマホ: ' + m.text()); });
    await phone.goto(URL, { waitUntil: 'load' });
    ok(true, 'ページが開く');

    const fit = await phone.evaluate(() => ({
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      title: document.title.trim(),
      painted: document.body.innerText.trim().length + document.querySelectorAll('canvas, svg, img').length
    }));
    ok(fit.wide <= 1, 'スマホ幅で横スクロールが出ない');
    ok(fit.title.length > 0, `ページの名前 (title) がある (${fit.title})`);
    ok(fit.painted > 0, '画面に何か出ている (真っ白ではない)');

    // ホーム画面から開いたとき、時計や電池の帯の下まで描く指定がそろっている
    // (無いと、画面のいちばん上が theme-color の板になる。帯そのものは実機でしか見られない)
    const bar = await phone.evaluate(() => {
      const meta = (n) => (document.querySelector(`meta[name="${n}"]`) || {}).content || '';
      return {
        capable: meta('apple-mobile-web-app-capable'),
        style: meta('apple-mobile-web-app-status-bar-style'),
        cover: /viewport-fit=cover/.test(meta('viewport')),
        theme: meta('theme-color')
      };
    });
    ok(bar.capable === 'yes' && bar.style === 'black-translucent' && bar.cover,
      `ホーム画面から開くと帯の下まで描く指定がある (${JSON.stringify(bar)})`);
    ok(/^#[0-9a-f]{6}$/i.test(bar.theme), `帯の色 (theme-color) が決めてある (${bar.theme})`);

    // ------------------------------------------------ ここにアプリごとの確認を足す
    section('アプリの操作 (iPhone 16 Plus の大きさ 430x932)');
    const big = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const g = await big.newPage();
    g.on('pageerror', (e) => errors.push('ゲーム: ' + e.message));
    g.on('console', (m) => { if (m.type() === 'error') errors.push('ゲーム: ' + m.text()); });
    await g.goto(URL, { waitUntil: 'load' });

    // タイトル: 使う人の描いた絵が背景に出て、あそぶボタンが画面の下すぎない (名人の絵のすぐ下) にある
    const t = await g.evaluate(async () => {
      const bg = getComputedStyle(document.getElementById('titleS')).backgroundImage;
      const r = document.getElementById('start').getBoundingClientRect();
      const top = document.querySelector('#titleS .tbot').getBoundingClientRect().top;
      const rb = document.getElementById('recB').getBoundingClientRect();
      const shown = !!document.querySelector('#titleS .tbot .hi');
      const big = document.querySelector('#rPc .it.on').getBoundingClientRect().height;
      const fs = parseFloat(getComputedStyle(document.querySelector('#rPc .it.on')).fontSize);
      const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth); i.onerror = () => res(0); i.src = 'title.jpg'; });
      return { bg, bottom: r.bottom, top, img, recW: rb.width, recH: rb.height, recTop: rb.top, shown, big, fs };
    });
    ok(/title\.jpg/.test(t.bg) && t.img > 0, `タイトルの絵が読みこめる (幅 ${t.img})`);
    ok(t.bottom <= 932 * 0.86, `あそぶボタンが画面の下すぎない (下端 ${Math.round(t.bottom)} / 932)`);
    ok(!t.shown, 'タイトル画面にハイスコアと称号を出さない');
    ok(t.recW > 0 && t.recW <= 90 && t.recH <= 40 && t.recTop < 932 * 0.2, `きろくボタンが右上に小さくある (${Math.round(t.recW)}x${Math.round(t.recH)})`);
    ok(t.top >= 932 * 0.5, `リールとあそぶが画面の半分より下にある (上端 ${Math.round(t.top)})`);
    ok(t.big >= 50 && t.fs >= 26, `相手の駒のリールが大きい (1 行 ${Math.round(t.big)}px / 字 ${t.fs}px)`);
    ok(t.top >= 932 * 0.42, `ボタンやリールが名人の絵にかぶらない (上端 ${Math.round(t.top)})`);

    // ドラムリール: 回すと止まったものがえらばれ、タップでもえらべる
    const onText = (id) => g.locator(`#${id} .it.on`).textContent();
    ok((await g.locator('#rPc .it').count()) === 7 && (await g.locator('#rRl .it').count()) === 3, 'リールに相手の駒 7 つ・ルール 3 つがならぶ');
    ok((await onText('rPc')) === '角', `はじめは角がえらばれている (${await onText('rPc')})`);
    await g.evaluate(() => document.getElementById('rPc').scrollTo({ top: 52 }));
    await g.waitForTimeout(500);
    ok((await onText('rPc')) === '飛車', `リールを 1 つ回すと飛車になる (${await onText('rPc')})`);
    await g.locator('#rRl .it[data-i="1"]').tap();
    await g.waitForTimeout(700);
    ok((await onText('rRl')) === '30秒アタック', `ルールをタップでえらべる (${await onText('rRl')})`);
    ok(await g.evaluate(() => document.getElementById('rTmC').classList.contains('off')), 'アタックのときは 1問の時間 のリールがうすくなる');
    ok(Math.abs(await g.evaluate(() => document.getElementById('rRl').scrollTop) - 52) < 2, `えらんだものがまん中の枠に止まる (${await g.evaluate(() => document.getElementById('rRl').scrollTop)})`);
    await g.locator('#rRl .it[data-i="0"]').tap();
    await g.locator('#rPc .it[data-i="0"]').tap();
    await g.waitForTimeout(700);
    ok((await onText('rPc')) === '角' && (await onText('rRl')) === 'ライフ3つ', `角・ライフ3つにもどせる (${await onText('rPc')}・${await onText('rRl')})`);
    ok(!(await g.evaluate(() => document.getElementById('rTmC').classList.contains('off'))), 'ライフ3つでは 1問の時間 のリールが使える');
    await g.locator('#recB').tap();
    ok(await g.locator('#recS').isVisible(), 'きろくが開く');
    ok((await g.locator('#recList span').count()) === 7 && (await g.locator('#recSub').textContent()).startsWith('角'), `きろくに駒ごとの記録がならぶ (${await g.locator('#recSub').textContent()})`);
    await g.locator('#recOk').tap();
    ok(!(await g.locator('#recS').isVisible()), 'きろくが閉じる');
    await g.locator('#howB').tap();
    ok(await g.locator('#setS').isVisible(), 'あそびかたが開く');
    await g.locator('#setOk').tap();
    ok(!(await g.locator('#setS').isVisible()), 'あそびかたが閉じる');

    // あそぶ → 3・2・1 のあと王手
    await g.locator('#start').tap();
    await g.waitForFunction(() => window.__app.state().playing && !window.__app.state().busy, null, { timeout: 6000 });
    // 絵を切りかえた直後は幅が 0 のことがあるので、読みこみを待ってから見る
    await g.waitForFunction(() => document.getElementById('king').naturalWidth > 0, null, { timeout: 4000 }).catch(() => {});
    const p0 = await g.evaluate(() => {
      const s = window.__app.state();
      const king = document.getElementById('king');
      return {
        cells: document.querySelectorAll('#grid .c').length,
        enemies: s.B.filter((q) => q && q.e).length,
        check: window.Core.hitters(s.B, s.K).length,
        mood: king.dataset.mood, kingImg: king.naturalWidth,
        piece: !!document.querySelector('#grid .c.me .pc.k'),
        h: Math.ceil(document.querySelector('#playS .dock').getBoundingClientRect().bottom + window.scrollY)
      };
    });
    ok(p0.cells === 81, `盤が 81 マス (${p0.cells})`);
    ok(p0.enemies === 1 && p0.check > 0, `相手の駒 1 枚で王手がかかっている (${p0.enemies} 枚 / 王手 ${p0.check})`);
    ok(p0.piece, '自分の王将の駒が盤にある');
    ok(p0.mood === 'chk' && p0.kingImg > 0, `王手で名人がおどろきの絵になる (${p0.mood} / 幅 ${p0.kingImg})`);
    // 画面の中身 (下のメーターまで) に、上の安全域 59・下 34 (iPhone 16 Plus) を足しても、画面の高さ 932 に収まる
    // (.wrap は min-height:100vh なので scrollHeight では測れない)
    ok(p0.h + 59 + 34 <= 932, `プレイ画面が 1 画面に収まる (下端 ${p0.h} + 安全域 93)`);
    await g.evaluate(() => document.fonts.ready);
    ok(await g.evaluate(() => document.fonts.check('20px Koma', '角王')), '駒の字 (Zen Antique) が読みこめる');

    // 見張り: 線と点は駒の下に出す。点にふちがつくと 1 マスより大きい丸になり、王将が隠れた (2026-12-11)
    const layer = await g.evaluate(() => ({
      beam: Number(getComputedStyle(document.getElementById('beam')).zIndex),
      pc: Number(getComputedStyle(document.querySelector('#grid .pc')).zIndex)
    }));
    ok(layer.beam < layer.pc, `線や点は駒より下に描く (線 ${layer.beam} / 駒 ${layer.pc})`);

    // にげる: 利きのないマスをタップ
    const E = await g.evaluate(() => { const s = window.__app.state(); return window.Core.nbrs(s.K).find((x) => window.Core.safe(s.B, s.K, x)); });
    await g.locator(`#grid .c[data-i="${E}"]`).tap();
    await g.waitForTimeout(150);
    const p1 = await g.evaluate(() => ({
      esc: window.__app.state().esc, mood: document.getElementById('king').dataset.mood,
      dots: document.querySelectorAll('#beam circle').length,
      kingOn: !!document.querySelector('#grid .c.me .pc.k')
    }));
    ok(p1.esc === 1 && p1.mood === 'ok', `にげるとセーフになり、名人が笑う (${p1.esc} 回 / ${p1.mood})`);
    ok(p1.dots === 0 && p1.kingOn, `にげた後、王将の上に丸を出さない (点 ${p1.dots} 個)`);
    await g.waitForFunction(() => !window.__app.state().busy && window.__app.state().n === 2, null, { timeout: 4000 });
    ok(true, '次は相手の駒が 2 枚になる');

    // まちがえる: 利いているマスをタップ → ライフが減り、赤い線が出る (点はふち無し)
    const bad = await g.evaluate(() => { const s = window.__app.state(); return window.Core.nbrs(s.K).find((x) => !window.Core.safe(s.B, s.K, x) && !(s.B[x] && s.B[x].me)); });
    if (bad === undefined) skip('この問題には、まちがえられるマスが無かった');
    else {
      await g.locator(`#grid .c[data-i="${bad}"]`).tap();
      await g.waitForTimeout(150);
      const p2 = await g.evaluate(() => {
        const dot = document.querySelector('#beam circle');
        return { life: window.__app.state().life, mood: document.getElementById('king').dataset.mood, stroke: dot ? getComputedStyle(dot).stroke : 'なし', kingOn: !!document.querySelector('#grid .c.me .pc.k') };
      });
      ok(p2.life === 2 && p2.mood === 'oops', `まちがえるとライフが 1 減り、名人が頭をかく (${p2.life} / ${p2.mood})`);
      ok(p2.stroke === 'none', `線の先の点にふちがつかない (${p2.stroke})`);
      ok(p2.kingOn, 'まちがえても王将は盤に見えている');
    }
    await g.locator('#toTitle').tap();
    ok(await g.locator('#titleS').isVisible(), 'タイトルへ戻れる');
    await big.close();

    // ------------------------------------------------ 王手になったら負け将棋
    section('王手になったら負け将棋 (430x932)');
    const oc = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const o = await oc.newPage();
    o.on('pageerror', (e) => errors.push('負け将棋: ' + e.message));
    o.on('console', (m) => { if (m.type() === 'error') errors.push('負け将棋: ' + m.text()); });
    // 前の版の記録が残っていても、消えないこと・こわれた記録でも開けること
    await o.addInitScript(() => { if (!localStorage.getItem('nigero-v1')) { localStorage.setItem('nigero-v1', '{"kaku-life-15":7}'); localStorage.setItem('nigero-ote', '{こわれた'); } });
    await o.goto(URL, { waitUntil: 'load' });
    const btn = await o.evaluate(() => { const r = document.getElementById('oteB').getBoundingClientRect(); return { b: r.bottom, h: r.height }; });
    ok(btn.b + 34 <= 932 && btn.h >= 44, `入口のボタンが画面に収まる (下端 ${Math.round(btn.b)} + 安全域 34)`);
    const S = () => o.evaluate(() => window.__ote.state());
    const tapSq = (s, d) => o.evaluate(() => window.__ote.state().me).then((me) => { const i = (d - 1) * 9 + 9 - s; return o.locator(`#oGrid .c[data-i="${me > 0 ? i : 80 - i}"]`).tap(); });
    const open = async (lv, sd) => { await o.locator('#oteB').tap(); await o.locator(`#oLvC [data-v="${lv}"]`).tap(); if (lv !== 'two') await o.locator(`#oSdC [data-v="${sd}"]`).tap(); await o.locator('#oGo').tap(); };

    await open('two');
    const lay = await o.evaluate(() => ({ b: document.getElementById('oAct').getBoundingClientRect().bottom, w: document.documentElement.scrollWidth, kin: document.querySelectorAll('#oGrid .pc').length }));
    ok(lay.b + 59 + 34 <= 932 && lay.w <= 430, `対局画面が 1 画面に収まる (下端 ${Math.round(lay.b)} + 安全域 93)`);
    ok(lay.kin === 40, `駒が 40 枚ならぶ (${lay.kin})`);
    await tapSq(7, 7); await tapSq(7, 6);
    await tapSq(3, 3); await tapSq(3, 4);
    ok((await S()).moves.length === 2, 'ふたりで交互に指せる');
    await o.locator('#oHint').tap();
    ok(/チャンス/.test(await o.locator('#oMsg').textContent()), 'ヒントが、王手できることを教える');
    await tapSq(8, 8); await tapSq(3, 3);
    ok(await o.locator('#oPro').isVisible(), '成るかどうかをきく');
    await o.locator('#oProB button').first().tap();
    const w1 = await o.evaluate(() => ({ p: window.__ote.state().playing, ln: document.querySelectorAll('#oBeam path').length }));
    ok(!w1.p && w1.ln === 1, `王手をかけた瞬間に終わり、王手の線が出る (線 ${w1.ln})`);
    await o.locator('#oteR').waitFor({ state: 'visible' });
    ok(/先手の勝ち/.test(await o.locator('#oT').textContent()), `結果が出る (${await o.locator('#oT').textContent()})`);
    await o.evaluate(() => document.fonts.load('20px Koma', 'と馬龍全杏圭'));
    ok(await o.evaluate(() => document.fonts.check('20px Koma', 'と馬龍全杏圭')), '成り駒の字が読みこめる');
    await o.locator('#oV').tap();
    ok(await o.locator('#oAgain').isVisible() && !(await o.locator('#oAct').isVisible()), '盤を見たあと、もう一回が押せる');
    await o.locator('#oAgain').tap();
    ok((await S()).moves.length === 0, 'もう一回で、はじめの形にもどる');

    // 自分から王手になる手は指せず、わけの線が出る (玉の前の金を横へよけると、飛車が通る)
    await o.evaluate(() => { const g = window.__ote.g(); g.b.fill(0); g.b[76] = 8; g.b[3] = -8; g.b[67] = 5; g.b[13] = -7; g.king[-1] = 3; g.rehash(); });
    await tapSq(5, 8); await o.evaluate(() => 0);
    await tapSq(4, 8);
    const sui = await o.evaluate(() => ({ n: window.__ote.state().moves.length, ln: document.querySelectorAll('#oBeam path.r').length, t: document.getElementById('oMsg').textContent }));
    ok(sui.n === 0 && sui.ln === 1 && /王手になって/.test(sui.t), `自分から王手になる手は止められ、赤い線が出る (${sui.t})`);
    await o.locator('#oBack').tap();
    ok(JSON.parse(await o.evaluate(() => localStorage.getItem('nigero-v1')))['kaku-life-15'] === 7, '前の版の記録が消えない');
    await oc.close();

    // 相手と指す: 後手をえらぶと相手から指し、終わるまで指せる。まった・タイトルへもどる
    const o2c = await browser.newContext({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true });
    const q = await o2c.newPage();
    q.on('pageerror', (e) => errors.push('負け将棋2: ' + e.message));
    q.on('console', (m) => { if (m.type() === 'error') errors.push('負け将棋2: ' + m.text()); });
    await q.goto(URL, { waitUntil: 'load' });
    await q.locator('#oteB').tap(); await q.locator('#oLvC [data-v="normal"]').tap(); await q.locator('#oSdC [data-v="-1"]').tap(); await q.locator('#oGo').tap();
    const mine = () => q.waitForFunction(() => { const s = window.__ote.state(); return !s.playing || (!s.think && s.turn === s.me); }, null, { timeout: 15000 });
    await mine();
    ok(await q.evaluate(() => window.__ote.state().moves.length === 1 && document.querySelector('#oGrid .c[data-i="76"] .pc.k:not(.en)') !== null), '後手をえらぶと相手から指し、自分の王が手前にある');
    let undone = false, plies = 0;
    for (let i = 0; i < 150; i++) {
      await mine();
      const mv = await q.evaluate(() => {
        const s = window.__ote.state(); if (!s.playing) return null;
        const g = window.__ote.g(), L = g.legal(), calm = L.filter((m) => { g.make(m); const c = g.isCheck(); g.unmake(); return !c; });
        const P = calm.length ? calm : L; return P[(s.moves.length * 37) % P.length]; // いつも同じ駒ばかり動かすと終わらない
      });
      if (mv === null) break;
      const f = (mv >> 7) & 127, z = mv & 127;
      if (f > 81) await q.locator(`#oHandB [data-t="${f - 81}"]`).tap(); else await q.locator(`#oGrid .c[data-i="${80 - f}"]`).tap();
      await q.locator(`#oGrid .c[data-i="${80 - z}"]`).tap();
      if (await q.locator('#oPro').isVisible()) await q.locator('#oProB button').first().tap();
      plies++;
      if (!undone && i === 1) { // 相手が考えている最中に「まった」
        undone = true; await q.locator('#oUndo').tap(); await q.waitForTimeout(1500);
        const n = await q.evaluate(() => window.__ote.state());
        ok(n.moves.length === 3 && n.turn === n.me && !n.think, `相手が考えている最中のまったで、自分の番にもどる (${n.moves.length} 手)`);
      }
    }
    const fin = await q.evaluate(() => ({ s: window.__ote.state(), r: localStorage.getItem('nigero-ote') }));
    ok(!fin.s.playing && /normal/.test(fin.r), `相手と最後まで指せて、勝ち負けがのこる (${plies} 回指した / ${fin.r})`);
    await q.locator('#oteR').waitFor({ state: 'visible' });
    await q.locator('#oM').tap();
    ok(await q.locator('#titleS').isVisible() && !(await q.locator('#oteS').isVisible()), 'タイトルへもどれる');
    await q.locator('#start').tap();
    await q.waitForFunction(() => window.__app.state().playing, null, { timeout: 6000 });
    ok(true, 'もどったあと、もとのゲームも遊べる');
    await o2c.close();

    // ------------------------------------------------ 明るい画面・暗い画面
    section('明るい画面と暗い画面');
    for (const scheme of ['light', 'dark']) {
      const themed = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
      const page = await themed.newPage();
      page.on('pageerror', (e) => errors.push(scheme + ': ' + e.message));
      await page.goto(URL, { waitUntil: 'load' });
      const colors = await page.evaluate(() => ({
        bg: getComputedStyle(document.body).backgroundColor,
        fg: getComputedStyle(document.body).color
      }));
      ok(colors.bg !== colors.fg, `${scheme}: 文字と背景の色が違う (${colors.bg} / ${colors.fg})`);
      await themed.close();
    }

    // ------------------------------------------------ アイコン (用意していれば)
    section('アイコン');
    const desk = await browser.newPage();
    await desk.goto(URL);
    const apple = await desk.evaluate(() =>
      document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'));
    // 対象は iPhone のホーム画面から開く使い方なので、無ければとばさずに落とす
    // (とばしにしていたら、れんだメーターでアイコンが無いまま公開した。CLAUDE.md の落とし穴)
    ok(!!apple, 'ホーム画面用のアイコン (apple-touch-icon) の指定がある');
    if (apple) {
      // iOS は SVG のアイコンを使えない
      ok(apple.endsWith('.png'), `ホーム画面用アイコンが PNG (${apple})`);
      const res = await desk.request.get(URL + apple.replace('./', ''));
      ok(res.ok(), `${apple} が配信される`);
    }

    // ------------------------------------------------ 更新とオフライン (sw.js があれば)
    section('更新とオフライン');
    if (!fs.existsSync(path.join(ROOT, 'sw.js'))) {
      skip('サービスワーカーはまだ無い (オフライン対応するときに用意する)');
    } else {
      const swCtx = await browser.newContext();
      const swPage = await swCtx.newPage();
      await swPage.goto(URL, { waitUntil: 'load' });
      ok(await swPage.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active).catch(() => false)),
        'サービスワーカーが動く');
      await swPage.waitForTimeout(800);

      // 直したものが 1 回のリロードで出るか (キャッシュ優先だと古い画面が出る)
      const indexPath = path.join(ROOT, 'index.html');
      const original = fs.readFileSync(indexPath, 'utf8');
      // 画面を JS で描くアプリもあるので、<h1> ではなく <title> を書き換えて見る
      const marker = original.match(/<title[^>]*>([^<]*)<\/title>/);
      fs.writeFileSync(indexPath, original.replace(marker[0], '<title>こうしんかくにん</title>'));
      await swPage.reload();
      await swPage.waitForTimeout(400);
      const title = await swPage.title();
      fs.writeFileSync(indexPath, original);
      ok(title.trim() === 'こうしんかくにん', `直したものが 1 回のリロードで出る (${title.trim()})`);

      await swPage.reload();
      await swPage.waitForTimeout(500);
      await swCtx.setOffline(true);
      await swPage.reload().catch(() => {});
      await swPage.waitForTimeout(400);
      // 画面が絵だけで字が無いアプリもあるので、字の量ではなくページの名前で見る (はんにんダンスで踏んだ)
      ok(await swPage.evaluate(() => document.title.length > 0 && document.body.children.length > 0).catch(() => false),
        'ネットにつながらなくても開ける');
      await swCtx.setOffline(false);
    }

    section('エラー');
    ok(errors.length === 0, errors.length ? '画面のエラー: ' + errors.join(' / ') : 'JS エラーなし');
  } finally {
    await browser.close();
    server.kill();
  }

  console.log(`\n${passed} 件合格 / ${failed} 件失敗`);
  process.exit(failed ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
