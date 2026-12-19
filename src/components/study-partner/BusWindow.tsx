import { useId } from 'react';
import './busWindow.css';

const distant = 'M0 133L26 126 51 102 65 109 76 104 97 77 115 97 124 91 146 114 167 117 190 94 202 96 225 113 239 124 258 118 276 129 316 133 347 117 362 119 379 100 407 124 429 117 451 106 465 119 480 133V184H0Z';
const hills = 'M0 157C24 154 47 142 76 144S122 154 148 148 179 130 211 135 258 157 283 152 329 139 354 143 394 154 417 153 454 144 480 157V205H0Z';
const trees = [[35,185,13],[82,178,19],[127,205,23],[171,190,12],[232,203,27],[277,189,17],[338,196,16],[396,198,25],[445,191,19]];

export default function BusWindow({ paused, arrived = false }: { paused: boolean; arrived?: boolean }) {
  const uid = useId();
  const id = (suffix: string) => uid + suffix;
  const paint = (suffix: string) => 'url(#' + id(suffix) + ')';
  return (
    <div className="bw-cabin" data-stopped={paused || arrived} role="img" aria-label={arrived ? 'Otobüs varış noktasında' : 'Otobüs camından Anadolu manzarasını izleyen yolcu'}>
      <div className="bw-frame">
        <svg className="bw-outside" viewBox="0 0 480 244" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id={id('sky')} x2="0" y2="1">
              <stop stopColor="#6697c0" /><stop offset=".67" stopColor="#c4d7d8" /><stop offset="1" stopColor="#f9ce9b" />
            </linearGradient>
            <radialGradient id={id('sun')}>
              <stop stopColor="#fffbe2" /><stop offset=".37" stopColor="#ffedd0" /><stop offset=".41" stopColor="#ffcf91" stopOpacity=".64" /><stop offset="1" stopColor="#ffc477" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={id('field')} x2="0" y2="1">
              <stop stopColor="#9ca16c" /><stop offset="1" stopColor="#4e694f" />
            </linearGradient>
            <linearGradient id={id('road')} x2="0" y2="1">
              <stop stopColor="#738184" /><stop offset="1" stopColor="#394b58" />
            </linearGradient>
            <path id={id('pine')} d="M0 0L-3 7H-2L-5 11H-3L-7 16H-1V20H1V16H7L3 11H5L2 7H3Z" />
            <path id={id('cloud')} d="M-1 8C2 4 6 5 8 3 12-2 22-2 25 3 31 1 37 4 40 8H-1Z" />
            <g id={id('lane')}>
              <path d="M251 158h2l2.9 7.3h-3.2Z" fill="#fff0bf" />
              <path d="M249 157h1l-2 4h-2Z" fill="#d4dec9" />
            </g>
          </defs>
          <rect width="480" height="244" fill={paint('sky')} />
          <circle cx="340" cy="51" r="62" fill={paint('sun')} />
          <g className="bw-tile bw-clouds" fill="#fff4e4" opacity=".68">
            {[0, 480].map(x => <g key={x} transform={'translate(' + x + ' 0)'}>
              <use href={'#'+id('cloud')} transform="translate(35 58) scale(1.7 .9)" />
              <use href={'#'+id('cloud')} transform="translate(182 44) scale(1.25 .73)" />
              <use href={'#'+id('cloud')} transform="translate(386 69) scale(1.5 .9)" />
            </g>)}
          </g>
          <g className="bw-tile bw-ridge">
            {[0, 480].map(x => <g key={x} transform={'translate(' + x + ' 0)'}>
              <path d={distant} fill="#83959c" />
              <path d="m82 102 15-25 18 20 6-2-8 9-13-12-6 8Z" fill="#d4ddd6" opacity=".8" />
              <path d={hills} fill="#677e71" />
              <path d="M0 157q37-12 73-12 38 1 71 10-85-4-144 11Zm272-2q42-15 73-13 29 3 61 13-53-7-134 6Z" fill="#96a27c" />
            </g>)}
          </g>
          <path d="M0 166q94-9 197-12t283 11v79H0Z" fill={paint('field')} />
          <g className="bw-tile bw-field">
            {[0,480].map(x => <g key={x} transform={'translate(' + x + ' 0)'}>
              <path d="M0 172q58-14 133-6-81 12-133 25Zm25 47 109-42 43 1-94 44Zm279-47 79-12 41 4-95 16Zm176 46v26h-75l36-51Z" fill="#d6b676" opacity=".52" />
              <path d="M0 207l48-13 27 2-75 21Zm66-19 123-21 14 3-132 26Z" fill="#a5ab6c" opacity=".85" />
              <path d="M390 176q16-7 25-6 16 0 33 5-28-1-57 4Z" fill="#e8c28d" />
              <path d="M357 164v-8h13v8Zm-3-8 10-8 9 8Z" fill="#d8c6a6" />
              <path d="M354 156l10-8 9 8" fill="none" stroke="#a6594b" strokeWidth="2" />
            </g>)}
          </g>
          <path d="M232 155h31l107 89H157Z" fill="#acaf98" />
          <path d="M237 155h22l97 89H170Z" fill={paint('road')} />
          <path d="M238 156 178 244M259 156l89 88" fill="none" stroke="#e6e8d7" strokeWidth="2" />
          <g className="bw-lanes">
            {[0,-1,-2,-3].map(n => <use key={n} href={'#'+id('lane')} style={{ animationDelay: (n * .8) + 's' }} />)}
          </g>
          <g className="bw-tile bw-pines" fill="#304f4c" opacity=".95">
            {[0,480].map(x => <g key={x} transform={'translate(' + x + ' 0)'}>
              {trees.map(([tx,ty,s]) => <use key={tx} href={'#'+id('pine')} transform={'translate('+tx+' '+ty+') scale('+(s/20)+')'} />)}
            </g>)}
          </g>
          <path d="M0 228Q160 223 480 228v16H0Z" fill="#172835" opacity=".25" />
        </svg>
        <div className="bw-glass" aria-hidden="true" />
      </div>
      <span className="bw-sign" aria-hidden="true"><i /> NEVO TUR · ANADOLU</span>
      <svg className="bw-passenger" viewBox="0 0 140 175" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={id('seat')} x2=".72" y2="1"><stop stopColor="#746e9e" /><stop offset="1" stopColor="#2c3458" /></linearGradient>
          <linearGradient id={id('jacket')} x2=".8" y2="1"><stop stopColor="#70c9ba" /><stop offset="1" stopColor="#335564" /></linearGradient>
          <linearGradient id={id('skin')} x2=".75" y2="1"><stop stopColor="#ffd7ae" /><stop offset="1" stopColor="#ba775d" /></linearGradient>
        </defs>
        <path d="M91 84q7-15 25-15 20 0 20 22l4 84H72l7-60Z" fill={paint('seat')} stroke="#a198bb" strokeOpacity=".58" />
        <path d="M100 84q8-9 21-7 11 1 13 9M111 101l8 66" fill="none" stroke="#c2c0e2" opacity=".22" strokeWidth="2" />
        <path d="M42 168q2-50 34-59 21 0 32 21l10 45H42Z" fill={paint('jacket')} stroke="#c1f0d7" strokeOpacity=".22" />
        <path d="M66 130q-3 11-22 18l-22 3q-11-3-11 4l7 7 28-1q26 1 34-17" fill={paint('skin')} />
        <path d="M79 128q-12-1-29 17l7 16q20-1 34-17" fill={paint('jacket')} />
        <path d="M3 166h105" stroke="#242f4b" strokeWidth="11" strokeLinecap="round" />
        <g className="bw-head">
          <path d="M65 94l-4 16q5 14 22 8l4-21" fill={paint('skin')} />
          <path d="M32 63q0-22 16-32 25-16 45 5 13 14 8 35-4 30-22 34-24 7-39-8-6-5-8-17l-6-4q0-5 6-13Z" fill={paint('skin')} />
          <path d="M31 62q-6-13 5-29 11-15 31-15 26 0 40 18 8 12 1 37-7 22-23 30l-8-10q9-8 8-15-1-6-10-4l-6 6-5-21q-18 7-33 3Z" fill="#32304c" />
          <path d="M34 52q19-29 52-20M49 56q13-2 26-13M65 26q19-5 33 9" fill="none" stroke="#77708a" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M44 66q7-3 12 0" fill="none" stroke="#63444b" strokeWidth="1.8" strokeLinecap="round" />
          <path className="bw-eye" d="M45 72h1" stroke="#2a283c" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M34 90q5 3 11 0" fill="none" stroke="#995551" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M82 40q13 8 15 20" fill="none" stroke="#d1e8df" strokeWidth="5" strokeLinecap="round" />
          <rect x="89" y="56" width="15" height="27" rx="7" fill="#538385" stroke="#bfeedb" strokeWidth="2" />
        </g>
      </svg>
    </div>
  );
}
