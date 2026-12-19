import React, { lazy, Suspense, useState, useMemo } from 'react';
import {
  Play,
  Clock,
  Plus,
  Ticket,
  Trees,
  Mountain,
  Plane,
  Waves,
  Sparkles,
  Tent,
  CheckCircle2,
  CheckSquare,
  Timer,
  Hourglass,
  Calendar,
  Globe2,
  ArrowRight
} from 'lucide-react';
import { FocusModeType, FocusSession, SubjectItem, FocusTask, FlightAirport, UserProfile, SERBEST_CALISMA_SUBJECT } from '../types';
import { ALL_AIRPORTS, TURKEY_AIRPORTS, WORLD_AIRPORTS } from '../utils/airports';
import { WorldMap2DFlight } from './visuals/WorldMap2DFlight';
import { ActiveClimbCanvas } from './visuals/ActiveClimbCanvas';
import { ActiveDiveCanvas } from './visuals/ActiveDiveCanvas';
import { ActiveForestCanvas } from './visuals/ActiveForestCanvas';
import { BoardingPassCard } from './flight/BoardingPassCard';
import { soundEngine } from '../utils/audio';
import { WeeklyFocusCard } from './WeeklyFocusCard';
import type { AuxiliaryKind } from '../utils/focusSessionRecord';

const StudyPartnerDialog = lazy(() => import('./study-partner/StudyPartnerDialog'));
const RandomFlightDialog = lazy(() => import('./study-partner/RandomFlightDialog'));

interface DedicatedModeScreenProps {
  mode: FocusModeType;
  sessions: FocusSession[];
  onOpenStats: () => void;
  subjects: SubjectItem[];
  selectedSubject: SubjectItem;
  onSelectSubject: (s: SubjectItem) => void;
  durationMinutes: number;
  onChangeDuration: (m: number) => void;
  tasks: FocusTask[];
  selectedTask: FocusTask | null;
  onSelectTask: (t: FocusTask | null) => void;
  originAirport: FlightAirport;
  destAirport: FlightAirport;
  onChangeAirports: (orig: FlightAirport, dest: FlightAirport) => void;
  profile: UserProfile;
  timerType: 'countdown' | 'stopwatch';
  onChangeTimerType: (type: 'countdown' | 'stopwatch') => void;
  onAddNewTask?: (task: Omit<FocusTask, 'id' | 'createdAt'>) => void;
  onStartActiveSession: () => void;
  regularFocusBusy: boolean;
  auxiliaryOwner: string | null;
  auxiliaryActive: AuxiliaryKind[];
  onRecordFocus: (session: FocusSession) => void;
  canStartAuxiliary: () => boolean;
  selectedTreeSpecies?: string;
  onSelectTreeSpecies?: (species: string) => void;
}

