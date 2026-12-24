'use strict';
// Only self's opening hand and public actions are recorded. There is no full deal.
const $=id=>document.getElementById(id);
const {seats:seatNames,cards:cardNames}=RecordText;
const seats=[seatNames.self,seatNames.next,seatNames.partner,seatNames.previous];
const suits=[cardNames.spades,cardNames.hearts,cardNames.clubs,cardNames.diamonds];
const cardCount=count=>message(cardNames.cardCount,{count});
const pointsText=points=>message(cardNames.points,{points});
const levelText=level=>message(cardNames.level,{rank:rank(level)});
const levels=Array.from({length:12},(_,i)=>i+3);
const all=Array.from({length:108},(_,i)=>i>>1);
const gridOrder=[0,1,2,3].flatMap(s=>[14,13,12,11,10,9,8,7,6,5,4,3,2].map(r=>13*s+r-2)).concat(52,53);
const rank=n=>({11:'J',12:'Q',13:'K',14:'A',15:cardNames.pastAce})[n]||n;
const pip=s=>`<svg class="pip" aria-hidden="true"><use href="#s${s}"/></svg>`;
const red=c=>c===53 || [1,3].includes(Replay.suit(c));
const label=c=>c===52?cardNames.lowJoker:c===53?cardNames.highJoker:suits[Replay.suit(c)]+rank(Replay.rank(c));
const face=c=>c>=52?label(c):rank(Replay.rank(c));
const count=(a,c)=>a.filter(x=>x===c).length;
const minus=(full,used)=>{
  const rest=full.slice();
  for(const c of used){const i=rest.indexOf(c);if(i<0)throw Error(RecordText.errors.tooMany);rest.splice(i,1);}
  return rest;
};
const disabled=flag=>flag?'disabled':'';
const fmt=(n,digits=1)=>Number(n.toFixed(digits)).toString();
const titleOf=(s)=>s.dealer%2?RecordText.goal.take:RecordText.goal.keep;
const level=s=>s.levels[s.dealer%2];
const trumpOf=s=>s.trump<0?cardNames.noTrump:message(cardNames.trump,{suit:suits[s.trump]});
const nextId=()=>Date.now()+'-'+Math.floor(Math.random()*1e6);
const fresh=()=>({id:nextId(),format:'du-manual-1',levels:[3,3],dealer:0,trump:1,owner:-1,hand:[],kitty:[],prelude:[],moves:[],started:false});
let game=fresh(), state=null, cursor=0, pending=[], edit=-1, scores={}, redo=[], busy=false;
let working=false, revision=0, toastId, pickState, dialogAction, setupBackup;
const rules=()=>({level:level(game),trump:game.trump});
const sort=cs=>Replay.sorted(rules(),cs);
const isTrump=c=>Replay.door(rules(),c)===4;
const previous=()=>game.moves.slice(0,cursor);
const handAt=at=>minus(game.hand,game.moves.slice(0,at).filter(m=>!m.seat).flatMap(m=>m.cards));
const started=()=>game.started&&state;
const knownBottom=()=>game.owner===0&&game.kitty.length===8;
const viewing=()=>cursor<game.moves.length;
const nextSeat=()=>edit>=0?game.moves[edit].seat:state.turn;
const isLive=()=>started()&&(edit>=0||!viewing()&&!state.done);
const formatCards=cs=>`<span class="miniCards">${cs.map(c=>`<span class="s${Replay.suit(c)} j${c}" title="${label(c)}">${c<52?pip(Replay.suit(c)):''}${face(c)}</span>`).join('')}</span>`;
function notify(msg){
  clearTimeout(toastId); $('toast').textContent=msg; $('toast').hidden=false;
  toastId=setTimeout(()=>$('toast').hidden=true,3700);
}
function showError(text){
  if($('error')) $('error').textContent=text; else notify(text);
}
function dialog(heading,body,small=true){
  $('modalTitle').textContent=heading;$('modalBody').innerHTML=body;
  $('dialog').classList.toggle('small',small);
  if(!$('dialog').open) $('dialog').showModal();
}
function ask(title,desc,action){
  dialogAction=action;
  dialog(title,`<p>${desc}</p><div class="actions"><button data-do="close">${RecordText.actions.cancel}</button><button class="primary" data-do="confirm">${RecordText.actions.confirm}</button></div>`);
}
$('dialog').onclose=()=>{if(pickState&&!$('dialog').open){const p=pickState;pickState=null;p.finish(null);}};
function tile(c,action='',idx=0,extra='',inactive=false){
  const tag=action?'button':'span';
  return `<${tag} class="tile ${red(c)?'red':''} ${isTrump(c)?'hot':''} ${c>=52?'joker':''} ${extra}"
    title="${label(c)}" aria-label="${label(c)}" ${action?`data-do="${action}" data-i="${idx}" ${disabled(inactive)}`:''}>
    ${face(c)}${pip(Replay.suit(c))}</${tag}>`;
}
function handHTML(cards,action,empty=RecordText.deck.emptyHint,selected=[]){
  const sorted=sort(cards),sel=selected.slice();
  return `<div class="hand ${sorted.length?'':'empty'}">${sorted.length?sorted.map((c,i)=>{
    const split=i&&Replay.door(rules(),sorted[i-1])!==Replay.door(rules(),c);
    const chosen=sel.indexOf(c)>=0;
    if(chosen)sel.splice(sel.indexOf(c),1);
    return tile(c,action,c,(split?'gap ':'')+(chosen?'selected':''));
  }).join(''):empty}</div>`;
}
function deckHTML(available,selected,action,limit){
  return `<div class="deck">${gridOrder.map(c=>{
    const capacity=count(available,c),n=count(selected,c);
    const blocked=capacity===0;
    return `<button data-do="${action}" data-i="${c}" aria-label="${label(c)}" title="${message(RecordText.deck.available,{card:label(c),count:Math.max(0,capacity-n)})}"
      class="s${Replay.suit(c)} j${c} ${isTrump(c)?'hot':''} ${n?'marked':''} ${c>=52?'joker':''}"
      ${disabled(blocked||(!n&&limit!==1&&selected.length>=limit))}>${face(c)}${pip(Replay.suit(c))}${n?`<span class="count">${n}</span>`:''}</button>`;
  }).join('')}<span class="legend"><i></i>${RecordText.deck.legend}</span></div>`;
}
function toggle(list,c,limit,available){
  if(limit===1&&list.length===1&&list[0]!==c)list.length=0;
  const n=count(list,c);
  if(n>=count(available,c)||list.length>=limit){
    if(n)list.splice(0,list.length,...list.filter(x=>x!==c));
    return;
  }
  list.push(c);
}
function cutOne(list,c){const i=list.lastIndexOf(c);if(i>=0)list.splice(i,1);}
function pick({title,count,selected=[],available=all}){
  return new Promise(finish=>{
    pickState={title,limit:count,available:available.slice(),list:selected.slice(),finish};
    renderPick();
  });
}
function renderPick(){
  const p=pickState;
  dialog(p.title,`<div class="row"><p>${message(RecordText.deck.selected,{count:`<b>${p.list.length} / ${p.limit}</b>`})}</p><button data-do="pClear" class="text">${RecordText.actions.clear}</button></div>
    ${deckHTML(p.available,p.list,'pChoose',p.limit)}
    <div class="felt">${handHTML(p.list,'pDrop',RecordText.deck.selectHint)}</div>
    <div class="actions"><button data-do="close">${RecordText.actions.cancel}</button><button data-do="pAccept" class="primary" ${disabled(p.list.length!==p.limit)}>${RecordText.actions.accept}</button></div>`,false);
}
function finishPick(){
  const p=pickState;pickState=null;$('dialog').close();p.finish(p.list.slice());
}

