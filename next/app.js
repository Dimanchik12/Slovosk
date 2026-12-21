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
const def=()=>({xp:0,streak:0,day:'',done:[],mem:{},theme:'auto',free:false,gkey:'',ex:[],lx:[],exm:0,dcs:{},notes:{},mic:0,exf:{},goal:50,dxp:0,dday:'',sto:[],pause:3,lastExp:0,vs:''});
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
if(!st.exm){try{const p=JSON.parse(localStorage.getItem(OLD)||'{}');st.ex=[...new Set([...(st.ex||[]),...(p.passedExams||[])])];st.lx=[...new Set([...(st.lx||[]),...(p.passedLevelExams||[])])]}catch(e){}st.exm=1}
if(!st.gkey){try{st.gkey=JSON.parse(localStorage.getItem(OLD)||'{}').geminiKey||''}catch(e){}}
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
let S=[],L=[],W=[],WM={},FF=[],GN=[],SC=[];
function index(){
  MODS.sort((a,b)=>(a.order||0)-(b.order||0));
  S=[];L=[];W=[];WM={};FF=[];GN=[];SC=[];
  MODS.forEach(m=>{const r=m.reference||{};FF.push(...(r.falseFriends||[]));GN.push(...(r.grammar||[]));SC.push(...(r.aiScenarios||[]))});
  MODS.forEach(m=>(m.sections||[]).forEach(sec=>{
    S.push(sec);
    (sec.lessons||[]).forEach(l=>{l.sec=sec;L.push(l);(l.words||[]).forEach(w=>{if(!WM[w.id]){WM[w.id]=w;W.push(w)}})});
  }));
}
const unlocked=i=>{
  if(st.free||i===0)return true;
  const p=L[i-1],c=L[i];
  if(!st.done.includes(p.id))return false;
  if(p.sec!==c.sec){
    if(!st.ex.includes(p.sec.id))return false;
    if(p.sec.level!==c.sec.level&&LEX.some(x=>x.level===p.sec.level)&&!st.lx.includes('lvl_'+p.sec.level))return false;
  }
  return true;
};

/* ---------- speech ---------- */
function speak(t){
  try{
    const s=speechSynthesis;s.cancel();
    const u=new SpeechSynthesisUtterance(t),v=s.getVoices().find(x=>st.vs&&x.voiceURI===st.vs)||s.getVoices().find(x=>/^sk/i.test(x.lang));
    u.lang=v?v.lang:'sk-SK';if(v)u.voice=v;u.rate=.9;s.speak(u);
  }catch(e){}
}

/* ---------- memory model: 0 seen, 1 recognised, 2 recalled, 3 written ---------- */
function grade(w,ok,prod,rv,retry){
  if(!w||!WM[w.id])return;
  const m=st.mem[w.id]||(st.mem[w.id]={st:0,box:0,due:0,miss:0});
  if(ok){
    m.st=Math.max(m.st,prod?3:(rv?2:1));
    if(rv&&!retry&&prod){m.box=Math.min(5,m.box+1);if(m.miss>0)m.miss--}
    if(prod||rv){m.box=Math.max(1,m.box);m.due=Date.now()+INT[m.box]*DAY}
  }else{
    m.miss++;m.st=Math.min(m.st,1);m.box=Math.max(0,m.box-1);m.due=Date.now()+6e5;
  }
}
const distract=w=>{
  const f=x=>(x.uk.includes('/')?1:0)+(x.uk.includes('(')?2:0)+(x.sk.includes(' ')?4:0);
  const c=W.filter(x=>x.id!==w.id&&x.uk!==w.uk&&Math.abs(x.sk.length-w.sk.length)<=3);
  const same=c.filter(x=>f(x)===f(w));
  return shuffle(same.length>=3?same:c).slice(0,3);
};

