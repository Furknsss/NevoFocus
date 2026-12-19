import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, BusFront, Plane, X } from 'lucide-react';
import './studyPartner.css';
import './busJourney.css';

export default function TravelChooser({onClose,onSelect}:{onClose:()=>void;onSelect:(kind:'bus'|'random-flight')=>void}) {
  const modal=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const node=modal.current;const old=document.activeElement instanceof HTMLElement?document.activeElement:null;node?.showModal();return()=>{node?.close();old?.focus();};},[]);
  return createPortal(<dialog className="sp-dialog bj-choice" ref={modal} aria-labelledby="travel-choice-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <div className="sp-shell">
      <header className="sp-header"><div className="sp-brand">NEVOFOCUS · ODAK YOLCULUĞU</div><button type="button" className="sp-icon" aria-label="Kapat" onClick={onClose}><X size={20}/></button></header>
      <section className="bj-choice-content">
        <span className="bj-kicker">BİLETİNİ SEÇ</span><h2 id="travel-choice-title">Nasıl yolculuk edelim?</h2>
        <div className="bj-choice-row">
          <button className="bj-choice-bus" type="button" onClick={()=>onSelect('bus')}><span className="bj-choice-icon"><BusFront size={24}/><ArrowUpRight size={15}/></span><strong>Otobüs yolculuğu</strong><small>Türkiye · 81 il</small></button>
          <button className="bj-choice-air" type="button" onClick={()=>onSelect('random-flight')}><span className="bj-choice-icon"><Plane size={24}/><ArrowUpRight size={15}/></span><strong>Uçak yolculuğu</strong><small>Dünya · Havalimanları</small></button>
        </div>
      </section>
    </div>
  </dialog>,document.body);
}
