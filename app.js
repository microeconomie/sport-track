/* sport-track — logique de la maquette validée, avec Supabase à la place du localStorage. */
(function(){
const SUPABASE_URL='https://rwsfkihoudtfobeiumrx.supabase.co';
const SUPABASE_ANON_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ3c2ZraWhvdWR0Zm9iZWl1bXJ4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY3OTM2NzQsImV4cCI6MjA5MjM2OTY3NH0._psSFL4bQI8nIoWxb1D9Qpfj3eVq56yV-Z3xUB6s9B4';
// projet partagé aimeri-unique : tables st_ du schéma public ; storageKey par défaut = session commune aux apps
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);

const ICONS=['fitness_center','exercise','directions_run','sprint','directions_bike','pool','self_improvement','sports_tennis','sports_volleyball','sports_soccer','sports_basketball','sports_handball','sports_rugby','sports_martial_arts','hiking'];
const TYPES={distance:{unit:'km'},duration:{unit:''},pace:{unit:'min/km'},speed:{unit:'km/h'},sets:{unit:''},reps:{unit:''},hold:{unit:''},number:{unit:''}};
/* systèmes de mesure d'un exercice (règle aussi imposée par st_session_values_guard) */
const EX_TYPES={sets:{label:'Séries × kg × reps',hint:'Musculation avec charge.'},reps:{label:'Séries × reps',hint:'Poids de corps : pompes, tractions, abdos…'},hold:{label:'Durée',hint:'En minutes et secondes : gainage, chaise…'}};
const isExType=t=>t in EX_TYPES;
/* icônes d'exercices (exercise-icons.js) : [clé, libellé, viewBox, contenu SVG] */
const EXI=Object.fromEntries((window.ST_EX_ICONS||[]).map(([k,l,vb,b])=>[k,{label:l,vb,body:b}]));
const DN=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
const DL=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
const MS=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
const ML=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const MAX_PER_DAY=10; // aussi imposé par le trigger st_sessions_guard
const INTIMATE_ICONS=[['favorite','Cœur'],['local_fire_department','Désir'],['bedtime','Intimité'],['back_hand','Toucher'],['local_florist','Féminité'],['water_drop','Fluides corporels'],['king_bed','Vie sexuelle'],['lock','Secret intime'],['partner_heart','Relation'],['heart_broken','Rupture'],['mail','Messages privés'],['lips','Baiser'],['group','Rencontres'],['redeem','Attention'],['mood_heart','Sentiments']];
/* Profils liés aux icônes : champs saisis + valeurs calculées */
const PROFILES={
  run:{label:'Course',icons:['directions_run','sprint'],fields:['dist','dur'],auto:['pace','speed']},
  bike:{label:'Vélo',icons:['directions_bike'],fields:['dur','dist'],auto:['speed']},
  swim:{label:'Natation',icons:['pool'],fields:['dur','laps'],auto:[]},
  hike:{label:'Randonnée',icons:['hiking'],fields:['dur','dist','elev'],auto:[]}};
// mesures intégrées : une ligne st_metrics par (profil, type), créée par st_ensure_defaults
const BTYPE={dist:'distance',dur:'duration',pace:'pace',speed:'speed',laps:'number',elev:'number'};
const COLORS=[['c1','Bleu'],['c2','Ciel'],['c3','Turquoise'],['c4','Vert'],['c5','Olive'],['c6','Moutarde'],['c7','Orange'],['c8','Rouge'],['c9','Framboise'],['c10','Rose'],['c11','Violet'],['c12','Ardoise']];
const AUTO=['pace','speed'];
const tileH=a=>`<span class="tile" style="--c:var(--${a.color||'c1'})"><span class="ms">${a.icon}</span></span>`;

/* ---------- dates (aujourd'hui = Europe/Paris) ---------- */
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const pISO=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const addD=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const monday=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());return addD(x,-((x.getDay()+6)%7))};
const isoWeek=d=>{const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const day=t.getUTCDay()||7;t.setUTCDate(t.getUTCDate()+4-day);const y0=new Date(Date.UTC(t.getUTCFullYear(),0,1));return Math.ceil(((t-y0)/864e5+1)/7)};
const parisISO=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let TODAY_ISO,CUR_MON;
function refreshToday(){const t=parisISO();if(t===TODAY_ISO)return false;TODAY_ISO=t;CUR_MON=monday(pISO(t));return true}
refreshToday();
const rangeLabel=m=>{const s=addD(m,6);return m.getMonth()===s.getMonth()?`${m.getDate()} au ${s.getDate()} ${MS[s.getMonth()]}`:`${m.getDate()} ${MS[m.getMonth()]} au ${s.getDate()} ${MS[s.getMonth()]}`};
const shortDate=s=>{const d=pISO(s);return `${d.getDate()} ${MS[d.getMonth()]}`};

/* ---------- valeurs ---------- */
const num=v=>Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2});
// « 0 h 30 », ou « 0 h 52 min 30 s » quand la durée a des secondes (course)
const fDur=sec=>{sec=Math.round(sec);const x=sec%60,t=(sec-x)/60;return x?`${Math.floor(t/60)} h ${pad(t%60)} min ${pad(x)} s`:`${Math.floor(t/60)} h ${pad(t%60)}`};
// la durée d'une course se saisit à la seconde près (allure plus juste) ; les autres à la minute
const withSec=m=>m.type==='duration'&&m.profile==='run';
const fPace=sec=>{sec=Math.round(sec);return `${Math.floor(sec/60)}:${pad(sec%60)}`};
// durée d'exercice : 0:45, 2:30, 1:02:00
const fHold=sec=>{sec=Math.round(sec);const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),x=sec%60;return h?`${h}:${pad(m)}:${pad(x)}`:`${m}:${pad(x)}`};
function fmt(m,v){switch(m.type){
  case'distance':return num(v)+' km';case'duration':return fDur(v);case'pace':return fPace(v)+' /km';
  case'speed':return num(v)+' km/h';case'sets':return `${v.s} × ${num(v.kg)} kg × ${v.r} reps`;
  case'reps':return `${v.s} × ${v.r} reps`;case'hold':return fHold(v);
  default:return num(v)+(m.unit?' '+m.unit:'')}}
// valeur tracée : charge pour séries × kg × reps, répétitions totales pour séries × reps, durée sinon
const yOf=(m,v)=>m.type==='sets'?v.kg:m.type==='reps'?v.s*v.r:v;
function fmtY(m,y){switch(m.type){case'duration':return fDur(y);case'pace':return fPace(y);case'sets':return num(y)+' kg';case'reps':return num(y)+' reps';case'hold':return fHold(y);default:return num(y)}}
function toRaw(m,v){if(v==null)return m.type==='sets'?{s:'',kg:'',r:''}:m.type==='reps'?{s:'',r:''}:m.type==='hold'?{m:'',x:''}:m.type==='duration'?(withSec(m)?{h:'0',m:'30',s:'30'}:{h:'',m:''}):'';
  switch(m.type){case'duration':{if(withSec(m)){const x=Math.round(v)%60,t=(Math.round(v)-x)/60;return{h:String(Math.floor(t/60)),m:String(t%60),s:String(x)}}const t=Math.round(v/60);return{h:String(Math.floor(t/60)),m:String(t%60)}}
    case'pace':return fPace(v);case'sets':return{s:String(v.s),kg:num(v.kg),r:String(v.r)};
    case'reps':return{s:String(v.s),r:String(v.r)};case'hold':{const t=Math.round(v);return{m:String(Math.floor(t/60)),x:String(t%60)}}default:return num(v).replace(/\s/g,'')}}
const pNum=s=>{s=String(s||'').trim().replace(/\s/g,'').replace(',','.');if(!s)return null;const n=Number(s);return isFinite(n)&&n>=0?n:NaN};
function fromRaw(m,r){
  if(m.type==='sets'){const s=pNum(r.s),kg=pNum(r.kg),rp=pNum(r.r);if(s==null&&kg==null&&rp==null)return null;if([s,kg,rp].some(x=>x==null||isNaN(x)))return NaN;return{s,kg,r:rp}}
  if(m.type==='reps'){const s=pNum(r.s),rp=pNum(r.r);if(s==null&&rp==null)return null;if([s,rp].some(x=>x==null||isNaN(x)))return NaN;return{s,r:rp}}
  // minutes vide = 0 ; secondes de 0 à 59 ; tout vide (ou 0:00) = exercice ignoré
  if(m.type==='hold'){const mi=pNum(r.m),x=pNum(r.x);if(mi==null&&x==null)return null;if([mi,x].some(v=>v!=null&&(isNaN(v)||!Number.isInteger(v)))||(x!=null&&x>59))return NaN;const t=(mi||0)*60+(x||0);return t>0?t:null}
  // heures vide = 0 ; tout vide (ou 0 h 00) = mesure ignorée
  if(m.type==='duration'){const h=pNum(r.h),mi=pNum(r.m),se=withSec(m)?pNum(r.s):null;if(h==null&&mi==null&&se==null)return null;if([h,mi,se].some(x=>x!=null&&(isNaN(x)||!Number.isInteger(x)))||(se!=null&&se>59))return NaN;const t=(h||0)*3600+(mi||0)*60+(se||0);return t>0?t:null}
  return pNum(r)}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- données (Supabase) ---------- */