/* ---------- lesson: every word is recognised AND written ---------- */
let run=null;
function startLesson(id){
  const l=L.find(x=>x.id===id);if(!l)return;
  const w=l.words,q=[];
  [w.slice(0,3),w.slice(3)].forEach((g,gi)=>{
    g.forEach(x=>q.push({t:'intro',w:x}));
    g.forEach((x,i)=>q.push({t:'mc',w:x,rev:(i+gi)%2===1}));
  });
  q.push({t:'mp',ws:shuffle(w).slice(0,5)});
  shuffle(w).forEach(x=>q.push({t:'type',w:x}));
  if(SR&&st.mic)shuffle(w).slice(1,2).forEach(x=>q.push({t:'sp',w:x}));
  shuffle(l.sentences||[]).slice(0,1).forEach(x=>q.push({t:'wb',s:x}));
  shuffle(w).slice(0,1).forEach(x=>q.push({t:'dict',w:x}));
  shuffle(l.sentences||[]).slice(1,2).forEach(x=>q.push({t:'dict',w:{id:'',sk:x.sk,uk:x.uk,tr:x.tr||''}}));
  (l.grammar||[]).forEach(g=>q.push({t:'gr',g}));
  shuffle(l.sentences||[]).slice(0,1).forEach(x=>{const g=cloze(x);if(g)q.push({t:'gr',g})});
  run={l,q:[...warmup(w),...q],i:0,ok:0,err:0,xp:0};
  $('#lesson').hidden=false;step();
}
function close(){$('#lesson').hidden=true;run=null;render()}
function step(){
  const r=run,e=r.q[r.i],el=$('#lesson');
  if(!e||(r.ex&&r.err>r.max))return finish();
  const w=e.w||{},pct=Math.round(r.i/r.q.length*100);
  let body='',foot='',a='';
  if(e.t==='intro'){
    speak(w.sk);
    body=`<p class="tag">Нове слово</p><div class="word">${dc(w.sk)}</div><p class="tr">[${esc(w.tr)}]</p><p class="uk">${esc(w.uk)}</p><p class="tip">${esc(w.tip)}</p>${st.notes[w.id]?`<p class="tip">✍️ ${esc(st.notes[w.id])}</p>`:''}<p class="tr" style="margin:0 0 10px">🗣 Скажи слово вголос двічі</p><div class="seg"><button id="say">🔊 Послухати</button><button id="note">✍️ Моя підказка</button></div>`;
    foot='<button class="cta" id="go">Далі</button>';
  }else if(e.t==='mc'){
    const q=e.rev?w.uk:w.sk;a=e.rev?w.sk:w.uk;
    const o=shuffle([w,...distract(w)]);
    body=`<p class="tag">${e.retry?'Ще раз':e.wu?'Розминка':'Обери переклад'}</p><div class="word">${e.rev?esc(q):dc(q)}</div><div class="opts">${o.map(x=>{const t=e.rev?x.sk:x.uk;return `<button class="opt" data-a="${esc(t)}">${e.rev?dc(t):esc(t)}</button>`}).join('')}</div>`;
  }else if(e.t==='ls'){
    a=w.sk;
    const o=shuffle(e.opts||[w.sk,...distract(w).map(x=>x.sk)]);
    body=`<p class="tag">Що ти чуєш?</p><div><button class="ghost" id="say">🔊 Слухати ще раз</button></div><div class="opts">${o.map(t=>`<button class="opt" data-a="${esc(t)}">${dc(t)}</button>`).join('')}</div>`;
  }else if(e.t==='mp'){
    body=`<p class="tag">З’єднай пари</p><div class="mp"><div>${shuffle(e.ws).map(x=>`<button class="opt" data-k="${esc(x.id)}" data-side="l">${dc(x.sk)}</button>`).join('')}</div><div>${shuffle(e.ws).map(x=>`<button class="opt" data-k="${esc(x.id)}" data-side="r">${esc(x.uk)}</button>`).join('')}</div></div>`;
  }else if(e.t==='wb'){
    const tk=e.s.sk.split(/\s+/);
    body=`<p class="tag">Збери речення</p><p class="uk">${esc(e.s.uk)}</p><div class="slot" id="slot"></div><div class="bank" id="bank">${shuffle(tk.map((t,i)=>[t,i])).map(([t,i])=>`<button class="chipw" data-i="${i}">${esc(t)}</button>`).join('')}</div>`;
    foot='<button class="cta" id="chk" disabled>Перевірити</button>';
  }else if(e.t==='sp'){
    body=`<p class="tag">Скажи вголос</p><div class="word">${dc(w.sk)}</div><p class="tr">[${esc(w.tr)}]</p><p class="uk">${esc(w.uk)}</p><div><button class="ghost" id="mic">🎤 Натисни і скажи</button></div><p class="tip" id="heard"></p>`;
    foot='<button class="ghost wide" id="skip">Пропустити</button>';
  }else if(e.t==='gr'){
    const g=e.g;a=g.answer;
    body=`<p class="tag">${e.retry?'Ще раз':'Обери слово'}</p><div class="word sm">${esc(g.before)} <span class="gap">…</span> ${esc(g.after)}</div><p class="tr">${esc(g.uk)}</p><div class="opts">${shuffle(g.options).map(o=>`<button class="opt" data-a="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  }else{
    body=`${e.t==='dict'?'<p class="tag">Напиши, що чуєш</p><div><button class="ghost" id="say">🔊 Слухати</button></div><p class="tr">&nbsp;</p>':`<p class="tag">${e.retry?'Ще раз':e.wu?'Розминка':'Напиши словацькою'}</p><div class="word">${esc(w.uk)}</div><p class="tr">${w.sk.replace(/\s/g,'').length} літер</p>`}<input id="inp" class="inp" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Твоя відповідь"><div class="dia">${'áäčďéíĺľňóôŕšťúýž'.split('').map(c=>`<button data-c="${c}">${c}</button>`).join('')}</div>`;
    foot='<button class="cta" id="chk" disabled>Перевірити</button>';
  }
  if(!foot&&(e.t==='mc'||e.t==='gr'||e.t==='ls'))foot='<button class="ghost wide" id="dk">Не знаю</button>';
  el.innerHTML=`<div class="lh"><button class="x" id="lx" aria-label="Закрити">✕</button><div class="bar"><i style="width:${pct}%"></i></div></div><div class="stage">${body}</div><div class="foot" id="foot">${foot}</div>`;
  $('#lx').onclick=close;
  const answer=(ok,msg)=>{
    if(e.w)grade(w,ok,e.t==='type'||e.t==='dict',r.rv||e.wu,e.retry);
    if(ok){r.ok++;r.xp+=e.retry?5:10}
    else{r.err++;if(!e.retry&&!r.ex)r.q.splice(Math.min(r.i+4,r.q.length),0,{...e,retry:1});if(r.ex&&e.w&&e.w.id)(r.missed=r.missed||[]).push(e.w)}
    const f=$('#foot');f.className='foot '+(ok?'ok':'bad');
    const rt=ok&&(r.rv||e.wu)&&e.w&&e.w.id&&!e.retry,mm=!ok&&e.w&&e.w.id&&(st.mem[w.id]||{}).miss>=2;
    f.innerHTML=`<p class="fb"><b>${ok?'Вірно':'Правильно:'}</b> ${msg}${!ok&&e.w&&st.notes[w.id]?`<br><small>Твоя підказка: ${esc(st.notes[w.id])}</small>`:''}</p>${mm?'<button class="ghost wide" id="nt" style="margin:0 0 10px">✍️ Моя підказка до слова</button>':''}${rt?'<p class="tr" style="margin:0 0 8px">Наскільки легко було згадати?</p><div class="seg"><button data-rt="-1">Важко</button><button data-rt="0">Добре</button><button data-rt="1">Легко</button></div>':'<button class="cta" id="nx">Далі</button>'}`;
    if(rt)f.querySelectorAll('[data-rt]').forEach(b=>b.onclick=()=>{rate(w,+b.dataset.rt);r.i++;step()});
    else $('#nx').onclick=()=>{r.i++;step()};
    if($('#nt'))$('#nt').onclick=()=>{if(noteEdit(w))$('#nt').textContent='✍️ Підказку збережено'};
    const sp=w.sk||(e.s&&e.s.sk);if(sp)speak(sp);save();
  };
  if(e.t==='intro'){
    $('#say').onclick=()=>speak(w.sk);
    $('#note').onclick=()=>{if(noteEdit(w))step()};
    $('#go').onclick=()=>{r.i++;step()};
  }else if(e.t==='mp'){
    let sel=null,left=e.ws.length,errs=0;
    el.querySelectorAll('.opt').forEach(b=>b.onclick=()=>{
      if(b.disabled)return;
      if(!sel){sel=b;b.classList.add('sel');return}
      if(sel.dataset.side===b.dataset.side){sel.classList.remove('sel');sel=b;b.classList.add('sel');return}
      if(sel.dataset.k===b.dataset.k){
        [sel,b].forEach(x=>{x.disabled=true;x.classList.remove('sel');x.classList.add('ok')});sel=null;
        if(!--left)answer(!errs,errs?'Були помилки, пройди ще раз':'Усі пари вірно');
      }else{
        errs++;[sel,b].forEach(x=>{if(WM[x.dataset.k])grade(WM[x.dataset.k],false,false,r.rv,e.retry)});
        const x=sel;x.classList.remove('sel');sel=null;
        [x,b].forEach(y=>y.classList.add('bad'));setTimeout(()=>[x,b].forEach(y=>y.classList.remove('bad')),500);
      }
    });
  }else if(e.t==='wb'){
    const tk=e.s.sk.split(/\s+/),pick=[],chk=$('#chk');
    const draw=()=>{
      $('#slot').innerHTML=pick.map(i=>`<button class="chipw on" data-i="${i}">${esc(tk[i])}</button>`).join('');
      el.querySelectorAll('#bank .chipw').forEach(b=>{b.hidden=pick.includes(+b.dataset.i)});
      chk.disabled=pick.length!==tk.length;
    };
    $('#lesson .stage').onclick=ev=>{
      const b=ev.target.closest('.chipw');if(!b||chk.disabled===undefined)return;
      const i=+b.dataset.i;
      if(b.closest('#slot'))pick.splice(pick.indexOf(i),1);else pick.push(i);
      draw();
    };
    chk.onclick=()=>{
      const ok=norm(pick.map(i=>tk[i]).join(' '))===norm(e.s.sk);
      answer(ok,`${dc(e.s.sk)}<br><small>${esc(e.s.uk)}</small>`);
    };
  }else if(e.t==='sp'){
    speak(w.sk);
    $('#skip').onclick=()=>{r.i++;step()};
    $('#mic').onclick=()=>{
      const rec=new SR();rec.lang='sk-SK';rec.maxAlternatives=3;
      $('#heard').textContent='Слухаю...';
      rec.onresult=ev=>{
        const alts=[...ev.results[0]].map(x=>x.transcript);
        const ok=alts.some(t=>flat(t)===flat(w.sk));
        answer(ok,ok?dc(w.sk):`${dc(w.sk)}<br><small>Я почув: ${esc(alts[0])}</small>`);
      };
      rec.onerror=()=>{$('#heard').textContent='Не вдалося розпізнати. Спробуй ще раз або пропусти.'};
      rec.start();
    };
  }else if(e.t==='mc'||e.t==='gr'||e.t==='ls'){
    if(e.t==='ls'){speak(w.sk);$('#say').onclick=()=>speak(w.sk)}
    $('#dk').onclick=()=>{
      el.querySelectorAll('.opt').forEach(x=>{x.disabled=true;if(x.dataset.a===a)x.classList.add('ok')});
      answer(false,e.t==='gr'?`${esc(e.g.before)} <b>${esc(e.g.answer)}</b> ${esc(e.g.after)}<br><small>${esc(e.g.explain||'')}</small>`:`${dc(w.sk)}, ${esc(w.uk)}`);
    };
    el.querySelectorAll('.opt').forEach(b=>b.onclick=()=>{
      const ok=b.dataset.a===a;
      el.querySelectorAll('.opt').forEach(x=>{x.disabled=true;if(x.dataset.a===a)x.classList.add('ok')});
      if(!ok)b.classList.add('bad');
      answer(ok,e.t==='gr'?`${esc(e.g.before)} <b>${esc(e.g.answer)}</b> ${esc(e.g.after)}<br><small>${esc(e.g.explain||'')}</small>`:`${dc(w.sk)}, ${esc(w.uk)}`);
    });
  }else{
    const inp=$('#inp'),chk=$('#chk');inp.focus();
    if(e.t==='dict'){speak(w.sk);$('#say').onclick=()=>speak(w.sk)}
    inp.oninput=()=>{chk.disabled=!inp.value.trim()};
    inp.onkeydown=ev=>{if(ev.key==='Enter'&&!chk.disabled)chk.click()};
    el.querySelectorAll('.dia button').forEach(b=>b.onclick=()=>{inp.value+=b.dataset.c;inp.focus();inp.oninput()});
    chk.onclick=()=>{
      const v=inp.value,P=x=>w.id?x:x.replace(/[.,!?;:«»„“"()]/g,''),exact=norm(P(v))===norm(P(w.sk)),loose=flat(P(v))===flat(P(w.sk));
      inp.disabled=true;if(!exact&&loose)dcMiss(P(v),P(w.sk));
      answer(exact||loose,`${dc(w.sk)} [${esc(w.tr)}]${!exact&&loose?'<br><small>Зверни увагу на діакритику</small>':''}`);
    };
  }
}
function finish(){
  const r=run;
  if(r.ex)return finishExam();
  if(!r.rv&&!st.done.includes(r.l.id))st.done.push(r.l.id);
  gain(r.xp);bump();save();
  const acc=Math.round(r.ok/Math.max(1,r.ok+r.err)*100);
  $('#lesson').innerHTML=`<div class="stage center"><div class="word">${r.rv?'Повторення завершено':'Урок пройдено'}</div><p class="uk">+${r.xp} XP, точність ${acc}%</p><p class="tip">${r.rv?'Слова, які вдалося згадати, повернуться через довший час. Помилки повторяться вже за 10 хвилин.':'Слова, які ти вже вмієш написати, повернуться на повторення завтра.'}</p></div><div class="foot">${r.more&&dueCount()?`<button class="ghost wide" id="more" style="margin:0 0 10px">Ще повтор: ${Math.min(dueCount(),15)} слів</button>`:''}<button class="cta" id="fin">До курсу</button></div>`;
  $('#fin').onclick=close;
  const mo=$('#more');if(mo)mo.onclick=()=>startReview();
}

/* ---------- review session ---------- */
function startReview(weak){
  const n=Date.now();
  const ws=Object.entries(st.mem).filter(([id,m])=>(weak?m.miss>0:m.due&&m.due<=n)&&WM[id]).sort((a,b)=>weak?b[1].miss-a[1].miss:a[1].due-b[1].due).slice(0,15).map(([id])=>WM[id]);
  if(!ws.length)return;
  run={rv:1,more:1,q:shuffle(ws.map(w=>st.mem[w.id].st>=2?{t:'type',w}:{t:'mc',w,rev:true})),i:0,ok:0,err:0,xp:0};
  $('#lesson').hidden=false;step();
}

/* ---------- headphones mode ---------- */
const ORD=[['sk_uk','SK → UK'],['uk_sk','UK → SK'],['uk_sk2','UK → SK ×2']];
const POOL=[['all','Усі'],['due','На повтор'],['hard','Складні'],['sent','Речення']];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let au=null;
function pool(p){
  if(p==='sent')return L.filter(l=>st.done.includes(l.id)).flatMap(l=>l.sentences||[]);
  const n=Date.now();
  return Object.entries(st.mem).filter(([id,m])=>WM[id]&&(p==='all'||(p==='due'?m.due&&m.due<=n:m.miss>=2))).map(([id])=>WM[id]);
}
function say(l,t,rate){
  return new Promise(res=>{
    try{
      const s=speechSynthesis,v=(l==='sk'&&st.vs&&s.getVoices().find(x=>x.voiceURI===st.vs))||s.getVoices().find(x=>x.lang.toLowerCase().startsWith(l));
      if(!v&&l==='uk')return void setTimeout(res,1500);
      const u=new SpeechSynthesisUtterance(t.replace(/\s*\/\s*/g,', '));
      u.lang=v?v.lang:'sk-SK';if(v)u.voice=v;u.rate=rate;u.onend=u.onerror=()=>res();
      s.cancel();setTimeout(()=>s.speak(u),60);
      setTimeout(res,Math.max(3500,t.length*180));
    }catch(e){res()}
  });
}
function audioOpen(){
  au={pool:'all',ord:st.aord||'sk_uk',deck:[],i:0,play:true,gen:0,p:0};
  au.deck=shuffle(pool('all'));wake();
  const el=$('#lesson');el.hidden=false;
  el.innerHTML=`<div class="lh"><button class="x" id="lx" aria-label="Закрити">✕</button><b>У навушниках</b></div><div class="stage" id="aw"></div><div class="foot"><p class="tr" id="an-n"></p><div class="ctl"><button id="ap" aria-label="Назад">⏮</button><button id="ay" class="pl" aria-label="Пауза">⏸</button><button id="an" aria-label="Далі">⏭</button></div><div class="seg" id="so"></div><div class="seg" id="sp"></div></div>`;
  $('#lx').onclick=()=>{au=null;try{speechSynthesis.cancel()}catch(e){}unwake();close()};
  $('#ap').onclick=()=>aMove(-1);$('#an').onclick=()=>aMove(1);
  $('#ay').onclick=()=>{const a=au;a.play=!a.play;$('#ay').textContent=a.play?'⏸':'▶';if(a.play)aRestart();else{a.gen++;try{speechSynthesis.cancel()}catch(e){}}};
  $('#so').onclick=e=>{const b=e.target.closest('[data-o]');if(!b)return;au.ord=b.dataset.o;st.aord=au.ord;save();aRestart()};
  $('#sp').onclick=e=>{const b=e.target.closest('[data-p]');if(!b)return;au.pool=b.dataset.p;au.deck=shuffle(pool(au.pool));au.i=0;aRestart()};
  aRestart();
}
function aSegs(){
  const a=au;
  $('#so').innerHTML=ORD.map(([k,t])=>`<button data-o="${k}" class="${a.ord===k?'on':''}">${t}</button>`).join('');
  $('#sp').innerHTML=POOL.map(([k,t])=>`<button data-p="${k}" class="${a.pool===k?'on':''}">${t}</button>`).join('');
}
function aRestart(){
  const a=au;a.gen++;try{speechSynthesis.cancel()}catch(e){}
  a.p=0;aSegs();paint();if(a.play)loop();
}
function aMove(d){const a=au,n=a.deck.length;if(!n)return;a.i=(a.i+d+n)%n;aRestart()}
function paint(){
  const a=au,w=a.deck[a.i],box=$('#aw');if(!box)return;
  if(!w){box.innerHTML='<p class="uk">У цій добірці поки немає слів.</p><p class="tip">Пройди кілька уроків або обери іншу добірку.</p>';$('#an-n').textContent='';return}
  const first=a.ord==='sk_uk'?'sk':'uk',sec=first==='sk'?'uk':'sk',seen=a.p>=1;
  const sh=l=>l==='sk'?dc(w.sk):esc(w.uk);
  let hasUk=true;try{hasUk=speechSynthesis.getVoices().some(v=>/^uk/i.test(v.lang))}catch(e){}
  box.innerHTML=`<p class="tag">${first==='sk'?'Слово':'Підказка'}</p><div class="word">${sh(first)}</div>${first==='sk'||seen?`<p class="tr">[${esc(w.tr)}]</p>`:''}<p class="uk">${seen?sh(sec):'…'}</p>${first==='uk'&&!hasUk?'<p class="tip">Українського голосу на пристрої немає, підказку видно лише на екрані.</p>':''}`;
  $('#an-n').textContent=`${a.i+1} з ${a.deck.length}`;
}
async function loop(){
  const a=au,g=++a.gen,stale=()=>au!==a||a.gen!==g||!a.play;
  if(!a.deck.length)return;
  while(!stale()){
    const w=a.deck[a.i],o=a.ord;
    const seq=o==='sk_uk'?[['sk',w.sk,.85],['uk',w.uk,1]]:o==='uk_sk'?[['uk',w.uk,1],['sk',w.sk,.85]]:[['uk',w.uk,1],['sk',w.sk,.85],['sk',w.sk,.6]];
    for(let p=0;p<seq.length;p++){
      a.p=p;paint();
      await say(seq[p][0],seq[p][1],seq[p][2]);if(stale())return;
      await sleep(p===0?st.pause*1000:900);if(stale())return;
    }
    a.i=(a.i+1)%a.deck.length;a.p=0;
  }
}

/* ---------- tabs ---------- */
let tab='course';
const dueCount=()=>Object.values(st.mem).filter(x=>x.due&&x.due<=Date.now()).length;
function chips(){
  $('#c-streak').textContent='🔥 '+st.streak;$('#c-xp').textContent='⚡ '+st.xp;
  const n=dueCount();$('#nav [data-t=review]').innerHTML='Практика'+(n?` <b class="bd">${n>99?'99+':n}</b>`:'');
}
function course(){
  const due=dueCount(),ni=L.findIndex(l=>!st.done.includes(l.id)),nl=L[ni];
  let h=nl&&!unlocked(ni)?blockHero(ni):nl?`<div class="hero"><p class="tag">Наступний урок ${esc(nl.code||'')}</p><h1>${esc(nl.title)}</h1><p>${esc(nl.desc||'')}</p>${goalBar()}${due>20?`<p class="note" style="margin:10px 0 0">Накопичилось ${due} слів на повтор. Спершу краще повторити їх.</p><button class="cta" data-rev="1">Повторити 15 слів</button><button class="cta alt" data-l="${esc(nl.id)}">Почати урок</button>`:`<button class="cta" data-l="${esc(nl.id)}">Почати урок</button>${due?`<button class="cta alt" data-rev="1">Повторити ${Math.min(due,15)} слів</button>`:''}`}</div>`:'<div class="hero"><h1>Курс пройдено</h1></div>';
  h+=S.map(sec=>{
    const ls=sec.lessons||[],d=ls.filter(l=>st.done.includes(l.id)).length;
    const open=nl&&ls.includes(nl)?' open':'';
    return `<details${open}><summary><span>${esc(sec.title)}</span><small>${esc(sec.level||'')}, ${d}/${ls.length}</small></summary><div class="list">${ls.map(l=>{
      const i=L.indexOf(l),dn=st.done.includes(l.id),u=unlocked(i);
      return `<button class="row" data-l="${esc(l.id)}"${u?'':' disabled'}><span class="ic${dn?' done':''}">${dn?'✓':esc(l.icon||'•')}</span><span class="tx"><b>${esc(l.title)}</b><small>${esc(l.desc||'')}</small></span><span>${u?'›':'🔒'}</span></button>`;
    }).join('')}${sec.story?`<button class="row" data-st="${esc(sec.story.id)}"><span class="ic${st.sto.includes(sec.story.id)?' done':''}">${st.sto.includes(sec.story.id)?'✓':esc(sec.story.icon||'💬')}</span><span class="tx"><b>${esc(sec.story.title)}</b><small>${esc(sec.story.desc||'Діалог')}</small></span><span>›</span></button>`:''}${examRow(sec)}</div></details>`;
  }).join('');
  return (st.done.length>3&&Date.now()-st.lastExp>7*DAY?'<div class="card"><p class="tip" style="margin:0">Давно не було копії прогресу. Збережи її в налаштуваннях ⚙️.</p></div>':'')+h;
}
function review(){
  const c=[0,0,0,0],due=dueCount();
  Object.values(st.mem).forEach(x=>c[x.st||0]++);
  const lk=Object.entries(st.mem).filter(([id,m])=>m.miss>=3&&WM[id]).sort((a,b)=>b[1].miss-a[1].miss).slice(0,8);
  return `<div class="card"><h2>Повторення</h2><p class="big">${due}</p><p>слів чекають на повтор</p><button class="cta" data-rev="1"${due?'':' disabled'}>Почати повторення</button><button class="ghost wide" data-au="1">🎧 У навушниках</button><button class="ghost wide" data-ch="1">💬 Розмова зі словаком</button><button class="ghost wide" data-ff="1">🪤 Хибні друзі</button>${Object.values(st.mem).some(x=>x.miss>0)?'<button class="ghost wide" data-wk="1">🎯 Слабкі слова</button>':''}${mpairs().length>=3?'<button class="ghost wide" data-mp="1">👂 Схожі звуки</button>':''}</div>${lexCard()}${dcCard()}<div class="card"><h2>Рівні знання слів</h2><div class="stg">${['Бачив','Впізнаю','Згадую','Пишу'].map((t,i)=>`<div><b>${c[i]}</b><small>${t}</small></div>`).join('')}</div></div>`+(lk.length?`<div class="card"><h2>Складні слова</h2>${lk.map(([id,m])=>`<p class="lk"><b>${dc(WM[id].sk)}</b> ${esc(WM[id].uk)} <small>помилок: ${m.miss}</small></p>`).join('')}<p class="tip">Їх можна послухати окремо: «У навушниках», добірка «Складні».</p></div>`:'');
}
function settings(){
  return `<div class="card"><h2>Тема</h2><div class="seg">${[['auto','Авто'],['light','Світла'],['dark','Темна']].map(([k,t])=>`<button data-th="${k}" class="${st.theme===k?'on':''}">${t}</button>`).join('')}</div></div><div class="card"><h2>Доступ до уроків</h2><div class="seg"><button data-free="0" class="${st.free?'':'on'}">По порядку</button><button data-free="1" class="${st.free?'on':''}">Усі відкриті</button></div></div><div class="card"><h2>ШІ-розмова (Gemini)</h2><input id="gk" type="password" class="inp" placeholder="AIzaSy..." value="${esc(st.gkey||'')}" autocomplete="off"><div class="seg" style="margin-top:10px"><button data-gsave="1">Зберегти</button><button data-gclear="1">Видалити</button></div><p class="tip">Безкоштовний ключ береться в Google AI Studio. Він зберігається лише на цьому пристрої.</p></div>${prefCard()}${editCard()}<div class="card"><h2>Прогрес і копії</h2><p class="tip">Нова й стара версії зберігають прогрес окремо. Тут його можна об’єднати або зберегти копію.</p>${localStorage.getItem(OLD)?'<button class="ghost wide" data-sync="1">Підтягнути прогрес зі старої версії</button>':''}<button class="ghost wide" data-export="1">Зберегти файл копії</button><label class="ghost wide fl">Завантажити файл копії<input type="file" accept="application/json" id="imp" hidden></label>${location.pathname.includes('/next/')?'<a class="ghost wide fl" href="../">Відкрити стару версію</a>':''}</div>`;
}
function render(){
  chips();
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.t===tab));
  const v=$('#view');
  if(!L.length){v.innerHTML='<div class="card"><h2>Модулі курсу не знайдено</h2><p>Файли m1.js, m2.js... мають лежати поруч із папкою або файлом застосунку.</p></div>';return}
  v.innerHTML=tab==='course'?course():tab==='review'?review():tab==='ref'?ref():settings();
}
$('#nav').onclick=e=>{const b=e.target.closest('[data-t]');if(b){tab=b.dataset.t;render();scrollTo(0,0)}};
$('#view').onclick=e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.dataset.l)return startLesson(t.dataset.l);
  if(t.dataset.st)return storyOpen(t.dataset.st);
  if(t.dataset.ch)return chatOpen();
  if(t.dataset.ex)return examSection(t.dataset.ex);
  if(t.dataset.lx)return examLevel(t.dataset.lx);
  if(t.dataset.ff)return startFF();
  if(t.dataset.wk)return startReview(true);
  if(t.dataset.mp)return startMP();
  if(t.dataset.rev)return startReview();
  if(t.dataset.au)return audioOpen();
  if(t.dataset.th){st.theme=t.dataset.th;applyTheme();save();render()}
  else if(t.dataset.free){st.free=t.dataset.free==='1';save();render()}
  else if(t.dataset.gsave){st.gkey=$('#gk').value.trim();save();t.textContent='Збережено ✓'}
  else if(t.dataset.gclear){st.gkey='';save();render()}
  else if(t.dataset.pwa){if(deferred){deferred.prompt();deferred=null;t.hidden=true}}
  else if(t.dataset.epm){editMark(+$('#ep').value);save();render()}
  else if(t.dataset.epr){if(confirm('Скинути всі пройдені уроки й екзамени? Слова для повторення збережуться.')){st.done=[];st.ex=[];st.lx=[];st.sto=[];save();render()}}
  else if(t.dataset.sync){syncOld();t.textContent='Об’єднано ✓'}
  else if(t.dataset.export){st.lastExp=Date.now();save();
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(st)],{type:'application/json'}));
    a.download='slovosk-backup.json';a.click();
  }
};

