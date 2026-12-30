'use strict';
// ---------- pomůcky ----------
const $=id=>document.getElementById(id);
function el(tag,props,...kids){const e=document.createElement(tag);for(const[k,v]of Object.entries(props||{})){if(v==null||v===false)continue;
  if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='value')e.value=v;else e.setAttribute(k,v===true?'':v)}
  for(const c of kids.flat(Infinity))if(c!=null&&c!==false)e.append(c);return e}
function sv(tag,a,...kids){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const[k,v]of Object.entries(a||{}))if(v!=null)e.setAttribute(k,v);e.append(...kids);return e}
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const dt=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d,12)};
const plus=(s,n)=>{const d=dt(s);d.setDate(d.getDate()+n);return iso(d)};
const dnes=()=>iso(new Date());
const cz=(n,d=1)=>n==null?'–':Number(n).toLocaleString('cs-CZ',{maximumFractionDigits:d});
const kratce=s=>{const d=dt(s);return `${d.getDate()}. ${d.getMonth()+1}.`};
const datum=s=>`${kratce(s)} ${s.slice(0,4)}`;
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const dni=n=>n===1?'den':n>=2&&n<=4?'dny':'dní';
const ls={get:k=>{try{return sessionStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{sessionStorage.setItem(k,v)}catch{}},del:k=>{try{sessionStorage.removeItem(k)}catch{}}};

// ---------- úložiště: localhost = soubor v počítači, jinak soukromý repozitář ----------
const LOCAL=['localhost','127.0.0.1'].includes(location.hostname);
let pristup=null,sha=null;
const toB64=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)};
const fromB64=s=>Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0));
class Konflikt extends Error{}
class Neplatny extends Error{}
async function nacti(){
  if(LOCAL){const r=await fetch('/api/data',{cache:'no-store'});if(!r.ok)throw Error('Data se nepodařilo načíst');sha=r.headers.get('X-Verze');return r.json()}
  const r=await fetch(`https://api.github.com/repos/${pristup.repo}/contents/zdravi.json?t=${Date.now()}`,{cache:'no-store',headers:{Authorization:`Bearer ${pristup.token}`,Accept:'application/vnd.github+json'}});
  if(r.status===401)throw new Neplatny('Přístupový klíč vypršel nebo byl zrušen');if(!r.ok)throw Error(`GitHub odpověděl chybou ${r.status}`);
  const j=await r.json();sha=j.sha;return JSON.parse(new TextDecoder().decode(fromB64(j.content)))}
async function odesli(doc){
  const text=JSON.stringify(doc,null,1);let r;
  if(LOCAL)r=await fetch('/api/data',{method:'PUT',headers:{'Content-Type':'application/json','X-Verze':sha},body:text});
  else r=await fetch(`https://api.github.com/repos/${pristup.repo}/contents/zdravi.json`,{method:'PUT',headers:{Authorization:`Bearer ${pristup.token}`,Accept:'application/vnd.github+json'},body:JSON.stringify({message:'Zápis z webu',content:toB64(new TextEncoder().encode(text)),sha})});
  if(r.status===409||r.status===412)throw new Konflikt();if(!r.ok)throw Error(`Uložení selhalo (${r.status})`);
  const j=await r.json();sha=LOCAL?j.verze:j.content.sha}

// ---------- stav a zápis ----------
let doc=null,ukazka=false,moje=null,den=dnes(),tab='dnes';
let fronta=[],casovac=null,uklada=false;
function stav(t,err){$('stav').textContent=t;$('stav').className=err?'err':''}
const D=(d=den)=>doc.dny[d]||{};              // ruční zápis
const G=(d=den)=>doc.garmin?.dny?.[d]||{};    // z Garminu
const V=(d=den)=>({...G(d),...D(d)});         // dohromady, ruční zápis má přednost
const dnySDaty=()=>[...new Set([...Object.keys(doc.dny),...Object.keys(doc.garmin?.dny||{})])].sort();
const maGarmin=()=>!!doc.garmin?.stazeno;
function proved(x,z){if(z.typ==='den'){const o=x.dny[z.den]||(x.dny[z.den]={});if(z.hodnota==null||z.hodnota===''||(Array.isArray(z.hodnota)&&!z.hodnota.length))delete o[z.pole];else o[z.pole]=z.hodnota;if(!Object.keys(o).length)delete x.dny[z.den]}
  else if(z.typ==='web'){const w=x.web||(x.web={});if(z.hodnota==null||z.hodnota==='')delete w[z.klic];else w[z.klic]=z.hodnota}
  else if(z.typ==='jidelnicek'){const w=x.web||(x.web={}),p=w.jidelnicek||(w.jidelnicek={});for(const[d,o]of Object.entries(z.dny))p[d]={...p[d],...o};for(const d of Object.keys(p))if(d<plus(dnes(),-14))delete p[d]}
  else if(z.typ==='krev')x.krev.push(z.zaznam);
  else if(z.typ==='krev-smaz'){const s=JSON.stringify(z.zaznam);const i=x.krev.findIndex(k=>JSON.stringify(k)===s);if(i>=0)x.krev.splice(i,1)}
  else if(z.typ==='potravina'&&!x.potraviny.includes(z.nazev))x.potraviny.push(z.nazev)}
function zmen(z,cekat=1200){proved(doc,z);if(ukazka)return;fronta.push(z);stav('Neuloženo…');clearTimeout(casovac);casovac=setTimeout(uloz,cekat)}
function uprav(pole,hodnota,prekresli=true){zmen({typ:'den',den,pole,hodnota});if(prekresli)kresli()}
async function uloz(){if(uklada||!fronta.length)return;uklada=true;clearTimeout(casovac);stav('Ukládám…');const n=fronta.length;
  try{for(let i=0;;i++){const cerstve=await nacti();fronta.slice(0,n).forEach(z=>proved(cerstve,z));
      try{await odesli(cerstve);fronta.splice(0,n);fronta.forEach(z=>proved(cerstve,z));if(ukazka)moje=cerstve;else doc=cerstve;break}catch(e){if(!(e instanceof Konflikt)||i>=4)throw e}}
    stav(fronta.length?'Neuloženo…':'Uloženo')}
  catch(e){stav(`${e instanceof Konflikt?'Data se právě mění jinde':e.message}. Zkusím to znovu.`,true);casovac=setTimeout(uloz,15000)}
  finally{uklada=false}
  if(fronta.length&&!$('stav').className){casovac=setTimeout(uloz,1200)}}
addEventListener('beforeunload',e=>{if(fronta.length){uloz();e.preventDefault()}});
document.addEventListener('visibilitychange',async()=>{if(document.hidden){uloz();return}
  if(doc&&!ukazka&&!fronta.length&&!uklada&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){try{const n=await nacti();if(!fronta.length&&!ukazka){doc=n;kresli();obnovNoc()}}catch{}}});

// ---------- grafy ----------
const tip=$('tip');
function ukazTip(ev,radky){tip.replaceChildren(...radky);tip.hidden=false;const r=tip.getBoundingClientRect();let x=ev.clientX+14,y=ev.clientY-r.height-12;if(x+r.width>innerWidth-8)x=ev.clientX-r.width-14;if(y<8)y=ev.clientY+16;tip.style.left=Math.max(8,x)+'px';tip.style.top=y+'px'}
const skryjTip=()=>{tip.hidden=true};addEventListener('scroll',skryjTip,{passive:true});
function kroky_osy(a,b){const s0=(b-a)/4,p=10**Math.floor(Math.log10(s0)),s=[1,2,2.5,5,10].map(m=>m*p).find(x=>x>=s0-1e-9);const o=[];for(let v=Math.ceil(a/s-1e-9)*s;v<=b+1e-9;v+=s)o.push(+v.toFixed(6));return o}
// body: [{x:Date-ms, popis, v:[...]}]; typ 'cary'|'sloupce'
function graf(host,{body,serie,typ,ymin,ymax,pasmo,cil,dilky,jedn='',des=1}){
  const W=Math.max(260,host.clientWidth),H=190,L=38,R=cil?14:34,T=16,B=24,iw=W-L-R,ih=H-T-B,n=body.length;
  const vs=body.flatMap(b=>b.v).filter(v=>v!=null),ref=[...(pasmo||[]),...(cil?[cil.v]:[])];
  let lo=ymin??Math.min(...vs,...ref),hi=ymax??Math.max(...vs,...ref);if(ymin==null){const p=(hi-lo||1)*.15;lo-=p;hi+=p}else if(ymax==null)hi+=(hi-lo||1)*.08;
  const y=v=>T+ih-(v-lo)/(hi-lo)*ih,bw=iw/n,x=i=>L+bw*(i+.5);
  const s=sv('svg',{viewBox:`0 0 ${W} ${H}`,height:H,role:'img','aria-label':serie.map(z=>z.nazev).join(', ')});
  if(pasmo)s.append(sv('rect',{x:L,y:y(pasmo[1]),width:iw,height:Math.max(1,y(pasmo[0])-y(pasmo[1])),fill:'var(--ink)',opacity:.08}));
  for(const t of dilky||kroky_osy(lo,hi))s.append(sv('line',{x1:L,x2:L+iw,y1:y(t),y2:y(t),stroke:'var(--ink)','stroke-opacity':.18}),sv('text',{x:L-7,y:y(t)+4,'text-anchor':'end'},cz(t,2)));
  const krok=Math.max(1,Math.ceil(n/Math.max(2,Math.floor(iw/58))));
  for(let i=n-1;i>=0;i-=krok)s.append(sv('text',{x:x(i),y:H-6,'text-anchor':'middle'},body[i].osa));
  if(typ==='sloupce'){const w=Math.max(1,Math.min(24,bw-2));body.forEach((b,i)=>{const v=b.v[0];if(v==null)return;const h=y(lo)-y(v),r=Math.min(4,w/2,Math.max(0,h));
      if(h<=.5){s.append(sv('rect',{x:x(i)-w/2,y:y(lo)-2,width:w,height:2,fill:serie[0].barva}));return}
      s.append(sv('path',{d:`M${x(i)-w/2} ${y(lo)}v${-(h-r)}q0 ${-r} ${r} ${-r}h${w-2*r}q${r} 0 ${r} ${r}v${h-r}z`,fill:serie[0].barva}))})}
  if(cil){s.append(sv('line',{x1:L,x2:L+iw,y1:y(cil.v),y2:y(cil.v),stroke:'var(--ink)','stroke-width':1.5,'stroke-dasharray':'6 4'}),sv('text',{x:L+iw,y:y(cil.v)-6,'text-anchor':'end',style:'fill:var(--ink);paint-order:stroke;stroke:var(--pole);stroke-width:5px;stroke-linejoin:round'},cil.popis))}
  if(typ==='cary'){const konce=[];serie.forEach((z,k)=>{const pts=body.map((b,i)=>b.v[k]==null?null:[x(i),y(b.v[k]),b.v[k]]).filter(Boolean);if(!pts.length)return;
      s.append(sv('path',{d:'M'+pts.map(p=>p[0]+' '+p[1]).join('L'),fill:'none',stroke:z.barva,'stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round'}));
      (n<=14||pts.length<=10?pts:[pts.at(-1)]).forEach(p=>s.append(sv('circle',{cx:p[0],cy:p[1],r:4,fill:z.barva,stroke:'var(--pole)','stroke-width':2})));konce.push(pts.at(-1))});
    const ys=konce.map(p=>p[1]).sort((a,b)=>a-b);if(ys.every((v,i)=>!i||v-ys[i-1]>=13))konce.forEach(p=>s.append(sv('text',{class:'v',x:Math.min(p[0]+8,W-26),y:p[1]+4},cz(p[2],des))))}
  const vlas=sv('line',{y1:T,y2:T+ih,stroke:'var(--ink)',opacity:0});s.append(vlas);
  const hit=sv('rect',{x:L,y:0,width:iw,height:H,fill:'transparent'});s.append(hit);
  const plne=body.map((b,i)=>b.v.some(v=>v!=null)?i:-1).filter(i=>i>=0);
  hit.addEventListener('pointermove',ev=>{const r=s.getBoundingClientRect(),px=(ev.clientX-r.left)*W/r.width;const i=plne.reduce((a,b)=>Math.abs(x(b)-px)<Math.abs(x(a)-px)?b:a);
    vlas.setAttribute('x1',x(i));vlas.setAttribute('x2',x(i));vlas.setAttribute('opacity',.6);
    ukazTip(ev,[el('div',{class:'sub'},body[i].popis),...serie.map((z,k)=>el('div',{},el('span',{class:'key',style:`background:${z.barva}`}),el('b',{},body[i].v[k]==null?'–':cz(body[i].v[k],des)+(jedn?' '+jedn:'')),serie.length>1?' '+z.nazev:'')),cil&&el('div',{class:'sub'},cil.popis)].filter(Boolean))});
  hit.addEventListener('pointerleave',()=>{skryjTip();vlas.setAttribute('opacity',0)});
  host.replaceChildren(s)}

// ---------- společné kousky ----------
const BARVY=['var(--g1)','var(--g2)','var(--g3)'];
const kresba=(d,w,vb='0 0 48 48',tah=1.7,cls)=>{const[,,a,b]=vb.split(' ').map(Number);return sv('svg',{'aria-hidden':'true',class:'kresba'+(cls?' '+cls:''),width:w,height:Math.round(w*b/a),viewBox:vb,'stroke-width':tah},sv('path',{d}))};
const ikona=(n,w=32,tah=1.7)=>kresba(KRESBY.ikony[n],w,undefined,tah);
const kytka=(u,w,tah)=>kresba(KRESBY.kytky[u],w,'0 0 48 64',tah);
const W=()=>doc.web||{};
const web=(klic,hodnota)=>zmen({typ:'web',klic,hodnota});
const cas=h=>{const m=Math.round(h*60);return `${Math.floor(m/60)} h ${m%60} min`};
const malym=s=>s[0].toLowerCase()+s.slice(1);
// kroky a stres z hodinek platí za den, až když se stáhly po jeho konci; do té doby se s ničím nesrovnávají
const DENNI=['kroky','stres_telo'],cely=d=>ukazka?d<dnes():!!doc.garmin?.stazeno&&iso(new Date(doc.garmin.stazeno))>d;
const castDne=(d,p)=>DENNI.includes(p)&&D(d)[p]==null&&G(d)[p]!=null&&!cely(d);
const H=(d,p)=>castDne(d,p)?null:V(d)[p]??null;
const hodnoty=(dny,p)=>dny.map(d=>H(d,p)).filter(v=>v!=null);
const posledni=(n,konec=dnes())=>Array.from({length:n},(_,i)=>plus(konec,i-n+1));
const denSlovy=d=>d===dnes()?'dnes':d===plus(dnes(),-1)?'včera':kratce(d);
const btn=(text,onclick,cls='plny')=>el('button',{type:'button',class:cls,onclick},text);
const velikost=t=>t.length<=18?'h1 obri':'h1 velky';
const nadpis=(t,cls)=>el('h1',{class:cls||velikost(t),tabindex:-1},t);
function garminPotiz(){const g=doc.garmin;if(!g||ukazka)return null;const stari=g.stazeno?(Date.now()-new Date(g.stazeno))/864e5:0;if(!g.chyba&&stari<2)return null;if(g.chyba&&stari<1.2&&!/klíč/i.test(g.chyba))return null;
  return `Garmin se nestahuje${g.stazeno?`, poslední data jsou z ${datum(iso(new Date(g.stazeno)))}`:''}. Napiš do chatu „oprav Garmin“.`}

