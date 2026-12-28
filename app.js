'use strict';
// ---------- pomůcky ----------
const $=id=>document.getElementById(id);
function el(tag,props,...kids){const e=document.createElement(tag);for(const[k,v]of Object.entries(props||{})){if(v==null||v===false)continue;
  if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='value')e.value=v;else e.setAttribute(k,v===true?'':v)}
  for(const c of kids.flat())if(c!=null&&c!==false)e.append(c);return e}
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
let doc=null,ukazka=false,moje=null,den=dnes(),tab='dnes',rozsah=30;
let fronta=[],casovac=null,uklada=false;
function stav(t,err){$('stav').textContent=t;$('stav').className=err?'err':''}
const D=(d=den)=>doc.dny[d]||{};              // ruční zápis
const G=(d=den)=>doc.garmin?.dny?.[d]||{};    // z Garminu
const V=(d=den)=>({...G(d),...D(d)});         // dohromady, ruční zápis má přednost
const dnySDaty=()=>[...new Set([...Object.keys(doc.dny),...Object.keys(doc.garmin?.dny||{})])].sort();
const maGarmin=()=>!!doc.garmin?.stazeno;
function proved(x,z){if(z.typ==='den'){const o=x.dny[z.den]||(x.dny[z.den]={});if(z.hodnota==null||z.hodnota===''||(Array.isArray(z.hodnota)&&!z.hodnota.length))delete o[z.pole];else o[z.pole]=z.hodnota;if(!Object.keys(o).length)delete x.dny[z.den]}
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
  if(doc&&!ukazka&&!fronta.length&&!uklada&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){try{const n=await nacti();if(!fronta.length&&!ukazka){doc=n;kresli()}}catch{}}});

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
  if(pasmo)s.append(sv('rect',{x:L,y:y(pasmo[1]),width:iw,height:Math.max(1,y(pasmo[0])-y(pasmo[1])),fill:'#ffffff',opacity:.07}));
  for(const t of dilky||kroky_osy(lo,hi))s.append(sv('line',{x1:L,x2:L+iw,y1:y(t),y2:y(t),stroke:'#2a2d35'}),sv('text',{x:L-7,y:y(t)+4,'text-anchor':'end'},cz(t,2)));
  const krok=Math.max(1,Math.ceil(n/Math.max(2,Math.floor(iw/58))));
  for(let i=n-1;i>=0;i-=krok)s.append(sv('text',{x:x(i),y:H-6,'text-anchor':'middle'},body[i].osa));
  if(typ==='sloupce'){const w=Math.max(1,Math.min(24,bw-2));body.forEach((b,i)=>{const v=b.v[0];if(v==null)return;const h=y(lo)-y(v),r=Math.min(4,w/2,Math.max(0,h));
      if(h<=.5){s.append(sv('rect',{x:x(i)-w/2,y:y(lo)-2,width:w,height:2,fill:serie[0].barva}));return}
      s.append(sv('path',{d:`M${x(i)-w/2} ${y(lo)}v${-(h-r)}q0 ${-r} ${r} ${-r}h${w-2*r}q${r} 0 ${r} ${r}v${h-r}z`,fill:serie[0].barva}))})}
  if(cil){s.append(sv('line',{x1:L,x2:L+iw,y1:y(cil.v),y2:y(cil.v),stroke:'#a4a8b2','stroke-width':1.5,'stroke-dasharray':'6 4'}),sv('text',{x:L+iw,y:y(cil.v)-6,'text-anchor':'end',style:'fill:#f1f1f2;paint-order:stroke;stroke:#15171c;stroke-width:5px;stroke-linejoin:round'},cil.popis))}
  if(typ==='cary'){const konce=[];serie.forEach((z,k)=>{const pts=body.map((b,i)=>b.v[k]==null?null:[x(i),y(b.v[k]),b.v[k]]).filter(Boolean);if(!pts.length)return;
      s.append(sv('path',{d:'M'+pts.map(p=>p[0]+' '+p[1]).join('L'),fill:'none',stroke:z.barva,'stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round'}));
      (n<=14||pts.length<=10?pts:[pts.at(-1)]).forEach(p=>s.append(sv('circle',{cx:p[0],cy:p[1],r:4,fill:z.barva,stroke:'#15171c','stroke-width':2})));konce.push(pts.at(-1))});
    const ys=konce.map(p=>p[1]).sort((a,b)=>a-b);if(ys.every((v,i)=>!i||v-ys[i-1]>=13))konce.forEach(p=>s.append(sv('text',{class:'v',x:Math.min(p[0]+8,W-26),y:p[1]+4},cz(p[2],des))))}
  const vlas=sv('line',{y1:T,y2:T+ih,stroke:'#a4a8b2',opacity:0});s.append(vlas);
  const hit=sv('rect',{x:L,y:0,width:iw,height:H,fill:'transparent'});s.append(hit);
  const plne=body.map((b,i)=>b.v.some(v=>v!=null)?i:-1).filter(i=>i>=0);
  hit.addEventListener('pointermove',ev=>{const r=s.getBoundingClientRect(),px=(ev.clientX-r.left)*W/r.width;const i=plne.reduce((a,b)=>Math.abs(x(b)-px)<Math.abs(x(a)-px)?b:a);
    vlas.setAttribute('x1',x(i));vlas.setAttribute('x2',x(i));vlas.setAttribute('opacity',.6);
    ukazTip(ev,[el('div',{class:'sub'},body[i].popis),...serie.map((z,k)=>el('div',{},el('span',{class:'key',style:`background:${z.barva}`}),el('b',{},body[i].v[k]==null?'–':cz(body[i].v[k],des)+(jedn?' '+jedn:'')),serie.length>1?' '+z.nazev:'')),cil&&el('div',{class:'sub'},cil.popis)].filter(Boolean))});
  hit.addEventListener('pointerleave',()=>{skryjTip();vlas.setAttribute('opacity',0)});
  host.replaceChildren(s)}

