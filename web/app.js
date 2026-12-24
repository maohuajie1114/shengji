'use strict';

const $ = s => document.querySelector(s);
const byId = id => document.getElementById(id);
const E = Replay;
const players = ['甲','乙','丙','丁'], teams = ['甲丙','乙丁'];
const positions = ['south','east','north','west'];
const icons = {
  mark:'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 2M12 17h.01',
  upload:'M4 15v5h16v-5M12 15V3m-5 5 5-5 5 5',
  download:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  add:'M12 4v16M4 12h16',
  left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',
  eye:'M2 12C7 2 17 2 22 12 17 22 7 22 2 12zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  back:'M5 5v14M19 5 9 12l10 7z',forward:'M19 5v14M5 5l10 7-10 7z',
  prev:'m18 5-10 7 10 7',next:'m6 5 10 7-10 7',
  play:'M6 4q0-2 2-1l13 8q1.5 1 0 2L8 21q-2 1-2-1Z',pause:'M6 4h4v16H6zM14 4h4v16h-4Z',
  expand:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5',
  history:'M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v5l4 2',
  locate:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M12 1v5m0 12v5M1 12h5m12 0h5M12 12h.01',
  layers:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  close:'M6 6l12 12M18 6 6 18',check:'m4 12 5 5L20 6',
  crown:'M3 6l5 5 4-7 4 7 5-5-2 11H5zm2 14h14',
  branch:'M6 4v12m0 0a3 3 0 1 1-.01 0M6 16c0-8 12-1 12-11m3 3-3-4-3 4',
  cards:'M9 5h11v15H9zM6 18 3 5l5-1M13 10l2-2 2 2-2 2z',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
  dice:'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm4 5h.1m8 0h.1m-4 4h.1m-4 4h.1m8 0h.1'
};
function icon(id) {
  return `<svg class="icon i-${id}" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"/></svg>`;
}
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));

