import type { AlbumItem } from '@/modules/albums'

export interface CollectionAxis {
  kind: 'pool' | 'series' | 'favorites'
  count: number
  number: (board: string, id: number) => number | undefined
  dates?: number[]
  ascending: boolean
  milestones?: boolean
  oldest?: boolean
  resume?: number
}

export function favoriteAxis(items: AlbumItem[], oldest: boolean, milestones: boolean): CollectionAxis {
  const ranks = new Map(items.map((item, i) => [item.board + ':' + item.postId, i + 1]))
  const dates = items.map(item => item.timelineAt ?? NaN)
  // Device mirrors and unindexed posts can lack timestamps. Never invent dates.
  const dated = dates.length > 1 && dates.every(Number.isFinite) && Math.abs(dates[0] - dates[dates.length - 1]) >= 86400000
  return { kind: 'favorites', count: items.length, milestones, oldest, ascending: !dated || oldest,
    dates: dated ? dates : undefined, number: (board, id) => ranks.get(board + ':' + id) }
}

// Account bookmarks use a four-part JSON search signature. A string in
// position two keeps collection scopes distinct from gallery tag arrays.
export function collectionKey(kind: 'favorites' | 'pool', key: string, id?: number) {
  return JSON.stringify(['collection', kind, key, id ?? null])
}

// First item on the requested UTC day in display order, or the nearest
// populated day across a gap. Ranks are one-based, including unavailable posts.
export function rankAt(axis: CollectionAxis, value: number) {
  const dates = axis.dates
  if (!dates) return Math.max(1, Math.min(axis.count, Math.round(value)))
  const day = (t: number) => Math.floor(t / 86400000)
  const firstOn = (target: number) => {
    let lo = 0, hi = dates.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (axis.ascending ? day(dates[mid]) < target : day(dates[mid]) > target) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const target = day(value)
  const lo = firstOn(target)
  if (lo && (lo === dates.length || Math.abs(day(dates[lo - 1]) - target) < Math.abs(day(dates[lo]) - target))) {
    return firstOn(day(dates[lo - 1])) + 1
  }
  return lo + 1
}

export function numberTicks(lower: number, upper: number, px: number, selected: number, y: number, viewport: number) {
  const step = 10 ** Math.max(0, Math.ceil(Math.log10(3 / px)))
  const result = []
  const fade = (space: number, min: number) => Math.min(1, Math.max(0, space / min - 1))
  for (let t = Math.ceil(lower / step) * step; t <= upper; t += step) {
    const distance = Math.abs(t - selected) * px
    const major = t % (step * 10) === 0
    const spacing = px * step * (major ? 10 : t % (step * 5) === 0 ? 5 : 1)
    result.push({ t, text: t, major, annual: major, monthly: false, alpha: fade(spacing, 3),
      label: fade(spacing, 14) * fade(distance, 8), top: y + (t - selected) * px + 'px',
      wave: distance / Math.max(y, viewport - y, 1), curve: (1 + Math.cos(Math.PI * Math.min(1, distance / 36))) / 2 })
  }
  return result
}

// Count each calendar interval at this zoom
// directly from the ordered timestamps, without walking every saved item.
export function tickActivity(dates: number[], ascending: boolean, t: number, next: number) {
  function before(value: number) {
    let lo = 0, hi = dates.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (dates[ascending ? mid : dates.length - 1 - mid] < value) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  return before(next) - before(t)
}