// ---------- DNES ----------
const VYPLNENO=['vaha','spanek','energie','nalada','stres','nafouklost','bolest_hlavy','voda',d=>d.sport_min!=null||d.sport||d.kroky!=null];
const vyplneno=d=>VYPLNENO.filter(f=>typeof f==='function'?f(d):d[f]!=null).length;
function karta(cls,nadpis,vpravo,...deti){return el('section',{class:'card '+cls},el('div',{class:'head'},el('h2',{},nadpis),vpravo&&el('span',{class:'sub'},vpravo)),...deti)}
function stupnice(pole,od,po,popis){const v=D()[pole];return el('div',{style:'margin-bottom:12px'},el('div',{class:'lab'},popis+(v!=null?`: ${v}`:'')),el('div',{class:'scale',role:'group','aria-label':popis},Array.from({length:po-od+1},(_,i)=>od+i).map(n=>el('button',{type:'button',class:v===n?'on':'','aria-pressed':String(v===n),onclick:()=>uprav(pole,v===n?null:n)},String(n)))))}
function zGarminu(pole,des){const g=G()[pole],m=D()[pole];return g==null?null:m==null?el('div',{class:'sub',style:'margin-top:8px'},'Hodnota z Garminu'):m!==g&&el('button',{type:'button',class:'odkaz',onclick:()=>uprav(pole,null)},`Vrátit z Garminu: ${cz(g,des)}`)}
function krokovac(pole,krok,vychozi,min,max,jedn){const v=V()[pole];const jdi=s=>uprav(pole,Math.min(max,Math.max(min,+((v==null?vychozi:v+s*krok)).toFixed(2))));
  return el('div',{class:'step'},el('button',{type:'button','aria-label':'Ubrat',onclick:()=>jdi(-1)},'−'),el('div',{class:'big'},v==null?'–':cz(v,2),el('small',{},jedn)),el('button',{type:'button',class:'plus','aria-label':'Přidat',onclick:()=>jdi(1)},'+'))}
function cislo(pole,popis,min,max,des=0,ph=''){const i=el('input',{class:'num',inputmode:des?'decimal':'numeric',id:'f-'+pole,value:D()[pole]==null?'':cz(D()[pole],des).replace(/\s/g,''),placeholder:G()[pole]!=null?cz(G()[pole],des):ph,autocomplete:'off',
    onchange:()=>{const t=i.value.trim().replace(/\s/g,'').replace(',','.');if(!t)return uprav(pole,null);const n=Number(t);if(!isFinite(n)||n<min||n>max){i.setCustomValidity(`Zadej číslo ${cz(min)}–${cz(max)}`);i.reportValidity();return}i.setCustomValidity('');uprav(pole,+n.toFixed(des),false);prekresliPozdeji()},oninput:()=>i.setCustomValidity('')});
  return el('div',{},el('label',{class:'lab',for:'f-'+pole},popis+(G()[pole]!=null&&D()[pole]==null?' (Garmin)':'')),el('br'),i)}
function text(pole,ph,velky){return el(velky?'textarea':'input',{class:'txt','aria-label':ph,placeholder:G()[pole]||ph,value:D()[pole]||'',maxlength:2000,onchange:e=>{uprav(pole,e.target.value.trim(),false);prekresliPozdeji()}})}
let pozd=null;function prekresliPozdeji(){clearTimeout(pozd);pozd=setTimeout(()=>{if(!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))kresli()},50)}
function cipy(pole,seznam){const v=D()[pole]||[];return el('div',{class:'chips'},seznam.map(n=>{const on=v.includes(n);return el('button',{type:'button',class:'chip','aria-pressed':String(on),onclick:()=>uprav(pole,on?v.filter(x=>x!==n):[...v,n])},(on?'✓ ':'')+n)}))}
function jdiNa(d){if(d&&d<=dnes()){den=d;tab='dnes';kresli()}}
function strDnes(){const o=dt(den),d=D(),g=G(),n=vyplneno(V()),pc=Math.round(n/VYPLNENO.length*100),c=2*Math.PI*46;
  const kruh=sv('svg',{viewBox:'0 0 110 110',style:'width:110px;height:110px;flex:none',role:'img','aria-label':`Vyplněno ${n} z ${VYPLNENO.length}`},sv('circle',{cx:55,cy:55,r:46,fill:'none',stroke:'#ffffff26','stroke-width':9}),pc?sv('circle',{cx:55,cy:55,r:46,fill:'none',stroke:'#ff8a52','stroke-width':9,'stroke-linecap':'round','stroke-dasharray':`${c*pc/100} ${c}`,transform:'rotate(-90 55 55)'}):'',sv('text',{x:55,y:58,'text-anchor':'middle',style:'font-size:22px;font-weight:700;fill:#fff'},`${n}/${VYPLNENO.length}`),sv('text',{x:55,y:74,'text-anchor':'middle',style:'fill:#d9c6bd'},'zapsáno'));
  const mes=o.toLocaleDateString('cs-CZ',{day:'numeric',month:'long'}).replace(/^[\d.\s]+/,''),dt_=o.toLocaleDateString('cs-CZ',{weekday:'long'});
  const jidlo=el('input',{class:'txt',placeholder:'Přidat jinou potravinu','aria-label':'Přidat jinou potravinu',maxlength:60,onkeydown:e=>{if(e.key==='Enter'){const t=e.target.value.trim();if(!t)return;zmen({typ:'potravina',nazev:t});uprav('jidlo',[...new Set([...(D().jidlo||[]),t])])}}});
  const dopl=doc.doplnky.map(x=>x.nazev),bral=d.doplnky||[];
  return el('div',{class:'grid'},garminPotiz(),
    el('section',{class:'card hero w5'},el('div',{},el('div',{class:'kdy'},den===dnes()?`Dnes, ${dt_}`:dt_),el('div',{class:'den'},`${o.getDate()}. `,el('span',{},mes)),
      el('div',{class:'nav'},el('button',{class:'btn','aria-label':'Předchozí den',onclick:()=>jdiNa(plus(den,-1))},'‹'),el('input',{type:'date','aria-label':'Datum',value:den,max:dnes(),onchange:e=>jdiNa(e.target.value)}),el('button',{class:'btn','aria-label':'Další den',disabled:den===dnes(),onclick:()=>jdiNa(plus(den,1))},'›'),den!==dnes()&&el('button',{class:'btn',onclick:()=>jdiNa(dnes())},'Dnes'))),kruh),
    karta('w7 sir','Jak se cítíš?','1 málo, 10 hodně',stupnice('energie',1,10,'Energie'),stupnice('nalada',1,10,'Nálada'),stupnice('stres',1,10,'Stres')),
    karta('w5','Břicho','0 v klidu, 5 nejhorší',stupnice('nafouklost',0,5,'Nafouklost'),el('div',{class:'lab'},'Co podezřelého jsi dnes jedl?'),cipy('jidlo',[...new Set([...doc.potraviny,...(d.jidlo||[])])]),el('div',{style:'margin-top:10px'},jidlo)),
    karta('w3','Hlava','0 nebolí, 5 nejhorší',stupnice('bolest_hlavy',0,5,'Bolest hlavy'),el('div',{class:'sub'},'Zapisuj i nulu. Bez dní, kdy hlava nebolí, není s čím srovnávat.')),
    karta('','Spánek',`cíl ${doc.cile.spanek[0]}–${doc.cile.spanek[1]} h`,krokovac('spanek',.5,7.5,0,16,'h'),zGarminu('spanek',1),(g.skore||g.hluboky||g.rem)&&el('div',{class:'sub'},[g.skore&&`skóre ${g.skore}`,g.hluboky&&`hluboký ${cz(g.hluboky)} h`,g.rem&&`REM ${cz(g.rem)} h`].filter(Boolean).join(' · ')),el('div',{style:'margin-top:16px'},stupnice('spanek_kvalita',1,5,'Kvalita'))),
    karta('','Voda',`cíl ${doc.cile.voda} sklenic`,krokovac('voda',1,1,0,30,'sklenic'),el('div',{class:'sub',style:'margin-top:10px'},`1 sklenice = 250 ml · ${cz((d.voda||0)*.25,2)} l z ${cz(doc.cile.voda*.25,2)} l`)),
    karta('','Váha',`cíl ${doc.cile.vaha[0]}–${doc.cile.vaha[1]} kg`,cislo('vaha','Váha v kg',30,250,1,'např. 79,5'),posledniVaha()),
    karta('','Pohyb',`cíl ${doc.cile.sport_dny[0]}–${doc.cile.sport_dny[1]} dní v týdnu`,text('sport','Co jsi dělal (posilovna, kolo…)'),el('div',{class:'row',style:'gap:14px'},cislo('sport_min','Minuty',0,1000,0,'0'),cislo('kroky','Kroky',0,100000,0,'8000')),(g.tep_klid||g.hrv||g.stres_telo)&&el('div',{class:'sub',style:'margin-top:12px'},[g.tep_klid&&`klidový tep ${g.tep_klid}`,g.hrv&&`HRV ${g.hrv} ms`,g.stres_telo&&`stres z hodinek ${g.stres_telo} ze 100`].filter(Boolean).join(' · '))),
    karta('w5','Krevní tlak','nepovinné',el('div',{class:'row',style:'margin:0'},cislo('tlak_sys','Horní',60,260),cislo('tlak_dia','Dolní',30,160),cislo('tep','Tep',25,230))),
    karta('w7','Doplňky',`${bral.length} z ${dopl.length}`,cipy('doplnky',dopl),el('div',{class:'row'},el('button',{class:'btn',onclick:()=>{const p=Object.keys(doc.dny).filter(x=>x<den&&doc.dny[x].doplnky).sort().at(-1);if(p)uprav('doplnky',[...doc.dny[p].doplnky]);else stav('Zatím není z čeho kopírovat')}},'Stejně jako minule'))),
    karta('w12','Poznámka',null,text('poznamka','Co stojí za zapamatování?',true)))}