// ---------- zápis ťukáním (záloha za chat) ----------
const OTAZKY=[['energie','Energie','Kolik máš energie?',[['Hodně',9],['Dost',7],['Tak napůl',5],['Málo',3],['Skoro žádná',1]]],
  ['nalada','Nálada','Jaká je nálada?',[['Skvělá',9],['Dobrá',7],['Ujde to',5],['Horší',3],['Mizerná',1]]],
  ['bolest_hlavy','Hlava','Bolí tě hlava?',[['Nebolí',0],['Trochu',1],['Středně',3],['Hodně',4],['Nejde fungovat',5]]],
  ['nafouklost','Břicho','Co břicho?',[['V klidu',0],['Trochu nafouklé',1],['Středně',3],['Hodně',4],['Nejhorší',5]]]];
const nejbliz=(volby,v)=>volby.reduce((a,b)=>Math.abs(b[1]-v)<Math.abs(a[1]-v)?b:a);
const slovne=(q,v)=>malym(nejbliz(q[3],v)[0]);
function souhrnDne(k){const d=D(k),o=OTAZKY.filter(q=>d[q[0]]!=null).map(q=>`${malym(q[1])}: ${slovne(q,d[q[0]])}`);
  if(d.stres!=null)o.push(`stres: ${d.stres} z 10`);if(d.jidlo?.length)o.push(d.jidlo.map(malym).join(', '));else if(d.jidlo_ne?.length)o.push('nic z podezřelých jídel');if(d.voda!=null)o.push(`voda: ${d.voda}×`);if(d.vaha!=null)o.push(`váha: ${cz(d.vaha)} kg`);if(d.sport||d.sport_min)o.push(`pohyb: ${[d.sport,d.sport_min&&d.sport_min+' min'].filter(Boolean).join(', ')}`);if(d.tlak_sys)o.push(`tlak: ${d.tlak_sys}/${d.tlak_dia??'–'}`);if(d.doplnky?.length)o.push(`doplňky: ${d.doplnky.length}`);if(d.poznamka)o.push(d.poznamka);
  const t=o.join(' · ');return t&&t[0].toUpperCase()+t.slice(1)}
let krok=0;
function zapisDen(d){den=d;krok=0;jdi('zapis')}
function dalKrok(n){krok=n;kresli();scrollTo(0,0)}
function strZapis(){const kdy=den===dnes()?'Dnes':datum(den),hlava=vpravo=>el('div',{class:'lista'},btn('Zpět',()=>krok?dalKrok(krok-1):history.back(),'odkaz'),el('b',{},vpravo));
  if(krok<4){const[pole,,otazka,volby]=OTAZKY[krok],v=D()[pole],ted=v==null?null:nejbliz(volby,v);
    return el('div',{class:'zapis'},el('div',{class:'okraj'},hlava(`${kdy}, ${krok+1} ze 4`),nadpis(otazka,'h1')),el('div',{class:'pruhy'},volby.map((x,i)=>el('button',{type:'button','aria-pressed':String(x===ted),onclick:()=>{if(x===ted)uprav(pole,null);else{uprav(pole,x[1],false);dalKrok(krok+1)}}},kytka(i,66,1.05),el('span',{},x[0]),x===ted&&el('small',{},'vybráno')))),
      btn('Přeskočit',()=>dalKrok(krok+1),'odkaz preskoc'))}
  const d=D(),dopl=doc.doplnky.map(x=>x.nazev),min=Object.keys(doc.dny).filter(x=>x<den&&doc.dny[x].doplnky).sort().at(-1);
  const jine=el('input',{class:'txt',placeholder:'Jiné jídlo nebo pití','aria-label':'Přidat jiné jídlo nebo pití',maxlength:60,enterkeyhint:'done',onkeydown:e=>{if(e.key==='Enter'){const t=e.target.value.trim();if(!t)return;zmen({typ:'potravina',nazev:t});uprav('jidlo',[...new Set([...(D().jidlo||[]),t])])}}});
  const vaha=el('input',{class:'txt kratky',id:'f-vaha',inputmode:'decimal',autocomplete:'off',placeholder:'kg',value:d.vaha==null?'':cz(d.vaha),oninput:()=>vaha.setCustomValidity(''),onchange:()=>{const t=vaha.value.trim().replace(',','.');if(!t)return uprav('vaha',null,false);const n=Number(t);if(!isFinite(n)||n<30||n>250){vaha.setCustomValidity('Zadej číslo 30–250');vaha.reportValidity();return}uprav('vaha',+n.toFixed(1),false)}});
  return el('div',{class:'okraj sloupec cely'},hlava(kdy),nadpis(den===dnes()?'Co z toho jsi dnes jedl?':'Co z toho jsi ten den jedl?','h1'),el('p',{},'Ťukni na to, co jsi měl.'),cipy('jidlo',[...new Set([...doc.potraviny,...(d.jidlo||[])])]),jine,
    el('details',{open:vic||null,ontoggle:e=>{vic=e.target.open}},el('summary',{},'Voda, váha, doplňky, poznámka'),
      el('div',{class:'radek'},el('b',{},'Voda, sklenice'),el('span',{class:'krokovac'},btn('−',()=>uprav('voda',d.voda>1?d.voda-1:null),'obrys maly'),el('b',{'aria-live':'polite'},String(d.voda??0)),btn('+',()=>uprav('voda',Math.min(30,(d.voda||0)+1)),'obrys maly'))),
      el('div',{class:'radek'},el('label',{for:'f-vaha'},el('b',{},'Váha')),vaha),
      el('div',{class:'radek'},el('b',{},'Doplňky'),min&&btn('Jako minule',()=>uprav('doplnky',[...doc.dny[min].doplnky]),'obrys maly')),cipy('doplnky',dopl),
      el('textarea',{class:'txt','aria-label':'Poznámka',placeholder:'Poznámka',maxlength:2000,onchange:e=>uprav('poznamka',e.target.value.trim(),false)},d.poznamka||'')),
    el('div',{class:'dole'},btn('Hotovo, zbytek jsem nejedl',()=>{uprav('jidlo_ne',doc.potraviny.filter(n=>!(D().jidlo||[]).includes(n)),false);den=dnes();history.back()},'plny vysoky'),btn('Hotovo, zbytkem si nejsem jistý',()=>{uprav('jidlo_ne',null,false);den=dnes();history.back()},'odkaz stred')))}
let vic=false;
function cipy(pole,seznam){const v=D()[pole]||[];return el('div',{class:'cipy'},seznam.map(n=>{const on=v.includes(n);return el('button',{type:'button',class:'cip','aria-pressed':String(on),onclick:()=>uprav(pole,on?v.filter(x=>x!==n):[...v,n])},n)}))}

// ---------- DNES: jedna věc ----------
const hodinyKysliku=d=>[...String(G(d).kyslik_hodiny||'').matchAll(/(\d\d):00\s+(\d+)/g)].map(m=>+m[2]);
const nizkeNoci=dny=>dny.filter(d=>hodinyKysliku(d).some(v=>v<90)).length;
const ALKOHOL=/pivo|alkohol|rum|víno|vodka|gin/i;
function vecNaDnes(){const t=dnes(),v=plus(t,-1),kl=hodnoty([...posledni(3)],'spanek'),noci=nizkeNoci(posledni(7)),res=W().kyslik_vyreseno;
  if(noci>=2&&!res)return{klic:'kyslik',nadpis:'Ukaž noční kyslík lékaři',proc:`Klesl ti pod 90 % ${noci<5?'ve':'v'} ${noci} z posledních 7 nocí. Hodinky se můžou plést, nech to ověřit.`,navic:'Dušnost nebo bolest na hrudi: volej 155.',ano:'Zavolám',ne:'Už je to vyřešené',vyres:true};
  if(V(t).spanek<6||(kl.length>=2&&mean(kl)<6.5))return{klic:'spanek',nadpis:'Do 22:30 v posteli',proc:V(t).spanek<6?`Dnes jsi spal jen ${cas(V(t).spanek)}.`:`Poslední noci spíš v průměru jen ${cas(mean(kl))}.`};
  if((D(v).jidlo||[]).some(x=>ALKOHOL.test(x)))return{klic:'alkohol',nadpis:'Dnes bez alkoholu',proc:'Včera sis ho dal. Dopřej tělu jednu klidnou noc.'};
  const st=hodnoty(posledni(14,plus(v,-1)),'stres_telo');if(st.length>=7&&H(v,'stres_telo')>=mean(st)+10)return{klic:'stres',nadpis:'Vypni na 20 minut',proc:`Hodinky včera naměřily stres ${V(v).stres_telo}, obvykle máš ${cz(mean(st),0)}.`};
  if(!A().trenink?.tyden&&H(v,'kroky')!=null&&V(v).kroky<4000)return{klic:'chuze',nadpis:'Projdi se 20 minut',proc:`Včera jsi měl jen ${cz(V(v).kroky,0)} kroků. Stačí pomalu.`};
  if(!A().trenink?.tyden)return{klic:'nic',nadpis:'Dnes nic nemusíš',proc:'V datech teď nic nevyčnívá.'};
  const{u,veta}=rozhodni();return{klic:'nic',nadpis:['Dnes podle plánu','Dnes zlehka','Dnes odpočívej'][u],proc:veta}}
const kvete=d=>{const v=[D(d).energie,D(d).nalada].filter(x=>x!=null);return v.length?Math.max(0,Math.min(4,Math.round((9-mean(v))/2))):null};
const SLOVY=['výborně','dobře','ujde to','hůř','špatně'],ODSTIN=['salvej','salvej','horcice','ruzova','ruzova'];
function pruhDnu(){return el('button',{type:'button',class:'tyden','aria-label':'Posledních 7 dní, otevřít podrobná data',onclick:()=>{cast='tyden';jdi('data')}},posledni(7).map(d=>{const u=kvete(d),ma=Object.keys(D(d)).length>0,dn=d===dnes();
  return el('span',{class:'den'+(dn?' ted':''),title:`${datum(d)}: ${u!=null?SLOVY[u]:ma?'zapsáno':'bez zápisu'}`},el('i',{class:u!=null?ODSTIN[u]:ma?'piskova':dn?'ceka':'prazdny'},u!=null?kytka(u,26,2.2):ma?ikona('fajfka',26,2.4):null),dt(d).toLocaleDateString('cs-CZ',{weekday:'short'}).replace(/^./,c=>c.toUpperCase())+' '+dt(d).getDate())}))}
// ---------- ranní přehled: plán dne pod hlavní věcí. Osobní plán (doplňky, jídla, trénink, kontroly) je jen v soukromých datech ----------
const A=()=>doc.asistent||{};
const denVTydnu=d=>dt(d).getDay()||7;
// porovnání dnešní noci s vlastními předchozími dny: 1 lepší, -1 horší, 0 obvyklé, null málo dat
function vuci(pole,d,vyssiLepsi){const v=H(d,pole),p=hodnoty(posledni(30,plus(d,-1)),pole);if(v==null||p.length<5)return null;const m=median(p),mez=Math.max(ODCHYLKA[pole],1.5*median(p.map(x=>Math.abs(x-m))));return Math.abs(v-m)<=mez?0:(v>m)===vyssiLepsi?1:-1}
// stav: jen z těla (HRV, klidový tep, hodně krátká noc). Samotná délka spánku nestačí, pak je 'nevim'
function stavNoci(d){const sp=V(d).spanek;if(sp==null||(G(d).hrv==null&&D(d).spanek==null))return null;const h=vuci('hrv',d,true),t=vuci('tep_klid',d,false),telo=[h,t].filter(x=>x!=null),zle=telo.filter(x=>x===-1).length;
  return{sp,h,t,stav:sp<6||zle===2?'unava':sp<7||zle===1?'opatrne':telo.length===2?'ok':'nevim'}}
function vetaTela(n){const zle=[n.h===-1&&'nižší HRV',n.t===-1&&'vyšší klidový tep'].filter(Boolean);
  return`${n.sp<7?'Spánku bylo málo. ':''}${zle.length?`Oproti obvyklu ${zle.join(' a ')}.`:n.stav==='nevim'?'Podle samotné délky nepoznám, jak je tělo odpočaté.':'HRV a klidový tep nejsou horší než obvykle.'}`}
// ROZHODNUTÍ DNE: 0 podle plánu, 1 zlehka, 2 volno.
// 1) Platí horší z obou stran, tělo (hodinky) a dnešní pocit. 2) Špatný pocit dobré hodinky nepřebijí. 3) Dobrý pocit po špatné noci zmírní volno jen na "zlehka".
// 4) Včerejší pocit ubere nejvýš na "zlehka". 5) Co chybí, to se řekne a nedomýšlí.
const spojA=l=>l.length<2?l.join(''):l.slice(0,-1).join(', ')+' a '+l.at(-1);
// z poznámky jen jasná slova o tom, jak mu je; věta s "ne" se přeskočí. [ubrat, co říct]
const ZPOZNAMKY=[[/všechno (ho |mě |tě )?bolí|bolí (ho |mě |tě )?(všechno|celé tělo)/,2,'všechno tě bolí'],[/je (mu|mi|ti) zima|zimnic|třes(e|ou) se/,2,'je ti zima'],[/horečk|teplot[au]/,2,'píšeš o teplotě'],[/unaven|únav|vyčerpan/,1,'jsi unavený'],[/vyspal (se |jsem se |ses )?(špatně|blbě)|(špatně|blbě) (se )?(vyspal|spal)/,1,'špatně ses vyspal']];
const zPoznamky=d=>{const v=(D(d).poznamka||'').toLowerCase().split(/[.,;\n]/).filter(x=>!/(^|\s)(ne|není|nejsem|bez|už ne)(\s|$)|nebol|neunaven|včera/.test(x));return ZPOZNAMKY.filter(([re])=>v.some(x=>re.test(x)))};
function rozhodni(){const t=dnes(),v=plus(t,-1),n=stavNoci(t),d=D(t),telo={unava:2,opatrne:1,ok:0}[n?.stav]??null,proc=[];
  let pocit=[d.energie,d.nafouklost,d.bolest_hlavy].some(x=>x!=null)?0:null;const potiz=(m,x)=>{pocit=Math.max(pocit??0,m);proc.push(x)};
  if(d.energie<=2)potiz(2,'energie je skoro na nule');else if(d.energie<=4)potiz(1,'energie je nízká');
  if(d.nafouklost>=4)potiz(2,'břicho tě hodně trápí');else if(d.nafouklost>=3)potiz(1,'trápí tě břicho');
  if(d.bolest_hlavy>=4)potiz(2,'hodně tě bolí hlava');else if(d.bolest_hlavy>=3)potiz(1,'bolí tě hlava');
  if(d.energie==null)zPoznamky(t).forEach(([,m,x])=>potiz(m,x));
  if(proc.length&&d.energie===5)proc.unshift('energie je jen napůl');
  const vcera=d.energie==null&&D(v).energie<=4,zatez=V(v).sport_min>=75,stres=n?.stav!=='ok'&&vuci('stres_telo',v,false)===-1,noc=telo?(n.sp<6?'noc byla krátká':n.sp<7&&n.h!==-1&&n.t!==-1?'spánku bylo málo':'tělo je po noci unavené'):'';
  let u=Math.max(telo??0,pocit??0);if(telo===2&&pocit===0&&d.energie>=6)u=1;if(vcera||zatez||stres)u=Math.max(u,1);
  const vek=[vcera&&'včera jsi měl málo energie',zatez&&`včera to bylo ${V(v).sport_min} minut pohybu`,stres&&'včerejšek byl náročnější'].filter(Boolean),nevim=pocit==null?' Jak se dnes cítíš, zatím nevím.':n?'':' Noc z hodinek zatím nemám.';let veta;
  if(proc.length)veta=telo===0?`Hodinky vypadají příznivě, ale ${spojA(proc)}. Víc věřím tomu, jak se cítíš.`:`${velkym(spojA([noc,...proc].filter(Boolean)))}.${n?'':nevim}`;
  else if(telo)veta=pocit===0&&d.energie>=6?`Cítíš se dobře, ale ${noc}. Začni pomalu a uvidíš.`:`${velkym(spojA([noc,...vek]))}.${nevim}`;
  else if(vek.length)veta=`${velkym(spojA(vek))}.${nevim}`;
  else if(telo===0)veta=pocit==null?`Hodinky vypadají příznivě.${nevim}`:d.energie==null?'Hodinky vypadají příznivě a potíže nehlásíš.':d.energie>=6?'Hodinky i energie vypadají dobře.':'Hodinky vypadají příznivě, energie je tak napůl.';
  else veta=n?`Z hodinek dnes únavu nepoznám.${pocit==null?nevim:''}`:pocit==null?'Noc ani to, jak se cítíš, zatím neznám. Plán je předběžný.':`Potíže nehlásíš.${nevim}`;
  return{u,veta}}
