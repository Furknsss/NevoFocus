import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, BusFront, Check, Clock3, MapPin, Pause, Play, RotateCcw, X } from 'lucide-react';
import { auxiliaryRemainingMs, beginAuxiliary, discardAuxiliary, finishAuxiliary, isAuxiliaryStorageKey, newAuxiliary, readAuxiliary, toggleAuxiliary } from '../../utils/auxiliaryFocus';
import type { FocusSession } from '../../types';
import BusWindow from './BusWindow';
import { BUS_HISTORY_KEY, busBands, busKey, busPartner, busPoint, pointOnBusPath, selectBusRoute, type BusBand, type BusCatalog, type BusRoute } from './busModel';
import { NAME_HISTORY_KEY } from './studyPartnerModel';
import { readRecent, rememberRecent } from './worldCatalog';
import './studyPartner.css';
import './busJourney.css';
import { roadTrace } from './busRoadTrace';
import rawCatalog from './busData.json';
const data: BusCatalog = rawCatalog;
const tr = new Intl.NumberFormat('tr');
const cityIndex=new Map(data.cities.map((c,i)=>[c.name,i]));
const duration = (min:number)=>min < 60 ? `${min} dk` : `${Math.floor(min/60)} sa ${min%60 ? `${min%60} dk` : ''}`.trim();
type Phase = 'setup'|'origin'|'destination'|'ticket'|'riding'|'arrived';