/* ---------- stories & reference ---------- */
function storyOpen(id){
  const sec=S.find(x=>x.story&&x.story.id===id);if(!sec)return;
  const sy=sec.story,el=$('#lesson');el.hidden=false;
  if(!st.sto.includes(id)){st.sto.push(id);gain(15);save()}
  el.innerHTML=`<div class="lh"><button class="x" id="lx" aria-label="Закрити">✕</button><b>${esc(sy.title)}</b></div><div class="stage top">${sy.lines.map((l,i)=>`<div class="bub ${l.side==='r'?'r':'l'}"><small>${esc(l.speaker)}</small><p>${dc(l.sk)}</p><p class="tr" hidden>${esc(l.uk)}</p><button class="ghost sm" data-s="${i}" aria-label="Послухати">🔊</button></div>`).join('')}<p class="tip">Торкнись репліки, щоб побачити переклад.</p></div>`;
  $('#lx').onclick=close;
  $('#lesson .stage').onclick=e=>{
    const b=e.target.closest('.bub');if(!b)return;
    const sb=e.target.closest('[data-s]');
    if(sb)return speak(sy.lines[+sb.dataset.s].sk);
    const t=b.querySelector('.tr');t.hidden=!t.hidden;
  };
}
function ref(){
  return `<div class="card"><h2>Пошук слів</h2><input id="q" class="inp" placeholder="Слово словацькою чи українською" autocomplete="off"><div id="qr"></div></div><details><summary><span>Хибні друзі</span><small>${FF.length}</small></summary><div class="card">${FF.map(f=>`<p class="lk"><b>${dc(f.sk)}</b>, ${esc(f.uk)}<br><small>${esc(f.trap)}</small></p>`).join('')}</div></details>${GN.map(g=>`<details><summary><span>${esc(g.title)}</span></summary><div class="card gn">${esc(g.body)}</div></details>`).join('')}`;
}
$('#view').oninput=e=>{
  if(e.target.id!=='q')return;
  const v=flat(e.target.value),r=$('#qr');
  r.innerHTML=v.length<2?'':(W.filter(w=>flat(w.sk).includes(v)||flat(w.uk).includes(v)).slice(0,30).map(w=>`<p class="lk"><b>${dc(w.sk)}</b> [${esc(w.tr)}]<br>${esc(w.uk)}</p>`).join('')||'<p class="tip">Нічого не знайдено</p>');
};

