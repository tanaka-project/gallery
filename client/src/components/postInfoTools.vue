<script setup lang="ts">
import type { Post } from '@/modules/safebooru'
import downloadIcon from '@/assets/gallery/download.svg'

defineProps<{
  post: Post
  full?: string
  quality?: { state: string; label: string; size?: string }
  qualityToggle: boolean
  canSetAvatar?: boolean
}>()
defineEmits<{ 'toggle-original': []; 'set-avatar': [] }>()
</script>

<template>
  <div class="post-tools">
    <component
      :is="qualityToggle ? 'button' : 'p'"
      class="post-quality"
      :class="[quality && `is-${quality.state}`, qualityToggle && 'button button-quiet']"
      :type="qualityToggle ? 'button' : undefined"
      :role="qualityToggle ? undefined : 'status'"
      :aria-label="qualityToggle && quality ? `${quality.label} ${quality.size ?? ''}. ${quality.state === 'original' ? 'Show the sample' : 'Show the original'}` : undefined"
      data-shortcut="post-original"
      :data-tip="qualityToggle && quality ? (quality.state === 'original' ? 'Show the sample' : 'Show the original') : undefined"
      @click="qualityToggle && $emit('toggle-original')"
    >
      <span v-if="quality" class="quality-glyph" aria-hidden="true">
        <Loader v-if="quality.state === 'loading'" size="0.95rem" />
        <span v-else class="quality-mark" />
      </span>
      <span class="quality-text">
        <span class="quality-size">{{ quality?.size ?? `${post.dimensions.width} × ${post.dimensions.height}` }}</span>
        <span v-if="quality" class="quality-label">{{ quality.label }}</span>
      </span>
    </component>
    <div v-if="canSetAvatar || full" class="tool-links">
      <button
        v-if="canSetAvatar"
        type="button"
        class="tool-action"
        aria-label="Use as profile picture"
        data-tip="Use as profile picture"
        @click="$emit('set-avatar')"
      >
        <span class="tool-label">Avatar</span>
        <svg class="tool-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="9.5" r="2.75" />
          <path d="M7.2 18.2a5.5 5.5 0 0 1 9.6 0" />
        </svg>
      </button>
      <a v-if="full" class="tool-original" :href="full" target="_blank" rel="noopener noreferrer" aria-label="Original file" data-tip="Original file"><span class="tool-label">Original file</span> <img :src="downloadIcon" alt=""></a>
    </div>
  </div>
</template>

<style scoped>
/* The row is a container: in a narrow column the link keeps only its icon
   instead of wrapping to a line of its own. */
.post-tools { container-type: inline-size; }
@container (max-width: 15rem) { .tool-label { display: none; } }
.post-tools {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-4);
  color: hsl(var(--link));
}
/* One control for the quality: its mark centred beside two lines, the size
   of what is shown over the quality's name. As a button it hangs into the
   margin so its mark lines up with the column. */
.post-quality {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  color: hsl(var(--text-muted));
  text-align: start;
}
.post-quality.button {
  --_pad-x: var(--space-3);
  min-height: var(--size-l);
  margin-inline-start: calc(-1 * var(--_pad-x));
  padding: var(--space-1) var(--_pad-x);
  border-radius: var(--radius-s);
}
.post-quality.is-original { color: hsl(var(--link)); }
.quality-text { display: grid; }
.quality-size {
  color: hsl(var(--neutral-light));
  font-size: var(--type-control-m);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.quality-label {
  font-size: var(--type-meta);
  font-weight: 700;
}
/* The mark and the loader share one fixed box, so switching between them
   never moves the row or the column under it. */
.quality-glyph {
  display: grid;
  place-items: center start;
  width: 1rem;
  height: 1rem;
  flex: none;
}
.quality-glyph > * { margin: 0; }
/* A hollow ring for a reduced version, a lit dot for the original. */
.quality-mark {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px currentColor;
  flex: none;
}
.is-original .quality-mark {
  background: radial-gradient(circle at 50% 35%, hsl(var(--lux)), hsl(var(--primary-dark)));
  box-shadow: 0 0 0.45rem 0.05rem hsl(var(--primary-dark) / 65%);
}
.tool-links {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  flex: none;
}
.post-tools a,
.tool-action {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: var(--space-2);
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font-family: inherit;
  font-size: var(--type-control-m);
  font-weight: 700;
  text-decoration: none;
}
.tool-action {
  cursor: default;
}
.tool-icon {
  width: 1.15em;
  height: 1.15em;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.post-tools a:is(:hover, :focus-visible),
.tool-action:is(:hover, :focus-visible) { text-decoration: underline; }
</style>