function radBrief(ik,barva,n,text,detail){return el('details',{class:'hodnota metrika brief','data-k':ik},el('summary',{},el('div',{class:'rad'},el('span',{class:'kruh '+barva},ikona(ik,32)),el('div',{class:'roste'},el('b',{},n),el('div',{},text)))),el('div',{class:'poDnech'},detail))}
const velkym=t=>t[0].toUpperCase()+t.slice(1),pevne=t=>t.replace(/(\d) (?=\S)/g,'$1\u00a0');      // číslo se neodtrhne od jednotky
const odst=(...t)=>el('p',{class:'drobne'},...t);
function radSpanek(){const d=dnes(),n=stavNoci(d),g=V(d);
  if(!n)return radBrief('mesic','ruzovasv','Spánek',cekam?'Stahuju noc z hodinek…':'Noc z hodinek ještě nedorazila.',[odst('Plán níž je zatím předběžný. Po stažení se sám upraví.'),odst('Když to trvá dlouho, otevři v telefonu Garmin Connect, ať se hodinky spojí.')]);
  const f=[['hrv','HRV',v=>cz(v,0)+' ms'],['tep_klid','Klidový tep',v=>cz(v,0)]].filter(x=>g[x[0]]!=null);
  return radBrief('mesic','ruzovasv',`Spal jsi ${cas(n.sp)}`,vetaTela(n),[odst(el('b',{},'Naměřeno. '),`Spánek ${cas(n.sp)}. ${obvykle('spanek',d,cas)}`),...f.map(([p,t,z])=>odst(`${t} ${z(g[p])}. ${obvykle(p,d,z)}`)),odst(el('b',{},'Odhad. '),'Únavu soudím z délky spánku, HRV a klidového tepu. Když se cítíš hůř než čísla, platí tvůj pocit.')])}
