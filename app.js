{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';');
const J=window.LOG||{on:false,has:()=>false};
const LV=[,'輕鬆','一般','進階','挑戰'],framed=self!==top;
let st={p:[24.9886,121.5706],name:'臺北市文山區（範例）',r:10,lv:[1,2,3,4],f:[],sort:'d'},n=30,res=[],shown=[],pick=null,cur=null;
try{const s=JSON.parse(localStorage.trail||'null');if(s&&s.p&&s.lv)st={...st,...s,sort:'d'}}catch{}
let fav=new Set;try{fav=new Set(JSON.parse(localStorage.trailfav||'[]'))}catch{}
let me=null; // 這次定位到的位置；沒有就用目前查詢位置算遠近
const save=()=>{try{localStorage.trail=JSON.stringify(st);localStorage.trailfav=JSON.stringify([...fav])}catch{}};
const dist=(a,b)=>{const R=Math.PI/180,h=Math.sin((b[0]-a[0])*R/2)**2+Math.cos(a[0]*R)*Math.cos(b[0]*R)*Math.sin((b[1]-a[1])*R/2)**2;return 12742*Math.asin(Math.sqrt(h))};
const bear=(a,b)=>Math.atan2((b[1]-a[1])*Math.cos(a[0]*Math.PI/180),b[0]-a[0]);
const dir=b=>'北 東北 東 東南 南 西南 西 西北'.split(' ')[Math.round((b*180/Math.PI+360)/45)%8];
const fk=d=>d<1?Math.round(d*100)*10+' 公尺':d.toFixed(1)+' 公里';
const kk=k=>k<1?Math.round(k*1000)+' 公尺':k+' 公里';
const hm=m=>m<60?m+' 分':Math.floor(m/60)+' 小時'+(m%60?' '+m%60+' 分':'');
const G='https://www.google.com/maps/',say=t=>$('msg').textContent=t;
let tt;const toast=t=>{$('toast').textContent=t;$('toast').className='on';clearTimeout(tt);tt=setTimeout(()=>$('toast').className='',2600)};
const js=f=>new Promise((ok,no)=>{const e=document.createElement('script');e.src=f;e.onload=ok;e.onerror=()=>{e.remove();no()};document.body.append(e)});

// ---- 官方即時路況：只有林業署步道 ----
let live=null; // {at, s:{步道代碼:{y,t,d}}, p:[休園園區]}
try{live=JSON.parse(localStorage.traillive||'null')}catch{}
const API='https://data.moa.gov.tw/Service/OpenData/',RANK={'暫停開放':3,'部分封閉':2,'注意':1};
async function loadLive(){
  const get=u=>fetch(API+u,{signal:AbortSignal.timeout?.(12000)}).then(r=>{if(!r.ok)throw 0;return r.json()});
  try{
    const[a,b]=await Promise.all([get('ForestRtOpen.aspx?IsTransData=1&UnitId=D50'),get('ForestAmusementParkInfo.aspx?IsTransData=1&UnitId=734').catch(()=>[])]);
    if(!Array.isArray(a))throw 0;
    const s={};for(const x of a){const y=RANK[x.TR_TYP]||0;if(y&&!(s[x.TRAILID]?.y>=y))s[x.TRAILID]={y,n:x.TR_TYP,t:x.content||x.Title,d:x.ANN_DATE}}
    live={at:Date.now(),s,p:b.filter(x=>x.open=='休園').map(x=>x.RA_name)};try{localStorage.traillive=JSON.stringify(live)}catch{}
    draw();if(cur!=null)checks();
  }catch{if(cur!=null)checks()}
}
const stat=t=>{if(t.src!='f'||!live)return;const s=live.s[t.u.slice(1)];if(s)return s;const p=live.p?.find(x=>x.includes('森林遊樂區')&&t.n.includes(x.replace('國家森林遊樂區','')));return p&&{y:3,n:'園區休園',t:p+'目前休園。',d:''}};

