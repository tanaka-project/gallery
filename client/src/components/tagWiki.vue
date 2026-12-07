<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, toRef, useId, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import DText from '@/components/dtext.vue'
import Loader from '@/components/loader.vue'
import TagGlyph from '@/components/tagGlyph.vue'
import { galleryLink, wikiTitle, type AnyBoard } from '@/modules/boards'
import { embeddedPosts, parseDText, wikiLinks, type Block } from '@/modules/dtext'
import { easeInQuad, easeOutExpo, spring } from '@/modules/motion'
import type { Post } from '@/modules/safebooru'
import { displayTag } from '@/modules/searchQuery'
import { suspended } from '@/modules/shortcuts'
import { isTagCategoryKnown, rememberTagCategory, tagCategoryKey } from '@/modules/tagCategories'
import { useTagSearchLinks } from '@/modules/tagSearchLinks'
import type { Artist } from '@/modules/artistLinks'
import backIcon from '@/assets/gallery/back.svg'
import sourceIcon from '@/assets/gallery/source.svg'
import boardIcon from '@/assets/gallery/board.svg'
import closeIcon from '@/assets/search/clear.svg'

// A tag's wiki page. On desktop it floats beside the tag column, grown out
// of the ? that opened it like the post details card; narrower screens get
// a sheet from the bottom edge. It is a modal dialog either way, so focus,
// Escape and a click outside behave as everywhere else.
const props = defineProps<{ board: AnyBoard | undefined; boardKey: string }>()

type WikiPage = NonNullable<Awaited<ReturnType<AnyBoard['wiki']>>>
interface Loaded { page?: WikiPage; blocks: Block[]; posts: Map<number, Post>; assets: Map<number, Post>; artist?: Artist }

// Pages read in this session, so going back or reopening a tag is instant.
const pages = new Map<string, Promise<Loaded>>()
const exampleLimit = 30

const dialog = ref<HTMLDialogElement>()
const titleId = useId()
const route = useRoute()
const links = useTagSearchLinks(toRef(props, 'boardKey'))
const floating = useMediaQuery('(min-width: 1025px)')

/** The tags read in this card, the shown one last; back steps down the list. */
const trail = ref<{ title: string; category?: string; key: number }[]>([])
const current = computed(() => trail.value.at(-1))
const previous = computed(() => trail.value.at(-2))
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')
const loaded = shallowRef<Loaded>()
const retry = ref(0)
let open = false
let closing = false
let anchor: HTMLElement | undefined
let entries = 0

const aliases = computed(() => {
  const names = [...(loaded.value?.artist?.otherNames ?? []), ...(loaded.value?.page?.aliases ?? [])]
    .filter(Boolean).map((name) => name.replaceAll('_', ' '))
  const seen = new Set<string>()
  return names.filter((name) => !seen.has(name.toLowerCase()) && Boolean(seen.add(name.toLowerCase())))
})
const artist = computed(() => loaded.value?.artist)
const activeLinks = computed(() => artist.value?.links.filter((link) => link.active) ?? [])
const oldLinks = computed(() => artist.value?.links.filter((link) => !link.active) ?? [])
const viewUrl = computed(() => {
  const title = current.value?.title
  if (!title || !props.board?.wikiUrl) return undefined
  return artist.value ? props.board.artistUrl(title) : props.board.wikiUrl(wikiTitle(title))
})
const category = computed(() => current.value && (current.value.category ?? tagCategoryKey(current.value.title)))
const state = computed(() => current.value ? links.state(current.value.title) : 0)
const boardName = computed(() => props.board?.label ?? props.boardKey)

// Artist tags often have no wiki page but always an artist entry with the
// artist's other names and links. Pages reached by a link learn their
// category first, which also colours the title.
async function artistOf(board: AnyBoard, name: string, category?: string) {
  if (!category && !isTagCategoryKnown(name)) {
    rememberTagCategory(name, (await board.tagCategory(name).catch(() => undefined)) ?? -1)
  }
  if ((category ?? tagCategoryKey(name)) !== 'artist') return undefined
  return board.artist(name).catch(() => undefined)
}