function posledniVaha(){const k=dnySDaty().filter(x=>x<den&&V(x).vaha!=null).at(-1);return el('div',{class:'sub',style:'margin-top:10px'},k?`Naposledy ${cz(V(k).vaha)} kg, ${datum(k)}`:'Zatím bez předchozího měření')}

function garminPotiz(){const g=doc.garmin;if(!g||ukazka)return null;const stari=g.stazeno?(Date.now()-new Date(g.stazeno))/864e5:0;if(!g.chyba&&stari<2)return null;if(g.chyba&&stari<1.2&&!/klíč/i.test(g.chyba))return null;
  return el('section',{class:'card w12 potiz'},el('b',{},'Garmin se nestahuje. '),g.chyba?g.chyba+'. ':'',g.stazeno?`Poslední data jsou z ${datum(iso(new Date(g.stazeno)))}. `:'','Napiš do chatu „oprav Garmin“.')}

// ---------- TÝDEN ----------
// [pole, název, jednotka, desetiny, od jakého rozdílu je to změna, co je lepší: 1 víc, -1 míň, 0 neposuzuji, 'cil' blíž k cíli]
const METRIKY=[['vaha','Váha','kg',1,.3,'cil'],['spanek','Spánek','h',1,.3,1],['spanek_kvalita','Kvalita spánku','z 5',1,.5,1],['skore','Skóre spánku','ze 100',0,5,1],['energie','Energie','z 10',1,.7,1],['nalada','Nálada','z 10',1,.7,1],['stres','Stres','z 10',1,.7,-1],['stres_telo','Stres z hodinek','ze 100',0,4,-1],
  ['bolest_hlavy','Bolest hlavy','z 5',1,.4,-1],['nafouklost','Nafouklost','z 5',1,.4,-1],['kroky','Kroky','',0,1000,1],['voda','Voda','sklenic',1,1,1],['tep_klid','Klidový tep','',0,2,0],['hrv','HRV','ms',0,4,0]];
