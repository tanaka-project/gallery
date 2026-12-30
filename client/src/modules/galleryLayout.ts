import { computed, inject, onActivated, onDeactivated, onMounted, onUnmounted, reactive, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'
import { useSessionStorage } from '@vueuse/core'
import type { Post } from '@/modules/safebooru'
import { isMobileKey } from '@/types/symbols'

export interface GalleryEntry {
  post: Post
  page: number
  /** The post's board, when the grid mixes boards and the post does not carry one. */
  board?: string
}

// One instance of each setting, shared by every grid and its controls.
// VueUse 8.9 did not sync separate refs to the same key within a page; 15 does,
// but one ref per key keeps a single source of truth.
const square = useSessionStorage('tanaka-gallery-square', false)
const mobileSize = useSessionStorage('tanaka-gallery-mobile-size', 400)
const desktopSize = useSessionStorage('tanaka-gallery-desktop-size', 300)

/** Thumbnail size and shape, shared by every post grid in the session. */
export function useGalleryLayout() {
  const mobile = inject(isMobileKey)
  const size = computed({
    get: () => mobile?.value ? mobileSize.value : desktopSize.value,
    set: (value: number) => { (mobile?.value ? mobileSize : desktopSize).value = value }
  })
  const gap = computed(() => mobile?.value ? 12 : 14)
  // The controls sit outside the grid, so they count columns on the width the
  // grid last measured.
  const width = computed(() => activeGrid.value?.width() || Math.max(0, document.documentElement.clientWidth - 32))
  const range = computed(() => columnRange(width.value, gap.value, activeGrid.value?.length()))
  const columns = computed(() => Math.min(range.value.max, columnCount(width.value, size.value, gap.value)))
  function setColumns(count: number) {
    activeGrid.value?.settle(count)
  }
  return { size, square, gap, mobile, columns, range, setColumns }
}

// The appearance control lives in the app's chrome (the desktop header, the
// phone's corner), not in each page. A page with a post grid asks for it
// while it is on screen; kept-alive pages give it back when they leave.
const appearanceHosts = reactive(new Map<symbol, MaybeRefOrGetter<boolean>>())
/** Whether a page on screen shows a post grid the appearance control serves. */
export const appearanceWanted = computed(() => [...appearanceHosts.values()].some(when => toValue(when)))
/** Shows the appearance control while this page is on screen and `when` holds. */
export function useAppearanceControl(when: MaybeRefOrGetter<boolean> = true) {
  const key = Symbol('appearance')
  const show = () => { appearanceHosts.set(key, when) }
  const hide = () => { appearanceHosts.delete(key) }
  onMounted(show)
  onActivated(show)
  onDeactivated(hide)
  onUnmounted(hide)
}

// KeepAlive leaves watchers running. Only the visible grid receives previews,
// and its measurements and settle handler change hands together.
interface ResizeGrid {
  width: () => number
  length: () => number
  preview: (value: number | undefined) => void
  live: () => number | undefined
  settle: (count: number) => void
}
export const activeGrid = shallowRef<ResizeGrid>()
export const liveColumns = computed({
  get: () => activeGrid.value?.live(),
  set: (value: number | undefined) => activeGrid.value?.preview(value)
})

export interface GalleryPosition {
  within?: number
  board?: string
  id: number
  offset: number
  page: number
}

const positionPrefix = 'tanaka-gallery-position-v1:'

export function readGalleryPosition(query: string): GalleryPosition | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(positionPrefix + query) ?? 'null')
    if (value && Number.isSafeInteger(value.id) && value.id > 0 &&
        Number.isSafeInteger(value.page) && value.page > 0 && Number.isFinite(value.offset)) return value
  } catch {
    // The browser may have disabled session storage.
  }
}

/** Forgets the saved position of a search, so its next load starts at the newest page. */
export function clearGalleryPosition(query: string) {
  try {
    sessionStorage.removeItem(positionPrefix + query)
  } catch {
    // Nothing was stored, or the browser disabled session storage.
  }
}

export function writeGalleryPosition(query: string, position: GalleryPosition) {
  try {
    sessionStorage.setItem(positionPrefix + query, JSON.stringify(position))
  } catch {
    // The in-memory gallery still works without session storage.
  }
}

export interface Tile extends GalleryEntry {
  index: number
  left: number
  /** Distance from the top of the grid. */
  top: number
  /** Position in the placement's own coordinates, which stay put when posts arrive above. */
  y: number
  width: number
  height: number
}

/** Where a layout put each post, so the next layout can keep them there. */
export interface Placement {
  signature: string
  keys: string[]
  tiles: Map<string, { column: number; y: number }>
}

export const thumbnailRange = { min: 100, max: 640 }