/* ---------- conversation with a Slovak speaker (Gemini) ---------- */
let ch=null;
function chatOpen(){
  const el=$('#lesson');el.hidden=false;
  el.innerHTML=`<div class="lh"><button class="x" id="lx" aria-label="Закрити">✕</button><b>Розмова</b></div><div class="stage top"><div class="list">${SC.map((x,i)=>`<button class="row" data-c="${i}"><span class="tx"><b>${esc(x.name)}</b></span><span>›</span></button>`).join('')}</div><p class="tip" style="margin-top:14px">${st.gkey?'Gemini підключено, відповіді вільні.':'Ключа Gemini ще немає: додай його в налаштуваннях (⚙️), щоб співрозмовник відповідав.'}</p></div>`;
  $('#lx').onclick=close;
  $('#lesson .stage').onclick=e=>{const b=e.target.closest('[data-c]');if(b)chatStart(+b.dataset.c)};
}
function chatStart(i){
  const sc=SC[i];if(!sc)return;
  ch={sc,msgs:[{role:'bot',sk:sc.first_sk,uk:sc.first_uk,tip:sc.hint}],busy:false};
  chatDraw();
}
function chatDraw(){
  const el=$('#lesson');
  el.innerHTML=`<div class="lh"><button class="x" id="lx" aria-label="Закрити">✕</button><b>${esc(ch.sc.name)}</b></div><div class="stage top" id="cm">${ch.msgs.map((m,i)=>m.role==='user'?`<div class="bub r"><p>${esc(m.text)}</p></div>`:`<div class="bub l"><p>${dc(m.sk)}</p><p class="tr" hidden>${esc(m.uk||'')}</p>${m.tip?`<p class="tip">💡 ${esc(m.tip)}</p>`:''}<button class="ghost sm" data-s="${i}" aria-label="Послухати">🔊</button></div>`).join('')}${ch.busy?'<div class="bub l"><p>…</p></div>':''}<p class="tip">Торкнись відповіді, щоб побачити переклад.</p></div><div class="foot cin"><input id="ci" class="inp" placeholder="Напиши словацькою" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="cta" id="cs">Надіслати</button></div>`;
  $('#lx').onclick=close;
  const m=$('#cm');m.scrollTop=m.scrollHeight;
  m.onclick=e=>{
    const b=e.target.closest('.bub.l');if(!b)return;
    const sb=e.target.closest('[data-s]');
    if(sb)return speak(ch.msgs[+sb.dataset.s].sk);
    const t=b.querySelector('.tr');if(t)t.hidden=!t.hidden;
  };
  const inp=$('#ci');
  inp.onkeydown=e=>{if(e.key==='Enter')chatSend()};
  $('#cs').onclick=chatSend;
  if(!ch.busy)inp.focus();
}
async function chatSend(){
  const t=$('#ci').value.trim();if(!t||ch.busy)return;
  ch.msgs.push({role:'user',text:t});
  if(!st.gkey){
    ch.msgs.push({role:'bot',sk:'Pridaj kľúč Gemini v nastaveniach.',uk:'Додай ключ Gemini в налаштуваннях (⚙️), щоб я міг відповідати.',tip:ch.sc.hint});
    return chatDraw();
  }
  ch.busy=true;chatDraw();
  try{ch.msgs.push({role:'bot',...await gemini(ch.sc,ch.msgs.slice(0,-1),t)})}
  catch(e){ch.msgs.push({role:'bot',sk:'Chyba spojenia.',uk:String(e.message||e),tip:'Перевір ключ у налаштуваннях і мережу.'})}
  ch.busy=false;chatDraw();
}
async function gemini(sc,hist,txt){
  let h=hist.slice(-8);
  if(h[0]&&h[0].role!=='user')h=h.length===hist.length?[{role:'user',text:'Почни розмову.'},...h]:h.slice(1);
  const contents=h.map(m=>({role:m.role==='user'?'user':'model',parts:[{text:m.role==='user'?m.text:JSON.stringify({sk:m.sk,uk:m.uk,tip:m.tip||''})}]}));
  contents.push({role:'user',parts:[{text:txt}]});
  let err='';
  for(const model of ['gemini-2.5-flash','gemini-2.0-flash']){
    try{
      const gc={temperature:.7,maxOutputTokens:600,responseMimeType:'application/json'};
      if(model.includes('2.5'))gc.thinkingConfig={thinkingBudget:0};
      const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
        method:'POST',
        headers:{'Content-Type':'application/json','x-goog-api-key':st.gkey.trim()},
        body:JSON.stringify({systemInstruction:{parts:[{text:sc.system}]},contents,generationConfig:gc})
      });
      const d=await res.json();
      if(!res.ok){err=(d.error&&d.error.message)||('HTTP '+res.status);continue}
      const raw=((d.candidates||[])[0]?.content?.parts||[]).map(x=>x.text||'').join('');
      const clean=raw.replace(/^```json\s*/i,'').replace(/```$/,'').trim();
      try{const o=JSON.parse(clean);return {sk:o.sk||raw,uk:o.uk||'',tip:o.tip||''}}
      catch(e){return {sk:raw,uk:'',tip:''}}
    }catch(e){err=e.message||'Помилка мережі'}
  }
  throw new Error(err||'Не вдалося з’єднатися з Gemini');
}

