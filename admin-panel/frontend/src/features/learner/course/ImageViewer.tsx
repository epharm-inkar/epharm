import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useLearnerT } from '../learner-i18n'

export type ViewerImage = { id: string; src: string; title: string }

const MIN_SCALE = 1
const MAX_SCALE = 4
const SWIPE_PX = 50
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * The lesson's pictures on the page itself, like a phone gallery (Grigoriy, 29.11.2026: «они у меня в новой
 * вкладке открываются… должны прямо тут на странице открываться… приближать, отдалять, переключаться на
 * следующую»). Swipe or arrows switch pictures; pinch, the wheel, double tap or the buttons zoom; a zoomed
 * picture is dragged around. Esc or the cross closes it.
 */
export function ImageViewer({
  images,
  startIndex,
  onClose,
}: {
  images: readonly ViewerImage[]
  startIndex: number
  onClose: () => void
}) {
  const t = useLearnerT()
  const [index, setIndex] = useState(clamp(startIndex, 0, images.length - 1))
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ startX: number; startY: number; dist: number; scale: number; ox: number; oy: number } | null>(null)
  const lastTap = useRef(0)
  const image = images[index]

  const reset = () => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }
  const go = useCallback(
    (step: number) => {
      setIndex((current) => clamp(current + step, 0, images.length - 1))
      setScale(1)
      setOffset({ x: 0, y: 0 })
    },
    [images.length],
  )
  const zoomTo = (next: number) => {
    const value = clamp(next, MIN_SCALE, MAX_SCALE)
    setScale(value)
    if (value === 1) setOffset({ x: 0, y: 0 })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight') go(1)
      else if (event.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [go, onClose])

  if (!image) return null

  const distance = () => {
    const [a, b] = [...pointers.current.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    gesture.current = {
      startX: event.clientX,
      startY: event.clientY,
      dist: distance(),
      scale,
      ox: offset.x,
      oy: offset.y,
    }
    setDragging(true)
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const start = gesture.current
    if (pointers.current.size >= 2 && start.dist > 0) {
      zoomTo((start.scale * distance()) / start.dist)
    } else if (scale > 1) {
      setOffset({ x: start.ox + event.clientX - start.startX, y: start.oy + event.clientY - start.startY })
    }
  }
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = gesture.current
    const wasPinch = pointers.current.size >= 2
    pointers.current.delete(event.pointerId)
    if (pointers.current.size > 0) {
      // One finger left after a pinch: carry on from where the picture is now.
      const [rest] = [...pointers.current.values()]
      gesture.current = { startX: rest.x, startY: rest.y, dist: 0, scale, ox: offset.x, oy: offset.y }
      return
    }
    gesture.current = null
    setDragging(false)
    if (!start || wasPinch) return
    const dx = event.clientX - start.startX
    const dy = event.clientY - start.startY
    if (scale === 1 && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      go(dx < 0 ? 1 : -1)
      return
    }
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
      const now = Date.now()
      if (now - lastTap.current < 300) {
        if (scale > 1) reset()
        else zoomTo(2)
        lastTap.current = 0
      } else lastTap.current = now
    }
  }

  // Rendered into <body> with an opaque backdrop: inside the lesson card a transformed ancestor would turn
  // `fixed` into «relative to the card», and the translucent backdrop let the page show through (29.11.2026).
  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex flex-col text-white"
      style={{ backgroundColor: 'rgb(10, 14, 16)' }}
      role="dialog"
      aria-modal="true"
      aria-label={image.title}
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="shrink-0 text-sm font-extrabold">
          {t('{current} из {total}', { current: index + 1, total: images.length })}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-white/75">{image.title}</span>
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          aria-label={t('Уменьшить')}
          onClick={() => zoomTo(scale - 0.5)}
          disabled={scale <= MIN_SCALE}
        >
          <ZoomOut size={19} />
        </button>
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          aria-label={t('Увеличить')}
          onClick={() => zoomTo(scale + 0.5)}
          disabled={scale >= MAX_SCALE}
        >
          <ZoomIn size={19} />
        </button>
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          aria-label={t('Закрыть')}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <div
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={(event) => zoomTo(scale - event.deltaY * 0.002)}
      >
        <img
          key={image.id}
          src={image.src}
          alt={image.title}
          draggable={false}
          className="absolute inset-0 m-auto max-h-full max-w-full object-contain"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transition: dragging ? 'none' : 'transform 120ms ease-out',
          }}
        />
        {index > 0 && (
          <button
            type="button"
            className="absolute left-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 hover:bg-black/70"
            aria-label={t('Предыдущая')}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => go(-1)}
          >
            <ChevronLeft size={26} />
          </button>
        )}
        {index < images.length - 1 && (
          <button
            type="button"
            className="absolute right-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 hover:bg-black/70"
            aria-label={t('Следующая')}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => go(1)}
          >
            <ChevronRight size={26} />
          </button>
        )}
      </div>
      {images.length > 1 && (
        <div className="flex justify-center gap-1.5 py-3" aria-hidden="true">
          {images.map((item, dot) => (
            <span
              key={item.id}
              className={`h-1.5 rounded-full transition-all ${dot === index ? 'w-5 bg-white' : 'w-1.5 bg-white/35'}`}
            />
          ))}
        </div>
      )}
    </div>,
    document.body,
  )
}
