<route>
name: kitchensearchpanel
meta:
  title: Search panel prototype
</route>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import SearchPanelPrototype from '@/devtools/searchPanelPrototype.vue'
import { matches, matchesCriteria, postsFor, scopes, type Criterion, type FakePost } from '@/devtools/searchPanelData'
import type { SearchRating } from '@/modules/searchQuery'
import { isMobileKey } from '@/types/symbols'

// A clickable prototype of the full-height search panel, on fake data: the
// gallery layout with the panel as its column on the desktop, and the sheet
// it would become on a phone. Nothing here reads a board or the server.
const mobile = inject(isMobileKey)
const scope = ref('favorites')
const terms = ref<string[]>([])
const ratings = ref<SearchRating[]>(['safe', 'sensitive', 'questionable', 'explicit'])
const sort = ref('saved')
const criteria = ref<Criterion[]>([])
const library = computed(() => postsFor(scopes.find((item) => item.id === scope.value) ?? scopes[0]))
const found = computed<FakePost[]>(() => {
  const posts = library.value.filter((post) => ratings.value.includes(post.rating) && matches(post, terms.value) && matchesCriteria(post, criteria.value))
  if (sort.value === 'oldest') return [...posts].reverse()
  if (sort.value === 'posted') return [...posts].sort((a, b) => a.posted - b.posted)
  if (sort.value === 'score') return [...posts].sort((a, b) => b.score - a.score)
  if (sort.value === 'favorites') return [...posts].sort((a, b) => b.favorites - a.favorites)
  return posts
})
const noun = computed(() => scope.value === 'favorites' ? 'favorites' : 'posts')

// Leaving a board for your own posts shows every rating, and back, as in the app.
watch(scope, (next, previous) => {
  const yours = (id: string) => scopes.find((item) => item.id === id)?.kind === 'yours'
  if (yours(next) && !yours(previous)) ratings.value = ['safe', 'sensitive', 'questionable', 'explicit']
  if (!yours(next) && yours(previous)) ratings.value = ['safe', 'sensitive']
  sort.value = 'saved'
})

// Simulated tag reading for the card under the list.
const reading = ref<{ done: number; total: number }>()
let timer: ReturnType<typeof setInterval> | undefined
function simulateReading() {
  clearInterval(timer)
  reading.value = { done: 0, total: 240 }
  timer = setInterval(() => {
    if (!reading.value) return
    reading.value = { ...reading.value, done: Math.min(reading.value.total, reading.value.done + 2) }
    if (reading.value.done >= reading.value.total) {
      clearInterval(timer)
      setTimeout(() => { reading.value = undefined }, 600)
    }
  }, 150)
}
onBeforeUnmount(() => clearInterval(timer))

// The phone sheet: a modal dialog tall enough for the list above the field.
const sheet = ref<HTMLDialogElement>()
const panel = ref<InstanceType<typeof SearchPanelPrototype>>()
const viewport = ref({ top: 0, height: 0 })
function fit() {
  const visual = window.visualViewport
  viewport.value = { top: visual?.offsetTop ?? 0, height: visual?.height ?? window.innerHeight }
}
function openSheet() {
  fit()
  sheet.value?.showModal()
  panel.value?.focus()
}
window.visualViewport?.addEventListener('resize', fit)
window.visualViewport?.addEventListener('scroll', fit)
onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener('resize', fit)
  window.visualViewport?.removeEventListener('scroll', fit)
})
function backdropClose(event: MouseEvent) {
  if (event.target === sheet.value) sheet.value?.close()
}
</script>