let pocasi=null;      // {t, dest} teď venku; když se nestáhne, nic se neukazuje
async function nactiPocasi(){const m=A().misto;if(ukazka||pocasi||!m||A().trenink?.stav==='pauza')return;
  try{const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${+m.lat}&longitude=${+m.lon}&current=apparent_temperature,precipitation`,{referrerPolicy:'no-referrer'}),c=(await r.json()).current;if(!Number.isFinite(c.apparent_temperature))return;pocasi={t:c.apparent_temperature,dest:c.precipitation>.2};if(tab==='dnes')kresli()}catch{}}
function radTrenink(){const t=A().trenink;if(!t)return null;const p=pohybDne(dnes()),G0=G(),min=G0.sport&&V(dnes()).sport_min,c=A().cesta,st=c?.stupne?.find(x=>x.klic===c.ted),rad=(n,text,...d)=>radBrief('bota','oranzova',n,text,[...d.flat().filter(Boolean),st?odst(el('b',{},`Kde jsme: ${malym(st.nazev)}, krok ${c.stupne.indexOf(st)+1} z ${c.stupne.length}. `),st.cil):odst(t.proc)]);
  if(min)return rad('Pohyb',`${G0.sport}, ${min} min. Hotovo.`);
  if(t.stav==='pauza'||!t.tyden)return rad('Pohyb',t.text||'Dnes bez tréninku.');
  if(!p)return rad('Pohyb: dnes volno','Odpočinek patří k plánu.');
  const{u,veta}=rozhodni(),duvod=vecNaDnes().klic==='nic'?'':veta,zima=p.uvnitr&&pocasi&&(pocasi.dest||pocasi.t<(p.od_teploty??5)),j=zima?p.uvnitr:p,delka=u?Math.max(10,Math.round(j.delka*.6/5)*5):j.delka;
  if(u===2)return rad('Pohyb: dnes radši volno',duvod||'Odpočinek je dnes víc než trénink.',odst(`V plánu bylo: ${malym(p.text)}, ${p.delka} min. ${W().presun?.z===dnes()?`Přesunul jsem to na ${['neděli','pondělí','úterý','středu','čtvrtek','pátek','sobotu'][dt(W().presun.na).getDay()]}.`:'Nic ti neuteče.'}`));
  const venku=pocasi&&p.uvnitr&&`Venku je teď pocitově ${cz(pocasi.t,0)} °C${pocasi.dest?' a prší nebo sněží':''}. `;
  return rad(`Pohyb: ${malym(j.text)}`,[el('div',{},`${pevne(delka+' min')}, ${j.intenzita}.`),u>0&&el('div',{},`${duvod} Zkus to, jen když budeš mít chuť.`.trim())],
    odst(el('b',{},'Co: '),j.obsah.map(malym).join(', ')+'.',u?` Celé zkrať na ${delka} min.`:''),odst(el('b',{},'Proč: '),j.proc),
    p.uvnitr&&odst(venku||'',zima?`Proto místo venku (${malym(p.text)}) něco doma.`:`Když se ti ven nechce: ${malym(p.uvnitr.text)}, ${p.uvnitr.delka} min.`),
    !stavNoci(dnes())&&new Date().getHours()<14&&odst('Předběžně, upraví se podle noci.'))}
const jidlaDne=d=>doc.jidla?.[d]||[];
const souctyJidel=j=>['kcal','bilkoviny'].map(p=>j.reduce((a,x)=>a+(x[p]||0),0));
const seznamJidel=j=>j.map(x=>odst(el('b',{},`${x.cas} ${x.nazev}: `),x.polozky.map(p=>malym(p.nazev)).join(', ')+(x.reakce?`. Potom: ${x.reakce.replace(/^\d\d:\d\d: /,'')}`:'.')));
// kuchařka je vlastní soubor v soukromém repozitáři, web ji jen čte; když není, zůstanou návrhy z plánu
let recepty=[],stavReceptu='cekam';
async function nactiRecepty(){if(ukazka||recepty.length)return;if(LOCAL){stavReceptu='nejsou';return}
  try{const r=await fetch(`https://api.github.com/repos/${pristup.repo}/contents/recepty.json`,{headers:{Authorization:`Bearer ${pristup.token}`,Accept:'application/vnd.github+json'}});if(!r.ok)throw 0;const j=JSON.parse(new TextDecoder().decode(fromB64((await r.json()).content)));recepty=j.filter(x=>x?.nazev&&Array.isArray(x.suroviny));stavReceptu=recepty.length?'ok':'nejsou'}catch{stavReceptu='nejsou'}
  if(['dnes','jidlo'].includes(tab))kresli()}
const zKucharky=(ch,jinak)=>{const l=ukazka?[]:recepty.filter(x=>x.chod===ch);return l.length?l:jinak};
const surovina=p=>malym(p.nazev)+(p.g?` ${cz(p.g)} g`:p.ml?` ${cz(p.ml)} ml`:p.ks?` ${cz(p.ks)} ks`:'');
const CHODY=[[5,'Snídaně',()=>zKucharky('snidane',A().snidane)],[11,'Oběd',()=>zKucharky('obed',A().tipy?.obed)],[16,'Večeře',()=>zKucharky('vecere',A().tipy?.vecere)]];
// návrh neopakuje, co už dnes bylo: hlavní surovina (maso, ryby, vejce) váží nejvíc, pak příloha, nejmíň včerejšek. Při shodě se střídají po dnech
const SUROVINA=/rýž(?!\S* (?:mlék|nudl|vloč))|brambor|batát|pohank|vloč|těstovin|nudl|chléb|polent/gi,skupinyJidla=t=>SKUPINY.filter(x=>['maso','ryby','vejce'].includes(x[0])&&x[1].test(t.replace(/\S+ vývar/gi,''))).map(x=>x[0]),prilohy=t=>(t.match(SUROVINA)||[]).map(x=>x.toLowerCase());
function seradTipy(s){const text=d=>jidlaDne(d).flatMap(x=>[x.nazev,...x.polozky.map(p=>p.nazev)]).join(' | '),dn=text(dnes()),vc=text(plus(dnes(),-1)),bylo=(t,x)=>skupinyJidla(x).filter(k=>skupinyJidla(t).includes(k)).length,
  body=x=>{const t=`${x.nazev} ${x.suroviny?x.suroviny.map(p=>p.nazev).join(' | '):x.detail||''}`;return 10*bylo(t,dn)+3*prilohy(t).some(p=>prilohy(dn).includes(p))+2*bylo(t,vc)+(vc.includes(x.nazev)?2:0)},o=Math.floor(dt(dnes())/864e5)%s.length;
  return[...s.slice(o),...s.slice(0,o)].map(x=>[body(x),x]).sort((a,b)=>a[0]-b[0]).map(x=>x[1])}
const popisJidla=x=>[x.detail&&odst(x.detail),x.suroviny&&odst(el('b',{},'Suroviny: '),pevne(x.suroviny.map(surovina).join(', '))+'.'),x.postup?.length>0&&el('ol',{class:'drobne postup'},x.postup.map(k=>el('li',{},k))),x.minut&&odst(`Zabere asi ${x.minut} min.`),x.kcal&&odst(`Odhad ${cz(x.kcal,0)} kcal${x.bilkoviny?`, ${cz(x.bilkoviny,0)} g bílkovin`:''}.`)];
// překreslí stránku a nechá otevřené, co bylo otevřené
function prekresli(){const o=new Set([...document.querySelectorAll('details[data-k][open]')].map(e=>e.dataset.k));kresli();document.querySelectorAll('details[data-k]').forEach(e=>{e.open=o.has(e.dataset.k)})}

// ---------- jídelníček na 7 dní: uložený ve web.jidelnicek {den:{chod:id receptu nebo vlastní text}}, aby se neměnil při každém otevření ----------
const SLOTY=[['snidane','Snídaně',0,11],['obed','Oběd',11,16],['svacina','Svačina',14,18],['vecere','Večeře',16,21]],TYDEN=()=>Array.from({length:7},(_,i)=>plus(dnes(),i));
const planuju=()=>ukazka||stavReceptu==='ok',idJidla=x=>x.id||x.nazev;
const zdroj=ch=>zKucharky(ch,{snidane:A().snidane,obed:A().tipy?.obed,vecere:A().tipy?.vecere}[ch])||[];
function planJidla(d,ch){const v=W().jidelnicek?.[d]?.[ch];return v?zdroj(ch).find(x=>idJidla(x)===v)||{nazev:v,vlastni:true}:null}
const textJidla=x=>x?`${x.nazev} | ${(x.suroviny||[]).map(p=>p.nazev).join(' | ')||x.detail||''}`:'';
const stejne=(a,b)=>skupinyJidla(a).filter(k=>skupinyJidla(b).includes(k)).length;
const snezeno=d=>jidlaDne(d).flatMap(x=>[x.nazev,...x.polozky.map(p=>p.nazev)]).join(' | ');
const hotovySlot=ch=>{const[,,od,doo]=SLOTY.find(x=>x[0]===ch),h=new Date().getHours();return h>=doo||ch!=='svacina'&&jidlaDne(dnes()).some(x=>+x.cas.slice(0,2)>=od&&+x.cas.slice(0,2)<(ch==='vecere'?24:doo))};
// po čem mu za posledních 14 dní bylo zle (reakce u jídla), to se nenabízí; bere jen víceslovné názvy, ať neodepíše třeba rýži
const nesedlo=()=>posledni(14).flatMap(jidlaDne).filter(x=>/nafouk|těžk|zle|blb|špatn|bol/i.test(x.reakce||'')).flatMap(x=>x.polozky.map(p=>p.nazev.toLowerCase().split(' ').slice(0,2))).filter(x=>x.length>1).map(x=>x.join(' '));
const los=t=>{let h=7;for(const c of t)h=(h*31+c.charCodeAt(0))%9973;return h%40/10};      // stálé pořadí, jen trochu promíchané
// nižší je lepší: neopakovat recept, hlavní surovinu dne ani včerejšek, játra nejvýš jednou týdně, radši rychlejší
function skoreJidla(x,d,ch,plan){const t=textJidla(x),v=(e,c)=>plan[e]?.[c]===undefined?planJidla(e,c):zdroj(c).find(y=>idJidla(y)===plan[e][c]),den=SLOTY.filter(z=>z[0]!==ch).map(z=>textJidla(v(d,z[0]))).join(' | ')+(d===dnes()?snezeno(d):''),vc=SLOTY.map(z=>textJidla(v(plus(d,-1),z[0]))).join(' | ')+snezeno(plus(d,-1));let s=los(d+idJidla(x))+(x.minut||0)/20+10*stejne(t,den)+2*stejne(t,vc)+3*prilohy(t).some(p=>prilohy(den).includes(p));
  for(let i=-10;i<=10;i++){const y=v(plus(d,i),ch);if(i&&y&&idJidla(y)===idJidla(x))s+=60-3*Math.abs(i);if(i&&Math.abs(i)<7&&/játra/i.test(t)&&SLOTY.some(z=>/játra/i.test(textJidla(v(plus(d,i),z[0])))))s+=30}
  if(nesedlo().some(n=>t.toLowerCase().includes(n)))s+=50;
  return s+(stejne(textJidla(v(plus(d,-1),ch)),t)?4:0)}
const nejlepsi=(d,ch,plan,bez)=>zdroj(ch).filter(x=>!bez?.has(idJidla(x))).map(x=>[skoreJidla(x,d,ch,plan),x]).sort((a,b)=>a[0]-b[0])[0]?.[1];
const zapisPlan=dny=>zmen({typ:'jidelnicek',dny});
function pripravJidla(){if(!planuju())return;const novy={};
  for(const d of TYDEN())for(const[ch]of SLOTY){if(W().jidelnicek?.[d]?.[ch]||d===dnes()&&hotovySlot(ch))continue;const x=nejlepsi(d,ch,novy);if(x)(novy[d]||(novy[d]={}))[ch]=idJidla(x)}
  if(Object.keys(novy).length)zapisPlan(novy);upravJidla()}
// podle dneška: prohodí zbylé dnešní jídlo s jiným dnem téhož týdne, takže nákup platí dál. Každý důvod jen jednou za den
function upravJidla(){const t=dnes(),u=W().jidlo_uprava?.den===t?W().jidlo_uprava:{den:t,duvody:[],text:''},d=D(t),dn=snezeno(t),zbyva=['obed','vecere'].filter(ch=>!hotovySlot(ch)&&planJidla(t,ch)&&!planJidla(t,ch).vlastni);
  const prohod=(ch,duvod,text,f)=>{if(u.duvody.includes(duvod))return;const ted=planJidla(t,ch),kam=TYDEN().slice(1).map(e=>[e,planJidla(e,ch)]).filter(([,x])=>x&&!x.vlastni&&f(x,ted)&&!stejne(textJidla(x),dn)).sort((a,b)=>stejne(textJidla(ted),SLOTY.filter(z=>z[0]!==ch).map(z=>textJidla(planJidla(a[0],z[0]))).join())-stejne(textJidla(ted),SLOTY.filter(z=>z[0]!==ch).map(z=>textJidla(planJidla(b[0],z[0]))).join()))[0];
    if(!kam)return;u.duvody.push(duvod);u.text=text;zapisPlan({[t]:{[ch]:idJidla(kam[1])},[kam[0]]:{[ch]:idJidla(ted)}});web('jidlo_uprava',{...u,duvody:[...u.duvody]})};
  for(const ch of zbyva){const n=ch==='obed'?'oběd':'večeři';
    if(stejne(textJidla(planJidla(t,ch)),dn))prohod(ch,'stejne-'+ch,`Prohodil jsem ${n}, ať nemáš dvakrát to samé.`,()=>true);
    if(d.nafouklost>=3)prohod(ch,'bricho-'+ch,`Břicho tě trápí, proto je na ${n} menší jídlo.`,(x,ted)=>x.kcal<=ted.kcal-60);
    else if(d.energie<=4)prohod(ch,'energie-'+ch,`Máš málo energie, proto je na ${n} něco rychlejšího.`,(x,ted)=>x.minut<=ted.minut-5)}}
const odmitnute=new Set();
function vymen(d,ch){const p=planJidla(d,ch);if(p)odmitnute.add(idJidla(p));let x=nejlepsi(d,ch,{},odmitnute);if(!x){odmitnute.clear();x=nejlepsi(d,ch,{})}if(x)zapisPlan({[d]:{[ch]:idJidla(x)}});prekresli()}
const vedle=(d,ch)=>zdroj(ch).length>1&&btn('Něco jiného',()=>vymen(d,ch),'odkaz');
const nazevDne=d=>`${d===dnes()?'Dnes, ':d===plus(dnes(),1)?'Zítra, ':''}${dt(d).toLocaleDateString('cs-CZ',{weekday:'long'})} ${kratce(d)}`;
const zbytekDne=d=>SLOTY.filter(([ch])=>!(d===dnes()&&hotovySlot(ch))).map(([ch,n])=>[ch,n,planJidla(d,ch)]).filter(x=>x[2]);
function nakup(){const m=new Map();TYDEN().flatMap(zbytekDne).flatMap(x=>x[2].suroviny||[]).forEach(p=>{const n=p.nazev.replace(/ (vařená|vařené)$/,'');if(/^(sůl|voda|pepř)/i.test(n))return;const o=m.get(n)||{nazev:n};for(const j of['g','ml','ks'])if(p[j])o[j]=(o[j]||0)+p[j];m.set(n,o)});return[...m.values()].sort((a,b)=>a.nazev.localeCompare(b.nazev,'cs'))}
function strJidlo(){pripravJidla();const u=W().jidlo_uprava,hlava=el('div',{class:'radek'},nadpis('Jídlo na týden','h1 stredni'),ikona('talir',64,1.3));
  if(!planuju())return el('div',{class:'okraj sloupec'},hlava,el('p',{},stavReceptu==='cekam'?'Načítám kuchařku…':'Kuchařku se teď nepodařilo načíst. Zkus stránku otevřít znovu.'));
  const dny=TYDEN().map(d=>[d,zbytekDne(d)]).filter(x=>x[1].length),n=nakup();
  return el('div',{class:'okraj sloupec'},hlava,el('p',{},u?.den===dnes()&&u.text?u.text:'Vybírám z tvé kuchařky. Co ti nesedí, vyměň.'),doVlakna('jidlo','obrys vysoky chat',34),
    el('section',{},dny.map(([d,j],i)=>{const[k,b]=souctyJidel(j.map(x=>x[2]));return el('details',{class:'hodnota metrika den-planu','data-k':d,open:i===0||null},el('summary',{},el('b',{class:'nazevDne'},velkym(nazevDne(d))),el('div',{class:'drobne strucne'},j.filter(x=>x[0]!=='svacina').map(x=>el('div',{},x[2].nazev)))),
      j.map(([ch,n,x])=>el('details',{class:'hodnota metrika jidloPlanu','data-k':d+ch},el('summary',{},el('div',{class:'drobne'},n+(x.minut?`, ${x.minut} min`:'')),el('b',{},x.nazev)),el('div',{class:'poDnech'},popisJidla(x),vedle(d,ch)))),
      j.length>2&&j.every(x=>x[2].kcal)&&el('p',{class:'drobne soucet'},`Dohromady asi ${cz(k,0)} kcal a ${cz(b,0)} g bílkovin.`))}),
    n.length>0&&el('details',{class:'hodnota metrika','data-k':'nakup'},el('summary',{},el('b',{},'Nákup na těch 7 dní')),el('ul',{class:'nakup'},n.map(p=>el('li',{},pevne(velkym(surovina(p)))))))))}
function radJidlo(){const h=new Date().getHours(),j=jidlaDne(dnes()),i=Math.max(0,CHODY.findLastIndex(c=>h>=c[0])),[od,nazev,tipy]=CHODY[i],ch=['snidane','obed','vecere'][i],snedeno=j.some(x=>x.cas>=pad(od)+':00');
  const [k,b]=souctyJidel(j),zatim=j.length>0&&[odst(el('b',{},'Dnes z fotek '),`asi ${cz(k,0)} kcal a ${cz(b,0)} g bílkovin. Je to odhad a nevyfocené chybí.`),...seznamJidel(j)],cely=btn('Celý týden',()=>jdi('jidlo'),'odkaz');
  if(planuju()){const z=plus(dnes(),1),konec=h>=21||i===2&&snedeno;
    if(konec){const l=['snidane','obed','vecere'].map(c=>planJidla(z,c)).filter(Boolean);if(l.length)return radBrief('talir','salvej','Zítra k jídlu',l.map(x=>x.nazev).join(', ')+'.',[cely,...(zatim||[])])}
    else if(!snedeno){const x=planJidla(dnes(),ch),u=W().jidlo_uprava;if(x)return radBrief('talir','salvej',nazev,x.nazev+'.',[u?.den===dnes()&&u.text&&odst(u.text),...popisJidla(x),vedle(dnes(),ch),cely,...(zatim||[])].filter(Boolean))}
    return radBrief('talir','salvej','Jídlo',zatim?`Z fotek vím asi o ${cz(k,0)}\u00a0kcal.`:'Plán je v záložce Jídlo.',[cely,...(zatim||[])])}
  const s=(h>=5&&h<21&&tipy())||[];if(!s.length||snedeno)return zatim&&radBrief('talir','salvej','Jídlo',`Z fotek vím asi o ${cz(k,0)}\u00a0kcal.`,zatim);
  const x=seradTipy(s)[0];return radBrief('talir','salvej',nazev,x.nazev+'.',[...popisJidla(x),...(zatim||[])].filter(Boolean))}

// ---------- FITNESS: týden dopředu z plánu, dnešek podle rozhodnutí dne ----------
// po dni, kdy je lepší volno, se jednotka přesune na nejbližší volný den; web.presun {z,na,w} w = den v týdnu, ze kterého je
function pohybDne(d){const t=A().trenink?.tyden,p=W().presun;if(!t)return null;return p?.na===d?t[p.w]:t[denVTydnu(d)]}
function presunPohyb(){const t=dnes(),p=W().presun,j=A().trenink;if(!j?.tyden||j.stav==='pauza')return;const{u}=rozhodni();
  if(p?.z===t){if(u<2)web('presun',null);return}
  if(u<2||!pohybDne(t)||G().sport)return;const na=TYDEN().slice(1).find(d=>!pohybDne(d));if(na)web('presun',{z:t,na,w:p?.na===t?p.w:denVTydnu(t)})}
function strFitness(){presunPohyb();const t=A().trenink,c=A().cesta,hlava=el('div',{class:'radek'},nadpis('Pohyb na týden','h1 stredni'),ikona('bota',64,1.3));
  if(!t)return el('div',{class:'okraj sloupec'},hlava,el('p',{},'Plán pohybu tu zatím není.'));
  const pr=W().presun,byl=posledni(7,plus(dnes(),-1)).filter(d=>V(d).sport_min),min=byl.reduce((a,d)=>a+V(d).sport_min,0),st=c?.stupne?.findIndex(x=>x.klic===c.ted);
  return el('div',{class:'okraj sloupec'},hlava,el('p',{},rozhodni().veta),doVlakna('sport','obrys vysoky chat',34),
    el('section',{},radTrenink(),t.tyden&&t.stav!=='pauza'&&TYDEN().slice(1).map(d=>{const p=pohybDne(d);return p?el('details',{class:'hodnota metrika den-planu','data-k':d},el('summary',{},el('div',{class:'drobne'},velkym(nazevDne(d))+(pr?.na===d?`, přesunuto z ${kratce(pr.z)}`:'')),el('b',{},p.text),el('div',{},`${pevne(p.delka+' min')}, ${p.intenzita}.`)),
        el('div',{class:'poDnech'},odst(el('b',{},'Co: '),p.obsah.map(malym).join(', ')+'.'),odst(el('b',{},'Proč: '),p.proc),p.uvnitr&&odst(`Když bude venku nevlídno: ${malym(p.uvnitr.text)}, ${p.uvnitr.delka} min.`)))
      :el('div',{class:'metrika den-planu volno'},el('div',{class:'drobne'},velkym(nazevDne(d))),el('div',{},'Volno.'))})),
    el('p',{class:'drobne'},'Každé ráno se den upraví podle noci a energie. V pondělí podle celého týdne.',min>0&&` Za posledních 7 dní vím o ${byl.length} ${dni(byl.length)} s pohybem, dohromady ${min} min.`),
    st>=0&&el('details',{class:'hodnota metrika','data-k':'cesta'},el('summary',{},el('b',{},'Kam to směřuje'),el('div',{class:'drobne'},`${c.stupne[st].nazev}, krok ${st+1} z ${c.stupne.length}`)),el('div',{class:'poDnech'},odst(c.cil),c.stupne.map((x,i)=>odst(el('b',{},`${i+1}. ${x.nazev}${i===st?' (teď)':''}, do ${datum(x.do)}. `),x.cil)))))}
function radDoplnky(){const p=A().doplnky,h=new Date().getHours();if(!p?.casti?.length||p.plan_z>dnes())return null;const c=[...p.casti].sort((a,b)=>a.od-b.od),t=c.filter(x=>x.od<=h).at(-1)||c[0];
  return radBrief('kapka','horcice','Doplňky: '+malym(t.kdy),pevne(velkym(t.veci.join(', ')))+'.',[...c.filter(x=>x!==t).map(x=>odst(el('b',{},x.kdy+': '),pevne(x.veci.join(', ')))),odst(`Podle plánu z ${datum(p.plan_z)}. Změnu řekni v chatu.`)])}
const otevrene=()=>(A().kontroly||[]).filter(k=>k.stav!=='hotovo');
const kdyKontrola=k=>k.termin?`${k.termin===dnes()?'Dnes':datum(k.termin)}`:k.kdy;
function radKontrola(hlavni){const t=dnes(),k=otevrene().filter(k=>k.termin?k.termin>=t&&k.termin<=plus(t,7):k.ted&&k.klic!==hlavni).sort((a,b)=>(a.termin||'9')<(b.termin||'9')?-1:1)[0];
  return k&&radBrief('list','modra',k.co,k.termin?`Termín: ${malym(kdyKontrola(k))}.`:'Ještě není objednané.',[odst(k.proc),k.probrat&&odst(k.probrat)].filter(Boolean))}
// nové zprávy a výsledky nalezené na Disku (asistent.nalezy), jen poslední 3 dny
function radNalezy(){const l=(A().nalezy||[]).filter(x=>x.den>=plus(dnes(),-2)&&x.den<=dnes()).sort((a,b)=>a.den<b.den?1:-1);if(!l.length)return null;
  return radBrief('list','modra','Nové z Disku',l[0].text,[...l.slice(1).map(x=>odst(el('b',{},`${datum(x.den)} `),x.text)),...l.filter(x=>x.soubor).map(x=>odst('Soubor: '+x.soubor)),btn('Otevřít Zdraví',()=>jdi('zdravi'),'odkaz')])}
function denniPlan(hlavni){const r=[radSpanek(),radTrenink(),radJidlo(),radDoplnky(),radKontrola(hlavni),radNalezy()].filter(Boolean);return el('section',{class:'plan'},r)}

// ---------- čerstvá noc z Garminu: web přepíše obnovit.txt, tím GitHub spustí stažení ----------
let cekam=false;const OBNOV='prehled.obnova';
const spi=ms=>new Promise(r=>setTimeout(r,ms));
function chybiNoc(){const g=doc?.garmin,h=new Date().getHours(),pred=Date.now()-864e5;if(LOCAL||ukazka||!g?.stazeno||stavNoci(dnes())||h<5||h>=14)return false;
  let posl=0;try{posl=+localStorage.getItem(OBNOV)||0}catch{}
  return Date.now()-new Date(g.stazeno)>18e5&&Date.now()-posl>18e5&&(g.prihlaseni||[]).filter(t=>new Date(t)>pred).length<4}
async function obnovNoc(){if(cekam||!chybiNoc())return;cekam=true;kresli();try{localStorage.setItem(OBNOV,Date.now())}catch{}
  const url=`https://api.github.com/repos/${pristup.repo}/contents/obnovit.txt`,h={Authorization:`Bearer ${pristup.token}`,Accept:'application/vnd.github+json'},pred=doc.garmin.stazeno,chyba=doc.garmin.chyba;
  try{const r=await fetch(`${url}?t=${Date.now()}`,{cache:'no-store',headers:h}),s=r.ok?(await r.json()).sha:undefined;if(!r.ok&&r.status!==404)throw Error();
    const w=await fetch(url,{method:'PUT',headers:h,body:JSON.stringify({message:'Stáhnout dnešní noc',content:btoa(new Date().toISOString()),...(s?{sha:s}:{})})});if(!w.ok)throw Error();
    for(let i=0;i<12;i++){await spi(15000);if(ukazka||!doc)break;if(fronta.length||uklada||tab==='zapis')continue;const n=await nacti();if(fronta.length||uklada||ukazka)continue;doc=n;if(n.garmin.stazeno!==pred||n.garmin.chyba!==chyba)break}}
  catch{}
  cekam=false;if(tab==='dnes')kresli()}


// tlačítka do vláken v Claude; adresy jsou jen v soukromých datech (web.odkazy), bez nich se tlačítko neukáže
const VLAKNA={jidlo:['talir','Zapsat jídlo'],sport:['bota','Zapsat sport'],doplnky:['kapka','Doplňky a krev']};
const doVlakna=(k,cls,vel)=>{const u=W().odkazy?.[k];return /^https:\/\/claude\.ai\//.test(u||'')&&el('a',{class:cls,href:u,target:'_blank',rel:'noopener noreferrer'},ikona(VLAKNA[k][0],vel),el('span',{},VLAKNA[k][1]))};
const OBRAZ={spanek:'modra',kyslik:'ruzova',alkohol:'horcice',stres:'salvej',chuze:'oranzova',nic:'salvej'};
function strDnes(){den=dnes();presunPohyb();pripravJidla();const x=vecNaDnes(),p=W().plan,odp=p&&p.den===den&&p.klic===x.klic?p.odp:null,potiz=garminPotiz(),s=souhrnDne(den);
  const odpovez=o=>{web('plan',{den,klic:x.klic,odp:o});if(o==='ne'&&x.vyres)web('kyslik_vyreseno',den);kresli()};
  const plan=denniPlan(x.klic==='kyslik'?'plice':null);
  return el('div',{class:'okraj sloupec dnes'},pruhDnu(),nadpis(x.nadpis),el('div',{class:'obraz '+OBRAZ[x.klic]},kresba(KRESBY.velke[x.klic],244,'0 0 300 170',1.5)),x.proc&&el('p',{},x.proc),x.navic&&el('p',{},el('b',{},x.navic)),
    x.klic!=='nic'&&(odp?el('div',{class:'radek'},el('b',{},odp==='ano'?'Platí.':'Dobře, dnes to nechám být.'),btn('Změnit',()=>{web('plan',null);kresli()},'odkaz')):el('div',{class:'dvojice'},btn(x.ano||'Platí',()=>odpovez('ano'),'obrys'),btn(x.ne||'Dnes ne',()=>odpovez('ne'),'odkaz'))),
    plan,
    el('div',{class:'dole'},s&&el('p',{class:'zapsano'},el('b',{},'Dnešek máš zapsaný. '),s),
      potiz&&el('p',{class:'drobne'},el('b',{},potiz)),
      el('a',{class:'plny vysoky chat',href:/^https:\/\/claude\.ai\//.test(W().chat||'')?W().chat:'https://claude.ai/',target:'_blank',rel:'noopener noreferrer'},ikona('bublina',36),el('span',{},s?'Doplnit v chatu':'Jak ti dnes bylo?')),
      W().odkazy&&el('div',{class:'vlakna'},Object.keys(VLAKNA).map(k=>doVlakna(k,'vlakno',34))),
      btn(s?'Upravit ťukáním':'Nejde chat? Zapiš to ťukáním',()=>zapisDen(dnes()),'odkaz stred')))}

// ---------- SOUVISLOSTI ----------
const VYSLEDKY=[['energie',v=>v<=4,'býváš častěji unavený','dní s únavou','únava'],['nalada',v=>v<=4,'míváš častěji horší náladu','dní s horší náladou','horší nálada'],['bolest_hlavy',v=>v>0,'tě častěji bolí hlava','dní s bolestí hlavy','bolest hlavy'],['nafouklost',v=>v>=3,'míváš častěji nafouklé břicho','dní s nafouklým břichem','nafouklé břicho'],['spanek',v=>v<7,'spíš častěji krátce','nocí pod 7 hodin','krátká noc']];
const SKUPINA=5,DNI_MIN=14;      // 14 dní je jen začátek hledání, ne důkaz: rozdíl musí vyjít i ve starší a novější polovině dní
const lf=(()=>{const m=[0];return n=>{for(let i=m.length;i<=n;i++)m[i]=m[i-1]+Math.log(i);return m[n]}})();
const komb=(n,k)=>lf(n)-lf(k)-lf(n-k);
function fisher(a,n1,b,n2){const k=a+b,n=n1+n2;let p=0;for(let i=a;i<=Math.min(k,n1);i++)if(k-i<=n2)p+=Math.exp(komb(n1,i)+komb(n2,k-i)-komb(n,k));return Math.min(1,p)}
// true jedl, false nejedl (sám to potvrdil), null nevíme. Chybějící zápis ani fotka neznamená, že nejedl
const vJidle=(d,f)=>(D(d).jidlo||[]).some(f)||jidlaDne(d).some(x=>x.polozky.some(p=>f(p.nazev)));
// „bez cibule“ není cibule a medvědí česnek není česnek
function jedl(d,n){const m=n.toLowerCase();return vJidle(d,x=>x.toLowerCase().replace(/bez .*|medvědí česnek/,'').includes(m))?true:(D(d).jidlo_ne||[]).includes(n)?false:null}
function pil(d){if(vJidle(d,x=>ALKOHOL.test(x)))return true;const a=doc.potraviny.filter(x=>ALKOHOL.test(x)),ne=D(d).jidlo_ne||[];return a.length&&a.every(x=>ne.includes(x))?false:null}
function okolnosti(dny){const st=hodnoty(dny,'stres_telo'),hr=st.length>=DNI_MIN?mean(st)+5:null;return[
  {k:'spanek',veta:'Po krátké noci',ano:'Po noci pod 6,5 hodiny',ne:'Po delší noci',f:d=>V(d).spanek==null?null:V(d).spanek<6.5},
  ...(hr?[{k:'stres_telo',veta:'Ve dnech s vyšším stresem',ano:`Stres z hodinek od ${cz(hr,0)}`,ne:'Nižší stres',f:d=>H(d,'stres_telo')==null?null:H(d,'stres_telo')>=hr}]:[]),
  {k:'pozde',pred:true,veta:'Po pozdním jídle',ano:'Večer předtím jídlo po 21:00',ne:'Poslední zapsané jídlo dřív',f:d=>{const j=jidlaDne(plus(d,-1));return j.some(x=>x.cas>='21:00')?true:j.some(x=>x.cas>='17:00')?false:null}},
  {k:'alkohol',pred:true,veta:'Po alkoholu',ano:'Den předtím alkohol',ne:'Bez alkoholu',f:d=>pil(plus(d,-1))},
  {k:'pohyb',pred:true,veta:'Den po sportu',ano:'Den předtím sport aspoň 20 minut',ne:'Den předtím bez sportu',f:d=>{const v=plus(d,-1);return V(v).sport_min>=20?true:G(v).kroky!=null&&cely(v)?false:null}},
  ...doc.potraviny.map(n=>({k:'jidlo:'+n,ano:`${n} v jídle`,ne:'Dny, kdy to určitě nebylo',jidlo:true,f:d=>jedl(d,n)}))]}
function najdiSouvislosti(){const t=dt(dnes()),konec=plus(dnes(),-(t.getDay()||7)),dny=dnySDaty().filter(d=>d<=konec&&d>plus(konec,-180)),o=[];let dost=false;
  const ok=okolnosti(dny);
  for(const[pole,spatne,veta,popis,jev]of VYSLEDKY){const s=dny.filter(d=>V(d)[pole]!=null);if(s.length<DNI_MIN)continue;if(pole!=='spanek')dost=true;
    for(const e of ok){if(pole==='spanek'&&!e.pred)continue;const A=s.filter(d=>e.f(d)===true),B=s.filter(d=>e.f(d)===false);if(A.length<SKUPINA||B.length<SKUPINA)continue;
      const a=A.filter(d=>spatne(V(d)[pole])).length,b=B.filter(d=>spatne(V(d)[pole])).length,p=fisher(a,A.length,b,B.length);
      const AB=[...A,...B].sort(),pul=AB[AB.length>>1],podil=(X,f)=>{const x=X.filter(f);return x.length?x.filter(d=>spatne(V(d)[pole])).length/x.length:null},drzi=[d=>d<pul,d=>d>=pul].every(f=>podil(A,f)!=null&&podil(B,f)!=null&&podil(A,f)>podil(B,f));
      if(p<.05&&drzi&&a/A.length-b/B.length>=.2)o.push({klic:`${e.k}|${pole}`,nadpis:e.jidlo?`${e.ano.replace(/ v jídle$/,'')} a ${jev} u tebe chodí spolu`:`${e.veta} ${veta}`,popis,p,a,na:A.length,b,nb:B.length,ano:e.ano,ne:e.ne,znak:e.jidlo?['talir','kvet']:znak(e.k)})}}
  return{dost,seznam:o.sort((x,y)=>x.p-y.p)}}
const znak=k=>k==='spanek'?['mesic','slunce']:k==='stres_telo'?['klubko','kvet']:k==='pohyb'?['bota','kvet']:['talir','kvet'];
function pomer(popis,n,z,ik,pruhem){return el('div',{class:'pomer',role:'img','aria-label':`${popis}: ${n} z ${z} dnů`},el('div',{class:'radek'},ikona(ik,34),el('span',{class:'roste'},popis),el('b',{class:'nz'},`${n} z ${z}`)),
  !pruhem?el('div',{class:'kolecka'},Array.from({length:z},(_,i)=>kresba(i<n?KRESBY.plne[i%8]:KRESBY.krouzky[i%10],31,'0 0 24 24',i<n?1.25:1.05))):el('div',{class:'pruh'},el('i',{style:`width:${n/z*100}%`})))}
const STAV_RADY={bezi:'Ještě běží',pomohlo:'Pomohlo',nepomohlo:'Nepomohlo',nejasne:'Zatím nejasné'};
// před a po: 14 dní před začátkem proti dnům od začátku; pod 7 a 7 dní se nic netvrdí
const MERENI={hrv:['HRV',v=>cz(v,0)+' ms'],tep_klid:['Klidový tep',v=>cz(v,0)],spanek:['Spánek',cas],stres_telo:['Stres z hodinek',v=>cz(v,0)],kroky:['Kroky',v=>cz(v,0)],energie:['Energie',v=>cz(v)+' z 10'],nalada:['Nálada',v=>cz(v)+' z 10'],nafouklost:['Nafouklost',v=>cz(v)+' z 5'],bolest_hlavy:['Bolest hlavy',v=>cz(v)+' z 5']};
function ucinek(x){const m=MERENI[x.pole];if(!m)return null;const a=hodnoty(posledni(14,plus(x.od,-1)),x.pole),dni_=Math.min(60,Math.round((dt(dnes())-dt(x.od))/864e5)+1),b=dni_>0?hodnoty(posledni(dni_),x.pole):[];
  const c=(p,h)=>h.length?`${p} ${m[1](mean(h))} (${h.length} ${dni(h.length)})`:`${p} zatím nic`;return`${m[0]}: ${c('předtím',a)}, ${c('potom',b)}. ${a.length<7||b.length<7?'Na závěr je to málo, potřebuju aspoň 7 a 7 dní.':'Může za tím být i něco jiného.'}`}
function radyAsistenta(){const r=(A().doporuceni||[]).filter(x=>STAV_RADY[x.stav]).sort((a,b)=>(a.stav==='bezi'?0:1)-(b.stav==='bezi'?0:1)||(a.od<b.od?1:-1)).slice(0,5);if(!r.length)return null;
  return el('section',{},el('p',{class:'popis'},el('b',{},'Co zkoušíme a jestli to pomáhá')),r.map(x=>el('details',{class:'hodnota metrika'},el('summary',{},el('div',{class:'rad'},el('div',{class:'roste'},el('b',{},x.co),el('div',{class:'drobne'},x.stav!=='bezi'?STAV_RADY[x.stav]:x.od>dnes()?`Začíná ${kratce(x.od)}`:x.vyhodnotit?`Běží, vyhodnotím ${datum(x.vyhodnotit)}`:'Běží')))),
    el('div',{class:'poDnech'},x.proc&&odst(el('b',{},'Proč: '),x.proc),odst(el('b',{},'Sleduju: '),x.sleduje+'.'),x.od<=dnes()&&ucinek(x)&&odst(ucinek(x)),x.vysledek&&odst(el('b',{},'Výsledek: '),x.vysledek)))))}
function tydenAsistenta(){const t=A().tyden,r=radyAsistenta();if(!t)return r;const s=(n,x)=>x?.length>0&&odst(el('b',{},n+' '),x.join(' '));
  return[el('details',{class:'hodnota metrika'},el('summary',{},el('div',{class:'rad'},el('span',{class:'kruh kremova'},ikona('fajfka',32)),el('div',{class:'roste'},el('b',{},`Týden do ${kratce(t.do)}`),el('div',{},t.veta)))),
    el('div',{class:'poDnech'},t.dost_dat?null:odst('Dat je zatím málo, závěry jsou jen předběžné.'),t.zvladas&&odst(el('b',{},'Energie a zátěž: '),t.zvladas),s('Lepší:',t.lepsi),s('Horší:',t.horsi),s('Může souviset (hypotéza):',t.muze_souviset),t.zmena&&odst(el('b',{},'Příští týden: '),t.zmena))),r]}
function strSouvislosti(){const{dost,seznam}=najdiSouvislosti(),naz=W().souvislosti||{},s=seznam.find(x=>naz[x.klic]!=='ne'),data=btn('Podrobná data a grafy',()=>jdi('data'),'odkaz');
  if(!s){const zapsano=!!souhrnDne(dnes());return el('div',{class:'okraj sloupec'},nadpis(dost?'Nic se zatím neopakuje':'Zatím tě neznám dost dobře','h1 velky'),el('p',{class:'velke'},dost?'Zápisů už je dost, ale žádná souvislost v nich není jasná. Nebudu si nic domýšlet.':`Na první souvislost potřebuju aspoň ${DNI_MIN} zapsaných dnů. Do té doby si nebudu nic domýšlet.`),el('div',{class:'uprostred'},kytka(0,130,1)),tydenAsistenta(),
    el('div',{class:'dole'},zapsano?el('p',{class:'zapsano'},el('b',{},'Dnešek máš zapsaný. '),'Dnes už nic dalšího nemusíš.'):btn('Zapsat dnešek',()=>zapisDen(dnes()),'plny vysoky'),data))}
  const moc=Math.max(s.na,s.nb)>50,n=naz[s.klic],rekni=v=>{web('souvislosti',{...naz,[s.klic]:v});kresli()};
  return el('div',{class:'okraj sloupec'},nadpis(s.nadpis,'h1'),pomer(s.ano,s.a,s.na,s.znak[0],moc),pomer(s.ne,s.b,s.nb,s.znak[1],moc),
    el('p',{},el('b',{},`Jistota ${s.p<.01&&s.na+s.nb>=28?'střední':'nízká'}. `),`Plná část ukazuje podíl ${s.popis}, celkem ${s.na+s.nb} dnů. Dny, o kterých to nevím, nepočítám. Porovnávám víc věcí najednou, takže to může být i náhoda. Není to důkaz příčiny.`),tydenAsistenta(),
    el('div',{class:'dole'},n==='ano'?el('p',{class:'zapsano'},el('b',{},'Sedí ti to. '),'Budu to sledovat dál.'):el('div',{class:'dvojice'},btn('Sedí mi to',()=>rekni('ano'),'plny'),btn('Nesedí',()=>rekni('ne'),'obrys')),data))}

// ---------- ZDRAVÍ ----------
// norma 0 až 0 = v moči se to nemá najít; číslo a jednotka by jen mátly
const nemaByt=k=>k.min===0&&k.max===0,kolik=k=>nemaByt(k)&&!k.hodnota?'nenalezeno':`${cz(k.hodnota,2)} ${k.jednotka}`.trim();
const stavK=k=>k.max!=null&&k.hodnota>k.max?'nad':k.min!=null&&k.hodnota<k.min?'pod':'ok';
const stavText=k=>{const s=stavK(k);return s==='ok'?(k.mez?'v cíli':'v normě'):`${s} ${k.mez?'cílem':'normou'}`};
const mez=k=>k.min!=null&&k.max!=null?`${cz(k.min,2)}–${cz(k.max,2)}`:k.min!=null?`aspoň ${cz(k.min,2)}`:k.max!=null?`do ${cz(k.max,2)}`:'neuvedena';
function radyKrve(){const m=new Map();[...doc.krev].sort((a,b)=>a.datum<b.datum?-1:1).forEach(k=>{if(!m.has(k.parametr))m.set(k.parametr,[]);m.get(k.parametr).push(k)});return[...m.values()]}
const mesicu=d=>Math.round((dt(dnes())-dt(d))/2629800000);
const mimoNormu=()=>radyKrve().filter(r=>stavK(r.at(-1))!=='ok').sort((a,b)=>a.at(-1).datum<b.at(-1).datum?1:-1);
// odchylka, na kterou se nedá spolehnout: starší než rok, nebo to říká poznámka v datech
const overit=r=>stavK(r.at(-1))!=='ok'&&(mesicu(r.at(-1).datum)>=12||!!A().krev?.[r[0].parametr]?.overit);
const minule=r=>r.length>1?`minule ${cz(r.at(-2).hodnota,2)}, `:'';
function radKrve(r){const k=r.at(-1),m=mesicu(k.datum);return el('div',{class:'rad'},el('div',{},el('b',{},`${k.parametr}${nemaByt(k)&&!k.hodnota?':':''} ${kolik(k)}`),el('div',{class:'drobne'},nemaByt(k)?k.hodnota?'správně se nemá najít':'':`${minule(r)}${k.mez?'cíl':'norma'} ${mez(k)}`),el('div',{class:'drobne'},`${datum(k.datum)}${m>0?`, před ${m<24?`${m} ${m===1?'měsícem':'měsíci'}`:`${Math.round(m/12)} roky`}`:''}`)),el('span',{class:'stav'},stavK(k)!=='ok'&&!overit(r)&&sv('svg',{'aria-hidden':'true',class:'kresba krouzek',viewBox:'0 0 128 42',preserveAspectRatio:'none','stroke-width':2},sv('path',{d:KRESBY.krouzek,'vector-effect':'non-scaling-stroke'})),(overit(r)?'tehdy ':'')+stavText(k)))}
function radPoznamka(r){const p=A().krev?.[r[0].parametr]?.text;return p?el('details',{class:'hodnota'},el('summary',{},radKrve(r)),el('p',{class:'drobne vysvetleni'},p)):radKrve(r)}
function potizeZa(dny){const z=[['Bolest hlavy','bolest_hlavy',v=>v>0],['Nafouklé břicho','nafouklost',v=>v>=3],['Únava','energie',v=>v<=4],['Horší nálada','nalada',v=>v<=4]];
  return z.map(([n,p,f])=>{const s=dny.map(d=>D(d)[p]).filter(v=>v!=null);return[n,s.filter(f).length,s.length]}).filter(x=>x[2])}
const PRIORITY=['vysoká','střední','nízká'];
function strKontroly(){const k=otevrene().sort((a,b)=>PRIORITY.indexOf(a.priorita)-PRIORITY.indexOf(b.priorita));if(!k.length)return null;
  return el('section',{},el('p',{class:'popis'},el('b',{},'Vyšetření')),k.map(x=>el('details',{class:'hodnota metrika'},el('summary',{},el('div',{class:'rad'},el('div',{class:'roste'},el('b',{},x.co),el('div',{class:'drobne'},[x.termin?`Objednáno ${malym(kdyKontrola(x))}`:velkym(x.kdy),x.priorita&&`priorita ${x.priorita}`].filter(Boolean).join(' · '))))),el('div',{class:'poDnech'},odst(el('b',{},'Proč: '),x.proc),x.probrat&&odst(el('b',{},'Kdy to probrat: '),x.probrat)))))}
function strZdravi(){const m=mimoNormu(),ted=m.filter(r=>!overit(r)),znovu=m.filter(overit),p=potizeZa(posledni(30)),r0=radyKrve(),mimo=new Set(m.map(r=>r[0].parametr)),drive=r0.filter(r=>!mimo.has(r[0].parametr)&&r.slice(0,-1).some(k=>stavK(k)!=='ok')),stare=r0.filter(r=>!mimo.has(r[0].parametr)&&mesicu(r.at(-1).datum)>=12),n=ted.length;
  const t=!doc.krev.length?'Krev tu zatím není':!n?'Teď nic mimo normu':n===1?`Mimo normu je jen ${malym(ted[0][0].parametr)}`:`${n} ${n<5?'hodnoty':'hodnot'} mimo normu`,sekce=(n,popis,l)=>l.length>0&&el('section',{},el('p',{class:'popis'},el('b',{},n),' ',popis),l.map(radPoznamka));
  return el('div',{class:'okraj sloupec'},el('div',{class:'radek'},nadpis(t,'h1 stredni'),ikona('srdce',64,1.3)),
    sekce('Aktuální odchylka','z posledního odběru',ted),sekce('Potřebuje nové ověření','číslo už nemusí platit',znovu),
    el('section',{},el('p',{class:'popis'},el('b',{},'Historie'),drive.length?` dřív mimo, naposledy v normě: ${drive.map(r=>malym(r[0].parametr)).join(', ')}.`:` ${r0.length-m.length} dalších hodnot bylo naposledy v normě${stare.length?`, z toho ${stare.length} starších než rok`:''}.`),btn(doc.krev.length?'Všechny hodnoty':'Přidat výsledek',()=>jdi('krev'),'odkaz')),
    strKontroly(),
    el('section',{},el('p',{class:'popis'},el('b',{},'Potíže za 30 dní')),p.length?p.map(([a,b,c])=>el('div',{class:'rad'},el('b',{},a),el('span',{},`${b} z ${c} zapsaných dnů`))):el('p',{},'Zatím bez zápisů. Doplní se samy, až budeš zapisovat, jak ti je.')),
    el('div',{class:'dole'},doVlakna('doplnky','obrys vysoky chat',34),btn([ikona('list',34),el('span',{},'Přehled pro lékaře')],()=>jdi('lekar'),'plny vysoky')))}
function strKrev(){const r=radyKrve(),sk=[...new Set(r.map(x=>x[0].skupina))];
  return el('div',{class:'okraj sloupec'},nadpis('Všechny hodnoty','h1 stredni'),
    sk.map(s=>el('section',{},el('p',{class:'popis'},el('b',{},s)),r.filter(x=>x[0].skupina===s).map(x=>el('details',{class:'hodnota'},el('summary',{},radKrve(x)),[...x].reverse().map(k=>el('div',{class:'radek drobne'},el('span',{},`${datum(k.datum)}: ${kolik(k)}, ${k.lab}`),btn('Smazat',()=>{if(confirm(`Smazat ${k.parametr} z ${datum(k.datum)}?`)){zmen({typ:'krev-smaz',zaznam:k},0);kresli()}},'odkaz'))))))),formKrev())}
function formKrev(){const F={};const p=(id,popis,a={})=>{F[id]=el('input',{class:'txt',...a});return el('label',{},popis,F[id])};const msg=el('p',{role:'status'});
  const c=id=>{const t=F[id].value.trim().replace(/\s/g,'').replace(',','.');return t===''?null:Number(t)};
  const vypln=()=>{const k=radyKrve().find(x=>x[0].parametr===F.parametr.value.trim())?.at(-1);if(k){F.jednotka.value=k.jednotka;F.min.value=k.min==null?'':cz(k.min,2);F.max.value=k.max==null?'':cz(k.max,2)}};
  return el('details',{class:'formular'},el('summary',{},'Přidat výsledek'),el('datalist',{id:'parametry'},[...new Set(doc.krev.map(k=>k.parametr))].map(n=>el('option',{value:n}))),el('div',{class:'formgrid'},p('datum','Datum odběru',{type:'date',value:dnes(),max:dnes()}),p('parametr','Parametr',{list:'parametry',onchange:vypln}),p('hodnota','Hodnota',{inputmode:'decimal'}),p('jednotka','Jednotka'),p('min','Norma od',{inputmode:'decimal'}),p('max','Norma do',{inputmode:'decimal'}),p('lab','Laboratoř')),
    btn('Přidat',()=>{const h=c('hodnota'),mn=c('min'),mx=c('max'),n=F.parametr.value.trim();if(!F.datum.value||!n||h==null||[h,mn,mx].some(v=>v!=null&&!isFinite(v))){msg.textContent='Doplň datum, parametr a hodnotu číslem.';return}
      const st=doc.krev.findLast(k=>k.parametr===n);zmen({typ:'krev',zaznam:{datum:F.datum.value,lab:F.lab.value.trim()||'neuvedeno',skupina:st?.skupina||'Ostatní',parametr:n,hodnota:h,jednotka:F.jednotka.value.trim(),min:mn,max:mx,...(st?.mez&&mn===st.min&&mx===st.max?{mez:st.mez}:{})}},0);kresli()},'plny'),msg)}
function strLekar(){const dny=posledni(30),p=potizeZa(dny),sG=dny.filter(d=>Object.keys(G(d)).length),sD=dny.filter(d=>OTAZKY.some(q=>D(d)[q[0]]!=null)),m=mimoNormu(),h=q=>hodnoty(dny,q);
  const pr=(q,n,f)=>{const v=h(q);return v.length?[n,`${f(mean(v))} (${v.length} ${dni(v.length)})`]:null},sKys=dny.filter(d=>hodinyKysliku(d).length),nizke=nizkeNoci(sKys),min=h('kyslik_min'),vh=[...dnySDaty()].reverse().find(d=>V(d).vaha!=null),kratke=h('spanek').filter(v=>v<6.5).length;
  const mer=[pr('spanek','Spánek v průměru',cas),h('spanek').length&&['Noci pod 6,5 hodiny',`${kratke} z ${h('spanek').length}`],pr('tep_klid','Klidový tep v průměru',v=>cz(v,0)),pr('hrv','HRV v průměru',v=>cz(v,0)+' ms'),pr('kyslik','Kyslík ve spánku v průměru',v=>cz(v,0)+' %'),sKys.length&&['Dny s hodinovým průměrem kyslíku pod 90 %',`${nizke} z ${sKys.length}`],min.length&&['Nejnižší jednotlivá hodnota kyslíku',`${Math.min(...min)} %`],pr('kroky','Kroky v průměru',v=>cz(v,0)),vh&&['Poslední váha',`${cz(V(vh).vaha)} kg, ${datum(vh)}`]].filter(Boolean);
  const caj=W().otazky||'',tisk=el('p',{class:'jen-tisk predtisk'},caj),dv=(a,b)=>el('div',{class:'radek'},el('span',{},a),el('span',{class:'vpravo'},b));
  return el('div',{class:'okraj sloupec'},el('div',{class:'netisk sloupec'},nadpis('Posledních 30 dní na jedné A4','h1 stredni')),
    el('article',{class:'a4'},el('div',{class:'radek hlavicka'},el('b',{},'Jméno: ____________________'),el('span',{},`${kratce(dny[0])} – ${datum(dny.at(-1))}`)),
      el('section',{},el('h2',{},'Potíže, jak je pacient zapsal'),p.length?p.map(([a,b,c])=>dv(a,`${b} z ${c} zapsaných dnů`)):el('p',{},'V tomhle období nejsou žádné zápisy.')),
      el('section',{},el('h2',{},'Naměřily hodinky'),mer.length?mer.map(x=>dv(...x)):el('p',{},'Žádná data.')),
      el('section',{},el('h2',{},'Krev, poslední hodnota mimo normu nebo cíl'),m.length?m.map(r=>{const k=r.at(-1);return dv(`${k.parametr} (${datum(k.datum)}${overit(r)?', k ověření':''})`,`${cz(k.hodnota,2)} ${k.jednotka}, ${k.mez?'cíl':'norma'} ${mez(k)}`)}):el('p',{},'Nic mimo normu.')),
      el('section',{},el('h2',{},'Co není jisté'),el('p',{},`Hodinky měří na zápěstí jen orientačně, hlavně kyslík. Data z hodinek jsou z ${sG.length} a zápisy potíží z ${sD.length} z 30 dnů.`)),
      el('section',{},el('h2',{},'Na co se zeptat'),el('textarea',{class:'txt netisk','aria-label':'Na co se zeptat',placeholder:'Napiš si otázky pro lékaře',maxlength:1500,oninput:e=>{tisk.textContent=e.target.value},onchange:e=>web('otazky',e.target.value.trim())},caj),tisk)),
    el('div',{class:'dole netisk'},btn('Vytisknout nebo uložit PDF',()=>print(),'plny vysoky')))}

// ---------- PODROBNÁ DATA ----------
let cast='tyden',rozsah=30;
function strData(){const casti=[['tyden','7 dní',castTyden],['grafy','Grafy',castGrafy],['zaznamy','Záznamy',castZaznamy]],o=casti.find(c=>c[0]===cast)[2](),[uzel,po]=Array.isArray(o)?o:[o];
  return[el('div',{class:'sloupec bezmezer'},el('div',{class:'okraj'},nadpis('Podrobná data','h1 stredni'),el('div',{class:'prepinac',role:'group','aria-label':'Co ukázat'},casti.map(([k,t])=>el('button',{type:'button','aria-pressed':String(cast===k),onclick:()=>{cast=k;kresli()}},t)))),uzel),po]}
const ZNAKY={spanek:['mesic','ruzovasv'],kroky:['bota','oranzova'],tep_klid:['tep','kremova'],hrv:['srdce','ruzova'],stres_telo:['klubko','horcice'],kyslik:['plice','kremova'],vo2max:['bota','salvej'],energie:['slunce','horcice'],nalada:['kvet','salvej'],bolest_hlavy:['hlava','ruzovasv'],nafouklost:['bricho','oranzova'],voda:['sklenice','kremova'],vaha:['vaha','kremova']};
const VYZNAM={spanek:'Většině dospělých stačí 7 až 9 hodin.',kroky:'Kolik ses nachodil za celý den.',tep_klid:'Tep v úplném klidu. Vyšší než obvykle bývá při únavě, nemoci nebo po alkoholu.',hrv:'Rozdíly mezi údery srdce. Vyšší většinou znamená lepší odpočinek.',stres_telo:'Odhad hodinek podle srdce. Do 25 je klid, do 50 mírný stres.',kyslik:'Většinou bývá 95 % a víc. Zápěstí měří jen orientačně.',vo2max:'Odhad kondice. Vyšší je lepší.'};
const ODCHYLKA={spanek:.75,kroky:2000,tep_klid:3,hrv:8,stres_telo:6,vo2max:1};
const median=a=>{const b=[...a].sort((x,y)=>x-y),m=b.length>>1;return b.length%2?b[m]:(b[m-1]+b[m])/2};
const nejHodina=d=>{const h=hodinyKysliku(d);return h.length?Math.min(...h):null};
// porovnání s vlastními předchozími dny; pod 5 dní nic netvrdí
function obvykle(pole,den,f){if(castDne(den,pole))return`Stav ${den===dnes()?'':datum(den)+' '}v ${new Date(doc.garmin.stazeno).toLocaleTimeString('cs-CZ',{hour:'numeric',minute:'2-digit'})}, den ještě neskončil. Srovnám ho, až bude celý.`;const pred=hodnoty(posledni(30,plus(den,-1)),pole);if(pred.length<5)return'Na srovnání je zatím málo dní.';
  const m=median(pred),mez=Math.max(ODCHYLKA[pole],1.5*median(pred.map(x=>Math.abs(x-m)))),r=V(den)[pole]-m;return Math.abs(r)<=mez?'Jako obvykle.':`${(/spanek|kroky/.test(pole)?['Víc','Míň']:['Vyšší','Nižší'])[r>0?0:1]} než obvykle, bývá kolem ${f(m)}.`}
function vetaKyslik(dny){const m=dny.filter(d=>hodinyKysliku(d).length),n=nizkeNoci(m);return n?`Pod 90 % klesl ${n<5?'ve':'v'} ${n} z ${m.length} nocí.${n>1?' Zápěstí se u kyslíku často plete.':''}`:'V žádné noci neklesl pod 90 %.'}
const SKUPINY=[['zelenina',/paprik|rajč|mrk|okurk|špenát|cuket|fazolk|salát|zelenin|pastinák|dýn/i],['ovoce',/borův|jahod|malin|pomeran|kiwi|banán|citron|ovoc|jabl/i],['maso',/kuř|kure|hověz|vepř|krůt|maso|šunk|steak|burger|játra/i],['ryby',/ryb|losos|sardin|tuňák|tresk|pstruh|makrel|krevet/i],['vejce',/vejc|vajíč|omelet/i],['mléčné výrobky',/sýr|parmaz|tvaroh|jogurt|mlék|cottage|whey/i],['ořechy',/ořech|mandl|makad/i],['přílohy',/rýž|brambor|batát|pohank|vloč|těstovin|nudl|chléb|kaš|hranol|polent/i]];
function jidlaTydne(){const dny=posledni(7).filter(d=>jidlaDne(d).length).reverse(),vse=dny.flatMap(jidlaDne);if(!vse.length)return null;
  const t=vse.flatMap(x=>x.polozky.map(p=>p.nazev)).join(' | '),ma=SKUPINY.filter(x=>x[1].test(t)).map(x=>x[0]),neni=SKUPINY.filter(x=>!x[1].test(t)).map(x=>x[0]);
  return el('section',{},el('h2',{},'Jídlo z fotek'),el('p',{class:'drobne'},'Čísla jsou odhad. Co jsi nevyfotil, tu chybí.'),el('p',{class:'veta'},`Bylo tam: ${ma.join(', ')||'zatím nepoznám'}.`),vse.length>=10&&neni.length>0&&el('p',{class:'veta'},`Na fotkách nebyly: ${neni.join(', ')}. Jestli je jíš jindy, je to v pořádku.`),
    dny.map(d=>{const[k,b]=souctyJidel(jidlaDne(d));return el('details',{class:'hodnota metrika'},el('summary',{},el('div',{class:'rad'},el('b',{},datum(d)),el('span',{},`asi ${cz(k,0)} kcal, ${cz(b,0)} g bílkovin`))),el('div',{class:'poDnech'},seznamJidel(jidlaDne(d))))}))}
function castTyden(){const dny=posledni(7),pis=d=>dt(d).toLocaleDateString('cs-CZ',{weekday:'short'}).replace(/^./,c=>c.toUpperCase());
  const rad=([pole,n,f,od,doo])=>{const kys=pole==='kyslik',v=dny.map(d=>V(d)[pole]??null),i=v.findLastIndex(x=>x!=null);if(i<0)return null;
    const sl=kys?dny.map((d,k)=>v[k]==null?null:nejHodina(d)??v[k]):v,mx=doo??Math.max(...sl)*1.05,popis=k=>v[k]==null?'nic':f(v[k])+(kys&&nejHodina(dny[k])!=null?`, nejnižší hodina ${nejHodina(dny[k])} %`:'');
    const veta=kys?vetaKyslik(dny):ODCHYLKA[pole]?obvykle(pole,dny[i],f):'';
    return el('details',{class:'hodnota metrika'},el('summary',{},el('div',{class:'rad'},el('span',{class:'kruh '+ZNAKY[pole][1]},ikona(ZNAKY[pole][0],32)),el('div',{class:'roste'},el('b',{},n),el('div',{class:'drobne'},`${denSlovy(dny[i])} ${f(v[i])}`)),
        el('div',{class:'sloupky','aria-hidden':'true'},sl.map((x,k)=>el('span',{class:k===i?'ted':null},el('i',{class:kys&&x!=null&&x<90?'nizko':null,style:`height:${x==null?0:Math.max(3,Math.round((x-od)/((mx-od)||1)*34))}px`}),pis(dny[k]))))),
        veta&&el('p',{class:'veta'},veta)),
      el('div',{class:'poDnech'},VYZNAM[pole]&&el('p',{class:'drobne'},VYZNAM[pole]),kys&&el('p',{class:'drobne'},'Sloupce ukazují nejnižší hodinu každé noci od 80 do 100 %. Oranžové jsou pod 90 %.'),dny.map((d,k)=>el('div',{class:'radek drobne'},el('span',{},`${pis(d)} ${kratce(d)}`),el('b',{},popis(k)))).reverse()))};
  const q=p=>{const o=OTAZKY.find(x=>x[0]===p);return v=>slovne(o,v)},A=[['spanek','Spánek',cas,0],['kroky','Kroky',v=>cz(v,0),0],['tep_klid','Klidový tep',v=>cz(v,0),0],['hrv','HRV',v=>cz(v,0)+' ms',0],['stres_telo','Stres z hodinek',v=>cz(v,0)+' ze 100',0],['kyslik','Kyslík ve spánku',v=>`průměr ${cz(v,0)} %`,80,100],['vo2max','VO2max',v=>cz(v),0]].map(rad).filter(Boolean),
    B=[['energie','Energie',q('energie'),0,10],['nalada','Nálada',q('nalada'),0,10],['bolest_hlavy','Hlava',q('bolest_hlavy'),0,5],['nafouklost','Břicho',q('nafouklost'),0,5],['voda','Voda',v=>`${v} ${v<5?'sklenice':'sklenic'}`,0],['vaha','Váha',v=>cz(v)+' kg',0]].map(rad).filter(Boolean);
  return el('div',{class:'zdroje'},el('section',{},el('h2',{},'Z hodinek'),el('p',{class:'drobne'},'Každý sloupec je jeden den, dnešní ještě neskončil. Ťukni na řádek a uvidíš čísla.'),A.length?A:el('p',{},'Za posledních 7 dní nic nepřišlo.')),
    el('section',{},el('h2',{},'Zapsal jsi ty'),B.length?[el('p',{class:'drobne'},'Mezera znamená den bez zápisu.'),B]:[el('p',{},'Za posledních 7 dní tu není žádný zápis.'),btn('Zapsat dnešek',()=>zapisDen(dnes()),'plny')]),jidlaTydne())}
function rada(){const kl=dnySDaty(),konec=dnes();let od=rozsah?plus(konec,-(rozsah-1)):(kl[0]||konec);const o=[];for(let d=od;d<=konec;d=plus(d,1))o.push(d);return o}
function body(dny,pole){const po7=dny.length>100;if(!po7)return dny.map(d=>({osa:kratce(d),popis:datum(d),v:pole.map(p=>H(d,p))}));
  const o=[];for(let i=dny.length;i>0;i-=7){const t=dny.slice(Math.max(0,i-7),i);o.unshift({osa:kratce(t[0]),popis:`${kratce(t[0])} – ${datum(t.at(-1))}, průměr`,v:pole.map(p=>mean(hodnoty(t,p)))})}return o}
function castGrafy(){const dny=rada(),g=el('div',{class:'grafy'}),kreslit=[],prazdne=[],[A,B,C]=BARVY,po7=dny.length>100?', týdenní průměry':'';
  const add=(n,sub,serie,volby)=>{const b=body(dny,serie.map(z=>z.pole));if(!b.some(x=>x.v.some(v=>v!=null))){prazdne.push(malym(n));return}
    const v=hodnoty(dny,serie[0].pole),host=el('div');g.append(el('section',{class:'bily'},el('h2',{},n),el('p',{class:'drobne'},`${sub}${sub?', ':''}průměr ${cz(mean(v),volby.des??1)}, ${v.length} ${dni(v.length)}${po7}`),VYZNAM[serie[0].pole]&&el('p',{class:'drobne'},VYZNAM[serie[0].pole]),serie.length>1&&el('div',{class:'legenda'},serie.map(z=>el('span',{},el('i',{style:`background:${z.barva}`}),z.nazev))),host));kreslit.push(()=>graf(host,{body:b,serie,...volby}))};
  const s=(pole,nazev,barva)=>({pole,nazev,barva}),sl5={typ:'sloupce',ymin:0,ymax:5,dilky:[0,1,2,3,4,5]};
  add('Spánek','hodiny',[s('spanek','Spánek',B)],{typ:'sloupce',ymin:0,jedn:'h'});
  add('Kyslík ve spánku','% z hodinek',[s('kyslik','Průměr ve spánku',B),s('kyslik_min','Nejnižší za den',A)],{typ:'cary',jedn:'%',des:0});
  add('Energie a nálada','1–10',[s('energie','Energie',A),s('nalada','Nálada',B)],{typ:'cary',ymin:1,ymax:10,dilky:[1,4,7,10]});
  add('Bolest hlavy','0–5',[s('bolest_hlavy','Bolest hlavy',A)],sl5);add('Nafouklost','0–5',[s('nafouklost','Nafouklost',A)],sl5);
  add('Klidový tep','',[s('tep_klid','Klidový tep',A)],{typ:'cary',jedn:'tepů',des:0});add('HRV','ms',[s('hrv','HRV',B)],{typ:'cary',jedn:'ms',des:0});
  add('Stres z hodinek','0–100',[s('stres_telo','Stres z hodinek',C)],{typ:'sloupce',ymin:0,ymax:100,dilky:[0,25,50,75,100],des:0});add('Stres podle tebe','1–10',[s('stres','Stres',C)],{typ:'cary',ymin:1,ymax:10,dilky:[1,4,7,10]});
  add('Kroky','za den',[s('kroky','Kroky',C)],{typ:'sloupce',ymin:0,des:0});add('Pohyb','minuty',[s('sport_min','Pohyb',C)],{typ:'sloupce',ymin:0,jedn:'min',des:0});add('VO2max','',[s('vo2max','VO2max',C)],{typ:'cary'});
  add('Váha','kg',[s('vaha','Váha',A)],{typ:'cary',jedn:'kg'});add('Voda','sklenice',[s('voda','Voda',B)],{typ:'sloupce',ymin:0});add('Krevní tlak','mmHg',[s('tlak_sys','Horní',A),s('tlak_dia','Dolní',B)],{typ:'cary',des:0,jedn:'mmHg'});
  return[el('div',{},el('div',{class:'okraj'},el('div',{class:'prepinac mensi',role:'group','aria-label':'Období'},[[7,'7 dní'],[30,'30 dní'],[90,'90 dní'],[0,'Vše']].map(([n,t])=>el('button',{type:'button','aria-pressed':String(rozsah===n),onclick:()=>{rozsah=n;kresli()}},t)))),g,prazdne.length>0&&el('p',{class:'okraj'},`Bez dat v tomhle období: ${prazdne.join(', ')}.`)),()=>kreslit.forEach(f=>f())]}
function castZaznamy(){const kl=dnySDaty().reverse(),i=el('input',{type:'date',class:'txt kratky','aria-label':'Který den',value:plus(dnes(),-1),max:dnes()});
  return el('div',{class:'okraj sloupec'},el('div',{class:'radek'},i,btn('Doplnit den',()=>{if(i.value&&i.value<=dnes())zapisDen(i.value)},'plny maly')),el('div',{},kl.map(k=>{const g=G(k),s=souhrnDne(k);return el('button',{type:'button',class:'rad denrad',onclick:()=>zapisDen(k)},el('div',{},el('b',{},datum(k)),el('div',{},s||'Bez tvého zápisu'),el('div',{class:'drobne'},Object.keys(g).length?`Hodinky: ${[g.spanek!=null&&'spánek '+cas(g.spanek),g.kroky!=null&&cz(g.kroky,0)+' kroků',g.sport].filter(Boolean).join(', ')||'jen dílčí data'}`:'Hodinky nic neposlaly')))})))}

// ---------- NASTAVENÍ ----------
function strNastaveni(){const zaloha=()=>{const a=el('a',{href:URL.createObjectURL(new Blob([JSON.stringify(doc,null,1)],{type:'application/json'})),download:`zdravi-${dnes()}.json`});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
  return el('div',{class:'okraj sloupec'},nadpis('Nastavení','h1 stredni'),el('p',{},garminPotiz()||(maGarmin()?`Hodinky poslaly data naposledy ${new Date(doc.garmin.stazeno).toLocaleString('cs-CZ',{day:'numeric',month:'numeric',hour:'numeric',minute:'2-digit'})}.`:'Hodinky zatím nic neposlaly.')),
    !ukazka&&btn([ikona('stahnout'),'Stáhnout zálohu'],zaloha,'obrys sikonou'),!ukazka&&btn([ikona('ukazka'),'Ukázat s ukázkovými daty'],()=>{zapniUkazku()},'obrys sikonou'),!LOCAL&&!ukazka&&!!window.PublicKeyCredential&&(tvar.get()?btn(`Vypnout ${ZPUSOB}`,()=>{tvar.del();kresli()},'odkaz stred'):btn(`Zapnout ${ZPUSOB}`,()=>zapniOblicej().then(kresli,x=>stav(x.message==='nepodporuje'?'Tenhle prohlížeč to neumí.':'Nepovedlo se to zapnout.',true)),'obrys')),!LOCAL&&btn([ikona('zamek'),'Zamknout'],zamkni,'obrys sikonou'))}

// ---------- ukázka ----------
function zapniUkazku(){moje=doc;doc=structuredClone(doc);ukazka=true;let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;doc.dny={};doc.krev=[['Vitamin B6',18,'nmol/l',20,125],['Hemoglobin',148,'g/l',135,175]].map(([parametr,hodnota,jednotka,min,max])=>({datum:plus(dnes(),-40),lab:'Ukázka',skupina:'Ukázka',parametr,hodnota,jednotka,min,max}));doc.web={chat:W().chat,odkazy:W().odkazy};doc.jidla={};doc.asistent={doplnky:{plan_z:plus(dnes(),-20),casti:[{kdy:'Ráno k jídlu',od:5,veci:['Ukázkový vitamin']},{kdy:'Večer',od:18,veci:['Ukázkový minerál']}]},snidane:[{nazev:'Ukázková kaše s ovocem',kcal:500,bilkoviny:25},{nazev:'Ukázková omeleta',kcal:520,bilkoviny:30}],tipy:{obed:[{nazev:'Ukázkové kuře s rýží',kcal:650,bilkoviny:40},{nazev:'Ukázkový losos',kcal:640,bilkoviny:38}],vecere:[{nazev:'Ukázková polévka',kcal:450,bilkoviny:20},{nazev:'Ukázkový salát',kcal:430,bilkoviny:22}]},trenink:{stav:'plan',proc:'Ukázkový plán.',tyden:Object.fromEntries([1,2,3,4,5,6,7].map(i=>[i,{text:'Procházka',delka:30,intenzita:'lehce',obsah:['Klidná chůze'],proc:'Ukázka důvodu.'}]))},kontroly:[{klic:'ukazka',co:'Preventivní prohlídka',proc:'Ukázka důvodu.',probrat:'Při nejbližší návštěvě.',priorita:'střední',kdy:'do jara',stav:'ceka'}]};const gd={};doc.garmin={dny:gd,stazeno:new Date().toISOString()};
  const omez=(a,b,v)=>Math.max(a,Math.min(b,Math.round(v)));
  for(let i=89;i>=0;i--){const d={},g={},sp=i<2?5.6+r()*.3:5.4+r()*3,j=doc.potraviny.filter((p,k)=>r()<[.3,.22,.18,.15][k]);
    g.spanek=+sp.toFixed(2);g.skore=omez(40,98,sp*9.5+r()*12);g.kroky=4000+Math.round(r()*8000);g.tep_klid=omez(45,70,58-sp*.6+r()*4);g.hrv=omez(25,90,38+sp*3+r()*5);g.stres_telo=omez(10,80,22+r()*20);g.kyslik=94+omez(0,3,r()*3);g.kyslik_min=88+omez(0,4,r()*4);
    d.energie=omez(1,10,sp<6.5?2+r()*4:5+r()*4);d.nalada=omez(1,10,4+r()*5);if(j.length)d.jidlo=j;d.jidlo_ne=doc.potraviny.filter(p=>!j.includes(p));d.nafouklost=omez(0,5,r()*2+(j.includes(doc.potraviny[0])?1.8:0));d.bolest_hlavy=r()<.12?1+Math.floor(r()*4):0;if(i%6===0)d.vaha=+(80+r()).toFixed(1);const k=plus(dnes(),-i);if(i)doc.dny[k]=d;gd[k]=g}
  tab='dnes';kresli();scrollTo(0,0)}
function vypniUkazku(){doc=moje;moje=null;ukazka=false;tab='dnes';kresli();scrollTo(0,0)}

// ---------- vykreslení ----------
const TABY=[['dnes','Dnes'],['jidlo','Jídlo'],['fitness','Fitness'],['souvislosti','Souvislosti'],['zdravi','Zdraví']];
const STRANKY={dnes:strDnes,jidlo:strJidlo,fitness:strFitness,souvislosti:strSouvislosti,zdravi:strZdravi,zapis:strZapis,krev:strKrev,lekar:strLekar,data:strData,nastaveni:strNastaveni};
const PLOCHA={dnes:'#f3eddf',jidlo:'#ecd192',fitness:'#ecbd9d',nastaveni:'#f3eddf',zapis:'#f3eddf',souvislosti:'#e6c9c1',data:'#b9c4cc',zdravi:'#bfc7a3',krev:'#bfc7a3',lekar:'#bfc7a3'};
const IKONA_TABU={dnes:'oko',jidlo:'talir',fitness:'bota',souvislosti:'smycky',zdravi:'srdce'},noc=matchMedia('(prefers-color-scheme:dark)');
function obarvi(b){document.documentElement.style.setProperty('--barva',b);document.querySelector('meta[name=theme-color]').content=noc.matches?'#171412':b}
noc.addEventListener('change',()=>obarvi(doc?PLOCHA[tab]:PLOCHA.dnes));
function jdi(t){tab=t;history.pushState({tab:t},'');kresli();scrollTo(0,0);document.querySelector('#main h1')?.focus({preventScroll:true})}
addEventListener('popstate',e=>{if(!doc)return;tab=STRANKY[e.state?.tab]?e.state.tab:'dnes';if(tab!=='zapis')den=dnes();kresli();scrollTo(0,0)});
function kresli(){skryjTip();$('banner').hidden=!ukazka;const hlavni=TABY.some(t=>t[0]===tab);obarvi(PLOCHA[tab]);
  $('horni').hidden=tab==='zapis';$('tabs').hidden=!hlavni;$('zpet').hidden=hlavni;$('nastaveni').hidden=!hlavni;$('kde').textContent=tab==='dnes'?dt(dnes()).toLocaleDateString('cs-CZ',{weekday:'long',day:'numeric',month:'long'}).replace(/^./,c=>c.toUpperCase()):{zdravi:'Zdraví',jidlo:'Příštích 7 dní',fitness:'Příštích 7 dní',souvislosti:'Souvislost týdne'}[tab]||'';
  $('tabs').replaceChildren(...TABY.map(([k,t])=>el('button',{type:'button','aria-current':tab===k?'page':null,onclick:()=>{if(tab!==k)jdi(k)}},ikona(IKONA_TABU[k],32,tab===k?2.6:1.5),el('span',{},t))));
  const o=STRANKY[tab](),[uzel,po]=Array.isArray(o)?o:[o];$('main').replaceChildren(uzel);po?.()}
let sirka=innerWidth,rs;addEventListener('resize',()=>{if(innerWidth===sirka)return;sirka=innerWidth;clearTimeout(rs);rs=setTimeout(()=>{if(doc&&tab==='data')kresli()},150)});
$('zpet').addEventListener('click',()=>history.back());$('konec-ukazky').addEventListener('click',vypniUkazku);$('nastaveni').append(ikona('nastaveni',28,1.8));$('nastaveni').addEventListener('click',()=>jdi('nastaveni'));

// ---------- přihlášení ----------
// Dlouhé heslo odemkne klic.json z webu, Face ID kopii uloženou v zařízení. PIN odemkne kopii uloženou jen v tomhle zařízení, má 5 pokusů.
const PIN='prehled.pin',PIN_MIN=6,POKUSU=5;let rezim='heslo';
const trvale={get:()=>{try{return JSON.parse(localStorage.getItem(PIN))}catch{return null}},set:v=>localStorage.setItem(PIN,JSON.stringify(v)),del:()=>{try{localStorage.removeItem(PIN)}catch{}}};
async function odvod(heslo,s,i,ucel){const z=await crypto.subtle.importKey('raw',new TextEncoder().encode(heslo),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:i,hash:'SHA-256'},z,{name:'AES-GCM',length:256},false,[ucel])}
async function rozsifruj(k,heslo){const key=await odvod(heslo,fromB64(k.s),k.i,'decrypt');try{return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:fromB64(k.v)},key,fromB64(k.d))))}catch{return null}}
async function odemkni(heslo){const r=await fetch('klic.json',{cache:'no-store'});if(!r.ok)throw Error('Přístup zatím není nastavený');const o=await rozsifruj(await r.json(),heslo);if(!o)throw Error('Heslo nesedí, zkus to znovu');return o}
async function ulozPin(pin,data){const s=crypto.getRandomValues(new Uint8Array(16)),v=crypto.getRandomValues(new Uint8Array(12)),i=1000000;const d=await crypto.subtle.encrypt({name:'AES-GCM',iv:v},await odvod(pin,s,i,'encrypt'),new TextEncoder().encode(JSON.stringify(data)));trvale.set({s:toB64(s),v:toB64(v),i,d:toB64(new Uint8Array(d)),pokusy:0})}
async function odemkniPinem(pin){const k=trvale.get();if(!k)throw Error('PIN tu není nastavený');k.pokusy++;trvale.set(k);const o=await rozsifruj(k,pin);if(o){k.pokusy=0;trvale.set(k);return o}
  const zb=POKUSU-k.pokusy;if(zb>0)throw Error(`PIN nesedí, zbývá pokusů: ${zb}`);trvale.del();ukazLogin('heslo');throw Error('PIN jsem po pěti chybách smazal, zadej dlouhé heslo')}
