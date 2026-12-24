'use strict';

const $ = s => document.querySelector(s);
const byId = id => document.getElementById(id);
const E = Replay;
const M = MatchText;
const {players,teams} = M;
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
let source=M.source.offline, config, fork, timer, toastTimer, busy=false;
const escapeText = s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rank=n=>({11:'J',12:'Q',13:'K',14:'A',15:M.result.pastAce})[n]||n;
const signed=n=>n>0?'+'+n:String(n);
const numeral=n=>String(n).padStart(2,'0');
const name=s=>players[s]||M.table.all;
// Earlier JSON files store display names. Current records store stable policy IDs.
const policyName=value=>Object.hasOwn(M.policies,value)?M.policies[value]:value;
const policy=s=>escapeText(policyName(record.players[s]));
const scoreLabel=s=>s<=0?M.result.shutout:s<40?M.result.nearShutout:s<80?M.result.defended:
  s<120?M.result.takeover:M.result.advance;
const position=s=>positions[(s-Math.max(view,0)+4)%4];
function pip(s) {return `<svg class="pip" aria-hidden="true"><use href="#s${s}"/></svg>`;}
function cardName(c) {
  return c>=52 ? M.cards.jokers[c-52] : M.cards.suits[E.suit(c)]+rank(E.rank(c));
}
function short(cs,limit=10) {
  const visible=cs.slice(0,limit).map(c=>`<b class="s${E.suit(c)} c${c}">${c>=52?cardName(c):pip(E.suit(c))+rank(E.rank(c))}</b>`).join('');
  const more=cs.length>limit?`<span>+${cs.length-limit}</span>`:'';
  return `<span class="short" title="${cs.map(cardName).join(' ')}">${visible}${more}</span>`;
}
function trumpLabel(f) {
  if (!f.knownTrump) return M.cards.pending;
  if (f.trump<0) return message(M.cards.noTrumpLevel,{level:rank(f.level)});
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
  byId('gameLabel').innerHTML=`${message(M.table.game,{game:index+1})} <small>/ ${record.games.length}</small>${icon('down')}`;
  byId('levels').innerHTML=game.levels.map((v,i)=>
    `<span class="level team${i}"><i></i>${teams[i]}<b>${rank(v)}</b></span>`).join('');
  byId('trump').innerHTML=`${M.cards.trump} <b>${trumpLabel(f)}</b>`;
  byId('source').textContent=message(M.source.label,{source,seed:record.seed});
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
  return `<button class="seat ${pos} ${open?'':'closed'} ${cards.length>25?'pickup':''}" data-do="hand" data-i="${s}" title="${name(s)} · ${open?M.table.showHand:M.table.hiddenHand}">
    <span class="nameplate">${seatBadge(s)}<span class="policy">${policy(s)}</span>
      ${f.dealer===s?`<strong>${M.table.dealer}</strong>`:''}<small>${message(M.cards.count,{count:cards.length})}</small></span>
    <span class="hand ${wrap?'wide':''}">${body}</span>
    ${wrap?`<span class="hand narrow">${halves}</span>`:''}</button>`;
}
function middle() {
  const f=frame;
  if(f.phase==='end') {
    const final=game.nextLevels.indexOf(15);
    const [first,second]=game.nextLevels.map((l,i)=>message(M.result.levels,{
      team:teams[i],previous:rank(game.levels[i]),next:rank(l)
    }));
    const kitty=message(game.multiplier?M.result.kittyWon:M.result.kittyHeld,{
      points:E.points(game.kitty),multiplier:game.multiplier,bonus:game.bonus
    });
    return `<div class="result">
      <div>${message(M.result.game,{game:index+1})}</div><h2>${teams[(game.dealer%2)^(game.score>=80?1:0)]} · ${scoreLabel(game.score)}</h2>
      <div class="finalScore">${game.score}<small> ${M.cards.unit}</small></div>
      <p>${kitty}</p>
      ${fan(E.sorted(f,game.kitty))}
      <p>${message(M.result.levelComparison,{first,second})}</p>
      ${final>=0?`<b>${message(M.result.matchWinner,{team:teams[final]})}</b>`:
        fork?.active?`<button data-do="original">${M.branch.back}</button>`:
          `<button data-do="gameNext">${M.result.nextGame} ${icon('right')}</button>`}
    </div>`;
  }
  if(f.phase==='deal') {
    const e=f.event;
    const label=f.old?M.deal.cancelled:e.received<100?message(M.deal.progress,{count:e.received}):M.deal.title;
    return `<div class="deal">
      <div>${label}</div><h2>${name(e.seat)} · ${E.events[e.type]}</h2>
      ${fan(e.cards.length===0&&['take','bury'].includes(e.type)?Array(8).fill(-1):e.cards)}
    </div>`;
  }
  return `<div class="center"><b>${message(M.table.trick,{trick:f.ti+1})}</b><span>${message(M.table.trickPoints,{points:f.pot})}</span></div>`+
    f.plays.map((p,i)=>{
      const won=f.winner===p.seat, flag=won?icon('crown')+M.table.won:p.penalty?M.table.failedThrow:i===0?M.table.lead:'';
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
    <div>${teams[(f.dealer%2)^1]} · ${M.table.attack}</div>
    <div class="amount"><b>${score}</b><span>/ ${target}</span></div>
    <div class="meter"><i style="width:${meter}%"></i></div></div>`;
  const kitty=`<button data-do="kitty" class="kitty" ${canSee?'':'disabled'}>
    ${icon(canSee?'cards':'lock')}${M.table.kitty}${canSee?icon('right'):''}</button>`;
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
  if(n) html+=jumpBtn(0,icon('cards')+M.deal.title+icon(f.phase==='deal'?'down':'right'),'summary setup');
  if(f.phase==='deal') {
    game.events.forEach((e,i)=>{
      const unseen=view!==-1 && i>cursor;
      const hidden=e.seat!==view && view!==-1 && ['take','bury'].includes(e.type);
      html+=jumpBtn(i,unseen?M.table.unseen:seatBadge(e.seat)+E.events[e.type]+
        (hidden?icon('lock'):short(e.cards,6)), 'action');
    });
  }
  game.tricks.forEach((t,ti)=>{
    const at=n+ti*4,here=f.ti===ti;
    const seen=at+3<=cursor || view===-1&&!here;
    const result=seen?`<span class="outcome">${name(t.winner)} ${M.table.won} <b>${message(M.cards.points,{points:t.points})}</b></span>`:'';
    const label=`<span class="stepNo">${numeral(ti+1)}</span>${message(M.table.trick,{trick:ti+1})}${result}${icon(here?'down':'right')}`;
    html+=jumpBtn(at,label,'summary '+(here?'current':''));
    if(here) {
      t.plays.forEach((p,i)=>{
        const unseen=view!==-1 && at+i>cursor;
        const tag=p.penalty?`<em>${message(M.table.penalty,{points:p.penalty})}</em>`:
          seen && p.seat===t.winner?`<em class="winner">${icon('crown')}${M.table.won}</em>`:'';
        html+=jumpBtn(at+i,`${seatBadge(p.seat)} <span>${i?M.table.follow:M.table.lead}</span>${unseen?M.table.unseen:short(p.cards,6)+tag}`,'action');
      });
    }
  });
  const endLabel=f.phase==='end'||view===-1?`<b>${message(M.cards.points,{points:game.score})}</b>`:'';
  html+=jumpBtn(frames.length-1,icon('check')+M.table.summary+endLabel,'summary');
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
  const trump=frame.trump===-1?M.cards.noTrump:M.cards.trumpSuits[frame.trump];
  const kitty=e.cards.length?message(M.deal.visibleKitty,{points:E.points(e.cards)}):M.deal.hiddenKitty;
  const desc=message(M.deal[e.type],{who,trump,kitty,dealer:name(frame.dealer),level:rank(e.level)});
  return `<div class="explain"><b>${who} · ${action}</b>${short(e.cards)}<p>${desc}</p></div>`;
}
function detail() {
  const f=frame;
  let html='',actor='',title=M.decision.title;
  if (f.phase==='end') {
    title=M.result.details;
    const lines=[[M.result.captured,game.captured],[M.result.bonus,signed(game.bonus)],
      [M.result.penalty,signed(game.penalty)],[M.result.total,game.score]];
    html=lines.map(([k,v])=>`<div class="resultLine">${k}<b>${message(M.cards.points,{points:v})}</b></div>`).join('');
    if(game.nextLevels.every(v=>v<15)) html+=`<p>${message(M.result.nextDealer,{dealer:name(game.nextDealer)})}</p>`;
  } else if(f.phase==='deal') {
    title=M.deal.details;
    html=eventDetail(f.event);
  } else {
    const p=f.play,random=policyName(record.players[p.seat])===M.policies.random,canTry=!!config && !fork?.active;
    actor=seatBadge(p.seat)+policy(p.seat);
    if(p.penalty) html+=`<div class="fine">${message(M.decision.penalty,{penalty:p.penalty,cards:short(p.cards,5)})}</div>`;
    if(p.count===null) {
      html+=`<div class="explain">${icon('lock')} ${message(M.decision.visible,{cards:short(p.cards)})}
        <p>${message(M.decision.hidden,{who:name(p.seat)})}</p></div>`;
    } else if(!p.options.length) {
      html+=`<div class="explain">${M.decision.empty}</div>`;
    } else {
      const substituted=fork?.active && cursor===fork.at;
      const heading=p.options[0].manual?M.decision.custom:message(M.decision.count,{count:p.count});
      html+=`<div class="colHead"><span>${heading}</span><span>${random?'':M.decision.preference}</span><span></span></div>`;
      p.options.slice(0,4).forEach((o,i)=>{
        const digits=Math.abs(o.value)<100?2:1;
        const score=random||o.manual?'':o.value.toFixed(digits);
        const choice=i===0?`<em>${substituted?M.decision.trial:M.decision.chosen}</em>`:
          canTry?`<button class="try" data-do="branch" data-i="${i}">${M.decision.try}</button>`:'';
        html+=`<div class="option ${i===0?'picked':''}">
          <button data-do="option" data-i="${i}" title="${M.decision.viewOption}">${short(o.cards,5)}</button>
          <span>${score}</span>${choice}</div>`;
      });
      let note=random?M.decision.random:p.searched?M.decision.search:M.decision.scope;
      if(p.count>1) {
        note+=' · '+(canTry?M.decision.compare:fork?.active?M.decision.alternate:
          config===null?M.decision.imported:M.decision.offline);
      }
      html+=`<p class="note">${note}</p>`;
    }
  }
  byId('decisionTitle').textContent=title;
  if(f.play && f.play.count!==null && config && !fork?.active)
    actor+=`<button class="manual" data-do="custom">${icon('cards')}${M.branch.custom}</button>`;
  byId('actor').innerHTML=actor;
  byId('detail').innerHTML=html;
}
function renderFork() {
  const box=byId('fork');
  box.hidden=!fork;
  if(!fork) return;
  const original=record.games[index],alt=fork.game;
  const score=view===-1 || frame.phase==='end'?message(M.branch.score,{
    original:original.score,alternate:alt.score,difference:signed(alt.score-original.score)
  }):M.branch.pending;
  box.innerHTML=`<div>
    <button class="${fork.active?'':'chosen'}" data-do="original">${M.branch.original}</button>
    <button class="${fork.active?'chosen':''}" data-do="alternate">${M.branch.alternate}</button>
    <button data-do="jump" data-i="${fork.at}">${message(M.branch.move,{trick:fork.trick+1,who:name(fork.seat)})}</button>
    <button data-do="discard" aria-label="${M.branch.close}" title="${M.branch.close}">${icon('close')}</button>
  </div><p>${message(M.branch.attackers,{score})}</p>`;
}
function renderControls() {
  const f=frame;
  const label=f.phase==='end'?M.table.summary:f.phase==='deal'?M.deal.title:
    message(M.table.trickProgress,{trick:`<b>${f.ti+1}</b>`,count:game.tricks.length});
  byId('progress').innerHTML=label;
  const range=byId('cursor');
  range.max=frames.length-1;
  range.value=cursor;
  range.setAttribute('aria-valuetext',f.phase==='trick'?message(M.table.step,{trick:f.ti+1,play:f.pi+1}):label);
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
  byId('noteTitle').textContent=M.notes.button+(record.notes.length?' '+record.notes.length:'');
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
    const label=d===4?M.cards.trump:M.cards.suits[d];
    let h=`<div class="suitRow">${message(M.cards.suitCount,{suit:label,count:g.length})}</div>`;
    for(let i=0;i<g.length;i+=10) h+=fan(g.slice(i,i+10));
    return h;
  }).join('');
  popup(title,`<p>${message(M.cards.total,{count:cs.length,points:E.points(cs)})}</p>${html}${desc}`);
}
function showGames() {
  const known=view===-1||index===record.games.length-1&&frame.phase==='end';
  const rows=record.games.map((g,i)=>{
    const reveal=view===-1 || i<index || i===index&&frame.phase==='end';
    return `<button data-do="game" data-i="${i}" class="gameRow ${i===index?'picked':''}"><b>${message(M.table.game,{game:i+1})}</b>
      ${reveal?`<span>${rank(g.levels[0])} / ${rank(g.levels[1])}</span><span>${name(g.dealer)}${M.table.dealer}</span>
        <span>${trumpLabel({...g,knownTrump:true})}</span><b>${message(M.cards.points,{points:g.score})}</b><span>${scoreLabel(g.score)}</span>`:
        `<span>${M.table.unseen}</span>`}</button>`;
  }).join('');
  const summary=message(known?M.games.finalSummary:M.games.summary,{
    count:record.games.length,team:teams[record.winner],seed:record.seed
  });
  popup(M.games.title,`<p>${summary}</p>
    <div class="gameRow hint">${M.games.headers.map(h=>`<span>${h}</span>`).join('')}</div>${rows}`);
  byId('content').querySelector('.picked')?.scrollIntoView({block:'nearest'});
}
function help() {
  const h=M.help;
  popup(h.title,`<div class="guide">
    <h3>${h.table}</h3>
    <p>${h.seating}</p>
    <p>${h.points}</p>
    <h3>${h.perspectives}</h3>
    <p>${h.visibility}</p>
    <p>${h.alternatives}</p>
    <h3>${h.shortcuts}</h3>
    <div class="keys"><span>← →</span>${h.step}<span>↑ ↓</span>${h.trick}<span>${h.space}</span>${h.play}
      <span>Home / End</span>${h.bounds}<span>B</span>${h.notes}<span>F</span>${h.fullscreen}<span>?</span>${h.guide}</div></div>`);
}
function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
function newDialog() {
  if(!online) return popup(M.newMatch.offlineTitle,`<div class="guide"><p>${M.newMatch.offline}</p>
    <p>${message(M.newMatch.launch,{launcher:'<b>start game.cmd</b>'})}</p>
    <button class="primary" data-do="import">${M.source.imported}</button></div>`);
  const select=(id,choice)=>`<label>${message(M.newMatch.team,{team:teams[id==='a'?0:1]})}
    <select name="${id}">${Object.entries(M.policies).map(([k,v])=>
      `<option value="${k}" ${choice===k?'selected':''}>${v}</option>`).join('')}</select></label>`;
  popup(M.newMatch.title,`<form id="newMatch">
    <div class="choices">${select('a',config?.a||'ai')}${select('b',config?.b||'base')}</div>
    <label>${M.newMatch.seed}<div class="seed"><input name="seed" type="number" value="${randomSeed()}" required min="0" max="4294967295">
      <button data-do="random" type="button">${icon('dice')} ${M.policies.random}</button></div></label>
    <p>${M.newMatch.reproduce}</p>
    <button type="submit" class="primary">${M.newMatch.submit}</button></form>`);
  byId('newMatch').onsubmit=e=>{
    e.preventDefault();
    const params=Object.fromEntries(new FormData(e.target));
    modal.close();
    requestMatch(params);
  };
}
async function readApi(path,params) {
  const result=await fetch('/api/'+path+'?'+new URLSearchParams(params),{cache:'no-store',signal:AbortSignal.timeout(30000)});
  if(result.status===400) throw Error(uiError((await result.json()).error));
  if(!result.ok) throw Error(M.error.service);
  return result.json();
}
async function requestMatch(params,position) {
  if(busy) return;
  busy=true; pause();
  try {
    const m=await readApi('match',params);
    loadMatch(m,M.source.local,params);
    if(position) restorePosition(position);
  } catch(err) {
    const msg=M.error.match;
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
      throw Error(M.error.model);
    if(original!==game||cursor!==at||custom&&!modal.open) return;
    if(custom) modal.close();
    fork={game:alt,at,trick:ti,seat:frame.play.seat,active:true};
    switchFork(true);
  } catch(err) {
    if(custom && modal.open && byId('selectionError')) {
      byId('selectionError').textContent=err.message;
      return;
    }
    toast(M.error.branch);
    console.warn(err);
  } finally {busy=false;}
}
let restored=[], selected=new Set();
function custom() {
  const f=frame,p=f.play;
  if(!config||!p||p.count===null||fork?.active) return;
  restored=E.sorted(f,[...f.hands[p.seat],...p.cards]);
  selected.clear();
  const tip=f.pi?message(M.branch.follow,{cards:short(f.plays[0].cards),count:f.plays[0].cards.length}):M.branch.lead;
  const buttons=restored.map((c,i)=>`<button data-do="pick" data-i="${i}" aria-pressed="false" aria-label="${cardName(c)}">${fan([c],{gap:true})}</button>`).join('');
  popup(`${name(p.seat)} · ${M.branch.custom}`,`<p>${tip}</p>
    <p>${message(M.branch.choice,{cards:short(p.attempt,25)})}</p><div id="deck">${buttons}</div>
    <p class="fine" id="selectionError" role="alert"></p>
    <div class="selectionBar"><span id="selection"></span>
      <button data-do="clear">${M.branch.reset}</button>
      <button class="primary" data-do="submit">${M.branch.submit}</button>
    </div>`);
  updateSelection();
}
function updateSelection() {
  const cs=[...selected].map(i=>restored[i]);
  byId('selectionError').textContent='';
  byId('selection').textContent=message(M.branch.selected,{count:cs.length,points:E.points(cs)});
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
// Preserve the note key used by releases that serialized localized names.
const noteKey=()=>JSON.stringify(['double-up-notes',record.seed,record.model,record.players.map(policyName)]);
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
  const step=k<0?E.events[game.events[at].type]:k===game.tricks.length*4?M.notes.result:
    message(M.notes.position,{trick:1+Math.floor(k/4),play:k%4+1});
  return message(M.table.game,{game:g+1})+' · '+step;
}
function showNotes() {
  if(!record) return;
  const existing=currentNote();
  const editor=fork?.active?`<p>${M.notes.alternate}</p>`:
    `<strong>${notePosition(index,cursor)}</strong><textarea id="memo" maxlength="500" placeholder="${M.notes.placeholder}" aria-label="${M.notes.content}"></textarea>`+
    '<div class="memoActions">'+(existing?`<button data-do="removeNote">${M.notes.remove}</button>`:'')+
    `<button class="primary" data-do="saveNote">${existing?M.notes.update:M.notes.save}</button></div>`;
  const rows=record.notes.map((x,i)=>'<button class="memoRow" data-do="visitNote" data-i="'+i+'"><b>'+
    notePosition(x.game,x.at)+'</b><span>'+escapeText(x.text||M.notes.bookmark)+'</span></button>').join('');
  popup(M.notes.title,editor+`<p class="noteInfo">${M.notes.info}</p>`+rows);
  if(byId('memo')) {byId('memo').value=existing?.text||''; byId('memo').focus();}
}
function persistNotes() {
  try {localStorage.setItem(noteKey(),JSON.stringify(record.notes));}
  catch {toast(M.notes.unsaved);}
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
  el.download=message(M.file.name,{seed:record.seed});
  el.click();
  setTimeout(()=>URL.revokeObjectURL(el.href),5000);
  if(fork) toast(M.file.original);
}
byId('file').onchange=async e=>{
  const file=e.target.files[0];
  if(!file) return;
  e.target.value='';
  try {
    if(file.size>64*1024*1024) throw Error(M.error.size);
    loadMatch(JSON.parse((await file.text()).trimStart()),M.source.imported,null);
  } catch(err) {
    toast(M.error.read);
    console.warn(err);
  }
};
async function fullscreen() {
  try {
    if(document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {toast(M.error.fullscreen);}
}
const actions={
  notes:showNotes,saveNote:saveNote,removeNote:removeNote,visitNote:visitNote,
  help,import:()=>{pause();modal.close();byId('file').click();},export:exportRecord,new:newDialog,
  random:()=>{$('input[name=seed]').value=randomSeed();},close:()=>modal.close(),
  games:showGames,game:i=>{modal.close();loadGame(i);},gameNext:()=>loadGame(index+1),gamePrev:()=>loadGame(index-1),
  start:()=>go(0),end:()=>go(frames.length-1),play:togglePlay,prev:()=>go(cursor-1),next:()=>go(cursor+1),
  trickPrev:()=>jumpTrick(-1),trickNext:()=>jumpTrick(1),locate:()=>locate(),jump:go,fullscreen,
  hand:i=>{
    if(view!==-1&&i!==view) return toast(M.error.hand);
    showCards(name(i)+' · '+policyName(record.players[i]),frame.hands[i]);
  },
  move:i=>{
    const p=frame.plays[i];
    const detail=p.penalty?message(M.table.throwDetails,{cards:short(p.attempt,25),penalty:p.penalty}):'';
    showCards(name(p.seat)+' · '+(i?M.table.follow:M.table.lead),p.cards,detail?`<p>${detail}</p>`:'');
  },
  option:i=>showCards(message(M.decision.option,{number:i+1}),frame.play.options[i].cards),kitty:()=>showCards(M.table.kitty,frame.kitty),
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
      loadMatch(window.SAMPLE,M.source.sample,undefined);
      if(message) toast(message);
      return;
    } catch(err) {console.warn(err);}
  }
  byId('error').hidden=false;
  byId('error').textContent=message||M.error.sample;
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