async function fetchPage(board: AnyBoard, title: string, category?: string): Promise<Loaded> {
  const [page, artist] = await Promise.all([board.wiki(title), artistOf(board, wikiTitle(title), category)])
  const blocks = page ? parseDText(page.content, board.base, board.family) : []
  learnLinkCategories(board, blocks)
  const posts = new Map<number, Post>()
  const assets = new Map<number, Post>()
  const ids = embeddedPosts(blocks).slice(0, exampleLimit)
  const assetIds = embeddedPosts(blocks, true).slice(0, exampleLimit)
  // Danbooru finds several posts, or media assets, by id in one request; the
  // examples are a nicety, so a failure leaves them as plain links.
  await Promise.all([
    ids.length && board.family === 'danbooru2'
      ? board.posts([`id:${ids.join(',')}`], ids.length).then((found) => found.forEach((post) => posts.set(post.id, post)), () => {})
      : undefined,
    assetIds.length && board.mediaAssets
      ? board.mediaAssets(assetIds).then((found) => found.forEach((asset) => assets.set(asset.id, asset)), () => {})
      : undefined
  ])
  return { page, blocks, posts, assets, artist }
}

// Links in the text take their tag's colour, as on Danbooru. One request
// covers the page; the colours fade in when it answers.
function learnLinkCategories(board: AnyBoard, blocks: Block[]) {
  if (!board.tagCategories) return
  const names = [...new Set(wikiLinks(blocks).map(wikiTitle))].filter((name) => name && !name.includes(',') && !isTagCategoryKnown(name))
  if (!names.length) return
  board.tagCategories(names).then((found) => {
    for (const name of names) rememberTagCategory(name, found.get(name) ?? -1)
  }, () => {})
}

watch([current, retry], async ([entry]) => {
  const board = props.board
  if (!entry || !board) return
  const key = `${board.key} ${wikiTitle(entry.title)}`
  let request = pages.get(key)
  if (!request) {
    request = fetchPage(board, entry.title, entry.category)
    pages.set(key, request)
    request.catch(() => pages.delete(key))
  }
  status.value = 'loading'
  loaded.value = undefined
  try {
    const result = await request
    if (current.value !== entry) return
    await reflow(() => {
      loaded.value = result
      status.value = result.page || result.artist ? 'ready' : 'missing'
    })
  } catch {
    if (current.value === entry) await reflow(() => { status.value = 'error' })
  }
})

// --- Placement --------------------------------------------------------------

const margin = 12
const gap = 14
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function area() {
  const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 72
  return { top: header + margin, bottom: window.innerHeight - margin, left: margin, right: window.innerWidth - margin }
}

/** Beside the tag column, level with the ?, kept inside the window. */
function place() {
  const element = dialog.value
  if (!element) return
  if (!floating.value || !anchor?.isConnected) {
    element.style.removeProperty('left')
    element.style.removeProperty('top')
    element.style.removeProperty('max-height')
    element.style.removeProperty('transform-origin')
    return
  }
  const bounds = area()
  element.style.maxHeight = `${bounds.bottom - bounds.top}px`
  const mark = anchor.getBoundingClientRect()
  const column = (anchor.closest('.post-info') ?? anchor).getBoundingClientRect()
  const width = element.offsetWidth
  const height = element.offsetHeight
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), value))
  const x = clamp(column.left - gap - width, bounds.left, bounds.right - width)
  const markY = mark.top + mark.height / 2
  // The title sits level with the tag; a tall page moves up to stay in view.
  const y = clamp(markY - 36, bounds.top, bounds.bottom - height)
  element.style.left = `${Math.round(x)}px`
  element.style.top = `${Math.round(y)}px`
  element.style.transformOrigin = `${Math.round(Math.min(width, mark.left - x))}px ${Math.round(clamp(markY - y, 16, height - 16))}px`
}