// Face ID: telefon po ověření obličeje vydá tajemství (WebAuthn PRF), které odemkne přístup zašifrovaný jen v tomhle zařízení. Bez obličeje je uložená kopie k ničemu.
const OBLICEJ='prehled.oblicej',IPHONE=/iPhone|iPad/.test(navigator.userAgent),ZPUSOB=IPHONE?'Face ID':'otisk nebo obličej';
const tvar={get:()=>{try{return JSON.parse(localStorage.getItem(OBLICEJ))}catch{return null}},set:v=>localStorage.setItem(OBLICEJ,JSON.stringify(v)),del:()=>{try{localStorage.removeItem(OBLICEJ)}catch{}},nechce:()=>{try{return!!localStorage.getItem(OBLICEJ+'.ne')}catch{return false}}};
const umiOblicej=async()=>{try{return!LOCAL&&!!window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()}catch{return false}};
const nahoda=n=>crypto.getRandomValues(new Uint8Array(n)),klicTvare=(b,ucel)=>crypto.subtle.importKey('raw',b,'AES-GCM',false,[ucel]);
async function tajemstvi(id,sul){const c=await navigator.credentials.get({publicKey:{challenge:nahoda(32),rpId:location.hostname,allowCredentials:[{type:'public-key',id,transports:['internal']}],userVerification:'required',timeout:60000,extensions:{prf:{eval:{first:sul}}}}});return c?.getClientExtensionResults().prf?.results?.first}
async function zapniOblicej(){const sul=nahoda(32),c=await navigator.credentials.create({publicKey:{challenge:nahoda(32),rp:{id:location.hostname,name:'Přehled'},user:{id:nahoda(16),name:'Přehled',displayName:'Přehled'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'preferred',userVerification:'required'},timeout:60000,extensions:{prf:{eval:{first:sul}}}}});
  const id=new Uint8Array(c.rawId),e=c.getClientExtensionResults().prf;if(!e?.enabled&&!e?.results)throw Error('nepodporuje');
  const t=e.results?.first||await tajemstvi(id,sul);if(!t)throw Error('nepodporuje');
  const v=nahoda(12),d=await crypto.subtle.encrypt({name:'AES-GCM',iv:v},await klicTvare(t,'encrypt'),new TextEncoder().encode(JSON.stringify(pristup)));
  tvar.set({id:toB64(id),s:toB64(sul),v:toB64(v),d:toB64(new Uint8Array(d))})}
