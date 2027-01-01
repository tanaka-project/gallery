<script setup lang="ts">
import { computed, useId } from 'vue'
import { useRoute } from 'vue-router'
import { noteLevel, noteLevels, notePreview, shownNoteLevel, scrubber } from '@/components/gallery/galleryAppearance'
import { useTimelineMode, timelineHeight, timelineHeightRange, timelineSquare, timelineLayout, narrowTimeline } from '@/modules/timeline'
import { liveColumns, useGalleryLayout } from '@/modules/galleryLayout'
import { blurredRatings, revealBlurred } from '@/modules/preferences'
import { postPeekEnabled } from '@/modules/postPeek'
import { keyCaps, shortcut } from '@/modules/shortcuts'

// Thumbnail size, shape and blurred ratings for every post grid, in the
// appearance popout. Pools show only the blur, which they share with Posts.
defineProps<{ poolPreviews?: boolean }>()
const { square, columns, range, setColumns, mobile } = useGalleryLayout()
const id = useId()
const route = useRoute()
const timeline = useTimelineMode()
const levels = computed(() => noteLevels.map((name, i) => i !== 2 ? name
  : route.name === 'pool' ? '+ Page numbers' : route.name === 'favorites' ? '+ Dates & numbers' : name))
const shape = computed({
  get: () => timeline.value ? timelineSquare.value : square.value,
  set: (value: boolean) => { (timeline.value ? timelineSquare : square).value = value }
})

// The slider steps through the column counts that fit the grid, larger
// thumbnails to the right. Dragging moves the grid through the fractions in
// between and releasing settles on the nearest count.
const steps = computed(() => range.value.max - range.value.min)
const shown = computed(() => liveColumns.value ?? columns.value)
const count = computed(() => Math.max(1, Math.round(shown.value)))
const valueText = computed(() => `${count.value} per row`)

// The slider settles on whole steps; the grid follows it in between.
const settled = computed({
  get: () => range.value.max - columns.value,
  set: (next: number) => setColumns(range.value.max - next)
})
function live(next: number | undefined) {
  liveColumns.value = next === undefined ? undefined : range.value.max - next
}

const shapes = computed(() => [{ value: false, label: timeline.value ? 'Justified' : 'Original' }, { value: true, label: 'Square' }])
const onOff = [{ value: false, label: 'Off' }, { value: true, label: 'On' }]

// B shows every blurred rating for a while; the button names its key where
// keys work, which leaves out the phone.
const revealCaps = computed(() => {
  const key = mobile?.value ? undefined : shortcut('reveal').keys[0]
  return key ? keyCaps(key) : []
})
</script>

<template>
  <div class="gallery-appearance">
    <template v-if="!poolPreviews">
      <div v-if="timeline && !narrowTimeline" class="appearance-size">
        <span class="appearance-title" aria-hidden="true">Layout</span>
        <PreferenceChoice v-model="timelineLayout" label="Layout" :options="['Side by side', 'Full width']" />
      </div>
      <div class="appearance-size">
        <div class="appearance-head">
          <span :id="`${id}-size`" class="appearance-title">Thumbnails</span>
          <span v-if="!timeline" class="appearance-count" aria-hidden="true">{{ valueText }}</span>
        </div>
        <RangeSlider v-if="timeline" v-model="timelineHeight" continuous :min="timelineHeightRange.min" :max="timelineHeightRange.max"
          :labelledby="`${id}-size`" :value-text="`${Math.round(timelineHeight)} pixels tall`" />
        <RangeSlider v-else
          v-model="settled"
          :max="Math.max(1, steps)"
          dots
          drag-preview-only
          :disabled="steps < 1"
          :labelledby="`${id}-size`"
          :value-text="valueText"
          @live="live"
        />
      </div>
      <div class="appearance-row">
        <span :id="`${id}-shape`" class="appearance-title">Shape</span>
        <StateSwitch
          v-model="shape"
          :options="shapes"
          :labelledby="`${id}-shape`"
        >
          <template #icon="{ value: shape }">
            <span class="shape-glyph" :class="{ 'shape-glyph-square': shape, 'landscape': timeline && !shape }" aria-hidden="true" />
          </template>
        </StateSwitch>
      </div>
      <template v-if="route.name === 'posts' || route.name === 'favorites' || route.name === 'pool'">
        <div class="appearance-row">
          <span :id="`${id}-scrubber`" class="appearance-title">Timeline</span>
          <StateSwitch v-model="scrubber" :options="onOff" :labelledby="`${id}-scrubber`" />
        </div>
        <div class="appearance-size">
          <div class="appearance-head">
            <span :id="`${id}-notes`" class="appearance-title">Margin notes</span>
            <span class="appearance-count" aria-hidden="true">{{ levels[shownNoteLevel] }}</span>
          </div>
          <RangeSlider v-model="noteLevel" :max="noteLevels.length - 1" dots drag-preview-only @live="notePreview = $event"
            :labelledby="`${id}-notes`" :value-text="levels[shownNoteLevel]" />
        </div>
      </template>
    </template>
    <div class="appearance-blur">
      <span :id="`${id}-blur`" class="appearance-title">{{ poolPreviews ? 'Blur pool previews' : 'Blur' }}</span>
      <BlurCurtain
        v-model="blurredRatings"
        :revealed="revealBlurred"
        :labelledby="`${id}-blur`"
        :note="revealBlurred && blurredRatings.length ? 'Showing everything for now' : undefined"
      />
      <button
        type="button"
        class="button button-quiet button-s appearance-reveal"
        :disabled="!blurredRatings.length"
        @click="revealBlurred = !revealBlurred"
      >
        {{ revealBlurred ? 'Blur again' : 'Unblur all for now' }}
        <kbd v-for="cap in revealCaps" :key="cap">{{ cap }}</kbd>
      </button>
    </div>
    <div v-if="!poolPreviews && !mobile" class="appearance-row">
      <span :id="`${id}-peek`" class="appearance-title">Details on hover</span>
      <StateSwitch v-model="postPeekEnabled" :options="onOff" :labelledby="`${id}-peek`" />
    </div>
  </div>
</template>

<style scoped>
.gallery-appearance {
  display: grid;
  gap: var(--space-4);
}

.appearance-size,
.appearance-blur {
  display: grid;
  gap: var(--space-2);
}

.appearance-head,
.appearance-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.appearance-count {
  white-space: nowrap;
  font-size: var(--type-control-m);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

/* Original previews draw as a tall tile, square ones as a square, as in the
   pill that opens these controls. */
.shape-glyph {
  box-sizing: border-box;
  width: 0.65rem;
  height: 0.85rem;
  border: 1.5px solid currentColor;
  border-radius: calc(var(--radius-xs) / 2);
}

.shape-glyph.landscape { width: 0.85rem; height: 0.65rem; }
.shape-glyph-square {
  width: 0.78rem;
  height: 0.78rem;
}

.appearance-title {
  color: hsl(var(--text-muted));
  font-size: var(--type-label);
  font-weight: 700;
}

.appearance-reveal {
  justify-self: start;
  gap: 0.4rem;
}
</style>
