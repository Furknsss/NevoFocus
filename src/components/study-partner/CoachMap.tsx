import { useEffect, useMemo, useRef, useState } from 'react';
import { busPoint, pointOnBusPath, type BusCatalog, type BusRoute } from './busModel';
import { roadTrace } from './busRoadTrace';
import rawCatalog from './busData.json';

const data:BusCatalog=rawCatalog;
const indices=new Map(data.cities.map((city,index)=>[city.name,index]));
type Phase='setup'|'origin'|'destination'|'ticket'|'riding'|'arrived';
const overview=[0,0,760,360];
function framed(points:[number,number][]|null) {
  if(!points?.length)return overview;
  const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
  const loX=Math.min(...x),hiX=Math.max(...x),loY=Math.min(...y),hiY=Math.max(...y);
  const w=Math.min(760,Math.max(155,hiX-loX+85,(hiY-loY+68)*760/360)),h=w*360/760;
  const clamp=(x:number,limit:number)=>Math.max(0,Math.min(x,limit));
  return [clamp((loX+hiX-w)/2,760-w),clamp((loY+hiY-h)/2,360-h),w,h];
}

export default function CoachMap({route,phase,progress,deadline}:{route:BusRoute|null;phase:Phase;progress:number;deadline?:number|null}) {
  const [showAll,setShowAll]=useState(false);
  const marker=useRef<SVGGElement>(null), trace=useRef<SVGPathElement>(null);
  const driving=phase==='riding'||phase==='arrived';
  const completeRoute=driving||phase==='ticket';
  const points=useMemo(()=>{
    if(!route||!completeRoute)return null;
    const a=indices.get(route.from.name),b=indices.get(route.to.name);
    const path=a!==undefined&&b!==undefined?roadTrace(a,b):[];
    return path.length>=2?path:[busPoint(route.from),busPoint(route.to)];
  },[completeRoute,route]);
  const shape=useMemo(()=>points?.map((p,i)=>`${i?'L':'M'}${p.join(' ')}`).join(' '),[points]);
  const follow=driving&&!!points&&!showAll;
  const view=useMemo(()=>follow?framed(points):overview,[follow,points]);
  const scale=view[2]/760;
  const position=points?pointOnBusPath(points,progress):null;
  const active=route?(phase==='origin'?route.from:route.to):null;

  useEffect(()=>{
    const bus=marker.current,path=trace.current;
    if(!bus||!path||!deadline||phase!=='riding'||!route||window.matchMedia('(prefers-reduced-motion:reduce)').matches)return;
    const length=path.getTotalLength();
    let frame=0,last=-32;
    const draw=(ms:number)=>{
      if(ms-last>=32){
        last=ms;
        const f=Math.max(0,Math.min(1,1-(deadline-Date.now())/(route.minutes*60_000)));
        const p=path.getPointAtLength(length*f);
        bus.setAttribute('transform',`translate(${p.x} ${p.y})`);
        bus.dataset.busProgress=String(f);
      }
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);return()=>cancelAnimationFrame(frame);
  },[phase,route,deadline,shape]);

  return <div className="bj-map" data-stage={phase} aria-label="Türkiye yolculuk haritası">
    <svg viewBox={view.join(' ')} role="img" aria-label={follow?'Otobüs rotasının yakın görünümü':'81 ilin yer aldığı Türkiye haritası'}>
      <defs>
        <linearGradient id="coach-land" x1="0%" y1="0%" x2="80%" y2="100%"><stop stopColor="#38527b"/><stop offset="1" stopColor="#1c2c4d"/></linearGradient>
        <pattern id="coach-grid" width={32*scale} height={32*scale} patternUnits="userSpaceOnUse"><path d={`M${32*scale} 0H0V${32*scale}`} stroke="#a4c4ea" strokeOpacity=".12" fill="none" strokeWidth={scale}/></pattern>
      </defs>
      <rect width="760" height="360" fill="url(#coach-grid)"/>
      {!follow&&<><text x="342" y="36" className="bj-water">KARADENİZ</text><text x="254" y="326" className="bj-water">AKDENİZ</text></>}
      <path d={data.outline} fill="url(#coach-land)" stroke="#7892c0" strokeOpacity=".87" strokeWidth="1.1" vectorEffect="non-scaling-stroke"/>
      <g fill="none" stroke="#b1c3ee" strokeWidth={.85*scale} opacity=".36">{data.provinces?.map((d,i)=><path key={i} d={d}/>)}</g>
      <g fill="#b2c9f5" opacity=".45">{data.cities.map(c=>{const [x,y]=busPoint(c);return <circle key={c.name} cx={x} cy={y} r={1.8*scale}/>;})}</g>
      {shape&&<g fill="none" strokeLinejoin="round" strokeLinecap="round">
        <path ref={trace} d={shape} stroke="#101a32" strokeWidth={7*scale}/>
        <path d={shape} pathLength="100" stroke="#bda58a" strokeWidth={2.4*scale} strokeDasharray="2 3"/>
        <path d={shape} pathLength="100" stroke="#ffd099" strokeWidth={3.2*scale} strokeDasharray={`${progress*100} 100`}/>
      </g>}
      {route&&phase!=='setup'&&phase!=='origin'&&<circle cx={busPoint(route.from)[0]} cy={busPoint(route.from)[1]} r={5.6*scale} fill="#ffe1b9" stroke="#3b3044" strokeWidth={2.7*scale}/>}
      {active&&phase!=='setup'&&<g transform={`translate(${busPoint(active).join(' ')}) scale(${scale})`}>
        <g key={active.name} className="bj-pin"><circle r="12" fill="#ffc184" opacity=".24"/><path d="M0 0c-2-4-10-10-10-16a10 10 0 1 1 20 0C10-10 2-4 0 0Z" fill="#ffdcaa" stroke="#58364b" strokeWidth="1.5"/><circle cy="-16" r="3.5" fill="#53405d"/></g>
      </g>}
      {position&&driving&&<g ref={marker} transform={`translate(${position.join(' ')})`} data-bus-progress={progress}>
        <g transform={`scale(${scale})`}><circle r="15" fill="#2b223c" stroke="#ffc58c" strokeWidth="2.4"/><path fill="none" stroke="#fff4e5" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" d="M-6 3V-5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8Zm0-4H6m-9 4v2m6-2v2M-3 1h.2m5.6 0h.2"/></g>
      </g>}
    </svg>
    <div className="bj-map-tag"><span/> {phase==='setup'?'TÜRKİYE · 81 İL':phase==='origin'?`KALKIŞ · ${route?.from.name}`:phase==='destination'?`VARIŞ · ${route?.to.name}`:`${route?.from.name} → ${route?.to.name}`}</div>
    {driving?<button className="bj-map-caption bj-map-toggle" type="button" onClick={()=>setShowAll(v=>!v)}>{follow?'Tüm Türkiye':'Rotaya yakınlaş'}</button>:shape&&<div className="bj-map-caption">Şematik rota</div>}
  </div>;
}