// --- Motion -----------------------------------------------------------------

const arrive = spring(1, 170, 20, 0)
const glide = spring(1, 220, 26, 0)

// Size and position changes animate `top` and `height`, read from layout:
// the computed top and offsetHeight ignore the enter motion's scale and
// translate, and an animated top or height reads as its current frame. The card keeps
// the box it last settled on, so a resize that starts mid-way continues from
// where the card is drawn instead of jumping.
let resizing: Animation | undefined
let settled: { top: number; height: number } | undefined

/** The card's box as drawn: an animated top or height reads as its current frame. */
function box(element: HTMLElement) {
  return { top: parseFloat(getComputedStyle(element).top) || 0, height: element.offsetHeight }
}

function settle() {
  const element = dialog.value
  if (!element?.open || closing) return
  const moving = resizing && (resizing.playState === 'running' || resizing.playState === 'paused')
  const from = moving || !settled ? box(element) : settled
  resizing?.cancel()
  resizing = undefined
  place()
  const to = box(element)
  settled = to
  const moved = floating.value && Math.abs(from.top - to.top) >= 1
  if (reduced() || (!moved && Math.abs(from.height - to.height) < 1)) return
  const motion = element.animate({
    ...(moved ? { top: [`${from.top}px`, `${to.top}px`] } : {}),
    height: [`${from.height}px`, `${to.height}px`]
  }, glide)
  // A new animation starts from the current frame's timestamp, which can lie
  // well behind after rendering a long page, so it would open mid-way. It is
  // held on its first frame and runs from the next one.
  motion.pause()
  requestAnimationFrame(() => { if (resizing === motion) motion.play() })
  resizing = motion
}

// Anything that changes the page's size (loading, an opened [expand], the
// examples) settles the card again, so it never runs past the window.
const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => settle())
let watched: Element | undefined
function watchPage() {
  const page = dialog.value?.querySelector('.wiki-page') ?? undefined
  if (page === watched) return
  if (watched) observer?.unobserve(watched)
  watched = page
  if (page) observer?.observe(page)
}

/** Applies a change and lets the card grow or shrink to it instead of jumping. */
async function reflow(change: () => void, direction = 0) {
  change()
  await nextTick()
  watchPage()
  settle()
  const element = dialog.value
  if (!element?.open || !direction || reduced()) return
  for (const part of element.querySelectorAll('.wiki-title, .wiki-page')) {
    part.animate({ opacity: [0, 1], translate: [`${direction * 28}px 0px`, '0px 0px'] }, { ...glide, fill: 'backwards' })
  }
}

/** From one wiki page to the next: the old one slides away, the new one follows. */
async function go(direction: 1 | -1, update: () => void) {
  const element = dialog.value
  const parts = element ? [...element.querySelectorAll('.wiki-title, .wiki-page')] : []
  if (element && !reduced()) {
    await Promise.all(parts.map((part) => part.animate(
      { opacity: [1, 0], translate: ['0px 0px', `${-direction * 20}px 0px`] },
      { duration: 110, easing: easeInQuad, fill: 'forwards' }
    ).finished.catch(() => {})))
  }
  await reflow(() => {
    update()
    element?.querySelector('.wiki-scroll')?.scrollTo({ top: 0 })
  }, direction)
}

// The backdrop dims slowly behind the card and clears quicker than it came.
function fadeBackdrop(element: HTMLElement, show: boolean) {
  return element.animate({ opacity: show ? [0, 1] : [1, 0] }, {
    duration: show ? 420 : 180,
    easing: show ? 'cubic-bezier(0.25, 0.1, 0.25, 1)' : easeInQuad,
    fill: show ? 'none' : 'forwards',
    pseudoElement: '::backdrop'
  })
}

