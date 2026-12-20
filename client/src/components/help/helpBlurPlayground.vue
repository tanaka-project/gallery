<script setup lang="ts">
import { computed, ref } from 'vue'
import { controls, holdDelay, hoverDelay } from '@/modules/controls'
import { revealBlurred } from '@/modules/preferences'
import type { Post as PostData } from '@/modules/safebooru'
import type { SearchRating } from '@/modules/searchQuery'
import twilightUrl from '@/assets/twilight.svg'
import HelpKey from '@/components/help/helpKey.vue'
import Post from '@/components/post.vue'
import RatingStrip from '@/components/ratingStrip.vue'

// Interactive playground using a real Post tile and RatingStrip (bound to local
// demo state so experimenting here never alters the user's actual preferences).
const demoBlurred = ref<SearchRating[]>(['questionable', 'explicit'])
const localReveal = ref(false)

const samplePost: PostData = {
  id: 420727,
  md5: 'tanaka-help-sample',
  rating: 'questionable',
  votes: { up: 0, down: 0, score: 42 },
  files: { preview: twilightUrl, sample: twilightUrl, full: twilightUrl },
  dimensions: { width: 1200, height: 1200, previewWidth: 400, previewHeight: 400 },
  tagCount: { all: 4, character: 1, general: 3 },
  tags: {
    all: ['tanaka', 'twilight', 'river', 'scenery'],
    character: ['tanaka'],
    general: ['twilight', 'river', 'scenery']
  }
}

const censor = computed(() => ({
  ratings: demoBlurred.value,
  spoilers: true
}))

const sampleIsBlurred = computed(() => demoBlurred.value.includes('questionable'))
const revealed = computed(() => revealBlurred.value || localReveal.value)

const statusText = computed(() => {
  if (!sampleIsBlurred.value) return 'Questionable is shown. Toggle it in the strip below to blur this tile.'
  if (revealBlurred.value) return 'Unblurred globally. Press the reveal key again to re-blur.'
  if (localReveal.value) return 'Revealed for now. Tap the tile again to blur.'
  if (controls.value.mouseReveal === 'Hover') {
    return `Sample rated Questionable. Rest your pointer on the tile (${hoverDelay.value} ms) or press the reveal key.`
  }
  if (controls.value.mouseReveal === 'Hold') {
    return `Sample rated Questionable. Hold the mouse button on the tile (${holdDelay.value} ms) or press the reveal key.`
  }
  return 'Sample rated Questionable. Mouse reveal is off in Controls, so use the reveal key or toggle the strip.'
})

function onTileClick(event: MouseEvent) {
  event.preventDefault()
  if (sampleIsBlurred.value && !revealBlurred.value) {
    localReveal.value = !localReveal.value
  }
}
</script>

<template>
  <div class="blur-playground card">
    <div class="blur-tile">
      <Post
        :data="samplePost"
        :censor="censor"
        :revealed="revealed"
        :to="{ name: 'help', hash: '#app' }"
        :navigate="onTileClick"
        label="Sample Questionable post tile"
      />
    </div>

    <div class="blur-copy">
      <p class="blur-status">{{ statusText }}</p>
      <div class="blur-strip">
        <RatingStrip
          v-model="demoBlurred"
          kind="blur"
          :revealed="revealBlurred"
          :note="revealBlurred && demoBlurred.length ? 'Showing everything for now' : undefined"
        />
      </div>
      <div class="blur-actions">
        <button
          type="button"
          class="button button-m"
          :disabled="!demoBlurred.length"
          :aria-pressed="revealBlurred"
          @click="revealBlurred = !revealBlurred"
        >
          {{ revealBlurred ? 'Blur again' : 'Unblur all for now' }}
          <HelpKey id="reveal" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.blur-playground {
  display: grid;
  grid-template-columns: 11.5rem minmax(0, 1fr);
  align-items: center;
  gap: var(--space-4);
}

.blur-tile {
  width: 100%;
  border-radius: var(--radius-s);
  overflow: hidden;
}

.blur-copy {
  display: grid;
  gap: var(--space-3);
}

.blur-status {
  margin: 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  line-height: 1.5;
}

.blur-strip {
  max-width: 18rem;
}

.blur-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

@media (max-width: 560px) {
  .blur-playground {
    grid-template-columns: minmax(0, 1fr);
  }
  .blur-tile {
    max-width: 12rem;
  }
}
</style>