const online=/^https?:$/.test(location.protocol);
let record, game, frames, frame, index=0, cursor=0, view=-1;
let source='离线示例', config, fork, timer, toastTimer, busy=false;
const escapeText = s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rank=n=>({11:'J',12:'Q',13:'K',14:'A',15:'过 A'})[n]||n;
const signed=n=>n>0?'+'+n:String(n);
const numeral=n=>String(n).padStart(2,'0');
const name=s=>players[s]||'全桌';
const policy=s=>escapeText(record.players[s]);
const scoreLabel=s=>s<=0?'大光':s<40?'小光':s<80?'守庄':s<120?'上庄':'上庄升级';
const position=s=>positions[(s-Math.max(view,0)+4)%4];
function pip(s) {return `<svg class="pip" aria-hidden="true"><use href="#s${s}"/></svg>`;}
function cardName(c) {
  return c>=52 ? ['小王','大王'][c-52] : ['黑桃','红桃','梅花','方块'][E.suit(c)]+rank(E.rank(c));
}
function short(cs,limit=10) {
  const visible=cs.slice(0,limit).map(c=>`<b class="s${E.suit(c)} c${c}">${c>=52?cardName(c):pip(E.suit(c))+rank(E.rank(c))}</b>`).join('');
  const more=cs.length>limit?`<span>+${cs.length-limit}</span>`:'';
  return `<span class="short" title="${cs.map(cardName).join(' ')}">${visible}${more}</span>`;
}
function trumpLabel(f) {
  if (!f.knownTrump) return '待定';
  if (f.trump<0) return '无主 '+rank(f.level);
  return `<span class="s${f.trump}">${pip(f.trump)}${rank(f.level)}</span>`;
}
function fan(cs,{gap=false,cap=33}={}) {
  if (!cs.length) return '';
  const cards=cs.slice(0,cap).map((c,i)=>{
    if(c<0) return '<i class="card"><span class="face reverse"></span></i>';
    const d=E.door(frame,c);
    const split=gap && i>0 && E.door(frame,cs[i-1])!==d;
    const s=E.suit(c),r=c>=52?cardName(c):rank(E.rank(c));
    return `<i class="card s${s} c${c}${split?' gap':''}${gap&&d===4?' mainCard':''}" title="${cardName(c)}">
      <span class="face"><b>${r}${c>=52?'':pip(s)}</b>${pip(s)}</span></i>`;
  }).join('');
  return `<span class="fan" style="--size:${Math.min(cap,cs.length)}">${cards}${cs.length>cap?`<em>+${cs.length-cap}</em>`:''}</span>`;
}
function seatBadge(s,extra='') {
  return `<span class="seatTag team${s%2} ${extra}">${name(s)}</span>`;
}
function renderStatus() {
  const f=frame;
  byId('gameLabel').innerHTML=`第 ${index+1} 局 <small>/ ${record.games.length}</small>${icon('down')}`;
  byId('levels').innerHTML=game.levels.map((v,i)=>
    `<span class="level team${i}"><i></i>${teams[i]}<b>${rank(v)}</b></span>`).join('');
  byId('trump').innerHTML=`主牌 <b>${trumpLabel(f)}</b>`;
  byId('source').textContent=source+' · 种子 '+record.seed;
  $('[data-do="gamePrev"]').disabled=index===0;
  $('[data-do="gameNext"]').disabled=index===record.games.length-1;
}
function seat(s) {
  const f=frame, cards=E.sorted(f,f.hands[s]), pos=position(s);
  const side=pos==='west'||pos==='east';
  const open=view===-1||s===view;
  let rows=[];
  // Pack side hands into a few compact rows while retaining the suit gaps.
  if (side && open) {
    const n=Math.ceil(cards.length/9);
    const target=Math.ceil(cards.length/Math.max(1,n));
    for(let i=0;i<cards.length;i+=target) rows.push(cards.slice(i,i+target));
  } else rows.push(cards);
  const body=rows.map(cs=>fan(cs,{gap:open})).join('');
  const wrap=pos==='south' && cards.length>14 || pos==='north' && cards.length>25;
  const split=Math.ceil(cards.length/2);
  const halves=wrap?fan(cards.slice(0,split),{gap:true})+fan(cards.slice(split),{gap:true}):'';
  return `<button class="seat ${pos} ${open?'':'closed'} ${cards.length>25?'pickup':''}" data-do="hand" data-i="${s}" title="${name(s)} · ${open?'查看手牌':'手牌不可见'}">
    <span class="nameplate">${seatBadge(s)}<span class="policy">${policy(s)}</span>
      ${f.dealer===s?'<strong>庄</strong>':''}<small>${cards.length} 张</small></span>
    <span class="hand ${wrap?'wide':''}">${body}</span>
    ${wrap?`<span class="hand narrow">${halves}</span>`:''}</button>`;
}
function middle() {
  const f=frame;
  if(f.phase==='end') {
    const final=game.nextLevels.indexOf(15);
    return `<div class="result">
      <div>第 ${index+1} 局结算</div><h2>${teams[(game.dealer%2)^(game.score>=80?1:0)]} · ${scoreLabel(game.score)}</h2>
      <div class="finalScore">${game.score}<small> 分</small></div>
      <p>底牌 ${E.points(game.kitty)} 分${game.multiplier?` × ${game.multiplier} = ${game.bonus} 分`:' · 庄家方守底'}</p>
      ${fan(E.sorted(f,game.kitty))}
      <p>${game.nextLevels.map((l,i)=>`${teams[i]}　${rank(game.levels[i])} → ${rank(l)}`).join('　　 ')}</p>
      ${final>=0?`<b>${teams[final]}方升过 A，赢得整场</b>`:
        fork?.active?'<button data-do="original">返回原局</button>':'<button data-do="gameNext">进入下一局 '+icon('right')+'</button>'}
    </div>`;
  }
  if(f.phase==='deal') {
    const e=f.event;
    const label=f.old?'本轮作废':e.received<100?`已发 ${e.received} / 100 张`:'亮主与垫底';
    return `<div class="deal">
      <div>${label}</div><h2>${name(e.seat)} · ${E.events[e.type]}</h2>
      ${fan(e.cards.length===0&&['take','bury'].includes(e.type)?Array(8).fill(-1):e.cards)}
    </div>`;
  }
  return `<div class="center"><b>第 ${f.ti+1} 墩</b><span>本墩 ${f.pot} 分</span></div>`+
    f.plays.map((p,i)=>{
      const won=f.winner===p.seat, flag=won?icon('crown')+'收墩':p.penalty?'甩错':i===0?'领出':'';
      return `<button class="played ${position(p.seat)} ${won?'won':''}" data-do="move" data-i="${i}"
        title="${name(p.seat)} · ${p.cards.map(cardName).join(' ')}">
        ${fan(E.sorted(f,p.cards),{cap:6})}${flag?`<span class="flag">${flag}</span>`:''}</button>`;
    }).join('');
}
function renderTable() {
  const f=frame;
  const score=f.score;
  const target=score<80?80:(Math.floor(score/40)+1)*40;
  const meter=Math.max(0,Math.min(100,score/target*100));
  const canSee=!!f.kitty?.length;
  const scoreBox=`<div class="gauge">
    <div>${teams[(f.dealer%2)^1]} · 抓分</div>
    <div class="amount"><b>${score}</b><span>/ ${target}</span></div>
    <div class="meter"><i style="width:${meter}%"></i></div></div>`;
  const kitty=`<button data-do="kitty" class="kitty" ${canSee?'':'disabled'}>
    ${icon(canSee?'cards':'lock')}底牌${canSee?icon('right'):''}</button>`;
  byId('felt').innerHTML=scoreBox+kitty+
    (f.phase==='end'?'':[0,1,2,3].map(seat).join(''))+middle();
  fitHands();
}
// The exposed corner changes with viewport, seat and hand size. Measure once
// per fan, not once per card, and batch all reads before the style writes.
function fitHands() {
  const layouts=Array.from(document.querySelectorAll('.seat:not(.closed) .fan, .deal .fan, .result .fan'),fan=>{
    const width=fan.querySelector('.face').getBoundingClientRect().width;
    const pitch=fan.querySelector('.card').getBoundingClientRect().width;
    return {fan,pitch,packed:pitch>0 && width-pitch>0.5};
  });
  for(const {fan,pitch,packed} of layouts) {
    fan.classList.toggle('packed',packed);
    fan.style.setProperty('--pitch',pitch+'px');
  }
}
new ResizeObserver(fitHands).observe(byId('felt'));