function TurkeyMap({route,phase,progress}:{route:BusRoute|null;phase:Phase;progress:number}) {
  const showRoute=['ticket','riding','arrived'].includes(phase);
  const points=useMemo(()=>{
    if(!route || !showRoute)return null;
    const from=cityIndex.get(route.from.name),to=cityIndex.get(route.to.name);
    const traced=from!==undefined && to!==undefined ? roadTrace(from,to) : [];
    return traced.length>=2 ? traced : [busPoint(route.from),busPoint(route.to)];
  },[route,showRoute]);
  const routePath=points?.map((p,i)=>`${i ? 'L' : 'M'}${p.join(' ')}`).join(' ');
  const at=points ? pointOnBusPath(points,progress) : null;
  const active=route?(phase==='origin'?route.from:route.to):null;
  return <div className="bj-map" data-stage={phase} aria-label="Türkiye yolculuk haritası">
    <svg viewBox="0 0 760 360" role="img" aria-label="81 ilin yer aldığı Türkiye haritası">
      <defs>
        <linearGradient id="bj-land" x2="0" y2="1"><stop stopColor="#2d695e"/><stop offset="1" stopColor="#163b3a"/></linearGradient>
        <pattern id="bj-grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" stroke="#a4d3ee" strokeOpacity=".11" fill="none"/></pattern>
      </defs>
      <rect width="760" height="360" fill="url(#bj-grid)"/>
      <text x="342" y="36" className="bj-water">KARADENİZ</text><text x="254" y="326" className="bj-water">AKDENİZ</text>
      <path d={data.outline} fill="url(#bj-land)" stroke="#82d1ad" strokeOpacity=".86" strokeWidth="1.6"/>
      <g fill="none" stroke="#a1e1b7" strokeWidth=".85" opacity=".31">{data.provinces?.map((d,i)=><path key={i} d={d}/>)}</g>
      <g fill="#a9dfc2" opacity=".48">{data.cities.map(c=>{const [x,y]=busPoint(c);return <circle key={c.name} cx={x} cy={y} r="2"/>;})}</g>
      {routePath && <g fill="none" strokeLinejoin="round" strokeLinecap="round"><path d={routePath} stroke="#111e1a" strokeWidth="7"/><path d={routePath} pathLength="100" stroke="#7eedba" strokeWidth="3" strokeDasharray="2 3"/><path d={routePath} pathLength="100" stroke="#e9ffc8" strokeWidth="3" strokeDasharray={`${progress*100} 100`}/></g>}
      {route && phase!=='setup' && phase!=='origin' && <circle cx={busPoint(route.from)[0]} cy={busPoint(route.from)[1]} r="6" fill="#c6ffe5" stroke="#134238" strokeWidth="3"/>}
      {active && phase!=='setup' && <g transform={`translate(${busPoint(active).join(' ')})`}><g key={active.name} className="bj-pin"><circle r="12" fill="#8cf4bf" opacity=".24"/><path d="M0 0c-2-4-10-10-10-16a10 10 0 1 1 20 0C10-10 2-4 0 0Z" fill="#bcffdc" stroke="#144639" strokeWidth="1.5"/><circle cy="-16" r="3.5" fill="#246553"/></g></g>}
      {at && (phase==='riding'||phase==='arrived') && <g transform={`translate(${at.join(' ')})`} data-bus-progress={progress}><circle r="13" fill="#062920" stroke="#90ffd0" strokeWidth="2"/><path fill="none" stroke="#e8fff4" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" d="M-6 3V-5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8Zm0-4H6m-9 4v2m6-2v2M-3 1h.2m5.6 0h.2"/></g>}
    </svg>
    <div className="bj-map-tag"><span/> {phase==='setup'?'TÜRKİYE · 81 İL':phase==='origin'?`KALKIŞ · ${route?.from.name}`:phase==='destination'?`VARIŞ · ${route?.to.name}`:`${route?.from.name} → ${route?.to.name}`}</div>
    {routePath && <div className="bj-map-caption">Şematik rota</div>}
  </div>;
}
export default function BusJourneyDialog({onClose,owner,canStart,onRecord}:{onClose:()=>void;owner:string;canStart:()=>boolean;onRecord:(s:FocusSession)=>void}){
  const [trip,setTrip]=useState(()=>readAuxiliary('bus',owner));
  const [route,setRoute]=useState<BusRoute|null>(trip);
  const [phase,setPhase]=useState<Phase>(trip?'riding':'setup');
  const [band,setBand]=useState<BusBand>(busBands[0]);
  const [now,setNow]=useState(Date.now);
  const [exit,setExit]=useState(false);
  const [error,setError]=useState('');
  const node=useRef<HTMLDialogElement>(null);const title=useRef<HTMLHeadingElement>(null);
  const riding=phase==='riding', paused=riding&&trip?.deadline===null;
  const left=trip?auxiliaryRemainingMs(trip,now):0, sec=Math.ceil(left/1000);
  const progress=phase==='arrived'?1:trip?1-left/(trip.minutes*60_000):0;
  const clock=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(x=>String(x).padStart(2,'0')).join(':');
  const partner=useMemo(()=>route ? busPartner(route.to,readRecent(NAME_HISTORY_KEY)) : undefined,[route]);
  const friend=trip?.partner??partner;
  const close=()=>riding?setExit(true):onClose();
  useEffect(()=>{const dialog=node.current;const before=document.activeElement instanceof HTMLElement?document.activeElement:null;const overflow=document.body.style.overflow;dialog?.showModal();document.body.style.overflow='hidden';return()=>{dialog?.close();document.body.style.overflow=overflow;before?.focus();};},[]);
  useEffect(()=>{
    if(phase!=='origin'&&phase!=='destination'){title.current?.focus({preventScroll:true});return;}
    const t=window.setTimeout(()=>setPhase(phase==='origin'?'destination':'ticket'), window.matchMedia('(prefers-reduced-motion:reduce)').matches?180:980);
    return()=>clearTimeout(t);
  },[phase,route]);
  useEffect(()=>{
    if(!trip||!riding)return;
    const refresh=()=>{const t=Date.now();setNow(t);if(auxiliaryRemainingMs(trip,t)===0){finishAuxiliary('bus',trip,t,false,onRecord);setExit(false);setPhase('arrived');}};
    refresh();if(trip.deadline===null)return;
    const i=window.setInterval(refresh,1000), end=window.setTimeout(refresh,Math.max(0,trip.deadline-Date.now()));
    document.addEventListener('visibilitychange',refresh);
    return()=>{clearInterval(i);clearTimeout(end);document.removeEventListener('visibilitychange',refresh);};
  },[trip,riding,onRecord]);
  useEffect(()=>{
    if(!riding||!trip)return;
    const onStorage=(e:StorageEvent)=>{if(!isAuxiliaryStorageKey(e.key))return;const fresh=readAuxiliary('bus',owner);if(fresh){setTrip(fresh);setNow(Date.now());}else if(trip.deadline!==null&&auxiliaryRemainingMs(trip,Date.now())===0){setPhase('arrived');setExit(false);}else onClose();};
    window.addEventListener('storage',onStorage);return()=>window.removeEventListener('storage',onStorage);
  },[trip,riding,owner,onClose]);
  function pick(){
    const next=selectBusRoute(data,band,readRecent(BUS_HISTORY_KEY));
    if(!next){setError('Bu aralıkta rota bulunamadı.');return;}
    rememberRecent(BUS_HISTORY_KEY,[busKey(next)],160);
    setRoute(next);setError('');setPhase('origin');
  }
  function start(){
    if(!route||!friend)return;
    const stamp=Date.now(), next=newAuxiliary({...route,partner:friend,deadline:stamp+route.minutes*60_000,pausedMs:null},'bus',owner,stamp);
    if(!canStart()||!beginAuxiliary('bus',next,stamp)){setError('Önce açık odak seansını bitir.');return;}
    rememberRecent(NAME_HISTORY_KEY,[friend.name],18);setTrip(next);setNow(stamp);setPhase('riding');setError('');
  }
  function toggle(){if(!trip)return;const stamp=Date.now();const next=toggleAuxiliary('bus',trip,stamp);if(next){setTrip(next);setNow(stamp);}}
  const headings:Record<Phase,string>={setup:'Türkiye’de bir rota seç',origin:'Kalkış şehri seçildi',destination:'Varış şehri seçildi',ticket:'Otobüs biletin hazır',riding:paused?'Yolculuk molada':'Yolda odaklan',arrived:'Varış tamamlandı'};
  return createPortal(<dialog className="sp-dialog bj-dialog" ref={node} aria-labelledby="bj-title" onCancel={e=>{e.preventDefault();close();}}>
    <div className="sp-shell">
      <header className="sp-header"><div className="sp-brand"><BusFront size={17}/> NEVOFOCUS <span className="sp-header-divider"/> TÜRKİYE OTOBÜSÜ</div><button className="sp-icon" type="button" aria-label="Kapat" onClick={close}><X size={20}/></button></header>
      <div className="bj-top" data-cabin={riding||phase==='arrived'}>
        <TurkeyMap route={route} phase={phase} progress={progress}/>
        {(riding||phase==='arrived')&&<aside className="bj-cabin"><BusWindow paused={paused} arrived={phase==='arrived'}/><div><b>{friend?.name} ile yolculuk</b><small>Sanal yol arkadaşı · {route?.to.name}</small></div></aside>}
      </div>
      <section className="sp-content bj-content">
        <span className="bj-kicker">TÜRKİYE · KARAYOLU</span><h2 id="bj-title" ref={title} tabIndex={-1} aria-live="polite">{headings[phase]}</h2>
        {riding&&<div className="bj-controls"><div><small>KALAN ODAK SÜRESİ</small><strong role="timer" aria-label="Kalan yolculuk süresi">{clock}</strong><div className="bj-progress" role="progressbar" aria-label="Yolculuk ilerlemesi" aria-valuenow={Math.round(progress*100)}><span style={{transform:`scaleX(${progress})`}}/></div></div>
          {!exit&&<button className="sp-secondary" type="button" onClick={toggle}>{paused?<Play size={16}/>:<Pause size={16}/>} {paused?'Devam et':'Mola ver'}</button>}
        </div>}
        <div className="bj-ticket" aria-label="Otobüs bileti"><header><span>NEVO YOLCULUK · OTOBÜS BİLETİ</span><BusFront size={17}/></header>
          <div className="bj-ticket-route">
            <div><small>KALKIŞ</small><b>{phase!=='setup'&&route?route.from.name:'···'}</b></div><ArrowRight size={17}/>
            <div><small>VARIŞ</small><b>{route&&phase!=='setup'&&phase!=='origin'?route.to.name:'···'}</b></div>
          </div>
          {route&&['ticket','riding','arrived'].includes(phase)&&<footer><span><Clock3 size={15}/> ≈ {duration(route.minutes)}</span><span><MapPin size={15}/> {tr.format(route.km)} km</span></footer>}
          {riding&&<span className="bj-stamp"><Check size={14}/> BİNİLDİ</span>}
        </div>
        {phase==='setup'&&<><fieldset className="bj-bands"><legend>Ne kadar yol gidelim?</legend><div>{busBands.map(b=><button type="button" key={b.label} onClick={()=>setBand(b)} aria-pressed={b===band}>{b.label}<small>{b.hint}</small></button>)}</div></fieldset>
          <button type="button" className="sp-primary" onClick={pick}>Şehirleri seç <ArrowRight size={16}/></button></>}
        {phase==='ticket'&&<><p>Mesafe KGM’nin iller arası cetvelinden. Süre, yol hızı ve molalarla hesaplanan tahmindir; gerçek sefer saati değildir.</p>
          <button type="button" className="sp-primary" onClick={start}><BusFront size={18}/> Otobüse bin ve odaklan</button>
          <button type="button" className="sp-ghost" onClick={pick}><RotateCcw size={16}/> Başka rota seç</button><button type="button" className="sp-ghost" onClick={()=>{setRoute(null);setPhase('setup');}}>Süre aralığını değiştir</button></>}
        {riding&&exit&&<div className="sp-exit"><b>Yolculuk seçenekleri</b><button className="sp-secondary" type="button" onClick={onClose}>Arka planda bırak</button><button className="sp-ghost sp-danger" type="button" onClick={()=>{if(trip)finishAuxiliary('bus',trip,Date.now(),true,onRecord);onClose();}}>Yolculuğu bitir ve süreyi kaydet</button><button className="sp-ghost" type="button" onClick={()=>{if(trip)discardAuxiliary('bus',trip);onClose();}}>Kaydetmeden çık</button><button className="sp-ghost" type="button" onClick={()=>setExit(false)}>Vazgeç</button></div>}
        {phase==='arrived'&&<><p>✓ {duration(route?.minutes??0)} odaklanmayı tamamladın.</p><button className="sp-primary" type="button" onClick={()=>{setRoute(null);setTrip(null);setPhase('setup');}}>Yeni yolculuk <ArrowRight size={16}/></button></>}
        {error&&<p role="alert">{error}</p>}
        {!riding && <p className="bj-credit">Mesafeler: <a href="https://www.kgm.gov.tr/Sayfalar/KGM/SiteTr/Root/Uzakliklar.aspx" target="_blank" rel="noreferrer">KGM</a> · Harita: Natural Earth · İl merkezleri: <a href="https://www.geonames.org/about.html" target="_blank" rel="noreferrer">GeoNames (CC BY 4.0)</a></p>}
      </section>
    </div>
  </dialog>,document.body);
}