function enter() {
  const element = dialog.value
  if (!element) return
  fadeBackdrop(element, true)
  place()
  settled = box(element)
  watchPage()
  if (reduced()) {
    element.animate({ opacity: [0, 1] }, { duration: 140, easing: 'linear' })
    return
  }
  if (floating.value) {
    // Out of the ?, as the post details card comes out of its picture.
    element.animate({ opacity: [0, 1] }, { duration: 260, easing: easeOutExpo })
    element.animate({ translate: ['28px 0px', '0px 0px'], scale: [0.6, 1] }, arrive)
    element.classList.remove('is-lit')
    void element.offsetWidth
    element.classList.add('is-lit')
  } else {
    element.animate({ translate: ['0px 100%', '0px 0px'] }, glide)
  }
}

async function close() {
  const element = dialog.value
  if (!element?.open || closing) return
  closing = true
  element.getAnimations({ subtree: true }).forEach((animation) => animation.cancel())
  const motions = [fadeBackdrop(element, false)]
  if (!reduced()) {
    const keyframes: PropertyIndexedKeyframes = floating.value
      ? { opacity: [1, 0], translate: ['0px 0px', '18px 0px'], scale: [1, 0.8] }
      : { translate: ['0px 0px', '0px 100%'] }
    motions.push(element.animate(keyframes, { duration: floating.value ? 170 : 220, easing: easeInQuad, fill: 'forwards' }))
  }
  await Promise.all(motions.map((motion) => motion.finished.catch(() => {})))
  element.close()
}

function closed() {
  closing = false
  resizing = undefined
  settled = undefined
  dialog.value?.getAnimations({ subtree: true }).forEach((animation) => animation.cancel())
  if (!open) return
  open = false
  suspended.value--
}

// --- Opening and moving between pages ---------------------------------------

async function show(tag: string, tagCategory: string | undefined, from: HTMLElement) {
  anchor = from
  trail.value = [{ title: tag, category: tagCategory, key: ++entries }]
  const element = dialog.value
  if (!element || element.open || open) return
  open = true
  suspended.value++
  // Placed once its content is drawn, so the first size is the real one.
  await nextTick()
  if (!open) return
  element.showModal()
  enter()
}

function readLinked(title: string) {
  void go(1, () => { trail.value = [...trail.value, { title: wikiTitle(title), key: ++entries }] })
}

function back() {
  void go(-1, () => { trail.value = trail.value.slice(0, -1) })
}

// Esc and a click outside ask the dialog to close; it leaves with its motion.
function cancel(event: Event) {
  event.preventDefault()
  void close()
}

// Safari has no closedby yet: a click on the backdrop lands on the dialog itself.
function backdropClick(event: MouseEvent) {
  const element = dialog.value
  if (!element || event.target !== element || 'closedBy' in HTMLDialogElement.prototype) return
  const rect = element.getBoundingClientRect()
  const inside = rect.top <= event.clientY && event.clientY <= rect.bottom &&
    rect.left <= event.clientX && event.clientX <= rect.right
  if (!inside) void close()
}

useEventListener(window, 'resize', () => settle(), { passive: true })
watch(floating, () => { settled = undefined; settle() })

// Following a search or post link leaves the post, so the card goes with it.
watch(() => route.fullPath, () => dialog.value?.close())
// The page scrolls under the title and the action bar, so the card needs their
// heights to start and end the text clear of them.
const observers: Partial<Record<'head' | 'foot', ResizeObserver>> = {}
function measure(name: 'head' | 'foot') {
  return (el: unknown) => {
    observers[name]?.disconnect()
    delete observers[name]
    if (!(el instanceof HTMLElement)) return
    const apply = () => el.closest('dialog')?.style.setProperty(`--wiki-${name}`, `${el.offsetHeight}px`)
    apply()
    observers[name] = new ResizeObserver(apply)
    observers[name].observe(el)
  }
}
const measureHead = measure('head')
const measureFoot = measure('foot')