const TYDEN_MIN=3;let tydnu=0;
const hodnoty=(dny,p)=>dny.map(d=>V(d)[p]).filter(v=>v!=null);
const sport=d=>(V(d).sport_min||0)>0||!!V(d).sport;
function strTyden(){const konec=plus(dnes(),-1-7*tydnu),ted=Array.from({length:7},(_,i)=>plus(konec,i-6)),pred=ted.map(d=>plus(d,-7)),c=doc.cile;
  const mimoCil=v=>Math.max(0,c.vaha[0]-v,v-c.vaha[1]),zmeny=[],stejne=[],malo=[];
  for(const[p,n,j,des,prah,lepsi]of METRIKY){const a=hodnoty(ted,p),b=hodnoty(pred,p);if(!a.length&&!b.length)continue;if(a.length<TYDEN_MIN||b.length<TYDEN_MIN){malo.push(n);continue}
    const x=mean(a),y=mean(b),r=x-y;if(Math.abs(r)<prah){stejne.push(`${n} ${cz(x,des)}${j&&' '+j}`);continue}
    const smer=lepsi==='cil'?Math.sign(+(mimoCil(y)-mimoCil(x)).toFixed(2)):lepsi*Math.sign(r);zmeny.push({n,j,des,x,y,r,smer})}
  const poradi=z=>z.smer<0?0:z.smer>0?1:2;zmeny.sort((a,b)=>poradi(a)-poradi(b));   // horší, lepší, neposuzované
  const cile=[['Spánek',`aspoň ${c.spanek[0]} h`,d=>V(d).spanek==null?null:V(d).spanek>=c.spanek[0]],['Kroky',`aspoň ${cz(c.kroky)}`,d=>V(d).kroky==null?null:V(d).kroky>=c.kroky],['Voda',`aspoň ${c.voda} sklenic`,d=>V(d).voda==null?null:V(d).voda>=c.voda],
    ['Pohyb',`cíl ${c.sport_dny[0]}–${c.sport_dny[1]} dní`,d=>sport(d)||(V(d).kroky!=null||V(d).sport_min!=null?false:null)],['Hlava','dny bez bolesti',d=>V(d).bolest_hlavy==null?null:V(d).bolest_hlavy===0],['Břicho','nafouklost 0–1',d=>V(d).nafouklost==null?null:V(d).nafouklost<=1]];
  const dniT=d=>dt(d).toLocaleDateString('cs-CZ',{weekday:'short'}),rucne=ted.filter(d=>Object.keys(D(d)).length).length;
  const puntiky=el('div',{class:'cile'},el('div',{class:'cil'},el('span'),el('div',{class:'dots','aria-hidden':'true'},ted.map(d=>el('span',{class:'sub'},dniT(d)))),el('span')),
    ...cile.map(([n,popis,f])=>{const v=ted.map(f),ano=v.filter(x=>x===true).length,zn=v.filter(x=>x!=null).length;return el('div',{class:'cil'},el('div',{},el('b',{},n),el('div',{class:'sub'},popis)),
      el('div',{class:'dots',role:'img','aria-label':ted.map((d,i)=>`${dniT(d)} ${v[i]==null?'nezapsáno':v[i]?'ano':'ne'}`).join(', ')},v.map((x,i)=>el('span',{class:'dot '+(x==null?'nic':x?'ano':'ne'),title:`${datum(ted[i])}: ${x==null?'nezapsáno':x?'splněno':'nesplněno'}`},x==null?'·':x?'✓':'–'))),
      el('div',{class:'poc'},zn?el('b',{},`${ano} z ${zn}`):el('span',{class:'sub'},'nic')))}));
  const slovo=z=>z.smer>0?'lepší':z.smer<0?'horší':'';
  const seznam=karta('w7','Co se změnilo','průměr proti předchozím 7 dnům',
    ...zmeny.map(z=>el('div',{class:'zmena'},el('span',{class:'sip','aria-hidden':'true'},z.r>0?'▲':'▼'),el('div',{},el('b',{},z.n),el('div',{class:'sub'},`předtím ${cz(z.y,z.des)}${z.j&&' '+z.j}`)),el('div',{class:'kolik'},el('b',{},cz(z.x,z.des)),z.j&&el('span',{class:'sub'},' '+z.j)),el('div',{class:'verdikt '+(z.smer>0?'lep':z.smer<0?'hor':'')},`${z.r>0?'+':'−'}${cz(Math.abs(z.r),z.des)}`,el('div',{class:'sub'},slovo(z))))),
    !zmeny.length&&stejne.length>0&&el('div',{class:'empty'},'Žádná výrazná změna.'),!zmeny.length&&!stejne.length&&el('div',{class:'empty'},`Na porovnání je zatím málo zápisů. Stačí ${TYDEN_MIN} dny v tomhle týdnu a ${TYDEN_MIN} v předchozím.`),
    stejne.length>0&&el('div',{class:'sub',style:'margin-top:12px'},el('b',{},'Skoro beze změny: '),stejne.join(', ')),malo.length>0&&zmeny.length+stejne.length>0&&el('div',{class:'sub',style:'margin-top:6px'},el('b',{},'Málo zápisů: '),malo.join(', ')));
  const k2=karta('w5','Plnění cílů',`ruční zápis ${rucne} ze 7 dní`,puntiky);if(ukazka)for(const k of[seznam,k2])k.querySelector('h2').append(el('span',{class:'tag'},'UKÁZKA'));
  const nej=dnySDaty()[0];
  return el('div',{},el('div',{class:'filters'},el('button',{class:'btn','aria-label':'Předchozí týden',disabled:!nej||nej>=ted[0],onclick:()=>{tydnu++;kresli()}},'‹'),el('b',{},`${kratce(ted[0])} – ${datum(konec)}`),el('button',{class:'btn','aria-label':'Další týden',disabled:!tydnu,onclick:()=>{tydnu--;kresli()}},'›'),el('span',{class:'sub'},tydnu?'':'posledních 7 celých dní, dnešek se nepočítá'),ukazkaTl()),el('div',{class:'grid'},seznam,k2))}
const ukazkaTl=()=>!ukazka&&Object.keys(doc.dny).filter(d=>vyplneno(D(d))>1).length<14&&el('button',{class:'btn',onclick:zapniUkazku},'Ukázat s ukázkovými daty');

// ---------- GRAFY ----------
function rada(){const kl=dnySDaty(),konec=dnes();let od=rozsah?plus(konec,-(rozsah-1)):(kl[0]||konec);const o=[];for(let d=od;d<=konec;d=plus(d,1))o.push(d);return o}
function body(dny,pole){const po7=dny.length>100;if(!po7)return dny.map(d=>({osa:kratce(d),popis:datum(d),v:pole.map(p=>V(d)[p]??null)}));
  const o=[];for(let i=dny.length;i>0;i-=7){const t=dny.slice(Math.max(0,i-7),i);o.unshift({osa:kratce(t[0]),popis:`${kratce(t[0])} – ${datum(t.at(-1))}, průměr`,v:pole.map(p=>mean(hodnoty(t,p)))})}return o}
