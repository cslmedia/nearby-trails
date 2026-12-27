// 步道紀錄：登入後記下去過的日期、文字、照片和影片
{
const CFG=window.TRAILCFG||{},trial=new URLSearchParams(location.search).has('trial'),on=trial||!!(CFG.url&&CFG.key);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';'),$=i=>document.getElementById(i);
const MB=1048576,MAXF=50*MB,MAXN=12,PN={google:'Google',facebook:'Facebook'},AK='trailauth',LK='traillog';
let A,B=null,me=null,V=[],busy=0,edit=null,sect=null,state='',opened=0; // V：自己的紀錄，新的在前
const day=s=>s.replace(/^(\d+)-0?(\d+)-0?(\d+)$/,'$1/$2/$3'),today=()=>{const d=new Date;return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
const uid=()=>crypto.randomUUID(),js=f=>new Promise((ok,no)=>{const e=document.createElement('script');e.src=f;e.onload=ok;e.onerror=()=>{e.remove();no(Error('load'))};document.body.append(e)});
const must=r=>{if(r.error)throw r.error;return r.data};

// ---- 存放處一：Supabase ----
const remote=async()=>{
  if(!window.supabase)await js('supabase.js');
  const c=supabase.createClient(CFG.url,CFG.key,{auth:{flowType:'pkce',storageKey:AK,detectSessionInUrl:true}}),K='trail-media',st=()=>c.storage.from(K);
  const who=s=>s?.user?{id:s.user.id,name:s.user.user_metadata?.full_name||s.user.user_metadata?.name||s.user.email||'已登入'}:null;
  return{
    async user(){const r=await c.auth.getSession();if(r.error)throw r.error;return who(r.data.session)},
    watch(f){c.auth.onAuthStateChange((e,s)=>{if(e=='SIGNED_OUT'||e=='SIGNED_IN')setTimeout(()=>f(who(s)),0)})},
    async signIn(p){must(await c.auth.signInWithOAuth({provider:p,options:{redirectTo:location.origin+location.pathname}}))},
    async signOut(){const r=await c.auth.signOut({scope:'local'});if(r.error)throw r.error},
    async list(){const o=[];for(let i=0;;i+=1000){const d=must(await c.from('visits').select('id,trail,name,day,note,media').order('day',{ascending:false}).order('id').range(i,i+999));o.push(...d);if(d.length<1000)return o}},
    async put(v){must(await c.from('visits').upsert({...v,user_id:me.id}).select('id').single())},
    async del(id){must(await c.from('visits').delete().eq('id',id).select('id'))},
    async up(p,b,type){must(await st().upload(p,b,{contentType:type,cacheControl:'31536000'}))},
    async rm(ps){for(let i=0;i<ps.length;i+=100)must(await st().remove(ps.slice(i,i+100)))},
    async urls(ps){if(!ps.length)return{};const o={};for(const x of must(await st().createSignedUrls(ps,3600)))if(x.signedUrl)o[x.path]=x.signedUrl;return o},
    async leave(){must(await c.rpc('delete_my_account'));await c.auth.signOut({scope:'local'})}
  }
};
// ---- 存放處二：試用，只存在這支手機 ----
const local=async()=>{
  const db=await new Promise((ok,no)=>{const r=indexedDB.open('trailtrial',1);r.onupgradeneeded=()=>{r.result.createObjectStore('v',{keyPath:'id'});r.result.createObjectStore('f')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
  const q=(s,m,f)=>new Promise((ok,no)=>{const t=db.transaction(s,m),r=f(t.objectStore(s));t.oncomplete=()=>ok(r.result);t.onerror=t.onabort=()=>no(t.error)}),U={id:'trial',name:'試用者'},L={};
  return{
    user:async()=>localStorage.trailtrial?U:null,watch(){},signIn:async()=>{localStorage.trailtrial=1;await enter(U)},signOut:async()=>{delete localStorage.trailtrial},
    list:async()=>(await q('v','readonly',s=>s.getAll())).sort((a,b)=>a.day<b.day?1:-1),put:v=>q('v','readwrite',s=>s.put(v)),del:id=>q('v','readwrite',s=>s.delete(id)),
    up:(p,b)=>q('f','readwrite',s=>s.put(b,p)),rm:ps=>q('f','readwrite',s=>{ps.forEach(p=>s.delete(p));return{}}),
    async urls(ps){const o={};for(const p of ps){if(!L[p]){const b=await q('f','readonly',s=>s.get(p));if(b)L[p]=URL.createObjectURL(b)}if(L[p])o[p]=L[p]}return o},
    async leave(){await q('v','readwrite',s=>s.clear());await q('f','readwrite',s=>s.clear());delete localStorage.trailtrial}
  }
};
let bp;const backend=()=>bp??=(trial?local():remote()).then(b=>{B=b;b.watch(u=>{if((u?.id||null)!=(me?.id||null))u?enter(u):gone()});return b}).catch(e=>{bp=null;throw e});

const by=u=>V.filter(v=>v.trail==u),remember=()=>{try{if(me&&!trial)localStorage[LK]=JSON.stringify({me,V})}catch{}};
const sortV=()=>V.sort((a,b)=>a.day<b.day?1:a.day>b.day?-1:0);
function refresh(){A.draw();head();section();if($('log').open)mine()}
async function enter(u){
  if(me?.id!=u.id)V=[];me=u;state='load';refresh();
  try{const d=await B.list();if(me?.id!=u.id)return;V=d;sortV();state='';remember()}catch{state='err'}
  refresh();
  const h=sessionStorage.trailback;if(h){delete sessionStorage.trailback;if(/^#t-\w+$/.test(h)&&location.hash!=h)location.hash=h}
}
function gone(){me=null;V=[];edit=null;state='';delete localStorage[LK];refresh()}
const inapp=/Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
async function signIn(p){
  if(!trial&&inapp)return A.toast('請先用 Safari 或 Chrome 開啟這一頁再登入');
  try{sessionStorage.trailback=location.hash}catch{}
  try{await(await backend()).signIn(p)}catch{A.toast('登入沒有成功，請檢查網路再試一次')}
}
const gate=t=>`<p>${t}</p><div class="jb">${(trial?['google']:CFG.providers||['google']).map(p=>`<button type="button" class="wide" data-j="in" data-p="${esc(p)}">${trial?'開始試用':`用 ${PN[p]||esc(p)} 登入`}</button>`).join('')}</div><p class="note">${trial?'試用版不用登入，內容只存在這支手機。':'其他使用者看不到你的紀錄、照片和影片。我們只用你的名字和電子郵件辨識帳號。<a href="privacy.html" target="_blank" rel="noopener">隱私說明</a>'}</p>`;

// ---- 縮小照片：最長邊 2048，順便去掉照片裡的定位資訊 ----
async function shrink(f){
  const url=URL.createObjectURL(f);
  try{
    const i=new Image;i.src=url;await i.decode();const k=Math.min(1,2048/Math.max(i.naturalWidth,i.naturalHeight)),c=document.createElement('canvas');
    c.width=Math.round(i.naturalWidth*k);c.height=Math.round(i.naturalHeight*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(i,0,0,c.width,c.height);
    const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));if(!b)throw 0;return b;
  }finally{URL.revokeObjectURL(url)}
}
const VT={mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm'},ext=f=>f.name.split('.').pop().toLowerCase();
const vtype=f=>Object.values(VT).includes(f.type)?f.type:VT[ext(f)],isV=f=>f.type.startsWith('video/')||ext(f)in VT;

// ---- 步道詳情裡的紀錄 ----
const media=v=>v.media?.length?`<div class="jm">${v.media.map(m=>m.k=='v'?`<video data-p="${esc(m.p)}" controls playsinline preload="metadata" aria-label="步道影片"></video>`:`<a data-p="${esc(m.p)}" target="_blank" rel="noopener"><img data-p="${esc(m.p)}" alt="${day(v.day)} 拍的照片" loading="lazy"></a>`).join('')}</div>`:'';
async function fill(root){
  const e=[...root.querySelectorAll('[data-p]')].filter(x=>/^(IMG|VIDEO|A)$/.test(x.tagName)),ps=[...new Set(e.map(x=>x.dataset.p))];if(!ps.length)return;
  let u={};try{u=await(await backend()).urls(ps)}catch{}
  for(const x of e){const s=u[x.dataset.p];if(s)x[x.tagName=='A'?'href':'src']=s;else if(x.tagName!='A')x.replaceWith(Object.assign(document.createElement('span'),{className:'jx',textContent:'讀不到檔案'}))}
}
function form(v){return`<form id="jf"><label>哪一天去的<input type="date" name="day" required max="${today()}" value="${esc(v.day)}"></label>
<label>寫點什麼<textarea name="note" rows="4" maxlength="2000" placeholder="天氣、路況、同行的人">${esc(v.note)}</textarea></label>
${v.media.length?`<div class="jm">${v.media.map((m,i)=>`<div class="je">${m.k=='v'?`<video data-p="${esc(m.p)}" preload="metadata" playsinline muted></video>`:`<img data-p="${esc(m.p)}" alt="">`}<button type="button" data-j="cut" data-i="${i}" aria-label="移除第 ${i+1} 個檔案">移除</button></div>`).join('')}</div>`:''}
<label class="jp">加照片或影片<input type="file" name="files" accept="image/*,video/mp4,video/quicktime,video/webm" multiple></label><p class="note" id="jn">每次最多 ${MAXN} 個檔案，影片每支 50 MB 以內。</p>
<div class="jb two"><button class="wide pri" type="submit">儲存</button><button class="wide" type="button" data-j="no">取消</button></div></form>`}
function section(){
  const e=$('jr');if(!e||!on||!sect)return;if(busy||(edit&&$('jf')&&e.contains($('jf'))&&me))return;
  const t=sect,L=by(t.u);let h=`<h3>我的紀錄${L.length?`（去過 ${L.length} 次）`:''}</h3>`;
  if(!me)h+=gate('登入後可以記下哪天去過、寫心得、放照片和影片。');
  else if(edit)h+=form(edit);
  else{
    if(state=='err')h+=`<p>讀不到最新的紀錄，請檢查網路。<button type="button" class="inl" data-j="re">再讀一次</button></p>`;else if(state=='load'&&!L.length)h+='<p>讀取中…</p>';
    h+=`<button type="button" class="wide pri" data-j="new">記一筆</button>`+L.map(v=>`<article class="jv"><div><b>${day(v.day)}</b><button type="button" class="inl" data-j="ed" data-id="${esc(v.id)}">修改</button><button type="button" class="inl" data-j="rm" data-id="${esc(v.id)}">刪除</button></div>${v.note?`<p>${esc(v.note)}</p>`:''}${media(v)}</article>`).join('');
  }
  e.innerHTML=h;fill(e);
}
async function store(f){
  if(busy)return;const t=sect,v=edit,fs=[...f.elements.files.files],n=$('jn'),say=s=>{n.textContent=s;n.className='note bad'};
  if(!f.elements.day.value||f.elements.day.value>today())return say('日期不能晚於今天。');
  if(v.media.length+fs.length>MAXN)return say(`一筆最多 ${MAXN} 個檔案，請少選幾個。`);
  for(const x of fs)if(isV(x)){if(!vtype(x))return say(`「${x.name}」的格式不支援，請用 MP4 或 MOV。`);if(x.size>MAXF)return say(`「${x.name}」超過 50 MB，請先剪短或壓縮。`)}
  busy=1;const u=me,done=[],keep=[...v.media],b=f.querySelector('[type=submit]'),note=f.elements.note.value.trim(),d=f.elements.day.value;for(const x of f.elements)x.disabled=true;n.className='note';
  let ok=0;
  try{
    for(const[i,x]of fs.entries()){
      n.textContent=b.textContent=`上傳中 ${i+1}/${fs.length}`;let body=x,ty=vtype(x),k='v',e2=ty=='video/quicktime'?'mov':ty=='video/webm'?'webm':'mp4';
      if(!isV(x)){k='i';ty='image/jpeg';e2='jpg';try{body=await shrink(x)}catch{throw{say:`「${x.name}」讀不出來，請換一張照片。`}}}
      const p=`${u.id}/${v.id}/${uid()}.${e2}`;await B.up(p,body,ty);done.push(p);keep.push({p,k});
    }
    b.textContent='儲存中…';const row={id:v.id,trail:t.u,name:t.n,day:d,note,media:keep};await B.put(row);ok=1;
    const gone_=(V.find(x=>x.id==v.id)?.media||[]).filter(m=>!keep.some(q=>q.p==m.p)).map(m=>m.p);if(gone_.length)B.rm(gone_).catch(()=>{});
    if(me?.id==u.id){V=V.filter(x=>x.id!=v.id);V.unshift(row);sortV();remember()}
  }catch(e){
    if(done.length&&!ok)B.rm(done).catch(()=>{});for(const x of f.elements)x.disabled=false;b.textContent='儲存';
    const m=String(e?.message||'');if(!f.isConnected){busy=0;edit=null;refresh();return A.toast('剛才那筆沒有存成功，請再記一次')}
    say(e?.say||(/exceeded|too large|size/i.test(m)?'檔案太大，請先剪短或壓縮。':/row-level|policy|quota/i.test(m)?'存不進去，可能是你的空間用完了，請刪掉一些舊檔案。':'沒有存成功，請檢查網路再按一次儲存。'));
  }
  busy=0;if(ok){edit=null;refresh();A.toast('記好了')}
}
async function act(b){
  const j=b.dataset.j,v=V.find(x=>x.id==b.dataset.id);if(busy)return;
  if(j=='in')return signIn(b.dataset.p);
  if(j=='new'){edit={id:uid(),day:today(),note:'',media:[]};$('jr').innerHTML='';section();$('jr').scrollIntoView({block:'center'})}
  if(j=='ed'&&v){edit={...v,media:[...v.media]};$('jr').innerHTML='';section()}
  if(j=='cut'){const f=$('jf');edit.media.splice(+b.dataset.i,1);b.parentNode.remove();f.querySelectorAll('[data-j=cut]').forEach((x,i)=>x.dataset.i=i)}
  if(j=='no'){edit=null;section()}
  if(j=='re')(await backend().catch(()=>null))&&enter(me);
  if(j=='rm'&&v){
    if(b.dataset.sure!=1){b.dataset.sure=1;b.textContent='確定刪除？';setTimeout(()=>{if(b.isConnected){b.dataset.sure=0;b.textContent='刪除'}},4000);return}
    busy=1;try{await backend();await B.del(v.id);if(v.media.length)await B.rm(v.media.map(m=>m.p)).catch(()=>{});V=V.filter(x=>x!=v);remember();A.toast('已刪除')}catch{A.toast('沒有刪除成功，請檢查網路再試')}busy=0;refresh();
  }
  if(j=='go'){const i=A.T.findIndex(t=>t.u==b.dataset.u);if(i>=0){$('log').close();A.open(i)}else A.toast('這條步道目前不在名單裡')}
  if(j=='x')$('log').close();
  if(j=='out'){try{await(await backend()).signOut();gone();$('log').close();A.toast('已登出')}catch{A.toast('登出沒有成功，請再試一次')}}
  if(j=='bye'){
    if(b.dataset.sure!=1){b.dataset.sure=1;b.textContent='確定全部刪除？刪了救不回來';return}
    busy=1;b.disabled=true;try{await backend();const p=V.flatMap(x=>x.media.map(m=>m.p));if(p.length)await B.rm(p);await B.leave();gone();$('log').close();A.toast('帳號和紀錄都刪除了')}catch{b.disabled=false;A.toast('沒有刪除成功，請檢查網路再試')}busy=0;
  }
}
// ---- 我的步道 ----
function mine(){
  const e=$('log'),n=new Set(V.map(v=>v.trail)).size;
  e.innerHTML=`<div class="dt"><button type="button" data-j="x" aria-label="關閉"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><h2 id="lt">我的步道</h2></div><div class="db">`+(me?`<p>${V.length?`去過 ${n} 條步道，共 ${V.length} 筆紀錄。`:state=='load'?'讀取中…':state=='err'?'讀不到紀錄，請檢查網路。':'還沒有紀錄。打開一條步道，按「記一筆」就會出現在這裡和地圖上。'}</p>
<ul class="jl">${V.map(v=>`<li><button type="button" data-j="go" data-u="${esc(v.trail)}"><b>${esc(A.T.find(t=>t.u==v.trail)?.n||v.name)}</b><span>${day(v.day)}${v.media.length?`・${v.media.length} 個檔案`:''}</span>${v.note?`<small>${esc(v.note.slice(0,60))}${v.note.length>60?'…':''}</small>`:''}</button></li>`).join('')}</ul>
<section class="jb"><p class="note">${trial?'試用版，內容只存在這支手機。':`登入身分：${esc(me.name)}。其他使用者看不到你的紀錄。<a href="privacy.html" target="_blank" rel="noopener">隱私說明</a>`}</p><button type="button" class="wide" data-j="out">登出</button><button type="button" class="wide bad" data-j="bye">刪除帳號和所有紀錄</button></section>`:gate('登入後，去過的步道會列在這裡，也會標在地圖上。'))+'</div>';
}
function head(){const b=$('mine');if(b){b.hidden=!on;b.textContent=me?'我的步道':trial?'試用紀錄':'登入'}}

window.LOG={on,has:u=>me?V.some(v=>v.trail==u):false,last:u=>{const v=me&&by(u)[0];return v?day(v.day):''},
  show(t){if(!busy)edit=null;sect=t;section()},hide(){if(!busy)edit=null;sect=null},
  init(app){
    A=app;if(!on)return;
    const b=Object.assign(document.createElement('button'),{type:'button',id:'mine'}),d=Object.assign(document.createElement('dialog'),{id:'log'});d.setAttribute('aria-labelledby','lt');
    $('add').before(b);document.body.append(d);b.onclick=()=>{mine();d.showModal();d.scrollTop=0};
    for(const x of[d,$('det')])x.addEventListener('click',e=>{const q=e.target.closest('[data-j]');if(q)act(q);else if(e.target==d)d.close()});
    $('det').addEventListener('submit',e=>{if(e.target.id=='jf'){e.preventDefault();store(e.target)}});
    addEventListener('beforeunload',e=>{if(busy)e.preventDefault()});
    // 先顯示上次存下來的，再跟伺服器核對
    if(!trial)try{const s=JSON.parse(localStorage[LK]||'null');if(s?.me&&localStorage[AK]){me=s.me;V=s.V}}catch{}
    head();if(me)A.draw();
    const q=new URLSearchParams(location.search);
    if(q.has('error'))A.toast('登入沒有完成，請再試一次');
    if(trial||localStorage[AK]||q.has('code'))backend().then(x=>x.user()).then(u=>u?enter(u):me&&gone()).catch(()=>{if(me){state='err';refresh()}else if(q.has('code'))A.toast('登入沒有完成，請再試一次')});
  }};
}
