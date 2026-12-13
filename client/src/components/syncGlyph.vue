<script setup lang="ts">
import type { SyncState } from '@/modules/offlineStatus'

// The connection and sync glyph: the cloud of the Tanaka account with a mark
// for what it is doing, drawn in the icon set's duotone outline (a 1.6 stroke
// and a 40% fill). An update is not about the connection, so it trades the
// cloud for a circle. The mark cross-fades when the state changes, and the
// upload arrow lifts on a loop while a sync is running.
defineProps<{ state: SyncState; busy?: boolean }>()

const cloud = 'M7 17.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.7 9.5a3.75 3.75 0 0 1 .3 7.48Z'
</script>

<template>
  <svg class="sync-glyph" :class="{ 'is-busy': busy }" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <Transition name="sync-glyph-body" mode="out-in">
      <g v-if="state === 'update'" key="circle">
        <circle class="sync-glyph-fill" cx="12" cy="11.5" r="7.75" />
        <circle cx="12" cy="11.5" r="7.75" />
      </g>
      <g v-else key="cloud">
        <path class="sync-glyph-fill" :d="cloud" />
        <path :d="cloud" />
      </g>
    </Transition>
    <Transition name="sync-glyph-mark" mode="out-in">
      <g :key="state" class="sync-glyph-mark">
        <path v-if="state === 'offline'" d="M3.5 3.5l17 17" />
        <path v-else-if="state === 'unreachable'" d="M12 8.25v3.5M12 14.4v.01" />
        <path v-else-if="state === 'failed'" d="M9.9 9.4l4.2 4.2M14.1 9.4l-4.2 4.2" />
        <path v-else-if="state === 'pending'" class="sync-glyph-arrow" d="M12 14.5V8.75M9.6 11.1 12 8.7l2.4 2.4" />
        <g v-else-if="state === 'locked'">
          <rect x="9.4" y="10.9" width="5.2" height="3.9" rx="0.9" />
          <path d="M10.6 10.9V9.9a1.4 1.4 0 0 1 2.8 0v1" />
        </g>
        <path v-else-if="state === 'connecting'" class="sync-glyph-dots" d="M9 11.75v.01M12 11.75v.01M15 11.75v.01" />
        <path v-else-if="state === 'update'" d="M12 7.75v6.75M9.4 11.9 12 14.5l2.6-2.6" />
        <path v-else d="M9.3 11.8l1.85 1.85 3.55-3.55" />
      </g>
    </Transition>
  </svg>
</template>

<style scoped>
.sync-glyph {
  width: 1.5rem;
  height: 1.5rem;
  flex: none;
  overflow: visible;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.sync-glyph-fill {
  fill: currentColor;
  fill-opacity: 0.4;
  stroke: none;
}

.sync-glyph-mark,
.sync-glyph-arrow {
  transform-box: view-box;
  transform-origin: 50% 50%;
}

.sync-glyph-mark-enter-active,
.sync-glyph-mark-leave-active,
.sync-glyph-body-enter-active,
.sync-glyph-body-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft), scale var(--dur-snap) var(--ease-out-soft);
}

.sync-glyph-mark-enter-from,
.sync-glyph-mark-leave-to {
  opacity: 0;
  scale: 0.6;
}

.sync-glyph-body-enter-from,
.sync-glyph-body-leave-to {
  opacity: 0;
}

/* The arrow rises out of the cloud and comes back in, while changes go out */
.is-busy .sync-glyph-arrow {
  animation: sync-glyph-lift 1.1s var(--ease-out-soft) infinite;
}

@keyframes sync-glyph-lift {
  0% { translate: 0 1.5px; opacity: 0; }
  35% { opacity: 1; }
  70% { translate: 0 -1px; opacity: 1; }
  100% { translate: 0 -2.5px; opacity: 0; }
}

/* Waiting for the server: the dots blink in turn */
.sync-glyph-dots {
  animation: sync-glyph-wait 1.4s ease-in-out infinite;
}

@keyframes sync-glyph-wait {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

html.reduce-motion .is-busy .sync-glyph-arrow,
html.reduce-motion .sync-glyph-dots {
  animation: none;
}

html.reduce-motion .sync-glyph-mark-enter-active,
html.reduce-motion .sync-glyph-mark-leave-active,
html.reduce-motion .sync-glyph-body-enter-active,
html.reduce-motion .sync-glyph-body-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}

html.reduce-motion .sync-glyph-mark-enter-from,
html.reduce-motion .sync-glyph-mark-leave-to {
  scale: 1;
}
</style>
