<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { reduceMotion, lightingEnabled } from '@/modules/interfaceSettings'
import DivergenceMeter from './divergenceMeter.vue'

const preset = '1048596'
const value = ref(preset)
const previous = ref('')
const result = ref(preset)
const sample = ref<HTMLSpanElement>()
let timer: number | undefined

function cancel() {
  window.clearInterval(timer)
  sample.value?.getAnimations({ subtree: true }).forEach(animation => {
    if (animation.id === 'worldline') animation.cancel()
  })
}

function play(target: string) {
  cancel()
  previous.value = ''
  if (reduceMotion()) {
    result.value = value.value = target
    return
  }

  const reveal = 370
  const settle = reveal + 12 * 90
  const back = settle + (target === preset ? 1450 : 450)
  const duration = back + 300
  function animate(selector: string, frames: Keyframe[]) {
    sample.value?.querySelector(selector)?.animate(frames, { duration, id: 'worldline' })
  }

  // Collapse the label into a line of light before the tubes turn on.
  const frame = (ms: number, opacity: number, height = 1) => ({
    offset: ms / duration, opacity, transform: `scaleY(${height})`, easing: 'ease-in-out'
  })
  animate('.label', [
    frame(0, 1), frame(reveal - 60, 1), frame(reveal + 55, 0, .08),
    frame(back + 110, 0, .08), frame(duration, 1)
  ])
  // Keep the text in place while each letter strikes and settles independently.
  const letters = Array.from(sample.value?.querySelectorAll('.letter') ?? [])
  let start = duration - 70
  while (letters.length) {
    const [letter] = letters.splice(Math.floor(Math.random() * letters.length), 1)
    const flicker = 150 + Math.random() * 110
    letter.animate([
      { opacity: 0, offset: 0 }, { opacity: 0, offset: (start - back) / (start - back + flicker) },
      ...[.8, .12, 1, .55, 1].map(opacity => ({ opacity }))
    ], { id: 'worldline', delay: back, duration: start - back + flicker })
    start += 55 + Math.random() * 60
  }
  animate('.display', [
    frame(0, 0, .1), frame(reveal + 55, 0, .1), frame(reveal + 200, 1),
    frame(back, 1), frame(back + 110, 0, .1), frame(duration, 0, .1)
  ])
  if (lightingEnabled()) {
    animate('.charge', [
      { opacity: 0 }, { opacity: .35, offset: 210 / duration },
      { opacity: 1, offset: reveal / duration }, { opacity: 0, offset: (reveal + 80) / duration },
      { opacity: 0 }
    ])
    const pulse = (ms: number, opacity: number, width: number, returning = false) => ({
      offset: ms / duration, opacity, transform: `scaleX(${width})`,
      color: returning ? 'hsl(27 100% 68%)' : 'hsl(146 95% 78%)'
    })
    animate('.trace', [
      pulse(0, 0, 0), pulse(reveal - 30, 0, 0), pulse(reveal + 55, 1, 1),
      pulse(reveal + 160, 0, 1), pulse(back, 0, 1, true),
      pulse(back + 110, 1, 1, true), pulse(back + 240, 0, 0, true), pulse(duration, 0, 0, true)
    ])
  }

  let tick = 0
  timer = window.setTimeout(() => {
    timer = window.setInterval(() => {
      previous.value = value.value
      value.value = [...target].map((digit, i) => {
        if (tick >= 5 + i) return digit
        return (Number(previous.value[i]) + 1 + Math.floor(Math.random() * 9)) % 10
      }).join('')
      if (++tick === 12) {
        window.clearInterval(timer)
        result.value = target
      }
    }, 90)
  }, reveal)
}

function random() {
  play(Math.random() < .01 ? preset : Math.floor(Math.random() * 1_000_000).toString().padStart(7, '0'))
}

onBeforeUnmount(cancel)
defineExpose({ random, replay: () => play(preset), value, previous, result })
</script>

<template>
  <span ref="sample" class="stage">
    <span class="label">
      <svg viewBox="0 0 24 24" fill="none" stroke-width="1.5" aria-hidden="true">
        <use href="#icon-page-recents" />
        <g class="charge" opacity="0">
          <rect x="3" y="5" width="12" height="14" rx="2" fill="currentColor" opacity=".45" />
          <path d="M10 6L6 12H10L6 18" stroke="currentColor" stroke-linejoin="round" />
        </g>
      </svg>
      <span><span v-for="(letter, i) in 'Recents'" :key="i" class="letter">{{ letter }}</span></span>
    </span>
    <span class="display"><DivergenceMeter :value :previous /></span>
    <span class="trace" />
  </span>
</template>

<style scoped>
.stage { position: relative; display: inline-flex; }
.label { display: flex; align-items: center; gap: var(--space-2); white-space: nowrap; }
.display, .trace { position: absolute; left: 50%; width: 6rem; margin-left: -3rem; pointer-events: none; }
.display { top: 50%; height: 1.625rem; margin-top: -.8125rem; }
.label > svg { width: 1.25rem; height: 1.25rem; overflow: visible; }
.charge { color: hsl(146 95% 78%); filter: drop-shadow(0 0 3px currentColor); }
.display, .trace { opacity: 0; }
.trace {
  position: absolute;
  top: calc(50% - .75px);
  height: 1.5px;
  transform-origin: 12% center;
  background: linear-gradient(90deg, transparent, currentColor 10% 90%, transparent);
  filter: drop-shadow(0 0 3px currentColor);
}
</style>
