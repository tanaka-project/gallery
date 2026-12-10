<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import DText from '@/components/dtext.vue'
import { parseDText } from '@/modules/dtext'
import { wikiTitle, type Board } from '@/modules/boards'
import type { ArtistCommentary } from '@/modules/safebooru'

// What the artist wrote about the post, as the first text of its Information
// section. It shows nothing until the board has some. The board's translation
// is the default, and a switch in the corner shows the artist's own words
// instead. Three lines stay visible; a longer text fades on the third line,
// and a tap opens the rest.

const props = defineProps<{ board: Board; postId: number }>()

const commentary = shallowRef<ArtistCommentary>()
const translated = ref(true)
const expanded = ref(false)
const overflows = ref(false)
const bodyId = useId()
const body = ref<HTMLElement>()

let loading = 0
watch(() => [props.board.key, props.postId] as const, async () => {
  const mine = ++loading
  commentary.value = undefined
  translated.value = true
  expanded.value = false
  overflows.value = false
  const load = props.board.artistCommentary
  if (!load) return
  // A board without commentary, or one that refuses the read, shows nothing.
  const found = await load(props.postId).catch(() => undefined)
  if (mine === loading) commentary.value = found
}, { immediate: true })

const canSwitch = computed(() => Boolean(commentary.value?.original && commentary.value.translated))
const shown = computed(() => {
  const value = commentary.value
  if (!value) return undefined
  return (translated.value ? value.translated ?? value.original : value.original ?? value.translated)
})
const blocks = computed(() => shown.value?.description ? parseDText(shown.value.description, props.board.base, props.board.family) : [])
const wikiHref = (title: string) => props.board.wikiUrl(wikiTitle(title))

// Only a collapsed box can tell whether the text is longer than it shows; an
// open one keeps the last answer, so "Show less" stays available.
function measure() {
  const element = body.value
  if (element && !expanded.value) overflows.value = element.scrollHeight - element.clientHeight > 1
}
useResizeObserver(body, measure)
watch(shown, () => {
  expanded.value = false
  nextTick(measure)
})
const collapsed = computed(() => overflows.value && !expanded.value)
</script>

<template>
  <section v-if="shown" class="commentary" :class="{ 'is-open': expanded }" aria-label="Artist commentary">
    <div :id="bodyId" ref="body" class="commentary-body" :class="{ 'is-clamped': !expanded, 'is-faded': collapsed }">
      <button
        v-if="canSwitch"
        class="button glass button-small commentary-switch"
        type="button"
        :aria-pressed="translated"
        title="Show the translation"
        @click="translated = !translated"
      >Translation</button>
      <strong v-if="shown.title" class="commentary-title">{{ shown.title }}</strong>
      <DText v-if="blocks.length" :blocks="blocks" :board="board.key" :board-base="board.base" :wiki-href="wikiHref" />
      <!-- Over the text, so a tap anywhere on it opens it; links wait until it is open. -->
      <button
        v-if="collapsed"
        class="commentary-more"
        type="button"
        aria-label="Show the full commentary"
        :aria-controls="bodyId"
        :aria-expanded="false"
        @click="expanded = true"
      />
    </div>
    <button
      v-if="overflows && expanded"
      class="commentary-less"
      type="button"
      :aria-controls="bodyId"
      :aria-expanded="true"
      @click="expanded = false"
    >Show less</button>
  </section>
</template>

<style scoped>
.commentary {
  position: relative;
  margin-block-end: 0.9rem;
  font-size: 0.9rem;
  line-height: 1.55;
}
.commentary-body { position: relative; overflow-wrap: anywhere; }
.commentary-body.is-clamped { max-height: calc(3 * 1.55em); overflow: hidden; }
/* The third line fades out, which says that there is more under it. */
.commentary-body.is-faded {
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 1.55em), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - 1.55em), transparent);
}
/* The text wraps around the switch, so no line runs under it. */
.commentary-switch { float: right; margin: 0 0 0.25rem 0.6rem; }
.commentary-title { display: block; color: hsl(var(--primary-text)); }
/* Paragraph gaps would make the three lines uneven; they return once it is open. */
.commentary-body :deep(.dtext) { gap: 0; }
.commentary.is-open .commentary-body :deep(.dtext) { gap: 0.6rem; }
.commentary-more {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.commentary-more:focus-visible { outline: 2px solid hsl(var(--primary-text)); outline-offset: 2px; border-radius: var(--radius-s); }
/* The switch stays tappable above the layer that opens the text. */
.commentary-switch { position: relative; z-index: 1; }
.commentary-less {
  margin-block-start: 0.25rem;
  padding: 0.2rem 0;
  border: 0;
  background: none;
  color: hsl(var(--text-muted));
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}
.commentary-less:is(:hover, :focus-visible) { text-decoration: underline; }
</style>