/* ---------- exams, cloze, false friends, diacritics ---------- */
const LEX=[
  {id:'lvl_A0',level:'A0',icon:'🥉',title:'Екзамен рівня A0',q:24,max:2,xp:80},
  {id:'lvl_A1',level:'A1',icon:'🥈',title:'Екзамен рівня A1',q:40,max:3,xp:120},
  {id:'lvl_A2',level:'A2',icon:'🥇',title:'Екзамен рівня A2',q:50,max:4,xp:150},
  {id:'lvl_FINAL',level:'ALL',icon:'🏆',title:'Фінальний екзамен курсу',q:60,max:5,xp:250}
];
let TK=null;
function examRow(sec){
  const pass=st.ex.includes(sec.id),open=st.free||(sec.lessons||[]).every(l=>st.done.includes(l.id));
  return `<button class="row" data-ex="${esc(sec.id)}"${open?'':' disabled'}><span class="ic${pass?' done':''}">${pass?'✓':'🎓'}</span><span class="tx"><b>Екзамен розділу</b><small>${pass?'Складено':'12 питань, допустимо 2 помилки'}</small></span><span>${open?'›':'🔒'}</span></button>`;
}
function blockHero(ni){
  const ps=L[ni-1].sec,lx=st.ex.includes(ps.id)?LEX.find(x=>x.level===ps.level):null;
  return `<div class="hero"><p class="tag">Щоб піти далі</p><h1>${lx?esc(lx.title):'Екзамен розділу'}</h1><p>${esc(lx?lx.q+' питань, допустимо помилок: '+lx.max:ps.title)}</p><button class="cta" ${lx?`data-lx="${lx.id}"`:`data-ex="${esc(ps.id)}"`}>Скласти екзамен</button></div>`;
}
function examQ(words,gr,n){
  const q=[],ws=shuffle(words);
  const nd=Math.round(n*.12),nt=Math.round(n*.25),ng=Math.min(gr.length,Math.round(n*.15));
  shuffle(gr).slice(0,ng).forEach(g=>q.push({t:'gr',g}));
  let k=0;
  for(let i=0;i<nd&&ws[k];i++)q.push({t:'dict',w:ws[k++]});
  for(let i=0;i<nt&&ws[k];i++)q.push({t:'type',w:ws[k++]});
  while(q.length<n&&ws[k]){q.push({t:'mc',w:ws[k],rev:k%2===0});k++}
  return shuffle(q);
}
function startExam(o){
  const q=examQ(o.words,o.gr,o.n);if(!q.length)return;
  run={ex:1,kind:o.kind,id:o.id,max:o.max,bonus:o.bonus,q,i:0,ok:0,err:0,xp:0};
  $('#lesson').hidden=false;step();
}
function examSection(id){
  const sec=S.find(x=>x.id===id);if(!sec)return;
  startExam({kind:'sec',id,words:sec.lessons.flatMap(l=>l.words),gr:sec.lessons.flatMap(l=>l.grammar||[]),n:12,max:2,bonus:40});
}
function examLevel(id){
  const c=LEX.find(x=>x.id===id);if(!c)return;
  const ss=S.filter(x=>c.level==='ALL'||x.level===c.level);
  startExam({kind:'lvl',id,words:ss.flatMap(x=>x.lessons.flatMap(l=>l.words)),gr:ss.flatMap(x=>x.lessons.flatMap(l=>l.grammar||[])),n:c.q,max:c.max,bonus:c.xp});
}
function finishExam(){
  const r=run,ok=r.err<=r.max,k=r.kind==='lvl'?'lx':'ex';
  if(!st.exf)st.exf={};
  let soft=false;
  if(ok){st.exf[r.id]=0;if(!st[k].includes(r.id))st[k].push(r.id);gain(r.bonus);bump()}
  else{st.exf[r.id]=(st.exf[r.id]||0)+1;if(st.exf[r.id]>=2){soft=true;if(!st[k].includes(r.id))st[k].push(r.id)}}
  save();
  const miss=[...new Map((r.missed||[]).map(w=>[w.sk,w])).values()].slice(0,8);
  $('#lesson').innerHTML=`<div class="stage center"><div class="word">${ok?'Екзамен складено':'Ще не вийшло'}</div><p class="uk">Помилок: ${r.err}, допустимо: ${r.max}</p><p class="tip">${ok?`+${r.bonus} XP. Далі відкрито.`:soft?'Це вже друга спроба, тож далі відкрито. Слова нижче потраплять у «Слабкі слова», повтори їх.':'Нічого страшного. Подивись слова нижче, повтори їх і спробуй ще раз.'}</p>${!ok&&miss.length?`<div style="text-align:left;width:100%">${miss.map(w=>`<p class="lk"><b>${dc(w.sk)}</b> ${esc(w.uk)}</p>`).join('')}</div>`:''}</div><div class="foot"><button class="cta" id="fin">До курсу</button></div>`;
  $('#fin').onclick=close;
}
function lexCard(){
  const rows=LEX.map(x=>{
    const pass=st.lx.includes(x.id);
    const left=S.filter(s=>(x.level==='ALL'||s.level===x.level)&&!st.ex.includes(s.id)).length+(x.level==='ALL'?LEX.filter(y=>y.level!=='ALL'&&!st.lx.includes(y.id)).length:0);
    const lock=!pass&&left&&!st.free;
    return `<button class="row" data-lx="${x.id}"${lock?' disabled':''}><span class="ic${pass?' done':''}">${pass?'✓':x.icon}</span><span class="tx"><b>${esc(x.title)}</b><small>${x.q} питань, допустимо помилок: ${x.max}${lock?', залишилось кроків: '+left:''}</small></span><span>${pass?'':lock?'🔒':'›'}</span></button>`;
  }).join('');
  return `<div class="card"><h2>Екзамени рівнів</h2><div class="list">${rows}</div></div>`;
}
function dcMiss(v,sk){
  const a=[...norm(v)],b=[...norm(sk)];
  if(!st.dcs)st.dcs={};
  a.forEach((c,i)=>{if(b[i]&&c!==b[i]&&flat(c)===flat(b[i]))st.dcs[b[i]]=(st.dcs[b[i]]||0)+1});
}
function dcCard(){
  const d=Object.entries(st.dcs||{}).sort((a,b)=>b[1]-a[1]).slice(0,6);
  if(!d.length)return '';
  return `<div class="card"><h2>Діакритика: де помиляєшся</h2><div class="stg" style="grid-template-columns:repeat(${d.length},1fr)">${d.map(([c,n])=>`<div><b class="dcb">${esc(c)}</b><small>${n}×</small></div>`).join('')}</div></div>`;
}
function cloze(sn){
  const P=/^([^\p{L}]*)(.*?)([^\p{L}]*)$/u;
  TK=TK||[...new Set(L.flatMap(l=>(l.sentences||[]).flatMap(x=>x.sk.split(/\s+/).map(t=>t.replace(P,'$2')))))].filter(t=>t.length>=4&&t===t.toLowerCase());
  const toks=sn.sk.split(/\s+/);
  const c=toks.map((t,i)=>[t.match(P),i]).filter(([m,i])=>i>0&&m&&m[2].length>=4&&m[2]===m[2].toLowerCase());
  if(!c.length)return null;
  const [m,i]=c[Math.random()*c.length|0],ans=m[2];
  const o=shuffle(TK.filter(t=>t!==ans&&Math.abs(t.length-ans.length)<=2)).slice(0,3);
  if(o.length<3)return null;
  return {before:[...toks.slice(0,i),m[1]].join(' ').trim(),after:(m[3]+' '+toks.slice(i+1).join(' ')).trim(),uk:sn.uk,options:[ans,...o],answer:ans,explain:sn.sk};
}
function startFF(){
  if(FF.length<4)return;
  const q=shuffle(FF).slice(0,10).map(f=>({t:'gr',g:{before:`«${f.sk}» це`,after:'?',uk:'',options:[f.uk,...shuffle(FF.filter(x=>x.uk!==f.uk)).slice(0,3).map(x=>x.uk)],answer:f.uk,explain:f.trap}}));
  run={rv:1,q,i:0,ok:0,err:0,xp:0};$('#lesson').hidden=false;step();
}

