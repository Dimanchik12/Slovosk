(()=>{
'use strict';
const KEY='slovosk_state_v3',OLD='slovosk_state_v2',DAY=864e5,INT=[0,1,3,7,14,30];
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const norm=s=>s.normalize('NFC').toLowerCase().replace(/\s+/g,' ').trim();
const flat=s=>s.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();
const dc=s=>esc(s).replace(/[áäčďéíĺľňóôŕšťúýžÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ]/g,'<u class="dc">$&</u>');
const today=()=>new Date().toLocaleDateString('sv');

/* ---------- state (migrates from v2, old data is kept untouched) ---------- */
const def=()=>({xp:0,streak:0,day:'',done:[],mem:{},theme:'auto',free:false});
function load(){
  try{
    const r=localStorage.getItem(KEY);
    if(r)return {...def(),...JSON.parse(r)};
    const o=localStorage.getItem(OLD);
    if(!o)return def();
    if(!localStorage.getItem('slovosk_backup_pre_v3'))localStorage.setItem('slovosk_backup_pre_v3',o);
    const p=JSON.parse(o),s=def();
    s.xp=p.xp||0;s.streak=p.streak||0;s.day=p.streakDay||'';s.done=p.completedLessons||[];
    s.theme=['light','dark'].includes(p.theme)?p.theme:'auto';
    Object.entries(p.srs||{}).forEach(([id,x])=>{s.mem[id]={st:2,box:x.box||0,due:x.nextReview||0,miss:0}});
    return s;
  }catch(e){return def()}
}
let st=load();
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}chips()};
function bump(){
  const t=today();if(st.day===t)return;
  const y=new Date(Date.now()-DAY).toLocaleDateString('sv');
  st.streak=st.day===y?st.streak+1:1;st.day=t;
}
function applyTheme(){
  const d=st.theme==='auto'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):st.theme;
  document.documentElement.dataset.theme=d;
  $('meta[name=theme-color]').content=d==='dark'?'#0a1220':'#f3f5f8';
}
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',applyTheme);

/* ---------- course modules (m1.js, m2.js ... from the parent folder) ---------- */
const MODS=[];
window.SLOVOSK_REGISTER=m=>{if(m&&m.id){const i=MODS.findIndex(x=>x.id===m.id);i<0?MODS.push(m):MODS[i]=m}};
let S=[],L=[],W=[],WM={};
function index(){
  MODS.sort((a,b)=>(a.order||0)-(b.order||0));
  S=[];L=[];W=[];WM={};
  MODS.forEach(m=>(m.sections||[]).forEach(sec=>{
    S.push(sec);
    (sec.lessons||[]).forEach(l=>{l.sec=sec;L.push(l);(l.words||[]).forEach(w=>{if(!WM[w.id]){WM[w.id]=w;W.push(w)}})});
  }));
}
const unlocked=i=>st.free||i===0||st.done.includes(L[i-1].id);

/* ---------- speech ---------- */
function speak(t){
  try{
    const s=speechSynthesis;s.cancel();
    const u=new SpeechSynthesisUtterance(t),v=s.getVoices().find(x=>/^sk/i.test(x.lang));
    u.lang=v?v.lang:'sk-SK';if(v)u.voice=v;u.rate=.9;s.speak(u);
  }catch(e){}
}

/* ---------- memory model: 0 seen, 1 recognised, 2 recalled, 3 written ---------- */
function grade(w,ok,prod){
  const m=st.mem[w.id]||(st.mem[w.id]={st:0,box:0,due:0,miss:0});
  if(ok){
    m.st=Math.max(m.st,prod?3:1);
    if(prod){if(m.box<1)m.box=1;m.due=Date.now()+INT[m.box]*DAY}
  }else{
    m.miss++;m.st=Math.min(m.st,1);m.box=Math.max(0,m.box-1);m.due=Date.now()+6e5;
  }
}
const distract=w=>shuffle(W.filter(x=>x.id!==w.id&&x.uk!==w.uk&&Math.abs(x.sk.length-w.sk.length)<=2)).slice(0,3);

