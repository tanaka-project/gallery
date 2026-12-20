<script setup lang="ts">
import { reduceMotion } from '@/modules/interfaceSettings'
import { computed, nextTick, onUnmounted, ref, shallowRef, toRef, useId, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useEventListener } from '@vueuse/core'
import DText from '@/components/dtext.vue'
import Loader from '@/components/loader.vue'
import TagGlyph from '@/components/tagGlyph.vue'
import { galleryLink, wikiTitle, type AnyBoard } from '@/modules/boards'
import { embeddedPosts, parseDText, wikiLinks, type Block } from '@/modules/dtext'
import { easeInQuad } from '@/modules/motion'
import type { Post } from '@/modules/safebooru'
import { displayTag } from '@/modules/searchQuery'
import FloatingCard from './floatingCard.vue'
import { glide } from '@/modules/floatingCard'
import { isTagCategoryKnown, rememberTagCategory, tagCategoryKey } from '@/modules/tagCategories'
import { useTagSearchLinks } from '@/modules/tagSearchLinks'
import { useAuthStore } from '@/stores/auth'
import type { Artist } from '@/modules/artistLinks'
import backIcon from '@/assets/gallery/back.svg'
import sourceIcon from '@/assets/gallery/source.svg'
import closeIcon from '@/assets/search/clear.svg'

// A tag's wiki page. On desktop it floats beside the tag column, grown out
// of the ? that opened it like the post details card; narrower screens get
// a sheet from the bottom edge. It is a modal dialog either way, so focus,
// Escape and a click outside behave as everywhere else.
const props = defineProps<{ board: AnyBoard | undefined; boardKey: string }>()
const auth = useAuthStore()

type WikiPage = NonNullable<Awaited<ReturnType<AnyBoard['wiki']>>>
interface Loaded { page?: WikiPage; blocks: Block[]; posts: Map<number, Post>; assets: Map<number, Post>; artist?: Artist }

// Pages read in this session, so going back or reopening a tag is instant.
const pages = new Map<string, Promise<Loaded>>()
const exampleLimit = 30

const surface = ref<InstanceType<typeof FloatingCard>>()
const dialog = computed(() => surface.value?.element)
const close = () => surface.value?.close()
const titleId = useId()
const route = useRoute()
const links = useTagSearchLinks(toRef(props, 'boardKey'))
const floating = computed(() => surface.value?.floating)

/** The tags read in this card, the shown one last; back steps down the list. */
const trail = ref<{ title: string; category?: string; key: number }[]>([])
const current = computed(() => trail.value.at(-1))
const previous = computed(() => trail.value.at(-2))
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')
const loaded = shallowRef<Loaded>()
const retry = ref(0)
let open = false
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

const place = () => surface.value?.place()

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
  if (!element?.open || surface.value?.closing()) return
  const moving = resizing && (resizing.playState === 'running' || resizing.playState === 'paused')
  const from = moving || !settled ? box(element) : settled
  resizing?.cancel()
  resizing = undefined
  place()
  const to = box(element)
  settled = to
  const moved = floating.value && Math.abs(from.top - to.top) >= 1
  if (reduceMotion() || (!moved && Math.abs(from.height - to.height) < 1)) return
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
  if (!element?.open || !direction || reduceMotion()) return
  for (const part of element.querySelectorAll('.wiki-title, .wiki-page')) {
    part.animate({ opacity: [0, 1], translate: [`${direction * 28}px 0px`, '0px 0px'] }, { ...glide, fill: 'backwards' })
  }
}