const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let MP=null;
function mpairs(){
  if(MP)return MP;
  const g={};W.forEach(w=>{const k=flat(w.sk);(g[k]=g[k]||[]).push(w)});
  return MP=Object.values(g).filter(a=>new Set(a.map(x=>x.sk)).size>=2);
}
function startMP(){
  const q=shuffle(mpairs()).slice(0,10).map(a=>{const [x,y]=shuffle(a);return {t:'ls',w:x,opts:[x.sk,y.sk]}});
  if(!q.length)return;
  run={rv:1,q,i:0,ok:0,err:0,xp:0};$('#lesson').hidden=false;step();
}

function syncOld(){
  let p;try{p=JSON.parse(localStorage.getItem(OLD)||'')}catch(e){return}
  const un=(a,b)=>[...new Set([...(a||[]),...(b||[])])];
  st.done=un(st.done,p.completedLessons);st.sto=un(st.sto,p.completedStories);st.ex=un(st.ex,p.passedExams);st.lx=un(st.lx,p.passedLevelExams);
  st.xp=Math.max(st.xp,p.xp||0);st.streak=Math.max(st.streak,p.streak||0);
  Object.entries(p.srs||{}).forEach(([id,x])=>{if(!st.mem[id])st.mem[id]={st:2,box:x.box||0,due:x.nextReview||0,miss:0}});
  if(!st.gkey)st.gkey=p.geminiKey||'';
  save();
}
$('#view').onchange=e=>{
  const id=e.target.id;
  if(id==='vs'||id==='goal'||id==='pause'||id==='mic'){const v=e.target.value;if(id==='vs')st.vs=v;else st[id]=+v;save();return}
  if(id!=='imp'||!e.target.files[0])return;
  const fr=new FileReader();
  fr.onload=()=>{
    try{
      const o=JSON.parse(fr.result);
      if(!o||typeof o!=='object'||!Array.isArray(o.done))throw 0;
      if(confirm('Замінити поточний прогрес даними з файлу?')){st={...def(),...o};save();applyTheme();render()}
    }catch(x){alert('Це не схоже на файл копії SlovoSK')}
  };
  fr.readAsText(e.target.files[0]);
};