async function odemkniOblicejem(){const k=tvar.get(),t=await tajemstvi(fromB64(k.id),fromB64(k.s));if(!t)throw Error('nepodporuje');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:fromB64(k.v)},await klicTvare(t,'decrypt'),fromB64(k.d))))}
async function poOvereni(){if(!tvar.get()&&!tvar.nechce()&&await umiOblicej())ukazLogin('novyOblicej');else if(!tvar.get()&&!trvale.get())ukazLogin('novy');else ukazAplikaci()}
let overuje=false;
async function oblicejem(potichu){if(overuje)return false;overuje=true;let zruseno=false;const msg=t=>{$('login-msg').textContent=t};
  try{if(rezim==='novyOblicej'){await zapniOblicej();ukazAplikaci()}
    else{const p=await odemkniOblicejem();msg('Chvilku…');pristup=p;doc=await nacti();ls.set('p',JSON.stringify(pristup));ukazAplikaci()}}
  catch(x){zruseno=x.name==='NotAllowedError';if(x instanceof Neplatny){tvar.del();trvale.del();ukazLogin('heslo',x.message+'.')}
    else if(x.message==='nepodporuje'){tvar.del();ukazLogin(rezim==='novyOblicej'&&!trvale.get()?'novy':trvale.get()?'pin':'heslo','Tenhle prohlížeč to neumí.')}
    else msg(x.name==='NotAllowedError'||x.name==='AbortError'?potichu?'':'Ověření se nepovedlo. Zkus to znovu.':x.name==='OperationError'?'Uložený přístup nejde otevřít. Přihlas se jinak.':x.message+'.')}
  finally{overuje=false}return zruseno}
