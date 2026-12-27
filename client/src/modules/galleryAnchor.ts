import type { GalleryPosition } from './galleryLayout'

// Keep a manual mark on screen across different tile sizes and viewports.
// Ordinary history and return stops retain their exact pixel offsets.
export function anchorOffset(position: Pick<GalleryPosition, 'offset' | 'within'>,
  tileHeight: number, header: number, viewport: number) {
  const { offset, within } = position
  if (within === undefined) return offset
  const mark = within * tileHeight
  const y = offset + mark
  const bottom = viewport - (header ? 24 : 96)
  if (y >= header && y <= bottom) return offset
  return (header + Math.max(header, bottom)) / 2 - mark
}
