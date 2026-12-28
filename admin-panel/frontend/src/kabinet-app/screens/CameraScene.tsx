// What a camera sees, drawn: a till, a hall, an entrance or a store room, with the thing it noticed in a frame.

import type { ReactNode } from 'react'
import { chance, upTo } from '../example/base'
import { colourOf, SPOTS, type Alert, type Camera, type Scene, type Spot } from '../example/cameras'

const BOXES = ['#7f9c92', '#a99a7c', '#8d8fa6', '#a8857a', '#92a57e', '#b5b3a6']

function Man({ x, y, k = 1, colour, coat, bag, phone, className }: { x: number; y: number; k?: number; colour: string; coat?: boolean; bag?: boolean; phone?: boolean; className?: string }) {
  const body = coat ? '#e6ebe8' : colour
  return (
    <g className={className}><g transform={`translate(${x} ${y}) scale(${k})`}>
      <ellipse cx="0" cy="2" rx="30" ry="6" fill="#000" opacity="0.14" />
      <path d="M-15 -62V0h12v-46h6V0h12v-62z" fill="#3b444a" />
      <path d="M-24 -118q0-18 18-18h12q18 0 18 18l3 58h-54z" fill={body} />
      {coat && <path d="M0 -134v74" stroke="#b7c4be" strokeWidth="2" />}
      <circle cy="-154" r="15" fill="#c9a58a" />
      <path d="M-15 -156a15 15 0 0 1 30 0q-15-9-30 0z" fill="#4b3a30" />
      {bag && <path d="M22 -84h26l4 40h-34zM28 -84q7-16 14 0" fill="#5a4a6d" stroke="#46395a" strokeWidth="3" />}
      {phone && <><path d="M18 -112l12-30" stroke={body} strokeWidth="11" strokeLinecap="round" /><rect x="15" y="-166" width="8" height="22" rx="2" fill="#1c2327" /></>}
    </g></g>
  )
}

function Shelf({ x, y, w, h, rows, n, hole, sparse = 0 }: { x: number; y: number; w: number; h: number; rows: number; n: number; hole?: number; sparse?: number }) {
  const step = h / rows
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#cdd5d1" />
      {Array.from({ length: rows }, (_, r) => {
        const items: ReactNode[] = []
        let at = x + 5
        for (let i = 0; at < x + w - 12; i++) {
          const s = n + r * 31 + i * 7
          const wide = 17 + upTo(20, s)
          const tall = step * (0.34 + chance(s + 1) * 0.24)
          if (at + wide > x + w - 4) break
          if (hole !== r && chance(s + 2) >= sparse) items.push(<g key={i}><rect x={at} y={y + (r + 1) * step - 5 - tall} width={wide} height={tall} fill={BOXES[upTo(BOXES.length, s + 3)]} /><rect x={at + 3} y={y + (r + 1) * step - 5 - tall * 0.72} width={wide - 6} height={tall * 0.34} fill="#eef2f0" opacity="0.8" /></g>)
          at += wide + 3
        }
        return <g key={r}>{items}<rect x={x} y={y + (r + 1) * step - 5} width={w} height="5" fill="#93a19b" /></g>
      })}
    </g>
  )
}

const Mark = ({ x, y, w, h, text }: { x: number; y: number; w: number; h: number; text: string }) => (
  <g className="cam-mark">
    <rect x={x} y={y} width={w} height={h} fill="none" stroke="#ff5a3c" strokeWidth="4" rx="3" />
    <rect x={x - 2} y={y - 28} width={text.length * 10.4 + 20} height="28" fill="#d63a1e" rx="3" />
    <text x={x + 8} y={y - 8} fontSize="17" fontWeight="600" fill="#fff">{text}</text>
  </g>
)