onUnmounted(() => {
  Object.values(observers).forEach((observer) => observer.disconnect())
  observer?.disconnect()
  if (open) suspended.value--
  open = false
})

defineExpose({ show })
</script>

<template>
  <dialog
    ref="dialog"
    class="tag-wiki glass-rim"
    :class="{ 'is-floating': floating }"
    closedby="any"
    :aria-labelledby="titleId"
    @cancel="cancel"
    @close="closed"
    @click="backdropClick"
  >
    <template v-if="current">
      <header :ref="measureHead" class="wiki-head">
        <div class="wiki-blur" aria-hidden="true"><div v-for="i in 6" :key="i" :style="{ '--i': i - 1 }" /></div>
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
        <h2 :id="titleId" :key="current.key" class="wiki-title" :class="category && `tag-${category}`">{{ displayTag(current.title) }}</h2>
        <button class="button button-quiet button-icon button-small" type="button" aria-label="Close" title="Close" @click="close">
          <img :src="closeIcon" alt="">
        </button>
      </header>
      <div class="wiki-scroll">
        <div :key="current.key" class="wiki-page">
          <p v-if="aliases.length" class="wiki-aliases">{{ aliases.join(' · ') }}</p>
          <p v-if="status === 'loading'" class="wiki-status" role="status"><Loader size="1.6rem" /><span class="visually-hidden">Loading the wiki page…</span></p>
          <p v-else-if="status === 'error'" class="wiki-status" role="alert">
            Could not load the wiki from {{ boardName }}.
            <button class="button button-small" type="button" @click="retry++">Try again</button>
          </p>
          <p v-else-if="status === 'missing'" class="wiki-status" role="status">{{ boardName }} has no wiki page for this tag.</p>
          <template v-else>
            <section v-if="artist" class="artist" aria-label="Artist">
              <p v-if="artist.banned" class="artist-note">Banned on {{ boardName }}, so its posts are hidden there.</p>
              <p v-if="artist.group" class="artist-group">Group <strong>{{ artist.group }}</strong></p>
              <ul v-if="activeLinks.length" class="artist-links">
                <li v-for="link in activeLinks" :key="link.href">
                  <a :href="link.href" target="_blank" rel="noopener noreferrer nofollow">
                    <span class="artist-site">{{ link.site }}</span>
                    <span class="artist-handle">{{ link.handle }}</span>
                    <img :src="sourceIcon" alt="">
                  </a>
                </li>
              </ul>
              <p v-else-if="!oldLinks.length" class="artist-note">{{ boardName }} lists no links for this artist.</p>
              <details v-if="oldLinks.length" class="artist-old">
                <summary>Old links ({{ oldLinks.length }})</summary>
                <ul class="artist-links">
                  <li v-for="link in oldLinks" :key="link.href">
                    <a :href="link.href" target="_blank" rel="noopener noreferrer nofollow">
                      <span class="artist-site">{{ link.site }}</span>
                      <span class="artist-handle">{{ link.handle }}</span>
                      <img :src="sourceIcon" alt="">
                    </a>
                  </li>
                </ul>
              </details>
            </section>
            <p v-if="!loaded?.blocks.length && !artist" class="wiki-status" role="status">This wiki page is empty.</p>
            <DText
              v-else-if="loaded?.blocks.length"
              :blocks="loaded.blocks"
              :posts="loaded.posts"
              :assets="loaded.assets"
              :board-base="board?.base"
              :board="boardKey"
              :wiki-href="(title) => board?.wikiUrl(wikiTitle(title)) ?? '#'"
              @wiki="readLinked"
            />
          </template>
        </div>
      </div>
      <footer :ref="measureFoot" class="wiki-actions">
        <div class="wiki-blur" aria-hidden="true"><div v-for="i in 6" :key="i" :style="{ '--i': i - 1 }" /></div>
        <RouterLink
          class="button button-icon button-small"
          :to="galleryLink(boardKey, { tags: current.title })"
          aria-label="Search this tag"
          title="Search this tag"
        ><TagGlyph name="search" /></RouterLink>
        <RouterLink
          class="button button-icon button-small"
          :class="{ 'is-on': state === 1 }"
          :to="links.link(current.title, false)"
          :aria-label="state === 1 ? 'Remove from search' : 'Add to search'"
          :title="state === 1 ? 'Remove from search' : 'Add to search'"
        ><TagGlyph name="add" /></RouterLink>
        <RouterLink
          class="button button-icon button-small"
          :class="{ 'is-on': state === -1 }"
          :to="links.link(current.title, true)"
          :aria-label="state === -1 ? 'Stop excluding from search' : 'Exclude from search'"
          :title="state === -1 ? 'Stop excluding from search' : 'Exclude from search'"
        ><TagGlyph name="exclude" /></RouterLink>
        <a
          v-if="viewUrl"
          class="button button-small wiki-external"
          :href="viewUrl"
          target="_blank"
          rel="noopener noreferrer"
        ><img :src="boardIcon" alt="">View on {{ boardName }}</a>
      </footer>
    </template>
  </dialog>
