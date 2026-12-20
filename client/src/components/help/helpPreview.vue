<script setup lang="ts">
// Framed viewport for embedding real Tanaka UI components inside Help with
// example data and optional clipping/fade so docs stay in sync with the app.
withDefaults(defineProps<{
  label: string
  /** Optional max height for clipping taller real components (e.g. "16rem"). */
  maxHeight?: string
  /** Add a soft fade on the clipped bottom edge when maxHeight crops content. */
  fade?: boolean
  /** Keep embedded controls non-interactive by default so Help doesn't fight focus/navigation. */
  inert?: boolean
}>(), {
  fade: false,
  inert: true
})
</script>

<template>
  <figure class="help-preview card" :aria-label="label">
    <div
      class="preview-frame"
      :class="{ 'preview-fade': fade }"
      :style="maxHeight ? { maxHeight } : undefined"
      :inert="inert || undefined"
    >
      <div class="preview-stage">
        <slot />
      </div>
    </div>
    <figcaption v-if="$slots.caption" class="preview-caption">
      <slot name="caption" />
    </figcaption>
  </figure>
</template>

<style scoped>
.help-preview {
  margin: 0;
  display: grid;
  gap: var(--space-3);
}

.preview-frame {
  position: relative;
  overflow: hidden;
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: var(--fill-track);
  box-shadow: var(--sunk);
  padding: var(--space-4);
}

.preview-fade .preview-stage {
  -webkit-mask-image: linear-gradient(to bottom, black 72%, transparent 100%);
  mask-image: linear-gradient(to bottom, black 72%, transparent 100%);
}

.preview-stage {
  position: relative;
}

.preview-caption {
  display: grid;
  gap: var(--space-2);
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  line-height: 1.5;
}
</style>
