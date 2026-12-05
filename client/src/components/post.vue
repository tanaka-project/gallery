<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { Fidelity, CensorCriteria } from '@/types/common'
import type { Post } from '@/modules/safebooru'
import { mediaReferrer } from '@/modules/preferences'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    data: Post
    fidelity?: Fidelity
    censor?: CensorCriteria
    revealed?: boolean
    crop?: boolean
    to: RouteLocationRaw
    navigate?: (event: MouseEvent) => void
  }>(),
  {
    fidelity: Fidelity.Preview,
    censor: () => ({
      ratings: ['questionable', 'explicit'],
      spoilers: true
    })
  }
)

const isCensored = computed(() => {
  // Revealed explicitly
  if (props.revealed) return false
  const criteria = props.censor
  // If no criteria provided, assume uncensored
  if (!criteria) return false
  // Check by censor criteria
  if (criteria.ratings?.includes(props.data.rating)) return true
  if (criteria.spoilers && props.data.tags.meta?.includes('spoiler'))
    return true
  if (criteria.tags?.some((tag) => props.data.tags.all.includes(tag)))
    return true
  // No match, resolve uncensored
  return false
})

const sampleFailed = ref(false)
const loaded = ref(false)
const error = ref(false)
const source = computed(() => {
  const preferred = props.data.files[props.fidelity]
  return !sampleFailed.value && preferred && !/\.(?:mp4|webm)(?:[?#]|$)/i.test(preferred)
    ? preferred : props.data.files.preview
})
watch(() => props.data, () => { sampleFailed.value = false })
watch(source, () => { error.value = false; loaded.value = false })

function failed() {
  if (!sampleFailed.value && props.data.files.preview && source.value !== props.data.files.preview) {
    sampleFailed.value = true
  } else error.value = true
}

const aspect = computed(() => {
  const { width, height } = props.data.dimensions
  return props.crop || !(width > 0 && height > 0) ? '1 / 1' : `${width} / ${height}`
})
</script>

<template>
  <RouterLink v-slot="{ href, navigate }" :to="props.to" custom>
    <a
      v-bind="$attrs"
      :href="href"
      :aria-label="`Open post #${props.data.id}`"
      class="post-container"
      :style="{ aspectRatio: aspect }"
      @click="props.navigate ? props.navigate($event) : navigate($event)"
    >
      <img
        v-if="source && !error"
        :key="source"
        :src="source"
        :referrerpolicy="mediaReferrer(source)"
        alt=""
        decoding="async"
        draggable="false"
        :class="['post-image', { ready: loaded, 'post-image-censored': isCensored }]"
        @load="loaded = true"
        @error="failed"
      >
      <span v-else class="unavailable">Preview unavailable</span>
    </a>
  </RouterLink>
</template>

<style scoped>
.post-container {
  display: block;
  color: inherit;
  text-decoration: none;
  position: relative;
  overflow: hidden;
  background-color: hsl(var(--compl-dark));
}

.post-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity 200ms var(--gallery-ease), filter 200ms;
}
.post-image.ready { opacity: 1; }
.post-image-censored:not(:hover) { filter: blur(10px); }

.unavailable {
  display: grid;
  place-items: center;
  height: 100%;
  padding: 0.6rem;
  font-size: 0.75rem;
  text-align: center;
}

@media (prefers-reduced-motion: reduce) {
  .post-image { transition: none; }
}
</style>
