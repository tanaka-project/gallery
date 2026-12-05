import { useLocalStorage } from '@vueuse/core'
import type { Post } from '@/modules/safebooru'

/** Explicit thumbnails are blurred until hovered, unless the viewer turns this off. */
export const blurExplicit = useLocalStorage('tanaka-blur-explicit', true)

export function blurred(post: Pick<Post, 'rating'>) {
  return blurExplicit.value && post.rating === 'explicit'
}

// Danbooru serves square-bounded variants beside the 180px preview: 360px
// JPEG and 720px WebP. Other boards keep their own preview.
const donmaiPreview = /^(https:\/\/cdn\.donmai\.us\/)180x180\/(.+)\.jpg$/

export function thumbnail(post: Pick<Post, 'files'>, size: 'small' | 'medium' = 'small') {
  const preview = post.files.preview
  const match = preview?.match(donmaiPreview)
  if (match) return size === 'medium' ? `${match[1]}720x720/${match[2]}.webp` : `${match[1]}360x360/${match[2]}.jpg`
  return preview ?? post.files.sample
}

/** Falls back to the board's own preview when a larger variant is missing. */
export function thumbnailFallback(post: Pick<Post, 'files'>) {
  return (event: Event) => {
    const image = event.target as HTMLImageElement
    const preview = post.files.preview
    if (preview && image.src !== preview) image.src = preview
  }
}

// Danbooru's CDN refuses images requested without a Referer, while yande.re
// and others redirect hotlinks that carry a foreign one.
export function mediaReferrer(url?: string): ReferrerPolicy {
  try {
    if (url && new URL(url).hostname.endsWith('donmai.us')) return 'strict-origin'
  } catch {
    // Fall through to sending nothing.
  }
  return 'no-referrer'
}
