import { computed } from 'vue'
import { useLocalStorage } from '@vueuse/core'

type Duration = 'short' | 'normal' | 'long'
type ImageAction = 'nothing' | 'zoom' | 'full size'
interface Controls {
  keyboard: boolean
  singleKeys: boolean
  hints: boolean
  timeout: Duration
  hover: Duration
  click: ImageAction
  sensitivity: number
  trackpad: boolean
  pull: boolean
  doubleTap: ImageAction | 'favorite'
  hold: 'nothing' | 'preview' | 'context menu' | 'system menu'
  holdTime: Duration
  mouseReveal: 'Off' | 'Hold' | 'Hover'
  tagBackdrop: boolean
  reveal: boolean
  resize: boolean
  reshape: boolean
}

export const controls = useLocalStorage<Controls>('tanaka-controls', {
  keyboard: true, singleKeys: true, hints: true, timeout: 'normal',
  hover: 'normal', click: 'zoom', sensitivity: 100, trackpad: true,
  pull: true, doubleTap: 'zoom', hold: 'preview', holdTime: 'normal',
  mouseReveal: 'Hover', tagBackdrop: true, reveal: true, resize: true, reshape: true
}, { mergeDefaults: true })

export const hoverDelay = computed(() => ({ short: 250, normal: 520, long: 900 })[controls.value.hover])
export const holdTimes = { short: 280, normal: 420, long: 700 }
export const holdDelay = computed(() => holdTimes[controls.value.holdTime])
export const sequenceTimes = { short: 900, normal: 1800, long: 4000 }
export const sequenceDelay = computed(() => sequenceTimes[controls.value.timeout])