const round2=t=>t.mi?(t.mx||t.mi)*(t.lp?1:2):null; // 來回時間，取較慢的估計
const FL=[['q','來回 2 小時內',e=>{const v=round2(e.t);return v&&v<=120}],['o','環狀',e=>e.t.lp],['s','近車站',e=>e.t.st&&e.t.st[1]<=1],['c','不看封閉',e=>stat(e.t)?.y!=3],['v','收藏',e=>fav.has(e.t.u)],...(J.on?[['w','去過',e=>J.has(e.t.u)]]:[])];
function calc(){
  res=TRAILS.map((t,i)=>{let d=1e9,h;for(const q of t.h){const x=dist(st.p,q);if(x<d){d=x;h=q}}return{t,i,d,h}}).filter(o=>o.d<=st.r);
  for(const[k,,f]of FL)if(st.f.includes(k))res=res.filter(f);
}
// ---- 路線檔，依 0.5 度分格載入 ----
const RTS={},cellOf=t=>Math.floor(t.h[0][0]*2)+'_'+Math.floor(t.h[0][1]*2);
const dec=s=>{let a=0,b=0;return s.split(' ').map(q=>{const i=q.indexOf(',');a+=+q.slice(0,i);b+=+q.slice(i+1);return[a/1e5,b/1e5]})};
window.RT=(k,o)=>{RTS[k]=o};
const loadRT=k=>RTS[k]?.then?RTS[k]:RTS[k]?Promise.resolve():(RTS[k]=js('rt/'+k+'.js').catch(()=>{delete RTS[k]}));
const route=t=>{const c=RTS[cellOf(t)],r=c&&!c.then&&c[t.u];if(r&&!r.L){r.L=(r.l||[]).map(dec);r.X=(r.x||[]).map(dec)}return r||null};
// 底圖：15 公里內用 0.5 度分格的細圖，更大範圍用全台總圖
const IMG={},ROAD={},BOX=[21.7,119.4,25.6,122.15];let raf;
const redraw=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(radar)};
window.MAP=(k,o)=>{ // 座標存成「經差,緯差」的累加整數
  const all=k=='all',q=all?1e3:1e4,[a,b]=all?BOX:k.split('_').map(v=>v/2);
  for(const c in o)o[c]=o[c].map(([f,t])=>{let x=0,y=0;return[f,t.split(' ').map(s=>{const i=s.indexOf(',');x+=+s.slice(0,i);y+=+s.slice(i+1);return[a+y/q,b+x/q]})]});
  ROAD[k]=o;redraw();
};
const img=f=>{if(!IMG[f]){const i=IMG[f]=new Image;i.onload=()=>{i.ok=1;redraw()};i.src='map/'+f+'.webp'}return IMG[f].ok&&IMG[f]};
const CITY='臺北,25.04,121.53 新竹,24.80,120.99 臺中,24.15,120.68 花蓮,23.98,121.58 高雄,22.65,120.32 臺東,22.77,121.11 嘉義,23.48,120.45 宜蘭,24.74,121.74 臺南,23.02,120.21 南投,23.90,120.82 桃園,24.96,121.22 苗栗,24.56,120.80 雲林,23.71,120.43 屏東,22.55,120.60 基隆,25.13,121.74 彰化,24.05,120.48 恆春,22.00,120.76 澎湖,23.57,119.58 金門,24.45,118.36 馬祖,26.16,119.95 蘭嶼,22.05,121.55 綠島,22.66,121.49'.split(' ').map(s=>{const[n,y,x]=s.split(',');return[n,+y,+x]});
function base(w,H,c){
  const v=$('base'),R=Math.min(devicePixelRatio||1,2),W=Math.round(w*R),h=Math.round(H*R);if(v.width!=W||v.height!=h){v.width=W;v.height=h}
  const g=v.getContext('2d');g.setTransform(R,0,0,R,0,0);g.clearRect(0,0,w,H);
  const[a,b]=st.p,k=c/st.r*111.195,kx=k*Math.cos(a*Math.PI/180),X=l=>w/2+(l-b)*kx,Y=l=>H/2-(l-a)*k;
  const inside=a>BOX[0]&&a<BOX[2]&&b>BOX[1]&&b<BOX[3],fine=st.r<=15,D=st.r/111.195,Dx=D/Math.cos(a*Math.PI/180),keys=[];
  g.save();g.beginPath();g.arc(w/2,H/2,c,0,7);g.clip();g.fillStyle='#0c2836';g.fillRect(0,0,w,H);
  const put=(i,la0,lo0,la1,lo1)=>i&&g.drawImage(i,X(lo0),Y(la1),X(lo1)-X(lo0)+.6,Y(la0)-Y(la1)+.6);
  if(inside||!fine)put(img('taiwan'),BOX[0],BOX[1],BOX[2],BOX[3]);
  if(!fine)keys.push('all');
  for(let i=Math.floor((a-D)*2);i<=Math.floor((a+D)*2);i++)for(let j=Math.floor((b-Dx)*2);j<=Math.floor((b+Dx)*2);j++){
    const n=i+'_'+j;if(!CELLS.has(n)||!fine&&i<51&&j>238)continue;
    put(img('t'+n),i/2,j/2,i/2+.5,j/2+.5);if(!(n in ROAD)){ROAD[n]=null;js('map/r'+n+'.js').catch(()=>{delete ROAD[n]})}keys.push(n)}
  g.fillStyle='#0a171330';g.fillRect(0,0,w,H);g.lineJoin=g.lineCap='round';
  const sty={T:[1,'#efe6c880'],S:[1.5,'#f4ebcdb8'],P:[2.2,'#fbf3d6'],M:[3.2,'#fff']},use=!fine?'PM':st.r<=8?'TSPM':'SPM',tags=[];
  for(const q of use){
    const P=new Path2D;
    for(const n of keys)for(const[f,l]of(ROAD[n]||{})[q]||[]){
      l.forEach(([y,x],i)=>i?P.lineTo(X(x),Y(y)):P.moveTo(X(x),Y(y)));
      if(f&&q!='T')for(const[y,x]of l){const u=X(x)-w/2,t=Y(y)-H/2,d=Math.hypot(u,t);if(d<c*.85&&d>c*.2){tags.push([q,f,u+w/2,t+H/2,d]);break}}}
    const[z,co]=sty[q],m=st.r>150?.4:st.r>30?.7:1;if(q!='T'){g.strokeStyle='#0a1713b0';g.lineWidth=z*m+2;g.stroke(P)}g.strokeStyle=co;g.lineWidth=z*m;g.stroke(P);
  }
  // 路線編號與鄉鎮名，互相重疊的不畫
  const box=[],seen=new Set,put2=(t,x,y,sz,bg)=>{g.font=`${bg?700:500} ${sz}px "Noto Sans TC",sans-serif`;const m=g.measureText(t).width/2+4,e=[x-m,y-sz*.75,x+m,y+sz*.75];
    if(box.some(o=>e[0]<o[2]&&e[2]>o[0]&&e[1]<o[3]&&e[3]>o[1]))return;box.push(e);g.textAlign='center';g.textBaseline='middle';
    if(bg){g.fillStyle='#f7f1dc';g.beginPath();g.roundRect?g.roundRect(e[0],e[1],e[2]-e[0],e[3]-e[1],3):g.rect(e[0],e[1],e[2]-e[0],e[3]-e[1]);g.fill();g.fillStyle='#14261f';g.fillText(t,x,y+.5)}
    else{g.strokeStyle='#0a1713d0';g.lineWidth=3.5;g.strokeText(t,x,y);g.fillStyle='#fff';g.fillText(t,x,y)}return 1};
  box.push([w/2-14,H/2-14,w/2+14,H/2+14],[w/2,H/2-c,w/2+50,H/2-c+22],[w/2,H/2-c/2-18,w/2+50,H/2-c/2]);
  let n=0;if(st.r>60)for(const[t,y,x]of CITY){if(dist(st.p,[y,x])<st.r*.95)put2(t,X(x),Y(y),st.r>250?12:13)}
  else for(const t of TOWNS.filter(t=>t[1]>4).map(t=>[dist(st.p,[t[2],t[3]]),t]).filter(e=>e[0]<st.r*.85).sort((a,b)=>a[0]-b[0]))if(n<7&&put2(t[1][0],X(t[1][3]),Y(t[1][2]),13))n++;
  n=0;if(st.r<=150)for(const o of['M','P','S'])for(const[q,f,x,y]of tags)if(q==o&&n<9&&!seen.has(f)&&put2(f,x,y,11,1)){seen.add(f);n++}
  g.restore();
}
// 觸控層：只蓋住圓圈，圈外照常捲動頁面
const HIT=document.createElement('div');HIT.id='hit';HIT.setAttribute('aria-hidden','true');$('rad').append(HIT);
const CC=[,'#8be09a','#8cc6fa','#ffb84d','#ff8a7d'];
function radar(){
  const s=$('radar'),w=s.clientWidth,H=s.clientHeight,c=Math.min(w,H)/2-18,x=w/2,y=H/2;if(!w)return;s.setAttribute('viewBox',`0 0 ${w} ${H}`);
  HIT.style.width=HIT.style.height=2*c+'px';base(w,H,c);
  const k=c/st.r*111.195,kx=k*Math.cos(st.p[0]*Math.PI/180),X=l=>(x+(l-st.p[1])*kx).toFixed(1),Y=l=>(y-(l-st.p[0])*k).toFixed(1);
  let o=`<clipPath id="cp"><circle cx="${x}" cy="${y}" r="${c}"/></clipPath>`;
  for(const f of[1,.75,.5,.25])o+=`<circle cx="${x}" cy="${y}" r="${c*f}" fill="none" stroke="#e9f2dd" stroke-opacity="${f==1?.95:.35}"/>`;
  o+=`<path d="M${x} ${y-c}V${y+c}M${x-c} ${y}H${x+c}" stroke="#e9f2dd" stroke-opacity=".2"/><text x="${x}" y="${y-c-6}" text-anchor="middle">北</text>`;
  const v=res.filter(e=>st.lv.includes(e.t.lv)).sort((a,b)=>(a.i==pick)-(b.i==pick));
  if(st.r<=12){ // 近距離直接畫出步道路線
    const need=new Set(v.map(e=>cellOf(e.t)));for(const q of need)if(!RTS[q])loadRT(q).then(redraw);
    o+='<g clip-path="url(#cp)" fill="none" stroke-linecap="round" stroke-linejoin="round">';
    for(const e of v){const r=route(e.t);if(!r)continue;const d=[...r.L,...r.X].map(g=>'M'+g.filter((_,i)=>st.r<6||i%2==0||i==g.length-1).map(p=>X(p[1])+' '+Y(p[0])).join('L')).join(''),on=e.i==pick;if(!d)continue;
      o+=`<path d="${d}" stroke="#0a1713" stroke-opacity=".6" stroke-width="${on?7:4}"/><path d="${d}" stroke="${on?'#fff':CC[e.t.lv]}" stroke-width="${on?4:2}"/>`}
    o+='</g>'}
  for(const e of v){const on=e.i==pick;
    o+=`<circle data-i="${e.i}" cx="${X(e.h[1])}" cy="${Y(e.h[0])}" r="${on?9:v.length>1000?1.6:v.length>400?2.5:v.length>150?3.5:4.5}" fill="${CC[e.t.lv]}" stroke="${on?'#fff':'#0a1713'}" stroke-width="${on?3:1}"/>`}
  const W=v.filter(e=>J.has(e.t.u)); // 去過的步道：黃圈打勾，不擠時加上日期
  for(const e of W){const a=+X(e.h[1]),b=+Y(e.h[0]);o+=`<g pointer-events="none"><circle cx="${a}" cy="${b}" r="8" fill="#ffce2e" stroke="${e.i==pick?'#fff':'#0a1713'}" stroke-width="${e.i==pick?3:1.5}"/><path d="M${a-3.6} ${b+.2}l2.6 2.7 4.8-5.4" fill="none" stroke="#14261d" stroke-width="2"/>${W.length<=8?`<text x="${a}" y="${b+22}" text-anchor="middle">${J.last(e.t.u)}</text>`:''}</g>`}
  o+=`<circle cx="${x}" cy="${y}" r="7" fill="#fff" stroke="#0a1713" stroke-width="2"/><circle cx="${x}" cy="${y}" r="3.5" fill="#d3352b"/><text x="${x+5}" y="${y-c/2-4}">${+(st.r/2).toFixed(1)} km</text><text x="${x+5}" y="${y-c+16}">${st.r} km</text>`;
  if(st.home&&dist(st.p,st.home.p)<st.r)o+=`<circle cx="${X(st.home.p[1])}" cy="${Y(st.home.p[0])}" r="7" fill="#1668d6" stroke="#fff" stroke-width="3"/>`;
  s.innerHTML=o;
}
const span=t=>!t.mx?hm(t.mi):t.mx<=90?`${t.mi}～${t.mx} 分`:t.mi>=60?`${+(t.mi/60).toFixed(1)}～${+(t.mx/60).toFixed(1)} 小時`:`${hm(t.mi)}～${+(t.mx/60).toFixed(1)} 小時`;
const tline=t=>t.mi?(t.lp?'一圈約 ':'單程約 ')+span(t):'';
const facts=t=>[kk(t.k),t.up>=20&&t.r!=2?`爬升 ${t.up} 公尺`:'',t.lp?'環狀':''].filter(Boolean).join('・');
function card({t,i,d,h}){
  const s=stat(t),tl=tline(t);
  return`<li><button type="button" data-o="${i}"><h3>${esc(t.n)}</h3><div class="km">${fk(d)} <small>${dir(bear(st.p,h))}</small></div>
${s?`<span class="st${s.y==3?' x':''}">${esc(s.n)}</span>`:''}${J.has(t.u)?`<span class="st went">去過 ${J.last(t.u)}</span>`:''}<div class="ln"><span class="g" style="--c:var(--l${t.lv})">${LV[t.lv]}</span>　<b>${facts(t)}</b></div>
<div class="ln">${[esc(t.a),tl].filter(Boolean).join('・')}</div></button></li>`;
}
// 範圍 1～500 公里，滑桿用對數刻度，近距離才調得細
const RMAX=500,fit=v=>{v=Math.min(RMAX,Math.max(1,v));return v<10?Math.round(v*10)/10:Math.round(v)};
const whole=()=>{let m=0;for(const t of TRAILS)m=Math.max(m,Math.min(...t.h.map(h=>dist(st.p,h))));return fit(Math.ceil(m/10+.1)*10)};
function range(){$('r').value=Math.log(st.r)/Math.log(RMAX)*1e3;$('r').setAttribute('aria-valuetext',st.r+' 公里');$('ro').textContent=st.r+' 公里'}
function draw(){
  calc();range();$('bk').hidden=!st.home;$('sort').value=st.sort;
  $('pre').innerHTML=[5,10,30,100,0].map(v=>`<button type="button" data-r="${v||whole()}" aria-pressed="${(v||whole())==st.r}">${v?v+' 公里':'全台'}</button>`).join('');
  $('lv').innerHTML=[1,2,3,4].map(v=>`<button type="button" data-v="${v}" style="--c:var(--l${v})" aria-pressed="${st.lv.includes(v)}">${LV[v]}<span>${res.filter(e=>e.t.lv==v).length} 條</span></button>`).join('');
  $('fl').innerHTML=FL.map(([k,l])=>`<button type="button" data-f="${k}" aria-pressed="${st.f.includes(k)}">${l}</button>`).join('');
  const s=st.sort;shown=res.filter(e=>st.lv.includes(e.t.lv)).sort((a,b)=>s=='d'?a.d-b.d:((a.t[s]??999)-(b.t[s]??999))||a.d-b.d);
  $('cnt').textContent=shown.length?`${shown.length} 條步道`:'沒有符合的步道';
  $('list').innerHTML=shown.slice(0,n).map(card).join('')||`<li class="none">${st.f.length||st.lv.length<4?'放寬上面的條件，或把範圍加大。':'這個範圍沒有步道資料，請把範圍加大。'}</li>`;
  $('more').hidden=shown.length<=n;
  if(pick!=null&&!shown.some(e=>e.i==pick))pick=null;
  peek();radar();save();
}
function peek(){const b=$('pk');b.hidden=pick==null;if(pick==null)return;const t=TRAILS[pick],e=shown.find(e=>e.i==pick);b.innerHTML=`<span><b>${esc(t.n)}</b><small>${LV[t.lv]}・${facts(t)}・離這裡 ${fk(e.d)}${J.has(t.u)?'・去過 '+J.last(t.u):''}</small></span><i>看路線</i>`}
function go(p,name){st.home=null;st.p=p;st.name=name;n=30;pick=null;$('place').value='';$('sug').hidden=true;say('目前位置：'+name);draw()}
const near=p=>{let b,m=1e9;for(const t of TOWNS){const d=dist(p,[t[2],t[3]]);if(t[1]>4&&d<m){m=d;b=t}}return m<60?(b[4]||b[0])+'附近':'海上'};
function gps(){
  if(framed){say('這個頁面讀不到手機位置，請改用手動輸入。');return}
  if(!navigator.geolocation||!isSecureContext){say('這個瀏覽器不支援定位，請改用手動輸入。');return}
  say('定位中…');moved=0;
  navigator.geolocation.getCurrentPosition(o=>{const p=me=[o.coords.latitude,o.coords.longitude];const s=`${near(p)}（誤差約 ${Math.round(o.coords.accuracy)} 公尺）`;if(moved){st.home={p,name:s};draw()}else go(p,s)},
    e=>say((e.code==1?'沒有定位權限。請到瀏覽器設定允許，或改用手動輸入。':'定位失敗。請到空曠處再按一次，或改用手動輸入。')+'先顯示'+st.name+'。'),{enableHighAccuracy:true,timeout:15000,maximumAge:60000});
}
const byD=(a,b)=>dist(me||st.p,a.p)-dist(me||st.p,b.p);
function find(q){
  q=q.trim().replace(/台/g,'臺');if(!q)return[];
  const m=q.match(/(-?\d{1,2}\.\d+)\s*[,，\s]\s*(-?\d{2,3}\.\d+)/);if(m)return[{p:[+m[1],+m[2]],l:`座標 ${m[1]}, ${m[2]}`}];
  const T=TOWNS.map(t=>({p:[t[2],t[3]],l:t[1]==4?t[0]:t[4]||t[0]})).filter(o=>o.l.includes(q)).sort(byD).slice(0,window.PLACES?4:8);
  return[...T,...landmarks(q)].slice(0,12);
}
// 名稱完全相符的排前面，兩組各自由近到遠
// 地標：可只打名稱，也可加縣市或鄉鎮，例如「大安區 和平東路」「礁溪車站」
let PL=null;
function landmarks(q){
  if(!window.PLACES)return[];
  PL??=Object.entries(PLACES).flatMap(([t,o])=>Object.entries(o).flatMap(([k,v])=>v.split('|').map(x=>{const[n,a,b]=x.split(',');return{n,t,k,p:[a/1e4,b/1e4]}})));
  const D={1:'一',2:'二',3:'三',4:'四',5:'五',6:'六',7:'七',8:'八',9:'九'},w=q.replace(/([1-9])段/g,(m,d)=>D[d]+'段').replace(/[0-9０-９之\-]+(巷|弄|號).*$/,'').split(/[\s,，]+/).filter(Boolean),out=[];
  if(!w.length)return[];
  const all=w.join(''),cut=[];for(let i=2;i<=all.length-2;i++)cut.push([all.slice(0,i),all.slice(i)]);
  for(const e of PL){
    let s=0;
    if(e.n==all||(e.k=='路'&&e.n.replace(/[一二三四五六七八九十]+段$/,'')==all))s=100;else if(e.n.startsWith(all))s=70;else if(e.n.includes(all))s=50;
    else{ // 名稱前面帶了行政區
      const full=e.t+e.n;
      if(w.length>1&&w.every(x=>full.includes(x))&&w.some(x=>e.n.includes(x)))s=60;
      else if(cut.some(([h,t])=>e.n.startsWith(t)&&e.t.includes(h)))s=90;
      else if(e.k=='車站'&&all.replace(/(火車站|捷運站|高鐵站|車站|站)$/,'')==e.n.replace(/(火車站|車站|站)$/,'')&&/站$/.test(all))s=95;
    }
    if(s)out.push([s>=90?0:1,dist(me||st.p,e.p),e]);
  }
  return out.sort((a,b)=>a[0]-b[0]||a[1]-b[1]).slice(0,10).map(([,,e])=>({p:e.p,l:e.n,s:`${e.k}，${e.t}`}));
}
let loading=0;
function loadPlaces(){
  if(loading)return;loading=1;const s=document.createElement('script');s.src='places.js';
  s.onload=()=>{loading=2;suggest()};s.onerror=()=>{s.remove();loading=0};document.body.append(s);
}
let hits=[];
function suggest(){
  const q=$('place').value;hits=find(q);
  $('sug').innerHTML=hits.map((h,i)=>`<button type="button" data-i="${i}">${esc(h.l)}<small>${h.s?esc(h.s)+'，':''}${fk(dist(me||st.p,h.p))}</small></button>`).join('')+(loading==1?'<button type="button" disabled>地標載入中…</button>':hits.length?'':'<button type="button" disabled>找不到，請換個名稱或輸入鄉鎮</button>');
  $('sug').hidden=!q.trim();
}
let tm;$('place').onfocus=loadPlaces;
$('place').oninput=()=>{loadPlaces();clearTimeout(tm);tm=setTimeout(suggest,120)};
$('place').onkeydown=e=>{if(e.key=='Enter'&&!e.isComposing){clearTimeout(tm);suggest();if(hits[0]&&loading!=1){pickHit(hits[0]);e.target.blur()}}if(e.key=='Escape')$('sug').hidden=true};
const pickHit=h=>go(h.p,h.s?`${h.l}（${h.s}）`:h.l);
$('sug').onclick=e=>{const h=hits[e.target.closest('button')?.dataset.i];if(h)pickHit(h)};
document.addEventListener('click',e=>{if(!e.target.closest('.loc'))$('sug').hidden=true});