// The stored size is the widest a tile may be; the grid fits as many columns
// as that allows and stretches them to the width. Sizes between two counts
// draw the same grid, so the controls step through counts instead.
export function columnCount(width: number, size: number, gap: number) {
  return Math.max(1, Math.floor((width + gap) / (size + gap)))
}

/** The column counts the thumbnail size range allows at this width. */
export function columnRange(width: number, gap: number, length = Infinity) {
  const max = columnCount(width, thumbnailRange.min, gap)
  const min = Math.min(max, columnCount(width, thumbnailRange.max, gap))
  return { min, max: Math.max(min, Math.min(max, length)) }
}

/** A size in the middle of a column count's span, so small resizes keep it. */
export function sizeForColumns(width: number, gap: number, count: number) {
  const column = (n: number) => (width - gap * (n - 1)) / n
  const size = (column(count) + column(count + 1)) / 2
  return Math.round(Math.max(thumbnailRange.min, Math.min(thumbnailRange.max, size)))
}

/**
 * Masonry columns, each post on the shortest one. Given the previous
 * placement at the same column width, posts already placed keep their spot,
 * new posts after them go to the shortest column as usual, and new posts
 * before them stack upward, so loading earlier pages moves nothing on screen.
 * The upper edge is then as ragged as the lower one until the layout is next
 * built afresh.
 */
export function masonry(
  entries: GalleryEntry[], width: number, size: number, gap: number, square: boolean,
  keyOf: (entry: GalleryEntry) => string, previous?: Placement, atStart = true, maxHeight = 0
) {
  const preferred = columnCount(width, size, gap)
  const count = Math.max(1, Math.min(entries.length, preferred))
  const rawColumnWidth = Math.max(0, (width - gap * (count - 1)) / count)
  const cap = maxHeight > 0 ? Math.round(maxHeight) : 0
  let columnWidth = rawColumnWidth
  // When fewer results than columns would stretch tiles wider than normal,
  // cap the extra stretch so tiles still fit within the visible viewport
  // without shrinking below the normal column width or affecting full grids.
  if (cap > 0 && entries.length > 0 && entries.length < preferred) {
    const normalWidth = Math.max(0, (width - gap * (preferred - 1)) / preferred)
    const maxRatio = entries.reduce((best, entry) => {
      const { width: w, height: h } = entry.post.dimensions
      const ratio = !square && w > 0 && h > 0 ? h / w : 1
      return Math.max(best, ratio)
    }, 0)
    if (maxRatio > 0) {
      columnWidth = Math.min(rawColumnWidth, Math.max(normalWidth, cap / maxRatio))
    }
  }
  const signature = `${count}:${columnWidth}:${gap}:${square}`
  const keys = entries.map(keyOf)
  // Paging extends an ordered run. A reorder (such as revisiting a post in
  // Recents) must move the tiles even when every key is still present.
  const offset = previous?.signature === signature ? keys.indexOf(previous.keys[0]) : -1
  const first = offset >= 0 && previous?.keys.every((key, i) => keys[offset + i] === key) ? offset : -1
  const heightOf = (entry: GalleryEntry) => {
    const { width: w, height: h } = entry.post.dimensions
    return columnWidth * (!square && w > 0 && h > 0 ? h / w : 1)
  }

  const bottoms = Array.from({ length: count }, () => 0)
  const tops = Array.from({ length: count }, () => 0)
  const placed: { column: number; y: number; height: number }[] = new Array(entries.length)
  const shortest = () => bottoms.indexOf(Math.min(...bottoms))
  if (first >= 0) {
    for (let index = first; index < entries.length; index++) {
      const kept = previous!.tiles.get(keys[index])
      if (!kept) continue
      const height = heightOf(entries[index])
      placed[index] = { ...kept, height }
      bottoms[kept.column] = Math.max(bottoms[kept.column], kept.y + height + gap)
      tops[kept.column] = Math.min(tops[kept.column], kept.y)
    }
  }
  for (let index = Math.max(0, first); index < entries.length; index++) {
    if (placed[index]) continue
    const column = shortest()
    const height = heightOf(entries[index])
    placed[index] = { column, y: bottoms[column], height }
    bottoms[column] += height + gap
  }
  if (first > 0 && atStart) stackFlush(entries.slice(0, first).map(heightOf), tops, gap, placed)
  else {
    for (let index = first - 1; index >= 0; index--) {
      const column = tops.indexOf(Math.max(...tops))
      const height = heightOf(entries[index])
      tops[column] -= height + gap
      placed[index] = { column, y: tops[column], height }
    }
  }

  const origin = -Math.min(0, ...tops)
  const columns = Array.from({ length: count }, () => [] as Tile[])
  const tiles = entries.map((entry, index): Tile => {
    const { column, y, height } = placed[index]
    const tile = { ...entry, index, left: column * (columnWidth + gap), top: y + origin, y, width: columnWidth, height }
    columns[column].push(tile)
    return tile
  })
  for (const column of columns) column.sort((a, b) => a.top - b.top)
  const placement: Placement = {
    signature, keys,
    tiles: new Map(tiles.map((tile, index) => [keys[index], { column: placed[index].column, y: tile.y }]))
  }
  const height = tiles.length ? origin + Math.max(...bottoms) - gap : 0
  return { columns, tiles, height, origin, placement }
}