function Till({ scene, n, mark }: { scene: Scene; n: number; mark?: string }) {
  const at = scene === 'waiting' ? null : 180
  return (
    <>
      <rect width="640" height="360" fill="#aab6b1" /><rect y="238" width="640" height="122" fill="#8c9994" />
      <Shelf x={24} y={34} w={310} h={150} rows={4} n={n} /><Shelf x={352} y={34} w={262} h={150} rows={4} n={n + 5} />
      {at && <Man x={at} y={262} coat colour="#fff" phone={scene === 'phone'} className="cam-breathe" />}
      {scene === 'stranger' && <Man x={278} y={264} colour="#3f4a63" className="cam-breathe slow" />}
      <path d="M40 222h330v96H40z" fill="#dfe6e2" /><path d="M32 212h346v14H32z" fill="#5f7a6f" />
      <path d="M96 176h52v32H96zM114 208h16v6h-16z" fill="#2c363b" /><rect x="222" y="196" width="46" height="16" fill="#46535a" />
      {scene === 'cash' && <><rect x="276" y="200" width="42" height="13" fill="#7fae7a" /><rect x="280" y="194" width="42" height="13" fill="#93bf8c" /></>}
      {scene === 'queue'
        ? [0, 1, 2, 3, 4, 5].map((i) => <Man key={i} x={404 + i * 41} y={330 - (i % 2) * 12} k={0.94} colour={colourOf(n + i * 3)} className={i % 2 ? 'cam-breathe' : 'cam-breathe slow'} />)
        : <Man x={412} y={334} colour={colourOf(n)} bag={chance(n) > 0.5} className="cam-breathe slow" />}
      {scene === 'queue' && mark && <Mark x={374} y={148} w={258} h={190} text={mark} />}
      {scene === 'waiting' && mark && <Mark x={372} y={156} w={82} h={184} text={mark} />}
      {scene === 'cash' && mark && <Mark x={214} y={178} w={116} h={44} text={mark} />}
      {scene === 'stranger' && mark && <Mark x={242} y={90} w={74} h={132} text={mark} />}
      {scene === 'phone' && mark && <Mark x={148} y={84} w={74} h={128} text={mark} />}
    </>
  )
}

function Hall({ scene, n, mark }: { scene: Scene; n: number; mark?: string }) {
  return (
    <>
      <rect width="640" height="360" fill="#b3bdb7" /><path d="M0 250h640v110H0z" fill="#96a29c" /><path d="M250 250L160 360M390 250l90 110" stroke="#87938d" strokeWidth="3" />
      <Shelf x={18} y={44} w={226} h={212} rows={4} n={n + 2} hole={scene === 'shelf' ? 1 : undefined} /><Shelf x={396} y={44} w={226} h={212} rows={4} n={n + 9} />
      <Shelf x={270} y={74} w={100} h={150} rows={4} n={n + 4} />
      {scene === 'boxes' ? <><path d="M252 270h74v62h-74zM330 262h84v70h-84zM274 214h72v54h-72z" fill="#b08a5b" /><path d="M289 270v62M372 262v70M310 214v54" stroke="#d9c39d" strokeWidth="7" /></>
        : <Man x={scene === 'theft' ? 352 : 300 + upTo(60, n)} y={338} colour={colourOf(n + 1)} bag={scene === 'theft' || chance(n + 1) > 0.6} className={scene === 'plain' ? 'cam-walk' : 'cam-breathe'} />}
      {scene === 'theft' && mark && <Mark x={362} y={242} w={56} h={62} text={mark} />}
      {scene === 'shelf' && mark && <Mark x={18} y={98} w={226} h={50} text={mark} />}
      {scene === 'boxes' && mark && <Mark x={244} y={206} w={178} h={132} text={mark} />}
    </>
  )
}

