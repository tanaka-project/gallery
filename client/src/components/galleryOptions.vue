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
const { square } = useGalleryLayout()
const open = ref(false)
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const route = useRoute()
const blurredLetters = computed(() => ratingOptions
  .filter((option) => blurredRatings.value.includes(option.value))
  .map((option) => option.danbooru.toUpperCase()))
const label = computed(() => `Gallery appearance: ${square.value ? 'square' : 'original'} previews, ` +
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
      class="options-trigger"
      :aria-expanded="open"
      :aria-label="label"
      :title="label"
      @click="open = !open"
    >
      <img :src="layoutIcon" alt="">
      <span class="options-shape" :class="{ 'options-shape-square': square }" aria-hidden="true" />
      <span v-if="blurredLetters.length" class="options-blur">
        <RatingStateIcon state="blur" />
        {{ blurredLetters.join('') }}
      </span>
    </button>
    <PopTransition origin="100% 0%">
      <div v-if="open" class="options-popout" role="group" aria-label="Gallery appearance">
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

.options-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  padding: 0 0.85rem;
  border: 0;
  border-radius: 999px;
  background: hsl(var(--compl) / 88%);
  color: hsl(var(--neutral-light));
  font-size: 0.75rem;
  font-weight: 800;
}

.options-trigger:hover,
.options-trigger[aria-expanded='true'] {
  background: hsl(var(--compl));
}

.options-trigger img {
  width: 1.1rem;
  height: 1.1rem;
}

/* Original previews draw as a tall tile, square ones as a square. */
.options-shape {
  width: 0.6rem;
  height: 0.85rem;
  border: 2px solid currentColor;
  border-radius: 3px;
  transition: height 200ms var(--gallery-ease);
}

.options-shape-square {
  height: 0.6rem;
}

.options-blur {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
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
  border: 1px solid hsl(var(--line));
  border-radius: var(--radius-m);
  background: hsl(var(--compl-dark) / 97%);
  backdrop-filter: blur(12px);
  box-shadow: var(--shadow-float);
  color: hsl(var(--neutral-light));
}
</style>