function jumpBtn(i,body,classes='') {
  return `<button class="jump ${classes} ${i===cursor?'active':''}" data-do="jump" data-i="${i}" ${i===cursor?'aria-current="step"':''}>${body}</button>`;
}
function renderLog() {
  const n=game.events.length,f=frame;
  let html='';
  if(n) html+=jumpBtn(0,icon('cards')+'亮主与垫底'+icon(f.phase==='deal'?'down':'right'),'summary setup');
  if(f.phase==='deal') {
    game.events.forEach((e,i)=>{
      const unseen=view!==-1 && i>cursor;
      const hidden=e.seat!==view && view!==-1 && ['take','bury'].includes(e.type);
      html+=jumpBtn(i,unseen?'待回放':seatBadge(e.seat)+E.events[e.type]+
        (hidden?icon('lock'):short(e.cards,6)), 'action');
    });
  }
  game.tricks.forEach((t,ti)=>{
    const at=n+ti*4,here=f.ti===ti;
    const seen=at+3<=cursor || view===-1&&!here;
    const result=seen?`<span class="outcome">${name(t.winner)} 收墩 <b>${t.points} 分</b></span>`:'';
    const label=`<span class="stepNo">${numeral(ti+1)}</span>第 ${ti+1} 墩${result}${icon(here?'down':'right')}`;
    html+=jumpBtn(at,label,'summary '+(here?'current':''));
    if(here) {
      t.plays.forEach((p,i)=>{
        const unseen=view!==-1 && at+i>cursor;
        const tag=p.penalty?`<em>罚 ${p.penalty}</em>`:
          seen && p.seat===t.winner?`<em class="winner">${icon('crown')}收墩</em>`:'';
        html+=jumpBtn(at+i,`${seatBadge(p.seat)} <span>${i?'跟牌':'领出'}</span>${unseen?'待回放':short(p.cards,6)+tag}`,'action');
      });
    }
  });
  const endLabel=f.phase==='end'||view===-1?`<b>${game.score} 分</b>`:'';
  html+=jumpBtn(frames.length-1,icon('check')+'本局结算'+endLabel,'summary');
  byId('log').innerHTML=html;
  locate(false);
}
function locate(force=true) {
  const log=byId('log'), active=log.querySelector('.active.action')||log.querySelector('.active');
  if(!active) return;
  const y=active.getBoundingClientRect().top-log.getBoundingClientRect().top;
  if(force||y<12||y+active.offsetHeight>log.clientHeight-12)
    log.scrollTop+=y-(log.clientHeight-active.offsetHeight)/2;
}
function eventDetail(e) {
  const who=name(e.seat),action=E.events[e.type];
  const trump=frame.trump===-1?'无主':['黑桃主','红桃主','梅花主','方块主'][frame.trump];
  const desc={
    show:`${who}亮出级牌，暂定${trump}。本局由${name(frame.dealer)}坐庄。`,
    raise:`${who}补亮相同级牌，其他级牌对不能再反主。`,
    counter:`${who}反主成功，改打${trump}。庄家和级别不变。`,
    take:`${who}把 8 张底牌并入手牌，接下来需要从 33 张牌中垫下 8 张。`,
    bury:`${who}垫下 8 张底牌。${e.cards.length?'底牌含 '+E.points(e.cards)+' 分。':'当前视角无法查看底牌。'}`,
    bid:`${who}参与抢反底。所有人亮完后，牌力最大且最先亮出者胜出。`,
    steal:`${who}反底成功，改打${trump}。${who}将重新拿底、垫底。`,
    switch:`原庄家一方无人可亮，换${who}坐庄，改打 ${rank(e.level)}。`,
    redeal:'无人可以首亮，重新发牌。'
  };
  return `<div class="explain"><b>${who} · ${action}</b>${short(e.cards)}<p>${desc[e.type]}</p></div>`;
}
function detail() {
  const f=frame;
  let html='',actor='',title='AI 决策';
  if (f.phase==='end') {
    title='结算明细';
    const lines=[['赢墩分',game.captured],['抠底所得',signed(game.bonus)],['甩错净分',signed(game.penalty)],['合计',game.score]];
    html=lines.map(([k,v])=>`<div class="resultLine">${k}<b>${v} 分</b></div>`).join('');
    if(game.nextLevels.every(v=>v<15)) html+=`<p>下局应由${name(game.nextDealer)}接庄</p>`;
  } else if(f.phase==='deal') {
    title='定庄与定主';
    html=eventDetail(f.event);
  } else {
    const p=f.play,random=record.players[p.seat]==='随机',canTry=!!config && !fork?.active;
    actor=seatBadge(p.seat)+policy(p.seat);
    if(p.penalty) html+=`<div class="fine">甩错罚 ${p.penalty} 分，实际领出 ${short(p.cards,5)}</div>`;
    if(p.count===null) {
      html+=`<div class="explain">${icon('lock')} 当前视角可见实际出牌${short(p.cards)}
        <p>切换到${name(p.seat)}的视角或全知视角，可查看候选和偏好分。</p></div>`;
    } else if(!p.options.length) {
      html+='<div class="explain">这手牌没有记录候选。</div>';
    } else {
      const substituted=fork?.active && cursor===fork.at;
      html+=`<div class="colHead"><span>${p.options[0].manual?'自选与原候选':'候选 · 共 '+p.count+' 手'}</span><span>${random?'':'偏好分'}</span><span></span></div>`;
      p.options.slice(0,4).forEach((o,i)=>{
        const digits=Math.abs(o.value)<100?2:1;
        const score=random||o.manual?'':o.value.toFixed(digits);
        const choice=i===0?`<em>${substituted?'试打':'已选'}</em>`:
          canTry?`<button class="try" data-do="branch" data-i="${i}">改打</button>`:'';
        html+=`<div class="option ${i===0?'picked':''}">
          <button data-do="option" data-i="${i}" title="查看完整候选">${short(o.cards,5)}</button>
          <span>${score}</span>${choice}</div>`;
      });
      let note=random?'随机策略不计算偏好分':p.searched?'含残局推演 · 仅供本手比较':'偏好分仅供本手比较';
      if(p.count>1) {
        note+=canTry?' · 改打可对比本局结果':fork?.active?' · 当前为试打局':
          config===null?' · 导入牌谱仅供回放':' · 启动本地服务可改打';
      }
      html+=`<p class="note">${note}</p>`;
    }
  }
  byId('decisionTitle').textContent=title;
  if(f.play && f.play.count!==null && config && !fork?.active)
    actor+=`<button class="manual" data-do="custom">${icon('cards')}自选牌</button>`;
  byId('actor').innerHTML=actor;
  byId('detail').innerHTML=html;
}
function renderFork() {
  const box=byId('fork');
  box.hidden=!fork;
  if(!fork) return;
  const original=record.games[index],alt=fork.game;
  const score=view===-1 || frame.phase==='end'?`原局 ${original.score} → 试打 ${alt.score} 分（${signed(alt.score-original.score)}）`:'回放至结算后查看分差';
  box.innerHTML=`<div>
    <button class="${fork.active?'':'chosen'}" data-do="original">原局</button>
    <button class="${fork.active?'chosen':''}" data-do="alternate">试打局</button>
    <button data-do="jump" data-i="${fork.at}">第 ${fork.trick+1} 墩 · ${name(fork.seat)}改打</button>
    <button data-do="discard" aria-label="退出试打" title="退出试打">${icon('close')}</button>
  </div><p>抓分方　${score}</p>`;
}
function renderControls() {
  const f=frame;
  const label=f.phase==='end'?'本局结算':f.phase==='deal'?'亮主与垫底':`第 <b>${f.ti+1}</b> / ${game.tricks.length} 墩`;
  byId('progress').innerHTML=label;
  const range=byId('cursor');
  range.max=frames.length-1;
  range.value=cursor;
  range.setAttribute('aria-valuetext',f.phase==='trick'?`第${f.ti+1}墩 第${f.pi+1}手`:label);
  const ticks=byId('ticks');
  ticks.style.setProperty('--pct',100*cursor/(frames.length-1)+'%');
  ticks.innerHTML=game.tricks.map((_,i)=>`<i style="left:${100*(game.events.length+4*i)/(frames.length-1)}%"></i>`).join('');
  for (const act of ['prev','trickPrev','next','trickNext']) {
    $('[data-do="'+act+'"]').disabled=act==='prev'||act==='trickPrev'?cursor===0:cursor===frames.length-1;
  }
  $('[data-do="play"]').innerHTML=icon(timer?'pause':'play');
}
function render() {
  frame=E.visible(frames[cursor],view);
  byId('noteTitle').textContent='笔记'+(record.notes.length?' '+record.notes.length:'');
  $('[data-do="notes"]').classList.toggle('marked',!!currentNote());
  renderStatus();
  renderTable();
  renderControls();
  renderFork();
  detail();
  renderLog();
  // Browser bookmarks reopen the exact step. Never put private notes in the URL.
  if(config&&!fork?.active) {
    const qs=new URLSearchParams({...config,game:index+1,view});
    if(frame.phase==='trick') {
      qs.set('trick',frame.ti+1);
      qs.set('play',frame.pi+1);
    } else qs.set('step',cursor+1);
    window.history.replaceState(null,'','#'+qs);
  }
}
function pause() {
  clearInterval(timer);
  timer=undefined;
  $('[data-do="play"]').innerHTML=icon('play');
}
function go(n,auto=false) {
  if(!auto||n>=frames.length-1) pause();
  cursor=Math.max(0,Math.min(frames.length-1,n));
  render();
}
function togglePlay() {
  if(timer) return pause();
  if(cursor===frames.length-1) go(0);
  timer=setInterval(()=>go(cursor+1,true),1250/Number(byId('speed').value));
  renderControls();
}
function jumpTrick(delta) {
  const f=frame;
  if(f.phase==='deal') return go(delta<0?0:game.events.length);
  if(f.phase==='end') return go(frames.length-2);
  if(f.ti===0&&delta<0) return go(0);
  go(game.events.length+(f.ti+delta)*4+f.pi);
}
function loadGame(i,open=false) {
  if(i<0||i>=record.games.length) return;
  fork=undefined;
  index=i;
  game=record.games[i];
  frames=E.timeline(game);
  byId('log').scrollTop=0;
  go(open?game.events.length+3:0);
}
function loadMatch(m,label,params) {
  E.validateMatch(m);
  // Validate transitions as well, before replacing the current replay.
  for (const g of m.games) E.timeline(g);
  record=m; source=label; config=params;
  restoreNotes();
  byId('workspace').hidden=false;
  byId('error').hidden=true;
  loadGame(0,true);
}

