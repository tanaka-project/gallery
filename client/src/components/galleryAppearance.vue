<script setup lang="ts">
import { useId } from 'vue'
import { thumbnailRange, useGalleryLayout } from '@/modules/galleryLayout'
import { blurredRatings, setRatingBlur } from '@/modules/preferences'
import { ratingOptions } from '@/modules/searchQuery'

// Thumbnail size, shape and blurred ratings for every post grid. The search
// form also sets blur, beside leaving ratings out of the search.
withDefaults(defineProps<{ ratings?: boolean }>(), { ratings: true })
const { size, square, mobile } = useGalleryLayout()
const id = useId()
</script>

<template>
  <div class="gallery-appearance">
    <label class="field">
      Thumbnail size
      <input v-model.number="size" type="range" :min="thumbnailRange.min" :max="thumbnailRange.max" step="1">
    </label>
    <div class="segmented" role="group" aria-label="Preview shape">
      <button type="button" :aria-pressed="!square" @click="square = false">Original</button>
      <button type="button" :aria-pressed="square" @click="square = true">Square</button>
    </div>
    <p v-if="!mobile" class="appearance-hint">Pinch on a trackpad to resize; hold Shift to change the shape.</p>
    <div v-if="ratings" class="appearance-ratings" role="group" :aria-labelledby="`${id}-blur`">
      <span :id="`${id}-blur`" class="appearance-title">Blur previews</span>
      <div v-for="option in ratingOptions" :key="option.value" class="appearance-rating">
        <span :id="`${id}-${option.value}`">{{ option.label }}</span>
        <div class="segmented appearance-modes" role="radiogroup" :aria-labelledby="`${id}-${option.value}`">
          <button
            type="button"
            role="radio"
            :aria-checked="blurredRatings.includes(option.value)"
            @click="setRatingBlur(option.value, true)"
          >
            <RatingStateIcon state="blur" /> Blur
          </button>
          <button
            type="button"
            role="radio"
            :aria-checked="!blurredRatings.includes(option.value)"
            @click="setRatingBlur(option.value, false)"
          >
            <RatingStateIcon state="on" /> On
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gallery-appearance {
  display: grid;
  gap: 0.9rem;
}

.gallery-appearance .field input {
  margin-block: 0.35rem;
}

.appearance-hint {
  margin: -0.35rem 0 0;
  color: hsl(var(--text-muted));
  font-size: 0.72rem;
}

.appearance-ratings {
  display: grid;
  gap: 0.3rem;
}

.appearance-title {
  color: hsl(var(--text-muted));
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.appearance-rating {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.78rem;
  font-weight: 700;
}

.appearance-modes {
  flex: none;
  padding: 0.2rem;
}

.appearance-modes > button {
  gap: 0.25rem;
  min-height: 1.85rem;
  min-width: 3.4rem;
  padding: 0.2rem 0.55rem;
  font-size: 0.7rem;
}

.appearance-modes > [aria-checked='true'] {
  background: var(--primary-gradient);
  color: #fff;
}
</style>
