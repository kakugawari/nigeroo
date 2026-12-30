/* ote.js — 「王手になったら負け将棋」の画面。ルールと相手の考えは ote-core.js。
 * 音・紙ふぶきは app.js のものを window.__ui から借りる */
{
const $=id=>document.getElementById(id),O=window.Ote,U=window.__ui;
const LV=[['easy','よわい'],['normal','ふつう'],['hard','つよい'],['two','ふたりで']],SD=[['1','先手'],['-1','後手'],['0','おまかせ']];
const KAN='一二三四五六七八九',HOSHI=[20,23,47,50];
let set={lv:'easy',sd:'1'},rec={};
try{const s=JSON.parse(localStorage.getItem('nigero-ote-set')||'null');if(s&&LV.some(x=>x[0]===s.lv))set.lv=s.lv;if(s&&SD.some(x=>x[0]===s.sd))set.sd=s.sd}catch(e){}
try{const r=JSON.parse(localStorage.getItem('nigero-ote')||'null');if(r&&typeof r==='object')rec=r}catch(e){}
const save=()=>{try{localStorage.setItem('nigero-ote-set',JSON.stringify(set));localStorage.setItem('nigero-ote',JSON.stringify(rec))}catch(e){}};
const score=lv=>{const r=rec[lv]||{};return{w:+r.w||0,l:+r.l||0}};

/* 盤 */
const grid=$('oGrid'),wood=$('oWood'),fx=$('oFx');
grid.innerHTML=Array.from({length:81},(_,i)=>`<button class="c" data-i="${i}"></button>`).join('')+'<svg class="beam" id="oBeam" viewBox="0 0 9 9" preserveAspectRatio="none"></svg>';
const cells=[...grid.querySelectorAll('.c')],beam=$('oBeam');
let g=new O.Game(),moves=[],me=1,two=false,playing=false,think=false,sel=-1,legal=[],lastTo=-1,seen={},gen=0,worker=null,overT=0;
const vw=i=>me>0?i:80-i;                       // 盤のマス ⇔ 画面のマス (後手のときは上下をさかさまに)
const from=m=>(m>>7)&127,to=m=>m&127,pro=m=>(m>>14)&1;
const myTurn=()=>playing&&!think&&(two||g.turn===me);
const pc=(v,extra='')=>{const a=Math.abs(v);return `<span class="pc${v*me<0?' en':''}${a===8?' k':''}${a>8?' nari':''}${extra}"><i>${O.NAME[a]}</i></span>`};
function draw(land){
  const T=new Set(sel<0?[]:legal.filter(m=>from(m)===sel).map(to));
  for(let i=0;i<81;i++){const v=vw(i),el=cells[v],p=g.b[i];
    el.className='c'+(HOSHI.includes(v)?' h':'')+(i===lastTo?' last':'')+(i===sel?' sel':'')+(T.has(i)?' nb':'');
    el.setAttribute('aria-label',`${9-i%9}${KAN[i/9|0]}${p?' '+(p>0?'先手':'後手')+'の'+O.LONG[Math.abs(p)]:''}`);
    el.innerHTML=p?pc(p,land&&i===lastTo?' land':''):''}
  beam.innerHTML='';
  const lab=[...Array(9).keys()],cs=me>0?lab.map(x=>9-x):lab.map(x=>x+1),rs=me>0?lab:lab.slice().reverse();
  $('oCols').innerHTML=cs.map(x=>`<span>${x}</span>`).join('');$('oRows').innerHTML=rs.map(x=>`<span>${KAN[x]}</span>`).join('');
  hand($('oHandT'),-me);hand($('oHandB'),me);
  const t=g.turn===me;$('oHandB').classList.toggle('turn',playing&&t);$('oHandT').classList.toggle('turn',playing&&!t);
  $('oUndo').disabled=!playing||moves.length<(two||me>0?1:2);$('oHint').disabled=!myTurn();
  $('oAct').classList.toggle('hide',!playing);$('oAgain').classList.toggle('hide',playing);
}
function hand(el,sd){
  const h=g.hand[sd],who=sd>0?'先手':'後手';
  let s='';for(const t of [7,6,5,4,3,2,1])if(h[t])s+=`<button class="hp${sel===81+t&&g.turn===sd?' sel':''}" data-t="${t}" data-s="${sd}" aria-label="${who}の持ち駒 ${O.LONG[t]} ${h[t]}枚">${pc(t*sd)}${h[t]>1?`<b>${h[t]}</b>`:''}</button>`;
  el.innerHTML=`<span class="who">${two?who:sd===me?'あなた':'相手'}</span>`+(s||'<span class="none">持ち駒なし</span>');
}
const ctr=i=>{const v=vw(i);return[v%9+.5,(v/9|0)+.5]};
function line(a,z,cls){const[x1,y1]=ctr(a),[x2,y2]=ctr(z),kei=Math.abs(g.b[a])===3;
  const d=kei?`M${x1} ${y1} Q${x1} ${(y1+y2)/2} ${x2} ${y2}`:`M${x1} ${y1} L${x2} ${y2}`;
  return `<path class="ln ${cls}" d="${d}"/><circle class="dt ${cls}" cx="${x2}" cy="${y2}" r=".07"/>`}
function stamp(t){const s=document.createElement('div');s.className='stamp';s.textContent=t;fx.appendChild(s);setTimeout(()=>s.remove(),950);wood.classList.remove('check');void wood.offsetWidth;wood.classList.add('check')}
function msg(t,cls='',md='n'){$('oMsg').textContent=t;$('oMsg').className='bubble '+cls;const k=$('oKing');k.src='ch-'+md+'.webp';k.dataset.mood='';void k.offsetWidth;k.dataset.mood=md}
const side=s=>s>0?'先手':'後手';

/* 進行 */
function start(){
  gen++;clearTimeout(overT);stopThink();closePro();save();
  two=set.lv==='two';me=two?1:+set.sd||(Math.random()<.5?1:-1);
  g=new O.Game();moves=[];seen={};sel=-1;lastTo=-1;playing=true;fx.innerHTML='';
  $('oteSet').classList.add('hide');$('oteR').classList.add('hide');$('titleS').classList.add('hide');$('oteS').classList.remove('hide');
  window.scrollTo(0,0);document.body.scrollTop=0;
  $('oLv').textContent=two?'ふたりで対局':`相手: ${LV.find(x=>x[0]===set.lv)[1]}`;
  next(true);
}
function next(first){
  legal=g.legal();sel=-1;
  if(!legal.length){draw();finish(-g.turn,'stuck');return}
  if(two||g.turn===me){
    think=false;draw(!first);
    const d=!two&&set.lv!=='hard'&&g.threat();
    if(first)msg(two?'先に王手した方の勝ちです。先手からどうぞ':'先に王手した方の勝ちです。あなたからどうぞ');
    else if(d){msg('あぶない！ つぎに王手されそうです','chk','chk')}
    else msg(two?`${side(g.turn)}の番です`:'あなたの番です');
  }else{
    think=true;draw(!first);msg(first?'相手が先手です。王手されないように、まいりましょう':'相手が考えています……');
    const my=gen,t0=performance.now();
    ask(m=>{setTimeout(()=>{if(my!==gen||!playing)return;think=false;play(m)},Math.max(0,650-(performance.now()-t0)))});
  }
}
/* 相手の考え: 画面が止まらないよう Worker で。使えないときは同じ計算をここでする */
function ask(done){
  const my=gen,ms=moves.slice(),lv=set.lv,here=()=>setTimeout(()=>{if(my===gen)done(O.think(O.fromMoves(ms),lv))},60);
  try{
    if(!worker){worker=new Worker('./ote-core.js')}
    let used=false;
    worker.onmessage=e=>{if(!used&&e.data.id===my+'-'+ms.length){used=true;done(e.data.move)}};
    worker.onerror=e=>{if(e.preventDefault)e.preventDefault();worker=null;if(!used){used=true;here()}};
    worker.postMessage({id:my+'-'+ms.length,moves:ms,level:lv});
  }catch(e){worker=null;here()}
}
function stopThink(){if(think&&worker){worker.terminate();worker=null}think=false}
function play(m){
  const who=g.turn;
  g.make(m);moves.push(m);lastTo=to(m);sel=-1;U.tone(420,.05,'triangle',.2);U.tone(180,.07,'square',.05);
  if(g.isCheck()){draw(true);finish(who,'check');return}
  const k=g.key();seen[k]=(seen[k]||0)+1;
  if(seen[k]>=4){draw(true);finish(0,'sen');return}
  next();
}
function finish(win,why){
  playing=false;think=false;gen++;draw(true);
  const mine=!two&&win===me,lost=!two&&win===-me;
  if(why==='check'){const k=g.king[-win];beam.innerHTML=g.hitters(k,win).map(i=>line(i,k,lost?'r':'b')).join('');cells[vw(k)].classList.add(lost?'ng2':'ok');stamp('王手！')}
  if(!two&&win){const s=score(set.lv);if(mine)s.w++;else s.l++;rec[set.lv]=s;save()}
  let t,sub,md;
  if(!win){t='引き分け';sub='同じ局面が4回出ました (千日手)';md='n'}
  else if(two){t=`${side(win)}の勝ち！`;sub=why==='check'?'先に王手をかけました':`${side(-win)}の指せる手がなくなりました`;md='rec'}
  else if(mine){t='あなたの勝ち！';sub=why==='check'?`${O.LONG[Math.abs(g.b[lastTo])]}で、先に王手をかけました`:'相手の指せる手がなくなりました';md='rec'}
  else{t='あなたの負け';sub=why==='check'?'相手に王手されてしまいました':'指せる手がなくなりました';md='over'}
  if(mine||(two&&win)){U.fan();U.confetti()}else if(lost)U.bad();
  msg(mine?'王手！ おみごとです！':lost?'王手されました……つぎこそ！':t,mine?'good':lost?'bad':'',md);
  $('oT').textContent=t;$('oSub').textContent=sub;$('oN').textContent=moves.length+'手';$('oImg').src='ch-'+md+'.webp';
  const s=score(set.lv);$('oRecW').classList.toggle('hide',two);$('oWL').textContent=`${s.w}勝 ${s.l}敗`;
  overT=setTimeout(()=>{$('oteR').classList.remove('hide');$('oA').focus()},1900);
}

/* 指す */
function choose(s){sel=sel===s?-1:s;draw();if(sel>=0)U.tone(620,.03)}
grid.addEventListener('click',e=>{
  const el=e.target.closest('.c');if(!el||!myTurn()||!$('oPro').classList.contains('hide'))return;
  const i=vw(+el.dataset.i);
  if(g.b[i]*g.turn>0){choose(i);return}
  if(sel<0){if(g.b[i])msg(two?`いまは${side(g.turn)}の番ですよ`:'それは相手の駒ですよ');return}
  const ms=legal.filter(m=>from(m)===sel&&to(m)===i);
  if(!ms.length){why(i);return}
  if(ms.length===1){play(ms[0]);return}
  askPro(ms);
});
/** 指せない所を押したとき、わけを見せる (王手になる所なら赤い線) */
function why(i){
  const m=[...g.boardMoves(true),...g.drops()].find(x=>from(x)===sel&&to(x)===i);
  if(m===undefined){
    if(sel===82&&!g.b[i]&&[...Array(9).keys()].some(r=>g.b[r*9+i%9]===g.turn))msg('二歩になるので、そこには打てません','bad','oops');
    else msg('そこへは動けませんよ');
    return}
  const t=g.turn;g.make(m);const k=g.king[t],h=g.hitters(k,-t);g.unmake();
  beam.innerHTML=h.filter(x=>x!==i).map(x=>line(x,k,'r')).join('');U.bad();
  wood.classList.remove('shake');void wood.offsetWidth;wood.classList.add('shake');
  msg('そこは王手になってしまいます。ほかの手にしましょう','bad','oops');
}
function askPro(ms){
  const p=Math.abs(g.b[sel]);
  $('oProB').innerHTML=[1,0].map(x=>`<button data-m="${ms.find(m=>pro(m)===x)}"><span class="big">${pc((x?p+8:p)*me)}</span>${x?'成る':'成らない'}</button>`).join('');
  $('oPro').classList.remove('hide');
}
const closePro=()=>$('oPro').classList.add('hide');
$('oPro').addEventListener('click',e=>{const b=e.target.closest('button');closePro();if(b&&myTurn())play(+b.dataset.m)});
['oHandT','oHandB'].forEach(id=>$(id).addEventListener('click',e=>{const b=e.target.closest('.hp');if(!b||!myTurn()||+b.dataset.s!==g.turn)return;choose(81+ +b.dataset.t)}));
$('oUndo').onclick=()=>{
  if(!playing||!moves.length)return;
  gen++;stopThink();closePro();
  const back=()=>{const k=g.key();if(seen[k])seen[k]--;g.unmake();moves.pop()};
  back();if(!two)while(moves.length&&g.turn!==me)back();
  lastTo=moves.length?to(moves[moves.length-1]):-1;U.tone(300,.08);
  next(!moves.length);if(moves.length)msg('1手もどしました。どうぞ');
};
/* ヒント: 王手できるか、王手されそうかだけを教える (答えの手は言わない) */
$('oHint').onclick=()=>{
  if(!myTurn())return;sel=-1;draw();U.tone(700,.04);
  if(g.winMove()){msg('チャンス！ いま王手できる手がありますよ','good','ok');return}
  const m=g.threat();
  if(m){const k=g.king[g.turn],a=from(m),t=to(m);cells[vw(t)].classList.add('ng2');if(a<81)beam.innerHTML=line(a,t,'r');
    msg(`赤いマスに${O.LONG[a>81?a-81:Math.abs(g.b[a])]}が来ると、王手されますよ`,'chk','chk')}
  else msg('いまは、すぐに王手される心配はありません','good','ok');
};

/* えらぶ札 */
function chips(id,list,key){$(id).innerHTML=list.map(x=>`<button class="chip${set[key]===x[0]?' on':''}" data-v="${x[0]}" aria-pressed="${set[key]===x[0]}">${x[1]}</button>`).join('')}
function setup(){
  chips('oLvC',LV,'lv');chips('oSdC',SD,'sd');$('oSdW').classList.toggle('off',set.lv==='two');
  const s=score(set.lv);$('oStat').textContent=set.lv==='two'?'1台をはさんで、ふたりで交互に指します':`これまで ${s.w}勝 ${s.l}敗`;
}
[['oLvC','lv'],['oSdC','sd']].forEach(([id,k])=>$(id).addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;set[k]=b.dataset.v;U.tone(660,.035);save();setup()}));
const openSet=()=>{U.tone(700,.04);setup();$('oteSet').classList.remove('hide')};
$('oteB').onclick=openSet;
$('oSetX').onclick=()=>$('oteSet').classList.add('hide');
$('oteSet').addEventListener('click',e=>{if(e.target.id==='oteSet')$('oteSet').classList.add('hide')});
$('oGo').onclick=start;$('oA').onclick=start;$('oAgain').onclick=start;
$('oV').onclick=()=>$('oteR').classList.add('hide');
const quit=()=>{gen++;clearTimeout(overT);stopThink();playing=false;closePro();$('oteR').classList.add('hide');$('oteS').classList.add('hide');U.toTitle()};
$('oBack').onclick=quit;$('oM').onclick=quit;
window.__ote={state:()=>({playing,think,me,two,moves:moves.slice(),turn:g.turn,sel}),g:()=>g,
  load:ms=>{gen++;stopThink();g=O.fromMoves(ms);moves=ms.slice();lastTo=ms.length?to(ms[ms.length-1]):-1;next()}};
}