function strGrafy(){const dny=rada(),val=p=>hodnoty(dny,p),g=el('div',{class:'grid'}),kreslit=[],po7=dny.length>100?' · týdenní průměry':'';
  const add=(w,nadpis,sub,pole,serie,volby)=>{const host=el('div'),k=karta(w,nadpis,sub+po7);if(ukazka)k.querySelector('h2').append(el('span',{class:'tag'},'UKÁZKA'));
    if(serie.length>1)k.append(el('div',{class:'legend'},serie.map(z=>el('span',{},el('span',{class:'key',style:`background:${z.barva}`}),z.nazev))));
    k.append(host);g.append(k);const b=body(dny,pole);if(b.some(x=>x.v.some(v=>v!=null)))kreslit.push(()=>graf(host,{body:b,serie,...volby}));else host.append(el('div',{class:'empty'},'V tomto období není žádný zápis.'))};
  const prum=(p,j,des=1)=>{const v=val(p);return v.length?`průměr ${cz(mean(v),des)}${j?' '+j:''} · ${v.length} ${dni(v.length)}`:''};
  const OR='#e8622a',BL='#3987e5',GR='#199e70',c=doc.cile;
  add('w6','Váha',`kg · šedý pruh je cíl ${c.vaha[0]}–${c.vaha[1]}`,['vaha'],[{nazev:'Váha',barva:OR}],{typ:'cary',pasmo:c.vaha,jedn:'kg'});
  add('w6','Nafouklost',prum('nafouklost','z 5')||'0–5',['nafouklost'],[{nazev:'Nafouklost',barva:OR}],{typ:'sloupce',ymin:0,ymax:5,dilky:[0,1,2,3,4,5]});
  g.append(jidloKarta(dny,'nafouklost','Po čem je břicho horší','nafouklost'));
  add('w6','Bolest hlavy',prum('bolest_hlavy','z 5')||'0–5',['bolest_hlavy'],[{nazev:'Bolest hlavy',barva:OR}],{typ:'sloupce',ymin:0,ymax:5,dilky:[0,1,2,3,4,5]});
  g.append(hlavaKarta(dny),jidloKarta(dny,'bolest_hlavy','Po čem bolí hlava','bolest hlavy'));
  add('w6','Spánek',prum('spanek','h')||'hodiny',['spanek'],[{nazev:'Spánek',barva:BL}],{typ:'sloupce',ymin:0,cil:{v:c.spanek[0],popis:`aspoň ${c.spanek[0]} h`},jedn:'h'});
  add('w6','Energie, nálada a stres','1–10',['energie','nalada','stres'],[{nazev:'Energie',barva:OR},{nazev:'Nálada',barva:BL},{nazev:'Stres',barva:GR}],{typ:'cary',ymin:1,ymax:10,dilky:[1,4,7,10]});
  const sd=dny.filter(sport).length;
  add('w6','Pohyb',sd?`minuty · ${cz(sd/dny.length*7)} dne v týdnu`:'minuty',['sport_min'],[{nazev:'Pohyb',barva:GR}],{typ:'sloupce',ymin:0,jedn:'min',des:0});
  add('w6','Kroky',prum('kroky','',0)||'za den',['kroky'],[{nazev:'Kroky',barva:GR}],{typ:'sloupce',ymin:0,cil:{v:c.kroky,popis:`cíl ${cz(c.kroky)}`},des:0});
  add('w6','Voda',prum('voda','sklenic')||'sklenice po 250 ml',['voda'],[{nazev:'Voda',barva:BL}],{typ:'sloupce',ymin:0,cil:{v:c.voda,popis:`cíl ${c.voda}`},jedn:'sklenic'});
  if(val('tep_klid').length)add('w6','Klidový tep',prum('tep_klid','',0),['tep_klid'],[{nazev:'Klidový tep',barva:OR}],{typ:'cary',jedn:'tepů',des:0});
  if(val('hrv').length)add('w6','HRV',prum('hrv','ms',0),['hrv'],[{nazev:'HRV',barva:BL}],{typ:'cary',jedn:'ms',des:0});
  if(val('stres_telo').length)add('w6','Stres z hodinek',prum('stres_telo','ze 100',0),['stres_telo'],[{nazev:'Stres z hodinek',barva:GR}],{typ:'sloupce',ymin:0,ymax:100,dilky:[0,25,50,75,100],des:0});
  if(val('tlak_sys').length)add('w6','Krevní tlak','mmHg',['tlak_sys','tlak_dia'],[{nazev:'Horní',barva:OR},{nazev:'Dolní',barva:BL}],{typ:'cary',des:0,jedn:'mmHg'});
  const f=el('div',{class:'filters'},el('div',{class:'seg',role:'group','aria-label':'Období'},[[7,'7 dní'],[30,'30 dní'],[90,'90 dní'],[0,'Vše']].map(([n,t])=>el('button',{'aria-pressed':String(rozsah===n),onclick:()=>{rozsah=n;kresli()}},t))),ukazkaTl(),maGarmin()&&!ukazka&&el('span',{class:'sub'},`Garmin naposledy ${new Date(doc.garmin.stazeno).toLocaleString('cs-CZ',{day:'numeric',month:'numeric',hour:'numeric',minute:'2-digit'})}`));
  return [el('div',{},f,g),()=>kreslit.forEach(k=>k())]}
const MIN=3,dvojice=(a,na,b,nb,max,des=1)=>el('div',{},[[a,na,'#e8622a'],[b,nb,'#6b707c']].map(([v,n,f])=>el('div',{class:'bl'},el('div',{style:'flex:1'},el('div',{class:'bar',style:`width:${v/max*100}%;background:${f}`})),el('span',{},cz(v,des)+' ',el('span',{class:'sub'},`(${n} ${dni(n)})`)))));
const klic2=(a,b)=>el('div',{class:'legend'},el('span',{},el('span',{class:'key',style:'background:#e8622a'}),a),el('span',{},el('span',{class:'key',style:'background:#6b707c'}),b));
function jidloKarta(dny,pole,nadpis,co){const s=dny.filter(d=>V(d)[pole]!=null),r=[],ma=(d,p)=>(V(d).jidlo||[]).includes(p),pr=x=>mean(hodnoty(x,pole));
  for(const p of new Set(s.flatMap(d=>V(d).jidlo||[]))){const a=s.filter(d=>ma(d,p)),b=s.filter(d=>!ma(d,p));if(a.length>=MIN&&b.length>=MIN)r.push({p,n:a.length,m:b.length,a:pr(a),b:pr(b)})}
  r.sort((x,y)=>(y.a-y.b)-(x.a-x.b));const k=karta('w6',nadpis,`průměrná ${co} 0–5`);if(ukazka)k.querySelector('h2').append(el('span',{class:'tag'},'UKÁZKA'));
  if(!r.length){k.append(el('div',{class:'empty'},`Porovnání se ukáže, až bude mít některá potravina aspoň ${MIN} dny „jedl“ a ${MIN} dny „nejedl“, kdy je zapsaná i ${co}.`));return k}
  k.append(klic2('dny, kdy jsi to jedl','ostatní dny'),...r.slice(0,6).map(x=>el('div',{class:'food'},el('div',{},x.p),dvojice(x.a,x.n,x.b,x.m,5))),
   el('div',{class:'sub'},'Ukazuje souvislost, ne důkaz. Počítá se stejný den a potraviny se můžou překrývat.'));return k}