export const DedicatedModeScreen: React.FC<DedicatedModeScreenProps> = ({
  mode,
  sessions, onOpenStats,
  subjects,
  selectedSubject,
  onSelectSubject,
  durationMinutes,
  onChangeDuration,
  tasks,
  selectedTask,
  onSelectTask,
  originAirport,
  destAirport,
  onChangeAirports,
  profile,
  timerType,
  onChangeTimerType,
  onAddNewTask,
  onStartActiveSession, regularFocusBusy, auxiliaryOwner, auxiliaryActive, onRecordFocus, canStartAuxiliary,
  selectedTreeSpecies: propSelectedTreeSpecies,
  onSelectTreeSpecies,
}) => {
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [randomFlightOpen, setRandomFlightOpen] = useState(false);
  const busy = regularFocusBusy || auxiliaryActive.length > 0;
  const auxUnavailable = (kind: AuxiliaryKind) =>
    !auxiliaryOwner || regularFocusBusy || (auxiliaryActive.length > 0 && !auxiliaryActive.includes(kind));
  const [selectedPeak, setSelectedPeak] = useState('Kaçkar Zirvesi (3,937m)');
  const [localTreeSpecies, setLocalTreeSpecies] = useState('Meşe Ağacı');
  const selectedTreeSpecies = propSelectedTreeSpecies || localTreeSpecies;
  const setSelectedTreeSpecies = (sp: string) => {
    setLocalTreeSpecies(sp);
    if (onSelectTreeSpecies) onSelectTreeSpecies(sp);
  };

  const peaks = [
    { name: 'Kaçkar Zirvesi (3,937m)', diff: 'Orta', region: 'Rize / Karadeniz' },
    { name: 'Ağrı Dağı Zirvesi (5,137m)', diff: 'Zorlu', region: 'Doğu Anadolu' },
    { name: 'Erciyes Dağı (3,917m)', diff: 'Orta', region: 'Kayseri / İç Anadolu' },
    { name: 'Everest Zirvesi (8,848m)', diff: 'Ekstrem', region: 'Himalayalar' },
  ];

  const treeSpeciesList = [
    { name: 'Meşe Ağacı', color: '#10b981', desc: 'Geniş gövdeli ve zümrüt yapraklı ulu meşe' },
    { name: 'Çam Ağacı', color: '#059669', desc: 'Piramit katmanlı iğne yapraklı dağ çamı' },
    { name: 'Kiraz Çiçeği (Sakura)', color: '#f472b6', desc: 'Zarif kıvrımlı pembe bahar çiçekleri' },
    { name: 'Dev Sekoya', color: '#b45309', desc: 'Kızıl kabuklu devasa asırlık sekoya' },
  ];

  const handleStart = () => {
    if (busy) return;
    soundEngine.playClick();
    if (!selectedTask) {
      onSelectSubject(SERBEST_CALISMA_SUBJECT);
    } else {
      const sub = subjects.find((s) => s.name === selectedTask.subjectName);
      if (sub) {
        onSelectSubject(sub);
      } else if (!selectedSubject) {
        onSelectSubject(SERBEST_CALISMA_SUBJECT);
      }
    }
    onStartActiveSession();
  };

  // Sadece o gün eklenen / o güne ait görevler (Kullanıcı Talebi: odaklanılacak görev seçmede sadece o gün eklenen görevler çıkacak)
  const todayStr = useMemo(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }, []);

  const todayTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (t.dateString) return t.dateString === todayStr;
      if (t.createdAt) {
        const td = new Date(t.createdAt);
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${td.getFullYear()}-${pad(td.getMonth() + 1)}-${pad(td.getDate())}` === todayStr;
      }
      return false;
    });
  }, [tasks, todayStr]);

  // Reusable unified control bar (Görev Seçimi + Sayaç Tipi + Başlat)
  const renderUnifiedTaskTimerBar = (actionText: string, accentGradient: string) => {
    return (
      <div className="rounded-[28px] border border-white/[0.08] bg-[#080808] p-5 sm:p-7 lg:p-8 shadow-[0_20px_70px_rgba(0,0,0,0.45)] space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          {/* 1. GÖREV SEÇİMİ (Sadece Bugünün Görevleri) */}
          <div className="md:col-span-7 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 text-[#ff5500]" />
                <span>Odaklanılacak Görev (Bugün Eklenenler)</span>
              </label>
              {todayTasks.length === 0 && (
                <span className="text-[11px] text-neutral-500">
                  Bugün eklenmiş görev yok
                </span>
              )}
            </div>

            {/* Task Selector Dropdown */}
            <div className="relative">
              <select
                value={selectedTask?.id || ''}
                onChange={(e) => {
                  const t = todayTasks.find((item: FocusTask) => item.id === e.target.value) || null;
                  onSelectTask(t);
                  if (t) {
                    onChangeDuration(t.plannedMinutes);
                    const sub = subjects.find((s) => s.name === t.subjectName) || {
                      id: `sub-${t.subjectName}`,
                      name: t.subjectName,
                      color: t.subjectColor || '#10b981',
                    };
                    onSelectSubject(sub);
                  } else {
                    onSelectSubject(SERBEST_CALISMA_SUBJECT);
                  }
                }}
                className="w-full px-4 py-3 rounded-2xl bg-neutral-900 border border-neutral-700/80 hover:border-neutral-600 text-xs sm:text-sm font-bold text-white focus:outline-none focus:border-[#ff5500] transition-colors cursor-pointer"
              >
                <option value="">Bağımsız / Görevsiz Serbest Çalışma</option>
                {todayTasks.map((t: FocusTask) => (
                  <option key={t.id} value={t.id}>
                    {t.title} · {t.plannedMinutes} dk ({t.subjectName})
                  </option>
                ))}
              </select>
            </div>

            {/* Selected Task Details Pill */}
            {selectedTask ? (
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: selectedTask.subjectColor }}
                />
                <span className="text-xs font-semibold text-neutral-300">{selectedTask.subjectName}</span>
                <span className="text-neutral-500 text-xs">·</span>
                <span className="text-xs font-mono font-bold text-white">
                  {timerType === 'countdown' ? `${selectedTask.plannedMinutes} dk Süreli` : 'Kronometre ile Serbest Süre'}
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-neutral-400 pt-0.5">
                Görevler sekmesinden oluşturduğun hedefleri seçebilir veya bağımsız serbest seans başlatabilirsin.
              </p>
            )}
          </div>

          {/* 2. SAYAÇ TİPİ (Geri Sayım vs Kronometre) */}
          <div className="md:col-span-5 space-y-1.5">
            <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
              <Timer className="w-4 h-4 text-sky-400" />
              <span>Sayaç Tipi</span>
            </label>

            <div className="grid grid-cols-2 p-1 rounded-2xl bg-[#111111] border border-white/[0.07]">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onChangeTimerType('countdown');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  timerType === 'countdown'
                    ? 'bg-[#ff5500] text-white shadow-md'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Hourglass className="w-3.5 h-3.5" />
                <span>Geri Sayım</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onChangeTimerType('stopwatch');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  timerType === 'stopwatch'
                    ? 'bg-sky-500 text-black shadow-md'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Kronometre</span>
              </button>
            </div>
            <span className="text-[10px] text-neutral-400 block text-right">
              {timerType === 'countdown' ? 'Süreden geriye doğru sayar' : '00:00\'dan yukarı sayar'}
            </span>
          </div>
        </div>

        {/* Geri Sayım Seçilince Süre Seçme Çıkacak (Kullanıcı Talebi) */}
        {timerType === 'countdown' && (
          <div className="pt-3 border-t border-neutral-800/80 space-y-2 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
                <Hourglass className="w-3.5 h-3.5 text-[#ff5500]" />
                <span>Odaklanma Süresi</span>
              </label>
              <span className="text-xs font-mono font-bold text-[#ff5500]">
                Seçilen: {durationMinutes} Dakika
              </span>
            </div>

            {/* Hazır Süre Butonları */}
            <div className="flex items-center gap-2 flex-wrap">
              {[15, 25, 30, 45, 60, 90, 120].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onChangeDuration(mins);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                    durationMinutes === mins
                      ? 'bg-[#ff5500] text-white shadow-md shadow-[#ff5500]/30 ring-1 ring-white/30 scale-105'
                      : 'bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                  }`}
                >
                  {mins} dk
                </button>
              ))}

              {/* Özel Dakika Girişi */}
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-neutral-900 border border-neutral-800 ml-auto">
                <span className="text-[11px] text-neutral-500 font-mono">Özel:</span>
                <input
                  type="number"
                  min="1"
                  max="360"
                  value={durationMinutes}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val) && val > 0 && val <= 360) {
                      onChangeDuration(val);
                    }
                  }}
                  className="w-12 text-center text-xs font-mono font-bold text-white bg-transparent focus:outline-none"
                />
                <span className="text-[11px] text-neutral-400 font-mono">dk</span>
              </div>
            </div>
          </div>
        )}

        {/* 3. BAŞLAT (Start Session Action Button) */}
        <div className="pt-2 text-center">
          <button
            type="button" onClick={handleStart} disabled={busy}
            className={`w-full sm:w-auto px-12 py-4 rounded-full ${accentGradient} hover:brightness-110 text-white font-black text-base sm:text-lg shadow-xl hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer inline-flex items-center justify-center gap-3 disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <Play className="w-5 h-5 fill-current" />
            <span>{actionText}</span>
          </button>
          {busy && <p className="mt-2 text-xs text-neutral-400">Yeni seans için önce açık odak seansını bitir.</p>}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-7 lg:px-10 py-6 sm:py-8 lg:py-10 animate-in fade-in duration-300">
      {/* Focus page has no mode picker. All alternatives are managed in Settings > Modlar. */}
      {mode !== 'clock' && (
        <div className="flex items-center justify-between gap-3 pb-5 border-b border-neutral-800/80 mb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-neutral-400">Odaklanma Alanı</p>
          <span className="rounded-full border border-white/10 bg-neutral-900 px-3 py-1 text-[11px] font-medium text-neutral-300">
            {mode === 'forest' ? 'Orman' : mode === 'climb' ? 'Tırmanış' : mode === 'flight' ? 'Uçuş' : 'Dalış'}
          </span>
        </div>
      )}

      {mode !== 'clock' && auxiliaryActive.length > 0 && !regularFocusBusy && (
        <div className="mb-5 rounded-2xl border border-sky-300/20 bg-slate-900 p-3 text-sm text-sky-100">
          {auxiliaryActive.includes('partner') && <button type="button" onClick={() => setPartnerOpen(true)} className="block p-2 font-semibold">Ortak Masa’ya dön</button>}
          {auxiliaryActive.includes('random-flight') && <button type="button" onClick={() => setRandomFlightOpen(true)} className="block p-2 font-semibold">Rastgele Uçuş’a dön</button>}
        </div>
      )}

      {/* 1. FOCUS FLIGHT: 2D WORLD MAP & AIRLINE BOARDING PASS */}
      {mode === 'flight' && (
        <div className="space-y-6">
          <div className="text-center max-w-2xl mx-auto mb-2">
            <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">Focus Flight Terminali</h1>
            <p className="text-xs sm:text-sm text-neutral-400 mt-1">
              Yüksek kaliteli 2D dünya haritası üzerinde ülkeler, kesikli uçuş rotası ve kalkış-varış havalimanları.
            </p>
          </div>

          {/* 2D World Map & Airport Selectors */}
          <div className="rounded-3xl border border-sky-900/60 bg-gradient-to-b from-[#0a1829] to-[#040912] p-5 sm:p-7 shadow-2xl">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* 2D International Flight Radar Map */}
              <div className="lg:col-span-7 w-full aspect-video rounded-2xl overflow-hidden bg-black/80 border border-sky-900/50 shadow-2xl">
                <WorldMap2DFlight
                  origin={originAirport}
                  destination={destAirport}
                  progress={0.15}
                  onSelectAirports={(orig, dest) => onChangeAirports(orig, dest)}
                />
              </div>

              {/* Airport Selection Controls */}
              <div className="lg:col-span-5 space-y-4">
                <div className="p-4 rounded-2xl bg-sky-950/30 border border-sky-900/40">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-sky-400 uppercase tracking-wider">Uçuş Güzergahı</span>
                    <span className="text-[11px] text-neutral-400">{ALL_AIRPORTS.length} Havalimanı Mevcut</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Departure Airport */}
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-400 mb-1">Kalkış Havalimanı</label>
                      <select
                        value={originAirport.code}
                        onChange={(e) => {
                          const f = ALL_AIRPORTS.find((a) => a.code === e.target.value);
                          if (f) onChangeAirports(f, destAirport);
                        }}
                        className="w-full px-3 py-2 text-xs font-bold rounded-xl bg-neutral-900 border border-neutral-700 text-white focus:outline-none focus:border-sky-400"
                      >
                        <optgroup label="🇹🇷 Türkiye Havalimanları">
                          {TURKEY_AIRPORTS.map((a) => (
                            <option key={a.code} value={a.code} disabled={a.code === destAirport.code}>
                              {a.city} - {a.name} ({a.code})
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="🌍 Dünya Havalimanları">
                          {WORLD_AIRPORTS.map((a) => (
                            <option key={a.code} value={a.code} disabled={a.code === destAirport.code}>
                              {a.city} - {a.name} ({a.code})
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    {/* Destination Airport */}
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-400 mb-1">Varış Havalimanı</label>
                      <select
                        value={destAirport.code}
                        onChange={(e) => {
                          const f = ALL_AIRPORTS.find((a) => a.code === e.target.value);
                          if (f) onChangeAirports(originAirport, f);
                        }}
                        className="w-full px-3 py-2 text-xs font-bold rounded-xl bg-neutral-900 border border-neutral-700 text-white focus:outline-none focus:border-sky-400"
                      >
                        <optgroup label="🇹🇷 Türkiye Havalimanları">
                          {TURKEY_AIRPORTS.map((a) => (
                            <option key={a.code} value={a.code} disabled={a.code === originAirport.code}>
                              {a.city} - {a.name} ({a.code})
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="🌍 Dünya Havalimanları">
                          {WORLD_AIRPORTS.map((a) => (
                            <option key={a.code} value={a.code} disabled={a.code === originAirport.code}>
                              {a.city} - {a.name} ({a.code})
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Airline Boarding Pass Preview */}
                <BoardingPassCard
                  passengerName={profile.name?.trim().split(' ')[0] || profile.name}
                  origin={originAirport}
                  destination={destAirport}
                  durationMinutes={durationMinutes}
                  flightCode="FK 0575"
                  seat="55L"
                  gate="22"
                  selectedTask={selectedTask}
                />
              </div>
            </div>
          </div>

          {/* Unified Controls: Task Selection + Countdown/Stopwatch + Launch */}
          {renderUnifiedTaskTimerBar(
            `${originAirport.code} ✈ ${destAirport.code} Uçuşunu Başlat`,
            'bg-gradient-to-r from-sky-500 to-blue-600 shadow-sky-500/30'
          )}
        </div>
      )}

      {/* 2. CLIMB: MOUNTAIN PEAK ASCENT */}
      {mode === 'climb' && (
        <div className="space-y-6 max-w-4xl mx-auto">
          <div className="text-center max-w-2xl mx-auto">
            <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">Climb Focus Dağcılık Üssü</h1>
            <p className="text-xs sm:text-sm text-neutral-400 mt-1">
              Zirve rotanı seç, dilediğinde gece kamp ateşi molası ver ve tepeye zafer bayrağını dik.
            </p>
          </div>

          {/* Live Flowing Climb Preview Canvas */}
          <div className="w-full h-56 sm:h-64 rounded-3xl overflow-hidden border border-orange-900/40 relative shadow-2xl bg-black">
            <ActiveClimbCanvas progress={0.35} isPaused={false} isCampActive={false} elapsedSeconds={120} breakSeconds={0} />
            <div className="absolute top-3 right-3 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-orange-500/30 text-[11px] font-mono text-orange-400 flex items-center gap-1.5 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
              <span>Canlı Rota Akışı</span>
            </div>
          </div>

          {/* Peak selection grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {peaks.map((p) => {
              const isSel = selectedPeak === p.name;
              return (
                <button
                  key={p.name}
                  onClick={() => setSelectedPeak(p.name)}
                  className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                    isSel
                      ? 'border-orange-500 bg-orange-950/30 text-white shadow-lg shadow-orange-950/40 ring-1 ring-orange-500/50'
                      : 'border-neutral-800 bg-neutral-900/60 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-base font-bold">{p.name}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
                      {p.diff}
                    </span>
                  </div>
                  <span className="text-xs text-neutral-500">{p.region}</span>
                </button>
              );
            })}
          </div>

          {/* Unified Controls: Task Selection + Countdown/Stopwatch + Launch */}
          {renderUnifiedTaskTimerBar(
            `${selectedPeak.split(' ')[0]} Tırmanışını Başlat`,
            'bg-gradient-to-r from-orange-600 to-amber-600 shadow-orange-600/30'
          )}
        </div>
      )}

      {/* 3. DIVE: FISHERMAN ESCAPE & FISH CITY */}
      {mode === 'dive' && (
        <div className="space-y-6 max-w-4xl mx-auto">
          <div className="text-center max-w-2xl mx-auto">
            <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">Deep Dive Okyanus İstasyonu</h1>
            <p className="text-xs sm:text-sm text-neutral-400 mt-1">
              Balıkçı teknesinden atlayıp kaçan altın balığın derinlerdeki ışıltılı Balık Şehri'ne yolculuğu.
            </p>
          </div>

          {/* Live Flowing Dive Preview Canvas */}
          <div className="w-full h-56 sm:h-64 rounded-3xl overflow-hidden border border-teal-900/40 relative shadow-2xl bg-black">
            <ActiveDiveCanvas progress={0.0} isPaused={false} elapsedSeconds={0} />
            <div className="absolute top-3 right-3 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-teal-500/30 text-[11px] font-mono text-teal-400 flex items-center gap-1.5 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-teal-400 animate-ping" />
              <span>Canlı Dalış & Atlama Önizlemesi</span>
            </div>
          </div>

          {/* Mission Story Info */}
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-b from-teal-950/40 to-neutral-900 border border-teal-800/40 flex items-center gap-4">
            <span className="text-3xl">🐟</span>
            <p className="text-xs text-neutral-300 leading-relaxed">
              Başlat butonuna bastığında balık <strong>tekneden suya atlayarak</strong> dalışa başlayacak ve süren bittiğinde 1,000m dipteki <strong>Balık Şehri Sarayı'na</strong> varacaktır.
            </p>
          </div>

          {/* Unified Controls: Task Selection + Countdown/Stopwatch + Launch */}
          {renderUnifiedTaskTimerBar(
            'Dalışı Başlat & Balık Şehrine Kaç',
            'bg-gradient-to-r from-teal-500 to-cyan-500 text-black shadow-teal-500/30'
          )}
        </div>
      )}

      {/* 4. FOREST: SEED TO ANCIENT TREE */}
      {mode === 'forest' && (
        <div className="space-y-6 max-w-4xl mx-auto">
          <div className="pb-2 border-b border-emerald-950/60">
            <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">Forest Kadim Orman Alanı</h1>
            <p className="text-xs sm:text-sm text-neutral-400 mt-1">
              Toprağa altın bir tohum ek, odaklandıkça dallanıp çiçek açsın ve kalıcı Sanal Ormanına eklensin.
            </p>
          </div>

          {/* Live Flowing Forest Tree Canvas (Forest Focus Style) */}
          <div className="w-full h-64 sm:h-72 rounded-3xl overflow-hidden border border-emerald-900/40 relative shadow-2xl bg-black">
            <ActiveForestCanvas progress={0.65} isPaused={false} elapsedSeconds={120} treeSpecies={selectedTreeSpecies} />
            <div className="absolute top-3 right-3 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-emerald-500/30 text-[11px] font-mono text-emerald-400 flex items-center gap-1.5 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>{selectedTreeSpecies} Önizlemesi</span>
            </div>
          </div>

          {/* Tree species cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {treeSpeciesList.map((tr) => {
              const isSel = selectedTreeSpecies === tr.name;
              return (
                <button
                  key={tr.name}
                  onClick={() => setSelectedTreeSpecies(tr.name)}
                  className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                    isSel
                      ? 'border-emerald-500 bg-emerald-950/30 text-white shadow-lg shadow-emerald-950/40 ring-1 ring-emerald-500/50'
                      : 'border-neutral-800 bg-neutral-900/60 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: tr.color }} />
                    <span className="text-base font-bold">{tr.name}</span>
                  </div>
                  <span className="text-xs text-neutral-500">{tr.desc}</span>
                </button>
              );
            })}
          </div>

          {/* Unified Controls: Task Selection + Countdown/Stopwatch + Launch */}
          {renderUnifiedTaskTimerBar(
            `Tohumu Ek & ${selectedTreeSpecies.split(' ')[0]} Büyüt`,
            'bg-gradient-to-r from-emerald-500 to-teal-600 shadow-emerald-500/30'
          )}
        </div>
      )}

      {/* Focus is a calm single-purpose digital clock; no mode marketplace. */}
      {mode === 'clock' && (
        <div className="mx-auto max-w-5xl space-y-5 sm:space-y-7">
          <header className="text-center pt-2 sm:pt-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#ff5500]/20 bg-[#ff5500]/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#ff956c]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#ff5500]" aria-hidden="true" />
              NevoFocus · Odaklanma Alanı
            </span>
            <h1 className="mt-4 text-3xl sm:text-5xl font-black text-white tracking-[-0.05em] leading-tight">
              Odaklan<span className="text-[#ff5500]">.</span>
            </h1>
            <p className="mx-auto mt-2 max-w-md text-xs sm:text-sm text-neutral-400 leading-relaxed">
              Dikkatini tek bir şeye ver. Sayacını ayarla, çalışmaya başla.
            </p>
          </header>

          {/* Quiet timer preview: the actual live timer is ActiveClockCanvas during a session. */}
          <section
            aria-label="Odaklanma sayacı önizlemesi"
            className="relative isolate overflow-hidden rounded-[30px] sm:rounded-[36px] border border-white/[0.075] bg-[#030303] px-4 py-9 sm:px-10 sm:py-12 lg:py-14 text-center shadow-[0_30px_90px_rgba(0,0,0,0.48)]"
          >
            <div className="absolute inset-x-1/4 -top-28 h-44 bg-[#ff5500]/[0.035] blur-[90px] pointer-events-none" aria-hidden="true" />
            <div className="relative mx-auto flex max-w-xl items-center justify-between text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
              <span>Digital Focus</span>
              <span>Önizleme</span>
            </div>
            <div className="relative flex items-baseline justify-center gap-1 sm:gap-2 font-mono tabular-nums tracking-[-0.07em] mt-9 sm:mt-11 mb-7 sm:mb-9" aria-hidden="true">
              <span className="text-[clamp(3.3rem,12vw,8rem)] leading-none text-white font-light">
                {timerType === 'stopwatch'
                  ? '00:00'
                  : `${String(Math.floor(durationMinutes / 60)).padStart(2, '0')}:${String(durationMinutes % 60).padStart(2, '0')}`}
              </span>
              <span className="text-[clamp(1.8rem,6vw,4rem)] leading-none text-neutral-500 font-light">:00</span>
            </div>
            <p className="relative text-[11px] text-neutral-400 tracking-wide">
              {timerType === 'stopwatch'
                ? 'Kronometre · Süre sen başladığında akar'
                : `Geri sayım · ${durationMinutes} dakikalık odaklanma`}
            </p>
          </section>

          {renderUnifiedTaskTimerBar(
            'Odaklanmaya Başla',
            'bg-[#ff5500] hover:bg-[#ff6728] border border-[#ff7c43]/25 shadow-[0_8px_30px_rgba(255,85,0,0.14)]'
          )}
          <p className="text-center text-[11px] text-neutral-500 pb-2">
            Çalışırken süre, mola ve duraklatma kontrolleri tek ekranda kalır.
          </p>

          <button type="button" disabled={auxUnavailable('partner')} onClick={() => { soundEngine.playClick(); setPartnerOpen(true); }}
            className="group relative flex min-h-[88px] w-full items-center gap-3 overflow-hidden rounded-3xl border disabled:cursor-not-allowed disabled:opacity-50 border-sky-300/25 bg-[#0e192c] p-3 text-left transition hover:border-sky-200/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-200 sm:gap-5 sm:px-5">
            <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-r from-cyan-400/12 via-transparent to-indigo-400/15" />
            <span className="relative grid size-12 shrink-0 place-items-center rounded-2xl border border-sky-200/25 bg-sky-300/10 text-sky-200 sm:size-14">
              <Globe2 aria-hidden="true" className="size-6" />
            </span>
            <span className="relative min-w-0 flex-1">
              <span className="block text-[10px] font-bold tracking-[.16em] text-sky-200">ORTAK MASA</span>
              <span className="block text-base font-extrabold text-white sm:text-xl">Rastgele biriyle çalış</span>
              <span className="mt-0.5 block text-xs text-slate-300">Aynı anda, dünyanın iki ayrı köşesinde.</span>
            </span>
            <ArrowRight aria-hidden="true" className="relative size-5 shrink-0 text-sky-100 transition group-hover:translate-x-1 motion-reduce:transition-none" />
          </button>

          <button type="button" disabled={auxUnavailable('random-flight')} onClick={() => { soundEngine.playClick(); setRandomFlightOpen(true); }}
            className="group relative flex min-h-[88px] w-full items-center gap-3 overflow-hidden rounded-3xl border disabled:cursor-not-allowed disabled:opacity-50 border-orange-200/25 bg-[#221a19] p-3 text-left transition hover:border-orange-200/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-200 sm:gap-5 sm:px-5">
            <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-r from-orange-400/15 via-transparent to-sky-400/10" />
            <span className="relative grid size-12 shrink-0 place-items-center rounded-2xl border border-orange-200/25 bg-orange-300/10 text-orange-200 sm:size-14">
              <Plane aria-hidden="true" className="size-6" />
            </span>
            <span className="relative min-w-0 flex-1">
              <span className="block text-[10px] font-bold tracking-[.16em] text-orange-200">ODAK UÇUŞU</span>
              <span className="block text-base font-extrabold text-white sm:text-xl">Rastgele bir yere uç</span>
              <span className="mt-0.5 block text-xs text-slate-300">Küre rotayı seçsin, uçuş süren kadar çalış.</span>
            </span>
            <ArrowRight aria-hidden="true" className="relative size-5 shrink-0 text-orange-100 transition group-hover:translate-x-1 motion-reduce:transition-none" />
          </button>

          <WeeklyFocusCard sessions={sessions} onStats={onOpenStats} />
        </div>
      )}
      {auxiliaryOwner && !regularFocusBusy && partnerOpen && <Suspense fallback={<p role="status" className="text-center text-sm text-slate-300">Ortak masa hazırlanıyor…</p>}>
        <StudyPartnerDialog key={auxiliaryOwner} owner={auxiliaryOwner} canStart={canStartAuxiliary} onRecord={onRecordFocus} onClose={() => setPartnerOpen(false)} />
      </Suspense>}
      {auxiliaryOwner && !regularFocusBusy && randomFlightOpen && <Suspense fallback={<p role="status" className="text-center text-sm text-slate-300">Uçuş ekranı hazırlanıyor…</p>}>
        <RandomFlightDialog key={auxiliaryOwner} owner={auxiliaryOwner} canStart={canStartAuxiliary} onRecord={onRecordFocus} onClose={() => setRandomFlightOpen(false)} />
      </Suspense>}
    </div>
  );
};
