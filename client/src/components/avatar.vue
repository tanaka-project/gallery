<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { privateSessionAge } from '@/modules/browsing'
import { reduceMotion } from '@/modules/interfaceSettings'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{
  /** Explicit image URL for another user; omit to show the signed-in user. */
  masked?: boolean
  src?: string | null
  /** Explicit display name for another user; omit to use the signed-in user. */
  name?: string | null
}>()

const authStore = useAuthStore()
const broken = ref(false)
const photo = ref<HTMLImageElement>()

// Add a small overshoot to the existing disguise slide. Use the same
// activation clock for avatars mounted while the mobile dock is moving.
const landing = 340
const flash = 450
function arrive(mask: HTMLElement) {
  const age = privateSessionAge()
  if (age >= landing || reduceMotion()) return
  mask.animate([
    { transform: 'rotate(-15deg)', easing: 'cubic-bezier(.22,.7,.32,1)' },
    { transform: 'translateY(4%) rotate(4deg) scale(1.06)', offset: .62, easing: 'ease-out' },
    { transform: 'translateY(-1%) rotate(-1deg) scale(.99)', offset: .85, easing: 'ease-in-out' },
    { transform: 'none' }
  ], { duration: landing, delay: -age })
}

function glint(star: SVGPathElement) {
  const age = privateSessionAge()
  if (age >= landing + flash || reduceMotion()) return
  star.animate([
    { transform: 'rotate(0deg) scale(1)', easing: 'ease-in' },
    { transform: 'rotate(12deg) scale(.84)', offset: .15, easing: 'cubic-bezier(.2,.7,.3,1)' },
    { transform: 'rotate(64deg) scale(1.55)', fill: '#fffef3', offset: .46, easing: 'ease-out' },
    { transform: 'rotate(90deg) scale(1)' }
  ], { duration: flash, delay: landing - age })
}

const explicit = computed(() => props.src !== undefined || props.name !== undefined)
const imageSrc = computed(() => (explicit.value ? (props.src ?? null) : (authStore.user?.avatar?.url ?? null)))
const fitted = computed(() => {
  if (explicit.value || broken.value || !imageSrc.value) return null
  const geometry = authStore.user?.avatar?.geometry
  if (geometry?.status !== 'fitted') return null
  const [[x,y],[u,v]] = geometry.eyes
  return Math.hypot(u-x,v-y) >= 1e-4 ? geometry : null
})
const displayName = computed(() => (explicit.value ? (props.name ?? '') : authStore.username))
const hasIdentity = computed(() => (explicit.value ? Boolean(props.src || props.name) : authStore.isLoggedIn))

watch(imageSrc, () => {
  broken.value = false
})

const monogramText = computed(() => {
  const trimmed = displayName.value.trim()
  if (!trimmed) return '?'
  const parts = trimmed.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) {
    const a = Array.from(parts[0])[0] ?? ''
    const b = Array.from(parts[1])[0] ?? ''
    if (a && b) return (a + b).toLocaleUpperCase()
  }
  return (Array.from(trimmed)[0] ?? '?').toLocaleUpperCase()
})

// Curated Tanaka-harmonized duotones: [start, end, hardShadow, accent].
const palettes = [
  ['hsl(8deg 78% 52%)', 'hsl(344deg 66% 32%)', 'hsl(344deg 72% 18%)', 'hsl(28deg 95% 84%)'],
  ['hsl(22deg 80% 50%)', 'hsl(4deg 68% 34%)', 'hsl(4deg 74% 18%)', 'hsl(44deg 95% 85%)'],
  ['hsl(214deg 58% 48%)', 'hsl(238deg 52% 28%)', 'hsl(238deg 60% 15%)', 'hsl(196deg 90% 82%)'],
  ['hsl(268deg 52% 52%)', 'hsl(296deg 48% 30%)', 'hsl(296deg 58% 16%)', 'hsl(280deg 90% 86%)'],
  ['hsl(172deg 52% 40%)', 'hsl(202deg 56% 24%)', 'hsl(202deg 64% 13%)', 'hsl(166deg 86% 80%)'],
  ['hsl(334deg 64% 48%)', 'hsl(356deg 56% 30%)', 'hsl(356deg 66% 16%)', 'hsl(338deg 94% 86%)'],
  ['hsl(38deg 76% 48%)', 'hsl(14deg 66% 32%)', 'hsl(14deg 72% 17%)', 'hsl(52deg 96% 86%)'],
  ['hsl(246deg 54% 52%)', 'hsl(224deg 52% 28%)', 'hsl(224deg 60% 15%)', 'hsl(220deg 92% 86%)']
] as const

type Motif = 'screentone' | 'speedlines' | 'hatch' | 'sparkles' | 'rings'
const motifs: readonly Motif[] = ['screentone', 'speedlines', 'hatch', 'sparkles', 'rings']

