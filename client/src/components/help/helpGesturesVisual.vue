<script setup lang="ts">
// Visual gesture cards for Touch and the Post Viewer column schematic for Mouse.
defineProps<{ kind: 'touch' | 'viewer' }>()

const touchGestures = [
  {
    id: 'pinch',
    title: 'Pinch the grid',
    body: 'Spread or pinch two fingers in the gallery to make thumbnails bigger or smaller on the fly.'
  },
  {
    id: 'vertical-pinch',
    title: 'Vertical pinch',
    body: 'Pinch up and down to switch between original aspect ratios and square tiles.'
  },
  {
    id: 'long-press',
    title: 'Long press a thumbnail',
    body: 'Peek at details, reveal a blurred post, or open its menu — pick which one in Controls.'
  },
  {
    id: 'pull-down',
    title: 'Pull down on a post',
    body: 'Drag downward to close the post viewer and land back where you were in the grid.'
  },
  {
    id: 'swipe',
    title: 'Swipe left or right',
    body: 'Move between posts. Even if you turn swipe navigation off, swiping right still goes back.'
  },
  {
    id: 'double-tap',
    title: 'Double tap an image',
    body: 'Zoom in, toggle full size, or favorite the post. Double-tapping again won’t remove a favorite.'
  }
] as const
</script>

<template>
  <div v-if="kind === 'touch'" class="gesture-grid">
    <article v-for="item in touchGestures" :key="item.id" class="gesture-card card">
      <div class="gesture-art" aria-hidden="true">
        <svg v-if="item.id === 'pinch'" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="8" y="8" width="13" height="13" rx="3" opacity="0.45" />
          <rect x="27" y="27" width="13" height="13" rx="3" opacity="0.45" />
          <path d="M18 30 30 18" />
          <path d="M24 18h6v6M24 30h-6v-6" />
        </svg>
        <svg v-else-if="item.id === 'vertical-pinch'" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="13" y="15" width="22" height="18" rx="4" opacity="0.45" />
          <path d="M24 7v9M20 11l4-4 4 4" />
          <path d="M24 41v-9M20 37l4 4 4-4" />
        </svg>
        <svg v-else-if="item.id === 'long-press'" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="24" cy="24" r="14" stroke-dasharray="4 4" opacity="0.5" />
          <circle cx="24" cy="24" r="8" opacity="0.75" />
          <circle cx="24" cy="24" r="3" fill="currentColor" stroke="none" />
        </svg>
        <svg v-else-if="item.id === 'pull-down'" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="11" y="8" width="26" height="18" rx="4" opacity="0.5" />
          <path d="M24 22v17M18 33l6 6 6-6" />
        </svg>
        <svg v-else-if="item.id === 'swipe'" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="14" y="10" width="20" height="28" rx="4" opacity="0.45" />
          <path d="M7 24h10M11 20l-4 4 4 4" />
          <path d="M41 24H31M37 20l4 4-4 4" />
        </svg>
        <svg v-else viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="24" cy="24" r="5" fill="currentColor" stroke="none" />
          <circle cx="24" cy="24" r="11" opacity="0.75" />
          <circle cx="24" cy="24" r="17" opacity="0.35" />
        </svg>
      </div>
      <h3>{{ item.title }}</h3>
      <p>{{ item.body }}</p>
    </article>
  </div>

  <figure v-else class="viewer-visual card" aria-label="Post viewer stage, resizable handle, and info column">
    <div class="viewer-diagram" aria-hidden="true">
      <div class="viewer-stage">
        <span class="viewer-badge">Stage</span>
        <span class="viewer-hint">Click to zoom · Wheel zooms here</span>
      </div>
      <div class="viewer-handle">
        <span class="handle-bar" />
      </div>
      <div class="viewer-sidebar">
        <span class="viewer-badge">Info</span>
        <span class="viewer-hint">Tags, notes, comments</span>
      </div>
    </div>
    <figcaption class="viewer-caption">
      Drag the thin handle between the picture and the info column to give either side more room.
    </figcaption>
  </figure>
</template>

<style scoped>
.gesture-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--space-3);
}

.gesture-card {
  display: grid;
  align-content: start;
  gap: var(--space-2);
}

.gesture-art {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: var(--radius-s);
  background: var(--fill-track);
  box-shadow: var(--sunk);
  display: grid;
  place-items: center;
  color: hsl(var(--primary-light));
}

.gesture-art svg {
  width: 2rem;
  height: 2rem;
}

.gesture-card h3 {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
}

.gesture-card p {
  margin: 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  line-height: 1.5;
}

.viewer-visual {
  margin: 0;
  display: grid;
  gap: var(--space-3);
}

.viewer-diagram {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) auto minmax(0, 1fr);
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: var(--fill-track);
  box-shadow: var(--sunk);
  min-height: 7.5rem;
}

.viewer-stage,
.viewer-sidebar {
  border-radius: var(--radius-s);
  background: var(--fill-tonal);
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--space-2);
}

.viewer-badge {
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--primary-light));
}

.viewer-hint {
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}

.viewer-handle {
  display: grid;
  place-items: center;
  padding-inline: var(--space-1);
}

.handle-bar {
  width: 0.25rem;
  height: 2.5rem;
  border-radius: 999px;
  background: var(--primary-gradient);
}

.viewer-caption {
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}
</style>
