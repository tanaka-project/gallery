import { computed } from 'vue'
import { useLocalStorage } from '@vueuse/core'

export const scrubber = useLocalStorage('tanaka-gallery-scrubber', true, { writeDefaults: false })
export const noteLevels = ['Off', 'Bookmarks', '+ Dates & scores', '+ Highlights', '+ Tag sketches']
export const noteLevel = useLocalStorage('tanaka-gallery-notes', noteLevels.length - 1, { writeDefaults: false })
export const showBookmarks = computed(() => noteLevel.value >= 1)
export const showDates = computed(() => noteLevel.value >= 2)
export const showHighlights = computed(() => noteLevel.value >= 3)
export const showTagArt = computed(() => noteLevel.value >= 4)
