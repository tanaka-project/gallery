import { computed, ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'

export const scrubber = useLocalStorage('tanaka-gallery-scrubber', true, { writeDefaults: false })
export const noteLevels = ['Off', 'Bookmarks', '+ Dates & scores', '+ Highlights', '+ Tag sketches']
export const noteLevel = useLocalStorage('tanaka-gallery-notes', 3, { writeDefaults: false })
export const notePreview = ref<number>()
export const shownNoteLevel = computed(() => Math.round(notePreview.value ?? noteLevel.value))
export const showBookmarks = computed(() => shownNoteLevel.value >= 1)
export const showDates = computed(() => shownNoteLevel.value >= 2)
export const showHighlights = computed(() => shownNoteLevel.value >= 3)
export const showTagArt = computed(() => shownNoteLevel.value >= 4)

// Lazy until first use. Both controls can be hidden without destroying
// the current search's private marks, return anchor or in-flight writes.
export function useChapterMount() {
  return computed<boolean>(mounted => mounted || scrubber.value || showBookmarks.value)
}