/* ---------- goals, settings, wake lock ---------- */
let wl=null,deferred=null;
async function wake(){try{if('wakeLock' in navigator)wl=await navigator.wakeLock.request('screen')}catch(e){}}
function unwake(){try{if(wl)wl.release()}catch(e){}wl=null}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;if(tab==='settings')render()});
try{speechSynthesis.onvoiceschanged=()=>{if(tab==='settings'&&$('#lesson').hidden)render()}}catch(e){}
function dayRoll(){if(st.dday!==today()){st.dday=today();st.dxp=0}}
function gain(n){dayRoll();st.xp+=n;st.dxp+=n}
function goalBar(){
  dayRoll();
  const p=Math.min(100,Math.round(st.dxp/st.goal*100));
  return `<div class="goal"><i style="width:${p}%"></i></div><p class="note" style="margin:6px 0 0">Сьогодні ${st.dxp} з ${st.goal} XP${st.dxp>=st.goal?' ✓':''}</p><p class="note" style="margin:4px 0 0">План дня: повторення, один урок, 5 хв у навушниках</p>`;
}
function prefCard(){
  let vs=[];try{vs=speechSynthesis.getVoices().filter(v=>/^sk/i.test(v.lang))}catch(e){}
  const opt=(a,v,t)=>`<option value="${esc(v)}"${String(a)===String(v)?' selected':''}>${t}</option>`;
  return `<div class="card"><h2>Навчання й озвучка</h2><p class="tip">Денна ціль</p><select id="goal" class="inp">${[30,50,80,120].map(x=>opt(st.goal,x,x+' XP на день')).join('')}</select><p class="tip" style="margin-top:12px">Пауза для згадування в навушниках</p><select id="pause" class="inp">${[2,3,5,7].map(x=>opt(st.pause,x,x+' с')).join('')}</select><p class="tip" style="margin-top:12px">Вправа з мікрофоном</p><select id="mic" class="inp">${opt(st.mic,0,'Вимкнено')}${opt(st.mic,1,'Увімкнено')}</select><p class="tip" style="margin-top:12px">Голос словацької</p><select id="vs" class="inp"><option value="">Авто</option>${vs.map(v=>opt(st.vs,v.voiceURI,esc(v.name))).join('')}</select>${vs.length?'':'<p class="tip">Словацьких голосів на пристрої не знайдено. Додай голос у налаштуваннях Android (Синтез мовлення).</p>'}${deferred?'<button class="ghost wide" data-pwa="1">📲 Встановити на телефон</button>':''}<p class="tip" style="margin-top:12px">Підключено модулів: ${MODS.length}</p></div>`;
}
function editCard(){
  return `<div class="card"><h2>Редагувати прогрес</h2><p class="tip">Познач пройденими всі уроки до вибраного, разом з екзаменами попередніх розділів.</p><select id="ep" class="inp">${L.map((l,i)=>`<option value="${i}">${esc(l.code||i+1)} ${esc(l.title)}</option>`).join('')}</select><div class="seg" style="margin-top:10px"><button data-epm="1">Позначити до цього</button><button data-epr="1">Скинути уроки</button></div></div>`;
}
function editMark(i){
  L.forEach((l,j)=>{if(j<=i&&!st.done.includes(l.id))st.done.push(l.id)});
  S.forEach(sec=>{const ls=sec.lessons||[];if(ls.length&&ls.every(l=>st.done.includes(l.id))&&L.indexOf(ls[ls.length-1])<i&&!st.ex.includes(sec.id))st.ex.push(sec.id)});
  LEX.forEach(x=>{if(x.level==='ALL')return;const ss=S.filter(z=>z.level===x.level);if(ss.length&&ss.every(z=>st.ex.includes(z.id))&&!st.lx.includes(x.id))st.lx.push(x.id)});
}

