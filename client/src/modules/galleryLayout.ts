import { computed, inject, ref } from 'vue'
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
  const width = computed(() => gridWidth.value || Math.max(0, document.documentElement.clientWidth - 32))
  const columns = computed(() => columnCount(width.value, size.value, gap.value))
  const range = computed(() => columnRange(width.value, gap.value))
  function setColumns(count: number) {
    size.value = sizeForColumns(width.value, gap.value, count)
  }
  return { size, square, gap, mobile, columns, range, setColumns }
}

/** The width of the grid on screen, measured by `PostList`. */
export const gridWidth = ref(0)

/**
 * A column count between whole steps while a pinch or the size slider moves.
 * The grid follows it and keeps its tiles at that width, clipping the column
 * at each edge; releasing settles on a whole count.
 */
export const liveColumns = ref<number>()

export interface GalleryPosition {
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
  top: number
  width: number
  height: number
}

export const thumbnailRange = { min: 100, max: 640 }

// The stored size is the widest a tile may be; the grid fits as many columns
// as that allows and stretches them to the width. Sizes between two counts
// draw the same grid, so the controls step through counts instead.
export function columnCount(width: number, size: number, gap: number) {
  return Math.max(1, Math.floor((width + gap) / (size + gap)))
}

/** The column counts the thumbnail size range allows at this width. */
export function columnRange(width: number, gap: number) {
  const max = columnCount(width, thumbnailRange.min, gap)
  return { min: Math.min(max, columnCount(width, thumbnailRange.max, gap)), max }
}

/** A size in the middle of a column count's span, so small resizes keep it. */
export function sizeForColumns(width: number, gap: number, count: number) {
  const column = (n: number) => (width - gap * (n - 1)) / n
  const size = (column(count) + column(count + 1)) / 2
  return Math.round(Math.max(thumbnailRange.min, Math.min(thumbnailRange.max, size)))
}

export function masonry(entries: GalleryEntry[], width: number, size: number, gap: number, square: boolean, live?: number) {
  // A live count draws whole columns as wide as that fraction of the width
  // allows, centred, so the outer ones run past the edges.
  const span = live ?? Math.max(1, Math.min(entries.length, columnCount(width, size, gap)))
  const count = Math.max(1, Math.ceil(span - 0.001))
  const columnWidth = Math.max(0, (width - gap * (span - 1)) / span)
  const offset = live === undefined ? 0 : (width - count * columnWidth - gap * (count - 1)) / 2
  const columns = Array.from({ length: count }, () => [] as Tile[])
  const bottoms = columns.map(() => 0)
  const tiles = entries.map((entry, index): Tile => {
    const column = bottoms.indexOf(Math.min(...bottoms))
    const { width, height } = entry.post.dimensions
    const ratio = !square && width > 0 && height > 0 ? height / width : 1
    const tile = {
      ...entry, index, left: offset + column * (columnWidth + gap), top: bottoms[column],
      width: columnWidth, height: columnWidth * ratio
    }
    columns[column].push(tile)
    bottoms[column] += tile.height + gap
    return tile
  })
  return { columns, tiles, height: Math.max(0, ...bottoms) - (tiles.length ? gap : 0) }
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
