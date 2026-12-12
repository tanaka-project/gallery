<script setup lang="ts">
import type { Post } from '@/modules/safebooru'
import downloadIcon from '@/assets/gallery/download.svg'

defineProps<{
  post: Post
  full?: string
  image?: string
  video: boolean
  stepAction: { label: string; icon: string; shortcut: string }
  quality?: { state: string; label: string }
  qualityToggle: boolean
}>()
defineEmits<{ zoom: []; 'toggle-original': [] }>()
</script>

<template>
  <div class="post-tools">
    <div class="post-size">
      <button v-if="image && !video" type="button" :aria-label="`${stepAction.label}, ${post.dimensions.width} × ${post.dimensions.height}`" :data-tip="stepAction.label" :data-shortcut="stepAction.shortcut" @click="$emit('zoom')">
        <img :src="stepAction.icon" alt=""> {{ post.dimensions.width }} × {{ post.dimensions.height }}
      </button>
      <span v-else>{{ post.dimensions.width }} × {{ post.dimensions.height }}</span>
      <component
        :is="qualityToggle ? 'button' : 'p'"
        v-if="quality"
        class="post-quality"
        :class="`is-${quality.state}`"
        :type="qualityToggle ? 'button' : undefined"
        :role="qualityToggle ? undefined : 'status'"
        :aria-label="qualityToggle ? `${quality.label}. ${quality.state === 'original' ? 'Show the sample' : 'Show the original'}` : undefined"
        data-shortcut="post-original"
        :data-tip="qualityToggle ? (quality.state === 'original' ? 'Show the sample' : 'Show the original') : undefined"
        @click="qualityToggle && $emit('toggle-original')"
      >
        <Loader v-if="quality.state === 'loading'" size="0.95rem" />
        <span v-else class="quality-mark" aria-hidden="true" />
        {{ quality.label }}
      </component>
    </div>
    <a v-if="full" class="tool-original" :href="full" target="_blank" rel="noopener noreferrer" aria-label="Original file" data-tip="Original file"><span class="tool-label">Original file</span> <img :src="downloadIcon" alt=""></a>
  </div>
</template>

<style scoped>
/* The row is a container: in a narrow column the link keeps only its icon
   instead of wrapping to a line of its own. */
.post-tools { container-type: inline-size; }
@container (max-width: 19rem) { .tool-label { display: none; } }
.post-tools {
  display: flex;
  justify-content: space-between;
  align-items: start;
  flex-wrap: wrap;
  gap: 1rem;
}
.post-tools { color: hsl(var(--link)); }
.post-size { display: grid; gap: 0.3rem; }
.post-quality {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 1rem;
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-control-m);
  font-weight: 600;
}
.post-quality.is-original { color: hsl(var(--link)); }
/* A hollow ring for a reduced version, a lit dot for the original. */
.quality-mark {
  width: 0.5rem;
  height: 0.5rem;
  margin-inline: 0.225rem;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px currentColor;
  flex: none;
}
.is-original .quality-mark {
  background: radial-gradient(circle at 50% 35%, hsl(var(--lux)), hsl(var(--primary-dark)));
  box-shadow: 0 0 0.45rem 0.05rem hsl(var(--primary-dark) / 65%);
}
.post-tools button, .post-tools a {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  background: transparent;
  border: 0;
  color: inherit;
  font-weight: 700;
  padding: 0;
  text-decoration: none;
}
.post-tools a:hover { text-decoration: underline; }
/* The quality line as a button keeps its paragraph type, not the button's. */
.post-tools button.post-quality { gap: 0.45rem; margin: 0; color: hsl(var(--text-muted)); font-size: var(--type-control-m); font-weight: 600; cursor: pointer; }
.post-tools button.post-quality.is-original { color: hsl(var(--link)); }
.post-tools button.post-quality:is(:hover, :focus-visible) { text-decoration: underline; }
</style>