const EMPTY=()=>({activities:[],metrics:[],links:[],entries:[],settings:{intimate:true}});
let S=EMPTY(),user=null;
const act=id=>S.activities.find(a=>a.id===id)||{name:'Activité supprimée',sub:'',icon:'help',color:'c12'};
const met=id=>S.metrics.find(m=>m.id===id);
const profileOf=aid=>{if(!aid)return null;const ic=act(aid).icon;return Object.keys(PROFILES).find(p=>PROFILES[p].icons.includes(ic))||null};
const bid=(p,k)=>{const m=S.metrics.find(x=>x.profile===p&&x.type===BTYPE[k]);return m&&m.id};
const fieldIds=p=>PROFILES[p].fields.map(k=>bid(p,k)).filter(Boolean);
const usedProfiles=()=>Object.keys(PROFILES).filter(p=>S.activities.some(a=>PROFILES[p].icons.includes(a.icon)));
const isEx=m=>!!m&&!m.profile&&isExType(m.type);
const exercises=()=>S.metrics.filter(isEx);
/* mode intime : désactivé, les activités intimes et leurs séances sont masquées partout (rien n'est supprimé) */
// mode intime : l'agenda bascule entièrement (activé : seulement les activités intimes ; coupé : seulement les autres)
const intimateOn=()=>S.settings.intimate===true;
const isInt=aid=>!!(aid&&act(aid).intimate);
const visible=a=>!!a.intimate===intimateOn();
const normalActs=()=>S.activities.filter(a=>!a.intimate);
const intimateActs=()=>S.activities.filter(a=>a.intimate);
/* exercices liés : à une ou plusieurs activités non intimes et sans profil (règle aussi imposée par st_exercise_activities_guard) */
const linkable=()=>normalActs().filter(a=>!Object.values(PROFILES).some(P=>P.icons.includes(a.icon)));
const parents=m=>(m.acts||[]).map(id=>S.activities.find(a=>a.id===id)).filter(Boolean).sort((a,b)=>S.activities.indexOf(a)-S.activities.indexOf(b));
// couleur neutre : un exercice n'hérite plus de la couleur de ses activités
const exColor=()=>'c12';
// icône automatique d'après le nom tant qu'aucune n'est choisie
const ICON_RULES=[[/gainage|planche|plank|chaise/,'ex_plank'],[/traction|pull.?up|chin/,'ex_pullup'],[/pompe|push.?up/,'ex_pushup'],[/rameur|row|tirage horizontal/,'ex_rowing'],[/poulie|cable|vis-?a-?vis/,'ex_pulley'],[/biceps|curl/,'ex_biceps'],[/triceps|dips/,'ex_pulley'],[/couche|bench/,'ex_bench'],[/butterfly|pec|ecarte/,'ex_chest'],[/militaire|overhead/,'ex_overhead'],[/elevation|epaule|lateral/,'ex_shoulders'],[/squat|souleve|deadlift|soulev/,'ex_deadlift'],[/presse|machine|leg ?press/,'ex_seat'],[/abdo|crunch|relev/,'ex_abs'],[/lombaire|dos|extension|back/,'ex_back'],[/jambe|cuisse|mollet|fente|leg/,'ex_legs'],[/avant-?bras|poignet/,'ex_forearm'],[/kettle/,'ex_kettlebell'],[/corde|rope/,'ex_jumprope'],[/haltere|dumbbell/,'ex_dumbbell']];
const norm=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const guessIcon=name=>{const n=norm(name);const r=ICON_RULES.find(([re])=>re.test(n));return r?r[1]:'ex_dumbbell'};
const exIcon=m=>m.icon||guessIcon(m.name);
// clé ex_* : SVG du jeu d'icônes ; autre valeur (ancienne icône Material) : police d'icônes
const icoH=k=>EXI[k]?`<svg class="exi" viewBox="${EXI[k].vb}" aria-hidden="true">${EXI[k].body}</svg>`:`<span class="ms">${esc(k)}</span>`;
const exTile=m=>`<span class="tile" style="--c:var(--${exColor(m)})">${icoH(exIcon(m))}</span>`;
const sortedEx=()=>{const ord=m=>{const p=parents(m)[0];return p?S.activities.indexOf(p):1e9};return exercises().slice().sort((a,b)=>ord(a)-ord(b)||a.name.localeCompare(b.name,'fr'))};
// exercices liés à une activité, dans l'ordre choisi dans sa fiche (st_exercise_activities.position)
const linkedEx=aid=>S.links.filter(l=>l.activity_id===aid).sort((a,b)=>a.position-b.position).map(l=>met(l.metric_id)).filter(isEx);
const isPlain=a=>!a.intimate&&!Object.values(PROFILES).some(P=>P.icons.includes(a.icon));

// PostgREST plafonne à 1000 lignes par requête : on pagine
async function fetchAll(build){const out=[];for(let from=0;;from+=1000){const{data,error}=await build().range(from,from+999);if(error)throw error;out.push(...data);if(data.length<1000)return out}}
async function load(){
  const[acts,mets,links,sess,set]=await Promise.all([
    fetchAll(()=>sb.from('st_activities').select('id,name,subtitle,icon,color,position,intimate').order('position').order('created_at')),
    fetchAll(()=>sb.from('st_metrics').select('id,name,type,unit,profile,position,icon').order('position').order('created_at')),
    fetchAll(()=>sb.from('st_exercise_activities').select('metric_id,activity_id,position').order('activity_id').order('position').order('metric_id')),
    fetchAll(()=>sb.from('st_sessions').select('id,date,activity_id,description,rating,st_session_values(metric_id,value,sets,kg,reps)').order('date').order('id')),
    sb.from('st_settings').select('intimate_mode').maybeSingle()]);
  if(set.error)throw set.error;
  S.settings={intimate:!!(set.data&&set.data.intimate_mode===true)};
  S.activities=acts.map(a=>({id:a.id,name:a.name,sub:a.subtitle||'',icon:a.icon,color:a.color,position:a.position,intimate:!!a.intimate}));
  S.links=links;const acc={};for(const l of links)(acc[l.metric_id]=acc[l.metric_id]||[]).push(l.activity_id);
  S.metrics=mets.map(m=>({id:m.id,name:m.name,type:m.type,unit:m.unit||'',profile:m.profile,position:m.position,acts:acc[m.id]||[],icon:m.icon||null}));
  S.entries=sess.map(e=>{const values={};for(const v of e.st_session_values)values[v.metric_id]=v.value!=null?Number(v.value):{s:v.sets,kg:v.kg==null?null:Number(v.kg),r:v.reps};
    return{id:e.id,date:e.date,activityId:e.activity_id,desc:e.description||'',rating:e.rating||0,values}});
}
function errMsg(e){const c=e&&e.code;
  if(c==='23505')return'Cette activité est déjà déclarée ce jour-là.';
  if(c==='23514'&&/future/.test(e.message||''))return'Impossible de déclarer une séance à une date future.';
  if(c==='23514'&&/max_per_day/.test(e.message||''))return`${MAX_PER_DAY} activités maximum par jour.`;
  if(c==='23514'&&/plain activity/.test(e.message||''))return'Un exercice ne peut être lié qu\'à une activité non intime, hors course, vélo, natation et randonnée.';
  if(c==='23514'&&/value_shape/.test(e.message||''))return'Une valeur ne correspond pas au système de mesure de l\'exercice. Recharge l\'app et réessaie.';
  if(c==='23514')return'Une valeur saisie est hors limites.';
  if(/fetch|network/i.test((e&&e.message)||''))return'Pas de connexion au serveur. Réessaie.';
  return'Erreur : '+((e&&e.message)||'inconnue')}
const nextPos=list=>list.reduce((mx,x)=>Math.max(mx,x.position??-1),-1)+1;

/* ---------- état UI ---------- */
let tab='week', wkIdx=null, statMetric=null, busy=false;
const $app=document.getElementById('app'),$sheet=document.getElementById('sheet'),$sb=document.getElementById('sheetBody'),$scrim=document.getElementById('scrim'),$tabbar=document.getElementById('tabbar');
let toastT;function toast(t){const el=document.getElementById('toast');el.textContent=t;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>el.hidden=true,1800)}

function weekList(){let first=addD(CUR_MON,-7*8);for(const e of S.entries){const m=monday(pISO(e.date));if(m<first)first=m}
  const out=[];for(let m=first;m<=CUR_MON;m=addD(m,7))out.push(m);return out}
const byDate=()=>{const o={};for(const e of S.entries){if(!visible(act(e.activityId)))continue;(o[e.date]=o[e.date]||[]).push(e)}return o};
// total réel du jour, séances masquées comprises : c'est ce que compte la limite côté base
const dayCount=d=>S.entries.filter(e=>e.date===d).length;

/* ---------- connexion ---------- */
function renderLogin(err){
  $tabbar.hidden=true;closeSheet();
  $app.innerHTML=`<div class="auth"><div class="brand"><b>sport-track</b></div><h1>Connexion</h1>
    <form id="login" novalidate>
      <div class="fs"><label class="fl" for="lEmail">Adresse e-mail</label><input class="inp" id="lEmail" type="email" autocomplete="email" required></div>
      <div class="fs"><label class="fl" for="lPass">Mot de passe</label><input class="inp" id="lPass" type="password" autocomplete="current-password" required></div>
      ${err?`<p class="err">${esc(err)}</p>`:''}
      <button class="btn primary" type="submit">Se connecter</button>
    </form></div>`;
  document.getElementById('login').addEventListener('submit',async e=>{e.preventDefault();
    const email=document.getElementById('lEmail').value.trim(),password=document.getElementById('lPass').value;
    if(!email||!password)return renderLogin('Renseigne ton e-mail et ton mot de passe.');
    const btn=e.target.querySelector('button');btn.disabled=true;btn.textContent='Connexion…';
    const{error}=await sb.auth.signInWithPassword({email,password});
    if(error){renderLogin(/invalid/i.test(error.message)?'E-mail ou mot de passe incorrect.':errMsg(error));document.getElementById('lEmail').value=email}
  });
}

