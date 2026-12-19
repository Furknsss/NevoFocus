import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Check, Clock3, Globe2, UserRound, UsersRound, MapPin, Pause, Plane, Play, RotateCcw, X } from 'lucide-react';
import { AIRPORT_HOLD_MS, FLIGHT_SCAN_MS, flightProgress } from './flightMotion';
import { PartnerGlobe, warmGlobeImage } from './PartnerGlobe';
import { AIRPORT_HISTORY_KEY, ROUTE_HISTORY_KEY, createFlightPartner, flightBands, flightRemaining,
  readableDuration, routeKey, selectRoute, type FlightBand, type Route,
} from './randomFlightModel';
import { countryLabel, loadAirports, readRecent, rememberRecent, type Airport } from './worldCatalog';
import FlightCabin from './FlightCabin';
import { NAME_HISTORY_KEY, type Partner } from './studyPartnerModel';
import type { FocusSession } from '../../types';
import { isAuxiliaryStorageKey, discardAuxiliary, beginAuxiliary, finishAuxiliary, newAuxiliary, readAuxiliary, toggleAuxiliary } from '../../utils/auxiliaryFocus';
import './studyPartner.css';
import './randomFlight.css';

type Phase = 'setup' | 'origin-spin' | 'origin-found' | 'arrival-spin' | 'ticket' | 'flying' | 'landed';
const num = new Intl.NumberFormat('tr');
function AirportField({ label, airport }: { label: string; airport?: Airport }) {
  return <div className="rf-stop">
    <small>{label}</small>
    <b>{airport?.code || '···'}</b>
    <span>{airport?.city || 'Henüz seçilmedi'}</span>
    {airport && <><span className="rf-ticket-country"><Globe2 size={12} aria-hidden />{countryLabel(airport.country)}</span><em>{airport.name}</em></>}
  </div>;
}