// [pole, název, nejvyšší hodnota pruhu (null = podle dat), desetiny]
const OKOLNOSTI=[['spanek','Spánek (h)',null,1],['stres','Stres (1–10)',10,1],['stres_telo','Stres z hodinek',100,0],['voda','Voda (sklenice)',null,1],['kroky','Kroky',null,0],['hrv','HRV (ms)',null,0]];
function hlavaKarta(dny){const s=dny.filter(d=>V(d).bolest_hlavy!=null),bol=s.filter(d=>V(d).bolest_hlavy>0),ne=s.filter(d=>V(d).bolest_hlavy===0),k=karta('w6','Když bolí hlava',s.length?`${bol.length} z ${s.length} zapsaných dní`:null);if(ukazka)k.querySelector('h2').append(el('span',{class:'tag'},'UKÁZKA'));
  const r=OKOLNOSTI.map(([p,n,max,des])=>{const a=hodnoty(bol,p),b=hodnoty(ne,p);return a.length>=MIN&&b.length>=MIN&&{n,des,na:a.length,nb:b.length,a:mean(a),b:mean(b),max:max||Math.max(mean(a),mean(b))*1.15||1}}).filter(Boolean);
  if(!r.length){k.append(el('div',{class:'empty'},`Porovnání spánku, stresu a vody se ukáže, až budeš mít aspoň ${MIN} dny s bolestí hlavy a ${MIN} dny bez ní.`));return k}
  k.append(klic2('dny s bolestí hlavy','dny bez bolesti'),...r.map(x=>el('div',{class:'food'},el('div',{},x.n),dvojice(x.a,x.na,x.b,x.nb,x.max,x.des))),el('div',{class:'sub'},'Spánek je z noci před tím dnem. Ukazuje souvislost, ne důkaz.'));return k}

// ---------- KREV ----------
const stavK=k=>k.max!=null&&k.hodnota>k.max?'nad':k.min!=null&&k.hodnota<k.min?'pod':'ok';
function odznak(k){const s=stavK(k);return el('span',{class:'badge '+(s==='ok'?'ok':'mimo')},el('i',{'aria-hidden':'true'},s==='ok'?'✓':s==='nad'?'▲':'▼'),s==='ok'?(k.mez?'v cíli':'v normě'):`${s} ${k.mez?'cílem':'normou'}`)}
const mez=k=>k.min!=null&&k.max!=null?`${cz(k.min,2)}–${cz(k.max,2)}`:k.min!=null?`aspoň ${cz(k.min,2)}`:k.max!=null?`do ${cz(k.max,2)}`:'';
function strKrev(){const m=new Map();[...doc.krev].sort((a,b)=>a.datum<b.datum?-1:1).forEach(k=>{if(!m.has(k.parametr))m.set(k.parametr,[]);m.get(k.parametr).push(k)});
  const vse=[...m.values()],mimo=vse.filter(r=>stavK(r.at(-1))!=='ok'),kr=[];
  const odbery=[...new Set(doc.krev.map(k=>k.datum))].sort();
  const root=el('div',{});
  if(mimo.length)root.append(el('section',{class:'card',style:'margin-bottom:14px'},el('div',{class:'head'},el('h2',{},'Poslední hodnota mimo normu nebo cíl'),el('span',{class:'sub'},'k probrání s lékařem')),
    el('div',{class:'scroll'},el('table',{},el('tbody',{},mimo.map(r=>{const k=r.at(-1),mes=Math.round((dt(dnes())-dt(k.datum))/2629800000);return el('tr',{},el('td',{},el('b',{},k.parametr)),el('td',{},`${cz(k.hodnota,2)} ${k.jednotka}`),el('td',{},odznak(k)),el('td',{class:'sub'},mez(k)),el('td',{class:'sub'},`${datum(k.datum)}, před ${mes} měs.${mes>=12?' Novější měření tu není.':''}`))}))))));
  const sk=[...new Set(doc.krev.map(k=>k.skupina))];
  for(const s of sk){const g=el('div',{class:'grid',style:'margin-bottom:22px'});root.append(el('h3',{style:'margin:6px 0 10px'},s),g);
    for(const r of vse.filter(r=>r[0].skupina===s)){const k=r.at(-1),host=el('div',{style:'margin-top:8px'});g.append(el('section',{class:'card w3'},el('div',{class:'head',style:'margin:0'},el('h2',{},k.parametr),odznak(k)),el('div',{class:'big'},cz(k.hodnota,2),el('small',{},k.jednotka)),el('div',{class:'sub'},`${datum(k.datum)} · ${k.mez?'cíl':'norma'} ${mez(k)}`),host));kr.push(()=>miniKrev(host,r,odbery))}}
  root.append(formKrev(),tabKrev());return[root,()=>kr.forEach(f=>f())]}
function miniKrev(host,r,odbery){const W=Math.max(180,host.clientWidth),H=86,L=8,R=8,T=16,B=20,k=r.at(-1),t=s=>dt(s).getTime();const v=r.map(x=>x.hodnota),okr=[k.min,k.max].filter(x=>x!=null);
  let lo=Math.min(...v,...okr),hi=Math.max(...v,...okr);const p=(hi-lo||1)*.12;lo-=p;hi+=p;const t0=t(odbery[0]),t1=t(odbery.at(-1)),x=d=>L+8+(t1===t0?.5:(t(d)-t0)/(t1-t0))*(W-L-R-16),y=q=>T+(H-T-B)*(1-(q-lo)/(hi-lo));
  const a=y(k.max??hi),b=y(k.min??lo),s=sv('svg',{viewBox:`0 0 ${W} ${H}`,height:H,role:'img','aria-label':`${k.parametr}: ${r.map(q=>`${datum(q.datum)} ${cz(q.hodnota,2)}`).join(', ')}`},sv('rect',{x:0,y:a,width:W,height:Math.max(1,b-a),fill:'#199e70',opacity:.16,rx:3}));
  if(r.length>1)s.append(sv('path',{d:'M'+r.map(q=>x(q.datum)+' '+y(q.hodnota)).join('L'),fill:'none',stroke:'#e8622a','stroke-width':2,'stroke-linejoin':'round'}));
  s.append(sv('text',{x:0,y:H-4},odbery[0].slice(0,4)),sv('text',{x:W,y:H-4,'text-anchor':'end'},odbery.at(-1).slice(0,4)));
  r.forEach(q=>{const px=x(q.datum),py=y(q.hodnota);s.append(sv('circle',{cx:px,cy:py,r:4.5,fill:'#e8622a',stroke:'#15171c','stroke-width':2}));const h=sv('circle',{cx:px,cy:py,r:14,fill:'transparent',tabindex:0});const tt=ev=>ukazTip(ev,[el('div',{},el('b',{},`${cz(q.hodnota,2)} ${q.jednotka}`)),el('div',{class:'sub'},`${datum(q.datum)}, ${q.lab}`),el('div',{class:'sub'},`${q.mez?'cíl':'norma'} ${mez(q)}`)]);
    h.addEventListener('pointermove',tt);h.addEventListener('pointerleave',skryjTip);h.addEventListener('focus',()=>{const o=h.getBoundingClientRect();tt({clientX:o.right,clientY:o.top})});h.addEventListener('blur',skryjTip);s.append(h)});host.replaceChildren(s)}