<template>
  <section class="kitchen-search gallery">
    <h1 class="visually-hidden">Search panel prototype</h1>
    <aside v-if="!mobile" class="ks-column">
      <SearchPanelPrototype
        v-model:scope="scope"
        v-model:terms="terms"
        v-model:ratings="ratings"
        v-model:sort="sort"
        v-model:criteria="criteria"
        :found="found"
        :reading="reading"
      />
    </aside>
    <div class="ks-results">
      <div class="ks-bar">
        <p><strong>{{ found.length }}</strong> {{ noun }} · prototype on fake data</p>
        <button type="button" class="button button-m" :disabled="Boolean(reading)" @click="simulateReading">Simulate tag reading</button>
        <button v-if="mobile" type="button" class="button button-m button-primary" @click="openSheet">Open search</button>
      </div>
      <ul class="ks-grid">
        <li
          v-for="post in found"
          :key="post.id"
          class="ks-tile"
          :style="{ '--hue': post.hue, viewTransitionName: `ks-post-${post.id}` }"
        >
          <span>{{ post.tags[1] }}</span>
          <small>{{ post.rating }} · {{ post.width }}×{{ post.height }} · {{ post.filetype }} · ★{{ post.score }}</small>
        </li>
      </ul>
      <p v-if="!found.length" class="ks-empty">Tanaka couldn’t find anything.</p>
    </div>

    <dialog
      v-if="mobile"
      ref="sheet"
      class="ks-sheet"
      :style="{ '--vv-top': `${viewport.top}px`, '--vv-height': `${viewport.height}px` }"
      aria-label="Search"
      @click="backdropClose"
    >
      <SearchPanelPrototype
        ref="panel"
        v-model:scope="scope"
        v-model:terms="terms"
        v-model:ratings="ratings"
        v-model:sort="sort"
        v-model:criteria="criteria"
        mobile
        :found="found"
        :reading="reading"
        @close="sheet?.close()"
      />
    </dialog>
  </section>
</template>

<style scoped>
.kitchen-search { padding-block-end: 2rem; }

/* The column fills the window's height under the header, like the gallery's
   panel at its tallest, with the same gap at the bottom. */
@media (min-width: 1025px) {
  .ks-column {
    position: sticky;
    align-self: start;
    top: calc(var(--header-bottom) + var(--header-overhang));
    box-sizing: border-box;
    height: calc(100dvh - var(--header-bottom) - var(--header-overhang) - 0.5rem);
    padding: 1.25rem;
    border-radius: var(--radius-m);
    background: hsl(var(--surface));
    /* A window too short for the panel scrolls the column rather than crushing the list. */
    overflow-y: auto;
  }
}

.ks-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-block-end: var(--space-3);
  padding-inline: var(--space-2);
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}
.ks-bar p { margin: 0 auto 0 0; }

.ks-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.ks-tile {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  aspect-ratio: 3 / 4;
  padding: var(--space-2);
  border-radius: var(--radius-s);
  background:
    radial-gradient(circle at 30% 25%, hsl(calc(var(--hue) + 30) 70% 72% / 80%), transparent 60%),
    linear-gradient(160deg, hsl(var(--hue) 55% 45%), hsl(calc(var(--hue) - 40) 45% 22%));
  color: #fff;
  font-size: var(--type-meta);
  font-weight: 700;
  text-shadow: 0 1px 3px rgb(0 0 0 / 60%);
}
.ks-tile small { font-weight: 600; opacity: 0.75; }
.ks-empty { color: hsl(var(--text-muted)); text-align: center; padding-block: 4rem; }

/* The phone sheet: from just under the status bar to the bottom of the
   visible viewport, so the keyboard never covers the field. */
.ks-sheet {
  position: fixed;
  inset: calc(var(--vv-top) + var(--safe-top, 0px) + 2.5rem) 0 auto;
  box-sizing: border-box;
  width: 100%;
  max-width: none;
  height: calc(var(--vv-height) - var(--safe-top, 0px) - 2.5rem);
  max-height: none;
  margin: 0;
  padding: 1.25rem 1.25rem calc(1rem + env(safe-area-inset-bottom));
  border: 0;
  border-radius: var(--radius-m) var(--radius-m) 0 0;
  background: hsl(var(--surface));
  color: inherit;
  overflow: hidden;
}
.ks-sheet::backdrop { background: rgb(0 0 0 / 45%); }
</style>
