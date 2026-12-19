import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Check, ChevronRight, CircleHelp, Clock3, Globe2, Pause, Play, RotateCcw, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { PartnerGlobe, warmGlobeImage } from './PartnerGlobe';
import {
  createWorldPartner, remainingMs,
  CITY_HISTORY_KEY, COUNTRY_HISTORY_KEY, NAME_HISTORY_KEY,
  validMinutes, type Partner,
} from './studyPartnerModel';
import { PARTNER_SCAN_MS } from './flightMotion';
import { loadCities, readRecent, rememberRecent } from './worldCatalog';
import type { FocusSession } from '../../types';
import { isAuxiliaryStorageKey, discardAuxiliary, beginAuxiliary, finishAuxiliary, newAuxiliary, readAuxiliary, toggleAuxiliary } from '../../utils/auxiliaryFocus';
import './studyPartner.css';

type Stage = 'setup' | 'searching' | 'matched' | 'session' | 'done';
const presets = [15, 25, 45, 60, 90];
const infoKey = 'nevo-study-partner-intro-v1';
export default function StudyPartnerDialog({ onClose, owner, canStart, onRecord }: {
  onClose: () => void; owner: string; canStart: () => boolean; onRecord: (session: FocusSession) => void;
}) {
  const [session, setSession] = useState(() => readAuxiliary('partner', owner));
  const [matchRun, setMatchRun] = useState(0);
  const [stage, setStage] = useState<Stage>(() => session ? 'session' : 'setup');
  const [minutes, setMinutes] = useState(String(session?.minutes ?? 25));
  const [goal, setGoal] = useState(session?.goal ?? '');
  const [partner, setPartner] = useState<Partner | null>(session?.partner ?? null);
  const [now, setNow] = useState(Date.now);
  const [showInfo, setShowInfo] = useState(() => {
    try { return localStorage.getItem(infoKey) !== 'seen'; } catch { return true; }
  });
  const [confirmExit, setConfirmExit] = useState(false);
  const [reflection, setReflection] = useState<'done' | 'continue' | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stageFocus = useRef<HTMLElement>(null);
  const [visualReady, setVisualReady] = useState(false);
  const mounted = useRef(true);
  const inFlight = useRef(false);
  const [loadingCities, setLoadingCities] = useState(false);
  const [matchError, setMatchError] = useState(false);
  const [focusBusy, setFocusBusy] = useState(false);
  const valid = validMinutes(Number(minutes));
  const remaining = session ? Math.ceil(remainingMs(session, now) / 1000) : 0;
  const progress = session ? Math.max(0, Math.min(1, 1 - remaining / (session.minutes * 60))) : 0;
  const paused = stage === 'session' && session?.deadline === null;
  const globeVisible = (stage === 'searching' || stage === 'matched') && partner;
  const clock = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const prior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const originalOverflow = document.body.style.overflow;
    mounted.current = true;
    warmGlobeImage();
    node.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      mounted.current = false;
      node.close();
      document.body.style.overflow = originalOverflow;
      prior?.focus();

    };
  }, []);
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
    stageFocus.current?.focus({ preventScroll: true });
  }, [stage]);
  useEffect(() => {
    if (stage !== 'session' || !session) return;
    function update() {
      const current = Date.now();
      setNow(current);
      if (session && remainingMs(session, current) <= 0) {
        finishAuxiliary('partner', session, current, false, onRecord);
        setConfirmExit(false);
        setStage('done');
      }
    }
    update();
    if (session.deadline === null) return;
    const id = window.setInterval(update, 1000);
    const deadline = window.setTimeout(update, Math.max(0, session.deadline - Date.now()));
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(deadline);
      document.removeEventListener('visibilitychange', update);
    };
  }, [stage, session, onRecord]);

  useEffect(() => {
    if (stage !== 'searching' || !visualReady) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timeout = window.setTimeout(() => setStage('matched'), reduced ? 360 : PARTNER_SCAN_MS);
    return () => window.clearTimeout(timeout);
  }, [stage, visualReady, matchRun]);

  async function beginMatch() {
    if (!valid || inFlight.current) return;
    inFlight.current = true;
    setLoadingCities(true);
    setMatchError(false);
    try {
      const cities = await loadCities();
      if (!mounted.current) return;
      const next = createWorldPartner(cities, readRecent(CITY_HISTORY_KEY), readRecent(COUNTRY_HISTORY_KEY), readRecent(NAME_HISTORY_KEY));
      rememberRecent(CITY_HISTORY_KEY, [next.cityId!], 240);
      rememberRecent(COUNTRY_HISTORY_KEY, [next.countryCode!], 18);
      rememberRecent(NAME_HISTORY_KEY, [next.name], 14);
      setShowInfo(false);
      try { localStorage.setItem(infoKey, 'seen'); } catch {}
      if (stage === 'setup') setVisualReady(false);
      setPartner(next);
      setMatchRun((round) => round + 1);
      setStage('searching');


    } catch {
      if (mounted.current) setMatchError(true);
    } finally {
      inFlight.current = false;
      if (mounted.current) setLoadingCities(false);
    }
  }
  function start() {
    if (!partner || !valid) return;
    const current = Date.now();
    const next = newAuxiliary({ partner, goal: goal.trim(), minutes: Number(minutes), pausedMs: null,
      deadline: current + Number(minutes) * 60_000 }, 'partner', owner, current);
    if (!canStart() || !beginAuxiliary('partner', next, current)) { setFocusBusy(true); return; }
    setFocusBusy(false);
    setNow(current);
    setSession(next);
    setReflection(null);
    setStage('session');
  }
  function requestClose() {
    if (stage === 'session') { setConfirmExit(true); return; }
    onClose();
  }
  function refreshPartner() {
    const latest = readAuxiliary('partner', owner);
    if (latest) setSession(latest);
    else if (session && session.deadline !== null && remainingMs(session, Date.now()) === 0) setStage('done');
    else onClose();
  }
  useEffect(() => {
    if (stage !== 'session' || !session) return;
    const storage = (e: StorageEvent) => { if (isAuxiliaryStorageKey(e.key)) refreshPartner(); };
    window.addEventListener('storage', storage);
    return () => window.removeEventListener('storage', storage);
  }, [stage, session, owner, onClose]);
  function togglePause() {
    if (!session) return;
    const current = Date.now();
    const next = toggleAuxiliary('partner', session, current);
    if (next) { setNow(current); setSession(next); }
    else refreshPartner();
  }
  function restart(samePerson: boolean) {
    setSession(null);
    setReflection(null);
    if (samePerson && partner) { setStage('matched'); return; }
    setPartner(null);
    setStage('setup');
  }

  return createPortal(
    <dialog ref={dialog} className="sp-dialog" aria-labelledby="sp-title"
      onCancel={(event) => { event.preventDefault(); requestClose(); }}>
      <div className="sp-shell" ref={scroller}>
        <header className="sp-header">
          <div className="sp-brand"><Globe2 size={17} /> <span>NEVOFOCUS</span> <span className="sp-header-divider" /> <span>ORTAK MASA</span></div>
          <button type="button" className="sp-icon" aria-label="Sanal partnerler hakkında" onClick={() => setShowInfo(!showInfo)}><CircleHelp size={19} /></button>
          <button type="button" className="sp-icon" aria-label="Kapat" onClick={requestClose}><X size={21} /></button>
        </header>
        {showInfo && <aside className="sp-info">Buradaki çalışma partnerleri sanal karakterlerdir. Bir kullanıcıyla bağlantı kurulmaz.</aside>}
        {stage === 'setup' && <form className="sp-content sp-setup" onSubmit={(event) => { event.preventDefault(); beginMatch(); }}>
          <div className="sp-eyebrow"><span /> AYNI ANDA, FARKLI YERLERDE</div>
          <h2 id="sp-title" ref={stageFocus as React.Ref<HTMLHeadingElement>} tabIndex={-1}>Rastgele biriyle çalış</h2>
          <p>Süreni seç. Dünyanın başka bir köşesinden bir partnerle sessizce odaklan.</p>
          <fieldset className="sp-fieldset">
            <legend><Clock3 size={16} /> Ne kadar çalışacaksın?</legend>
            <div className="sp-presets">
              {presets.map((preset) => <button type="button" key={preset} aria-pressed={minutes === String(preset)}
                onClick={() => setMinutes(String(preset))}>{preset} <small>dk</small></button>)}
            </div>
            <label className="sp-label sp-custom">Özel süre <span><input type="number" min="1" max="180" step="1" required value={minutes}
              onChange={(event) => setMinutes(event.target.value)} /> dk</span></label>
          </fieldset>
          <label className="sp-label sp-goal"><span><BookOpen size={16} /> Bu seansın hedefi <small>İsteğe bağlı</small></span>
            <input value={goal} maxLength={100} onChange={(event) => setGoal(event.target.value)} placeholder="Örn. 20 paragraf sorusu" />
          </label>
          {matchError && <p role="alert">Şehir kataloğu yüklenemedi. Yeniden deneyebilirsin.</p>}
          <button className="sp-primary" disabled={!valid || loadingCities}>{loadingCities ? 'Şehirler yükleniyor…' : 'Partner bul'} <ArrowRight size={18} /></button>
        </form>}
        {globeVisible && <div className="sp-search" data-phase={stage}>
          <div className="sp-stars" aria-hidden="true" />
          <PartnerGlobe onVisualReady={() => setVisualReady(true)} scanKey={matchRun} lat={partner.lat} lon={partner.lon} reveal={stage === 'matched'} />
          <div className="sp-search-bottom sp-content">
            <div className="sp-eyebrow"><span /> {stage === 'searching' ? 'DÜNYAYA BAKILIYOR' : 'EŞLEŞME HAZIR'}</div>
            <h2 id="sp-title" ref={stageFocus as React.Ref<HTMLHeadingElement>} tabIndex={-1} aria-live="polite">
              {stage === 'searching' ? 'Çalışma partnerin seçiliyor…' : partner.name}
            </h2>
            {stage === 'matched' ? <>
              <p>{partner.city}, {partner.country} <span className="sp-middle">·</span> {minutes} dakikalık ortak seans</p>
              <button className="sp-primary" onClick={start}><Play size={17} fill="currentColor" /> Birlikte başla</button>
              {matchError && <p role="alert">Şehir kataloğu yüklenemedi.</p>}
              {focusBusy && <p role="alert">Önce açık olan odak seansını bitir.</p>}
              <button className="sp-ghost" disabled={loadingCities} onClick={() => void beginMatch()}>{loadingCities ? 'Şehirler yükleniyor…' : 'Başka partner seç'} <ChevronRight size={15} /></button>
            </> : <><p>{minutes} dakikalık seans hazırlanıyor.</p>
              <div className="sp-scan-track" aria-hidden="true">{visualReady && <span style={{ '--scan-duration': `${PARTNER_SCAN_MS}ms` } as React.CSSProperties} />}</div>
            </>}
          </div>
        </div>}
        {stage === 'session' && partner && <section className="sp-content sp-room">
          <div className="sp-eyebrow"><span /> {paused ? 'MOLA' : 'DERİN ODAK'}</div>
          <h2 id="sp-title" ref={stageFocus as React.Ref<HTMLHeadingElement>} tabIndex={-1}>Ortak masa</h2>
          {session?.goal && <p className="sp-room-goal">{session.goal}</p>}
          <div className="sp-desk-row" data-paused={paused}>
            <div className="sp-desk"><div className="sp-lamp"><BookOpen size={20} /></div><b>Sen</b><small>{paused ? 'Molada' : 'Odakta'}</small></div>
            <div className="sp-desk" style={{ '--sp-accent': partner.color } as React.CSSProperties}>
              <div className="sp-lamp"><span>{partner.initials}</span><i aria-hidden="true" /></div>
              <b>{partner.name}</b><small>{partner.city} · {paused ? 'Molada' : 'Odakta'}</small>
            </div>
          </div>
          <div className="sp-clock" role="timer" aria-label="Kalan süre">{clock}</div>
          <div className="sp-progress" role="progressbar" aria-label="Seans ilerlemesi" aria-valuenow={Math.round(progress * 100)}>
            <span style={{ transform: `scaleX(${progress})` }} />
          </div>
          {confirmExit ? <div className="sp-exit" role="group" aria-label="Seans seçenekleri">
            <b>{paused ? 'Seans molada.' : 'Seans devam ediyor.'}</b>
            <p>Arka planda bırakabilir veya şimdi bitirebilirsin.</p>
            <button className="sp-secondary" onClick={onClose}>Arka planda bırak</button>
            <button className="sp-ghost sp-danger" onClick={() => { if (session) finishAuxiliary('partner', session, Date.now(), true, onRecord); onClose(); }}>Seansı bitir ve süreyi kaydet</button>
            <button type="button" className="sp-ghost" onClick={() => { if (session) discardAuxiliary('partner', session); onClose(); }}>Kaydetmeden çık</button>
            <button className="sp-ghost" onClick={() => setConfirmExit(false)}>Vazgeç</button>
          </div> : <button className="sp-secondary" onClick={togglePause}>
            {paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Devam et' : 'Mola ver'}
          </button>}
        </section>}
        {stage === 'done' && partner && <section className="sp-content sp-room">
          <div className="sp-result-icon"><Check size={28} /></div>
          <div className="sp-eyebrow"><span /> {minutes} DAKİKA TAMAMLANDI</div>
          <h2 id="sp-title" ref={stageFocus as React.Ref<HTMLHeadingElement>} tabIndex={-1}>Güzel seanstı.</h2>
          <p>{partner.name}: “Benim seansım bitti. Sen hedefini bitirebildin mi?”</p>
          {!reflection ? <div className="sp-reflect">
            <button className="sp-secondary" onClick={() => setReflection('done')}>Evet, bitirdim</button>
            <button className="sp-secondary" onClick={() => setReflection('continue')}>Biraz daha var</button>
          </div> : <p aria-live="polite">{reflection === 'done' ? 'Hedef tamam. Şimdi kısa bir molayı hak ettin.' : 'Bugünkü ilerleme sayılır. Kaldığın yerden devam edebilirsin.'}</p>}
          <button className="sp-primary" onClick={() => restart(true)}><RotateCcw size={16} /> Yine birlikte çalış</button>
          <button className="sp-ghost" onClick={() => restart(false)}>Yeni partner bul <ChevronRight size={15} /></button>
        </section>}
      </div>
    </dialog>, document.body,
  );
}