/* ---------- lesson: every word is recognised AND written ---------- */
let run=null;
function startLesson(id){
  const l=L.find(x=>x.id===id);if(!l)return;
  const w=l.words,q=[];
  [w.slice(0,3),w.slice(3)].forEach((g,gi)=>{
    g.forEach(x=>q.push({t:'intro',w:x}));
    g.forEach((x,i)=>q.push({t:'mc',w:x,rev:(i+gi)%2===1}));
  });
  shuffle(w).forEach(x=>q.push({t:'type',w:x}));
  run={l,q,i:0,ok:0,err:0,xp:0};
  $('#lesson').hidden=false;step();
}
function close(){$('#lesson').hidden=true;run=null;render()}
function step(){
  const r=run,e=r.q[r.i],el=$('#lesson');
  if(!e)return finish();
  const w=e.w,pct=Math.round(r.i/r.q.length*100);
  let body='',foot='',a='';
  if(e.t==='intro'){
    speak(w.sk);
    body=`<p class="tag">Нове слово</p><div class="word">${dc(w.sk)}</div><p class="tr">[${esc(w.tr)}]</p><p class="uk">${esc(w.uk)}</p><p class="tip">${esc(w.tip)}</p><div><button class="ghost" id="say">🔊 Послухати</button></div>`;
    foot='<button class="cta" id="go">Далі</button>';
  }else if(e.t==='mc'){
    const q=e.rev?w.uk:w.sk;a=e.rev?w.sk:w.uk;
    const o=shuffle([w,...distract(w)]);
    body=`<p class="tag">${e.retry?'Ще раз':'Обери переклад'}</p><div class="word">${e.rev?esc(q):dc(q)}</div><div class="opts">${o.map(x=>{const t=e.rev?x.sk:x.uk;return `<button class="opt" data-a="${esc(t)}">${e.rev?dc(t):esc(t)}</button>`}).join('')}</div>`;
  }else{
    body=`<p class="tag">${e.retry?'Ще раз':'Напиши словацькою'}</p><div class="word">${esc(w.uk)}</div><p class="tr">${w.sk.replace(/\s/g,'').length} літер</p><input id="inp" class="inp" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Твоя відповідь"><div class="dia">${'áäčďéíĺľňóôŕšťúýž'.split('').map(c=>`<button data-c="${c}">${c}</button>`).join('')}</div>`;
    foot='<button class="cta" id="chk" disabled>Перевірити</button>';
  }
  el.innerHTML=`<div class="lh"><button class="x" id="lx" aria-label="Закрити">✕</button><div class="bar"><i style="width:${pct}%"></i></div></div><div class="stage">${body}</div><div class="foot" id="foot">${foot}</div>`;
  $('#lx').onclick=close;
  const answer=(ok,msg)=>{
    grade(w,ok,e.t==='type');
    if(ok){r.ok++;r.xp+=e.retry?5:10}
    else{r.err++;if(!e.retry)r.q.splice(Math.min(r.i+4,r.q.length),0,{...e,retry:1})}
    const f=$('#foot');f.className='foot '+(ok?'ok':'bad');
    f.innerHTML=`<p class="fb"><b>${ok?'Вірно':'Правильно:'}</b> ${msg}</p><button class="cta" id="nx">Далі</button>`;
    $('#nx').onclick=()=>{r.i++;step()};
    speak(w.sk);save();
  };
  if(e.t==='intro'){
    $('#say').onclick=()=>speak(w.sk);
    $('#go').onclick=()=>{r.i++;step()};
  }else if(e.t==='mc'){
    el.querySelectorAll('.opt').forEach(b=>b.onclick=()=>{
      const ok=b.dataset.a===a;
      el.querySelectorAll('.opt').forEach(x=>{x.disabled=true;if(x.dataset.a===a)x.classList.add('ok')});
      if(!ok)b.classList.add('bad');
      answer(ok,`${dc(w.sk)}, ${esc(w.uk)}`);
    });
  }else{
    const inp=$('#inp'),chk=$('#chk');inp.focus();
    inp.oninput=()=>{chk.disabled=!inp.value.trim()};
    inp.onkeydown=ev=>{if(ev.key==='Enter'&&!chk.disabled)chk.click()};
    el.querySelectorAll('.dia button').forEach(b=>b.onclick=()=>{inp.value+=b.dataset.c;inp.focus();inp.oninput()});
    chk.onclick=()=>{
      const v=inp.value,exact=norm(v)===norm(w.sk),loose=flat(v)===flat(w.sk);
      inp.disabled=true;
      answer(exact||loose,`${dc(w.sk)} [${esc(w.tr)}]${!exact&&loose?'<br><small>Зверни увагу на діакритику</small>':''}`);
    };
  }
}
function finish(){
  const r=run,l=r.l;
  if(!st.done.includes(l.id))st.done.push(l.id);
  st.xp+=r.xp;bump();save();
  const acc=Math.round(r.ok/Math.max(1,r.ok+r.err)*100);
  $('#lesson').innerHTML=`<div class="stage center"><div class="word">Урок пройдено</div><p class="uk">+${r.xp} XP, точність ${acc}%</p><p class="tip">Слова, які ти вже вмієш написати, повернуться на повторення завтра.</p></div><div class="foot"><button class="cta" id="fin">До курсу</button></div>`;
  $('#fin').onclick=close;
}