const modal=byId('modal');
function popup(title,body) {
  pause();
  byId('heading').textContent=title;
  byId('content').innerHTML=body;
  modal.showModal();
  byId('content').scrollTop=0;
}
function toast(message) {
  const t=byId('toast');
  clearTimeout(toastTimer);
  t.textContent=message;
  t.hidden=false;
  toastTimer=setTimeout(()=>t.hidden=true,4000);
}
function showCards(title,cs,desc='') {
  const groups=[4,0,1,2,3].map(d=>E.sorted(frame,cs.filter(c=>E.door(frame,c)===d))).filter(g=>g.length);
  const html=groups.map(g=>{
    const d=E.door(frame,g[0]);
    const label=['黑桃','红桃','梅花','方块','主牌'][d];
    let h=`<div class="suitRow">${label}　${g.length} 张</div>`;
    for(let i=0;i<g.length;i+=10) h+=fan(g.slice(i,i+10));
    return h;
  }).join('');
  popup(title,`<p>${cs.length} 张牌　共 ${E.points(cs)} 分</p>${html}${desc}`);
}
function showGames() {
  const known=view===-1||index===record.games.length-1&&frame.phase==='end';
  const rows=record.games.map((g,i)=>{
    const reveal=view===-1 || i<index || i===index&&frame.phase==='end';
    return `<button data-do="game" data-i="${i}" class="gameRow ${i===index?'picked':''}"><b>第 ${i+1} 局</b>
      ${reveal?`<span>${rank(g.levels[0])} / ${rank(g.levels[1])}</span><span>${name(g.dealer)}庄</span>
        <span>${trumpLabel({...g,knownTrump:true})}</span><b>${g.score} 分</b><span>${scoreLabel(g.score)}</span>`:
        '<span>待回放</span>'}</button>`;
  }).join('');
  popup('整场记录',`<p>共 ${record.games.length} 局${known?'　'+teams[record.winner]+'方获胜':''}　种子 ${record.seed}</p>
    <div class="gameRow hint"><span>局次</span><span>甲丙 / 乙丁</span><span>庄家</span><span>主牌</span><span>抓分</span><span>结果</span></div>${rows}`);
  byId('content').querySelector('.picked')?.scrollIntoView({block:'nearest'});
}
function help() {
  popup('复盘指南',`<div class="guide">
    <h3>牌桌</h3>
    <p>甲丙、乙丁分别搭档。座次逆时针轮转。点击座位或桌上的牌可放大查看。金边为主牌，皇冠标记收墩者。</p>
    <p>左上为抓分方的累计得分和下一个门槛。80 分上庄，120 分开始升级。最后一墩后进入结算，此时加上抠底所得。</p>
    <h3>视角与改打</h3>
    <p>选择单人视角时，该座位移到下方，隐藏其他手牌、未见底牌与他人的候选。导出的原局文件始终包含完整牌谱。</p>
    <p>偏好分越高，策略越倾向于该候选。分数不表示胜率。使用「启动复盘.cmd」启动本地服务后，可在新对局中改打一手，比较本局抓分变化。切换局次会退出试打。</p>
    <h3>快捷键</h3>
    <div class="keys"><span>← →</span>上一步 / 下一步<span>↑ ↓</span>上一墩 / 下一墩<span>空格</span>播放 / 暂停
      <span>Home / End</span>亮主 / 结算<span>B</span>写笔记或留书签<span>F</span>切换全屏<span>?</span>查看说明</div></div>`);
}
function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
function newDialog() {
  if(!online) return popup('开启新对局',`<div class="guide"><p>离线模式可直接回看示例牌局，也可导入已有牌谱。</p>
    <p>如需生成新牌局或改打，请双击项目根目录的 <b>启动复盘.cmd</b>，在自动打开的页面中操作。</p>
    <button class="primary" data-do="import">导入牌谱</button></div>`);
  const select=(id,choice)=>`<label>${id==='a'?'甲丙':'乙丁'}方
    <select name="${id}">${[['ai','自博弈 AI'],['base','规则基线'],['random','随机']].map(([k,v])=>
      `<option value="${k}" ${choice===k?'selected':''}>${v}</option>`).join('')}</select></label>`;
  popup('新对局',`<form id="newMatch">
    <div class="choices">${select('a',config?.a||'ai')}${select('b',config?.b||'base')}</div>
    <label>发牌种子<div class="seed"><input name="seed" type="number" value="${randomSeed()}" required min="0" max="4294967295">
      <button data-do="random" type="button">${icon('dice')} 随机</button></div></label>
    <p>保持种子和对阵策略一致，可以重现同一场对局。</p>
    <button type="submit" class="primary">生成整场对局</button></form>`);
  byId('newMatch').onsubmit=e=>{
    e.preventDefault();
    const params=Object.fromEntries(new FormData(e.target));
    modal.close();
    requestMatch(params);
  };
}
async function readApi(path,params) {
  const result=await fetch('/api/'+path+'?'+new URLSearchParams(params),{cache:'no-store',signal:AbortSignal.timeout(30000)});
  if(result.status===400) throw Error((await result.json()).error);
  if(!result.ok) throw Error('生成失败，请确认本地复盘服务正在运行。');
  return result.json();
}
async function requestMatch(params,position) {
  if(busy) return;
  busy=true; pause();
  try {
    const m=await readApi('match',params);
    loadMatch(m,'本地对局',params);
    if(position) restorePosition(position);
  } catch(err) {
    const msg='未能生成牌局，请通过「启动复盘.cmd」启动服务。';
    if(record) toast(msg); else fallback(msg);
    console.warn(err);
  } finally {busy=false;}
}
async function branch(i,custom) {
  if(!config||fork?.active||busy) return;
  busy=true; pause();
  const original=game, at=cursor, ti=frame.ti, pi=frame.pi;
  try {
    const params=custom?{cards:custom.join(',')}:{option:i};
    const alt=await readApi('branch',{...config,game:index,trick:ti,play:pi,...params});
    E.validate(alt);
    const chosen=custom||original.tricks[ti].plays[pi].options[i].cards;
    const key=cs=>[...cs].sort((a,b)=>a-b).join();
    if(alt.model!==record.model || key(alt.tricks[ti].plays[pi].attempt)!==key(chosen))
      throw Error('模型可能已更新，请重新生成对局。');
    if(original!==game||cursor!==at||custom&&!modal.open) return;
    if(custom) modal.close();
    fork={game:alt,at,trick:ti,seat:frame.play.seat,active:true};
    switchFork(true);
  } catch(err) {
    if(custom && modal.open && byId('selectionError')) {
      byId('selectionError').textContent=err.message;
      return;
    }
    toast('改打失败，请重新生成本地对局后再试。');
    console.warn(err);
  } finally {busy=false;}
}
let restored=[], selected=new Set();
function custom() {
  const f=frame,p=f.play;
  if(!config||!p||p.count===null||fork?.active) return;
  restored=E.sorted(f,[...f.hands[p.seat],...p.cards]);
  selected.clear();
  const tip=f.pi?`本墩领出 ${short(f.plays[0].cards)}　请跟 ${f.plays[0].cards.length} 张`:'领出须同门，可选择多组甩牌。';
  const buttons=restored.map((c,i)=>`<button data-do="pick" data-i="${i}" aria-pressed="false" aria-label="${cardName(c)}">${fan([c],{gap:true})}</button>`).join('');
  popup(`${name(p.seat)} · 自选牌`,`<p>${tip}</p>
    <p>原选择 ${short(p.attempt,25)}</p><div id="deck">${buttons}</div>
    <p class="fine" id="selectionError" role="alert"></p>
    <div class="selectionBar"><span id="selection"></span>
      <button data-do="clear">重选</button>
      <button class="primary" data-do="submit">试打这手</button>
    </div>`);
  updateSelection();
}
function updateSelection() {
  const cs=[...selected].map(i=>restored[i]);
  byId('selectionError').textContent='';
  byId('selection').textContent=`已选 ${cs.length} 张 · ${E.points(cs)} 分`;
  byId('deck').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',selected.has(i)));
  $('[data-do="submit"]').disabled=!cs.length;
}
function pick(i) {
  if(selected.has(i)) selected.delete(i);
  else selected.add(i);
  updateSelection();
}
function switchFork(active,discard=false) {
  if(!fork) return;
  const at=fork.at;
  fork.active=active;
  game=active?fork.game:record.games[index];
  frames=E.timeline(game);
  if(discard) fork=undefined;
  go(at);
}
// Attach a note to the original game and its exact action. Both the JSON and
// the browser copy are private to this user unless they share the export.
const noteKey=()=>JSON.stringify(['double-up-notes',record.seed,record.model,record.players]);
const currentNote=()=>!fork?.active && record.notes.find(x=>x.game===index&&x.at===cursor);
function restoreNotes() {
  let saved=record.notes;
  if(!Array.isArray(saved)) {
    try {saved=JSON.parse(localStorage.getItem(noteKey()));} catch { saved=[]; }
  }
  record.notes=Array.isArray(saved)?saved.filter(x=>{
    if(!x || !Number.isInteger(x.game) || !Number.isInteger(x.at) || typeof x.text!=='string') return false;
    const g=record.games[x.game];
    return g && x.at>=0 && x.at<=g.events.length+4*g.tricks.length && x.text.length<=500;
  }).map(({game,at,text})=>({game,at,text})):[];
}
function notePosition(g,at) {
  const game=record.games[g], k=at-game.events.length;
  const step=k<0?E.events[game.events[at].type]:k===game.tricks.length*4?'结算':
    '第 '+(1+Math.floor(k/4))+' 墩 · 第 '+(k%4+1)+' 手';
  return '第 '+(g+1)+' 局 · '+step;
}
function showNotes() {
  if(!record) return;
  const existing=currentNote();
  const editor=fork?.active?'<p>当前为试打局。返回原局后可以标记这一步。</p>':
    '<strong>'+notePosition(index,cursor)+'</strong>'+
    '<textarea id="memo" maxlength="500" placeholder="写下想法，或直接保存为书签" aria-label="复盘笔记内容"></textarea>'+
    '<div class="memoActions">'+(existing?'<button data-do="removeNote">删除这条</button>':'')+
    '<button class="primary" data-do="saveNote">'+(existing?'更新笔记':'保存笔记')+'</button></div>';
  const rows=record.notes.map((x,i)=>'<button class="memoRow" data-do="visitNote" data-i="'+i+'"><b>'+
    notePosition(x.game,x.at)+'</b><span>'+escapeText(x.text||'书签')+'</span></button>').join('');
  popup('复盘笔记',editor+'<p class="noteInfo">笔记保存在本机浏览器，也会随整场牌谱导出。点击记录可跳回对应步骤。</p>'+rows);
  if(byId('memo')) {byId('memo').value=existing?.text||''; byId('memo').focus();}
}
function persistNotes() {
  try {localStorage.setItem(noteKey(),JSON.stringify(record.notes));}
  catch {toast('本次笔记可随牌谱导出，浏览器未允许本地保存。');}
  modal.close(); render();
}
function saveNote() {
  const item=currentNote()||{game:index,at:cursor};
  item.text=byId('memo').value.trim();
  if(!currentNote()) record.notes.push(item);
  record.notes.sort((a,b)=>a.game-b.game||a.at-b.at);
  persistNotes();
}
function removeNote() {
  record.notes=record.notes.filter(n=>n!==currentNote());
  persistNotes();
}
function visitNote(i) {
  const item=record.notes[i];
  modal.close(); loadGame(item.game); go(item.at);
}
function exportRecord() {
  if(!record) return;
  const el=document.createElement('a');
  el.href=URL.createObjectURL(new Blob([JSON.stringify(record)],{type:'application/json'}));
  el.download='双倍升级-'+record.seed+'.json';
  el.click();
  setTimeout(()=>URL.revokeObjectURL(el.href),5000);
  if(fork) toast('已导出原始整场牌谱，未包含试打分支。');
}
byId('file').onchange=async e=>{
  const file=e.target.files[0];
  if(!file) return;
  e.target.value='';
  try {
    if(file.size>64*1024*1024) throw Error('文件超过 64 MB');
    loadMatch(JSON.parse((await file.text()).replace(/^\uFEFF/,'')),'导入牌谱',null);
  } catch(err) {
    toast('读取失败，请检查 JSON 牌谱格式和完整性。');
    console.warn(err);
  }
};
async function fullscreen() {
  try {
    if(document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {toast('当前浏览器无法切换全屏。');}
}
const actions={
  notes:showNotes,saveNote:saveNote,removeNote:removeNote,visitNote:visitNote,
  help,import:()=>{pause();modal.close();byId('file').click();},export:exportRecord,new:newDialog,
  random:()=>{$('input[name=seed]').value=randomSeed();},close:()=>modal.close(),
  games:showGames,game:i=>{modal.close();loadGame(i);},gameNext:()=>loadGame(index+1),gamePrev:()=>loadGame(index-1),
  start:()=>go(0),end:()=>go(frames.length-1),play:togglePlay,prev:()=>go(cursor-1),next:()=>go(cursor+1),
  trickPrev:()=>jumpTrick(-1),trickNext:()=>jumpTrick(1),locate:()=>locate(),jump:go,fullscreen,
  hand:i=>{
    if(view!==-1&&i!==view) return toast('当前视角无法查看该座位的手牌。');
    showCards(name(i)+' · '+policy(i).replaceAll('&amp;','&'),frame.hands[i]);
  },
  move:i=>{
    const p=frame.plays[i];
    showCards(name(p.seat)+' · '+(i?'跟牌':'领出'),p.cards,p.penalty?`<p>尝试甩牌 ${short(p.attempt,25)}　罚 ${p.penalty} 分</p>`:'');
  },
  option:i=>showCards('候选 '+(i+1),frame.play.options[i].cards),kitty:()=>showCards('底牌',frame.kitty),
  custom,pick,clear:()=>{selected.clear();updateSelection();},submit:()=>branch(null,[...selected].map(i=>restored[i])),
  branch,original:()=>switchFork(false),alternate:()=>switchFork(true),discard:()=>switchFork(false,true)
};
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-do]');
  if(!b||b.disabled) return;
  actions[b.dataset.do]?.(Number(b.dataset.i));
});
byId('openRules').addEventListener('click',pause);
byId('cursor').oninput=e=>go(Number(e.target.value));
byId('perspective').onchange=e=>{
  view=Number(e.target.value);
  e.target.blur();
  pause(); render();
};
byId('speed').onchange=e=>{e.target.blur();if(timer){pause();togglePlay();}};
document.addEventListener('keydown',e=>{
  if(!record||document.querySelector('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('select,input:not([type=range])')) return;
  if(e.key===' '&&e.target.id==='openRules')return;
  const k={b:'notes',B:'notes',ArrowLeft:'prev',ArrowRight:'next',ArrowUp:'trickPrev',ArrowDown:'trickNext',
    Home:'start',End:'end',' ':'play',f:'fullscreen',F:'fullscreen','?':'help'}[e.key];
  if(!k) return;
  e.preventDefault();
  actions[k]();
});
function fallback(message='') {
  if(window.SAMPLE) {
    try {
      loadMatch(window.SAMPLE,'示例牌谱',undefined);
      if(message) toast(message);
      return;
    } catch(err) {console.warn(err);}
  }
  byId('error').hidden=false;
  byId('error').textContent=message||'未找到示例牌谱，请导入本地 JSON 文件。';
}
function restorePosition(q) {
  const number=(key,lo,hi,defaultValue)=>{
    const n=Number(q.get(key));
    return q.has(key)&&Number.isInteger(n)&&n>=lo&&n<=hi?n:defaultValue;
  };
  view=number('view',-1,3,-1);
  byId('perspective').value=view;
  loadGame(number('game',1,record.games.length,1)-1,true);
  const ti=number('trick',1,game.tricks.length,0);
  if(ti) go(game.events.length+(ti-1)*4+number('play',1,4,1)-1);
  else if(q.has('step')) go(number('step',1,frames.length,1)-1);
}
function openAddress() {
  const q=new URLSearchParams(location.hash.slice(1));
  const mode=(key,fallback)=>['ai','base','random'].includes(q.get(key))?q.get(key):fallback;
  const seed=Number(q.get('seed'));
  if(online) requestMatch({
    seed:q.has('seed')&&Number.isInteger(seed)&&seed>=0&&seed<=4294967295?seed:42,
    a:mode('a','ai'),b:mode('b','base')
  },q);
  else {
    fallback();
    if(record&&q.size) restorePosition(q);
  }
}
window.addEventListener('hashchange',openAddress);
openAddress();