/* accès : table app_access (chaque compte ne lit que ses lignes). Sans accès à sport-track,
   écran d'attente. Lien vers le portail seulement pour l'admin ou un compte qui a au moins 2 apps.
   En cas d'erreur réseau on laisse l'app charger (la base protège de toute façon). */
let showPortal=false;
async function checkAccess(){
  try{const{data,error}=await sb.from('app_access').select('app');if(error)return null;return new Set((data||[]).map(r=>r.app))}
  catch(_){return null}
}
function renderPending(){
  $tabbar.hidden=true;closeSheet();
  $app.innerHTML=`<div class="auth"><div class="brand"><b>sport-track</b></div><h1>Accès en attente</h1>
    <p>Ton compte <b>${esc(user&&user.email||'')}</b> existe bien, mais il n'a pas encore accès à Sport Track. Demande un lien d'invitation à la personne qui gère l'app, puis ouvre-le en étant connecté(e) avec ce compte.</p>
    <button class="btn" id="pendOut" type="button">Se déconnecter</button></div>`;
  document.getElementById('pendOut').addEventListener('click',()=>sb.auth.signOut());
}

async function boot(){
  $tabbar.hidden=true;$app.innerHTML='<div class="loading">Chargement…</div>';
  const acc=await checkAccess();
  if(acc&&!acc.has('sport-track'))return renderPending();
  showPortal=!!acc&&(acc.has('admin')||[...acc].filter(a=>a!=='admin').length>=2);
  try{
    // mesures intégrées manquantes à chaque démarrage, activités de départ au premier lancement
    const{error}=await sb.rpc('st_ensure_defaults');if(error)throw error;
    await load();
  }catch(e){$app.innerHTML=`<div class="page"><div class="empty">${esc(errMsg(e))}<br><br><button class="lbtn" data-retry>Réessayer</button></div></div>`;return}
  $tabbar.hidden=false;wkIdx=null;render();
}

sb.auth.onAuthStateChange((event,session)=>{
  // pas d'appel Supabase attendu dans ce callback : on diffère
  if(session){if(!user||user.id!==session.user.id){user=session.user;setTimeout(boot,0)}}
  else{user=null;S=EMPTY();setTimeout(()=>renderLogin(),0)}
});

/* ---------- vue Semaine ---------- */
function stars(n){let h='';for(let i=1;i<=5;i++)h+=`<span class="ms${i<=n?' fill':''}">star</span>`;return h}
function entryChip(e){const a=act(e.activityId);
  // séance d'exercices : rien sous le titre ; sinon les 2 premières mesures, à défaut la description
  const hasEx=S.metrics.some(m=>isEx(m)&&e.values[m.id]!=null);
  const sum=hasEx?'':S.metrics.filter(m=>!isEx(m)&&e.values[m.id]!=null).slice(0,2).map(m=>fmt(m,e.values[m.id])).join(' · ');
  const line=hasEx?'':(sum||e.desc||'');
  // .ein : grille interne, rétrécie par container queries selon la largeur de la carte
  return `<button class="entry" data-entry="${e.id}" aria-label="${esc(a.name)}${a.sub?', '+esc(a.sub):''}"><span class="ein">${tileH(a)}
  <span class="et"><b>${esc(a.name)}${a.sub?` <em>· ${esc(a.sub)}</em>`:''}</b>${line?`<span>${esc(line)}</span>`:''}</span>
  ${a.intimate?'':`<span class="minis" aria-label="${e.rating} sur 5">${stars(e.rating)}</span>`}</span></button>`}
function renderWeek(){
  const weeks=weekList(),bd=byDate();if(wkIdx==null||wkIdx>=weeks.length)wkIdx=weeks.length-1;
  // décompte des séances (titre et mini-histogramme) : les activités intimes ne comptent pas
  const counts=weeks.map(m=>{let n=0;for(let i=0;i<7;i++)n+=(bd[iso(addD(m,i))]||[]).length;return n});
  const maxC=Math.max(4,...counts);const start=Math.max(0,weeks.length-9);
  let strip='';for(let i=start;i<weeks.length;i++)strip+=`<button class="bar${i===wkIdx?' on':''}" data-goto="${i}" aria-label="Semaine ${isoWeek(weeks[i])}, ${counts[i]} séances"><i style="height:${Math.round(4+counts[i]/maxC*34)}px"></i><span>S${isoWeek(weeks[i])}</span></button>`;
  let slides='';weeks.forEach(m=>{let h='<div class="wk">';for(let i=0;i<7;i++){const d=addD(m,i),s=iso(d),list=bd[s]||[],fut=s>TODAY_ISO;
      h+=`<div class="day${s===TODAY_ISO?' today':''}${fut?' future':''}"><div class="dl"><small>${DN[i]}</small><b>${d.getDate()}</b></div>
      <div class="db${list.length>3?' more':''}">${list.length?list.map(entryChip).join(''):`<div class="rest">${fut?'À venir':'Repos'}</div>`}</div>
      ${fut||dayCount(s)>=MAX_PER_DAY?'<span></span>':`<button class="add" data-add="${s}" aria-label="Ajouter une activité le ${DL[i]} ${d.getDate()}"><span class="ms">add</span></button>`}</div>`}
    slides+=h+'</div>'});
  $app.innerHTML=`<header class="top"><div class="brand">${showPortal?'<a class="home" href="/portail/" aria-label="Retour au portail"><span class="ms">apps</span><b>sport-track</b></a>':'<span class="home"><b>sport-track</b></span>'}<button class="pill" data-today ${wkIdx===weeks.length-1?'hidden':''}>Cette semaine</button></div>
    <div class="wkrow"><div class="wkt"><h1 id="wkT"></h1><p id="wkR" class="num"></p></div>
    <button class="nav" data-step="-1" aria-label="Semaine précédente"><span class="ms">chevron_left</span></button>
    <button class="nav" data-step="1" aria-label="Semaine suivante"><span class="ms">chevron_right</span></button></div>
    <div class="strip">${strip}</div></header><div class="weeks" id="weeks">${slides}</div>`;
  const W=document.getElementById('weeks');
  const head=()=>{const m=weeks[wkIdx];document.getElementById('wkT').textContent=`Semaine ${isoWeek(m)}`;
    document.getElementById('wkR').textContent=`${rangeLabel(m)} · ${counts[wkIdx]} séance${counts[wkIdx]>1?'s':''}`;
    $app.querySelector('[data-step="1"]').disabled=wkIdx===weeks.length-1;$app.querySelector('[data-step="-1"]').disabled=wkIdx===0;
    $app.querySelector('[data-today]').hidden=wkIdx===weeks.length-1;
    $app.querySelectorAll('.bar').forEach(b=>b.classList.toggle('on',+b.dataset.goto===wkIdx))};
  W.style.scrollBehavior='auto';W.scrollLeft=wkIdx*W.clientWidth;W.style.scrollBehavior='';head();
  let raf;W.addEventListener('scroll',()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{const i=Math.round(W.scrollLeft/W.clientWidth);if(i!==wkIdx){wkIdx=i;head()}})});
}
function goWeek(i){const W=document.getElementById('weeks');if(!W)return;const n=W.children.length;i=Math.max(0,Math.min(n-1,i));W.scrollTo({left:i*W.clientWidth})}

/* ---------- vue Activités ---------- */
const actRows=list=>`<div class="list">${list.map(a=>`<button class="row" data-act="${a.id}">${tileH(a)}
     <span class="et"><b>${esc(a.name)}</b><span>${a.sub?esc(a.sub):'Pas de sous-titre'}</span></span><span class="ms chev">chevron_right</span></button>`).join('')}</div>`;
function renderActs(){
  const ia=intimateActs();
  $app.innerHTML=`<div class="page">
   <div class="ph"><h1>Activités</h1><button class="lbtn" data-newact><span class="ms">add</span>Nouvelle</button></div>
   ${actRows(normalActs())}
   <p class="hint">Suivi automatique selon l'icône de l'activité : course (distance, durée, allure, vitesse), vélo (durée, distance, vitesse), natation (durée, longueurs), randonnée (durée, distance, dénivelé positif).</p>
   ${intimateOn()?`<div class="ph"><h2>Activités intimes</h2><button class="lbtn" data-newact="intimate"><span class="ms">add</span>Nouvelle</button></div>
   ${ia.length?actRows(ia):'<div class="empty">Aucune activité intime pour l\'instant.</div>'}`:''}
   <div class="ph"><h2>Exercices</h2><button class="lbtn" data-newmet><span class="ms">add</span>Nouveau</button></div>
   ${exercises().length?`<div class="list">${sortedEx().map(m=>{const n=S.entries.filter(e=>e.values[m.id]!=null).length;const ps=parents(m);
     const where=ps.length?ps.map(a=>esc(a.sub||a.name)).join(', '):'Aucune activité liée';return `<button class="row" data-met="${m.id}">${exTile(m)}
     <span class="et"><b>${esc(m.name)}</b><span>${where} · ${EX_TYPES[m.type].label.toLowerCase()} · ${n} séance${n>1?'s':''}</span></span><span class="ms chev">chevron_right</span></button>`}).join('')}</div>`:'<div class="empty">Aucun exercice. Ajoute par exemple tes exercices de musculation.</div>'}
   <div class="ph"><h2>Mode intime</h2></div>
   <div class="setrow"><label for="intSw"><b>Activités intimes</b><span>${intimateOn()?'Activé : la semaine et la saisie ne montrent que les activités intimes.':'Coupé : la semaine et la saisie ne montrent que les autres activités.'}</span></label>
     <button class="switch" id="intSw" role="switch" aria-checked="${intimateOn()}" data-intimate aria-label="Mode intime"></button></div>
   <p class="hint">Connecté : ${esc(user&&user.email)}. <button data-logout>Se déconnecter</button></p></div>`}

