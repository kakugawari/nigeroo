{
const $=id=>document.getElementById(id);
const KAN='一二三四五六七八九';
const PIECES=[['kaku','角',['角']],['hisha','飛車',['飛']],['kei','桂馬',['桂']],['kyo','香車',['香']],['gin','銀',['銀']],['kin','金',['金']],['mix','まぜこぜ',['角','飛','桂','香','銀','金']]];
const TIMES=[['0','なし',0],['15','15秒',15],['8','8秒',8]];
const RULES=[['life','ライフ3つ'],['30','30秒アタック'],['60','60秒アタック']];
// 称号: 最高枚数がこの数以上でもらえる
const TITLES=[[0,'見習い王将','まずは王手をかけている駒をさがしてみよう。'],[2,'かけだし王将','1枚ずつなら見えてきた！'],[4,'すばしっこ王将','駒がふえても、あわてずにげられたね。'],[6,'にげ足名人','ななめもまっすぐも、しっかり見えているよ。'],[9,'すりぬけ忍者','利きのすき間を見つけるのが上手！'],[12,'ビームよけの達人','この枚数をよけられたら大会でもこわくない。'],[16,'まぼろしの王将','どこにいたのか、だれにもつかまえられない！'],[21,'伝説の王将くん','盤の上のビームが、ぜんぶ見えているね。']];
const NOTE={角:'角はななめにどこまでも利く。',飛:'飛車はたて・よこにどこまでも利く。',香:'香車は前(相手から見て)にどこまでも利く。',桂:'桂馬は2つ前の左右にとぶ。',銀:'銀はななめ4つと前に利く。',金:'金はたて・よこと、ななめ前に利く。'};
const R=n=>Math.floor(Math.random()*n),pick=a=>a[R(a.length)];
let st={pc:'kaku',tm:'15',rl:'life'},sound=true,ac=null;
let rec={};try{rec=JSON.parse(localStorage.getItem('nigero-v1')||'{}')}catch(e){}
try{const s=JSON.parse(localStorage.getItem('nigero-set')||'null');if(s&&s.pc)st=Object.assign(st,s)}catch(e){}
const save=()=>{try{localStorage.setItem('nigero-v1',JSON.stringify(rec));localStorage.setItem('nigero-set',JSON.stringify(st))}catch(e){}};

/* 利きの計算と問題づくりは core.js (DOM を触らないので node でテストできる) */
const C=window.Core,MV=C.MV,{attacks,hitters,moveKing,nbrs,safe}=C;
const makeBoard=n=>C.makeBoard(n,PIECES.find(x=>x[0]===st.pc)[2]);

/* 盤 */
const grid=$('grid'),wood=$('wood'),fx=$('fx');
grid.innerHTML=Array.from({length:81},(_,i)=>{const r=i/9|0,c=i%9;return `<button class="c${[20,23,47,50].includes(i)?' h':''}" data-i="${i}" aria-label="${9-c}${KAN[r]}"></button>`}).join('')+'<svg class="beam" id="beam" viewBox="0 0 9 9" preserveAspectRatio="none"></svg>';
const cells=[...grid.querySelectorAll('.c')],beam=$('beam');
let B=[],K=0;
function draw(nb=true){
  const N=new Set(nb?nbrs(K):[]);
  cells.forEach((el,i)=>{const q=B[i];el.className='c'+([20,23,47,50].includes(i)?' h':'')+(i===K?' me':'')+(N.has(i)?' nb':'');
    el.innerHTML=q?(q.me?'<span class="pc k"><i>王</i></span>':`<span class="pc en"><i>${q.k}</i></span>`):''});
  beam.innerHTML='';
}
const ctr=i=>[i%9+.5,(i/9|0)+.5];
function line(a,z,cls,jump){const[x1,y1]=ctr(a),[x2,y2]=ctr(z);
  const d=jump?`M${x1} ${y1} Q${(x1+x2)/2+(x2-x1)*.6} ${(y1+y2)/2} ${x2} ${y2}`:`M${x1} ${y1} L${x2} ${y2}`;
  return `<path class="ln ${cls}" d="${d}"/><circle class="dt ${cls}" cx="${x2}" cy="${y2}" r=".07"/>`}

/* 演出 */
function at(i){const w=wood.getBoundingClientRect(),c=cells[i].getBoundingClientRect();return[c.left-w.left+c.width/2,c.top-w.top+c.height/2]}
function addFx(el,ms){fx.appendChild(el);setTimeout(()=>el.remove(),ms)}
function sparks(i){const[x,y]=at(i);for(let k=0;k<12;k++){const s=document.createElement('span'),a=k/12*Math.PI*2,d=14+R(8);s.className='spark';s.style.left=x+'px';s.style.top=y+'px';s.style.setProperty('--x',Math.cos(a)*d+'px');s.style.setProperty('--y',Math.sin(a)*d+'px');s.style.setProperty('--c',k%2?'#9be0ff':'#fff1d6');addFx(s,700)}}
function floatText(i,t,red){const[x,y]=at(i),p=document.createElement('div');p.className='plus'+(red?' r':'');p.textContent=t;p.style.left=x+'px';p.style.top=y+'px';addFx(p,850)}
function stamp(t){const s=document.createElement('div');s.className='stamp';s.textContent=t;addFx(s,950);wood.classList.remove('check');void wood.offsetWidth;wood.classList.add('check')}
function banner(t){const s=document.createElement('div');s.className='banner';s.textContent=t;addFx(s,1650)}
function shake(){wood.classList.remove('shake');void wood.offsetWidth;wood.classList.add('shake')}
function confetti(){const cs=['#fff1d6','#3fb8ff','#c9a8ff','#ff4d5e','#ffe1a6'];for(let k=0;k<60;k++){const c=document.createElement('i');c.className='confetti';c.style.left=R(100)+'vw';c.style.background=pick(cs);c.style.animationDuration=(1.6+Math.random()*1.6)+'s';c.style.animationDelay=Math.random()*.5+'s';document.body.appendChild(c);setTimeout(()=>c.remove(),3800)}}

/* 音 */
function tone(f,d=.08,type='sine',v=.15){if(!sound)return;try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();const o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(v,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+d);o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+d)}catch(e){}}
const good=()=>{tone(880);setTimeout(()=>tone(1320,.12),60);setTimeout(()=>tone(1760,.1,'triangle',.08),120)},bad=()=>tone(160,.3,'square',.08),
  check=()=>{tone(330,.12,'sawtooth',.06);setTimeout(()=>tone(311,.18,'sawtooth',.06),130)},fan=()=>[660,880,1100,1320,1760].forEach((f,i)=>setTimeout(()=>tone(f,.14),i*80));

