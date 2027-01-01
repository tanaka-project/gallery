import { computed, ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import type { Post } from '@/modules/safebooru'
import type { SearchRating } from '@/modules/searchQuery'

function legacyBlur() {
  try {
    return localStorage.getItem('tanaka-blur-explicit') !== 'false'
  } catch {
    return true
  }
}

/**
 * Ratings whose thumbnails stay blurred until hovered, set in the gallery
 * appearance control. Which ratings a search includes is its own choice.
 */
export const blurredRatings = useLocalStorage<SearchRating[]>('tanaka-blurred-ratings', legacyBlur() ? ['explicit'] : [])

/** Omit hidden, removed and other pictureless posts from main gallery results. */
export const hidePictureless = useLocalStorage('tanaka-hide-pictureless', true)

/** Which gallery opens on a fresh visit while signed in. */
export const startPage = useLocalStorage<'posts' | 'feed'>('tanaka-start-page', 'posts')

/**
 * `b` shows the blurred ratings until pressed again, like Danbooru's
 * blacklist toggle. It leaves the saved blur choice alone.
 */
export const revealBlurred = ref(false)
/** The ratings blurred on screen right now. */
export const shownBlurredRatings = computed(() => revealBlurred.value ? [] : blurredRatings.value)

export function blurred(post: Pick<Post, 'rating'>) {
  return shownBlurredRatings.value.includes(post.rating)
}

export function setRatingBlur(rating: SearchRating, blur: boolean) {
  const others = blurredRatings.value.filter((value) => value !== rating)
  blurredRatings.value = blur ? [...others, rating] : others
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