/* ---------- vue Stats ---------- */
function niceStep(r){const p=Math.pow(10,Math.floor(Math.log10(r)));const f=r/p;return(f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p}
const mLabel=m=>m.profile?`${PROFILES[m.profile].label} · ${m.name}`:m.name;
const statList=()=>[...usedProfiles().flatMap(p=>[...PROFILES[p].fields,...PROFILES[p].auto].map(k=>met(bid(p,k))).filter(Boolean)),...exercises()];
function renderStats(){
  const L0=statList();if(!statMetric||!L0.some(m=>m.id===statMetric))statMetric=L0[0]&&L0[0].id;
  const m=met(statMetric);
  let body='';
  if(!m){body='<div class="empty">Ajoute un exercice dans l\'onglet Activités pour suivre ton évolution.</div>'}
  else{
    const pts=S.entries.filter(e=>e.values[m.id]!=null).sort((a,b)=>a.date<b.date?-1:1).map(e=>({d:e.date,t:pISO(e.date).getTime(),v:e.values[m.id],y:yOf(m,e.values[m.id]),a:e.activityId}));
    if(pts.length<2){body=`<div class="empty">${pts.length?'Une seule valeur pour l\'instant.':'Aucune valeur déclarée pour l\'instant.'} Il en faut au moins deux pour tracer une courbe.</div>`}
    else{
      const lowBetter=m.type==='pace';
      const ys=pts.map(p=>p.y);const best=lowBetter?Math.min(...ys):Math.max(...ys);const last=pts[pts.length-1],first=pts[0];
      const diff=last.y-first.y;const good=lowBetter?diff<0:diff>0;
      const dTxt=(diff>0?'+':diff<0?'−':'±')+fmtY(m,Math.abs(diff));
      body+=`<div class="tiles"><div class="st"><small>Dernière</small><b>${esc(fmtY(m,last.y))}</b></div>
        <div class="st"><small>Record</small><b>${esc(fmtY(m,best))}</b></div>
        <div class="st"><small>Évolution</small><b class="${good?'good':''}">${esc(dTxt)}</b></div></div>`;
      // graphique
      const W=340,H=200,L=46,R=14,T=14,B=28;
      let lo=Math.min(...ys),hi=Math.max(...ys);if(lo===hi){lo-=1;hi+=1}
      // durées : graduations en minutes entières, pour que l'axe « 0 h 30 » ne répète pas la même étiquette
      let step=niceStep((hi-lo)/3);if(m.type==='duration')step=Math.max(60,Math.round(step/60)*60);
      if(m.type==='hold')step=step>=60?Math.round(step/60)*60:[5,10,15,30].find(x=>x>=step)||60;
      if(m.type==='reps')step=Math.max(1,Math.round(step));
      lo=Math.floor(lo/step)*step;hi=Math.ceil(hi/step)*step;
      const t0=first.t,t1=last.t;
      const X=t=>L+(t-t0)/(t1-t0||1)*(W-L-R);
      const Y=y=>{const f=(y-lo)/(hi-lo);return lowBetter?T+f*(H-T-B):H-B-f*(H-T-B)};
      let g='';for(let v=lo;v<=hi+step/2;v+=step){const yy=Y(v).toFixed(1);g+=`<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" stroke="var(--line)" stroke-width="1"/><text x="${L-6}" y="${+yy+4}" text-anchor="end" font-size="11" fill="var(--muted)" font-family="Barlow, sans-serif">${esc(fmtY(m,v).replace(/ (kg|reps)$/,''))}</text>`}
      const line=pts.map((p,i)=>`${i?'L':'M'}${X(p.t).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
      const base=(H-B).toFixed(1);
      const area=`${line}L${X(t1).toFixed(1)},${base}L${X(t0).toFixed(1)},${base}Z`;
      const mid=pts[Math.floor(pts.length/2)];
      // avec 2 points, la date du milieu se superposerait à la dernière
      const xl=(pts.length>2?[[first,'start'],[mid,'middle'],[last,'end']]:[[first,'start'],[last,'end']]).map(([p,anchor])=>`<text x="${X(p.t).toFixed(1)}" y="${H-8}" text-anchor="${anchor}" font-size="11" fill="var(--muted)" font-family="Barlow, sans-serif">${shortDate(p.d)}</text>`).join('');
      const dots=pts.map((p,i)=>i===pts.length-1?`<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="6" fill="var(--surface)" stroke="var(--accent)" stroke-width="2.5"/>`:`<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="2.6" fill="var(--accent)"/>`).join('');
      body+=`<div class="chart"><div class="cap"><span>${esc(mLabel(m))}${{sets:' · charge (kg)',reps:' · répétitions totales',hold:' · durée'}[m.type]||''}</span><span>${lowBetter?'plus haut = plus rapide':pts.length+' valeurs'}</span></div>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Évolution de ${esc(m.name)}">${g}
        <path d="${area}" fill="var(--accent)" fill-opacity=".12"/><path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>${dots}${xl}</svg></div>`;
      body+=`<div class="ph"><h2>Historique</h2></div><div class="list hist">${pts.slice(-8).reverse().map(p=>{const a=act(p.a);return `<div class="row"><span><b style="font-weight:500;color:var(--ink)">${shortDate(p.d)}</b><br><span>${esc(a.name)}${a.sub?' · '+esc(a.sub):''}</span></span><b>${esc(fmt(m,p.v))}</b></div>`}).join('')}</div>`;
    }
  }
  $app.innerHTML=`<div class="page"><div class="ph"><h1>Statistiques</h1></div>
    <div class="chips">${statList().map(x=>`<button class="chip${x.id===statMetric?' on':''}" data-stat="${x.id}">${esc(mLabel(x))}</button>`).join('')}</div>${body}</div>`;
}

function render(){refreshToday();document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on',t.dataset.tab===tab));
  if(tab==='week')renderWeek();else if(tab==='acts')renderActs();else renderStats();}

/* ---------- feuilles ---------- */
let draft=null,sheetKind=null;
function openSheet(kind){sheetKind=kind;$scrim.hidden=false;$sheet.hidden=false;document.body.style.overflow='hidden'}
function closeSheet(){if(busy)return;$scrim.hidden=true;$sheet.hidden=true;draft=null;sheetKind=null;document.body.style.overflow=''}
const head=t=>`<div class="sh"><h2>${t}</h2><button class="x" data-close aria-label="Fermer"><span class="ms">close</span></button></div>`;
const delBtn=`<button class="btn danger" data-del>Supprimer</button>`;

// Écrit en base, recharge tout, puis ferme la feuille. En cas d'échec la feuille reste ouverte avec le message.
async function persist(work,okMsg,redraw){
  if(busy)return;busy=true;$sb.querySelectorAll('.foot .btn').forEach(b=>b.disabled=true);
  const p=$sb.querySelector('[data-save]');if(p)p.textContent='Enregistrement…';
  try{await work();await load()}catch(e){busy=false;return redraw(errMsg(e))}
  busy=false;closeSheet();render();toast(okMsg);
}

/* séance */
function openEntry(date,id){
  if(date>TODAY_ISO)return;
  const e=id&&S.entries.find(x=>x.id===id);
  if(e){draft={id:e.id,isNew:false,date:e.date,activityId:e.activityId,desc:e.desc||'',rating:e.rating||0,order:byMetricOrder(Object.keys(e.values)).filter(k=>!AUTO.includes(met(k).type)),raw:{}};
    draft.order.forEach(k=>draft.raw[k]=toRaw(met(k),e.values[k]));syncOrder()}
  else{draft={id:null,isNew:true,date,activityId:null,desc:'',rating:0,order:[],raw:{}}}
  openSheet('entry');drawEntry();
}
// ordre de la liste des exercices (l'ordre des valeurs renvoyées par la base n'est pas garanti)
const byMetricOrder=ids=>S.metrics.map(m=>m.id).filter(id=>ids.includes(id));
function lastMetricsFor(aid){const l=S.entries.filter(e=>e.activityId===aid).sort((a,b)=>a.date<b.date?1:-1)[0];return l?byMetricOrder(Object.keys(l.values)).filter(k=>isEx(met(k))):[]}
// activité intime : ni exercices ni mesures ; activité à profil : ses champs fixes ; sinon les exercices,
// préremplis (vides) pour une nouvelle séance avec les exercices liés à l'activité, à défaut ceux de sa dernière séance
const rawEmpty=k=>{const r=draft.raw[k];return r==null||(typeof r==='object'?Object.values(r).every(x=>!String(x).trim()):!String(r).trim())};
function syncOrder(){if(!draft.activityId)return;
  if(isInt(draft.activityId)){draft.order=[];draft.raw={};return}
  const pr=profileOf(draft.activityId);
  if(pr){const ids=fieldIds(pr);draft.order=ids;ids.forEach(k=>{if(!draft.raw[k])draft.raw[k]=toRaw(met(k),null)})}
  // tous les exercices liés figurent toujours dans la séance (dans l'ordre de l'activité) ; blanc = pas fait, vert = fait.
  // Viennent ensuite les exercices non liés ajoutés à la main.
  else{const ln=linkedEx(draft.activityId).map(m=>m.id);let others=draft.order.filter(k=>isEx(met(k))&&!ln.includes(k));
    if(!ln.length&&draft.isNew&&!others.length)others=lastMetricsFor(draft.activityId);
    draft.order=[...ln,...others];draft.order.forEach(k=>{if(!draft.raw[k])draft.raw[k]=toRaw(met(k),null)})}
  Object.keys(draft.raw).forEach(k=>{if(!draft.order.includes(k))delete draft.raw[k]})}
function drawEntry(err){
  const d=pISO(draft.date);const wd=(d.getDay()+6)%7;
  const avail=sortedEx().filter(m=>!draft.order.includes(m.id));const prof=profileOf(draft.activityId);
  const availL=avail.filter(m=>m.acts.includes(draft.activityId)),availO=avail.filter(m=>!m.acts.includes(draft.activityId));
  const opts=l=>l.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('');
  const taken=new Set(S.entries.filter(x=>x.date===draft.date&&x.id!==draft.id).map(x=>x.activityId));
  const achB=a=>`<button class="ach${a.id===draft.activityId?' on':''}" data-pick="${a.id}" ${taken.has(a.id)?'disabled':''}>${tileH(a)}<span class="at"><b>${esc(a.name)}</b><span>${taken.has(a.id)?'Déjà déclarée ce jour':esc(a.sub)||'&nbsp;'}</span></span></button>`;
  const intim=isInt(draft.activityId);
  // activité choisie : seule sa carte reste, avec un lien pour en changer
  const picking=!draft.activityId||draft.picking;
  const actBlock=picking
    ?(()=>{const L=intimateOn()?intimateActs():normalActs();return `<div class="fs"><div class="fl">${intimateOn()?'Activité intime':'Activité'}</div>${L.length?`<div class="agrid">${L.map(achB).join('')}</div>`:`<p class="hint">Crée tes activités ${intimateOn()?'intimes ':''}dans l'onglet Activités.</p>`}</div>`})()
    :(()=>{const a=act(draft.activityId);return `<div class="fs"><div class="fl">Activité<button class="lnk" data-changeact>Changer le type d'activité</button></div>
   <div class="chosen">${tileH(a)}<span class="at"><b>${esc(a.name)}</b>${a.sub?`<span>${esc(a.sub)}</span>`:''}</span></div></div>`})();
  // exercices : grille de cartes (nom + icône) ; la carte ouverte affiche ses mesures sous la grille
  const exBlock=()=>{if(draft.openEx&&!draft.order.includes(draft.openEx))draft.openEx=null;
    const card=k=>{const m=met(k);const v=fromRaw(m,draft.raw[k]);const filled=v!=null&&!(typeof v==='number'&&isNaN(v));
      return `<button class="exc${filled?' filled':''}${draft.openEx===k?' open':''}" data-openex="${k}" aria-expanded="${draft.openEx===k}" aria-label="${esc(m.name)}${filled?', fait':', à faire'}">${icoH(exIcon(m))}<b>${esc(m.name)}</b></button>`};
    return `${draft.order.length?`<div class="exgrid">${draft.order.map(card).join('')}</div>`:''}
   ${draft.openEx?metInput(met(draft.openEx)):''}`};
  $sb.innerHTML=head(`${DL[wd]} ${d.getDate()} ${ML[d.getMonth()]}`)+actBlock+
  `<div class="fs"><label class="fl" for="fDesc">Description <span id="cDesc">${draft.desc.length}/250</span></label><textarea class="inp" id="fDesc" maxlength="250" placeholder="Comment s'est passée la séance ?">${esc(draft.desc)}</textarea></div>
  ${intim?'':`<div class="fs"><div class="fl">Sensation</div><div class="stars">${[1,2,3,4,5].map(i=>`<button class="${i<=draft.rating?'on':''}" data-rate="${i}" aria-label="${i} étoile${i>1?'s':''}"><span class="ms${i<=draft.rating?' fill':''}">star</span></button>`).join('')}</div></div>`}
  ${!draft.activityId||intim?'':`<div class="fs"><div class="fl">${prof?PROFILES[prof].label:'Exercices'}</div>${prof?draft.order.map(k=>metInput(met(k))).join(''):exBlock()}
   ${prof?`<div class="calc" id="calc">${calcTxt()}</div>`:avail.length?`<select class="inp" id="fAddMet"><option value="">${availO.length?'+ Exercices non liés à cette activité…':'+ Remettre un exercice…'}</option>${availO.length&&availL.length?`<optgroup label="Non liés à cette activité">${opts(availO)}</optgroup><optgroup label="Liés, retirés de cette séance">${opts(availL)}</optgroup>`:opts(avail)}</select>`:draft.order.length?'':'<p class="hint">Crée tes exercices dans l\'onglet Activités.</p>'}</div>`}
  ${err?`<p class="err">${esc(err)}</p>`:''}
  <div class="foot">${draft.isNew?'':delBtn}<button class="btn primary" data-save>Enregistrer</button></div>`;
}
// aucun placeholder : rien ne doit ressembler à une valeur saisie
/* durée de course : roues heures / minutes / secondes, sur le modèle du minuteur de l'iPhone.
   - défilement natif (élan de l'iPhone), puis calage doux sur la valeur la plus proche une fois
     le doigt levé et l'élan retombé (pas de scroll-snap strict, qui donne un arrêt sec) ;
   - effet de cylindre : chaque chiffre s'incline (rotateX) et s'estompe selon sa distance au centre ;
   - bandeau gris sur toute la largeur : la valeur retenue y reste droite et nette, avec son libellé.
   Toucher une valeur l'amène au centre ; au clavier, flèches haut et bas. */
const HMS={h:{max:23,one:'heure',many:'heures'},m:{max:59,one:'minute',many:'minutes'},s:{max:59,one:'s',many:'s'}};
const WH=34,WROWS=7,WPAD=WH*(WROWS-1)/2;   // ligne de 34 px, 7 lignes visibles
const wLabel=(p,v)=>v>1?HMS[p].many:HMS[p].one;
function hmsPicker(m){const r=draft.raw[m.id];
  const col=p=>{const v=Math.min(HMS[p].max,Math.max(0,parseInt(r[p],10)||0));
    let items='';for(let i=0;i<=HMS[p].max;i++)items+=`<div class="wi" data-v="${i}">${i}</div>`;
    return `<div class="wcol"><div class="wc" data-wheel="${m.id}" data-part="${p}" data-v="${v}" tabindex="0" role="spinbutton" aria-label="${HMS[p].many}" aria-valuemin="0" aria-valuemax="${HMS[p].max}" aria-valuenow="${v}">${items}</div>
      <span class="wl" aria-hidden="true">${wLabel(p,v)}</span></div>`};
  requestAnimationFrame(initWheels);
  return `<div class="wheel"><div class="wband" aria-hidden="true"></div>${col('h')}${col('m')}${col('s')}</div>`}
function initWheels(){$sb.querySelectorAll('.wc:not([data-init])').forEach(c=>{c.dataset.init='1';
  const items=[...c.children];let touching=false,endT=null,raf=null;
  // inclinaison et fondu de chaque chiffre selon sa distance au centre (en lignes)
  const paint=()=>{raf=null;const pos=c.scrollTop/WH;const lo=Math.max(0,Math.floor(pos)-5),hi=Math.min(items.length-1,Math.ceil(pos)+5);
    for(let i=lo;i<=hi;i++){const d=i-pos,a=Math.max(-80,Math.min(80,d*20));const it=items[i];
      it.style.transform=`rotateX(${-a}deg)`;it.style.opacity=Math.max(0,1-Math.abs(d)*0.24).toFixed(3);it.classList.toggle('on',Math.abs(d)<0.5)}
    const i=Math.max(0,Math.min(items.length-1,Math.round(pos)));
    if(+c.dataset.v!==i){c.dataset.v=i;const k=c.dataset.wheel,p=c.dataset.part;draft.raw[k][p]=String(i);c.setAttribute('aria-valuenow',i);
      const l=c.parentNode.querySelector('.wl');if(l)l.textContent=wLabel(p,i);
      const el=document.getElementById('calc');if(el)el.innerHTML=calcTxt()}};
  const settle=()=>{if(touching)return;const t=Math.round(c.scrollTop/WH)*WH;if(Math.abs(t-c.scrollTop)>0.5)c.scrollTo({top:t,behavior:'smooth'})};
  // la roue ne défile que verticalement : tout décalage horizontal est annulé aussitôt
  c.addEventListener('scroll',()=>{if(c.scrollLeft)c.scrollLeft=0;if(!raf)raf=requestAnimationFrame(paint);clearTimeout(endT);endT=setTimeout(settle,110)},{passive:true});
  c.addEventListener('touchstart',()=>{touching=true;clearTimeout(endT)},{passive:true});
  const release=()=>{touching=false;clearTimeout(endT);endT=setTimeout(settle,110)};
  c.addEventListener('touchend',release,{passive:true});c.addEventListener('touchcancel',release,{passive:true});
  c.addEventListener('click',e=>{const it=e.target.closest('.wi');if(it)c.scrollTo({top:(+it.dataset.v)*WH,behavior:'smooth'})});
  c.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();
    c.scrollTo({top:Math.max(0,(+c.dataset.v+(e.key==='ArrowDown'?1:-1)))*WH,behavior:'smooth'})}});
  c.scrollTop=(+c.dataset.v)*WH;paint()})}

function metInput(m){const r=draft.raw[m.id];const t=TYPES[m.type];
  const f=(part,label,mode)=>`<label><input class="inp num" inputmode="${mode}"${mode==='numeric'?' pattern="[0-9]*"':''} id="m-${m.id}-${part}" data-mi="${m.id}" data-part="${part}" value="${esc(r[part])}">${label}</label>`;
  let inp;
  if(m.type==='sets')inp=`<div class="sets">${f('s','séries','numeric')}<i>×</i>${f('kg','kg','decimal')}<i>×</i>${f('r','reps','numeric')}</div>`;
  else if(m.type==='reps')inp=`<div class="sets two">${f('s','séries','numeric')}<i>×</i>${f('r','reps','numeric')}</div>`;
  else if(m.type==='hold')inp=`<div class="dur">${f('m','minutes','numeric')}${f('x','secondes','numeric')}</div>`;
  else if(m.type==='duration')inp=withSec(m)?hmsPicker(m):`<div class="dur">${f('h','heures','numeric')}${f('m','minutes','numeric')}</div>`;
  else inp=`<input class="inp num" id="mi-${m.id}" data-mi="${m.id}" inputmode="decimal" value="${esc(r)}">`;
  let unit=m.type==='number'?m.unit:isExType(m.type)||m.type==='duration'?'':t.unit;if(unit&&unit.toLowerCase()===m.name.toLowerCase())unit='';
  return `<div class="mrow"><header><span>${esc(m.name)}${unit?`<small>${esc(unit)}</small>`:''}</span>${isEx(m)&&linkedEx(draft.activityId).some(x=>x.id===m.id)?`<button class="lnk" data-clearex="${m.id}">Effacer</button>`:isEx(m)?`<button data-rmmet="${m.id}" aria-label="Retirer ${esc(m.name)} de la séance"><span class="ms">close</span></button>`:''}</header>${inp}</div>`}
// allure = durée / distance (s/km, arrondi à la seconde) ; vitesse = distance / heures (1 décimale)
function compute(values,p){if(!p||!PROFILES[p].auto.length)return null;const km=values[bid(p,'dist')],sec=values[bid(p,'dur')];
  if(!(km>0)||!(sec>0))return null;const out={};
  if(PROFILES[p].auto.includes('pace')&&bid(p,'pace'))out[bid(p,'pace')]=Math.round(sec/km);
  if(PROFILES[p].auto.includes('speed')&&bid(p,'speed'))out[bid(p,'speed')]=Math.round(km/(sec/3600)*10)/10;return out}
function isTaken(dr){return S.entries.some(x=>x.date===dr.date&&x.id!==dr.id&&x.activityId===dr.activityId)}
function calcTxt(){const p=profileOf(draft.activityId);if(!p||!PROFILES[p].auto.length)return'';const vals={};
  for(const k of draft.order){const v=fromRaw(met(k),draft.raw[k]);if(typeof v==='number'&&v>0)vals[k]=v}
  const c=compute(vals,p);const names=PROFILES[p].auto.map(a=>a==='pace'?'allure':'vitesse').join(' et ');
  if(!c)return `<span>${names[0].toUpperCase()+names.slice(1)} calculée${PROFILES[p].auto.length>1?'s':''} dès que distance et durée sont remplies.</span>`;
  return '<span>Calculé :</span>'+Object.entries(c).map(([k,v])=>`<b>${esc(fmt(met(k),v))}</b>`).join('<span>·</span>')}
function saveEntry(){
  if(!draft.activityId)return drawEntry('Choisis une activité.');
  if(draft.date>TODAY_ISO)return drawEntry('Impossible de déclarer une séance à une date future.');
  const values={};for(const k of draft.order){const m=met(k);const v=fromRaw(m,draft.raw[k]);if(isEx(m))draft.openEx=k;
    if(m.type==='sets'){const r=draft.raw[k];const miss=[['s','séries'],['kg','kg'],['r','reps']].filter(([p])=>!String(r[p]).trim()).map(x=>x[1]);
      // trois cases vides = exercice ignoré
      if(miss.length&&miss.length<3)return drawEntry(`« ${m.name} » : remplis aussi ${miss.join(' et ')}.`);
      if(v!==null&&(isNaN(v.s)||isNaN(v.r)||!Number.isInteger(v.s)||!Number.isInteger(v.r)||isNaN(v.kg)))return drawEntry(`« ${m.name} » : séries et reps en nombres entiers, kg en nombre (virgule acceptée).`)}
    if(m.type==='reps'){const r=draft.raw[k];const miss=[['s','séries'],['r','reps']].filter(([p])=>!String(r[p]).trim()).map(x=>x[1]);
      if(miss.length===1)return drawEntry(`« ${m.name} » : remplis aussi ${miss[0]}.`);
      if(v!==null&&(typeof v!=='object'||!Number.isInteger(v.s)||!Number.isInteger(v.r)))return drawEntry(`« ${m.name} » : séries et reps en nombres entiers.`)}
    if(m.type==='hold'&&isNaN(v))return drawEntry(`« ${m.name} » : minutes et secondes en nombres entiers, secondes de 0 à 59.`);
    if(m.type==='duration'&&isNaN(v))return drawEntry(withSec(m)?`« ${m.name} » : heures, minutes et secondes en nombres entiers, secondes de 0 à 59.`:`« ${m.name} » : heures et minutes en nombres entiers.`);
    if(v===null)continue;
    // isNaN() sur un objet {s,kg,r} vaut toujours true : on teste ses champs
    if(typeof v==='object'?Object.values(v).some(isNaN):isNaN(v))return drawEntry(`Valeur invalide pour « ${m.name} ».`);
    values[k]=v}
  if(isTaken(draft))return drawEntry('Cette activité est déjà déclarée ce jour-là.');
  const was=!draft.isNew&&S.entries.find(x=>x.id===draft.id);
  if((!was||was.date!==draft.date)&&dayCount(draft.date)>=MAX_PER_DAY)return drawEntry(`${MAX_PER_DAY} activités maximum par jour.`);
  if(isInt(draft.activityId))for(const k in values)delete values[k];
  const c=compute(values,profileOf(draft.activityId));if(c)Object.assign(values,c);
  const rows=Object.entries(values).map(([id,v])=>typeof v!=='object'?{metric_id:id,value:v}:met(id).type==='reps'?{metric_id:id,sets:v.s,reps:v.r}:{metric_id:id,sets:v.s,kg:v.kg,reps:v.r});
  const isNew=draft.isNew,dr=draft;
  persist(async()=>{const{error}=await sb.rpc('st_save_session',{p_id:dr.id,p_activity_id:dr.activityId,p_date:dr.date,p_description:dr.desc.slice(0,250),p_rating:isInt(dr.activityId)?0:dr.rating,p_values:rows});if(error)throw error},
    isNew?'Séance ajoutée':'Séance mise à jour',drawEntry);
}

/* activité */
function openAct(id,intimate){const a=id&&S.activities.find(x=>x.id===id);
  draft=a?{color:'c1',intimate:false,...a,isNew:false}
    :intimate?{id:null,name:'',sub:'',icon:INTIMATE_ICONS[0][0],color:'c10',intimate:true,isNew:true}
    :{id:null,name:'',sub:'',icon:ICONS[0],color:'c1',intimate:false,isNew:true};
  draft.exIds=a?linkedEx(a.id).map(m=>m.id):[];
  openSheet('act');drawAct()}
// exercices liés : cartes dans l'ordre des séances ; appui long pour déplacer, croix pour délier
function linkBlock(){if(!isPlain(draft))return'';
  const free=sortedEx().filter(m=>!draft.exIds.includes(m.id));
  const card=m=>`<div class="exc" data-ord="${m.id}">${icoH(exIcon(m))}<b>${esc(m.name)}</b><button class="unl" data-unlink="${m.id}" aria-label="Délier ${esc(m.name)}"><span class="ms">close</span></button></div>`;
  return `<div class="fs"><div class="fl">Exercices liés<span class="fv">${draft.exIds.length||'Aucun'}</span></div>
   ${draft.exIds.length?`<div class="exgrid sortable" id="exSort">${draft.exIds.map(met).filter(Boolean).map(card).join('')}</div>
   <p class="hint">Appui long sur une carte pour la déplacer. Cet ordre est repris à chaque nouvelle séance.</p>`:''}
   ${free.length?`<select class="inp" id="aLink"><option value="">+ Lier un exercice…</option>${free.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>`:exercises().length?'':'<p class="hint">Crée d\'abord tes exercices dans la section Exercices.</p>'}</div>`}
// réordonnancement : appui long (350 ms) puis glisser ; la carte change de place en direct dans la grille
function setupReorder(grid){if(!grid)return;let timer=null,drag=null,start=null;
  grid.addEventListener('pointerdown',e=>{const c=e.target.closest('[data-ord]');if(!c||e.target.closest('.unl'))return;
    start={x:e.clientX,y:e.clientY,id:e.pointerId};clearTimeout(timer);
    timer=setTimeout(()=>{drag=c;c.classList.add('drag');grid.classList.add('sorting');try{c.setPointerCapture(start.id)}catch(_){}},350)});
  grid.addEventListener('pointermove',e=>{
    if(!drag){if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>8){clearTimeout(timer);start=null}return}
    const el=document.elementFromPoint(e.clientX,e.clientY);const t=el&&el.closest('[data-ord]');if(!t||t===drag||t.parentNode!==grid)return;
    const cs=[...grid.children];grid.insertBefore(drag,cs.indexOf(drag)<cs.indexOf(t)?t.nextSibling:t)});
  const end=()=>{clearTimeout(timer);start=null;if(!drag)return;drag.classList.remove('drag');grid.classList.remove('sorting');drag=null;
    draft.exIds=[...grid.children].map(c=>c.dataset.ord)};
  grid.addEventListener('pointerup',end);grid.addEventListener('pointercancel',end);
  // pendant le glissement, la feuille ne défile pas
  grid.addEventListener('touchmove',e=>{if(drag)e.preventDefault()},{passive:false});
  grid.addEventListener('contextmenu',e=>e.preventDefault())}
function drawAct(err){
  // une activité dont l'icône a été retirée de la liste la garde jusqu'à ce qu'on en choisisse une autre
  let icons=draft.intimate?INTIMATE_ICONS:ICONS.map(i=>[i,i.replace(/_/g,' ')]);
  if(!icons.some(([ic])=>ic===draft.icon))icons=[[draft.icon,draft.icon.replace(/_/g,' ')],...icons];
  $sb.innerHTML=head(draft.intimate?(draft.isNew?'Nouvelle activité intime':'Modifier l\'activité intime'):(draft.isNew?'Nouvelle activité':'Modifier l\'activité'))+
  `<div class="fs"><label class="fl" for="aName">Nom</label><input class="inp" id="aName" maxlength="40" value="${esc(draft.name)}" placeholder="${draft.intimate?'Ex. Soirée en amoureux':'Ex. Natation'}"></div>
   <div class="fs"><label class="fl" for="aSub">Sous-titre <span id="cSub">${draft.sub.length}/80</span></label><input class="inp" id="aSub" maxlength="80" value="${esc(draft.sub)}" placeholder="${draft.intimate?'Facultatif':'Ex. Crawl, bassin 25 m'}"></div>
   <div class="fs"><div class="fl">Couleur <span id="cName">${COLORS.find(c=>c[0]===draft.color)[1]}</span></div><div class="sw">${COLORS.map(([k,n])=>`<button class="swb${k===draft.color?' on':''}" style="--c:var(--${k})" data-color="${k}" aria-label="${n}"></button>`).join('')}</div></div>
   <div class="fs"><div class="fl">Icône</div><div class="icgrid" id="icg" style="--c:var(--${draft.color})">${icons.map(([ic,lab])=>`<button class="ic${ic===draft.icon?' on':''}" data-icon="${ic}" aria-label="${esc(lab)}" title="${esc(lab)}"><span class="ms">${ic}</span></button>`).join('')}</div>${draft.intimate?'':'<p class="hint">Les icônes course, vélo, natation et randonnée activent leurs propres mesures (durée, distance…).</p>'}</div>
   ${linkBlock()}
   ${err?`<p class="err">${esc(err)}</p>`:''}
   <div class="foot">${draft.isNew?'':delBtn}<button class="btn primary" data-save>Enregistrer</button></div>`;
  setupReorder(document.getElementById('exSort'))}
function saveAct(){if(!draft.name.trim())return drawAct('Donne un nom à l\'activité.');
  const rec={name:draft.name.trim().slice(0,40),subtitle:draft.sub.trim().slice(0,80)||null,icon:draft.icon,color:draft.color};
  const dr=draft;
  persist(async()=>{let id=dr.id;
    if(dr.isNew){const{data,error}=await sb.from('st_activities').insert({...rec,intimate:!!dr.intimate,position:nextPos(S.activities)}).select('id').single();if(error)throw error;id=data.id}
    else{const{error}=await sb.from('st_activities').update(rec).eq('id',id);if(error)throw error}
    // activité intime ou à profil : la base retire elle-même ses liens
    if(isPlain(dr)&&(dr.exIds.length||!dr.isNew)){const{error}=await sb.rpc('st_set_activity_exercises',{p_activity_id:id,p_metric_ids:dr.exIds});if(error)throw error}},
    'Activité enregistrée',drawAct)}

/* exercice : système de mesure, activités liées (plusieurs possibles), icône (null = automatique d'après le nom) */
function openMet(id){const m=id&&exercises().find(x=>x.id===id);
  draft=m?{...m,acts:[...m.acts],origType:m.type,isNew:false}:{id:null,name:'',type:'sets',origType:'sets',acts:[],icon:null,isNew:true};
  draft.nVals=m?S.entries.filter(e=>e.values[m.id]!=null).length:0;openSheet('met');drawMet()}
// changer de système : séries × kg × reps -> séries × reps garde séries et reps ; tout autre changement efface les valeurs
const typeLoss=dr=>dr.isNew||dr.type===dr.origType||!dr.nVals?null:dr.origType==='sets'&&dr.type==='reps'?'kg':'all';
function drawMet(err){
  const la=linkable();const cur=exIcon(draft);
  // un lien devenu invalide (activité passée en course, par exemple) reste affiché jusqu'au retrait
  const opts=[...S.activities.filter(a=>draft.acts.includes(a.id)&&!la.includes(a)),...la];
  const loss=typeLoss(draft);const n=draft.nVals;
  const warn=loss==='kg'?`Les charges (kg) déjà saisies seront effacées ; séries et reps sont conservées (${n} séance${n>1?'s':''}).`
    :loss==='all'?`Les valeurs déjà saisies pour cet exercice (${n} séance${n>1?'s':''}) seront supprimées.`:'';
  const achL=a=>`<button class="ach${draft.acts.includes(a.id)?' on':''}" data-lnk="${a.id}" aria-pressed="${draft.acts.includes(a.id)}">${tileH(a)}<span class="at"><b>${esc(a.name)}</b><span>${esc(a.sub)||'&nbsp;'}</span></span></button>`;
  $sb.innerHTML=head(draft.isNew?'Nouvel exercice':'Modifier l\'exercice')+
  `<div class="fs"><label class="fl" for="mName">Nom</label><input class="inp" id="mName" maxlength="40" value="${esc(draft.name)}"></div>
   <div class="fs"><div class="fl">Système de mesure</div><div class="seg" role="radiogroup">${Object.entries(EX_TYPES).map(([k,t])=>`<button role="radio" aria-checked="${k===draft.type}" class="${k===draft.type?'on':''}" data-extype="${k}">${t.label}</button>`).join('')}</div>
     <p class="hint">${EX_TYPES[draft.type].hint}</p>${warn?`<p class="warn">${esc(warn)}</p>`:''}</div>
   <div class="fs"><div class="fl">Activités liées<span class="fv">${draft.acts.length||'Aucune'}</span></div>${opts.length?`<div class="agrid">${opts.map(achL).join('')}</div>`:'<p class="hint">Aucune activité possible : crée une activité qui n\'est ni intime, ni course, vélo, natation ou randonnée.</p>'}
     <p class="hint">Proposé automatiquement quand tu déclares une séance d'une de ces activités.</p></div>
   <div class="fs"><div class="fl icg-auto"><span>Icône</span>${draft.icon?`<button class="lnk" data-iconauto>Icône automatique</button>`:'<span class="fv">Automatique, d\'après le nom</span>'}</div>
     <div class="icgrid" style="--c:var(--${exColor(draft)})">${Object.entries(EXI).map(([k,v])=>`<button class="ic${k===cur?' on':''}" data-icon="${k}" aria-label="${esc(v.label)}" title="${esc(v.label)}">${icoH(k)}</button>`).join('')}</div></div>
   ${err?`<p class="err">${esc(err)}</p>`:''}
   <div class="foot">${draft.isNew?'':delBtn}<button class="btn primary${draft.armed?' danger-fill':''}" data-save>${draft.armed?'Confirmer le changement':'Enregistrer'}</button></div>`}
function saveMet(){if(!draft.name.trim())return drawMet('Donne un nom à l\'exercice.');
  // changement de système qui efface des données : second appui pour confirmer
  if(typeLoss(draft)&&!draft.armed){draft.armed=true;return drawMet()}
  const dr=draft;
  persist(async()=>{const{error}=await sb.rpc('st_save_exercise',{p_id:dr.id,p_name:dr.name.trim().slice(0,40),p_type:dr.type,p_icon:dr.icon||null,p_activity_ids:dr.acts});if(error)throw error},
    'Exercice enregistré',drawMet)}

// les séances d'une activité et les valeurs d'un exercice partent en cascade côté base
function doDelete(){
  const table={entry:'st_sessions',act:'st_activities',met:'st_metrics'}[sheetKind];
  const msg={entry:'Séance supprimée',act:'Activité supprimée',met:'Exercice supprimé'}[sheetKind];
  const redraw={entry:drawEntry,act:drawAct,met:drawMet}[sheetKind];const id=draft.id;
  persist(async()=>{const{error}=await sb.from(table).delete().eq('id',id);if(error)throw error},msg,redraw)}

// affichage immédiat, enregistrement en base ensuite ; en cas d'échec on revient à l'état précédent
let intBusy=false;
async function toggleIntimate(){if(intBusy)return;intBusy=true;
  const v=!intimateOn();S.settings.intimate=v;render();
  const{error}=await sb.from('st_settings').upsert({user_id:user.id,intimate_mode:v,updated_at:new Date().toISOString()});
  intBusy=false;
  if(error){S.settings.intimate=!v;render();return toast(errMsg(error))}
  toast(v?'Mode intime activé':'Mode intime désactivé')}

/* ---------- clavier iPhone ----------
   Le clavier recouvre le bas de l'écran sans réduire la feuille : on ajoute sa hauteur en marge basse de la
   feuille (--kb), puis on fait défiler la feuille pour que le bloc saisi tienne au-dessus du clavier. */
const VV=window.visualViewport;let revealEl=null,revealT;
const kbInset=()=>VV?Math.max(0,Math.round(window.innerHeight-VV.height-VV.offsetTop)):0;
function placeAboveKb(el){if(!el||!el.isConnected)return;const r=el.getBoundingClientRect();
  const bottom=(VV?VV.offsetTop+VV.height:window.innerHeight)-16,top=(VV?VV.offsetTop:0)+16;
  if(r.bottom>bottom)$sheet.scrollTop+=Math.min(r.bottom-bottom,r.top-top);else if(r.top<top)$sheet.scrollTop-=top-r.top}
function reveal(el){revealEl=el;placeAboveKb(el);clearTimeout(revealT);
  // le clavier s'ouvre en ~300 ms : on recale à son arrivée, puis on arrête de suivre
  setTimeout(()=>placeAboveKb(revealEl),350);revealT=setTimeout(()=>{revealEl=null},1200)}
if(VV)VV.addEventListener('resize',()=>{$sheet.style.setProperty('--kb',kbInset()+'px');if(revealEl)placeAboveKb(revealEl)});

/* ---------- événements ---------- */
document.getElementById('tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(!b)return;tab=b.dataset.tab;window.scrollTo(0,0);render()});
$app.addEventListener('click',e=>{const t=e.target;let b;
  if(t.closest('[data-retry]'))return boot();
  if(!user)return;
  if(b=t.closest('[data-step]'))return goWeek(wkIdx+ +b.dataset.step);
  if(b=t.closest('[data-goto]'))return goWeek(+b.dataset.goto);
  if(t.closest('[data-today]'))return goWeek(1e9);
  if(b=t.closest('[data-add]'))return openEntry(b.dataset.add);
  if(b=t.closest('[data-entry]')){const en=S.entries.find(x=>x.id===b.dataset.entry);return openEntry(en.date,en.id)}
  if(b=t.closest('[data-act]'))return openAct(b.dataset.act);
  if(b=t.closest('[data-newact]'))return openAct(null,b.dataset.newact==='intimate');
  if(t.closest('[data-intimate]'))return toggleIntimate();
  if(b=t.closest('[data-met]'))return openMet(b.dataset.met);
  if(t.closest('[data-newmet]'))return openMet();
  if(b=t.closest('[data-stat]')){statMetric=b.dataset.stat;return renderStats()}
  if(t.closest('[data-logout]'))return sb.auth.signOut();
});
$scrim.addEventListener('click',closeSheet);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$sheet.hidden)closeSheet()});
$sb.addEventListener('click',e=>{const t=e.target;let b;
  if(busy)return;
  if(t.closest('[data-close]'))return closeSheet();
  if(b=t.closest('[data-del]')){if(b.classList.contains('armed'))return doDelete();b.classList.add('armed');b.textContent=sheetKind==='act'?'Supprimer aussi ses séances ?':sheetKind==='met'?'Supprimer aussi ses valeurs ?':'Confirmer';return}
  if(t.closest('[data-save]'))return sheetKind==='entry'?saveEntry():sheetKind==='act'?saveAct():saveMet();
  if(sheetKind==='entry'){
    if(b=t.closest('[data-pick]')){const was=draft.activityId;draft.activityId=b.dataset.pick;draft.picking=false;draft.openEx=null;
      // autre activité : on ne garde que les exercices où quelque chose a été saisi
      if(was!==draft.activityId)draft.order=draft.order.filter(k=>!rawEmpty(k));
      syncOrder();
      return drawEntry()}
    if(t.closest('[data-changeact]')){draft.picking=true;return drawEntry()}
    if(b=t.closest('[data-openex]')){const k=b.dataset.openex;draft.openEx=draft.openEx===k?null:k;drawEntry();
      // le focus doit rester dans le geste pour que l'iPhone ouvre le clavier
      const f=draft.openEx&&$sb.querySelector(`[data-mi="${k}"]`);if(f){f.focus({preventScroll:true});reveal(f.closest('.mrow'))}return}
    if(b=t.closest('[data-rate]')){const v=+b.dataset.rate;draft.rating=draft.rating===v?v-1:v;return drawEntry()}
    if(b=t.closest('[data-clearex]')){const k=b.dataset.clearex;draft.raw[k]=toRaw(met(k),null);drawEntry();const f=$sb.querySelector(`[data-mi="${k}"]`);if(f)f.focus({preventScroll:true});return}
    if(b=t.closest('[data-rmmet]')){const k=b.dataset.rmmet;draft.order=draft.order.filter(x=>x!==k);delete draft.raw[k];if(draft.openEx===k)draft.openEx=null;return drawEntry()}
  }
  if(sheetKind==='act'&&(b=t.closest('[data-color]'))){draft.color=b.dataset.color;$sb.querySelectorAll('.swb').forEach(x=>x.classList.toggle('on',x===b));document.getElementById('icg').style.setProperty('--c',`var(--${draft.color})`);document.getElementById('cName').textContent=COLORS.find(c=>c[0]===draft.color)[1];return}
  if(sheetKind==='act'&&(b=t.closest('[data-icon]'))){const was=isPlain(draft);draft.icon=b.dataset.icon;if(was!==isPlain(draft)){const y=$sheet.scrollTop;drawAct();$sheet.scrollTop=y}else $sb.querySelectorAll('.ic').forEach(x=>x.classList.toggle('on',x===b))}
  if(sheetKind==='act'&&(b=t.closest('[data-unlink]'))){const y=$sheet.scrollTop;draft.exIds=draft.exIds.filter(x=>x!==b.dataset.unlink);drawAct();$sheet.scrollTop=y;return}
  if(sheetKind==='met'){
    // choisir l'icône automatique revient à ne rien choisir (icon null)
    if(b=t.closest('[data-icon]')){draft.icon=b.dataset.icon===guessIcon(draft.name)?null:b.dataset.icon;return drawMet()}
    if(t.closest('[data-iconauto]')){draft.icon=null;return drawMet()}
    if(b=t.closest('[data-extype]')){draft.type=b.dataset.extype;draft.armed=false;return drawMet()}
    if(b=t.closest('[data-lnk]')){const id=b.dataset.lnk;draft.acts=draft.acts.includes(id)?draft.acts.filter(x=>x!==id):[...draft.acts,id];return drawMet()}}
});
$sb.addEventListener('input',e=>{const t=e.target;
  if(t.id==='fDesc'){draft.desc=t.value;document.getElementById('cDesc').textContent=`${t.value.length}/250`}
  else if(t.dataset.mi){const k=t.dataset.mi;if(t.dataset.part)draft.raw[k][t.dataset.part]=t.value;else draft.raw[k]=t.value;const c=document.getElementById('calc');if(c)c.innerHTML=calcTxt();
    const card=$sb.querySelector(`[data-openex="${k}"]`);if(card){const v=fromRaw(met(k),draft.raw[k]);card.classList.toggle('filled',v!=null&&!(typeof v==='number'&&isNaN(v)))}}
  else if(t.id==='aName')draft.name=t.value;
  else if(t.id==='aSub'){draft.sub=t.value;document.getElementById('cSub').textContent=`${t.value.length}/80`}
  else if(t.id==='mName'){draft.name=t.value;
    // icône automatique : suit le nom en direct
    if(!draft.icon){const k=guessIcon(t.value);$sb.querySelectorAll('.ic').forEach(x=>x.classList.toggle('on',x.dataset.icon===k))}}
});
$sb.addEventListener('change',e=>{const t=e.target;
  if(t.id==='aLink'&&t.value){const y=$sheet.scrollTop;draft.exIds=[...draft.exIds,t.value];drawAct();$sheet.scrollTop=y;return}
  if(t.id==='fAddMet'&&t.value){draft.order.push(t.value);draft.raw[t.value]=toRaw(met(t.value),null);if(isEx(met(t.value)))draft.openEx=t.value;drawEntry();const f=$sb.querySelector(`[data-mi="${t.value}"]`);if(f){f.focus({preventScroll:true});reveal(f.closest('.mrow'))}}
});
let rT;window.addEventListener('resize',()=>{clearTimeout(rT);rT=setTimeout(()=>{if(user&&tab==='week'&&!$tabbar.hidden)renderWeek()},150)});
// app laissée ouverte (écran d'accueil iPhone) : au retour, nouveau jour = nouvelle semaine possible, et données d'un autre appareil
document.addEventListener('visibilitychange',async()=>{if(document.hidden||!user||$tabbar.hidden||!$sheet.hidden||busy)return;
  if(refreshToday())wkIdx=null;try{await load()}catch(e){return}if($sheet.hidden&&!busy)render()});
})();
