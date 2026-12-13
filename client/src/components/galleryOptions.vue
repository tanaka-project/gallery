<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { useRoute } from 'vue-router'
import { useGalleryLayout } from '@/modules/galleryLayout'
import { blurredRatings } from '@/modules/preferences'
import { ratingOptions } from '@/modules/searchQuery'
import layoutIcon from '@/assets/gallery/layout.svg'

// A compact state of the grid's appearance beside a page title. It opens the
// gallery appearance controls in a popout.
const { square, columns } = useGalleryLayout()
const open = ref(false)
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const route = useRoute()
const blurredLetters = computed(() => ratingOptions
  .filter((option) => blurredRatings.value.includes(option.value))
  .map((option) => option.danbooru.toUpperCase()))
const label = computed(() => `Gallery appearance: ${columns.value} per row, ${square.value ? 'square' : 'original'} previews, ` +
  (blurredLetters.value.length ? `${blurredLetters.value.length} blurred ${blurredLetters.value.length === 1 ? 'rating' : 'ratings'}` : 'nothing blurred'))

function close(restoreFocus = false) {
  open.value = false
  if (restoreFocus) trigger.value?.focus()
}
onClickOutside(root, () => close())
watch(() => route.fullPath, () => close())
</script>

<template>
  <div ref="root" class="gallery-options" @keydown.esc.stop="close(true)">
    <button
      ref="trigger"
      type="button"
      class="trigger glass options-trigger"
      :aria-expanded="open"
      :aria-label="label"
      :data-tip="label"
      @click="open = !open"
    >
      <img :src="layoutIcon" alt="">
      <span class="options-shape" :class="{ 'options-shape-square': square, 'options-shape-wide': columns > 9 }" aria-hidden="true">{{ columns }}</span>
      <span v-if="blurredLetters.length" class="options-blur">
        <RatingStateIcon state="blur" />
        {{ blurredLetters.join('') }}
      </span>
    </button>
    <PopTransition origin="100% 0%">
      <div v-if="open" class="options-popout glass-rim" role="group" aria-label="Gallery appearance">
        <GalleryAppearance />
      </div>
    </PopTransition>
  </div>
</template>

<style scoped>
.gallery-options {
  position: relative;
  justify-self: end;
}


.options-trigger img {
  width: 1.1rem;
  height: 1.1rem;
}

/* The tiles in a row: the count drawn inside a tall tile for original
   previews, or inside a square. */
.options-shape {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: 0.95rem;
  height: 1.25rem;
  border: 2px solid currentColor;
  border-radius: calc(var(--radius-xs) * 0.7);
  font-size: 0.62rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  transition: width var(--dur-snap) var(--ease-out-soft), height var(--dur-snap) var(--ease-out-soft);
}

.options-shape-square {
  width: 1.1rem;
  height: 1.1rem;
}

/* Two digits widen both shapes just enough to sit inside the border; the
   tall one keeps its height over width so the shapes still read apart. */
.options-shape-wide {
  width: 1.15rem;
  height: 1.4rem;
  font-size: 0.6rem;
  letter-spacing: -0.04em;
}

.options-shape-wide.options-shape-square {
  width: 1.3rem;
  height: 1.3rem;
}

.options-blur {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding-inline-start: 0.5rem;
  border-inline-start: 1px solid hsl(var(--neutral-light) / 20%);
  letter-spacing: 0.04em;
}

.options-popout {
  position: absolute;
  z-index: 40;
  top: calc(100% + 0.5rem);
  right: 0;
  box-sizing: border-box;
  width: min(19rem, calc(100vw - 2rem));
  padding: 1.1rem;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
}
</style>