</template>

<style scoped>
.tag-wiki {
  box-sizing: border-box;
  width: min(40rem, 100vw);
  max-width: none;
  max-height: 88svh;
  margin: auto auto 0;
  padding: 0;
  border: 0;
  border-radius: var(--radius-m) var(--radius-m) 0 0;
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  overflow: hidden;
  overscroll-behavior: contain;
  isolation: isolate;
}
.tag-wiki[open] {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
}
.tag-wiki::backdrop {
  background: hsl(var(--compl-background) / 58%);
  overflow: hidden;
  overscroll-behavior: contain;
}

/* Desktop: a card beside the tag column, placed by script. */
.tag-wiki.is-floating {
  position: fixed;
  inset: auto;
  width: 30rem;
  margin: 0;
  border-radius: var(--radius-m);
  will-change: translate, scale, opacity;
}
.tag-wiki.is-floating::backdrop { background: hsl(var(--compl-background) / 42%); }

/* Light runs once across the glass from the side facing the ?, as on the
   post details card. */
.tag-wiki.is-floating::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: linear-gradient(270deg, hsl(var(--lux) / 0%) 30%, hsl(var(--lux) / 16%) 48%, hsl(var(--primary-light) / 10%) 54%, hsl(var(--lux) / 0%) 70%) no-repeat;
  background-size: 260% 100%;
  background-position: 100% 50%;
  opacity: 0;
  pointer-events: none;
}
.tag-wiki.is-floating.is-lit::before { animation: wiki-sheen 900ms var(--ease-out-soft) 80ms; }
/* From the ? side leftward, starting and ending wholly outside the card;
   the fade at both ends hides any rest. */
@keyframes wiki-sheen {
  0% { opacity: 0; background-position: -20% 50%; }
  12% { opacity: 1; }
  80% { opacity: 1; }
  100% { opacity: 0; background-position: 120% 50%; }
}

