import { memo, useId, useState, type CSSProperties } from 'react';
import { Armchair, UsersRound } from 'lucide-react';
import type { Partner } from './studyPartnerModel';

const reactions = [
  { icon: '👏', label: 'Alkış' }, { icon: '💙', label: 'Kalp' },
  { icon: '🔥', label: 'Enerji' }, { icon: '🎉', label: 'Kutlama' },
] as const;

function WindowTraveler({ color }: { color: string }) {
  const id = useId();
  return <svg className="rf-traveler" viewBox="0 0 128 145" aria-hidden="true" focusable="false" style={{ '--rf-traveler-color': color } as CSSProperties}>
    <defs>
      <linearGradient id={id + 'seat'} x2=".74" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#5a739c"/><stop offset="1" stopColor="#182c51"/></linearGradient>
      <linearGradient id={id + 'skin'} x2=".8" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#ffdebd"/><stop offset="1" stopColor="#d79172"/></linearGradient>
      <linearGradient id={id + 'coat'} x2=".7" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="var(--rf-traveler-color)"/><stop offset="1" stopColor="#263c68"/></linearGradient>
    </defs>
    <path d="M86 58c10-6 29-4 33 12l5 69H65l4-55c1-12 8-21 17-26Z" fill={`url(#${id}seat)`} stroke="#8ca5c4" strokeOpacity=".35" strokeWidth="1.5"/>
    <path d="M48 136c2-31 9-48 31-51 22 1 27 22 28 51Z" fill={`url(#${id}coat)`} stroke="#d6e4fa" strokeOpacity=".2" strokeWidth="1.5"/>
    <path d="M31 138h84" stroke="#c0d5f1" strokeOpacity=".16" strokeWidth="3" strokeLinecap="round"/>
    <path d="M28 136h97" stroke="#182c47" strokeWidth="9" strokeLinecap="round"/>
    <path d="M64 116c-6 4-13 8-22 8l-10-6c-3-2-8 1-6 4l8 8c3 3 17 3 34-1" fill={`url(#${id}skin)`}/>
    <path d="M71 103c-9 5-19 11-21 17l9 11c14-2 25-8 31-16" fill={`url(#${id}coat)`} stroke="#d6e4fa" strokeOpacity=".2" strokeWidth="1.5"/>
    <g className="rf-traveler-head">
      <path d="M65 75v14c0 7 13 10 18 1l-1-17Z" fill={`url(#${id}skin)`}/>
      <path d="M39 54c-5-25 17-47 43-34 19 8 22 25 17 42-5 20-23 26-39 24-14-2-22-10-23-20l-6-4c-2-3 4-6 8-8Z" fill={`url(#${id}skin)`}/>
      <path d="M39 52c-2-10 0-22 9-28 7-6 17-9 29-7 16 2 29 16 29 34 0 18-10 31-22 36l-9-8c6-5 11-12 10-20-1-5-5-8-11-6l-6 6-6-13c-9 2-16 3-23 6Z" fill="#24243d"/>
      <path d="M42 46c4-15 24-28 44-16M55 45c7-2 13-5 19-11" fill="none" stroke="#6b566b" strokeWidth="3" strokeLinecap="round"/>
      <path d="M60 53c5 2 5 8 0 12l-10 1c-6-4-6-10 0-12Z" fill="#c9ebff" fillOpacity=".33" stroke="#426184" strokeWidth="1.5"/>
      <path d="M62 55l15-2" stroke="#426184" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M54 59h.5" className="rf-traveler-eye" stroke="#24243d" strokeWidth="3.3" strokeLinecap="round"/>
      <path d="M43 72c3 2 6 3 9 1" fill="none" stroke="#9e5a5b" strokeWidth="1.6" strokeLinecap="round"/>
      <circle cx="75" cy="61" r="4" fill="#ecc29f" />
      <path d="M84 35c6 5 9 11 9 20" fill="none" stroke="#aac9ed" strokeWidth="4" strokeLinecap="round"/>
      <rect x="86" y="50" width="12" height="22" rx="6" fill="#4a77a5" stroke="#baddf3" strokeWidth="2"/>
    </g>
  </svg>;
}

const FlightCabin = memo(function FlightCabin({ partner, paused }: { partner?: Partner; paused: boolean }) {
  const [reaction, setReaction] = useState<{ icon: string; label: string; id: number }>();
  return <aside className="rf-cabin" aria-label="Odak kabini" data-paused={paused}>
    <div className="rf-cabin-scene" aria-hidden="true">
    <div className="rf-window">
      <div className="rf-window-sky">
        <i className="rf-cloud rf-cloud-first" /><i className="rf-cloud rf-cloud-second" />
        <i className="rf-wing" />
      </div>
      {reaction && <div key={reaction.id} className="rf-reaction-burst"><span>{reaction.icon}</span><span>{reaction.icon}</span><span>{reaction.icon}</span></div>}
    </div>
      {partner && <WindowTraveler color={partner.color} />}
    </div>
    <div className="rf-cabin-details">
      <span className="rf-cabin-eyebrow">{partner ? <UsersRound size={13} /> : <Armchair size={13} />}{partner ? 'SANAL YOL ARKADAŞI' : 'KABİNDE TEK BAŞINA'}</span>
      <strong>{partner ? `${partner.name} ile odaklan` : 'Pencere kenarı senin'}</strong>
      <small>{partner ? `${partner.city} · ${partner.country}` : 'Rota devam ederken işine odaklan.'}</small>
      {partner && <div role="group" aria-label="Odak tepkileri" className="rf-reactions">
        {reactions.map(item => <button key={item.label} type="button" aria-label={item.label} disabled={paused} onClick={() => setReaction(last => ({ ...item, id: (last?.id ?? 0) + 1 }))}>{item.icon}</button>)}
      </div>}
      <span role="status" className="rf-sr">{reaction ? `${reaction.label} tepkisi gösterildi.` : ''}</span>
    </div>
  </aside>;
});

export default FlightCabin;