function Door({ scene, n, mark }: { scene: Scene; n: number; mark?: string }) {
  const dark = scene === 'sign'
  return (
    <>
      <rect width="640" height="360" fill={dark ? '#2b343a' : '#b9c4c7'} /><rect x="70" y="26" width="500" height="260" fill={dark ? '#39454b' : '#d8dcd6'} /><rect y="286" width="640" height="74" fill={dark ? '#20282c' : '#8e9896'} />
      <rect x="180" y="44" width="280" height="50" rx="4" fill={dark ? '#2f3a3e' : '#1c7a5a'} /><text x="320" y="78" textAnchor="middle" fontSize="28" fontWeight="600" fill={dark ? '#4b585d' : '#fff'}>АПТЕКА</text>
      <rect x="96" y="120" width="130" height="130" fill={dark ? '#c9b98a' : '#9fb4b6'} opacity={dark ? 0.55 : 1} /><rect x="414" y="120" width="130" height="130" fill={dark ? '#c9b98a' : '#9fb4b6'} opacity={dark ? 0.55 : 1} />
      <rect x="250" y="112" width="140" height="174" fill="#5b6b70" /><rect x="258" y="120" width="58" height="160" fill={dark ? '#d6c79b' : '#b7cacc'} opacity={dark ? 0.6 : 1} /><rect x="324" y="120" width="58" height="160" fill={dark ? '#d6c79b' : '#b7cacc'} opacity={dark ? 0.6 : 1} /><path d="M308 192v22M332 192v22" stroke="#e9eeec" strokeWidth="5" />
      {scene === 'late' ? <><Man x={214} y={338} colour={colourOf(n)} className="cam-breathe" /><Man x={438} y={342} colour={colourOf(n + 2)} bag className="cam-breathe slow" /></>
        : <Man x={dark ? 500 : 440} y={344} colour={colourOf(n + 3)} className="cam-walk" />}
      {dark && mark && <Mark x={174} y={40} w={292} h={58} text={mark} />}
      {scene === 'late' && mark && <Mark x={246} y={124} w={148} h={164} text={mark} />}
    </>
  )
}

function Store({ scene, n, mark }: { scene: Scene; n: number; mark?: string }) {
  const open = scene === 'fridge'
  return (
    <>
      <rect width="640" height="360" fill="#a7b0ab" /><rect y="262" width="640" height="98" fill="#8b9590" />
      <Shelf x={24} y={40} w={330} h={226} rows={3} n={n + 6} sparse={0.12} />
      <rect x="412" y="52" width="150" height="224" rx="6" fill="#e9eeec" />
      {open ? <><rect x="424" y="64" width="126" height="200" fill="#cfe4ee" />{[0, 1, 2].map((r) => <g key={r}><rect x="424" y={122 + r * 62} width="126" height="4" fill="#8fb0bf" />{[0, 1, 2, 3].map((i) => <rect key={i} x={432 + i * 29} y={94 + r * 62} width="20" height="28" fill={BOXES[(i + r) % 6]} />)}</g>)}<path d="M562 52l54 26v214l-54-16z" fill="#d4dcd8" /></>
        : <><path d="M412 134h150" stroke="#b7c2bc" strokeWidth="4" /><path d="M428 92v30M428 150v50" stroke="#93a09a" strokeWidth="6" strokeLinecap="round" /></>}
      {open && mark && <Mark x={404} y={58} w={216} h={236} text={mark} />}
    </>
  )
}

const DRAW: Record<Spot, typeof Till> = { till: Till, hall: Hall, door: Door, store: Store }

export function CameraScene({ spot, of, alert, at }: { spot: Spot; of: Camera | Alert; alert?: Alert; at: string }) {
  const Draw = DRAW[spot]
  const time = new Date(at).toLocaleString('ru-RU', { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '')
  return (
    <svg className="cam" viewBox="0 0 640 360" role="img" aria-label={alert ? `${SPOTS[spot]}: ${alert.kind.title}` : `Камера: ${SPOTS[spot]}`}>
      <Draw scene={alert?.kind.id ?? 'plain'} n={of.profileId * 3} mark={alert?.kind.mark} />
      <rect width="640" height="26" fill="#0d1417" opacity="0.62" />
      <circle className="cam-rec" cx="16" cy="13" r="5" fill="#ff5a3c" /><text x="30" y="19" fontSize="16" fill="#fff">№ {of.profileId}, {SPOTS[spot]}</text><text x="628" y="19" fontSize="16" textAnchor="end" fill="#fff">{time}</text>
    </svg>
  )
}
