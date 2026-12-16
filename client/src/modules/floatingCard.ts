import { easeOutExpo, spring } from '@/modules/motion'
import { lightingEnabled, noMotion, reduceMotion } from '@/modules/interfaceSettings'

export type Side = 'below' | 'above' | 'right' | 'left'
export const glide = spring(1, 220, 26, 0)
const arrive = spring(1, 170, 20, 0)

export function cardEnter(element: HTMLElement, offset: string, done = () => {}) {
  if (noMotion()) return done()
  if (reduceMotion()) {
    element.animate({ opacity: [0, 1] }, { duration: 140 }).finished.then(done, done)
    return
  }
  element.animate({ opacity: [0, 1] }, { duration: 260, easing: easeOutExpo })
  element.animate({ translate: [offset, '0px 0px'], scale: [0.6, 1] }, arrive).finished.then(done, done)
  element.classList.remove('is-lit')
  void element.offsetWidth
  if (lightingEnabled()) element.classList.add('is-lit')
}

export const pushes: Record<Side, [number, number]> = { below: [0, -1], above: [0, 1], right: [-1, 0], left: [1, 0] }
const margin = 12

export function bounds() {
  // The desktop header is fixed over the top of the page.
  return { top: window.innerWidth > 1024 ? 84 : margin, bottom: window.innerHeight - margin, left: margin, right: window.innerWidth - margin }
}

export interface Placement { x: number; y: number; side: Side; originX: number; originY: number }

export function placeFor(tile: DOMRect, width: number, height: number, preference: 'touch' | 'mouse' | 'beside', gap = 10, avoid?: DOMRect, below?: number): Placement {
  const area = bounds()
  if (below !== undefined) area.top = Math.max(area.top, below + gap)
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), value))
  const centreX = clamp(tile.left + tile.width / 2 - width / 2, area.left, area.right - width)
  const alongY = clamp(tile.top, area.top, area.bottom - height)
  const options = ([
    { side: 'below', x: centreX, y: tile.bottom + gap, room: area.bottom - tile.bottom - gap - height },
    { side: 'above', x: centreX, y: tile.top - gap - height, room: tile.top - gap - height - area.top },
    { side: 'right', x: tile.right + gap, y: alongY, room: area.right - tile.right - gap - width },
    { side: 'left', x: tile.left - gap - width, y: alongY, room: tile.left - gap - width - area.left }
  ] as const).map((option) => ({ ...option, side: option.side as Side }))
  // Under a finger the hand covers what lies below the tile: above comes first.
  if (preference === 'beside') options.unshift(...options.splice(2, 2).reverse())
  if (preference === 'touch') options.unshift(...options.splice(1, 1))
  const fits = options.filter(option => option.room >= 0)
  const fitting = fits.find(option => {
    if (!avoid) return true
    const x = clamp(option.x, area.left, area.right - width)
    const y = clamp(option.y, area.top, area.bottom - height)
    return x + width <= avoid.left || x >= avoid.right || y + height <= avoid.top || y >= avoid.bottom
  }) ?? fits[0]
  const best = fitting ?? options.reduce((a, b) => (b.room > a.room ? b : a))
  const x = clamp(best.x, area.left, area.right - width)
  const y = clamp(best.y, area.top, area.bottom - height)
  // The card grows from the point of its edge nearest the picture.
  const originX = best.side === 'right' ? 0 : best.side === 'left' ? width : clamp(tile.left + tile.width / 2 - x, 16, width - 16)
  const originY = best.side === 'below' ? 0 : best.side === 'above' ? height : clamp(tile.top + tile.height / 2 - y, 16, height - 16)
  return { x, y, side: best.side, originX, originY }
}
