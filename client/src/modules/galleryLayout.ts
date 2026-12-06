import { computed, inject } from 'vue'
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
  return { size, square, gap, mobile }
}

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

export function masonry(entries: GalleryEntry[], width: number, size: number, gap: number, square: boolean) {
  const count = Math.max(1, Math.min(entries.length, Math.floor((width + gap) / (size + gap))))
  const columnWidth = Math.max(0, (width - gap * (count - 1)) / count)
  const columns = Array.from({ length: count }, () => [] as Tile[])
  const bottoms = columns.map(() => 0)
  const tiles = entries.map((entry, index): Tile => {
    const column = bottoms.indexOf(Math.min(...bottoms))
    const { width, height } = entry.post.dimensions
    const ratio = !square && width > 0 && height > 0 ? height / width : 1
    const tile = {
      ...entry, index, left: column * (columnWidth + gap), top: bottoms[column],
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
