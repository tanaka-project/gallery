import { computed } from 'vue'
import { useMediaQuery, useSessionStorage } from '@vueuse/core'
import { useRoute } from 'vue-router'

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