// Local records contain private cards for seat 0 only. Scores are regenerated
// from the prefix on reopening, rather than trusting imported annotations.
const prefix='du-notebook-v1:';
const activeKey='du-notebook-active';
function normalize(raw){
  const valid=(a,min,max)=>Number.isInteger(a)&&a>=min&&a<=max;
  const check=b=>{if(!b)throw Error(RecordText.errors.importFormat);};
  const cs=(a,n=25)=>{
    check(Array.isArray(a)&&a.length<=n&&a.every(c=>valid(c,0,53)));
    return a.slice();
  };
  check(raw?.format==='du-manual-1'&&Array.isArray(raw.levels)&&raw.levels.length===2&&raw.levels.every(x=>valid(x,3,14)));
  check(valid(raw.dealer,0,3)&&valid(raw.trump,-1,3)&&valid(raw.owner,-1,3));
  check(Array.isArray(raw.moves)&&raw.moves.length<=100);
  const g={...fresh(),dealer:raw.dealer,trump:raw.trump,owner:raw.owner,levels:raw.levels.slice(),
    hand:cs(raw.hand),kitty:cs(raw.kitty,8),prelude:raw.prelude??[],started:!!raw.started,
    moves:raw.moves.map(m=>{
      check(m&&valid(m.seat,0,3)&&valid(m.penalty??0,0,125));
      return {seat:m.seat,cards:cs(m.cards),attempt:cs(m.attempt??[]),penalty:m.penalty??0};
    })};
  check(!g.moves.length||g.started);
  check(!g.kitty.length||(g.owner===0&&g.kitty.length===8));
  minus(all,[...g.hand,...g.kitty]);
  Prelude.validate(g);g.prelude=Prelude.relevel(g);
  return g;
}
function save(){
  if(setupBackup)return;
  try{
    game.updated=Date.now();
    localStorage.setItem(prefix+game.id,JSON.stringify(game));
    localStorage.setItem(activeKey,game.id);
    $('saved').textContent=RecordText.library.saved;
  }catch{$('saved').textContent=RecordText.library.exportPrompt;notify(RecordText.library.saveFailed);}
}
function listGames(){
  const list=[];
  try{
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key.startsWith(prefix))continue;
      try{
        const raw=JSON.parse(localStorage.getItem(key)),g=normalize(raw);
        if(!/^\d+-\d+$/.test(raw.id)||key!==prefix+raw.id)continue;
        list.push({...g,id:raw.id,updated:Number(raw.updated)});
      }catch{}
    }
  }catch{}
  return list.sort((a,b)=>b.updated-a.updated);
}
function library(){
  const records=listGames();
  dialog(RecordText.library.title,records.length?records.map(g=>`<div class="row">
    <button class="libraryRow" data-do="load" data-id="${g.id}">
      <b>${levelText(level(g))} · ${trumpOf(g)}</b><span>${g.started?message(RecordText.library.steps,{count:g.moves.length}):RecordText.library.draft}</span>
      <small>${new Date(g.updated).toLocaleString('zh-CN',{hour12:false})}</small>
    </button>${g.id!==game.id?`<button class="text bad" data-do="delete" data-id="${g.id}">${RecordText.actions.remove}</button>`:''}</div>`).join(''):'<p>'+RecordText.library.empty+'</p>');
}
function download(){
  const a=document.createElement('a');
  const payload={...game,assessments:scores,model:state?.model};
  a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  a.download=message(RecordText.library.fileName,{rank:rank(level(game)),id:game.id});a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
async function analyze(g,evalIndex=-1){
  if(location.protocol==='file:')throw Error(RecordText.errors.offline);
  const {levels,dealer,trump,owner,hand,kitty}=g;
  const moves=evalIndex===-1?g.moves:evalIndex===-2?[]:g.moves.slice(0,evalIndex+1);
  let res;
  try{
    res=await fetch('/api/manual',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({levels,dealer,trump,owner,hand,kitty,moves,shown:Prelude.shown(g),evalIndex}),
      signal:AbortSignal.timeout(32000)});
  }catch{throw Error(RecordText.errors.engineOffline);}
  if(res.status===404||res.status===501)throw Error(RecordText.errors.oldServer);
  const json=await res.json();
  if(!res.ok||json.error){
    const where=json.index>=0?message(RecordText.errors.position,{trick:Math.floor(json.index/4)+1,play:json.index%4+1}):'';
    throw Error(where+(json.error?uiError(json.error):RecordText.errors.checkCards));
  }
  return json;
}
async function loadRecord(g,initial=false){
  if(busy)return;
  busy=true;
  try{
    const res=g.started?await analyze(g):null;
    revision++;state=res;game=g;scores={};redo=[];setupBackup=null;
    cursor=g.moves.length;edit=-1;pending=[];
    if(!initial||g.started||game.hand.length)save();
    draw();
  }catch(e){
    if(initial){
      game=fresh();state=null;draw();
      showError(e.message+' '+RecordText.errors.savedRecord);
    }
    else notify(e.message);
  }finally{busy=false;}
}
function draw(){
  if(!started())setup();
  else drawLive();
}
function configChange(patch){
  const old=level(game);
  Object.assign(game,patch);
  if(game.owner!==0)game.kitty=[];
  if(level(game)!==old)game.prelude=Prelude.relevel(game);
  save();setup();
}
function setup(){
  const t=RecordText.setup;
  const options=(list,field,value,show)=>list.map(n=>`<button data-do="${field}" data-i="${n}" class="${value===n?'on':''}" aria-pressed="${value===n}">${show(n)}</button>`).join('');
  const select=(list,id,value,show)=>`<select id="${id}">${list.map(n=>`<option value="${n}" ${n===value?'selected':''}>${show(n)}</option>`).join('')}</select>`;
  const l=level(game);
  $('root').innerHTML=`<div class="intro row"><div><h1>${setupBackup?t.editTitle:t.title}</h1>
    <p>${t.intro}</p></div></div>
    <div class="setup">
      <section class="cardBox config"><h2><span class="num">01</span>${t.settings}</h2>
        <div id="setupForm">
          <div class="cfg"><div class="label">${t.level}</div><div class="ranks">${options(levels,'level',l,rank)}</div></div>
          <div class="cfg"><div class="label">${t.trump}</div><div class="trumps">${options([0,1,2,3,-1],'trump',game.trump,n=>n<0?RecordText.cards.noTrump:`<span title="${suits[n]}" aria-label="${suits[n]}" class="s${n}">${pip(n)}</span>`)}</div></div>
          <div class="cfg"><div class="label">${t.dealer} <small>· ${t.firstLead}</small></div><div class="seats">${options([0,1,2,3],'dealer',game.dealer,n=>seats[n])}</div></div>
          <div class="cfg cfgFoot">
            <div><label for="other">${t.attackersLevel}</label>${select(levels,'other',game.levels[1-game.dealer%2],rank)}</div>
            <div><label for="owner">${t.lastOwner}</label>${select([-1,0,1,2,3],'owner',game.owner,n=>seats[n]||t.unknown)}</div>
          </div>
        </div>
        ${game.owner===0?`<div class="ownerArea"><button data-do="kitty" class="outline">${knownBottom()?t.editKitty:t.enterKitty}</button>
          ${knownBottom()?` <button class="text" data-do="hideKitty">${RecordText.actions.clear}</button><p>${formatCards(sort(game.kitty))}</p>`:'<p class="hint">'+t.kittyHint+'</p>'}</div>`:''}
        <div id="prelude"></div>
      </section>
      <section class="cardBox pickerPanel">
        <div class="row"><h2><span class="num">02</span>${t.myHand}</h2>
          <div class="line">${!game.hand.length?'<button class="text" data-do="sample">'+t.sample+'</button>':''}
          <button class="text" data-do="undoPick" ${disabled(!game.hand.length)}>${RecordText.actions.undo}</button>
          <button class="text" data-do="clearHand" ${disabled(!game.hand.length)}>${RecordText.actions.clear}</button></div></div>
        <p class="hint">${t.handHint}</p>
        ${deckHTML(minus(all,game.kitty),game.hand,'add',25)}
        <div class="felt"><div class="row"><b>${message(RecordText.deck.selected,{count:`<span class="gold">${game.hand.length}</span> / 25`})}</b>
          <small>${message(t.summary,{level:rank(l),trump:trumpOf(game),role:game.dealer%2?t.attacking:t.defending})}</small></div>
          ${handHTML(game.hand,'remove')}</div>
        <div class="row setupActions"><div class="hint">${game.hand.length===25?message(t.ready,{seat:seats[game.dealer]}):message(t.missing,{count:25-game.hand.length})}</div>
          <div class="actions">${setupBackup?'<button data-do="cancelSetup">'+RecordText.actions.back+'</button>':''}
          <button class="primary" data-do="start" ${disabled(game.hand.length!==25)}>${setupBackup?t.reanalyze:t.start}</button></div></div>
        <div class="error" id="error" role="alert"></div>
      </section>
    </div>`;
  $('other').onchange=e=>{game.levels[1-game.dealer%2]=Number(e.target.value);save();};
  $('owner').onchange=e=>configChange({owner:Number(e.target.value)});
  Prelude.render($('prelude'),game,{change:configChange,pick});
}