/**
 * Stacks the first posts of the results above the rest so the columns end
 * level: each column takes the height it lacks below a common line, posts
 * move between columns while that brings the columns closer to it, and what
 * still differs is spread over the gaps in this block. The block arrives above
 * the screen, so nothing visible moves. `tops` holds each column's upper edge
 * and is updated.
 */
function stackFlush(heights: number[], tops: number[], gap: number, placed: { column: number; y: number; height: number }[]) {
  const total = heights.reduce((sum, height) => sum + height + gap, 0)
  let open = tops.map((_, column) => column)
  let level = 0
  for (;;) {
    level = (open.reduce((sum, column) => sum + tops[column], 0) - total) / open.length
    const next = open.filter((column) => tops[column] > level)
    if (next.length === open.length || !next.length) break
    open = next
  }
  const need = tops.map((top, column) => open.includes(column) ? top - level : 0)
  const filled = tops.map(() => 0)
  const columnOf: number[] = []
  for (let index = heights.length - 1; index >= 0; index--) {
    const left = need.map((value, column) => value - filled[column])
    const column = left.indexOf(Math.max(...left))
    filled[column] += heights[index] + gap
    columnOf[index] = column
  }
  // Moves and swaps between columns, kept while they lower the squared
  // difference from the line. A page is small enough for this to be quick.
  const cost = (column: number, change: number) => (need[column] - filled[column] - change) ** 2
  for (let pass = 0, better = true; better && pass < 12; pass++) {
    better = false
    for (let a = 0; a < heights.length; a++) {
      const from = columnOf[a]
      const size = heights[a] + gap
      for (const to of open) {
        if (to === from) continue
        if (cost(from, -size) + cost(to, size) < cost(from, 0) + cost(to, 0) - 0.5) {
          filled[from] -= size
          filled[to] += size
          columnOf[a] = to
          better = true
          break
        }
      }
      for (let b = a + 1; b < heights.length; b++) {
        const x = columnOf[a]
        const y = columnOf[b]
        if (x === y) continue
        const change = heights[b] - heights[a]
        if (cost(x, change) + cost(y, -change) < cost(x, 0) + cost(y, 0) - 0.5) {
          filled[x] += change
          filled[y] -= change
          columnOf[a] = y
          columnOf[b] = x
          better = true
        }
      }
    }
  }
  const stacks: number[][] = tops.map(() => [])
  for (let index = heights.length - 1; index >= 0; index--) stacks[columnOf[index]].push(index)
  stacks.forEach((stack, column) => {
    if (!stack.length) return
    const extra = Math.max(-gap / 2, Math.min(gap * 2, (need[column] - filled[column]) / stack.length))
    for (const index of stack) {
      tops[column] -= heights[index] + gap + extra
      placed[index] = { column, y: tops[column], height: heights[index] }
    }
  })
}

export function visibleTiles(columns: Tile[][], top: number, bottom: number) {
  return columns.flatMap((column) => {
    let start = 0
    let end = column.length
    while (start < end) {
      const middle = Math.floor((start + end) / 2)
      const tile = column[middle]
      if (tile.top + tile.height < top) start = middle + 1
      else end = middle
    }
    const visible: Tile[] = []
    for (let index = start; index < column.length && column[index].top <= bottom; index++) {
      visible.push(column[index])
    }
    return visible
  }).sort((a, b) => a.index - b.index)
}

// How far a hovered tile lifts, from 0 to 1. A tile a third of the screen
// wide or wider is big enough to read without help and stays still; smaller
// tiles lift more, up to full at a fourteenth of the screen, where the lift
// is a look at the picture rather than a nudge. The fifth power keeps the
// lift faint through the middle sizes and saves it for the smallest previews.
export function tileLift(tile: number | undefined, screenWidth: number) {
  if (!tile || !screenWidth) return 0
  const reach = Math.min(1, Math.max(0, (1 / 3 - tile / screenWidth) / (1 / 3 - 1 / 14)))
  return Math.round(reach ** 5 * 1000) / 1000
}