function formKrev(){const F={};const p=(id,popis,a={})=>{F[id]=el('input',{class:'txt',...a});return el('label',{},popis,F[id])};const msg=el('span',{class:'sub',role:'status'});
  const c=id=>{const t=F[id].value.trim().replace(/\s/g,'').replace(',','.');return t===''?null:Number(t)};
  const vypln=()=>{const k=[...doc.krev].reverse().find(x=>x.parametr===F.parametr.value.trim());if(k){F.jednotka.value=k.jednotka;F.min.value=k.min==null?'':cz(k.min,2);F.max.value=k.max==null?'':cz(k.max,2)}};
  const el_=karta('w12','Přidat výsledek',null,el('datalist',{id:'parametry'},[...new Set(doc.krev.map(k=>k.parametr))].map(n=>el('option',{value:n}))),el('div',{class:'formgrid'},p('datum','Datum odběru',{type:'date',value:dnes(),max:dnes()}),p('parametr','Parametr',{list:'parametry',onchange:vypln}),p('hodnota','Hodnota',{inputmode:'decimal'}),p('jednotka','Jednotka'),p('min','Norma od',{inputmode:'decimal'}),p('max','Norma do',{inputmode:'decimal'}),p('lab','Laboratoř'),
    el('button',{type:'button',class:'btn primary',onclick:()=>{const h=c('hodnota'),mn=c('min'),mx=c('max'),n=F.parametr.value.trim();if(!F.datum.value||!n||h==null||[h,mn,mx].some(v=>v!=null&&!isFinite(v))){msg.textContent='Doplň datum, parametr a hodnotu číslem.';return}
      const st=doc.krev.find(k=>k.parametr===n);zmen({typ:'krev',zaznam:{datum:F.datum.value,lab:F.lab.value.trim()||'neuvedeno',skupina:st?.skupina||'Ostatní',parametr:n,hodnota:h,jednotka:F.jednotka.value.trim(),min:mn,max:mx}},0);kresli()}},'Přidat')),msg);el_.style.marginBottom='14px';return el_}
function tabKrev(){return karta('w12','Všechny hodnoty',`${doc.krev.length} měření`,el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},['Datum','Parametr','Hodnota','Norma / cíl','Stav','Laboratoř',''].map(t=>el('th',{},t)))),el('tbody',{},[...doc.krev].sort((a,b)=>a.datum<b.datum?1:-1).map(k=>el('tr',{},el('td',{},datum(k.datum)),el('td',{},k.parametr),el('td',{},`${cz(k.hodnota,2)} ${k.jednotka}`),el('td',{},mez(k)),el('td',{},odznak(k)),el('td',{},k.lab),el('td',{},el('button',{onclick:()=>{if(confirm(`Smazat ${k.parametr} z ${datum(k.datum)}?`)){zmen({typ:'krev-smaz',zaznam:k},0);kresli()}}},'Smazat'))))))))}

// ---------- ZÁZNAMY ----------
function strZaznamy(){const kl=dnySDaty().reverse(),S=[['vaha','Váha'],['spanek','Spánek'],['spanek_kvalita','Kvalita'],['energie','Energie'],['nalada','Nálada'],['stres','Stres'],['nafouklost','Nafouklost'],['bolest_hlavy','Hlava'],['voda','Voda'],['sport_min','Minuty'],['kroky','Kroky'],...(maGarmin()?[['tep_klid','Klid. tep'],['hrv','HRV'],['stres_telo','Stres hod.']]:[])];
  const uloz_=()=>{const a=el('a',{href:URL.createObjectURL(new Blob([JSON.stringify(doc,null,1)],{type:'application/json'})),download:`zdravi-${dnes()}.json`});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
  return el('div',{},el('div',{class:'filters'},el('span',{class:'sub'},`${kl.length} ${dni(kl.length)} s daty. Klepnutím na datum den upravíš.`),!ukazka&&el('button',{class:'btn',onclick:uloz_},'Stáhnout zálohu')),
    el('section',{class:'card'},el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},['Datum',...S.map(s=>s[1]),'Tlak','Pohyb','Jídlo','Doplňky','Poznámka'].map(t=>el('th',{},t)))),el('tbody',{},kl.map(k=>{const d=V(k);return el('tr',{},el('td',{},el('button',{onclick:()=>jdiNa(k)},datum(k))),S.map(s=>el('td',{},cz(d[s[0]]))),el('td',{},d.tlak_sys?`${d.tlak_sys}/${d.tlak_dia??'–'}${d.tep?`, tep ${d.tep}`:''}`:'–'),el('td',{},d.sport||'–'),el('td',{class:'wrap'},(d.jidlo||[]).join(', ')||'–'),el('td',{},d.doplnky?String(d.doplnky.length):'–'),el('td',{class:'wrap'},d.poznamka||''))}))))))}

// ---------- ukázka ----------
function zapniUkazku(){moje=doc;doc=structuredClone(doc);ukazka=true;let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;doc.dny={};const gd={};doc.garmin={dny:gd,stazeno:new Date().toISOString()};
  for(let i=89;i>=0;i--){const d={},g={},sp=6.2+r()*2.4+(i<8?.5:0),j=doc.potraviny.filter((p,k)=>r()<[.3,.22,.18,.15][k]),stres=Math.min(10,Math.round(3+r()*5)),omez=(a,b,v)=>Math.max(a,Math.min(b,Math.round(v)));
    g.spanek=+sp.toFixed(2);g.hluboky=+(sp*.17).toFixed(2);g.rem=+(sp*.22).toFixed(2);g.skore=omez(40,98,sp*9.5+r()*12);g.kroky=4000+Math.round(r()*8000);g.tep_klid=omez(45,70,58-sp*.6+stres*.5+r()*2);g.hrv=omez(25,90,38+sp*3-stres+r()*5);g.stres_telo=omez(10,80,12+stres*4+r()*8);if(r()<.5){g.sport_min=30+Math.round(r()*8)*5;g.sport=r()<.5?'Posilování':'Běh'}
    d.spanek_kvalita=1+Math.floor(r()*5);d.stres=stres;d.energie=omez(1,10,sp-1+r()*3);d.nalada=omez(1,10,11-stres*.7-r()*2);if(j.length)d.jidlo=j;d.nafouklost=omez(0,5,r()*2+(j.includes('Cibule')?1.8:0)+(j.includes('Pivo')?1:0));d.bolest_hlavy=r()<.08+(sp<7?.25:0)+(stres>6?.2:0)?1+Math.floor(r()*4):0;if(i%3===0)d.vaha=+(76.5+i*.035+r()*.8).toFixed(1);d.voda=4+Math.floor(r()*6);const k=plus(dnes(),-i);doc.dny[k]=d;gd[k]=g}
  kresli()}