// Po otevření se Face ID spustí samo. Safari ho odmítne, dokud stránka nemá fokus, proto se na něj čeká a okamžité odmítnutí se zkusí znovu.
// Když se okno ukázalo a on ho zavřel, znovu samo nevyskočí; stačí klepnout kamkoliv.
let hlidam=false;
async function samo(){if(hlidam)return;hlidam=true;
  try{for(let i=0,pokus=0;i<100&&pokus<4&&rezim==='oblicej'&&!$('login').hidden;i++){if(document.hidden||!document.hasFocus()||overuje){if(i%5===4)window.focus();await spi(100);continue}
    const t=performance.now();pokus++;if(!await oblicejem(true)||performance.now()-t>700)break;await spi(400)}}
  finally{hlidam=false}}
const ceka=()=>rezim==='oblicej'&&!$('login').hidden&&$('app').hidden;
document.addEventListener('click',e=>{if(ceka()&&!e.target.closest('button'))oblicejem()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&ceka())samo()});addEventListener('pageshow',e=>{if(e.persisted&&ceka())samo()});
function ukazLogin(r,zprava=''){rezim=r;const novy=r==='novy',h=$('heslo'),tv=r==='oblicej'||r==='novyOblicej';$('app').hidden=true;$('login').hidden=false;obarvi(PLOCHA.dnes);
  $('heslo-popis').textContent=r==='heslo'?'Dlouhé heslo':novy?`Nový PIN, aspoň ${PIN_MIN} znaků`:'PIN';$('login-popis').hidden=!novy&&r!=='novyOblicej';$('login-popis').textContent=novy?'Příště se na tomhle zařízení přihlásíš jen PINem.':`Příště nic nepiš, stačí ${ZPUSOB}.`;h.hidden=$('heslo-popis').hidden=tv;h.required=!tv;
  $('heslo2').hidden=$('heslo2-popis').hidden=!novy;$('heslo2').required=novy;h.autocomplete=r==='heslo'?'current-password':'off';h.value=$('heslo2').value='';
  $('otevrit').textContent=novy?'Uložit PIN':'Otevřít';$('jinak').hidden=r==='heslo';$('jinak').textContent=novy?'Teď ne':'Zapomněl jsem PIN';$('login-msg').textContent=zprava;
  if(tv){$('otevrit').textContent=r==='oblicej'?`Otevřít přes ${ZPUSOB}`:`Zapnout ${ZPUSOB}`;$('jinak').textContent=r==='oblicej'?'Otevřít jinak':'Teď ne';$('otevrit').focus()}else h.focus()}
