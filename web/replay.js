'use strict';
// Reconstruct public state one action at a time. Keep the original record immutable
// so a substitution can be compared with the same move in the original game.
const Replay = (() => {
  // The same module can also validate replay files outside the browser.
  const events = typeof SiteText !== 'undefined' ? SiteText.events : {
    show: 'Show', raise: 'Reinforce', counter: 'Overcall', take: 'Take kitty', bury: 'Bury',
    bid: 'Bid', steal: 'Claim kitty', switch: 'Change dealer', redeal: 'Redeal'
  };
  const suit = c => Math.floor(c / 13);
  const rank = c => c >= 52 ? c - 37 : c % 13 + 2;
  const value = c => rank(c) === 5 ? 5 : [10, 13].includes(rank(c)) ? 10 : 0;
  const points = cards => cards.reduce((s,c) => s + value(c), 0);
  const door = (f,c) => (rank(c) === f.level || rank(c) === 2 || suit(c) === f.trump) ? 4 : suit(c);
  function power(f,c) {
    if (c >= 52) return 30 + c;
    if (rank(c) === f.level) return 18 + (suit(c) === f.trump);
    if (rank(c) === 2) return 16 + (suit(c) === f.trump);
    return rank(c);
  }
  function sorted(f,cards) {
    return [...cards].sort((a,b) => (door(f,b)===4) - (door(f,a)===4) || door(f,a) - door(f,b)
      || power(f,b) - power(f,a) || a - b);
  }
  function check(ok) {
    if (!ok) throw Error(typeof SiteText !== 'undefined' ? SiteText.invalidReplay : 'Invalid replay JSON.');
  }
  function validate(game) {
    const num = (n,min=-10000,max=10000) => Number.isInteger(n) && n>=min && n<=max;
    const pos = n => num(n,0,3);
    const cards = (cs,n=cs?.length) => Array.isArray(cs) && cs.length===n && n<=33 && cs.every(c=>num(c,0,53));
    const deck = (hs,ks) => Array.isArray(hs) && hs.length===4 && hs.every(h=>cards(h,25)) && cards(ks,8) &&
      [...hs.flat(),...ks].sort((a,b)=>a-b).every((c,i)=>c===(i>>1));
    const levels = ls => Array.isArray(ls) && ls.length===2 && ls.every(n=>num(n,3,15));
    const g=game;
    check(g && levels(g.levels) && levels(g.nextLevels) && pos(g.dealer) && pos(g.start) &&
      pos(g.owner) && pos(g.nextDealer) && num(g.level,3,14) && num(g.trump,-1,3) &&
      [g.score,g.bonus,g.multiplier,g.penalty,g.captured].every(n=>num(n)) &&
      deck(g.hands,g.kitty) && deck(g.initial,g.bottom));
    check(Array.isArray(g.events) && g.events.length<=128 && g.events.every(e=>
      e && Object.hasOwn(events,e.type) && typeof e.type==='string' &&
      (pos(e.seat) || e.type==='redeal' && e.seat===-1) && cards(e.cards) &&
      num(e.trump,-1,3) && num(e.level,3,14) && num(e.received,0,100)));
    check(Array.isArray(g.tricks) && g.tricks.length>0 && g.tricks.length<=25);
    const remaining = g.hands.map(h=>h.slice());
    g.tricks.forEach(t=>{
      check(t && pos(t.leader) && pos(t.winner) && num(t.points) && num(t.score) &&
        Array.isArray(t.plays) && t.plays.length===4);
      t.plays.forEach((p,i)=>{
        check(p && p.seat===(t.leader+i)%4 && cards(p.cards,t.plays[0].cards.length) && p.cards.length &&
          cards(p.attempt) && num(p.penalty) && num(p.count,1,1000000) &&
          Array.isArray(p.options) && p.options.length<=64 &&
          p.options.every(o=>o && cards(o.cards) && Number.isFinite(o.value)));
        remove(remaining[p.seat],p.cards);
      });
    });
    check(remaining.every(h=>!h.length));
  }
  function validateMatch(m) {
    check(m && m.version===1 && Number.isSafeInteger(m.seed) && [0,1].includes(m.winner) &&
      Array.isArray(m.players) && m.players.length===4 && m.players.every(p=>typeof p==='string'&&p.length<=100) &&
      Array.isArray(m.games) && m.games.length>0 && m.games.length<=512);
    m.games.forEach(validate);
  }
  function remove(hand,cards) {
    for (const c of cards) {
      const idx=hand.indexOf(c);
      check(idx>=0);
      hand.splice(idx,1);
    }
  }
  function timeline(g) {
    const frames=[];
    let f={hands:g.initial.map(h=>h.slice()),kitty:g.bottom,owner:-1,score:0,dealer:g.dealer,
      level:g.level,trump:-1,knownTrump:false,pot:0,ti:-1,pi:-1,plays:[]};
    let pile=f.kitty;
    let current=null;
    const lastRedeal=g.events.findLastIndex(e=>e.type==='redeal');
    g.events.forEach((e,index)=>{
      if (e.type==='switch') f.dealer=e.seat;
      if (e.type==='show') f.dealer=g.dealer;
      if (['show','raise','counter','steal'].includes(e.type)) {
        f.knownTrump=true;
        f.trump=e.trump;
      }
      const hands = current || g.initial.map((h,s)=>h.slice(0,(e.received+3-((s-g.start+4)%4))>>2));
      if (e.type==='take') {
        hands[e.seat].push(...pile);
        pile=[];
        f.owner=e.seat;
        current=hands;
      } else if(e.type==='bury') {
        remove(hands[e.seat],e.cards);
        pile=e.cards;
        f.owner=e.seat;
      }
      const old=index<=lastRedeal;
      frames.push({...f,event:e,phase:'deal',level:e.level,old,
        hands:hands.map(h=>old?[]:h.slice()),kitty:old?[]:pile});
    });
    f={...f,hands:g.hands.map(h=>h.slice()),kitty:g.kitty,owner:g.owner,knownTrump:true,
      level:g.level,trump:g.trump,dealer:g.dealer};
    g.tricks.forEach((t,ti)=>{
      f.pot=0;
      t.plays.forEach((p,pi)=>{
        f.pot+=points(p.cards);
        f.score+=p.penalty * (((p.seat^g.dealer)&1)?-1:1);
        if (pi===3) f.score=t.score;
        remove(f.hands[p.seat],p.cards);
        frames.push({...f,phase:'trick',ti,pi,plays:t.plays.slice(0,pi+1),play:p,
          hands:f.hands.map(h=>h.slice()),winner:pi===3?t.winner:-1});
      });
    });
    frames.push({...f,phase:'end',ti:g.tricks.length,score:g.score});
    return frames;
  }
  // Hide private actions at the rendering boundary, including alternatives and
  // details. The local replay file itself always contains all four hands.
  function visible(f,view) {
    const all=view===-1, done=f.phase==='end';
    const canSee=s=>all || s===view;
    const privateEvent=f.event && ['take','bury'].includes(f.event.type) && !canSee(f.event.seat);
    const event=privateEvent ? {...f.event,cards:[]} : f.event;
    const plays=f.plays.map(p=>canSee(p.seat)?p:{...p,options:[],count:null});
    return {...f,event,plays,play:plays.at(-1),
      hands:f.hands.map((h,s)=>canSee(s)?h:h.map(()=>-1)),
      kitty:all || done || f.owner===view ? f.kitty : null};
  }
  return {events,suit,rank,value,points,door,sorted,validate,validateMatch,timeline,visible};
})();
if (typeof module!=='undefined') module.exports=Replay;
