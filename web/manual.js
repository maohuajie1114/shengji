'use strict';
// Only self's opening hand and public actions are recorded. There is no full deal.
const $=id=>document.getElementById(id);
const seats=['我','下家','对家','上家'], suits=['黑桃','红桃','梅花','方块'];
const levels=Array.from({length:12},(_,i)=>i+3);
const all=Array.from({length:108},(_,i)=>i>>1);
const gridOrder=[0,1,2,3].flatMap(s=>[14,13,12,11,10,9,8,7,6,5,4,3,2].map(r=>13*s+r-2)).concat(52,53);
const rank=n=>({11:'J',12:'Q',13:'K',14:'A',15:'过 A'})[n]||n;
const pip=s=>`<svg class="pip" aria-hidden="true"><use href="#s${s}"/></svg>`;
const red=c=>c===53 || [1,3].includes(Replay.suit(c));
const label=c=>c===52?'小王':c===53?'大王':suits[Replay.suit(c)]+rank(Replay.rank(c));
const face=c=>c>=52?label(c):rank(Replay.rank(c));
const count=(a,c)=>a.filter(x=>x===c).length;
const minus=(full,used)=>{
  const rest=full.slice();
  for(const c of used){const i=rest.indexOf(c);if(i<0)throw Error('同一牌面只有两张，请核对记录。');rest.splice(i,1);}
  return rest;
};
const disabled=flag=>flag?'disabled':'';
const fmt=(n,digits=1)=>Number(n.toFixed(digits)).toString();
const titleOf=(s)=>s.dealer%2?'上庄':'守庄';
const level=s=>s.levels[s.dealer%2];
const trumpOf=s=>s.trump<0?'无主':suits[s.trump]+'主';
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
  dialog(title,`<p>${desc}</p><div class="actions"><button data-do="close">取消</button><button class="primary" data-do="confirm">确认</button></div>`);
}
$('dialog').onclose=()=>{if(pickState&&!$('dialog').open){const p=pickState;pickState=null;p.finish(null);}};
function tile(c,action='',idx=0,extra='',inactive=false){
  const tag=action?'button':'span';
  return `<${tag} class="tile ${red(c)?'red':''} ${isTrump(c)?'hot':''} ${c>=52?'joker':''} ${extra}"
    title="${label(c)}" aria-label="${label(c)}" ${action?`data-do="${action}" data-i="${idx}" ${disabled(inactive)}`:''}>
    ${face(c)}${pip(Replay.suit(c))}</${tag}>`;
}
function handHTML(cards,action,empty='点击上方牌面录入手牌',selected=[]){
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
    return `<button data-do="${action}" data-i="${c}" aria-label="${label(c)}" title="${label(c)} · 可选 ${Math.max(0,capacity-n)} 张"
      class="s${Replay.suit(c)} j${c} ${isTrump(c)?'hot':''} ${n?'marked':''} ${c>=52?'joker':''}"
      ${disabled(blocked||(!n&&limit!==1&&selected.length>=limit))}>${face(c)}${pip(Replay.suit(c))}${n?`<span class="count">${n}</span>`:''}</button>`;
  }).join('')}<span class="legend"><i></i>主牌　连续点击切换张数</span></div>`;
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
  dialog(p.title,`<div class="row"><p>已选 <b>${p.list.length} / ${p.limit}</b> 张</p><button data-do="pClear" class="text">清空</button></div>
    ${deckHTML(p.available,p.list,'pChoose',p.limit)}
    <div class="felt">${handHTML(p.list,'pDrop','点击牌面选择')}</div>
    <div class="actions"><button data-do="close">取消</button><button data-do="pAccept" class="primary" ${disabled(p.list.length!==p.limit)}>确定</button></div>`,false);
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
  const check=b=>{if(!b)throw Error('请导入由「手动记牌」导出的单局 JSON 牌谱。');};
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
    $('saved').textContent='已保存到本机';
  }catch{$('saved').textContent='请导出牌谱';notify('浏览器无法保存，请用「导出」备份。');}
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
  dialog('我的牌谱',records.length?records.map(g=>`<div class="row">
    <button class="libraryRow" data-do="load" data-id="${g.id}">
      <b>打 ${rank(level(g))} · ${trumpOf(g)}</b><span>${g.started?g.moves.length+' 步':'草稿'}</span>
      <small>${new Date(g.updated).toLocaleString('zh-CN',{hour12:false})}</small>
    </button>${g.id!==game.id?`<button class="text bad" data-do="delete" data-id="${g.id}">删除</button>`:''}</div>`).join(''):'<p>录入手牌后会自动保存在此浏览器中。</p>');
}
function download(){
  const a=document.createElement('a');
  const payload={...game,assessments:scores,model:state?.model};
  a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  a.download=`实战牌谱-打${rank(level(game))}-${game.id}.json`;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
async function analyze(g,evalIndex=-1){
  if(location.protocol==='file:')throw Error('请通过「启动复盘.cmd」打开手动记牌。');
  const {levels,dealer,trump,owner,hand,kitty}=g;
  const moves=evalIndex===-1?g.moves:evalIndex===-2?[]:g.moves.slice(0,evalIndex+1);
  let res;
  try{
    res=await fetch('/api/manual',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({levels,dealer,trump,owner,hand,kitty,moves,shown:Prelude.shown(g),evalIndex}),
      signal:AbortSignal.timeout(32000)});
  }catch{throw Error('无法连接评分引擎，请重新启动本地复盘服务。');}
  if(res.status===404||res.status===501)throw Error('请关闭旧版服务，双击「启动复盘.cmd」再试。');
  const json=await res.json();
  if(!res.ok||json.error){
    const where=json.index>=0?`第 ${Math.floor(json.index/4)+1} 墩第 ${json.index%4+1} 手 · `:'';
    throw Error(where+(json.error||'无法分析，请核对牌面。'));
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
      showError(e.message+' 上次的牌谱已保留，可在「我的牌谱」中重新打开。');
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
  const options=(list,field,value,show)=>list.map(n=>`<button data-do="${field}" data-i="${n}" class="${value===n?'on':''}" aria-pressed="${value===n}">${show(n)}</button>`).join('');
  const select=(list,id,value,show)=>`<select id="${id}">${list.map(n=>`<option value="${n}" ${n===value?'selected':''}>${show(n)}</option>`).join('')}</select>`;
  const l=level(game);
  $('root').innerHTML=`<div class="intro row"><div><h1>${setupBackup?'更正开局':'记录一局实战'}</h1>
    <p>只需自己的手牌。按牌桌顺序逐手录入，出牌后查看评分。</p></div></div>
    <div class="setup">
      <section class="cardBox config"><h2><span class="num">01</span>本局设置</h2>
        <div id="setupForm">
          <div class="cfg"><div class="label">打几</div><div class="ranks">${options(levels,'level',l,rank)}</div></div>
          <div class="cfg"><div class="label">主花色</div><div class="trumps">${options([0,1,2,3,-1],'trump',game.trump,n=>n<0?'无主':`<span title="${suits[n]}" aria-label="${suits[n]}" class="s${n}">${pip(n)}</span>`)}</div></div>
          <div class="cfg"><div class="label">庄家 <small>· 负责领出第一墩</small></div><div class="seats">${options([0,1,2,3],'dealer',game.dealer,n=>seats[n])}</div></div>
          <div class="cfg cfgFoot">
            <div><label for="other">抓分方级别</label>${select(levels,'other',game.levels[1-game.dealer%2],rank)}</div>
            <div><label for="owner">最后垫底者</label>${select([-1,0,1,2,3],'owner',game.owner,n=>seats[n]||'未记录')}</div>
          </div>
        </div>
        ${game.owner===0?`<div class="ownerArea"><button data-do="kitty" class="outline">${knownBottom()?'修改底牌':'补录 8 张底牌'}</button>
          ${knownBottom()?` <button class="text" data-do="hideKitty">清空</button><p>${formatCards(sort(game.kitty))}</p>`:'<p class="hint">可留空。填入后可评估这次垫底。</p>'}</div>`:''}
        <div id="prelude"></div>
      </section>
      <section class="cardBox pickerPanel">
        <div class="row"><h2><span class="num">02</span>我的手牌</h2>
          <div class="line">${!game.hand.length?'<button class="text" data-do="sample">填入示例手牌</button>':''}
          <button class="text" data-do="undoPick" ${disabled(!game.hand.length)}>撤销</button>
          <button class="text" data-do="clearHand" ${disabled(!game.hand.length)}>清空</button></div></div>
        <p class="hint">录入垫底后留在手里的 25 张牌。点两次选一对，点下方手牌可移除。</p>
        ${deckHTML(minus(all,game.kitty),game.hand,'add',25)}
        <div class="felt"><div class="row"><b>已选 <span class="gold">${game.hand.length}</span> / 25 张</b>
          <small>打 ${rank(l)} · ${trumpOf(game)}　${game.dealer%2?'我方抓分':'我方坐庄'}</small></div>
          ${handHTML(game.hand,'remove')}</div>
        <div class="row setupActions"><div class="hint">${game.hand.length===25?'手牌已齐，'+seats[game.dealer]+'先出。':'还需选择 '+(25-game.hand.length)+' 张'}</div>
          <div class="actions">${setupBackup?'<button data-do="cancelSetup">返回</button>':''}
          <button class="primary" data-do="start" ${disabled(game.hand.length!==25)}>${setupBackup?'保存并重新分析':'开始记牌　→'}</button></div></div>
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
function rowLabel(i){return i===-2?'最终垫底':`第 ${1+Math.floor(i/4)} 墩 · 第 ${i%4+1} 手`;}
function summary(){
  const won=(state.score>=80)===(game.dealer%2===1);
  const w=state.nextLevels.indexOf(15);
  return `<div class="summary">
    <div class="row"><b>${won?'我方'+titleOf(game)+'成功':'我方'+titleOf(game)+'未成功'}</b>
      <span class="finalScore">${state.score} 分</span></div>
    <p>抓分方赢墩 ${state.captured} 分，甩错净分 ${state.penalty} 分。底牌 ${state.kittyPoints} 分，${state.multiplier?'抠底 × '+state.multiplier+' 得 '+state.bonus+' 分。':'庄家方守底。'}</p>
    <p>我方 ${rank(game.levels[0])} → ${rank(state.nextLevels[0])}　对方 ${rank(game.levels[1])} → ${rank(state.nextLevels[1])}　${w>=0?(w?'对方':'我方')+'赢得整场':'下局应由'+seats[state.nextDealer]+'接庄'}</p>
  </div>`;
}
function board(){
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
      <div class="tag ${s===turn?'active':''}">${seats[s]}${s===game.dealer?'<b>庄</b>':''}<small>${left} 张</small>${s===winner?'<b>收墩</b>':''}</div>
      ${m?`<div class="deskCards" title="${row.map(label).join(' ')}">${row.slice(0,5).map(c=>tile(c)).join('')}${row.length>5?`<small>+${row.length-5}</small>`:''}</div>`:''}
    </div>`;
  };
  return `<div class="info"><strong>打 ${rank(level(game))}</strong>
    <span class="pill">${trumpOf(game)}</span><span>${seats[game.dealer]}坐庄</span>
    <span>目标 · ${titleOf(game)}</span><div class="actions">
      <button class="text" data-do="openSetup">开局信息</button>
      <button class="text" data-do="undo" ${disabled(!game.moves.length||viewing()||edit>=0)}>撤销</button>
      <button class="text" data-do="redo" ${disabled(!redo.length||viewing()||edit>=0)}>恢复</button></div>
    </div>
    <div class="felt atTable"><div class="table">
      <div class="gauge">抓分方<b>${score}</b> 分</div>
      <span class="roundInfo">${state.done&&tail?'本局结束':(full?'上一墩已收':'逆时针出牌')}</span>
      ${seats.map((_,s)=>place(s)).join('')}
      <div class="middle"><b>第 ${i+1} 墩</b><small>本墩 ${section.reduce((v,m)=>v+Replay.points(m.cards),0)} 分</small></div>
    </div>
    <div class="mine"><div class="row mineRow"><span>我的手牌　<b class="gold">${hand.length} 张</b></span>
      <small>${isLive()&&turn===0?'点击手牌选择，重复点击可改选':'仅自己可见'}</small></div>
    ${handHTML(hand,isLive()&&turn===0?'hand':'','手牌已出完',turn===0?pending:[])}</div></div>`;
}
function selectedHTML(){
  return `<div class="selection">${pending.length?
    `<b>${pending.length} 张</b><span>· ${Replay.points(pending)} 分</span><span class="line">${pending.map((c,i)=>`<button data-do="unselect" data-i="${i}" title="移除这张">${formatCards([c])}</button>`).join('')}</span>`:
    '尚未选择牌面'}</div>`;
}
function entry(){
  const controls=`<div class="actions">
      <div class="left line"><button data-do="prev" class="outline" ${disabled(!cursor)}>← 上一步</button>
      <button data-do="next" class="outline" ${disabled(!viewing())}>下一步 →</button></div>
      ${cursor?'<button class="text" data-do="edit">更正这手</button>':''}
      ${viewing()?'<button class="primary" data-do="latest">回到最新</button>':'<button class="primary" data-do="export">导出本局</button>'}</div>`;
  if(!isLive())return `${endOfGame()?summary():`<h3>回看 · ${cursor?rowLabel(cursor-1):'开局'}</h3>
    <p class="hint">${cursor?'实出　'+formatCards(game.moves[cursor-1].cards):'从开局手牌开始回放'}</p>`}
    ${controls}<div class="error" id="error"></div>`;
  const actor=nextSeat(), own=actor===0;
  const idx=highWater(),leading=idx%4===0;
  const heading=(edit>=0?'更正 · ':'')+`第 ${1+Math.floor(idx/4)} 墩　${seats[actor]}${leading?'领出':'跟牌'}`;
  return `<div class="row"><h2>${heading}</h2><small>${leading?'可选同门单张、对子或多组':'需跟 '+limit()+' 张'}</small></div>
    ${own?'<p class="hint">请从上方自己的手牌选出实际打的牌，确认后查看评分。</p><br>':
      deckHTML(available(),pending,'public',limit())}
    ${selectedHTML()}<div class="actions">
      <div class="left line">
        ${edit>=0?'<button class="outline" data-do="cancelEdit">取消更正</button><button class="text" data-do="truncate">从此重记</button>':
          `<button class="text" data-do="prev" ${disabled(!cursor)}>← 回看</button>`}
        ${leading?'<button class="text" data-do="failed" title="选择实际打出的组，再补录原甩牌和罚分">甩错记录</button>':''}
      </div>
      <button class="text" data-do="clear" ${disabled(!pending.length)}>清空</button>
      <button class="primary" data-do="play" ${disabled(!pending.length||!leading&&pending.length!==limit())}>${edit>=0?'保存更正':own?'确认出牌并评分':'记录'+seats[actor]+'出牌'}</button></div>
      <div class="error" id="error" role="alert"></div>`;
}
function scoreTargets(){
  const keys=knownBottom()?[-2]:[];
  game.moves.forEach((m,i)=>{if(m.seat===0)keys.push(i);});
  return keys;
}
function report(){
  const ids=scoreTargets().filter(i=>i<highWater()),k=ids.at(-1),a=scores[k];
  const header=`<div class="row"><h2>我的表现</h2><button data-do="scoring" class="text">评分说明 ⓘ</button></div>`;
  if(!ids.length)return header+`<p class="hint">记录你的第一手牌后，这里会显示本局${titleOf(game)}的估计概率、评分和可供比较的打法。</p>`;
  const trend=`<div class="row chartTitle"><span>我方${titleOf(game)}概率走势</span><span>逐手 · 点击跳转</span></div>
    <div class="trend">${ids.map(i=>{
      const item=scores[i],v=item?.options?.[0].success;
      const msg=rowLabel(i)+(v==null?'':' · '+fmt(v)+'%');
      return `<button class="${i===k?'current':''} ${item?.score<90?'loss':''}" data-do="jump" data-i="${Math.max(0,i+1)}" title="${msg}" aria-label="${msg}"><i style="height:${v??0}%"></i></button>`;
    }).join('')}</div>`;
  if(!a)return header+`<p class="hint">${rowLabel(k)} · 正在根据当时可见信息推演…</p>`+trend;
  if(a.error)return header+`<p id="calcError" class="hint"></p><button data-do="retry" class="text" data-i="${k}">重新评分</button>`+trend;
  const actual=a.options[0],best=Math.max(...a.options.map(o=>o.success));
  const delta=best-actual.success;
  const last=scores[ids.at(-2)]?.options?.[0].success;
  const diff=last==null?null:actual.success-last;
  const grade=a.forced?(k%4?'必跟':'必出'):fmt(a.score);
  const rows=a.options.map((o,i)=>`<div class="pickRow ${i===0?'picked':''}">
    <span class="caption">${!i?(o.ai?'我与 AI':k===-2?'我垫底':'我选择'):o.ai?'AI 首选':'候选'}</span>
    ${formatCards(sort(o.cards))}<b>${fmt(o.success)}%</b></div>`).join('');
  const desc=a.forced?'只有这一种合法出法，不计入均分。':
    delta<.001?'本手与所比较打法中的最高估计持平。':
    `比本次最佳候选低 ${fmt(delta)} 个百分点。${delta<=2*a.stderr?'差距接近抽样误差，暂难区分优劣。':`差值的抽样标准误约 ${fmt(a.stderr)} 个百分点。`}`;
  const choices=ids.filter(i=>scores[i]?.options&&!scores[i].forced);
  const decisions=choices.map(i=>scores[i]);
  const worst=choices.reduce((low,i)=>low===undefined||scores[i].score<scores[low].score?i:low,undefined);
  const finished=ids.filter(i=>scores[i]?.options).length;
  const failedCount=ids.filter(i=>scores[i]?.error).length;
  const mean=decisions.length?decisions.reduce((sum,x)=>sum+x.score,0)/decisions.length:0;
  const totals=finished+failedCount<ids.length?`正在评分 · 已完成 ${finished} / ${ids.length}`:
    failedCount?`有 ${failedCount} 手暂时无法评分，请点击记录重试。`:
    decisions.length?`可选决策 ${decisions.length} 次 · 平均 ${fmt(mean)} 分`:'每手都只有一种合法出法。';
  const replayWorst=finished===ids.length&&worst!==undefined&&scores[worst].score<100 ?
    `<button class="text" data-do="jump" data-i="${Math.max(0,worst+1)}" title="${rowLabel(worst)}">回看最低分 · ${fmt(scores[worst].score)} 分 →</button>`:'';
  return header+`<p class="note">${rowLabel(k)}　${a.samples} 组暗牌推演</p>
    <div class="metric"><div><div class="grade">${grade}${a.forced?'':'<small>/ 100</small>'}</div><small>${k===-2?'垫底':'本手'}评分</small></div>
    <p><b>${fmt(actual.success)}%</b><br><small>我方${titleOf(game)}概率</small></p></div>
    ${rows}<p class="note">${desc}</p>
    ${diff===null?'':`<p class="note">比上次估计 ${diff>0?'+':''}${fmt(diff)} 个百分点，包含其他人出牌的影响。</p>`}
    ${trend}${endOfGame()?`<div class="note line">${totals} ${replayWorst}</div>`:''}`;
}
function historyHTML(){
  const step=`<button class="moveRow ${cursor===0?'focus':''}" data-do="jump" data-i="0">开局手牌${knownBottom()?'与垫底':''}</button>`;
  return step+state.tricks.map((t,i)=>{
    const end=t.start+t.size,seen=end<=cursor&&t.size===4;
    const items=game.moves.slice(t.start,end).map((m,k)=>{
      const id=t.start+k, shown=id<cursor;
      const a=scores[id];
      return `<button data-do="jump" data-i="${id+1}" class="moveRow ${id+1===cursor?'focus':''}">
        <span class="who">${shown?seats[m.seat]:'—'}</span>${shown?formatCards(m.cards):'<small>待回放</small>'}
        <small class="${shown&&a?.score>=90?'good':''}">${shown&&m.penalty?'罚 '+m.penalty:''}
        ${shown&&!m.seat?`<b>${a?.forced?(id%4?'必跟':'必出'):a?.options?fmt(a.score)+' 分':a?.error?'重试':'…'}</b>`:''}</small></button>`;
    }).join('');
    return `<div class="trickHeader"><span>第 ${i+1} 墩</span><span>${seen?seats[t.winner]+'收墩　'+t.points+' 分':''}</span></div>`+items;
  }).join('');
}
function drawLive(){
  $('root').innerHTML=`<div class="gameGrid">
    <div class="live"><section class="cardBox tableBox" id="board"></section>
      <section class="cardBox entry" id="entry"></section></div>
    <div class="reportWrap"><section class="cardBox report" id="report"></section>
    <section class="cardBox logBox"><div class="row"><h2>出牌记录</h2>
      <button class="text" data-do="latest">最新 · ${game.moves.length} 步</button></div>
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
  if($('calcError')) $('calcError').textContent='暂时无法推演，请核对牌谱或重试。';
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
      scores[k]=result||{error:'无结果'};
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
  if(highWater()%4)return;
  if(!pending.length){showError('请先选择甩错后实际落桌的那一组，再补录整手尝试。');return;}
  const actual=pending.slice(),pool=nextSeat()===0?handAt(highWater()):available();
  const door=Replay.door(rules(),actual[0]);
  const choices=minus(pool,actual).filter(c=>Replay.door(rules(),c)===door);
  let added=[];
  const repaint=()=>{
    dialog('记录甩错',`<p>实际领出　${formatCards(actual)}</p><p>选择被收回的牌。评估使用整手尝试，扣牌只按实际领出。</p>
      <div id="returns">${deckHTML(choices,added,'returned',limit()-actual.length)}</div>
      <div class="selection">收回　${formatCards(added)}</div>
      <div class="row" style="margin-top:14px"><label>罚分　<input id="fine" type="number" step="5" min="5" max="125" value="${actual.length*5}"></label>
      <button class="primary" id="confirmThrow" ${disabled(!added.length)}>确认甩错</button></div>`,false);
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
  dialog('开局信息',`<p>打 ${rank(level(game))} · ${trumpOf(game)} · ${seats[game.dealer]}坐庄</p>
    <p>我方级别 ${rank(game.levels[0])}，对方级别 ${rank(game.levels[1])}。最后垫底者为${seats[game.owner]||'未记录'}。</p>
    ${knownBottom()?`<p>我垫下的牌　${formatCards(sort(game.kitty))}</p>`:''}
    <div id="preHistory"></div><div class="actions"><button data-do="close">返回</button>
    <button data-do="revise" class="outline">更正开局</button></div>`);
  Prelude.render($('preHistory'),game,{readonly:true});
}
function scoring(){
  dialog('怎样理解评分',`<p><b>先看本局目标。</b>庄家方要把抓分方的结算分压在 80 以下，抓分方要达到 80 分。本局概率针对这个目标，不能代表整场比赛的胜率。</p>
    <p><b>再看这手牌。</b>用你的手牌、你最后垫下的已知底牌和当时公开的信息，按缺门与余牌数等条件抽取 192 组可能的暗牌。把你的出牌和 AI 排在前面的最多四手牌，在同一批局面中分别打完。结果只是一种模拟估计。</p>
    <p>评分从 100 分起，减去你与本次最佳候选的概率差。例如你有 62% 的机会、最佳候选为 70%，则得 92 分。必跟不计均分。AI 首选来自原模型，模拟结果可能更看好另一手。</p>
    <p>走势图按你的决策顺序显示目标达成概率。分差还会受到别家打出的牌和抽样误差影响，不能把所有波动归因于某一手。</p>
    <p>最终垫底比较固定主花色和垫底权，只改八张底牌。早期亮反与他家的动作只记录，不打分。</p>`);
}
function guide(){
  dialog('手动记牌',`<p>固定你在下方。选本局打几、主花色与庄家，再录入你开打时的 25 张手牌。其他人的手牌从始至终都不用填写。</p>
    <p>轮到自己就点手牌。轮到其他三家，从牌面表选他们实际出的牌。连续点击依次选一张、两张、取消。确认后自动切换座位，计算每墩赢家。</p>
    <p>甩牌失败时先选择实际打出的组，再点「甩错记录」选择收回的牌和罚分。发现记错可以撤销、恢复、回看更正，或从指定位置重记。</p>
    <p>← → 逐手回放，Enter 确认，Ctrl+Z 撤销。记录会自动保存在本浏览器。导出 JSON 可用于备份或在另一台装有本程序的电脑上继续。</p>
    <div class="actions"><button data-do="scoring" class="outline">了解评分</button></div>`);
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
  kitty:async()=>{const cs=await pick({title:'我最后垫下的 8 张牌',count:8,selected:game.kitty,available:minus(all,game.hand)});if(cs)configChange({kitty:cs});},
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
  truncate:()=>ask('从这里重新记录','将保留这一手之前的记录，原来的完整牌谱仍保存在「我的牌谱」中。',()=>{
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
    ask('删除这份牌谱','仅删除本浏览器中选择的记录，无法恢复。',()=>{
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
    if(file.size>1024*1024)throw Error('手动牌谱文件过大。');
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
    $('root').innerHTML='<p>正在打开上次的牌谱…</p>';
    loadRecord(restored,true);
  }else draw();
}
boot();