function highWater(){return edit>=0?edit:cursor;}
function available(){
  const used=game.moves.slice(0,highWater()).filter(m=>m.seat!==0).flatMap(m=>m.cards);
  return minus(all,[...game.hand,...game.kitty,...used]);
}
function limit(){
  const n=highWater(), lead=game.moves[n-n%4];
  if(n%4)return lead.cards.length;
  const s=nextSeat();
  return 25-game.moves.slice(0,n).filter(m=>m.seat===s).reduce((a,b)=>a+b.cards.length,0);
}
const endOfGame=()=>state.done&&!viewing()&&edit<0;
const trickText=trick=>message(RecordText.board.trick,{trick});
const dealerText=seat=>message(RecordText.board.deal,{seat:seats[seat]});
function rowLabel(i){
  return i===-2?RecordText.board.finalBurial:message(RecordText.board.position,{trick:1+Math.floor(i/4),play:i%4+1});
}
function summary(){
  const won=(state.score>=80)===(game.dealer%2===1);
  const w=state.nextLevels.indexOf(15);
  const t=RecordText.result;
  const bonus=state.multiplier?message(t.bonus,{multiplier:state.multiplier,points:state.bonus}):t.noBonus;
  const outcome=w>=0?(w?t.opponentsWon:t.weWon):message(t.nextDealer,{seat:seats[state.nextDealer]});
  return `<div class="summary">
    <div class="row"><b>${message(won?t.success:t.failure,{goal:titleOf(game)})}</b>
      <span class="finalScore">${pointsText(state.score)}</span></div>
    <p>${message(t.points,{captured:state.captured,penalty:state.penalty,kitty:state.kittyPoints,bonus})}</p>
    <p>${message(t.levels,{us:rank(game.levels[0]),ourNext:rank(state.nextLevels[0]),them:rank(game.levels[1]),theirNext:rank(state.nextLevels[1]),outcome})}</p>
  </div>`;
}
function board(){
  const t=RecordText.board;
  const n=highWater(),tail=n===game.moves.length;
  const acts=game.moves.slice(0,n);
  const i=n?Math.floor((n-1)/4):0, last=state.tricks[i];
  const section=acts.slice(i*4);
  const full=section.length===4, winner=full?last.winner:-1;
  const turn=tail?state.turn:game.moves[n].seat;
  const score=endOfGame()?state.score:full?last.score:((state.tricks[i-1]?.score||0)+
    (section[0]?.penalty||0)*((section[0]?.seat%2)===game.dealer%2?1:-1));
  const hand=handAt(n);
  const place=s=>{
    const m=section.find(x=>x.seat===s);
    const left=25-acts.filter(x=>x.seat===s).reduce((total,x)=>total+x.cards.length,0);
    const row=m?sort(m.cards):[];
    return `<div class="place seat${s}">
      <div class="tag ${s===turn?'active':''}">${seats[s]}${s===game.dealer?'<b>'+t.dealer+'</b>':''}<small>${cardCount(left)}</small>${s===winner?'<b>'+t.winner+'</b>':''}</div>
      ${m?`<div class="deskCards" title="${row.map(label).join(' ')}">${row.slice(0,5).map(c=>tile(c)).join('')}${row.length>5?`<small>+${row.length-5}</small>`:''}</div>`:''}
    </div>`;
  };
  return `<div class="info"><strong>${levelText(level(game))}</strong>
    <span class="pill">${trumpOf(game)}</span><span>${dealerText(game.dealer)}</span>
    <span>${message(t.objective,{goal:titleOf(game)})}</span><div class="actions">
      <button class="text" data-do="openSetup">${RecordText.setup.info}</button>
      <button class="text" data-do="undo" ${disabled(!game.moves.length||viewing()||edit>=0)}>${RecordText.actions.undo}</button>
      <button class="text" data-do="redo" ${disabled(!redo.length||viewing()||edit>=0)}>${RecordText.actions.redo}</button></div>
    </div>
    <div class="felt atTable"><div class="table">
      <div class="gauge">${t.attackers}${pointsText(`<b>${score}</b>`)}</div>
      <span class="roundInfo">${state.done&&tail?t.finished:(full?t.collected:t.counterclockwise)}</span>
      ${seats.map((_,s)=>place(s)).join('')}
      <div class="middle"><b>${trickText(i+1)}</b><small>${message(t.trickPoints,{points:section.reduce((v,m)=>v+Replay.points(m.cards),0)})}</small></div>
    </div>
    <div class="mine"><div class="row mineRow"><span>${message(RecordText.setup.handTitle,{count:`<b class="gold">${cardCount(hand.length)}</b>`})}</span>
      <small>${isLive()&&turn===0?t.pickCards:t.privateHand}</small></div>
    ${handHTML(hand,isLive()&&turn===0?'hand':'',t.emptyHand,turn===0?pending:[])}</div></div>`;
}
function selectedHTML(){
  return `<div class="selection">${pending.length?
    `<b>${cardCount(pending.length)}</b><span>· ${pointsText(Replay.points(pending))}</span><span class="line">${pending.map((c,i)=>`<button data-do="unselect" data-i="${i}" title="${RecordText.deck.removeCard}">${formatCards([c])}</button>`).join('')}</span>`:
    RecordText.deck.unselected}</div>`;
}
function entry(){
  const t=RecordText.play;
  const controls=`<div class="actions">
      <div class="left line"><button data-do="prev" class="outline" ${disabled(!cursor)}>${t.previous}</button>
      <button data-do="next" class="outline" ${disabled(!viewing())}>${t.next}</button></div>
      ${cursor?'<button class="text" data-do="edit">'+t.edit+'</button>':''}
      ${viewing()?'<button class="primary" data-do="latest">'+t.latest+'</button>':'<button class="primary" data-do="export">'+t.export+'</button>'}</div>`;
  if(!isLive())return `${endOfGame()?summary():`<h3>${message(t.review,{step:cursor?rowLabel(cursor-1):t.opening})}</h3>
    <p class="hint">${cursor?message(t.played,{cards:formatCards(game.moves[cursor-1].cards)}):t.fromStart}</p>`}
    ${controls}<div class="error" id="error"></div>`;
  const actor=nextSeat(), own=actor===0;
  const idx=highWater(),leading=idx%4===0;
  const title=message(leading?t.lead:t.follow,{trick:1+Math.floor(idx/4),seat:seats[actor]});
  const heading=edit>=0?message(t.editTitle,{title}):title;
  return `<div class="row"><h2>${heading}</h2><small>${leading?t.leadHint:message(t.followCount,{count:limit()})}</small></div>
    ${own?'<p class="hint">'+t.chooseHand+'</p><br>':
      deckHTML(available(),pending,'public',limit())}
    ${selectedHTML()}<div class="actions">
      <div class="left line">
        ${edit>=0?'<button class="outline" data-do="cancelEdit">'+t.cancelEdit+'</button><button class="text" data-do="truncate">'+t.restart+'</button>':
          `<button class="text" data-do="prev" ${disabled(!cursor)}>${t.goBack}</button>`}
        ${leading?'<button class="text" data-do="failed" title="'+t.throwHint+'">'+t.failedThrow+'</button>':''}
      </div>
      <button class="text" data-do="clear" ${disabled(!pending.length)}>${RecordText.actions.clear}</button>
      <button class="primary" data-do="play" ${disabled(!pending.length||!leading&&pending.length!==limit())}>${edit>=0?RecordText.actions.saveEdit:own?t.grade:message(t.record,{seat:seats[actor]})}</button></div>
      <div class="error" id="error" role="alert"></div>`;
}
function scoreTargets(){
  const keys=knownBottom()?[-2]:[];
  game.moves.forEach((m,i)=>{if(m.seat===0)keys.push(i);});
  return keys;
}
function report(){
  const t=RecordText.report;
  const ids=scoreTargets().filter(i=>i<highWater()),k=ids.at(-1),a=scores[k];
  const header=`<div class="row"><h2>${t.title}</h2><button data-do="scoring" class="text">${t.scoring}</button></div>`;
  if(!ids.length)return header+`<p class="hint">${message(t.intro,{goal:titleOf(game)})}</p>`;
  const trend=`<div class="row chartTitle"><span>${message(t.trend,{goal:titleOf(game)})}</span><span>${t.trendHint}</span></div>
    <div class="trend">${ids.map(i=>{
      const item=scores[i],v=item?.options?.[0].success;
      const msg=rowLabel(i)+(v==null?'':' · '+fmt(v)+'%');
      return `<button class="${i===k?'current':''} ${item?.score<90?'loss':''}" data-do="jump" data-i="${Math.max(0,i+1)}" title="${msg}" aria-label="${msg}"><i style="height:${v??0}%"></i></button>`;
    }).join('')}</div>`;
  if(!a)return header+`<p class="hint">${rowLabel(k)} · ${t.estimating}</p>`+trend;
  if(a.error)return header+`<p id="calcError" class="hint"></p><button data-do="retry" class="text" data-i="${k}">${t.retry}</button>`+trend;
  const actual=a.options[0],best=Math.max(...a.options.map(o=>o.success));
  const delta=best-actual.success;
  const last=scores[ids.at(-2)]?.options?.[0].success;
  const diff=last==null?null:actual.success-last;
  const grade=a.forced?(k%4?t.forcedFollow:t.forcedLead):fmt(a.score);
  const rows=a.options.map((o,i)=>`<div class="pickRow ${i===0?'picked':''}">
    <span class="caption">${!i?(o.ai?t.both:k===-2?t.myKitty:t.myPlay):o.ai?t.ai:t.alternative}</span>
    ${formatCards(sort(o.cards))}<b>${fmt(o.success)}%</b></div>`).join('');
  const desc=a.forced?t.forcedHint:
    delta<.001?t.tied:
    message(t.gap,{delta:fmt(delta)})+
      (delta<=2*a.stderr?t.close:message(t.standardError,{error:fmt(a.stderr)}));
  const choices=ids.filter(i=>scores[i]?.options&&!scores[i].forced);
  const decisions=choices.map(i=>scores[i]);
  const worst=choices.reduce((low,i)=>low===undefined||scores[i].score<scores[low].score?i:low,undefined);
  const finished=ids.filter(i=>scores[i]?.options).length;
  const failedCount=ids.filter(i=>scores[i]?.error).length;
  const mean=decisions.length?decisions.reduce((sum,x)=>sum+x.score,0)/decisions.length:0;
  const totals=finished+failedCount<ids.length?message(t.progress,{finished,total:ids.length}):
    failedCount?message(t.unrated,{count:failedCount}):
    decisions.length?message(t.mean,{count:decisions.length,mean:fmt(mean)}):t.allForced;
  const replayWorst=finished===ids.length&&worst!==undefined&&scores[worst].score<100 ?
    `<button class="text" data-do="jump" data-i="${Math.max(0,worst+1)}" title="${rowLabel(worst)}">${message(t.worst,{points:fmt(scores[worst].score)})}</button>`:'';
  return header+`<p class="note">${message(t.samples,{step:rowLabel(k),count:a.samples})}</p>
    <div class="metric"><div><div class="grade">${grade}${a.forced?'':'<small>/ 100</small>'}</div><small>${k===-2?t.burialScore:t.moveScore}</small></div>
    <p><b>${fmt(actual.success)}%</b><br><small>${message(t.probability,{goal:titleOf(game)})}</small></p></div>
    ${rows}<p class="note">${desc}</p>
    ${diff===null?'':`<p class="note">${message(t.change,{delta:(diff>0?'+':'')+fmt(diff)})}</p>`}
    ${trend}${endOfGame()?`<div class="note line">${totals} ${replayWorst}</div>`:''}`;
}
function historyHTML(){
  const step=`<button class="moveRow ${cursor===0?'focus':''}" data-do="jump" data-i="0">${knownBottom()?RecordText.history.openingKitty:RecordText.history.opening}</button>`;
  return step+state.tricks.map((t,i)=>{
    const end=t.start+t.size,seen=end<=cursor&&t.size===4;
    const items=game.moves.slice(t.start,end).map((m,k)=>{
      const id=t.start+k, shown=id<cursor;
      const a=scores[id];
      return `<button data-do="jump" data-i="${id+1}" class="moveRow ${id+1===cursor?'focus':''}">
        <span class="who">${shown?seats[m.seat]:'—'}</span>${shown?formatCards(m.cards):'<small>'+RecordText.history.hidden+'</small>'}
        <small class="${shown&&a?.score>=90?'good':''}">${shown&&m.penalty?message(RecordText.history.penalty,{penalty:m.penalty}):''}
        ${shown&&!m.seat?`<b>${a?.forced?(id%4?RecordText.report.forcedFollow:RecordText.report.forcedLead):a?.options?pointsText(fmt(a.score)):a?.error?RecordText.actions.retry:'…'}</b>`:''}</small></button>`;
    }).join('');
    return `<div class="trickHeader"><span>${trickText(i+1)}</span><span>${seen?message(RecordText.history.winner,{seat:seats[t.winner],points:t.points}):''}</span></div>`+items;
  }).join('');
}
function drawLive(){
  $('root').innerHTML=`<div class="gameGrid">
    <div class="live"><section class="cardBox tableBox" id="board"></section>
      <section class="cardBox entry" id="entry"></section></div>
    <div class="reportWrap"><section class="cardBox report" id="report"></section>
    <section class="cardBox logBox"><div class="row"><h2>${RecordText.history.title}</h2>
      <button class="text" data-do="latest">${message(RecordText.history.latest,{count:game.moves.length})}</button></div>
      <div class="logRows" id="rows"></div>
    </section></div></div>`;
  updateInput();updateReport(true);
  processScores();
}
function updateInput(){
  $('board').innerHTML=board();
  $('entry').innerHTML=entry();
}
function updateReport(locate=false){
  const rows=$('rows'),scroll=rows.scrollTop;
  const followEnd=!viewing()&&rows.scrollHeight-scroll-rows.clientHeight<2;
  $('report').innerHTML=report();
  if($('calcError')) $('calcError').textContent=RecordText.errors.simulationFailed;
  rows.innerHTML=historyHTML();
  const active=rows.querySelector('.focus');
  if(followEnd)rows.scrollTop=rows.scrollHeight;
  else if(active&&locate)
    rows.scrollTop=rows.scrollTop+active.getBoundingClientRect().top-rows.getBoundingClientRect().top-rows.clientHeight*.55;
  else rows.scrollTop=scroll;
}
async function processScores(){
  if(working||!started()) return;
  working=true;
  try{
    while(started()){
      const ids=scoreTargets().filter(k=>!scores[k]);
      if(!ids.length)break;
      const k=ids.filter(i=>i<highWater()).at(-1)??ids[0],ver=revision;
      let result;
      try{result=(await analyze(game,k)).assessment;}
      catch(e){result={error:e.message};}
      if(ver!==revision||!started())continue;
      scores[k]=result||{error:RecordText.errors.noResult};
      updateReport();
    }
  }finally{working=false;}
}

