<script setup lang="ts">
import { computed, ref } from 'vue'
import { revealBlurred } from '@/modules/preferences'
import HelpKey from '@/components/help/helpKey.vue'

// Interactive mini playground so users can test how rating blur + temporary
// peek (hover / press / B) behave without jumping into a live grid.
const hovering = ref(false)
const localPeek = ref(false)

const unblurred = computed(() => revealBlurred.value || hovering.value || localPeek.value)
const statusText = computed(() => {
  if (revealBlurred.value) return 'Unblurred globally — press the reveal key again to re-blur.'
  if (localPeek.value) return 'Peeking — tap again to blur.'
  if (hovering.value) return 'Peeking on hover.'
  return 'Blurred. Hover, tap, or press the reveal key to peek.'
})
</script>

<template>
  <div class="blur-playground card">
    <button
      type="button"
      class="blur-sample"
      :aria-pressed="localPeek"
      @mouseenter="hovering = true"
      @mouseleave="hovering = false"
      @click="localPeek = !localPeek"
    >
      <div class="blur-artwork" :class="{ revealed: unblurred }" aria-hidden="true">
        <img src="@/assets/logo.svg" alt="" class="blur-logo">
        <span class="blur-label">Tanaka is not peeking!</span>
      </div>
      <span v-if="!unblurred" class="blur-badge" aria-hidden="true">Blurred preview</span>
    </button>
    <div class="blur-copy">
      <p class="blur-status">{{ statusText }}</p>
      <div class="blur-actions">
        <button
          type="button"
          class="button button-m"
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
  grid-template-columns: 11rem minmax(0, 1fr);
  align-items: center;
  gap: var(--space-4);
}

.blur-sample {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: var(--radius-s);
  background: var(--fill-track);
  box-shadow: var(--sunk);
  overflow: hidden;
  border: 0;
  padding: 0;
  display: grid;
  place-items: center;
  color: hsl(var(--neutral-light));
}

.blur-artwork {
  display: grid;
  place-items: center;
  gap: var(--space-2);
  padding: var(--space-3);
  filter: blur(14px);
  transform: scale(1.06);
  transition: filter var(--dur-glide) var(--ease-out-soft), transform var(--dur-glide) var(--ease-out-soft);
}

.blur-artwork.revealed {
  filter: blur(0);
  transform: scale(1);
}

.blur-logo {
  width: 3rem;
  height: 3rem;
}

.blur-label {
  font-size: var(--type-control-s);
  font-weight: 700;
  color: hsl(var(--primary-light));
}

.blur-badge {
  position: absolute;
  padding: var(--space-1) var(--space-2);
  border-radius: 999px;
  background: var(--fill-glass);
  box-shadow: var(--glass-edge);
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--neutral-light));
}

.blur-copy {
  display: grid;
  gap: var(--space-3);
}

.blur-status {
  margin: 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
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
  .blur-sample {
    max-width: 14rem;
  }
}
</style>
