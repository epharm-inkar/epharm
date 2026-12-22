import { Snow } from './Snow'
import './newYear.css'

const STARS = [
  [60, 40],
  [130, 84],
  [205, 30],
  [280, 66],
  [352, 26],
  [430, 92],
  [505, 44],
  [560, 18],
  [640, 74],
  [702, 30],
  [945, 28],
  [975, 180],
  [540, 130],
  [250, 150],
  [90, 130],
]
const LIGHTS = [
  [812, 128, 0],
  [826, 138, 1],
  [804, 156, 2],
  [822, 164, 3],
  [838, 168, 0],
  [796, 188, 1],
  [816, 194, 2],
  [836, 198, 3],
  [852, 194, 1],
  [784, 222, 3],
  [804, 228, 0],
  [826, 232, 1],
  [848, 228, 2],
  [864, 222, 0],
] as const
const COLORS = ['#ff5a5f', '#ffd166', '#7ee8b7', '#7cc8ff']

function Pine({ x, y, s, fill }: { x: number; y: number; s: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0-70 18-38H9L26-14H14L32 8H-32L-14-14H-26L-9-38H-18Z" fill={fill} />
      <path d="M0-70 9-54Q3-50 0-55-4-49-9-54Z" fill="#dff1f7" opacity="0.75" />
    </g>
  )
}

/** A winter evening: a pharmacy with warm windows, a tree with lights, hills and falling snow. Fills its parent. */
export function WinterScene({ className = '' }: { className?: string }) {
  return (
    <div className={`ny-scene ${className}`} aria-hidden="true">
      <svg viewBox="0 0 1000 300" preserveAspectRatio="xMaxYMax slice" focusable="false">
        <defs>
          <linearGradient id="ny-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#06262f" />
            <stop offset="0.55" stopColor="#0b4a54" />
            <stop offset="1" stopColor="#2b8a8b" />
          </linearGradient>
          <radialGradient id="ny-moon-glow">
            <stop offset="0" stopColor="#fff6d8" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fff6d8" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ny-warm">
            <stop offset="0" stopColor="#ffcf6b" stopOpacity="0.6" />
            <stop offset="1" stopColor="#ffcf6b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ny-snow-near" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#cfe6ee" />
          </linearGradient>
        </defs>
        <rect width="1000" height="300" fill="url(#ny-sky)" />
        {STARS.map(([x, y], index) => (
          <circle
            key={`${x}-${y}`}
            className="ny-star"
            cx={x}
            cy={y}
            r={index % 3 ? 1.2 : 1.9}
            fill="#fff"
            style={{ animationDelay: `${(index % 5) * 0.7}s` }}
          />
        ))}
        <circle cx="915" cy="132" r="50" fill="url(#ny-moon-glow)" />
        <circle cx="915" cy="132" r="16" fill="#fff3cf" />
        <circle cx="910" cy="128" r="3" fill="#ecdcae" opacity="0.6" />
        <circle cx="920" cy="137" r="2.2" fill="#ecdcae" opacity="0.6" />
        <path d="M0 232Q140 172 300 214T590 196 820 208 1000 178V300H0Z" fill="#15616a" />
        <Pine x={70} y={240} s={0.62} fill="#0c454d" />
        <Pine x={112} y={246} s={0.8} fill="#0a3c44" />
        <Pine x={420} y={226} s={0.6} fill="#0c454d" />
        <Pine x={458} y={232} s={0.78} fill="#0a3c44" />
        <Pine x={952} y={226} s={0.86} fill="#0a3c44" />
        <path d="M0 262Q190 206 420 246T760 238 1000 232V300H0Z" fill="#8cc4cc" />
        <g transform="translate(768 262) scale(0.84) translate(-768 -262)">
          {/* the pharmacy */}
          <ellipse cx="690" cy="222" rx="120" ry="62" fill="url(#ny-warm)" />
          <rect x="630" y="178" width="118" height="76" rx="3" fill="#f4ede0" />
          <path d="M618 182 648 146H730L760 182Z" fill="#0d7d79" />
          <path
            d="M614 184Q618 172 630 170L648 144Q689 134 730 144L748 170Q760 172 764 184 752 192 742 184 730 194 718 184 704 194 690 184 676 194 662 184 648 194 636 184 624 192 614 184Z"
            fill="#fff"
          />
          <rect x="642" y="202" width="34" height="28" rx="2" fill="#ffd57a" />
          <path d="M659 202V230M642 216H676" stroke="#c98a2b" strokeWidth="2" />
          <rect x="686" y="200" width="24" height="54" rx="2" fill="#0d7d79" />
          <rect x="690" y="205" width="16" height="20" rx="1.5" fill="#ffd57a" />
          <circle cx="698" cy="233" r="7" fill="none" stroke="#1f9d5b" strokeWidth="4" />
          <circle cx="698" cy="240" r="2.2" fill="#ff5a5f" />
          <rect x="716" y="202" width="24" height="28" rx="2" fill="#ffd57a" />
          <path d="M728 202V230M716 216H740" stroke="#c98a2b" strokeWidth="2" />
          <g className="ny-cross">
            <circle cx="689" cy="160" r="22" fill="#3ddc97" opacity="0.25" />
            <path d="M684 148H694V155H701V165H694V172H684V165H677V155H684Z" fill="#3ddc97" />
          </g>
          {/* the tree */}
          <ellipse cx="824" cy="206" rx="78" ry="74" fill="url(#ny-warm)" opacity="0.75" />
          <rect x="818" y="246" width="12" height="16" fill="#6b4a2f" />
          <path
            d="M824 98 846 140H836L860 176H848L878 214H862L890 250H758L786 214H770L800 176H788L812 140H802Z"
            fill="#127a55"
          />
          <path d="M824 98 846 140H836L860 176H848L878 214H862L890 250H824Z" fill="#0c6245" />
          <path
            d="M802 140Q812 148 824 142T846 140L836 136H812ZM788 176Q804 186 824 179T860 176L848 171H800ZM770 214Q794 226 824 218T878 214L862 208H786Z"
            fill="#eaf7fb"
            opacity="0.92"
          />
          {LIGHTS.map(([x, y, tone]) => (
            <g key={`${x}-${y}`} className={`ny-light ny-light-${tone}`}>
              <circle cx={x} cy={y} r="7" fill={COLORS[tone]} opacity="0.3" />
              <circle cx={x} cy={y} r="3" fill={COLORS[tone]} />
            </g>
          ))}
          <path
            className="ny-topper"
            d="M824 80 828.7 91.5 841 92.500 831.6 100.5 834.6 112.5 824 106 813.4 112.5 816.4 100.5 807 92.500 819.3 91.5Z"
            fill="#ffd166"
          />
        </g>
        <path d="M0 284Q160 250 380 270T700 258 1000 254V300H0Z" fill="url(#ny-snow-near)" />
        {/* presents */}
        <g>
          <rect x="858" y="240" width="26" height="20" rx="2" fill="#e5484d" />
          <path d="M871 240V260M858 249H884" stroke="#ffe3a3" strokeWidth="3" />
          <rect x="772" y="244" width="22" height="17" rx="2" fill="#2f7fd1" />
          <path d="M783 244V261M772 252H794" stroke="#fff" strokeWidth="2.6" />
        </g>
      </svg>
      <Snow color="#ffffff" />
    </div>
  )
}
