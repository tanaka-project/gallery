<script setup lang="ts">
import { useRouter, type RouteLocationRaw } from 'vue-router'
import backIcon from '@/assets/gallery/back.svg'

const props = withDefaults(defineProps<{
  /** Target route when navigating back. */
  to: RouteLocationRaw
  /** Short destination label, e.g. "Albums", "Pools", "Preferences". */
  label: string
  /** Optional explicit accessible label; defaults to "Back to <label>". */
  ariaLabel?: string
  /** Use router.back() when the previous history entry already matches `to`. */
  preferHistory?: boolean
}>(), { preferHistory: true })

const router = useRouter()

function onClick(event: MouseEvent) {
  if (!props.preferHistory) return
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const previous = window.history.state?.back
  if (typeof previous !== 'string') return
  const target = router.resolve(props.to)
  const prev = router.resolve(previous)
  if (previous === target.fullPath || (prev.name && prev.name === target.name && prev.hash === target.hash)) {
    event.preventDefault()
    router.back()
  }
}
</script>

<template>
  <RouterLink
    class="button back-button"
    :to="to"
    :aria-label="ariaLabel ?? `Back to ${label}`"
    @click.capture="onClick"
  >
    <img class="back-icon" :src="backIcon" alt="">
    <span>{{ label }}</span>
  </RouterLink>
</template>

<style scoped>
.back-button {
  width: fit-content;
  margin-block-end: var(--space-4);
  padding-inline: 1.05rem 1.3rem;
  gap: var(--space-2);
}

.back-icon {
  width: 1.15em;
  height: 1.15em;
  flex: none;
}
</style>