async function replaceMoves(moves,changed,action='commit'){
  if(busy)return;
  busy=true;
  try{
    const proposed={...game,moves};
    const result=await analyze(proposed);
    if(action==='undo')redo.push(game.moves.at(-1));
    else if(action==='redo')redo.pop();
    else redo=[];
    if(changed<game.moves.length){
      revision++;
      for(const id of Object.keys(scores))if(Number(id)>=changed)delete scores[id];
    }
    state=result;game.moves=moves;
    cursor=edit>=0?edit+1:moves.length;
    pending=[];edit=-1;save();drawLive();
  }catch(e){showError(e.message);}
  finally{busy=false;}
}
async function submit(attempt=[],penalty=0){
  if(!isLive()||!pending.length)return;
  const m={seat:nextSeat(),cards:pending.slice(),attempt,penalty};
  const moves=game.moves.slice(),id=highWater();
  moves[id]=m;
  await replaceMoves(moves,id);
}
async function failed(){
  const t=RecordText.failedThrow;
  if(highWater()%4)return;
  if(!pending.length){showError(t.chooseLead);return;}
  const actual=pending.slice(),pool=nextSeat()===0?handAt(highWater()):available();
  const door=Replay.door(rules(),actual[0]);
  const choices=minus(pool,actual).filter(c=>Replay.door(rules(),c)===door);
  let added=[];
  const repaint=()=>{
    dialog(t.title,`<p>${message(t.lead,{cards:formatCards(actual)})}</p><p>${t.hint}</p>
      <div id="returns">${deckHTML(choices,added,'returned',limit()-actual.length)}</div>
      <div class="selection">${message(t.returned,{cards:formatCards(added)})}</div>
      <div class="row" style="margin-top:14px"><label>${t.penalty}<input id="fine" type="number" step="5" min="5" max="125" value="${actual.length*5}"></label>
      <button class="primary" id="confirmThrow" ${disabled(!added.length)}>${t.confirm}</button></div>`,false);
    $('returns').onclick=e=>{
      const btn=e.target.closest('[data-do=returned]');if(!btn)return;
      const fine=$('fine').value;
      toggle(added,+btn.dataset.i,limit()-actual.length,choices);repaint();$('fine').value=fine;
    };
    $('confirmThrow').onclick=()=>{
      const fine=Number($('fine').value);
      if(!$('fine').reportValidity()||!fine)return;
      $('dialog').close();submit([...actual,...added],fine);
    };
  };
  repaint();
}
function go(at){
  if(!started())return;
  cursor=Math.max(0,Math.min(game.moves.length,at));edit=-1;pending=[];drawLive();
}
function openSetup(){
  const t=RecordText.setup;
  dialog(t.info,`<p>${levelText(level(game))} · ${trumpOf(game)} · ${dealerText(game.dealer)}</p>
    <p>${message(t.details,{us:rank(game.levels[0]),them:rank(game.levels[1]),owner:seats[game.owner]||t.unknown})}</p>
    ${knownBottom()?`<p>${message(t.myKitty,{cards:formatCards(sort(game.kitty))})}</p>`:''}
    <div id="preHistory"></div><div class="actions"><button data-do="close">${RecordText.actions.back}</button>
    <button data-do="revise" class="outline">${t.editTitle}</button></div>`);
  Prelude.render($('preHistory'),game,{readonly:true});
}
function scoring(){
  const t=RecordText.scoring;
  dialog(t.title,`<p><b>${t.goalHeading}</b>${t.goal}</p>
    <p><b>${t.choiceHeading}</b>${t.choice}</p>
    <p>${t.rating}</p>
    <p>${t.chart}</p>
    <p>${t.burial}</p>`);
}
function guide(){
  const t=RecordText.guide;
  dialog(t.title,`<p>${t.setup}</p>
    <p>${t.record}</p>
    <p>${t.throw}</p>
    <p>${t.keys}</p>
    <div class="actions"><button data-do="scoring" class="outline">${t.scoring}</button></div>`);
}
const actions={
  close:()=>$('dialog').close(),
  confirm:()=>{const run=dialogAction;dialogAction=null;$('dialog').close();run?.();},
  level:i=>{game.levels[game.dealer%2]=i;game.prelude=Prelude.relevel(game);configChange({});},
  trump:i=>configChange({trump:i}),
  dealer:i=>{
    if(game.dealer%2!==i%2)game.levels.reverse();
    configChange({dealer:i});
  },
  sample:()=>{
    const example=[46,10,11,21,1,6,23,34,8,39,26,50,33,25,12,52,0,35,49,27,39,14,37,41,30];
    const pool=minus(all,game.kitty);
    const items=[];
    for(const c of example.concat(pool)){
      if(items.length>=25)break;
      if(count(items,c)<count(pool,c))items.push(c);
    }
    configChange({hand:items});
  },
  add:i=>{toggle(game.hand,i,25,minus(all,game.kitty));save();setup();},
  remove:i=>{cutOne(game.hand,i);save();setup();},
  undoPick:()=>{game.hand.pop();save();setup();},
  clearHand:()=>configChange({hand:[]}),
  kitty:async()=>{const cs=await pick({title:RecordText.setup.kittyTitle,count:8,selected:game.kitty,available:minus(all,game.hand)});if(cs)configChange({kitty:cs});},
  hideKitty:()=>configChange({kitty:[]}),
  pChoose:i=>{const p=pickState;toggle(p.list,i,p.limit,p.available);renderPick();},
  pDrop:i=>{cutOne(pickState.list,i);renderPick();},
  pAccept:finishPick,pClear:()=>{pickState.list=[];renderPick();},
  start:async()=>{
    if(game.hand.length!==25||busy)return;
    busy=true;
    try{
      const result=await analyze(game);
      game.started=true;setupBackup=null;state=result;revision++;
      scores={};cursor=game.moves.length;edit=-1;pending=[];redo=[];
      save();drawLive();
    }catch(e){showError(e.message);}
    finally{busy=false;}
  },
  hand:i=>{
    if(!isLive()||nextSeat()!==0)return;
    toggle(pending,i,limit(),handAt(highWater()));updateInput();
  },
  public:i=>{toggle(pending,i,limit(),available());updateInput();},
  unselect:i=>{pending.splice(i,1);updateInput();},
  clear:()=>{pending=[];updateInput();},
  play:()=>submit(),failed,
  jump:go,prev:()=>go(cursor-1),next:()=>go(cursor+1),latest:()=>go(game.moves.length),
  undo:()=>{if(game.moves.length)replaceMoves(game.moves.slice(0,-1),game.moves.length-1,'undo');},
  redo:()=>{if(redo.length)replaceMoves([...game.moves,redo.at(-1)],game.moves.length,'redo');},
  edit:()=>{if(cursor){edit=cursor-1;pending=game.moves[edit].cards.slice();drawLive();}},
  cancelEdit:()=>go(cursor),
  truncate:()=>ask(RecordText.library.restartTitle,RecordText.library.restartPrompt,()=>{
    const copy=structuredClone(game);copy.id=nextId();copy.moves=copy.moves.slice(0,edit);loadRecord(copy);
  }),
  retry:i=>{delete scores[i];processScores();},
  guide,scoring,openSetup,
  revise:()=>{
    $('dialog').close();revision++;setupBackup=game;game=structuredClone(game);game.started=false;draw();
  },
  cancelSetup:()=>{game=setupBackup;setupBackup=null;draw();},
  new:()=>loadRecord(fresh()),
  library,export:download,import:()=>$('sourceFile').click(),
  load:(i,btn)=>{
    const g=listGames().find(r=>r.id===btn.dataset.id);
    $('dialog').close();if(g)loadRecord(g);
  },
  delete:(i,btn)=>{
    const id=btn.dataset.id;
    ask(RecordText.library.deleteTitle,RecordText.library.deletePrompt,()=>{
      localStorage.removeItem(prefix+id);library();
    });
  }
};
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-do]');
  if(!b||b.disabled||busy)return;
  const fn=actions[b.dataset.do];
  if(fn)fn(Number(b.dataset.i),b);
});
document.addEventListener('keydown',e=>{
  if(!started()||busy||document.querySelector('dialog[open]')||e.target.matches('input,select,textarea,#openRules'))return;
  if(e.key==='Enter'&&isLive()&&pending.length){
    e.preventDefault();document.querySelector('[data-do="play"]')?.click();
  }else if(e.ctrlKey&&e.key.toLowerCase()==='z'&&!viewing()&&edit<0){
    e.preventDefault();actions.undo();
  }else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();go(cursor+(e.key==='ArrowLeft'?-1:1));
  }
});
$('sourceFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try{
    if(file.size>1024*1024)throw Error(RecordText.errors.tooLarge);
    await loadRecord(normalize(JSON.parse((await file.text()).replace(/^\uFEFF/,''))));
  }catch(err){notify(err.message);}
};
function boot(){
  const offline=location.protocol==='file:';
  $('offline').hidden=!offline;
  let restored;
  try{
    const id=localStorage.getItem(activeKey);
    restored=listGames().find(g=>g.id===id);
  }catch{}
  if(restored&&!offline){
    $('root').innerHTML='<p>'+RecordText.library.opening+'</p>';
    loadRecord(restored,true);
  }else draw();
}
boot();
