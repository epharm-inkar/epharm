import { useEffect, useRef } from 'react'
import { useSnow } from './newYear'

type Flake = {
  x: number
  y: number
  r: number
  speed: number
  sway: number
  phase: number
  star: boolean
}

const FRAME_MS = 1000 / 30
/** On a computer the snow falls this long, then rests as a picture: a till without a graphics card redraws it in vain. */
const COMPUTER_PLAY_MS = 12_000

function drawStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath()
  for (let arm = 0; arm < 6; arm += 1) {
    ctx.save()
    ctx.rotate((arm * Math.PI) / 3)
    ctx.moveTo(0, 0)
    ctx.lineTo(0, -r)
    ctx.moveTo(0, -r * 0.6)
    ctx.lineTo(r * 0.28, -r * 0.85)
    ctx.moveTo(0, -r * 0.6)
    ctx.lineTo(-r * 0.28, -r * 0.85)
    ctx.restore()
  }
  ctx.stroke()
}

/**
 * Falling snow that fills its positioned parent. Drawn at 30 frames a second with few flakes, so an old till computer
 * keeps up; on a computer it rests after 12 seconds, it stops in a hidden tab, and with «reduce motion» the flakes stay still.
 */
export function Snow({
  color,
  density = 1,
  className = '',
}: {
  color: string
  density?: number
  className?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const on = useSnow()

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = on ? canvas?.getContext?.('2d') : null
    if (!canvas || !ctx) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let width = 0
    let height = 0
    let flakes: Flake[] = []
    let frame = 0
    let last = 0
    let until = Infinity

    const paint = () => {
      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = color
      ctx.strokeStyle = color
      ctx.lineWidth = 1
      ctx.lineCap = 'round'
      for (const flake of flakes) {
        const x = flake.x + Math.sin(flake.phase) * flake.sway
        ctx.globalAlpha = Math.min(1, 0.35 + flake.r / 7)
        if (flake.star) {
          ctx.save()
          ctx.translate(x, flake.y)
          ctx.rotate(flake.phase / 3)
          drawStar(ctx, flake.r * 1.7)
          ctx.restore()
        } else {
          ctx.beginPath()
          ctx.arc(x, flake.y, flake.r / 1.8, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
    }

    const resize = () => {
      const box = canvas.getBoundingClientRect()
      if (!box.width || !box.height) return
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      width = box.width
      height = box.height
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      const count = Math.round(Math.min(70, Math.max(14, (width * height) / 14000)) * density)
      flakes = Array.from({ length: count }, (_, index) => {
        const r = 1.6 + Math.random() * 3.2
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          r,
          speed: 10 + r * 9,
          sway: 6 + Math.random() * 14,
          phase: Math.random() * Math.PI * 2,
          star: index % 4 === 0,
        }
      })
      paint()
    }

    const tick = (now: number) => {
      if (now > until) return
      frame = requestAnimationFrame(tick)
      if (now - last < FRAME_MS) return
      const seconds = Math.min(0.1, (now - last) / 1000)
      last = now
      for (const flake of flakes) {
        flake.y += flake.speed * seconds
        flake.phase += seconds * 0.8
        if (flake.y - flake.r * 2 > height) {
          flake.y = -flake.r * 2
          flake.x = Math.random() * width
        }
      }
      paint()
    }

    const play = () => {
      cancelAnimationFrame(frame)
      const computer = window.matchMedia?.('(min-width: 1024px)').matches ?? false
      until = computer ? performance.now() + COMPUTER_PLAY_MS : Infinity
      if (!still && !document.hidden) frame = requestAnimationFrame(tick)
    }

    resize()
    play()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(canvas)
    document.addEventListener('visibilitychange', play)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      document.removeEventListener('visibilitychange', play)
    }
  }, [color, density, on])

  return on ? (
    <canvas ref={canvasRef} className={`ny-snow ${className}`} aria-hidden="true" />
  ) : null
}