export default function RandomFlightDialog({ onClose, owner, canStart, onRecord }: {
  onClose: () => void; owner: string; canStart: () => boolean; onRecord: (session: FocusSession) => void;
}) {
  const [flight, setFlight] = useState(() => readAuxiliary('random-flight', owner));
  const [route, setRoute] = useState<Route | null>(flight);
  const [phase, setPhase] = useState<Phase>(flight ? 'flying' : 'setup');
  const [withPartner, setWithPartner] = useState(Boolean(flight?.partner));
  const [partner, setPartner] = useState<Partner | undefined>(flight?.partner);
  const [boarded, setBoarded] = useState(false);
  const [band, setBand] = useState<FlightBand>(flightBands[0]);
  const [now, setNow] = useState(Date.now);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showExit, setShowExit] = useState(false);
  const [round, setRound] = useState(0);
  const [visualReady, setVisualReady] = useState(false);
  const [airportTotal, setAirportTotal] = useState<number>();
  const active = useRef(true), pending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const isFlying = phase === 'flying';
  const paused = isFlying && flight?.deadline === null;
  const timeLeft = flight ? flightRemaining(flight, now) : 0;
  const seconds = Math.ceil(timeLeft / 1000);
  const progress = flight ? flightProgress(timeLeft, flight.minutes * 60_000) : 0;
  const airframe = isFlying ? { state: paused ? 'paused' as const : 'airborne' as const, progress,
    deadline: flight?.deadline ?? undefined, totalMs: flight ? flight.minutes * 60_000 : undefined }
    : phase === 'landed' ? { state: 'arrived' as const, progress: 1 } : undefined;
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .slice(route && route.minutes >= 60 ? 0 : 1).map(x => String(x).padStart(2, '0')).join(':');
  const fromVisible = !['setup', 'origin-spin'].includes(phase);
  const toVisible = ['ticket', 'flying', 'landed'].includes(phase);
  const stageCopy: Record<Phase, string> = {
    setup: 'Rastgele bir yere uç', 'origin-spin': 'Kalkış havalimanı seçiliyor…',
    'origin-found': 'Kalkış noktası belli', 'arrival-spin': 'Varış havalimanı seçiliyor…',
    ticket: 'Biletin hazır', flying: paused ? 'Mola' : 'Uçuşta odaklan', landed: 'Varış tamamlandı',
  };

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    active.current = true;
    warmGlobeImage();
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    node.showModal();
    document.body.style.overflow = 'hidden';
    return () => { active.current = false; node.close(); document.body.style.overflow = overflow; before?.focus(); };
  }, []);
  useEffect(() => {
    if (!['origin-spin', 'origin-found', 'arrival-spin'].includes(phase)) {
      heading.current?.focus({ preventScroll: true });
      return;
    }
    if (!visualReady) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const transitions = {
      'origin-spin': ['origin-found', FLIGHT_SCAN_MS], 'origin-found': ['arrival-spin', AIRPORT_HOLD_MS], 'arrival-spin': ['ticket', FLIGHT_SCAN_MS],
    } as const;
    const [next, time] = transitions[phase as keyof typeof transitions];
    const id = window.setTimeout(() => setPhase(next), reduce ? 450 : time);
    return () => window.clearTimeout(id);
  }, [phase, round, visualReady]);
  useEffect(() => {
    if (!flight || !isFlying) return;
    const update = () => {
      const stamp = Date.now();
      setNow(stamp);
      if (flightRemaining(flight, stamp) <= 0) {
        finishAuxiliary('random-flight', flight, stamp, false, onRecord);
        setShowExit(false);
        setPhase('landed');
      }
    };
    update();
    if (flight.deadline === null) return;
    const interval = window.setInterval(update, 1000);
    const deadline = window.setTimeout(update, Math.max(0, flight.deadline - Date.now()));
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(interval); clearTimeout(deadline); document.removeEventListener('visibilitychange', update); };
  }, [flight, isFlying, onRecord]);

  async function findRoute() {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    setError('');
    setBoarded(false);
    try {
      const airports = await loadAirports();
      if (!active.current) return;
      setAirportTotal(airports.length);
      const next = selectRoute(airports, band, readRecent(AIRPORT_HISTORY_KEY), readRecent(ROUTE_HISTORY_KEY));
      if (!next) { setError('Bu süre aralığında rota bulunamadı. Başka bir aralık seçmeyi dene.'); return; }
      rememberRecent(AIRPORT_HISTORY_KEY, [next.from.code, next.to.code], 180);
      rememberRecent(ROUTE_HISTORY_KEY, [routeKey(next.from, next.to)], 420);
      setRoute(next);
      setPartner(withPartner ? createFlightPartner(next.to, readRecent(NAME_HISTORY_KEY)) : undefined);
      setRound((x) => x + 1);
      setPhase('origin-spin');
    } catch { if (active.current) setError('Havalimanı kataloğu yüklenemedi. Yeniden dene.'); }
    finally { pending.current = false; if (active.current) setLoading(false); }
  }
  function start() {
    if (!route) return;
    const stamp = Date.now();
    const next = newAuxiliary({ ...route, partner, deadline: stamp + route.minutes * 60_000, pausedMs: null }, 'random-flight', owner, stamp);
    if (!canStart() || !beginAuxiliary('random-flight', next, stamp)) {
      setError('Önce açık olan odak seansını bitir.'); return;
    }
    if (partner) rememberRecent(NAME_HISTORY_KEY, [partner.name], 18);
    setError(''); setFlight(next); setNow(stamp); setBoarded(true); setPhase('flying');
  }
  function refreshFlight() {
    const latest = readAuxiliary('random-flight', owner);
    if (latest) setFlight(latest);
    else if (flight && flight.deadline !== null && flightRemaining(flight, Date.now()) === 0) setPhase('landed');
    else onClose();
  }
  useEffect(() => {
    if (!isFlying || !flight) return;
    const storage = (e: StorageEvent) => { if (isAuxiliaryStorageKey(e.key)) refreshFlight(); };
    window.addEventListener('storage', storage);
    return () => window.removeEventListener('storage', storage);
  }, [flight, isFlying, owner, onClose]);
  function togglePause() {
    if (!flight) return;
    const stamp = Date.now();
    const next = toggleAuxiliary('random-flight', flight, stamp);
    if (next) { setFlight(next); setNow(stamp); }
    else refreshFlight();
  }
  const requestClose = () => isFlying ? setShowExit(true) : onClose();
  // Both reveals and the airborne map share one renderer so camera transitions stay continuous.
  const leg = phase === 'origin-spin' || phase === 'origin-found' ? 'first' : 'second';
  const globePoint = route && phase !== 'setup' ? (leg === 'first' ? route.from : route.to) : { lat: 18, lon: 11 };

  return createPortal(
    <dialog ref={dialog} className="sp-dialog rf-dialog" aria-labelledby="rf-title" onCancel={(e) => { e.preventDefault(); requestClose(); }}>
      <div className="sp-shell">
        <header className="sp-header">
          <div className="sp-brand"><Plane size={17} /> <span>NEVOFOCUS</span><span className="sp-header-divider" /><span>ODAK YOLCULUĞU</span></div>
          <button type="button" className="sp-icon" onClick={requestClose} aria-label="Kapat"><X size={21} /></button>
        </header>
        <div className="rf-flight-visual" data-cabin={isFlying}>
        <div className="rf-orbit" data-flight-phase={phase} aria-label={airframe ? 'Uçağın rota üzerindeki konumu' : undefined}>
          <div className="sp-stars" aria-hidden="true" />
          <PartnerGlobe onVisualReady={() => setVisualReady(true)} {...globePoint} scanKey={`${round}/${leg}`} scanMs={FLIGHT_SCAN_MS}
            reveal={phase === 'origin-found' || toVisible} idle={phase === 'setup'}
            routeFrom={toVisible ? route?.from : undefined} airframe={airframe} />
          {route && fromVisible && <div className="rf-globe-endpoints" aria-label="Rotanın ülkeleri">
            <div className="rf-globe-tag"><span>KALKIŞ · {route.from.code}</span><strong>{countryLabel(route.from.country)}</strong></div>
            {toVisible && <div className="rf-globe-tag"><span>VARIŞ · {route.to.code}</span><strong>{countryLabel(route.to.country)}</strong></div>}
          </div>}
          {route && phase !== 'setup' && <div className="rf-globe-hud">
            <span className="rf-globe-status"><i />{stageCopy[phase]}</span>
            <span>{phase === 'landed' ? route.to.code : isFlying ? `${route.from.code} → ${route.to.code}` : leg === 'first' ? '01 / 02' : '02 / 02'}</span>
          </div>}
          {visualReady && (phase === 'origin-spin' || phase === 'arrival-spin') && <div className="sp-scan-track rf-scan-track" key={phase} aria-hidden="true"><span style={{'--scan-duration': `${FLIGHT_SCAN_MS}ms`} as React.CSSProperties}/></div>}
        </div>
          {isFlying && <FlightCabin partner={flight?.partner} paused={paused} />}
        </div>
        <section className="sp-content rf-content">
          <div className="sp-eyebrow"><span /> {isFlying ? 'ODAK ROTASI' : phase === 'landed' ? 'İNDİ' : 'DÜNYADAN BİR ROTA'}</div>
          <h2 id="rf-title" ref={heading} tabIndex={-1} aria-live="polite">{stageCopy[phase]}</h2>
          {isFlying && <div className="rf-active-controls">
            <div className="rf-active-meter">
              <span>KALAN ODAK SÜRESİ</span>
            <div className="sp-clock rf-clock" role="timer" aria-label="Kalan uçuş süresi">{clock}</div>
            <div className="sp-progress rf-progress" role="progressbar" aria-label="Uçuş ilerlemesi" aria-valuenow={Math.round(progress * 100)}>
              <span style={{ transform: `scaleX(${progress})` }} />
            </div>
            </div>
            {!showExit && <button type="button" className="sp-secondary" onClick={togglePause}>
              {paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Devam et' : 'Mola ver'}
            </button>}
          </div>}
          <div className="rf-ticket" aria-label="Uçak bileti" data-flight-phase={phase}>
            <div className="rf-ticket-top"><span>NEVO AIR <i /> BİNİŞ KARTI</span><Plane size={17} aria-hidden /></div>
            {boarded && isFlying && <span className="rf-boarding-stamp"><Check size={14} /> BİNİLDİ</span>}
            <div className="rf-route">
              <AirportField label="KALKIŞ" airport={fromVisible ? route?.from : undefined} />
              <div className="rf-ticket-line" aria-hidden><Plane size={18} /></div>
              <AirportField label="VARIŞ" airport={toVisible ? route?.to : undefined} />
            </div>
            <div className="rf-ticket-bottom">
              {toVisible && route
                ? <><span><Clock3 size={15} /> ≈ {readableDuration(route.minutes)}</span><span><MapPin size={15} /> {num.format(Math.round(route.distance))} km</span></>
                : <span><Clock3 size={15} /> Uçuş süresi rota tamamlanınca belli olur.</span>}
            </div>
            {toVisible && (flight?.partner ?? partner) && <div className="rf-ticket-partner"><UsersRound size={14} /> Sanal yol arkadaşı · {(flight?.partner ?? partner)?.name}</div>}
          </div>
          {phase === 'setup' && <>
            <fieldset className="sp-fieldset rf-company">
              <legend>Kiminle uçuyorsun?</legend>
              <div>
                <button type="button" aria-pressed={!withPartner} disabled={loading} onClick={() => setWithPartner(false)}><UserRound size={17} /><span>Tek başına</span></button>
                <button type="button" aria-pressed={withPartner} disabled={loading} onClick={() => setWithPartner(true)}><UsersRound size={17} /><span>Sanal yol arkadaşıyla</span></button>
              </div>
            </fieldset>
            <fieldset className="sp-fieldset rf-bands">
              <legend>Uçuş aralığı</legend>
              <div>{flightBands.map(item => <button type="button" key={item.id} onClick={() => setBand(item)} aria-pressed={band.id === item.id}>
                {item.label}<small>{item.hint}</small>
              </button>)}</div>
            </fieldset>
            <p>İki gerçek havalimanı seçilir. Uçuş süresi çalışma süren olur.</p>
            <button className="sp-primary" type="button" disabled={loading} onClick={() => void findRoute()}>
              {loading ? 'Havalimanları yükleniyor…' : 'Rota seç'} <ArrowRight size={18} />
            </button>
          </>}
          {phase === 'ticket' && <>
            <p className="rf-estimate">Kuş uçuşu mesafe ve ortalama hızla hesaplanan tahmini süre. Bu bir tarifeli uçuş veya bilet değildir.</p>
            <button type="button" className="sp-primary" onClick={start}><Plane size={18} /> Uçağa bin ve odaklan</button>
            <button type="button" className="sp-ghost" disabled={loading} onClick={() => void findRoute()}>
              <RotateCcw size={15} /> {loading ? 'Rota hazırlanıyor…' : 'Başka rota seç'}
            </button>
            <button type="button" className="sp-ghost rf-change" disabled={loading} onClick={() => { setRoute(null); setPartner(undefined); setPhase('setup'); }}>
              Uçuş tercihlerini değiştir
            </button>
          </>}
          {isFlying && route && <>
            {showExit ? <div className="sp-exit" role="group" aria-label="Uçuş seçenekleri">
              <b>{paused ? 'Uçuş molada.' : 'Uçuş devam ediyor.'}</b>
              <button type="button" className="sp-secondary" onClick={onClose}>Arka planda bırak</button>
              <button type="button" className="sp-ghost sp-danger" onClick={() => { if (flight) finishAuxiliary('random-flight', flight, Date.now(), true, onRecord); onClose(); }}>Uçuşu bitir ve süreyi kaydet</button>
            <button type="button" className="sp-ghost" onClick={() => { if (flight) discardAuxiliary('random-flight', flight); onClose(); }}>Kaydetmeden çık</button>
              <button type="button" className="sp-ghost" onClick={() => setShowExit(false)}>Vazgeç</button>
            </div> : null}
          </>}
          {phase === 'landed' && <>
            <p><Check size={16} className="inline" /> {readableDuration(route?.minutes ?? 0)} odaklanmayı tamamladın.</p>
            <button type="button" className="sp-primary" onClick={() => { setRoute(null); setFlight(null); setPartner(undefined); setBoarded(false); setPhase('setup'); }}>Yeni uçuş <ArrowRight size={17} /></button>
          </>}
          {error && <p role="alert">{error}</p>}
          {airportTotal && !isFlying && phase !== 'landed' && <div className="rf-data">{num.format(airportTotal)} havalimanı · OurAirports</div>}
        </section>
      </div>
    </dialog>, document.body,
  );
}
