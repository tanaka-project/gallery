export interface RectBounds {
  left: number
  top: number
  right: number
  bottom: number
}

// Below this lift amount (~10% scale at 1.75× max), the micro-zoom is barely
// noticeable and feels like jitter rather than a deliberate preview lift.
const minLiftAmount = 0.133

export function tileLift(tile: number | undefined, screenWidth: number) {
  if (!tile || !screenWidth) return 0
  const reach = Math.min(1, Math.max(0, (1 / 3 - tile / screenWidth) / (1 / 3 - 1 / 14)))
  const amount = Math.round(reach ** 5 * 1000) / 1000
  return amount < minLiftAmount ? 0 : amount
}

/**
 * Computes the (x, y) translation of a centered, scaled tile frame so the
 * grown picture stays inside the usable viewport area (below the glass header,
 * above the bottom edge, and within the grid's horizontal edges) without
 * moving the tile's own link hitbox.
 */
export function tileLiftShift(
  box: { left: number; top: number; width: number; height: number },
  bounds: RectBounds,
  scale: number,
  rise: number
): { x: number; y: number } {
  const width = box.width * scale
  const height = box.height * scale
  const centerLeft = box.left + (box.width - width) / 2
  const centerTop = box.top + (box.height - height) / 2
  const clamp = (value: number, min: number, max: number) =>
    min <= max ? Math.min(max, Math.max(min, value)) : (min + max) / 2
  const clampedLeft = clamp(centerLeft, bounds.left, bounds.right - width)
  const clampedTop = clamp(centerTop + rise, bounds.top, bounds.bottom - height)
  return {
    x: Math.round((clampedLeft - centerLeft) * 10) / 10,
    y: Math.round((clampedTop - centerTop) * 10) / 10
  }
}

/**
 * Scales the lift transition duration with travel distance (280ms base up to
 * 520ms cap) so a tile pulled in from past the viewport edge glides calmly
 * instead of whipping into place.
 */
export function tileLiftDuration(x: number, y: number, base = 280, max = 520): number {
  const extra = Math.max(0, Math.hypot(x, y) - 20)
  return Math.round(Math.min(max, base + Math.sqrt(extra) * 18))
}

/**
 * Measures the usable viewport bounds around `container` and writes
 * `--tile-lift-x` / `--tile-lift-y` / `--tile-lift-dur` onto `element` so its
 * lifted `.post-frame` stays inside the usable area.
 */
export function applyTileLiftShift(element: HTMLElement | null | undefined, container?: Element | null) {
  if (!element) return
  const style = getComputedStyle(element)
  const amount = parseFloat(style.getPropertyValue('--tile-lift-amount')) || 0
  const scale = 1 + ((parseFloat(style.getPropertyValue('--tile-lift-scale')) || 1) - 1) * amount
  const rise = (parseFloat(style.getPropertyValue('--tile-lift')) || 0) * amount
  const box = element.getBoundingClientRect()
  const margin = 8
  const header = document.querySelector<HTMLElement>('header.widescreen-header')
  const headerBottom = header ? header.getBoundingClientRect().bottom : (window.innerWidth > 1024 ? 84 : 0)
  const gridRect = container?.getBoundingClientRect()
  const bounds: RectBounds = {
    left: Math.max(margin, gridRect ? gridRect.left : margin),
    right: Math.min(window.innerWidth - margin, gridRect ? gridRect.right : window.innerWidth - margin),
    top: Math.max(margin, headerBottom + margin),
    bottom: window.innerHeight - margin
  }
  const { x, y } = tileLiftShift(box, bounds, scale, rise)
  const shadow = Math.round(Math.max(amount, Math.min(1, Math.hypot(x, y) / 24)) * 1000) / 1000
  element.style.setProperty('--tile-lift-x', `${x}px`)
  element.style.setProperty('--tile-lift-y', `${y}px`)
  element.style.setProperty('--tile-lift-dur', `${tileLiftDuration(x, y)}ms`)
  element.style.setProperty('--tile-lift-shadow-amount', `${shadow}`)
}
