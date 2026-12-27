<script lang="ts">
const lowercase: Record<string, string> = {
  a: 'M6 5C2 1 -2 12 3 10L5 7L6 10', b: 'M1 1L0 10C1 4 6 3 6 6Q6 10 1 10',
  c: 'M6 5C1 1 -2 13 6 9', d: 'M6 1L5 10M5 5C1 2 -2 12 3 10L5 8',
  e: 'M1 8Q7 7 5 5C2 1 -3 13 6 9', f: 'M2 11Q1 0 6 1M0 6L5 5',
  g: 'M6 5C2 1 -2 11 3 9L6 6Q6 14 1 12', h: 'M1 1L0 10Q6 -1 5 10',
  i: 'M3 5L2 10M3 2V2.3', j: 'M4 5Q4 14 0 12M4 2V2.3',
  k: 'M1 1L0 10M6 4L1 8L6 10', l: 'M3 1Q1 12 5 10',
  m: 'M0 5V10Q2 0 3 9Q6 0 6 10', n: 'M0 5V10Q6 -1 5 10',
  o: 'M4 4C0 4 -1 11 3 10S7 4 4 4', p: 'M1 5L0 12M1 7C6 0 9 10 1 10',
  r: 'M1 5L1 10Q2 4 6 4', s: 'M6 5C2 2 -1 6 3 7S6 11 0 10',
  t: 'M3 2Q1 13 6 9M0 6L6 5', u: 'M1 4Q0 15 5 7L6 4L6 10', v: 'M1 5L3 10L6 5',
  w: 'M0 5L1 10L3 6L5 10L6 4', y: 'M0 5Q3 14 6 4Q6 12 1 12',
}

// One 16-unit square per glyph. Small kana sit toward the upper right.
const glyphs: Record<string, string> = {
  ド: 'M5 2L4 14M5 7L13 10M10 2L11 5M13 1L14 4',
  キ: 'M3 6L13 4M2 11L14 9M6 2L9 15',
  ッ: 'M5 5L6 8M8 4L9 7M14 4Q13 11 7 12',
  タ: 'M7 2L2 8M6 4L14 3Q12 11 4 14M6 7L11 10',
  ラ: 'M5 3L12 2M2 7L14 6Q13 12 6 14',
  ぽ: 'M3 3Q1 8 3 14L4 11M7 4L11 3M6 8L14 7M10 4V12C10 16 4 13 7 11Q10 10 14 13M12 2a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0',
  ろ: 'M4 3L12 2L3 10C14 3 17 14 6 14',
  て: 'M2 5L14 3C8 4 4 13 12 14',
  れ: 'M2 6L6 5L2 12M5 2V14M5 9Q13 -1 12 7T15 12',
  っ: 'M5 6C16 1 17 11 9 11',
  し: 'M5 2C5 6 1 21 14 10',
  く: 'M11 2L4 8L12 14',
  も: 'M3 4L11 5M2 8L10 9M8 1C6 7 2 14 9 14Q16 14 13 8',
  ぐ: 'M10 2L3 8L11 14M11 6L12 8M13 4L15 6',
  ぷ: 'M6 2L10 4L8 5M7 7C15 15 7 15 5 13M4 9L1 12M12 9L15 12M12 3a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0',
  る: 'M4 3L12 2L3 10C16 1 17 14 9 14C2 14 8 8 10 14',
  す: 'M1 5L15 4M9 1V9C8 13 4 9 6 7S13 8 6 15',
  や: 'M1 9C19 -2 16 12 10 10M4 3L8 14M8 2L10 4',
  あ: 'M2 5L12 4M7 1Q4 10 7 14M11 6C8 13 1 17 2 12S13 5 14 10Q15 13 11 14',
  ち: 'M2 5L13 4M7 1L4 10C14 4 18 15 6 14',
  ゅ: 'M5 4L6 10C6 3 15 2 14 7Q14 11 9 9M10 2Q12 10 8 12',
  え: 'M6 2L10 3M3 6L12 5L2 14M7 10C12 8 6 16 14 13',
  ム: 'M9 2L2 13L13 11M10 8L14 14',
  カ: 'M2 6L14 5L12 14L9 12M8 1Q7 11 2 14',
  む: 'M1 5L9 4M6 1V10C6 14 0 10 3 8S6 10 5 12Q5 16 13 13L12 9M11 3L14 6',
  ぅ: 'M8 2L12 3M5 7C15 2 15 10 9 13',
  ヤ: 'M1 8L14 4L11 9M5 2L9 14',
  は: 'M3 2Q1 9 3 14L4 11M6 6L14 5M10 2L11 12C10 16 4 13 7 11Q10 10 14 13',
  ふ: 'M6 2L10 4L8 5M7 7C15 15 7 15 5 13M4 9L1 12M12 9L15 12',
  ら: 'M6 2L10 4M4 5L3 10C13 3 18 14 7 14',
  へ: 'M1 9L6 4Q10 9 15 11',
  田: 'M2 3L3 14L14 13L13 2L2 3M8 3V13M3 9L13 8',
  中: 'M2 5L3 11L14 10L13 4L2 5M8 1V15',
  で: 'M2 5L14 3C8 4 4 13 12 14M11 7L12 9M13 6L15 8',
  '!': 'M9 2L8 10M8 13V14',
  '?': 'M4 5C4 0 14 1 12 6L8 10M8 13V14',
  '…': 'M8 3V4M8 8V9M8 13V14'
}
glyphs['ぁ'] = glyphs['あ']
glyphs['！'] = glyphs['!']
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { lettering } from './marginLettering'
import type { Study } from './sketchbookSamples'

const props = defineProps<{ item: Study; seed: number }>()
const text = computed(() => props.item.text ?? '')
const latin = computed(() => lettering(text.value, props.seed, lowercase))
const height = computed(() => !text.value ? 32 : latin.value ? latin.value.width + 4 : text.value.length * 16)
function pose(char: string, i: number) {
  const scale = char === 'ぁ' ? .7 : text.value === 'すやぁ' ? 1 - i * .12 : 1
  const tilt = ((props.seed * 5 + i * 7) % 13) - 6
  return `translate(${(1 - scale) * 14} ${i * 16}) rotate(${tilt} 8 8) scale(${scale})`
}
</script>

<template>
  <svg :viewBox="'0 0 16 ' + height" aria-hidden="true">
    <path v-if="item.path" :d="item.path" :transform="item.sideways ? 'translate(0 32) rotate(-90)' : undefined" />
    <g v-else-if="latin" :transform="'translate(1 ' + (height - 2) + ') rotate(-90)'">
      <path v-for="letter in latin.letters" :key="letter.x" :d="letter.path"
        :transform="'translate(' + letter.x + ' 0) rotate(' + letter.tilt + ' 3 5)'" />
      <path v-if="text.toLowerCase().startsWith('mine')" :d="'M1 13L' + latin.width + ' 12'" />
    </g>
    <g v-else>
      <path v-for="(char, i) in text" :key="i" :d="glyphs[char]" :transform="pose(char, i)" />
      <path v-if="text.startsWith('中田')" d="M2 29L13 2M4 31L15 4" />
    </g>
  </svg>
</template>

<style scoped>
svg {
  display: block;
  width: var(--margin, var(--space-4));
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: .62;
}
</style>
