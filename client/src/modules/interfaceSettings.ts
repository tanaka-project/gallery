import { computed, watchEffect } from 'vue'
import { useLocalStorage, useMediaQuery } from '@vueuse/core'

type Switch = 'system' | 'on' | 'off'
type Motion = 'system' | 'full' | 'reduced' | 'none'
interface Settings {
  transparency: Switch
  lighting: boolean
  grain: boolean
  motion: Motion
  contrast: Switch
}

export const preferences = useLocalStorage<Settings>('tanaka-interface', {
  transparency: 'system', lighting: true, grain: true, motion: 'system', contrast: 'system'
}, { mergeDefaults: true })

const lessMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const lessTransparency = useMediaQuery('(prefers-reduced-transparency: reduce)')
const moreContrast = useMediaQuery('(prefers-contrast: more)')

const motion = computed(() => preferences.value.motion === 'system'
  ? (lessMotion.value ? 'reduced' : 'full')
  : preferences.value.motion)

export const reduceMotion = () => motion.value !== 'full'
export const noMotion = () => motion.value === 'none'
export const lightingEnabled = () => preferences.value.lighting

export function applyInterfaceSettings() {
  const root = document.documentElement
  watchEffect(() => {
    const { transparency, lighting, grain, contrast } = preferences.value
    root.classList.toggle('solid-surfaces', transparency === 'system' ? lessTransparency.value : transparency === 'off')
    root.classList.toggle('high-contrast', contrast === 'system' ? moreContrast.value : contrast === 'on')
    root.classList.toggle('no-lighting', !lighting)
    root.classList.toggle('no-grain', !grain)
    root.classList.toggle('reduce-motion', reduceMotion())
    root.classList.toggle('no-motion', noMotion())
  })
}