/** From one wiki page to the next: the old one slides away, the new one follows. */
async function go(direction: 1 | -1, update: () => void) {
  const element = dialog.value
  const parts = element ? [...element.querySelectorAll('.wiki-title, .wiki-page')] : []
  if (element && !reduceMotion()) {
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

function closed() {
  resizing = undefined
  settled = undefined
  dialog.value?.getAnimations({ subtree: true }).forEach((animation) => animation.cancel())
  open = false
}

// --- Opening and moving between pages ---------------------------------------

async function show(tag: string, tagCategory: string | undefined, from: HTMLElement) {
  trail.value = [{ title: tag, category: tagCategory, key: ++entries }]
  const element = dialog.value
  if (!element || element.open || open) return
  open = true
  // Placed once its content is drawn, so the first size is the real one.
  await nextTick()
  if (!open) return
  surface.value?.show(from, from.closest('.post-info'))
  settled = box(element)
  watchPage()
}

function readLinked(title: string) {
  void go(1, () => { trail.value = [...trail.value, { title: wikiTitle(title), key: ++entries }] })
}

function back() {
  void go(-1, () => { trail.value = trail.value.slice(0, -1) })
}

useEventListener(window, 'resize', () => settle(), { passive: true })
watch(floating, () => { settled = undefined; settle() })

// Following a search or post link leaves the post, so the card goes with it.
watch(() => route.fullPath, () => dialog.value?.close())
onUnmounted(() => {
  observer?.disconnect()
  open = false
})

function showTitle(title: string, from: HTMLElement) {
  const tag = wikiTitle(title)
  void show(tag, tagCategoryKey(tag), from)
}

defineExpose({ show, showTitle })
</script>

<template>
  <FloatingCard ref="surface" class="tag-wiki" :aria-labelledby="titleId" @dismissed="closed">
    <template v-if="current">
      <header class="wiki-head">
        <button
          v-if="previous"
          class="button button-quiet button-icon button-m"
          type="button"
          :aria-label="`Back to ${displayTag(previous.title)}`"
          :data-tip="`Back to ${displayTag(previous.title)}`"
          @click="back"
        >
          <img :src="backIcon" alt="">
        </button>
        <h2 :id="titleId" :key="current.key" class="wiki-title" :class="category && `tag-${category}`">{{ displayTag(current.title) }}</h2>
        <button class="button button-quiet button-icon button-m" type="button" aria-label="Close" data-tip="Close" data-shortcut="close" @click="close">
          <img :src="closeIcon" alt="">
        </button>
      </header>
      <div class="wiki-scroll">
        <div :key="current.key" class="wiki-page">
          <p v-if="aliases.length" class="wiki-aliases">{{ aliases.join(' · ') }}</p>
          <p v-if="status === 'loading'" class="wiki-status" role="status"><Loader size="1.6rem" /><span class="visually-hidden">Loading the wiki page…</span></p>
          <p v-else-if="status === 'error'" class="wiki-status" role="alert">
            Could not load the wiki from {{ boardName }}.
            <button class="button button-m" type="button" @click="retry++">Try again</button>
          </p>
          <p v-else-if="status === 'missing'" class="wiki-status" role="status">{{ boardName }} has no wiki page for this tag.</p>
          <template v-else>
            <section v-if="artist" class="artist" aria-label="Artist">
              <p v-if="artist.banned" class="artist-note">Banned on {{ boardName }}, so its posts are hidden there.</p>
              <p v-if="artist.group" class="artist-group">Group <strong>{{ artist.group }}</strong></p>
              <ul v-if="activeLinks.length" class="artist-links">
                <li v-for="link in activeLinks" :key="link.href">
                  <a class="list-row" :href="link.href" target="_blank" rel="noopener noreferrer nofollow">
                    <span class="artist-site">{{ link.site }}</span>
                    <span class="artist-handle">{{ link.handle }}</span>
                    <img :src="sourceIcon" alt="">
                  </a>
                </li>
              </ul>
              <p v-else-if="!oldLinks.length" class="artist-note">{{ boardName }} lists no links for this artist.</p>
              <details v-if="oldLinks.length" v-glide-size class="artist-old">
                <summary class="trigger trigger-s">Old links ({{ oldLinks.length }})<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>
                <ul class="artist-links">
                  <li v-for="link in oldLinks" :key="link.href">
                    <a class="list-row" :href="link.href" target="_blank" rel="noopener noreferrer nofollow">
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
      <footer class="wiki-actions">
        <RouterLink
          class="button button-icon button-m"
          :to="galleryLink(boardKey, { tags: current.title })"
          aria-current="false"
          aria-label="Search this tag"
          data-tip="Search this tag"
        ><TagGlyph name="search" /></RouterLink>
        <RouterLink
          v-if="auth.user"
          class="button button-icon button-m"
          :to="{ name: 'favorites', query: { tags: current.title } }"
          aria-current="false"
          aria-label="Search your favorites"
          data-tip="Search your favorites"
        ><Icon name="page-favorites" /></RouterLink>
        <RouterLink
          class="button button-icon button-m"
          :class="{ 'is-on': state === 1 }"
          :to="links.link(current.title, false)"
          aria-current="false"
          :aria-label="state === 1 ? 'Remove from search' : 'Add to search'"
          :data-tip="state === 1 ? 'Remove from search' : 'Add to search'"
        ><TagGlyph name="add" /></RouterLink>
        <RouterLink
          class="button button-icon button-m"
          :class="{ 'is-on': state === -1 }"
          :to="links.link(current.title, true)"
          aria-current="false"
          :aria-label="state === -1 ? 'Stop excluding from search' : 'Exclude from search'"
          :data-tip="state === -1 ? 'Stop excluding from search' : 'Exclude from search'"
        ><TagGlyph name="exclude" /></RouterLink>
        <a
          v-if="viewUrl"
          class="button button-m wiki-external"
          :href="viewUrl"
          target="_blank"
          rel="noopener noreferrer"
        ><Icon name="gallery-board" />View on {{ boardName }}</a>
      </footer>
    </template>
  </FloatingCard>
</template>

<style scoped>
.wiki-head {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: 0.75rem 0.75rem 0.25rem 1.25rem;
}
.wiki-head .button:first-child { margin-inline-start: -0.75rem; }
.wiki-title {
  flex: 1;
  transition: color var(--dur-glide) var(--ease-out-soft);
  min-width: 0;
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
  line-height: 1.2;
  overflow-wrap: anywhere;
  cursor: text;
  -webkit-user-select: text;
  user-select: text;
}
.wiki-scroll {
  min-height: 0;
  flex: 1;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0.25rem 1.25rem 1rem;
  font-size: var(--type-body);
}
.wiki-aliases {
  margin: 0 0 0.75rem;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  cursor: text;
  -webkit-user-select: text;
  user-select: text;
}
.artist { display: grid; gap: var(--space-3); margin-block-end: 1rem; }
.artist-note, .artist-group { margin: 0; color: hsl(var(--text-muted)); font-size: var(--type-meta); }
.artist-group strong { color: hsl(var(--neutral-light)); }
.artist-links { display: grid; gap: var(--space-1); margin: 0; padding: 0; list-style: none; }
.artist-links a {
  display: grid;
  grid-template-columns: 6.5rem minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--size-m);
  padding-inline: 0.75rem;
  border-radius: var(--radius-s);
  color: inherit;
  text-decoration: none;
}
.artist-site { font-weight: 700; }
.artist-handle { overflow: hidden; color: hsl(var(--text-muted)); text-overflow: ellipsis; white-space: nowrap; }
.artist-links img { width: 0.9rem; height: 0.9rem; opacity: 0.6; }
.artist-old { display: grid; gap: var(--space-2); }
.artist-old summary { justify-self: start; }
.artist-old .artist-links a { opacity: 0.7; }
.wiki-status {
  display: grid;
  justify-items: center;
  gap: var(--space-3);
  margin: 0;
  padding-block: 1.5rem;
  color: hsl(var(--text-muted));
  text-align: center;
}
.wiki-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: 0.75rem 1.25rem max(1rem, env(safe-area-inset-bottom));
  border-block-start: 1px solid hsl(var(--neutral-light) / 9%);
}
.wiki-actions .button-icon { font-size: 1.15rem; }
/* The favorites icon takes the glyphs' size, which a button's icon rule exceeds. */
.wiki-actions .button-icon > .icon { width: 1em; height: 1em; }
.wiki-actions .is-on { --_fill: var(--fill-tint); color: hsl(var(--link)); }
.wiki-external { min-width: 0; margin-inline-start: auto; overflow: hidden; text-overflow: ellipsis; }
.tag-wiki.is-floating .wiki-actions { padding-block-end: 1rem; }


</style>