function warmup(w){
  const n=Date.now(),inL=new Set(w.map(x=>x.id));
  return Object.entries(st.mem).filter(([id,m])=>m.due&&m.due<=n&&WM[id]&&!inL.has(id)).sort((a,b)=>a[1].due-b[1].due).slice(0,3)
    .map(([id])=>({t:st.mem[id].st>=2?'type':'mc',w:WM[id],rev:true,wu:1}));
}
function rate(w,d){
  const m=st.mem[w.id];
  if(m&&d){m.box=Math.max(1,Math.min(5,m.box+d));m.due=Date.now()+INT[m.box]*DAY}
  save();
}
function noteEdit(w){
  const t=prompt('Твоя асоціація до «'+w.sk+'» (образ, смішна фраза, схоже слово):',st.notes[w.id]||'');
  if(t===null)return false;
  if(t.trim())st.notes[w.id]=t.trim();else delete st.notes[w.id];
  save();return true;
}

/* ---------- boot ---------- */
(async()=>{
  applyTheme();chips();
  const n=window.SLOVOSK_MODULE_COUNT||11;
  const lm=i=>new Promise(res=>{const sc=document.createElement('script');sc.src=`../m${i}.js`;sc.onload=()=>res(1);sc.onerror=()=>res(0);document.head.append(sc)});
  await Promise.all(Array.from({length:n},(_,i)=>lm(i+1)));
  for(let k=n+1;await lm(k);k++);
  index();render();
  if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
})();
