<script setup lang="ts">
import { computed, inject, ref, useId, watch } from 'vue'
import DText from '@/components/dtext.vue'
import { parseDText } from '@/modules/dtext'
import { useClamp } from '@/modules/clamp'
import { wikiTitle, type AnyBoard } from '@/modules/boards'
import { openWikiKey } from '@/types/symbols'

const props = withDefaults(defineProps<{
  lines?: number
  board: AnyBoard
  title?: string
  description?: string
  initiallyOpen?: boolean
  expandLabel: string
}>(), { lines: 3 })
const bodyId = useId()
const body = ref<HTMLElement>()
const { expanded, overflows, setOpen, reset } = useClamp(body, () => props.lines, 1.55)
const blocks = computed(() => props.description ? parseDText(props.description, props.board.base, props.board.family) : [])
const wikiHref = (title: string) => props.board.wikiUrl(wikiTitle(title))
const openWiki = inject(openWikiKey, undefined)

watch(() => [props.board.key, props.title, props.description, props.lines], () => {
  overflows.value = false
  reset(props.initiallyOpen)
}, { immediate: true })
const collapsed = computed(() => overflows.value && !expanded.value)
</script>

<template>
  <div class="commentary" :class="{ 'is-open': expanded }">
    <div :id="bodyId" ref="body" class="commentary-body" :class="{ 'is-clamped': overflows && !expanded, 'is-fadable': overflows }">
      <span v-if="$slots.action" class="commentary-gap" aria-hidden="true" />
      <strong v-if="title" class="commentary-title">{{ title }}</strong>
      <DText v-if="blocks.length" :blocks="blocks" :board="board.key" :board-base="board.base" :wiki-href="wikiHref" @wiki="(title, from) => openWiki?.(title, from)" />
      <!-- Over the text, so a tap anywhere on it opens it; links wait until it is open. -->
      <button
        v-if="collapsed"
        class="commentary-more"
        type="button"
        :aria-label="expandLabel"
        :aria-controls="bodyId"
        :aria-expanded="false"
        @click="setOpen(true)"
      />
    </div>
    <div v-if="$slots.action" class="commentary-switch"><slot name="action" /></div>
    <button
      v-if="overflows && expanded"
      class="button button-quiet button-s button-hang commentary-less"
      type="button"
      :aria-controls="bodyId"
      @click="setOpen(false)"
    >Show less</button>
  </div>
</template>

<style scoped>
.commentary {
  position: relative;
  /* Keeps the switch's z-index inside the section, below flyouts and the header. */
  isolation: isolate;
  font-size: var(--type-body);
  line-height: 1.55;
}
.commentary-body { position: relative; overflow-wrap: anywhere; }
.commentary-body.is-clamped { max-height: calc(v-bind('props.lines') * 1.55em); overflow: hidden; }
/* The third line fades out, which says that there is more under it. The fade
   is a registered length, so opening the text lets it melt away with the
   height instead of snapping off. */
.commentary-body.is-fadable {
  --commentary-fade: 1.55em;
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - var(--commentary-fade)), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - var(--commentary-fade)), transparent);
  transition: --commentary-fade var(--dur-glide) var(--ease-out-soft);
}
.commentary.is-open .commentary-body.is-fadable { --commentary-fade: 0px; }
/* The switch floats, so the text wraps around it. */
.commentary-switch { position: absolute; inset-block-start: 0; inset-inline-end: 0; z-index: 1; }
/* The switch sits outside the clipped text, so its glow is not cut off; this
   empty float, the size of the switch, makes the text wrap around it. */
.commentary-gap {
  float: right;
  width: var(--size-m);
  height: var(--size-m);
  margin: 0 0 0.2rem 0.6rem;
  shape-outside: circle(50%);
}
.commentary-title { display: block; color: hsl(var(--link)); }
/* The reader lays its blocks out as a grid, which would take the whole column
   away from the float. Plain blocks wrap around it. Paragraph gaps would make
   the three lines uneven, so they return once it is open. */
.commentary-body :deep(.dtext), .commentary-body :deep(.dtext-runs) { display: block; }
.commentary-body :deep(.dtext > * + *), .commentary-body :deep(.dtext-runs > * + *) { margin-block-start: 0; }
.commentary.is-open .commentary-body :deep(.dtext > * + *), .commentary.is-open .commentary-body :deep(.dtext-runs > * + *) { margin-block-start: 0.6rem; }
.commentary-more {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  background: none;
  -webkit-tap-highlight-color: transparent;
}
.commentary-less {
  margin-block-start: var(--space-1);
}
html.reduce-motion .commentary-body.is-fadable { transition: none; }
</style>

<style>
@property --commentary-fade { syntax: '<length>'; inherits: false; initial-value: 0px; }
</style>
