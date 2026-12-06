<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, toRef, useId, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import DText from '@/components/dtext.vue'
import Loader from '@/components/loader.vue'
import { galleryLink, wikiTitle, type AnyBoard } from '@/modules/boards'
import { parseDText } from '@/modules/dtext'
import { displayTag } from '@/modules/searchQuery'
import { suspended } from '@/modules/shortcuts'
import { tagCategoryKey } from '@/modules/tagCategories'
import { useTagSearchLinks } from '@/modules/tagSearchLinks'
import backIcon from '@/assets/gallery/back.svg'
import closeIcon from '@/assets/search/clear.svg'

const props = defineProps<{ board: AnyBoard | undefined; boardKey: string }>()

type WikiPage = Awaited<ReturnType<AnyBoard['wiki']>>

// Pages read in this session, so going back or reopening a tag is instant.
const pages = new Map<string, Promise<WikiPage>>()

const dialog = ref<HTMLDialogElement>()
const titleId = useId()
const route = useRoute()
const links = useTagSearchLinks(toRef(props, 'boardKey'))

/** The tags read in this card, the shown one last; back steps down the list. */
const trail = ref<{ title: string; category?: string }[]>([])
const current = computed(() => trail.value.at(-1))
const previous = computed(() => trail.value.at(-2))
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')
const page = shallowRef<WikiPage>()
const retry = ref(0)
let open = false

const blocks = computed(() => page.value ? parseDText(page.value.content, props.board?.base ?? '') : [])
const aliases = computed(() => page.value?.aliases?.filter(Boolean).map((name) => name.replaceAll('_', ' ')) ?? [])
const category = computed(() => current.value && (current.value.category ?? tagCategoryKey(current.value.title)))
const state = computed(() => current.value ? links.state(current.value.title) : 0)

watch([current, retry], async ([entry]) => {
  const board = props.board
  if (!entry || !board) return
  const key = `${board.key} ${wikiTitle(entry.title)}`
  let request = pages.get(key)
  if (!request) {
    request = board.wiki(entry.title)
    pages.set(key, request)
    request.catch(() => pages.delete(key))
  }
  status.value = 'loading'
  page.value = undefined
  try {
    const result = await request
    if (current.value !== entry) return
    page.value = result
    status.value = result ? 'ready' : 'missing'
  } catch {
    if (current.value === entry) status.value = 'error'
  }
})

function show(tag: string, tagCategory?: string) {
  trail.value = [{ title: tag, category: tagCategory }]
  if (!open) {
    open = true
    suspended.value++
  }
  if (!dialog.value?.open) dialog.value?.showModal()
}

function close() {
  dialog.value?.close()
}

function closed() {
  if (!open) return
  open = false
  suspended.value--
}

function readLinked(title: string) {
  trail.value = [...trail.value, { title: wikiTitle(title) }]
  dialog.value?.querySelector('.wiki-scroll')?.scrollTo({ top: 0 })
}

function back() {
  trail.value = trail.value.slice(0, -1)
}

// Safari has no closedby yet: a click on the backdrop lands on the dialog itself.
function backdropClick(event: MouseEvent) {
  const element = dialog.value
  if (!element || event.target !== element || 'closedBy' in HTMLDialogElement.prototype) return
  const rect = element.getBoundingClientRect()
  const inside = rect.top <= event.clientY && event.clientY <= rect.bottom &&
    rect.left <= event.clientX && event.clientX <= rect.right
  if (!inside) close()
}

// Following a search or post link leaves the post, so the card goes with it.
watch(() => route.fullPath, close)
onUnmounted(() => {
  if (open) suspended.value--
  open = false
})

defineExpose({ show })
</script>