function ukazAplikaci(){$('login').hidden=true;$('app').hidden=false;history.replaceState({tab:'dnes'},'');tab='dnes';kresli();obnovNoc();nactiPocasi();nactiRecepty()}
$('login').addEventListener('submit',async e=>{e.preventDefault();if(rezim==='oblicej'||rezim==='novyOblicej')return oblicejem();const h=$('heslo').value.trim(),msg=t=>{$('login-msg').textContent=t};$('otevrit').disabled=true;msg('Chvilku…');
  try{if(rezim==='novy'){if(h.length<PIN_MIN)throw Error(`PIN musí mít aspoň ${PIN_MIN} znaků`);if(h!==$('heslo2').value.trim())throw Error('PINy se neshodují');await ulozPin(h,pristup);ukazAplikaci()}
    else{const pinem=rezim==='pin';pristup=pinem?await odemkniPinem(h):await odemkni(h);doc=await nacti();ls.set('p',JSON.stringify(pristup));await poOvereni()}}
  catch(x){if(x instanceof Neplatny){trvale.del();tvar.del();ukazLogin('heslo')}else $('heslo').value='';msg(x.message+'.')}
  $('otevrit').disabled=false});
$('jinak').addEventListener('click',()=>{if(rezim==='novy')ukazAplikaci();else if(rezim==='novyOblicej'){try{localStorage.setItem(OBLICEJ+'.ne','1')}catch{}if(trvale.get())ukazAplikaci();else ukazLogin('novy')}else if(rezim==='oblicej')ukazLogin(trvale.get()?'pin':'heslo');else{trvale.del();ukazLogin('heslo')}});
async function zamkni(){if(fronta.length)await uloz();if(fronta.length&&!confirm('Poslední změny se neuložily. Opravdu zamknout?'))return;ls.del('p');ls.set('zamceno','1');fronta=[];location.reload()}
(async()=>{let zprava='';try{if(LOCAL){doc=await nacti();return ukazAplikaci()}const p=ls.get('p');if(p){pristup=JSON.parse(p);doc=await nacti();return ukazAplikaci()}}
  catch(e){if(LOCAL){document.body.textContent=e.message;return}ls.del('p');if(e instanceof Neplatny){trvale.del();tvar.del()}zprava=e.message+'.'}
  ukazLogin(tvar.get()?'oblicej':trvale.get()?'pin':'heslo',zprava);const z=ls.get('zamceno');ls.del('zamceno');if(rezim==='oblicej'&&!z)samo()})();