function vypniUkazku(){doc=moje;moje=null;ukazka=false;kresli()}

// ---------- vykreslení ----------
const TABY=[['dnes','Zápis'],['tyden','Týden'],['grafy','Grafy'],['krev','Výsledky'],['zaznamy','Záznamy']];
function kresli(){skryjTip();$('banner').hidden=!ukazka;$('tabs').replaceChildren(...TABY.map(([k,t])=>el('button',{'aria-current':tab===k?'page':null,onclick:()=>{tab=k;kresli();scrollTo(0,0)}},t)));
  const o={dnes:strDnes,tyden:strTyden,grafy:strGrafy,krev:strKrev,zaznamy:strZaznamy}[tab]();const[uzel,po]=Array.isArray(o)?o:[o];$('main').replaceChildren(uzel);po?.()}
let sirka=innerWidth,rs;addEventListener('resize',()=>{if(innerWidth===sirka)return;sirka=innerWidth;clearTimeout(rs);rs=setTimeout(()=>{if(doc&&(tab==='grafy'||tab==='krev'))kresli()},150)});
$('konec-ukazky').addEventListener('click',vypniUkazku);

// ---------- přihlášení ----------
// Dlouhé heslo odemkne klic.json z webu. PIN odemkne kopii uloženou jen v tomhle zařízení, má 5 pokusů.
const PIN='prehled.pin',PIN_MIN=6,POKUSU=5;let rezim='heslo';
const trvale={get:()=>{try{return JSON.parse(localStorage.getItem(PIN))}catch{return null}},set:v=>localStorage.setItem(PIN,JSON.stringify(v)),del:()=>{try{localStorage.removeItem(PIN)}catch{}}};
async function odvod(heslo,s,i,ucel){const z=await crypto.subtle.importKey('raw',new TextEncoder().encode(heslo),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:i,hash:'SHA-256'},z,{name:'AES-GCM',length:256},false,[ucel])}
async function rozsifruj(k,heslo){const key=await odvod(heslo,fromB64(k.s),k.i,'decrypt');try{return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:fromB64(k.v)},key,fromB64(k.d))))}catch{return null}}
async function odemkni(heslo){const r=await fetch('klic.json',{cache:'no-store'});if(!r.ok)throw Error('Přístup zatím není nastavený');const o=await rozsifruj(await r.json(),heslo);if(!o)throw Error('Heslo nesedí, zkus to znovu');return o}
async function ulozPin(pin,data){const s=crypto.getRandomValues(new Uint8Array(16)),v=crypto.getRandomValues(new Uint8Array(12)),i=1000000;const d=await crypto.subtle.encrypt({name:'AES-GCM',iv:v},await odvod(pin,s,i,'encrypt'),new TextEncoder().encode(JSON.stringify(data)));trvale.set({s:toB64(s),v:toB64(v),i,d:toB64(new Uint8Array(d)),pokusy:0})}
async function odemkniPinem(pin){const k=trvale.get();if(!k)throw Error('PIN tu není nastavený');k.pokusy++;trvale.set(k);const o=await rozsifruj(k,pin);if(o){k.pokusy=0;trvale.set(k);return o}
  const zb=POKUSU-k.pokusy;if(zb>0)throw Error(`PIN nesedí, zbývá pokusů: ${zb}`);trvale.del();ukazLogin('heslo');throw Error('PIN jsem po pěti chybách smazal, zadej dlouhé heslo')}
function ukazLogin(r,zprava=''){rezim=r;const novy=r==='novy',h=$('heslo');$('app').hidden=true;$('login').hidden=false;
  $('heslo-popis').textContent=r==='heslo'?'Dlouhé heslo':novy?`Nový PIN, aspoň ${PIN_MIN} znaků`:'PIN';$('login-popis').hidden=!novy;$('login-popis').textContent='Příště se na tomhle zařízení přihlásíš jen PINem.';
  $('heslo2').hidden=$('heslo2-popis').hidden=!novy;$('heslo2').required=novy;h.autocomplete=r==='heslo'?'current-password':'off';h.value=$('heslo2').value='';
  $('otevrit').textContent=novy?'Uložit PIN':'Otevřít';$('jinak').hidden=r==='heslo';$('jinak').textContent=novy?'Teď ne':'Zapomněl jsem PIN';$('login-msg').textContent=zprava;h.focus()}
function ukazAplikaci(){$('login').hidden=true;$('app').hidden=false;$('odhlasit').hidden=LOCAL;kresli()}
$('login').addEventListener('submit',async e=>{e.preventDefault();const h=$('heslo').value.trim(),msg=t=>{$('login-msg').textContent=t};$('otevrit').disabled=true;msg('Chvilku…');
  try{if(rezim==='novy'){if(h.length<PIN_MIN)throw Error(`PIN musí mít aspoň ${PIN_MIN} znaků`);if(h!==$('heslo2').value.trim())throw Error('PINy se neshodují');await ulozPin(h,pristup);ukazAplikaci()}
    else{const pinem=rezim==='pin';pristup=pinem?await odemkniPinem(h):await odemkni(h);doc=await nacti();ls.set('p',JSON.stringify(pristup));if(pinem)ukazAplikaci();else ukazLogin('novy')}}
  catch(x){if(x instanceof Neplatny){trvale.del();ukazLogin('heslo')}else $('heslo').value='';msg(x.message+'.')}
  $('otevrit').disabled=false});
$('jinak').addEventListener('click',()=>{if(rezim==='novy')ukazAplikaci();else{trvale.del();ukazLogin('heslo')}});
$('odhlasit').addEventListener('click',async()=>{if(fronta.length)await uloz();if(fronta.length&&!confirm('Poslední změny se neuložily. Opravdu zamknout?'))return;ls.del('p');fronta=[];location.reload()});
(async()=>{let zprava='';try{if(LOCAL){doc=await nacti();return ukazAplikaci()}const p=ls.get('p');if(p){pristup=JSON.parse(p);doc=await nacti();return ukazAplikaci()}}
  catch(e){if(LOCAL){document.body.textContent=e.message;return}ls.del('p');if(e instanceof Neplatny)trvale.del();zprava=e.message+'.'}
  ukazLogin(trvale.get()?'pin':'heslo',zprava)})();
