<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { useImage } from '@vueuse/core'
import { Fidelity, CensorCriteria } from '@/types/common'
// @TODO: export properly from the zen-bridge package
import { type Post } from 'zen-bridge/build/module/lib/types/interfaces/data'

const props = withDefaults(
  defineProps<{
    data: Post
    fidelity?: Fidelity
    censor?: CensorCriteria
    revealed?: boolean
    crop?: boolean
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

const imageOptions = ref({
  src: props.data.files[props.fidelity] ?? ''
})

const { isLoading, error } = useImage(imageOptions)

watch(
  () => props.fidelity,
  (newSize) => {
    imageOptions.value.src = props.data.files[newSize] ?? ''
  }
)

const aspect = computed(() =>
  props.crop
    ? '1/1'
    : `${props.data.dimensions.width}/${props.data.dimensions.height}`
)
</script>

<template>
  <div
    class="post-container"
    :style="{'aspect-ratio': aspect}"
  >
    <div
      v-if="isLoading || error"
      class="skeleton"
    >
      {{ error ? 'Error' : 'Loading' }}
    </div>
    <img
      v-else
      :src="imageOptions.src"
      :class="[
        'post-image', 
        `post-image-${props.fidelity}`,
        { 'post-image-censored': isCensored }
      ]"
    >
  </div>
</template>

<style scoped>
.post-container {
  display: inline-block;
  position: relative;
  overflow: hidden;
  background-color: hsl(var(--compl-dark));
  transition: all 200ms;
}

.post-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 200ms, filter 200ms;
}

.post-image-censored:not(:hover) {
  filter: blur(10px);
  transform: scale(1.2);
}
</style>