/* ---------- tabs ---------- */
let tab='course';
const dueCount=()=>Object.values(st.mem).filter(x=>x.due&&x.due<=Date.now()).length;
function chips(){$('#c-streak').textContent='🔥 '+st.streak;$('#c-xp').textContent='⚡ '+st.xp}
function course(){
  const due=dueCount(),ni=L.findIndex(l=>!st.done.includes(l.id)),nl=L[ni];
  let h=nl?`<div class="hero"><p class="tag">Наступний урок ${esc(nl.code||'')}</p><h1>${esc(nl.title)}</h1><p>${esc(nl.desc||'')}</p><button class="cta" data-l="${esc(nl.id)}">Почати урок</button>${due?`<p class="note">${due} слів чекають на повтор</p>`:''}</div>`:'<div class="hero"><h1>Курс пройдено</h1></div>';
  h+=S.map(sec=>{
    const ls=sec.lessons||[],d=ls.filter(l=>st.done.includes(l.id)).length;
    const open=nl&&ls.includes(nl)?' open':'';
    return `<details${open}><summary><span>${esc(sec.title)}</span><small>${esc(sec.level||'')}, ${d}/${ls.length}</small></summary><div class="list">${ls.map(l=>{
      const i=L.indexOf(l),dn=st.done.includes(l.id),u=unlocked(i);
      return `<button class="row" data-l="${esc(l.id)}"${u?'':' disabled'}><span class="ic${dn?' done':''}">${dn?'✓':esc(l.icon||'•')}</span><span class="tx"><b>${esc(l.title)}</b><small>${esc(l.desc||'')}</small></span><span>${u?'›':'🔒'}</span></button>`;
    }).join('')}</div></details>`;
  }).join('');
  return h;
}
function review(){
  const c=[0,0,0,0];Object.values(st.mem).forEach(x=>c[x.st||0]++);
  return `<div class="card"><h2>Повторення</h2><p class="big">${dueCount()}</p><p>слів чекають на повтор</p><p class="tip">Сесії повторення, нове SRS і аудіорежим будуть наступним етапом. Поки що вони працюють у старій версії.</p></div><div class="card"><h2>Рівні знання слів</h2><div class="stg">${['Бачив','Впізнаю','Згадую','Пишу'].map((t,i)=>`<div><b>${c[i]}</b><small>${t}</small></div>`).join('')}</div></div>`;
}
function settings(){
  return `<div class="card"><h2>Тема</h2><div class="seg">${[['auto','Авто'],['light','Світла'],['dark','Темна']].map(([k,t])=>`<button data-th="${k}" class="${st.theme===k?'on':''}">${t}</button>`).join('')}</div></div><div class="card"><h2>Доступ до уроків</h2><div class="seg"><button data-free="0" class="${st.free?'':'on'}">По порядку</button><button data-free="1" class="${st.free?'on':''}">Усі відкриті</button></div></div><div class="card"><h2>Резервна копія</h2><p class="tip">Прогрес зі старої версії перенесено автоматично, оригінал збережено.</p><button class="ghost" data-export="1">Зберегти файл копії</button></div>`;
}
function render(){
  chips();
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.t===tab));
  const v=$('#view');
  if(!L.length){v.innerHTML='<div class="card"><h2>Модулі курсу не знайдено</h2><p>Папка next має лежати в корені репозиторію поруч із файлами m1.js, m2.js...</p></div>';return}
  v.innerHTML=tab==='course'?course():tab==='review'?review():settings();
}
$('#nav').onclick=e=>{const b=e.target.closest('[data-t]');if(b){tab=b.dataset.t;render();scrollTo(0,0)}};
$('#view').onclick=e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.dataset.l)return startLesson(t.dataset.l);
  if(t.dataset.th){st.theme=t.dataset.th;applyTheme();save();render()}
  else if(t.dataset.free){st.free=t.dataset.free==='1';save();render()}
  else if(t.dataset.export){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(st)],{type:'application/json'}));
    a.download='slovosk-backup.json';a.click();
  }
};

/* ---------- boot ---------- */
(async()=>{
  applyTheme();chips();
  const n=window.SLOVOSK_MODULE_COUNT||11;
  await Promise.all(Array.from({length:n},(_,i)=>new Promise(res=>{
    const s=document.createElement('script');s.src=`../m${i+1}.js`;s.onload=s.onerror=res;document.head.append(s);
  })));
  index();render();
  if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
})();