function hashName(input: string): number {
  const text = input.toLowerCase()
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  // Avalanche mix so nearby usernames diverge across all traits.
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

const traits = computed(() => {
  const h = hashName(displayName.value || 'tanaka')
  const palette = palettes[h % palettes.length]
  const motif = motifs[(h >>> 4) % motifs.length]
  const angle = ((h >>> 8) % 11) - 5 // -5deg .. +5deg
  const gradAngle = ((h >>> 12) % 4) * 35 + 15 // varied diagonal gradient
  return { palette, motif, angle, gradAngle }
})

// Precomputed radial speedlines for the manga beta-flash motif.
const speedlineAngles = Array.from({ length: 16 }, (_, i) => i * 22.5 + (i % 2 ? 4 : -2))

const uid = `av-${Math.random().toString(36).slice(2, 9)}`
</script>

<template>
  <div class="avatar-frame">
    <img
      v-if="imageSrc && !broken"
      ref="photo" class="avatar"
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
        <linearGradient :id="`${uid}-bg`" :gradientTransform="`rotate(${traits.gradAngle} 0.5 0.5)`">
          <stop offset="0%" :stop-color="traits.palette[0]" />
          <stop offset="100%" :stop-color="traits.palette[1]" />
        </linearGradient>

        <pattern
          v-if="traits.motif === 'screentone'"
          :id="`${uid}-pat`"
          width="10"
          height="10"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(24)"
        >
          <circle cx="5" cy="5" r="2.1" :fill="traits.palette[3]" fill-opacity="0.22" />
        </pattern>

        <pattern
          v-else-if="traits.motif === 'hatch'"
          :id="`${uid}-pat`"
          width="9"
          height="9"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-35)"
        >
          <line x1="0" y1="0" x2="0" y2="9" :stroke="traits.palette[3]" stroke-width="2" stroke-opacity="0.2" />
        </pattern>
      </defs>

      <!-- Base duotone fill -->
      <rect width="100" height="100" :fill="`url(#${uid}-bg)`" />

      <!-- Manga pattern layer -->
      <rect
        v-if="traits.motif === 'screentone' || traits.motif === 'hatch'"
        width="100"
        height="100"
        :fill="`url(#${uid}-pat)`"
      />

      <g v-else-if="traits.motif === 'speedlines'" :stroke="traits.palette[3]" stroke-opacity="0.24" stroke-linecap="round">
        <line
          v-for="(deg, i) in speedlineAngles"
          :key="deg"
          x1="50"
          :y1="i % 2 === 0 ? 18 : 26"
          x2="50"
          y2="-8"
          :stroke-width="i % 3 === 0 ? 2.4 : 1.3"
          :transform="`rotate(${deg} 50 50)`"
        />
      </g>

      <g v-else-if="traits.motif === 'sparkles'" :fill="traits.palette[3]" fill-opacity="0.42">
        <path d="M22 14 L24.2 21.8 L32 24 L24.2 26.2 L22 34 L19.8 26.2 L12 24 L19.8 21.8 Z" />
        <path d="M78 64 L79.8 70.2 L86 72 L79.8 73.8 L78 80 L76.2 73.8 L70 72 L76.2 70.2 Z" />
        <circle cx="77" cy="24" r="2.6" fill-opacity="0.35" />
        <circle cx="24" cy="76" r="2" fill-opacity="0.3" />
      </g>

      <g v-else-if="traits.motif === 'rings'" fill="none" :stroke="traits.palette[3]" stroke-opacity="0.24">
        <circle cx="50" cy="50" r="39" stroke-width="1.4" stroke-dasharray="10 6" />
        <circle cx="50" cy="50" r="28" stroke-width="1" />
        <line x1="50" y1="6" x2="50" y2="14" stroke-width="1.6" />
        <line x1="50" y1="86" x2="50" y2="94" stroke-width="1.6" />
        <line x1="6" y1="50" x2="14" y2="50" stroke-width="1.6" />
        <line x1="86" y1="50" x2="94" y2="50" stroke-width="1.6" />
      </g>

      <!-- Hard manga offset shadow + crisp Sora monogram -->
      <g :transform="`rotate(${traits.angle} 50 50)`">
        <text
          x="52.8"
          y="55.2"
          text-anchor="middle"
          dominant-baseline="central"
          :fill="traits.palette[2]"
          fill-opacity="0.65"
          font-family="Sora, system-ui, sans-serif"
          :font-size="monogramText.length > 1 ? 37 : 48"
          font-weight="800"
          letter-spacing="-0.03em"
        >{{ monogramText }}</text>
        <text
          x="50"
          y="52"
          text-anchor="middle"
          dominant-baseline="central"
          fill="hsl(220deg 28% 97%)"
          font-family="Sora, system-ui, sans-serif"
          :font-size="monogramText.length > 1 ? 37 : 48"
          font-weight="800"
          letter-spacing="-0.03em"
        >{{ monogramText }}</text>
      </g>
    </svg>
    <img
      v-else
      class="avatar anon"
      src="@/assets/logo_mono.svg"
      alt="Generic Avatar"
    >
    <Transition name="disguise">
      <span v-if="masked" class="disguise" aria-hidden="true" @vue:mounted="arrive($event.el as HTMLElement)">
        <NakataView v-if="fitted" :result="fitted" mode="Lids" :photo="photo" @spark="glint" />
        <template v-else>
          <Icon name="mode-disguise" class="fallback" />
          <svg class="fallback flash" viewBox="0 0 24 24">
            <path fill="transparent" style="transform-box: fill-box; transform-origin: center"
              d="M17 1Q17.5 4.5 21 5Q17.5 5.5 17 9Q16.5 5.5 13 5Q16.5 4.5 17 1"
              @vue:mounted="glint($event.el as SVGPathElement)" />
          </svg>
        </template>
      </span>
    </Transition>
  </div>
</template>

<style scoped>
.disguise {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.fallback {
  display: block;
  width: 100%;
  height: 100%;
  transform: rotate(-9deg);
  pointer-events: none;
}

.flash { position: absolute; inset: 0; }

.avatar-frame {
  position: relative;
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
