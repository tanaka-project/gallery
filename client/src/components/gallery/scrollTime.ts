import type { Tile } from '@/modules/galleryLayout'

// Average the step function of post timestamps over a short vertical window.
// Unlike a time-based spring this is reversible and stops with the scroll.
export function scrollTime(screen: Tile[], line: number, height: number, value = (tile: Tile) => Date.parse(tile.post.createdAt ?? '')) {
  const radius = Math.max(1, Math.min(360, height * .35))
  const from = line - radius
  const to = line + radius
  let previous: number | undefined
  let cursor = from
  let total = 0
  for (const tile of screen.slice().sort((a, b) => a.top - b.top || a.index - b.index)) {
    if (tile.top > to) break
    const time = value(tile)
    if (!Number.isFinite(time)) continue
    const boundary = Math.max(from, tile.top)
    total += (previous ?? time) * (boundary - cursor)
    cursor = boundary
    previous = time
  }
  if (previous === undefined) return
  return (total + previous * (to - cursor)) / (2 * radius)
}
