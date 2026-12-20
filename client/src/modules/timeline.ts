import { computed } from 'vue'
import { useMediaQuery, useSessionStorage } from '@vueuse/core'
import { useRoute } from 'vue-router'
import { searchKey, type Visit } from '@/modules/activity'

export const historyViews = ['Timeline', 'Posts', 'Searches'] as const
export const historyView = useSessionStorage<typeof historyViews[number]>('tanaka-history-view', 'Timeline')
export const timelineSquare = useSessionStorage('tanaka-timeline-square', false)
export const timelineLayout = useSessionStorage('tanaka-timeline-layout', 'Side by side')
export const narrowTimeline = useMediaQuery('(max-width: 700px)')
// Thumbnail height in pixels, for the appearance slider and the wheel.
export const timelineHeightRange = { min: 64, max: 600 }
const desktopHeight = useSessionStorage('tanaka-timeline-height', 138)
const mobileHeight = useSessionStorage('tanaka-timeline-mobile-height', 138)
export const timelineHeight = computed({
  get: () => narrowTimeline.value ? mobileHeight.value : desktopHeight.value,
  set: (value: number) => { (narrowTimeline.value ? mobileHeight : desktopHeight).value = value }
})
export function useTimelineMode() {
  const route = useRoute()
  return computed(() => route.name === 'recents' && historyView.value === 'Timeline')
}

export interface ConsolidatedVisit extends Visit {
  /** All underlying server visit tokens merged into this displayed entry. */
  visitIds: string[]
  /** Earliest timestamp in this entry (for showing time ranges like 17:10–17:22). */
  since: string
}

const consolidationWindowMs = 30 * 60 * 1000

function localDayKey(iso: string) {
  const date = new Date(iso)
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function earliestTimestamp(visit: Visit) {
  let minTime = new Date(visit.at).getTime()
  let minIso = visit.at
  if (visit.search?.seenAt) {
    const t = new Date(visit.search.seenAt).getTime()
    if (Number.isFinite(t) && t < minTime) { minTime = t; minIso = visit.search.seenAt }
  }
  for (const post of visit.posts) {
    if (!post.seenAt) continue
    const t = new Date(post.seenAt).getTime()
    if (Number.isFinite(t) && t < minTime) { minTime = t; minIso = post.seenAt }
  }
  return minIso
}

function sameVisitContext(a: Visit, b: Visit) {
  if (a.source !== b.source) return false
  if (a.search || b.search) {
    return Boolean(a.search && b.search && searchKey(a.search) === searchKey(b.search))
  }
  switch (a.source) {
    case 'album':
      return Boolean(a.sourceId) && a.sourceId === b.sourceId
    case 'shared-album':
      return Boolean(a.shareToken) && a.shareToken === b.shareToken
    case 'pool':
      return Boolean(a.sourceId) && a.sourceId === b.sourceId && a.posts[0]?.board === b.posts[0]?.board
    case 'posts':
      return a.posts[0]?.board === b.posts[0]?.board
    default:
      return true
  }
}

/**
 * Merges adjacent same-day, same-context visits within a rolling 30-minute
 * window into a single timeline entry, deduplicating posts (newest kept) and
 * preserving all underlying visit tokens for selection and removal.
 */
export function consolidateVisits(visits: Visit[], windowMs = consolidationWindowMs): ConsolidatedVisit[] {
  const result: ConsolidatedVisit[] = []
  for (const visit of visits) {
    const since = earliestTimestamp(visit)
    const previous = result[result.length - 1]
    if (
      previous
      && localDayKey(previous.at) === localDayKey(visit.at)
      && Math.abs(new Date(previous.since).getTime() - new Date(visit.at).getTime()) <= windowMs
      && sameVisitContext(previous, visit)
    ) {
      previous.visitIds.push(visit.visit)
      if (new Date(since).getTime() < new Date(previous.since).getTime()) previous.since = since
      const seen = new Set(previous.posts.map((post) => `${post.board}:${post.postId}`))
      for (const post of visit.posts) {
        const key = `${post.board}:${post.postId}`
        if (!seen.has(key)) {
          seen.add(key)
          previous.posts.push(post)
        }
      }
      continue
    }
    result.push({
      ...visit,
      posts: [...visit.posts],
      visitIds: [visit.visit],
      since
    })
  }
  return result
}
