<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{
  /** Explicit image URL for another user; omit to show the signed-in user. */
  src?: string | null
  /** Explicit display name for another user; omit to use the signed-in user. */
  name?: string | null
}>()

const authStore = useAuthStore()
const broken = ref(false)

const explicit = computed(() => props.src !== undefined || props.name !== undefined)
const imageSrc = computed(() => (explicit.value ? (props.src ?? null) : (authStore.user?.avatar?.url ?? null)))
const displayName = computed(() => (explicit.value ? (props.name ?? '') : authStore.username))
const hasIdentity = computed(() => (explicit.value ? Boolean(props.src || props.name) : authStore.isLoggedIn))

watch(imageSrc, () => {
  broken.value = false
})

const initial = computed(() => {
  const trimmed = displayName.value.trim()
  if (!trimmed) return '?'
  // Take the first Unicode code point so emoji/non-ASCII names don't split surrogate pairs.
  const first = Array.from(trimmed)[0] ?? '?'
  return first.toLocaleUpperCase()
})

// Deterministic hue from the display name, kept in warm sunset / dusk accents
// that stay legible with light ink on Tanaka's dark surfaces.
const palette = [
  ['hsl(6deg 72% 48%)', 'hsl(348deg 64% 34%)'],
  ['hsl(22deg 74% 46%)', 'hsl(4deg 64% 34%)'],
  ['hsl(214deg 52% 44%)', 'hsl(232deg 46% 30%)'],
  ['hsl(268deg 44% 46%)', 'hsl(288deg 40% 32%)'],
  ['hsl(174deg 48% 36%)', 'hsl(198deg 50% 26%)'],
  ['hsl(332deg 56% 44%)', 'hsl(352deg 52% 30%)']
] as const

const monogramColors = computed(() => {
  const text = displayName.value.toLowerCase()
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return palette[Math.abs(hash) % palette.length]
})

const gradientId = `av-${Math.random().toString(36).slice(2, 9)}`
</script>

<template>
  <div class="avatar-frame">
    <img
      v-if="imageSrc && !broken"
      class="avatar"
      :src="imageSrc"
      :alt="displayName ? `${displayName}’s avatar` : 'Avatar'"
      @error="broken = true"
    >
    <svg
      v-else-if="hasIdentity"
      class="avatar avatar-monogram"
      viewBox="0 0 100 100"
      role="img"
      :aria-label="displayName ? `${displayName}’s avatar` : 'Avatar'"
    >
      <defs>
        <linearGradient :id="gradientId" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" :stop-color="monogramColors[0]" />
          <stop offset="100%" :stop-color="monogramColors[1]" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" :fill="`url(#${gradientId})`" />
      <text
        x="50"
        y="52"
        text-anchor="middle"
        dominant-baseline="central"
        fill="hsl(220deg 25% 96%)"
        font-family="Sora, system-ui, sans-serif"
        font-size="46"
        font-weight="800"
      >{{ initial }}</text>
    </svg>
    <img
      v-else
      class="avatar anon"
      src="@/assets/logo_mono.svg"
      alt="Generic Avatar"
    >
  </div>
</template>

<style scoped>
.avatar-frame {
  display: inline-flex;
  height: 100%;
  aspect-ratio: 1;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  overflow: hidden;
  background-color: hsl(var(--primary-dark));
  user-select: none;
}

.avatar {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar.anon {
  width: 50%;
  height: 50%;
  object-fit: contain;
}
</style>