/* 進行 */
let n=1,life=3,cleared=0,esc=0,miss=0,combo=0,maxC=0,busy=true,playing=false,last=0,used=0,moveUsed=0,timer=null,best0=0,recShown=false,lastSec=99;
const pname=()=>PIECES.find(x=>x[0]===st.pc)[1];
const isLife=()=>st.rl==='life',total=()=>isLife()?0:+st.rl,moveLimit=()=>isLife()?+TIMES.find(x=>x[0]===st.tm)[2]:0;
const recKey=()=>st.pc+'-'+st.rl+(isLife()?'-'+st.tm:'');
const titleOf=v=>[...TITLES].reverse().find(t=>v>=t[0]);
const MOODS=['n','chk','ok','oops','rec','over'];MOODS.forEach(m=>{const i=new Image();i.src='ch-'+m+'.webp'});
function mood(md){const k=$('king');k.src='ch-'+md+'.webp';k.dataset.mood='';void k.offsetWidth;k.dataset.mood=md}
function msg(t,cls='',md){const m=$('msg');m.textContent=t;m.className='bubble '+cls;
  mood(md||(cls==='good'?'ok':cls==='bad'?'oops':cls==='chk'?'chk':'n'))}
function dock(){
  const i=TITLES.findIndex(t=>t[0]>cleared),best=rec[recKey()];
  if(i<0){$('gNext').textContent=`いちばん上の称号「${TITLES[TITLES.length-1][1]}」！`;$('gLeft').textContent='';$('gBar').style.width='100%'}
  else{const lo=TITLES[i-1]?TITLES[i-1][0]:0,hi=TITLES[i][0];$('gNext').textContent=`次の称号「${TITLES[i][1]}」まで`;$('gLeft').textContent=`あと${hi-cleared}枚`;$('gBar').style.width=((cleared-lo)/(hi-lo)*100)+'%'}
  $('mC').textContent=combo;$('mE').textContent=esc;$('mB').textContent=best?best+'枚':'-';
}
function setStats(popN){
  dock();
  $('pcL').textContent=st.pc==='mix'?'相手の駒':'相手の'+pname();
  $('cnt').textContent=n;if(popN){$('cnt').classList.remove('pop');void $('cnt').offsetWidth;$('cnt').classList.add('pop')}
  if(isLife()){$('midL').textContent='ライフ';$('life').className='hearts';$('life').textContent='♥'.repeat(life)+'♡'.repeat(3-life);$('tmL').textContent='じかん'}
  else{$('midL').textContent='れんぞく';$('life').className='';$('life').textContent=combo;$('tmL').textContent='のこり'}
  showTime();
}
function showTime(){
  const lim=isLife()?moveLimit():total(),u=isLife()?moveUsed:used;
  $('barW').classList.toggle('hide',!lim);
  if(!lim){$('tm').textContent='-';$('hud').classList.remove('low');return}
  const left=Math.max(0,lim-u);$('tm').textContent=left.toFixed(1);$('bar').style.width=(left/lim*100)+'%';
  const low=left<=3&&playing&&!busy;$('hud').classList.toggle('low',low);
  if(low){const s=Math.ceil(left);if(s<lastSec){lastSec=s;tone(990,.05,'square',.05)}}else lastSec=99;
}
function nextRound(){
  const g=makeBoard(n);
  if(!g){end(true);return}
  B=g.b;K=g.K;draw();moveUsed=0;setStats(true);
  stamp('王手！');check();
  msg('王手ですね。利きのないマスへ、にげましょう','chk');
  busy=false;
}
function tick(){
  const now=performance.now(),dt=(now-last)/1000;last=now;
  if(!playing||busy)return;
  used+=dt;moveUsed+=dt;showTime();
  if(isLife()){if(moveLimit()&&moveUsed>=moveLimit())fail(-1)}
  else if(used>=total())end(false);
}
function start(){
  $('titleS').classList.add('hide');$('result').classList.add('hide');$('playS').classList.remove('hide');save();window.scrollTo(0,0);document.body.scrollTop=0;
  n=1;life=3;cleared=0;esc=0;miss=0;combo=0;maxC=0;used=0;moveUsed=0;playing=false;busy=true;clearInterval(timer);
  best0=rec[recKey()]||0;recShown=false;
  const g=makeBoard(n);B=g.b;K=g.K;draw();setStats();msg('では、まいりましょう');
  let c=3;const cd=document.createElement('div');cd.className='cntd';wood.appendChild(cd);
  const step=()=>{if(c>0){cd.textContent=c;cd.classList.remove('pop');void cd.offsetWidth;cd.classList.add('pop');tone(520,.1);c--;setTimeout(step,600)}
    else{cd.remove();tone(1040,.15);playing=true;busy=false;last=performance.now();stamp('王手！');check();msg('王手ですね。利きのないマスへ、にげましょう','chk');timer=setInterval(tick,100)}};step();
}
function fail(E){
  busy=true;miss++;combo=0;bad();shake();$('hud').classList.remove('low');
  if(isLife()){life--;floatText(E<0?K:E,'ライフ -1',true)}else{used+=2;floatText(E<0?K:E,'-2秒',true)}
  setStats();
  let h='',why='';
  if(E<0){ // 時間切れ: にげられたマスを見せる
    const ok=nbrs(K).filter(x=>safe(B,K,x));h=ok.map(x=>line(K,x,'b')).join('');ok.forEach(x=>cells[x].classList.add('ok'));
    why='時間切れです。水色のマスなら、にげられましたよ';
  }else{
    const sim=moveKing(B,K,E),hs=hitters(sim,E);
    h=hs.map(i=>line(i,E,'r',MV[B[i].k].j)).join('');
    cells[E].classList.add('ng');
    const ks=[...new Set(hs.map(i=>B[i].k))];
    why=(B[E]?'その駒は守られていますね。':'そこは利いていますね。')+ks.map(k=>NOTE[k]).join('');
    const chk=hitters(B,K);if(hs.some(i=>chk.includes(i)&&MV[B[i].k].s.length&&!nbrs(K).includes(i)))why='王手の駒の通り道のつづきですよ。'+ks.map(k=>NOTE[k]).join('');
  }
  beam.innerHTML=h;msg(why+(isLife()&&life?` のこりライフ ${life}`:''),'bad');
  setTimeout(()=>{if(!playing)return;(!isLife()||life>0)?nextRound():end(false)},isLife()?(E<0?2000:2400):1500);
}
grid.addEventListener('click',e=>{
  const el=e.target.closest('.c');if(!el||busy||!playing)return;
  const E=+el.dataset.i;if(E===K)return;
  if(!nbrs(K).includes(E)){msg('王将は、まわり8マスにだけ動けますよ','bad');return}
  if(safe(B,K,E)){
    busy=true;$('hud').classList.remove('low');
    const took=B[E]&&B[E].e,from=K;B=moveKing(B,K,E);K=E;draw(false);cells[E].classList.add('ok');
    const pk=cells[E].querySelector('.pc');if(pk)pk.classList.add('land');
    esc++;combo++;maxC=Math.max(maxC,combo);cleared=Math.max(cleared,n);n++;
    good();sparks(E);floatText(E,combo>1?`${combo}れんぞく！`:'セーフ！');setStats(true);
    let wait=isLife()?950:600;
    const rb=!recShown&&best0>0&&cleared>best0;
    if(rb){recShown=true;banner('記録更新！');fan();wait+=700}
    msg(rb?`記録更新です！ 次は${n}枚ですよ`:(took?'とってにげましたね、おみごと！ ':'おみごと、セーフです！ ')+`次は${n}枚ですよ`,'good',rb?'rec':'ok');
    setTimeout(()=>{if(playing)nextRound()},wait);
  }else fail(E);
});
function end(all){
  playing=false;busy=true;clearInterval(timer);$('hud').classList.remove('low');
  const key=recKey(),old=rec[key]||0,T=titleOf(cleared),isNew=cleared>old;
  $('rT').textContent=all?'もう置けないほどよけた！':isLife()?'ライフがなくなりました':'タイムアップ！';
  $('rMax').textContent=cleared;$('rTi').textContent=T[1];$('rCm').textContent=T[2];
  $('rEsc').textContent=esc+'回';$('rMiss').textContent=miss+'回';$('rCom').textContent=maxC+'回';
  if(isNew){rec[key]=cleared;save();fan();confetti()}
  $('rImg').src='ch-'+(isNew||all?'rec':'over')+'.webp';msg(isNew?'記録更新です、おみごと！':'まいりました……つぎこそ！','',isNew?'rec':'over');
  $('rBest').textContent=(rec[key]||0)+'枚';$('newrec').classList.toggle('hide',!isNew);
  dock();$('result').classList.remove('hide');$('rA').focus();
}