.wiki-head, .wiki-actions { grid-column: 1; position: relative; z-index: 2; }
.wiki-head {
  grid-row: 1;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.75rem 0.75rem 0.25rem 1.25rem;
}
.wiki-head .button:first-child { margin-inline-start: -0.75rem; }
.wiki-title {
  flex: 1;
  transition: color 450ms var(--ease-out-soft);
  min-width: 0;
  margin: 0;
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.wiki-scroll {
  /* The text scrolls under the title and the action bar, which blur it, and
     fades toward both edges so what sits behind them stays quiet. */
  --head: var(--wiki-head, 3.5rem);
  --foot: var(--wiki-foot, 4rem);
  grid-area: 1 / 1 / 4 / 2;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: calc(var(--head) + 0.25rem) 1.25rem calc(var(--foot) + 1rem);
  font-size: 0.9rem;
  mask-image: linear-gradient(
    to bottom,
    hsl(0 0% 0% / 18%),
    black calc(var(--head) + 0.5rem),
    black calc(100% - var(--foot) - 0.5rem),
    hsl(0 0% 0% / 18%)
  );
}

/* Progressive blur, as in the header: each layer doubles the radius of the one
   below it and shows through a mask band that overlaps its neighbours. The
   layers are siblings of the controls, never their ancestors. */
.wiki-blur {
  --steps: 6;
  --band: calc(100% / (var(--steps) + 1));
  position: absolute;
  z-index: -1;
  inset: 0;
  pointer-events: none;
}
.wiki-blur > div {
  position: absolute;
  inset: 0;
  -webkit-backdrop-filter: blur(calc(0.5px * pow(2, var(--i))));
  backdrop-filter: blur(calc(0.5px * pow(2, var(--i))));
  mask-image: linear-gradient(
    to top,
    transparent calc(var(--i) * var(--band)),
    black calc((var(--i) + 1) * var(--band)),
    black calc((var(--i) + 2) * var(--band)),
    transparent calc((var(--i) + 3) * var(--band))
  );
}
.wiki-blur > div:last-child {
  mask-image: linear-gradient(to top, transparent calc(var(--i) * var(--band)), black calc((var(--i) + 1) * var(--band)));
}
/* Under the action bar the blur is strongest at the bottom edge instead. */
.wiki-actions .wiki-blur > div { mask-image: linear-gradient(to bottom, transparent calc(var(--i) * var(--band)), black calc((var(--i) + 1) * var(--band)), black calc((var(--i) + 2) * var(--band)), transparent calc((var(--i) + 3) * var(--band))); }
.wiki-actions .wiki-blur > div:last-child { mask-image: linear-gradient(to bottom, transparent calc(var(--i) * var(--band)), black calc((var(--i) + 1) * var(--band))); }
.wiki-aliases {
  margin: 0 0 0.75rem;
  color: hsl(var(--text-muted));
  font-size: 0.8rem;
}
.artist { display: grid; gap: 0.6rem; margin-block-end: 1rem; }
.artist-note, .artist-group { margin: 0; color: hsl(var(--text-muted)); font-size: 0.82rem; }
.artist-group strong { color: hsl(var(--neutral-light)); }
.artist-links { display: grid; gap: 0.15rem; margin: 0; padding: 0; list-style: none; }
.artist-links a {
  display: grid;
  grid-template-columns: 6.5rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  min-height: var(--size-m);
  padding-inline: 0.75rem;
  border-radius: var(--radius-s);
  color: inherit;
  text-decoration: none;
  transition: background-color 150ms;
}
.artist-links a:is(:hover, :focus-visible) { background: var(--layer-hover); }
.artist-site { font-weight: 700; }
.artist-handle { overflow: hidden; color: hsl(var(--text-muted)); text-overflow: ellipsis; white-space: nowrap; }
.artist-links img { width: 0.9rem; height: 0.9rem; opacity: 0.6; }
.artist-old { display: grid; gap: 0.4rem; }
.artist-old summary { cursor: pointer; color: hsl(var(--text-muted)); font-size: 0.82rem; font-weight: 700; }
.artist-old .artist-links a { opacity: 0.7; }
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
  grid-row: 3;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem 1.25rem max(1rem, env(safe-area-inset-bottom));
  border-block-start: 1px solid hsl(var(--neutral-light) / 9%);
}
.wiki-actions .button-icon { font-size: 1.15rem; }
.wiki-actions .is-on { --_fill: var(--fill-tint); color: hsl(var(--primary-text)); }
.wiki-external { min-width: 0; margin-inline-start: auto; overflow: hidden; text-overflow: ellipsis; }
.tag-wiki.is-floating .wiki-actions { padding-block-end: 1rem; }

@media (prefers-reduced-motion: reduce) {
  .tag-wiki.is-floating.is-lit::before { animation: none; }
}
</style>
