<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import DText from '@/components/dtext.vue'
import languageIcon from '@/assets/gallery/language.svg'
import { parseDText } from '@/modules/dtext'
import { wikiTitle, type Board } from '@/modules/boards'
import { knownCommentary, loadCommentary } from '@/modules/artistCommentary'
import type { ArtistCommentary } from '@/modules/safebooru'

// What the artist wrote about the post, as the first text of its Information
// section. It shows nothing until the board has some. The board's translation
// is the default, and a switch in the corner shows the artist's own words
// instead. Three lines stay visible; a longer text fades on the third line,
// and a tap opens the rest. It opens and closes the way the facts card does:
// the height glides on the app's glide timing.

const props = defineProps<{ board: Board; postId: number }>()

const commentary = shallowRef<ArtistCommentary>()
const translated = ref(true)
const expanded = ref(false)
const overflows = ref(false)
const bodyId = useId()
const body = ref<HTMLElement>()
const section = ref<HTMLElement>()

let loading = 0
let reveal: Animation | undefined
watch(() => [props.board.key, props.postId] as const, async () => {
  const mine = ++loading
  reveal?.cancel()
  translated.value = true
  expanded.value = false
  overflows.value = false
  // A read that is already done is drawn with the page. One that is still on
  // its way comes in later, and the section grows into place instead of
  // pushing the column down in one step.
  const early = knownCommentary(props.board, props.postId)
  commentary.value = early.value
  if (early.known) return
  commentary.value = undefined
  const found = await loadCommentary(props.board, props.postId)
  if (mine !== loading || !found) return
  commentary.value = found
  await nextTick()
  growIn()
}, { immediate: true })

function growIn() {
  const element = section.value
  if (!element || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const style = getComputedStyle(element)
  const height = element.getBoundingClientRect().height
  const margin = style.marginBlockEnd
  element.style.overflow = 'hidden'
  const own = element.animate(
    { height: ['0px', `${height}px`], marginBlockEnd: ['0px', margin], opacity: [0, 1] },
    { duration: 280, easing: 'cubic-bezier(0.2, 0.75, 0.22, 1)' }
  )
  reveal = own
  const settle = () => {
    if (reveal !== own) return
    reveal = undefined
    element.style.overflow = ''
  }
  own.finished.then(settle, settle)
}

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
let motion: Animation | undefined
function measure() {
  const element = body.value
  if (element && !expanded.value && !motion) overflows.value = element.scrollHeight - element.clientHeight > 1
}
useResizeObserver(body, measure)

// The same timing as the facts card (--dur-glide, --ease-out-soft). The clamp
// is a class, so while the height animates its max-height and overflow are
// held by hand.
const glide = { duration: 280, easing: 'cubic-bezier(0.2, 0.75, 0.22, 1)' }
async function setOpen(open: boolean) {
  const element = body.value
  if (!element || expanded.value === open) return
  const from = element.getBoundingClientRect().height
  motion?.cancel()
  motion = undefined
  expanded.value = open
  await nextTick()
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  element.style.maxHeight = 'none'
  element.style.overflow = 'hidden'
  const to = open
    ? element.getBoundingClientRect().height
    : 3 * 1.55 * parseFloat(getComputedStyle(element).fontSize)
  const own = element.animate({ height: [`${from}px`, `${to}px`] }, glide)
  motion = own
  const settle = () => {
    if (motion !== own) return
    motion = undefined
    element.style.maxHeight = ''
    element.style.overflow = ''
    measure()
  }
  own.finished.then(settle, settle)
}

watch(shown, () => {
  motion?.cancel()
  expanded.value = false
  nextTick(measure)
})
const collapsed = computed(() => overflows.value && !expanded.value)
</script>

<template>
  <section v-if="shown" ref="section" class="commentary" :class="{ 'is-open': expanded }" aria-label="Artist commentary">
    <div :id="bodyId" ref="body" class="commentary-body" :class="{ 'is-clamped': !expanded, 'is-fadable': overflows }">
      <span v-if="canSwitch" class="commentary-gap" aria-hidden="true" />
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
        @click="setOpen(true)"
      />
    </div>
    <button
      v-if="canSwitch"
      class="button glass button-icon button-small commentary-switch"
      type="button"
      :aria-pressed="translated"
      aria-label="Translation"
      :title="translated ? 'Show the original text' : 'Show the translation'"
      @click="translated = !translated"
    ><img :src="languageIcon" alt=""></button>
    <button
      v-if="overflows && expanded"
      class="commentary-less"
      type="button"
      :aria-controls="bodyId"
      :aria-expanded="true"
      @click="setOpen(false)"
    >Show less</button>
  </section>
</template>

<style scoped>
.commentary {
  position: relative;
  /* Keeps the switch's z-index inside the section, below flyouts and the header. */
  isolation: isolate;
  margin-block-end: 0.9rem;
  font-size: 0.9rem;
  line-height: 1.55;
}
.commentary-body { position: relative; overflow-wrap: anywhere; }
.commentary-body.is-clamped { max-height: calc(3 * 1.55em); overflow: hidden; }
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
.commentary-title { display: block; color: hsl(var(--primary-text)); }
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
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.commentary-more:focus-visible { outline: 2px solid hsl(var(--primary-text)); outline-offset: 2px; border-radius: var(--radius-s); }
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
@media (prefers-reduced-motion: reduce) { .commentary-body.is-fadable { transition: none; } }
</style>

<style>
@property --commentary-fade { syntax: '<length>'; inherits: false; initial-value: 0px; }
</style>