/* タイトル: ドラムリール (上下に回して、真ん中の枠に止まったものをえらぶ) */
const REELS={pc:{el:$('rPc'),list:PIECES.map(p=>[p[0],p[1]])},rl:{el:$('rRl'),list:RULES.map(r=>[r[0],r[1]])},tm:{el:$('rTm'),list:TIMES.map(t=>[t[0],t[1]])}};
const RH=52; /* styles.css の .reels --h と同じ */
function reelBuild(k){const R=REELS[k];R.el.innerHTML='<div class="pad"></div>'+R.list.map((x,i)=>`<div class="it" role="option" data-i="${i}">${x[1]}</div>`).join('')+'<div class="pad"></div>'}
function reelLook(k){const R=REELS[k],top=R.el.scrollTop;R.el.querySelectorAll('.it').forEach((it,i)=>{const d=Math.max(-2,Math.min(2,(i*RH-top)/RH)),a=Math.abs(d);it.style.transform=`rotateX(${-d*28}deg) scale(${1-a*.1})`;it.style.opacity=1-a*.45})}
function reelTo(k,smooth){const R=REELS[k],i=Math.max(0,R.list.findIndex(x=>x[0]===st[k]));R.el.scrollTo({top:i*RH,behavior:smooth?'smooth':'auto'});reelMark(k,i);reelLook(k)}
function reelMark(k,i){REELS[k].el.querySelectorAll('.it').forEach((it,j)=>{it.classList.toggle('on',j===i);it.setAttribute('aria-selected',j===i)})}
function reelPick(k,i){const R=REELS[k];i=Math.max(0,Math.min(R.list.length-1,i));reelMark(k,i);if(st[k]!==R.list[i][0]){st[k]=R.list[i][0];tone(620+i*40,.035);save();titleInfo()}}
Object.keys(REELS).forEach(k=>{const R=REELS[k];reelBuild(k);let t=0,raf=0;
  R.el.addEventListener('scroll',()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;reelLook(k);const i=Math.round(R.el.scrollTop/RH);reelPick(k,i)});clearTimeout(t);t=setTimeout(()=>{reelLook(k);reelPick(k,Math.round(R.el.scrollTop/RH))},160)},{passive:true});
  R.el.addEventListener('click',e=>{const it=e.target.closest('.it');if(!it)return;reelPick(k,+it.dataset.i);reelTo(k,true)});
});
function titleInfo(){
  $('rTmC').classList.toggle('off',!isLife());
  $('ruleHelp').textContent=isLife()?'まちがえるか、1問の時間切れでライフが1つへる。3つなくなったらおしまい。':`${st.rl}秒でどこまでふやせるか挑戦！ まちがえると2秒へるよ。`;
}
function syncTitle(){titleInfo();Object.keys(REELS).forEach(k=>reelTo(k,false))}
/* きろく: いまのルールでの、駒ごとのいちばんいい記録 */
function showRec(){
  const R=RULES.find(x=>x[0]===st.rl),T=TIMES.find(x=>x[0]===st.tm),r=rec[recKey()];
  $('recSub').textContent=pname()+'・'+R[1]+(isLife()?'・1問'+T[1]:'');
  $('hiN').textContent=r?r+'枚':'-';$('hiT').textContent=r?titleOf(r)[1]:'-';
  const tail='-'+st.rl+(isLife()?'-'+st.tm:'');
  $('recList').innerHTML=PIECES.map(p=>{const v=rec[p[0]+tail];return `<span class="${p[0]===st.pc?'now':''}">${p[1]}</span><b>${v?v+'枚':'-'}</b><i>${v?titleOf(v)[1]:''}</i>`}).join('');
  $('recS').classList.remove('hide');
}
$('recB').onclick=()=>{tone(700,.04);showRec()};
$('recOk').onclick=()=>{tone(900,.04);$('recS').classList.add('hide')};
$('recS').addEventListener('click',e=>{if(e.target.id==='recS')$('recS').classList.add('hide')});
$('howB').onclick=()=>{tone(700,.04);$('setS').classList.remove('hide')};
$('setOk').onclick=()=>{tone(900,.04);$('setS').classList.add('hide')};
$('setS').addEventListener('click',e=>{if(e.target.id==='setS')$('setS').classList.add('hide')});
$('start').onclick=start;$('rA').onclick=start;
const toTitle=()=>{playing=false;busy=true;clearInterval(timer);fx.innerHTML='';$('result').classList.add('hide');$('playS').classList.add('hide');$('titleS').classList.remove('hide');syncTitle();window.scrollTo(0,0);document.body.scrollTop=0};
$('rM').onclick=toTitle;$('toTitle').onclick=toTitle;
$('snd').onclick=()=>{sound=!sound;$('snd').textContent=sound?'音 ON':'音 OFF'};
syncTitle();

/* ホーム画面に入れたとき、ネットが無くても開けるように (sw.js はネット優先) */
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('./sw.js').catch(()=>{});
/* もう 1 つのモード (ote.js) に貸すもの */
window.__ui={tone,fan,good,bad,confetti,toTitle};
window.__app={state:()=>({n,life,cleared,esc,miss,combo,playing,busy,K,B}),makeBoard};
}