// ---- 步道詳情 ----
const IC={x:'<path d="M15 5l-7 7 7 7"/>',s:'<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9l-5.6 3.1 1.3-6.2L3 9.5l6.300-.7z"/>',h:'<path d="M12 15V3m-4 4l4-4 4 4M5 12v8h14v-8"/>'},ic=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
function srcText(t){
  const L={親子級:1,休閒級:2,健腳級:3,勇腳級:3};
  if(t.src=='f')return`林業署 ${t.g} 級`;
  if(t.gn)return`${t.src=='p'?'臺北市':'臺中市'}「${t.gn}」${t.lv>L[t.gn]?'，因距離或爬升調高':''}`;
  return'推估';
}
const TIP=[,'穿好走的鞋，帶水和雨具就能出發。','有上下坡，穿抓地力好的鞋，帶足飲水和雨具。','陡坡或距離較長，請早出發，帶頭燈、雨具和行動糧。','適合有經驗的隊伍。先規劃行程、確認申請，並告訴家人預計下山時間。'];
function intro(t){ // 沒有官方介紹時，用現有數字寫成說明，最多 200 字
  if(t.d)return t.d;
  const s=[],a=t.up/t.k;s.push(`${t.a?`位在${t.a}，`:''}全長約 ${kk(t.k)}${t.hi?`，海拔 ${t.lo} 到 ${t.hi} 公尺`:''}。`);
  if(t.up!=null&&t.r!=2)s.push(t.up<40?'大致平緩，沒有明顯的長坡。':a>180?'整體偏陡，上坡會很有感。':a>80?'有持續的上坡，走慢一點比較輕鬆。':'坡度和緩，偶爾有上下坡。');
  if(t.nr)s.push(`附近有${t.nr.join('、')}。`);if(t.st&&t.st[1]<=2)s.push(`離${t.st[0]}直線約 ${t.st[1]} 公里，可以搭車前往。`);
  s.push(TIP[t.lv]);if(t.hi>=2500)s.push('海拔高，注意保暖和高山症。');return s.join('');
}
// 日落時間（當地日期），用標準太陽位置公式
function sunset([la,lo],d=new Date){
  const R=Math.PI/180,J=Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5)+2440587.5+1-2451545.0008-.5,js=Math.round(J)-lo/360,M=(357.5291+.98560028*js)%360,C=1.9148*Math.sin(M*R)+.02*Math.sin(2*M*R),l=(M+C+282.9372)%360,tr=js+.0053*Math.sin(M*R)-.0069*Math.sin(2*l*R),D=Math.asin(Math.sin(l*R)*Math.sin(23.44*R)),w=Math.acos((Math.sin(-.833*R)-Math.sin(la*R)*Math.sin(D))/(Math.cos(la*R)*Math.cos(D)))/R;
  return new Date((tr+w/360+2451545-2440587.5)*864e5);
}
const clock=d=>d.toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',hour12:false});
const link=(u,s)=>`<a href="${u}" target="_blank" rel="noopener">${s}</a>`;
function checks(){
  const t=TRAILS[cur],e=$('ck');if(!e)return;const s=stat(t),o=[];
  $('al').innerHTML=s?`<div class="alert${s.y==3?' x':''}"><b>${esc(s.n)}${s.d?`（${esc(s.d)} 公告）`:''}</b>${esc(s.t)}</div>`:'';
  const page=t.src=='f'?link('https://recreation.forest.gov.tw/Trail/RT?tr_id='+encodeURIComponent(t.u.slice(1)),'看林業署公告'):'';
  const old=live&&Date.now()-live.at>36e5*3,at=live&&new Date(live.at);
  o.push(['路況',t.src!='f'?'這條步道沒有即時路況資料，請留意入口公告；豪雨或颱風後先不要去。':live?`${s?'有異動，詳見上方公告。':'林業署目前沒有封閉公告。'}<span class="note">${old?`離線資料，${at.getMonth()+1}/${at.getDate()} `:''}${clock(at)} 讀取。</span> ${page}`:`讀不到即時路況，請直接查公告。 ${page}`]);
  o.push(['天氣',link(t.t?'https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID='+t.t:'https://www.cwa.gov.tw/V8/C/W/County/index.html',t.t?`看${esc(t.a.slice(3).split(/[、,]/)[0])}天氣預報`:'看氣象署天氣預報')+(t.hi>=2000?'　'+link('https://www.cwa.gov.tw/V8/C/L/Mountain/Mountain.html','登山天氣'):'')]);
  const u=sunset(t.h[0]),r=round2(t);let q=`今天 ${clock(u)} 日落。`;
  if(r&&r<=600){const l=new Date(u-(r+60)*6e4),now=new Date;q+=l.getHours()<5||l.getDate()!=u.getDate()?'時間偏長，請清晨出發，並先查好撤退點。':now<l?`最晚 ${clock(l)} 出發，才能在日落前 1 小時${t.lp?'走完':'來回'}。`:`照這條的時間，今天出發會太晚，改天早點來。`}else if(r)q+='單日走不完，請規劃多日行程。';
  o.push(['日落',q]);
  if(t.hw>=.3)o.push(['入口',`車子到不了起點。圖上標的端點離最近的車道直線約 ${t.hw} 公里，要先走一段林道或其他步道。`]);
  if(t.pr)o.push(['申請',(t.pr==2?'高山或國家公園範圍，可能要申請入園和入山。':'可能經過山地管制區，出發前請確認要不要入山證。')+' '+link('https://hike.taiwan.gov.tw/','查登山申請')]);
  o.push(['求救','撥 112 或 119，報出座標。 '+(framed?'':'<button class="inl" type="button" data-a="sos">複製我現在的座標</button>')]);
  e.innerHTML=o.map(([a,b])=>`<li><b>${a}</b><div>${b}</div></li>`).join('');
}
function profile(p){
  const e=$('pf');if(!e)return;if(!p||p.length<4){e.hidden=true;return}e.hidden=false;
  const v=p.slice(1),s=e.querySelector('svg'),w=s.clientWidth||320,h=130,lo=Math.min(...v),hi=Math.max(...v),R=Math.max(hi-lo,40),X=i=>i/(v.length-1)*w,Y=z=>h-24-(z-lo)/R*(h-50),d=v.map((z,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(z).toFixed(1)).join('');
  const k=v.indexOf(hi),a=k<v.length*.2?'start':k>v.length*.8?'end':'middle';s.setAttribute('viewBox',`0 0 ${w} ${h}`);
  s.innerHTML=`<path d="${d}V${h-22}H0Z" fill="var(--l1)" fill-opacity=".22"/><path d="${d}" fill="none" stroke="var(--l1)" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${X(k)}" cy="${Y(hi)}" r="4" fill="var(--l1)"/><text x="${X(k)}" y="${Y(hi)-9}" text-anchor="${a}">最高 ${hi} 公尺</text><text x="0" y="${h-5}">起點 ${v[0]} 公尺</text><text x="${w}" y="${h-5}" text-anchor="end">${kk(p[0])}，${v.at(-1)} 公尺</text>`;
}
let map,lay={},watch,NETL={};
const LAY={m:'EMAP5_OPENDATA',p:'PHOTO2'},TILE=k=>`https://wmts.nlsc.gov.tw/wmts/${k}/default/GoogleMapsCompatible/{z}/{y}/{x}`;
window.NET=(k,s)=>{NETL[k]=s};
async function nets(){ // 周邊其他山徑：放大後才載入
  if(!map||framed||map.getZoom()<14)return lay.net?.remove();lay.net?.addTo(map);
  const m=map,b=m.getBounds();for(let i=Math.floor(b.getSouth()*10);i<=Math.floor(b.getNorth()*10);i++)for(let j=Math.floor(b.getWest()*10);j<=Math.floor(b.getEast()*10);j++){
    const k=i+'_'+j;if(!NETS.has(k)||lay.has[k])continue;lay.has[k]=1;
    if(!NETL[k])try{await js('net/'+k+'.js')}catch{lay&&delete lay.has[k];continue}
    if(m!=map)return;
    const L_=NETL[k].split('|').map(s=>{let a=0,b=0;return s.split(' ').map(q=>{const c=q.indexOf(',');a+=+q.slice(0,c);b+=+q.slice(c+1);return[i/10+a/2e4,j/10+b/2e4]})});
    L.polyline(L_,{color:'#6b4a1f',weight:1.6,opacity:.75,dashArray:'5 4',renderer:lay.cv,interactive:false}).addTo(lay.net)}
}
function stopWatch(){if(watch!=null)navigator.geolocation.clearWatch(watch);watch=null}
async function openMap(t,r){
  if(!window.L)try{await js('leaflet.js')}catch{$('mp').textContent='地圖載入失敗，請檢查網路。';return}
  if(TRAILS[cur]!=t||!$('mp'))return;
  map=L.map('mp',{zoomControl:true,attributionControl:true,maxZoom:18,minZoom:8});map.attributionControl.setPrefix(false).addAttribution('國土測繪中心｜© OpenStreetMap');
  map.createPane('bg').style.zIndex=100;lay={has:{},cv:L.canvas({padding:.3}),net:L.layerGroup()};
  // 離線或讀不到圖磚時，至少有自己的地形圖
  const all=r?[...r.L,...r.X]:[],pts=[...all.flat(),...t.h],bb=L.latLngBounds(pts).pad(.12);
  for(let i=Math.floor(bb.getSouth()*2);i<=Math.floor(bb.getNorth()*2);i++)for(let j=Math.floor(bb.getWest()*2);j<=Math.floor(bb.getEast()*2);j++)if(CELLS.has(i+'_'+j))L.imageOverlay(`map/t${i}_${j}.webp`,[[i/2,j/2],[i/2+.5,j/2+.5]],{pane:'bg'}).addTo(map);
  if(!framed)lay.b=L.tileLayer(TILE(LAY.m),{maxZoom:18,maxNativeZoom:15,crossOrigin:true}).addTo(map);
  map.fitBounds(bb,{maxZoom:16});map.on('moveend',nets);nets();
  if(all.length){L.polyline(all,{color:'#fff',weight:8,opacity:.9,interactive:false}).addTo(map);if(r.L.length)L.polyline(r.L,{color:'#d3352b',weight:4,interactive:false}).addTo(map);if(r.X.length)L.polyline(r.X,{color:'#d3352b',weight:4,dashArray:'2 8',interactive:false}).addTo(map)}
  t.h.forEach((p,i)=>L.marker(p,{icon:L.divIcon({className:'pin',iconSize:[26,26],html:i+1}),title:'入口 '+(i+1),keyboard:false}).addTo(map));
  if(J.has(t.u))L.marker(t.h[0],{icon:L.divIcon({className:'wentpin',iconSize:null,html:'去過 '+J.last(t.u)}),keyboard:false,interactive:false}).addTo(map);
}
const RN={0:'還查不到這條的路線軌跡，圖上只標入口。',2:'虛線是補接或推算的路段，請依現場指標行走。',3:'目前只有部分路線的軌跡，其餘請依現場指標。'};
async function open(i,push=1){
  const t=TRAILS[i],d=$('det');shut(1);cur=i;const on=fav.has(t.u),k=t.src=='c'&&!t.r;
  d.innerHTML=`<div class="dt"><button type="button" data-a="x" aria-label="返回清單">${ic('x')}</button><h2 id="dn">${esc(t.n)}</h2><button type="button" data-a="fav" aria-pressed="${on}" aria-label="收藏">${ic('s')}</button><button type="button" data-a="share" aria-label="分享">${ic('h')}</button></div>
<div id="mp" aria-label="步道路線圖"></div><div class="mb">${framed?'':`<button type="button" data-a="sat" aria-pressed="false">衛星影像</button><button type="button" data-a="loc" aria-pressed="false">我在哪裡</button><button type="button" data-a="off">存離線地圖</button>`}${t.r&&!framed?'<button type="button" data-a="gpx">下載 GPX</button>':''}</div>
<div class="db"><div id="al"></div><p class="note" id="rn">${k?'市府資料只有大約位置，沒有路線軌跡。':RN[t.r]||''}</p>
<dl class="fx"><div><dt>難度</dt><dd style="color:var(--l${t.lv})">${LV[t.lv]}<small>${esc(srcText(t))}</small></dd></div>
<div><dt>長度</dt><dd>${kk(t.k)}<small>${t.lp?'環狀，走一圈回到原點':'單程'}</small></dd></div>
<div><dt>時間</dt><dd>${t.mi?span(t):t.tm?esc(t.tm):'未提供'}<small>${t.mi?(t.mo?'市府公告，單程':(t.lp?'走一圈':'單程')+'，推估'+(t.tm?`；官方建議 ${esc(t.tm)}`:'')):t.tm?'官方建議':'沒有足夠資料推估'}</small></dd></div>
<div><dt>爬升</dt><dd>${t.up!=null&&t.r!=2?t.up+' 公尺':t.hi?t.hi-t.lo+' 公尺':'未提供'}<small>${t.hi?`${t.up!=null&&t.r!=2?'累計上坡':'高低差'}；海拔 ${t.lo??'?'}～${t.hi} 公尺`:''}</small></dd></div></dl>
<section class="pf" id="pf" hidden><h3>高度變化</h3><svg role="img" aria-label="沿主線的高度剖面圖"></svg></section>
${J.on?'<section id="jr"></section>':''}<section><h3>出發前確認</h3><ul class="ck" id="ck"></ul></section>
<section><h3>步道介紹</h3><p>${esc(intro(t))}</p>${t.d?`<p class="note">${t.ds?'摘自國家公園署簡介，內容較舊':t.src=='f'?'林業及自然保育署':'交通部觀光署'}</p>`:''}</section>
<section id="tr"></section>
<p class="note">${esc(t.a||'')}${t.st?`・離${esc(t.st[0])}直線 ${t.st[1]} 公里`:''}${t.pv?`・路面：${esc(t.pv)}`:''}${t.wc?'・市府標示部分路段適合輪椅':''}<br>${link('https://github.com/cslmedia/nearby-trails/issues/new?title='+encodeURIComponent('資料有誤：'+t.n+'（'+t.u+'）'),'回報資料錯誤')}（需要 GitHub 帳號）</p></div>
<div class="go"><a href="${G}dir/?api=1&destination=${t.h[0][0]},${t.h[0][1]}" target="_blank" rel="noopener" id="nav">導航到入口</a><a href="${G}search/?api=1&query=${encodeURIComponent(t.n+' '+(t.a||''))}" target="_blank" rel="noopener">查評論與照片</a></div>`;
  if(!d.open)d.showModal();d.scrollTop=0;checks();if(J.on)J.show(t);if(push)history.pushState({d:1},'','#t-'+t.u);
  // 有多個入口時，導航到離查詢位置最近的
  const h=[...t.h].sort((a,b)=>dist(st.p,a)-dist(st.p,b))[0];$('nav').href=`${G}dir/?api=1&destination=${h[0]},${h[1]}`;$('nav').textContent=t.hw>=.3?'導航到最近端點':t.h.length>1?`導航到入口 ${t.h.indexOf(h)+1}`:'導航到入口';
  await loadRT(cellOf(t));if(cur!=i)return;const r=route(t);profile(r?.p);
  if(r?.t||r?.e||r?.f)$('tr').innerHTML='<h3>怎麼去</h3>'+[r.e&&`起點：${esc(r.e[0])}<br>終點：${esc(r.e[1])}`,r.t&&esc(r.t),r.f&&'設施：'+esc(r.f)].filter(Boolean).map(x=>`<p>${x}</p>`).join('');
  openMap(t,r);
}
function shut(keep){stopWatch();if(J.on)J.hide();if(map){map.remove();map=null}cur=null;if(!keep&&$('det').open)$('det').close()}
function byHash(){const m=location.hash.match(/^#t-(\w+)$/),i=m?TRAILS.findIndex(t=>t.u==m[1]):-1;if(i>=0){if(cur!=i)open(i,0)}else if(cur!=null)shut()}
const back=()=>history.state?.d?history.back():(history.replaceState(null,'',location.pathname+location.search),shut());
$('det').addEventListener('cancel',e=>{e.preventDefault();back()});
async function copy(s,ok){try{await navigator.clipboard.writeText(s);toast(ok)}catch{toast(s)}}
const pos=()=>new Promise((a,b)=>navigator.geolocation?navigator.geolocation.getCurrentPosition(a,b,{enableHighAccuracy:true,timeout:15000}):b());
const ACT={
  x:back,
  fav(b,t){fav.has(t.u)?fav.delete(t.u):fav.add(t.u);b.setAttribute('aria-pressed',fav.has(t.u));toast(fav.has(t.u)?'已收藏，存在這支手機':'已取消收藏');draw()},
  async share(b,t){const url=location.origin+location.pathname+'#t-'+t.u,text=`${t.n}｜${LV[t.lv]}・${facts(t)}`;if(navigator.share&&!framed)try{await navigator.share({title:t.n,text,url});return}catch(e){if(e.name=='AbortError')return}copy(text+'\n'+url,'已複製，可以貼給朋友')},
  sat(b){if(!lay.b)return;const p=b.getAttribute('aria-pressed')!='true';b.setAttribute('aria-pressed',p);lay.b.remove();lay.b=L.tileLayer(TILE(p?LAY.p:LAY.m),{maxZoom:18,maxNativeZoom:p?18:15,crossOrigin:true}).addTo(map)},
  loc(b,t){
    if(watch!=null){stopWatch();b.setAttribute('aria-pressed',false);b.textContent='我在哪裡';lay.me?.remove();lay.me=null;return}
    if(!navigator.geolocation||!map)return toast('這個瀏覽器不支援定位');
    b.setAttribute('aria-pressed',true);b.textContent='定位中…';let first=1;const r=route(t),all=r?[...r.L,...r.X]:[];
    watch=navigator.geolocation.watchPosition(o=>{if(!map)return;const p=[o.coords.latitude,o.coords.longitude];if(!lay.me)lay.me=L.layerGroup([L.circle(p,{radius:o.coords.accuracy,color:'#1668d6',weight:1,fillOpacity:.12,interactive:false}),L.circleMarker(p,{radius:8,color:'#fff',weight:3,fillColor:'#1668d6',fillOpacity:1,interactive:false})]).addTo(map);
      const[c,m]=lay.me.getLayers();c.setLatLng(p).setRadius(o.coords.accuracy);m.setLatLng(p);
      const off=toLine(p,all);b.textContent=off==null?'停止定位':off<.04?'在路線上':`離路線 ${fk(Math.max(off,.01))}`;
      if(first){first=0;if(off!=null&&off<20)map.fitBounds(L.latLngBounds([...all.flat(),p]).pad(.1));else map.setView(p,15)}
    },e=>{stopWatch();b.setAttribute('aria-pressed',false);b.textContent='我在哪裡';toast(e.code==1?'沒有定位權限，請到瀏覽器設定允許':'定位失敗，請到空曠處再試')},{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
  },
  async off(b,t){ // 路線周邊 13～15 級圖磚
    if(!map||!('caches'in self))return toast('這個瀏覽器不能存離線地圖');
    const r=route(t),pts=r?[...r.L,...r.X].flat():[],bb=L.latLngBounds([...pts,...t.h]).pad(.15),u=[];
    for(const z of[12,13,14,15]){const N=2**z,x=l=>Math.floor((l+180)/360*N),y=l=>Math.floor((1-Math.asinh(Math.tan(l*Math.PI/180))/Math.PI)/2*N),q=[];for(let i=x(bb.getWest());i<=x(bb.getEast());i++)for(let j=y(bb.getNorth());j<=y(bb.getSouth());j++)q.push(TILE(LAY.m).replace('{z}',z).replace('{y}',j).replace('{x}',i));if(u.length+q.length>240)break;u.push(...q)}
    b.disabled=true;let ok=0,bad=0;try{const c=await caches.open('tiles'),own=await caches.open('files');for(const f of['leaflet.js','rt/'+cellOf(t)+'.js'])await own.add(f).catch(()=>{});
      for(let i=0;i<u.length;i+=6){await Promise.all(u.slice(i,i+6).map(async s=>{try{if(!await c.match(s)){const r=await fetch(s);if(!r.ok)throw 0;await c.put(s,r)}ok++}catch{bad++}}));b.textContent=`儲存中 ${Math.round((ok+bad)/u.length*100)}%`}
    }catch{bad=1}b.disabled=false;b.textContent=ok&&!bad?'已存離線地圖':'再存一次';toast(ok&&!bad?'存好了，沒訊號也能開這條路線':'有些圖沒存到，請在有網路時再試')},
  gpx(b,t){const r=route(t);if(!r)return toast('路線還沒載入，請稍後再試');
    const x=`<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="nearby-trails" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${esc(t.n)}</name></metadata>${t.h.map((p,i)=>`<wpt lat="${p[0]}" lon="${p[1]}"><name>入口 ${i+1}</name></wpt>`).join('')}<trk><name>${esc(t.n)}</name>${[...r.L,...r.X].map(g=>'<trkseg>'+g.map(p=>`<trkpt lat="${p[0].toFixed(5)}" lon="${p[1].toFixed(5)}"/>`).join('')+'</trkseg>').join('')}</trk></gpx>`;
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([x],{type:'application/gpx+xml'}));a.download=t.n.replace(/[\\/:*?"<>|]/g,'')+'.gpx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5e3);toast('GPX 可以匯入 Google 我的地圖或登山 app')},
  async sos(b){b.textContent='定位中…';try{const o=await pos(),s=`${o.coords.latitude.toFixed(5)}, ${o.coords.longitude.toFixed(5)}`;b.textContent=s;copy(`我的位置 ${s}（誤差約 ${Math.round(o.coords.accuracy)} 公尺）`,'已複製座標')}catch{b.textContent='定位失敗，再按一次'}}
};
$('det').onclick=e=>{if(e.target==$('det'))return back();const b=e.target.closest('[data-a]');if(b)ACT[b.dataset.a](b,TRAILS[cur])};
function toLine(p,ls){let m=1e9;const c=Math.cos(p[0]*Math.PI/180);for(const g of ls)for(let i=1;i<g.length;i++){const ax=(g[i-1][1]-p[1])*c,ay=g[i-1][0]-p[0],bx=(g[i][1]-p[1])*c,by=g[i][0]-p[0],dx=bx-ax,dy=by-ay,q=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));m=Math.min(m,Math.hypot(ax+q*dx,ay+q*dy))}return m<1e9?m*111.195:null}

function mode(m,run){
  st.mode=m;for(const b of $('mode').children)b.setAttribute('aria-pressed',b.dataset.m==m);
  $('loc').hidden=m!='manual';save();if(m=='auto'&&run)gps();
}
$('mode').onclick=e=>{const m=e.target.dataset.m;if(!m)return;mode(m,1);if(m=='manual'){say((st.home?'地圖中心：':'目前位置：')+st.name);$('place').focus()}};
$('r').oninput=e=>{st.r=fit(RMAX**(e.target.value/1e3));n=30;draw()};
// 方位圖手勢：單指拖動換中心，兩指縮放範圍；過程只重畫圖，放開才更新清單
let moved=0,drag=0,ges;const PT=new Map,R_=$('radar');
const live_=()=>{calc();range();redraw()};
const settle=()=>{n=30;st.name=near(st.p);say(st.home?`地圖中心：${st.name}，距離從這裡算`:'目前位置：'+st.name);draw()};
function grab(){const q=[...PT.values()],m=[0,1].map(i=>q.reduce((s,p)=>s+p[i],0)/q.length);ges=q.length?{m,p:st.p,r:st.r,d:q[1]?Math.hypot(q[0][0]-q[1][0],q[0][1]-q[1][1]):0}:null}
HIT.addEventListener('pointerdown',e=>{if(e.button||PT.size>1)return;if(!PT.size)drag=0;PT.set(e.pointerId,[e.clientX,e.clientY]);HIT.setPointerCapture(e.pointerId);grab()});
HIT.addEventListener('pointermove',e=>{
  if(!PT.has(e.pointerId))return;PT.set(e.pointerId,[e.clientX,e.clientY]);
  const q=[...PT.values()],mx=q.reduce((s,p)=>s+p[0],0)/q.length,my=q.reduce((s,p)=>s+p[1],0)/q.length,dx=mx-ges.m[0],dy=my-ges.m[1];
  if(!drag){if(q.length<2&&Math.hypot(dx,dy)<7)return;drag=q.length<2?1:2}
  if(q[1]&&ges.d)st.r=fit(ges.r*ges.d/Math.max(20,Math.hypot(q[0][0]-q[1][0],q[0][1]-q[1][1])));
  if(Math.hypot(dx,dy)>=7||drag==3){drag=3;const k=(Math.min(R_.clientWidth,R_.clientHeight)/2-18)/st.r*111.195;
    if(!st.home)st.home={p:st.p,name:st.name};moved=1;
    st.p=[Math.min(26.5,Math.max(21.7,ges.p[0]+dy/k)),Math.min(122.3,Math.max(118.1,ges.p[1]-dx/k/Math.cos(ges.p[0]*Math.PI/180)))]}
  live_();
});
const drop=e=>{if(!PT.delete(e.pointerId))return;grab();if(PT.size||!drag)return;if(drag==3)settle();else{n=30;draw()}};
for(const k of['pointerup','pointercancel'])HIT.addEventListener(k,drop);
const zoom=f=>{st.r=fit(st.r*f);n=30;draw()};let wt;
$('zi').onclick=()=>zoom(1/1.5);$('zo').onclick=()=>zoom(1.5);
$('bk').onclick=()=>go(st.home.p,st.home.name);
$('rad').addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();st.r=fit(st.r*Math.exp(Math.max(-60,Math.min(60,e.deltaY))*.006));live_();clearTimeout(wt);wt=setTimeout(()=>{n=30;draw()},250)},{passive:false});
$('pre').onclick=e=>{if(e.target.dataset.r){st.r=+e.target.dataset.r;n=30;draw()}};
const tog=(k,v)=>{st[k]=st[k].includes(v)?st[k].filter(x=>x!=v):[...st[k],v];n=30;draw()};
$('lv').onclick=e=>{const b=e.target.closest('button');if(b)tog('lv',+b.dataset.v)};
$('fl').onclick=e=>{const b=e.target.closest('button');if(b)tog('f',b.dataset.f)};
$('sort').onchange=e=>{st.sort=e.target.value;n=30;draw()};
$('more').onclick=()=>{n+=30;draw()};
$('list').onclick=e=>{const b=e.target.closest('[data-o]');if(b)open(+b.dataset.o)};
$('pk').onclick=()=>pick!=null&&open(pick);
HIT.onclick=e=>{if(drag)return;const b=$('radar').getBoundingClientRect();let m=26,k=null;for(const c of $('radar').querySelectorAll('[data-i]')){const d=Math.hypot(+c.getAttribute('cx')-(e.clientX-b.left),+c.getAttribute('cy')-(e.clientY-b.top));if(d<m){m=d;k=+c.dataset.i}}pick=k;peek();radar()};
if(J.on)J.init({T:TRAILS,draw,open,toast});else st.f=st.f.filter(k=>k!='w');
say((st.home?'地圖中心：':'目前位置：')+st.name);draw();MAP(...MAP0);
const ro=new ResizeObserver(redraw);ro.observe($('radar'));
addEventListener('popstate',byHash);addEventListener('hashchange',byHash);byHash();
// 內嵌在 claude.ai 時瀏覽器不給定位；獨立網站預設自動定位。點分享連結進來的人先看步道，不急著要定位
mode(framed?'manual':st.mode||'auto',cur==null);
if(!framed)loadLive();
// 加到主畫面：能直接安裝就跳安裝視窗，不能的顯示步驟
{
  const ua=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1),and=/Android/.test(ua),inapp=/Line\/|FBAN|FBAV|Instagram/i.test(ua);
  const on=matchMedia('(display-mode: standalone)').matches||navigator.standalone,b=$('add');let ask=null;
  b.hidden=!!on||framed;if(!ios&&!and)b.textContent='加到桌面';
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();ask=e});
  addEventListener('appinstalled',()=>{b.hidden=true;toast('加好了，之後點圖示就能開')});
  const steps=()=>inapp?['點右上角或右下角的選單。',`選「用${ios?'Safari':'Chrome'}開啟」或「用預設瀏覽器開啟」。`,'在瀏覽器裡再按一次「加到主畫面」。']
    :ios?['點瀏覽器的「分享」按鈕（方框加向上箭頭）。找不到的話，先點「⋯」。','往下滑，選「加入主畫面」。','按右上角「加入」。']
    :and?['點瀏覽器右上角的「⋮」選單。','選「加到主畫面」或「安裝應用程式」。','按「安裝」或「新增」。']
    :/Macintosh/.test(ua)&&!/Chrome|Firefox/.test(ua)?['點上方選單列的「檔案」。','選「加入 Dock」。','按「加入」。']
    :/Firefox/.test(ua)?['Firefox 不一定支援安裝網站，建議改用 Chrome 或 Edge 開啟這一頁。','再按一次「加到桌面」。']
    :['點瀏覽器右上角的選單。','Chrome 選「投放、儲存及分享」，Edge 選「更多工具」或「應用程式」。','選「安裝」這個網站，圖示會出現在桌面或開始功能表。'];
  b.onclick=async()=>{
    if(ask){const e=ask;ask=null;e.prompt();const c=await e.userChoice;if(c.outcome=='accepted')b.hidden=true;return}
    $('ht').textContent=b.textContent;$('hs').innerHTML='<ol>'+steps().map(s=>`<li>${s}</li>`).join('')+'</ol>';$('how').showModal();
  };
  $('hx').onclick=()=>$('how').close();$('how').onclick=e=>{if(e.target==$('how'))$('how').close()};
}
if('serviceWorker'in navigator&&!framed&&isSecureContext)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
