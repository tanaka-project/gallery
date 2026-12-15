<script setup lang="ts">
import { reduceMotion } from '@/modules/interfaceSettings'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import languageIcon from '@/assets/gallery/language.svg'
import type { Board } from '@/modules/boards'
import { knownCommentary, loadCommentary } from '@/modules/artistCommentary'
import type { ArtistCommentary } from '@/modules/safebooru'
import { commentaryOpen, commentaryOriginal } from '@/modules/postViewer'
import { cssEase } from '@/modules/motion'

// What the artist wrote about the post, as the first text of its Information
// section. It shows nothing until the board has some. The board's translation
// is the default, and a switch in the corner shows the artist's own words
// instead. Three lines stay visible; a text at least two lines longer fades
// on the third line, and a tap opens the rest (one more line shows whole). It opens and closes the way the facts card does:
// the height glides on the app's glide timing.

const props = defineProps<{ board: Board; postId: number }>()

const commentary = shallowRef<ArtistCommentary>()
const translated = ref(true)
const section = ref<HTMLElement>()

let loading = 0
let reveal: Animation | undefined
watch(() => [props.board.key, props.postId] as const, async () => {
  const mine = ++loading
  reveal?.cancel()
  translated.value = !commentaryOriginal.value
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
  if (!element || reduceMotion()) return
  const style = getComputedStyle(element)
  const height = element.getBoundingClientRect().height
  const margin = style.marginBlockEnd
  element.style.overflow = 'hidden'
  const own = element.animate(
    { height: ['0px', `${height}px`], marginBlockEnd: ['0px', margin], opacity: [0, 1] },
    { duration: 280, easing: cssEase('--ease-out-soft') }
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
</script>

<template>
  <section v-if="shown" ref="section" class="artist-commentary" aria-label="Artist commentary">
    <ExpandableDText :board="board" :title="shown.title" :description="shown.description"
      :initially-open="commentaryOpen" expand-label="Show the full commentary">
      <template v-if="canSwitch" #action>
        <button
          class="button glass button-icon button-m"
          type="button"
          :aria-pressed="translated"
          aria-label="Translation"
          :data-tip="translated ? 'Show the original text' : 'Show the translation'"
          @click="translated = !translated"
        ><img :src="languageIcon" alt=""></button>
      </template>
    </ExpandableDText>
  </section>
</template>

<style scoped>
.artist-commentary { margin-block-end: 0.9rem; }
</style>
