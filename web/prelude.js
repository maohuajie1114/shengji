'use strict';

// Optional public auction log. A private eight-card entry is allowed only for me.
// A player may recall just part of the auction, so the final table settings win.
window.Prelude = (() => {
  const {seats,cards:facesText,auction:t}=RecordText;
  const names = [seats.self,seats.next,seats.partner,seats.previous];
  const labels = t.actions;
  const suitNames = [facesText.spades,facesText.hearts,facesText.clubs,facesText.diamonds];

  const suits = ['♠','♥','♣','♦'];
  const trumps = suitNames.map(suit=>message(facesText.trump,{suit}));
  const privateType = type => type==='take'||type==='bury';
  const levelOf = d => d.levels[d.dealer%2];
  const suit = c => Math.floor(c/13);
  const rank = c => c%13+2;
  const trumpOf = c => c>=52 ? -1 : suit(c);
  const face = c => {
    const red = c===53 || [1,3].includes(suit(c));
    const label = c>=52 ? (c===52?facesText.lowJoker:facesText.highJoker) :
      suits[suit(c)]+({11:'J',12:'Q',13:'K',14:'A'}[rank(c)]||rank(c));
    return '<b class="pre-face'+(red?' red':'')+'">'+label+'</b>';
  };
  const last = (list,fn) => [...list].reverse().find(fn);
  const events = data => data.prelude===undefined ? [] : data.prelude;
  function validate(data) {
    const list=events(data);
    if(!Array.isArray(list) || list.length>64) throw Error(t.invalid);
    list.forEach((item,i)=>{
      const fail = () => { throw Error(message(t.checkStep,{step:i+1})); };
      if(!item || typeof item.type!=='string' || !Object.hasOwn(labels,item.type) ||
         !Number.isInteger(item.seat) || item.seat<0 || item.seat>3 ||
         !Array.isArray(item.cards) || item.cards.length>8) fail();
      const {type,cards,seat} = item;
      const count=new Uint8Array(54);
      for(const c of cards) if(!Number.isInteger(c)||c<0||c>53||++count[c]>2) fail();
      if(privateType(type)) {
        if(cards.length && (seat!==0 || cards.length!==8)) fail();
      } else {
        const c=cards[0];
        if((cards.length!==2 && !(type==='show'&&cards.length===1)) ||
            cards.some(x=>x!==c) || (c>=52 ? type==='show'||type==='raise' : rank(c)===2)) fail();
      }
    });
    return true;
  }
  function relevel(data) {
    validate(data);
    return events(data).map(({type,seat,cards})=>({
      type, seat, cards:cards.map(c=>privateType(type)||c>=52 ? c : suit(c)*13+levelOf(data)-2)
    }));
  }
  function shown(data) {
    const seen=[[],[],[],[]];
    for(const {type,seat,cards} of relevel(data)) {
      if(privateType(type)) continue;
      const c=cards[0];
      // A single followed by reinforcement, or a bid followed by its win,
      // exposes two copies in total. Never include any remembered bottom.
      for(let n=seen[seat].filter(x=>x===c).length;n<cards.length;++n) seen[seat].push(c);
    }
    return seen;
  }
  function subtract(all,part) {
    const rest=all.slice();
    for(const card of part) {
      const i=rest.indexOf(card);
      if(i<0) return null;
      rest.splice(i,1);
    }
    return rest;
  }
  function render(el,data,{change,pick,readonly=false}={}) {
    const list=relevel(data);
    const expanded = el.querySelector('details')?.open ?? (!readonly && list.length>0);
    if(readonly&&!list.length) {el.replaceChildren();return;}
    const rows=list.map(({type,seat,cards},i)=>{
      const action=readonly ? '' : '<button type="button" data-edit="'+i+'">'+t.edit+'</button>';
      const detail=privateType(type)&&!cards.length ? message(facesText.cardCount,{count:8}) : cards.map(face).join(' ');
      return '<li><small>'+(i+1)+'</small><span class="pre-seat'+(seat%2?' other':'')+'">'+names[seat]+
        '</span><strong>'+labels[type]+'</strong><span class="pre-cards">'+detail+'</span>'+action+'</li>';
    }).join('');
    const title=readonly?t.details:t.record;
    el.innerHTML='<details class="prelude"'+(expanded?' open':'')+'><summary>'+title+
      (list.length?'<span>'+message(RecordText.library.steps,{count:list.length})+'</span>':'')+'</summary>'+
      '<ol>'+rows+'</ol><div class="pre-editor"></div></details>';
    if(readonly) return;
    const root=el.querySelector('.prelude');
    const editor=root.querySelector('.pre-editor');
    const latest=last(list,e=>!privateType(e.type)&&e.type!=='bid');
    const burial=last(list,e=>e.type==='bury');
    const trump=latest?trumpOf(latest.cards[0]):data.trump;
    const owner=burial?burial.seat:data.owner;
    const hint=[];
    if(trump!==data.trump) hint.push(trumps[trump]||facesText.noTrump);
    if(owner!==data.owner) hint.push(message(t.owner,{seat:names[owner]}));
    const opts=(values,value)=>values.map(([key,text])=>
      '<option value="'+key+'"'+(key===value?' selected':'')+'>'+text+'</option>').join('');
    const commit=(next,extra={})=>{
      validate({prelude:next});
      change({prelude:next,...extra});
    };
    function edit(index) {
      const current=list[index];
      const prev=list.at(-1);
      const next={take:'bury',bury:'bid',bid:'steal',steal:'take'}[prev?.type];
      const action=current?.type || next || (prev?'counter':'show');
      const who=current?.seat ?? (next&&next!=='bid'?prev.seat:data.dealer);
      const initial=current||(!current&&action==='steal'?prev:null);
      const key=action==='show'&&current?.cards.length===2?'pair':action;
      root.querySelectorAll('ol li').forEach((li,i)=>li.classList.toggle('editing',i===index));
      editor.innerHTML=
        (current?'<p>'+message(t.editing,{step:index+1})+'</p>':'')+
        '<div class="pre-fields"><select aria-label="'+t.seat+'">'+opts(names.map((n,i)=>[i,n]),who)+
        '</select><select aria-label="'+t.action+'">'+opts([['show',t.showSingle],['pair',t.showPair],
          ...Object.entries(labels).slice(1)],key)+'</select></div>'+
        '<div class="pre-faces" role="group" aria-label="'+t.shown+'"></div>'+
        '<div class="pre-actions"><button type="button" class="add">'+(current?RecordText.actions.saveEdit:t.add)+'</button>'+
        (current?'<button type="button" class="cancel">'+RecordText.actions.cancel+'</button><button type="button" class="remove">'+t.remove+'</button>':
          (list.length?'<button type="button" class="undo">'+t.undo+'</button>':'')+
          (pick?'<button type="button" class="pickup">'+t.bury+'</button>':''))+'</div>'+
        (!current&&hint.length?'<div class="pre-sync">'+message(t.settings,{settings:hint.join(t.separator)})+'<button type="button">'+t.update+'</button></div>':'')+
        '<p role="status">'+t.hint+'</p>';
      const [seat,kind]=editor.querySelectorAll('select');
      const faces=editor.querySelector('.pre-faces');
      const status=editor.querySelector('[role="status"]');
      let card=initial?.cards[0]??(Math.max(data.trump,0)*13+levelOf(data)-2);
      function draw() {
        faces.hidden=privateType(kind.value);
        if(faces.hidden) return;
        const choices=suits.map((_,i)=>i*13+levelOf(data)-2);
        if(!['show','pair','raise'].includes(kind.value)) choices.push(52,53);
        if(!choices.includes(card)) card=choices[0];
        faces.innerHTML=choices.map(c=>'<button type="button" aria-pressed="'+(c===card)+'" data-face="'+c+'">'+
          face(c)+(kind.value==='show'?'':'<small>'+t.pair+'</small>')+'</button>').join('');
      }
      kind.onchange=()=>{
        if(kind.value==='raise'&&latest?.type==='show') {
          card=latest.cards[0];
          seat.value=String(latest.seat);
        }
        draw();
      };
      faces.onclick=e=>{
        const btn=e.target.closest('button[data-face]');
        if(!btn) return;
        card=+btn.dataset.face;
        faces.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
      };
      draw();
      editor.querySelector('.add').onclick=()=>{
        if(!current&&list.length>=64) {status.textContent=t.tooMany;return;}
        const type=kind.value==='pair'?'show':kind.value;
        const s=Number(seat.value);
        const cards=privateType(type)?
          (current?.type===type&&current.seat===s ? current.cards:[]) :
          Array(kind.value==='show'?1:2).fill(card);
        const revised=list.slice();
        revised[index]={type,seat:s,cards};
        commit(revised);
      };
      if(current) {
        editor.querySelector('.cancel').onclick=()=>edit(list.length);
        editor.querySelector('.remove').onclick=()=>commit(list.filter((_,i)=>i!==index));
      } else {
        if(list.length) editor.querySelector('.undo').onclick=()=>commit(list.slice(0,-1));
        if(hint.length) editor.querySelector('.pre-sync button').onclick=()=>commit(list,{
          owner,trump,kitty:owner!==0?[]:data.owner===0?data.kitty:burial?.cards||[]
        });
        if(pick) editor.querySelector('.pickup').onclick=async()=>{
          try {
            const prior=data.hand||[], bottom=data.owner===0?(data.kitty||[]):[];
            const all=await pick({title:t.takeKitty,count:33,selected:[...prior,...bottom]});
            if(!all) return;
            if(all.length!==33) throw Error(t.needCards);
            const kitty=await pick({title:t.buryKitty,count:8,available:all.slice(),
              selected:subtract(all,bottom)?bottom.slice():[]});
            if(!kitty) return;
            const hand=subtract(all,kitty);
            if(!hand || hand.length!==25) throw Error(t.needKitty);
            const revised=list.slice();
            const replacing=prev?.type==='bury'&&prev.seat===0;
            if(replacing) revised.pop();
            // Re-editing an already recorded burial does not tell us which
            // cards originally came from the bottom.
            const taken=prior.length===25&&!bottom.length&&!replacing?subtract(all,prior):null;
            if(revised.at(-1)?.type!=='take'||revised.at(-1).seat!==0) {
              revised.push({type:'take',seat:0,cards:taken||[]});
            } else if(!replacing&&taken) {
              revised[revised.length-1]={type:'take',seat:0,cards:taken};
            }
            revised.push({type:'bury',seat:0,cards:kitty});
            commit(revised,{hand,kitty,owner:0});
          } catch(error) {status.textContent=error.message;}
        };
      }
    }
    root.querySelectorAll('[data-edit]').forEach(btn=>btn.onclick=()=>edit(+btn.dataset.edit));
    edit(list.length);
  }
  return {render,validate,shown,relevel};
})();