<template>
  <dialog
    ref="dialog"
    class="tag-wiki glass-rim"
    closedby="any"
    :aria-labelledby="titleId"
    @close="closed"
    @click="backdropClick"
  >
    <template v-if="current">
      <header class="wiki-head">
        <button
          v-if="previous"
          class="button button-quiet button-icon button-small"
          type="button"
          :aria-label="`Back to ${displayTag(previous.title)}`"
          :title="`Back to ${displayTag(previous.title)}`"
          @click="back"
        >
          <img :src="backIcon" alt="">
        </button>
        <h2 :id="titleId" class="wiki-title" :class="category && `tag-${category}`">{{ displayTag(current.title) }}</h2>
        <button class="button button-quiet button-icon button-small" type="button" aria-label="Close" title="Close" @click="close">
          <img :src="closeIcon" alt="">
        </button>
      </header>
      <div class="wiki-scroll">
        <p v-if="aliases.length" class="wiki-aliases">{{ aliases.join(' · ') }}</p>
        <p v-if="status === 'loading'" class="wiki-status" role="status"><Loader size="1.6rem" /><span class="visually-hidden">Loading the wiki page…</span></p>
        <p v-else-if="status === 'error'" class="wiki-status" role="alert">
          Could not load the wiki from {{ board?.label ?? boardKey }}.
          <button class="button button-small" type="button" @click="retry++">Try again</button>
        </p>
        <p v-else-if="status === 'missing'" class="wiki-status" role="status">{{ board?.label ?? boardKey }} has no wiki page for this tag.</p>
        <p v-else-if="!blocks.length" class="wiki-status" role="status">This wiki page is empty.</p>
        <DText v-else :blocks="blocks" :board="boardKey" :wiki-href="(title) => board?.wikiUrl(wikiTitle(title)) ?? '#'" @wiki="readLinked" />
      </div>
      <footer class="wiki-actions">
        <RouterLink class="button button-primary button-small" :to="galleryLink(boardKey, { tags: current.title })">Search tag</RouterLink>
        <RouterLink
          class="button button-icon button-small search-toggle"
          :class="{ 'is-on': state === 1 }"
          :to="links.link(current.title, false)"
          :aria-label="state === 1 ? 'Remove from search' : 'Add to search'"
          :title="state === 1 ? 'Remove from search' : 'Add to search'"
        >+</RouterLink>
        <RouterLink
          class="button button-icon button-small search-toggle"
          :class="{ 'is-on': state === -1 }"
          :to="links.link(current.title, true)"
          :aria-label="state === -1 ? 'Stop excluding from search' : 'Exclude from search'"
          :title="state === -1 ? 'Stop excluding from search' : 'Exclude from search'"
        >−</RouterLink>
        <a
          v-if="board?.wikiUrl"
          class="button button-quiet button-small wiki-external"
          :href="board.wikiUrl(wikiTitle(current.title))"
          target="_blank"
          rel="noopener noreferrer"
        >On {{ board.label }}</a>
      </footer>
    </template>
  </dialog>
</template>

<style scoped>
.tag-wiki {
  width: min(34rem, calc(100vw - 2rem));
  max-height: min(40rem, calc(100svh - 6rem));
  margin: 12svh auto auto;
  padding: 0;
  border: 0;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  overflow: hidden;
  overscroll-behavior: contain;
}
.tag-wiki[open] {
  display: flex;
  flex-direction: column;
  animation: wiki-in 260ms var(--gallery-ease);
}
.tag-wiki::backdrop {
  background: hsl(var(--compl-background) / 45%);
  overflow: hidden;
  overscroll-behavior: contain;
}
@keyframes wiki-in {
  from { opacity: 0; transform: translateY(0.75rem) scale(0.98); }
}
.wiki-head {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.75rem 0.75rem 0.25rem 1.25rem;
}
.wiki-head .button:first-child { margin-inline-start: -0.75rem; }
.wiki-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.wiki-scroll {
  min-height: 0;
  flex: 1;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0.25rem 1.25rem 1rem;
  font-size: 0.9rem;
}
.wiki-aliases {
  margin: 0 0 0.75rem;
  color: hsl(var(--text-muted));
  font-size: 0.8rem;
}
.wiki-status {
  display: grid;
  justify-items: center;
  gap: 0.75rem;
  margin: 0;
  padding-block: 1.5rem;
  color: hsl(var(--text-muted));
  text-align: center;
}
.wiki-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem 1.25rem 1rem;
  border-block-start: 1px solid hsl(var(--neutral-light) / 9%);
}
.wiki-external { margin-inline-start: auto; }
.search-toggle { font-size: 1.1rem; font-weight: 800; }
.search-toggle.is-on { --_fill: var(--fill-tint); color: hsl(var(--primary-text)); }

/* Phones: a sheet from the bottom edge, in reach of the thumb. */
@media (max-width: 640px) {
  .tag-wiki {
    width: 100%;
    max-width: none;
    max-height: 85svh;
    margin: auto 0 0;
    border-radius: var(--radius-m) var(--radius-m) 0 0;
  }
  .tag-wiki[open] { animation-name: wiki-up; }
  .wiki-actions { padding-block-end: max(1rem, env(safe-area-inset-bottom)); }
}
@keyframes wiki-up {
  from { transform: translateY(100%); }
}
@media (prefers-reduced-motion: reduce) {
  .tag-wiki[open] { animation: none; }
}
</style>
