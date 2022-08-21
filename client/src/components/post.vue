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
    <transition
      name="fade"
      mode="out-in"
    >
      <div
        v-if="isLoading || error"
        class="skeleton"
        :class="{ error }"
      >
        <div class="id">
          <span
            v-for="(d, i) in props.data.id.toString().split('')"
            :key="d"
            class="idd"
            :style="{'animation-delay': `${50 * i}ms`}"
          >
            {{ d }}
          </span>
        </div>
        <div
          v-if="error"
          class="error-message"
        >
          Failed to load.
          <div
            v-if="props.data.source"
            class="source-link"
          >
            <a
              :href="props.data.source"
              target="_blank"
              rel="noopener noreferrer"
            >
              Visit Source
            </a>
          </div>
        </div>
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
    </transition>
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

.skeleton {
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 0.8em;
}

.id {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  flex-wrap: wrap;
  margin: 1em;
  color: hsl(var(--compl));
}

.error .id {
  color: hsl(var(--accent));
}

.idd {
  display: inline-block;
  margin: 0.2em;
  width: 1ch;
  text-align: center;
  animation: idd 1s infinite;
}

.error .idd { animation: none; }

.error-message {
  text-align: center;
}

.source-link a {
  color: inherit;
}

@keyframes idd {
  60% {
    color: hsl(var(--compl-background));
  }
}

/* transitions */
.fade-enter-active,
.fade-leave-active {
  transition-property: opacity;
}

.fade-enter-active { transition-duration: 250ms; }
.fade-leave-active { transition-duration: 050ms; }

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>