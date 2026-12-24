'use strict';
// Both pages use the same self-contained rulebook, including file:// offline review.
// RuleText is generated from RULES.zh-CN.md by tools/build_rules.py.
(() => {
  const t=SiteText.rules;
  const book=document.createElement('dialog');
  book.id='rulebook';
  book.setAttribute('aria-labelledby','ruleTitle');
  book.innerHTML=`
    <div class="rbHeader">
      <h2 id="ruleTitle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14"/></svg>${t.title}</h2>
      <div class="rbSearch">
        <input id="ruleSearch" type="search" maxlength="80" aria-label="${t.search}" placeholder="${t.hint}">
        <span role="status"></span>
        <button aria-label="${t.previous}" title="${t.previous} (Shift + Enter)" disabled>↑</button>
        <button aria-label="${t.next}" title="${t.next} (Enter)" disabled>↓</button>
      </div>
      <button class="rbClose" aria-label="${t.close}" title="${t.close} (Esc)" autofocus>✕</button>
    </div>
    <div class="rbBody">
      <nav aria-label="${t.contents}"></nav>
      <label class="rbChapters">${t.chapter}<select aria-label="${t.choose}"></select></label>
      <article aria-label="${t.body}" tabindex="0">
        <section>
          <h3>${t.overview}</h3>
          ${RuleText.intro.join('')}
          <div class="rbQuick">
            ${t.shortcut.map(item=>`<button data-topic="${item.topic}">${item.title}</button>`).join('')}
          </div>
        </section>
        ${RuleText.chapters.map(section=>
          `<section><h3>${section.title}</h3>${section.lines.join('')}</section>`).join('')}
      </article>
    </div>`;
  document.body.append(book);
  const reader=book.querySelector('article'), contents=book.querySelector('nav');
  const chapterSelect=book.querySelector('select');
  const search=book.querySelector('input'), counter=book.querySelector('[role=status]');
  const [prev,next]=book.querySelectorAll('.rbSearch button');
  const headings=Array.from(reader.querySelectorAll('h3'));
  const topics=new Map(Array.from(reader.querySelectorAll('h4'),h=>[h.textContent,h]));
  const links=headings.map((h,i)=>{
    const link=document.createElement('button');
    link.textContent=i ? RuleText.chapters[i-1].label : t.overview;
    link.onclick=()=>{reset();jump(h);};
    chapterSelect.add(new Option(h.textContent,i));
    contents.append(link);
    return link;
  });
  chapterSelect.onchange=()=>links[chapterSelect.selectedIndex].click();
  for(const button of book.querySelectorAll('[data-topic]')){
    button.onclick=()=>{reset();jump(topics.get(button.dataset.topic));};
  }

  function jump(node) {
    reader.scrollTop+=node.getBoundingClientRect().top-reader.getBoundingClientRect().top-18;
  }
  function locate(){
    const edge=reader.getBoundingClientRect().top+36;
    let current=0;
    headings.forEach((h,i)=>{if(h.getBoundingClientRect().top<=edge)current=i;});
    chapterSelect.selectedIndex=current;
    links.forEach((link,i)=>{
      if(i!==current)link.removeAttribute('aria-current');
      else if(!link.hasAttribute('aria-current')){
        link.setAttribute('aria-current','location');
        link.scrollIntoView({block:'nearest',inline:'nearest'});
      }
    });
  }
  reader.addEventListener('scroll',locate);

  let marks=[],index=-1;
  function reset(){
    search.value='';
    findMatches();
  }
  function move(delta){
    if(!marks.length)return;
    marks[index]?.classList.remove('activeHit');
    index=(index+delta+marks.length)%marks.length;
    marks[index].classList.add('activeHit');
    counter.textContent=(index+1)+' / '+marks.length;
    jump(marks[index]);
  }
  function findMatches(){
    for(const m of marks)m.replaceWith(m.textContent);
    reader.normalize();
    marks=[];index=-1;
    const needle=search.value.trim().toLowerCase();
    counter.textContent=needle?t.noMatches:'';
    prev.disabled=next.disabled=true;
    if(!needle)return;
    // Only split text nodes. Search terms are never interpreted as HTML or regex.
    const walker=document.createTreeWalker(reader,NodeFilter.SHOW_TEXT);
    const nodes=[];
    while(walker.nextNode()){
      if(!walker.currentNode.parentElement.closest('.rbQuick'))nodes.push(walker.currentNode);
    }
    for(const node of nodes){
      const text=node.data, lower=text.toLowerCase();
      let start=0,at=lower.indexOf(needle);
      if(at<0)continue;
      const part=document.createDocumentFragment();
      while(at>=0){
        const hit=document.createElement('mark');
        hit.textContent=text.slice(at,at+needle.length);
        marks.push(hit);
        part.append(text.slice(start,at),hit);
        start=at+needle.length;
        at=lower.indexOf(needle,start);
      }
      part.append(text.slice(start));
      node.replaceWith(part);
    }
    prev.disabled=next.disabled=marks.length<2;
    move(1);
  }
  prev.onclick=()=>move(-1);
  next.onclick=()=>move(1);
  search.oninput=findMatches;
  book.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();book.close();}
    if(e.key==='Enter'&&e.target===search){e.preventDefault();move(e.shiftKey?-1:1);}
  });
  book.querySelector('.rbClose').onclick=()=>book.close();
  book.addEventListener('click',event=>{
    if(event.target!==book)return;
    const r=book.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)book.close();
  });
  document.getElementById('openRules').addEventListener('click',()=>{
    book.showModal();
    locate();
  });
})();
