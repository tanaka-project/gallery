<route>
name: post
meta:
  title: Post
  requiresAuth: false
  flushHeader: true
</route>

<script setup lang="ts">
import { BoardHttpError } from 'zen-bridge'
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { ensureBoard, galleryLink, needsSignInToRead, postLink, resolveBoard } from '@/modules/boards'
import type { Post } from '@/modules/safebooru'
import { recordActivity } from '@/modules/activity'
import { mediaReferrer } from '@/modules/preferences'
import { usePinchZoom } from '@/modules/pinchZoom'
import { activePostTransition, galleryBack, galleryHandoff, plainClick, transitionPost } from '@/modules/galleryNavigation'
import { displayTag } from '@/modules/searchQuery'
import { tagCategories } from '@/modules/tagCategories'
import { isMobileKey } from '@/types/symbols'
import moreIcon from '@/assets/search/more.svg'
import zoomIcon from '@/assets/gallery/zoom.svg'
import zoomOutIcon from '@/assets/gallery/zoom-out.svg'
import downloadIcon from '@/assets/gallery/download.svg'
import shareIcon from '@/assets/gallery/share.svg'
import albumIcon from '@/assets/gallery/album.svg'
import boardIcon from '@/assets/gallery/board.svg'
import sourceIcon from '@/assets/gallery/source.svg'
import scoreIcon from '@/assets/gallery/score.svg'
import heartIcon from '@/assets/favorite-heart.svg'
import compactHeart from '@/assets/gallery/favorite-compact.svg'

const route = useRoute()
const router = useRouter()
const mobile = inject(isMobileKey)
const stage = ref<HTMLElement>()
const info = ref<HTMLElement>()
const favoriteDock = ref<HTMLElement>()
const inDetails = ref(false)
const mediaImage = ref<HTMLImageElement>()
const sharp = ref<string>()
const shareResult = ref('')
const compactFavorite = computed(() => Boolean(mobile?.value && !inDetails.value))
const backLink = computed(() => ({ name: 'posts', query: route.query }))
const signIn = computed(() => ({ name: 'signin', query: { redirect: route.fullPath } }))
const auth = useAuthStore()
const boardKey = computed(() => String(route.params.board ?? ''))
const board = computed(() => {
  const found = resolveBoard(boardKey.value)
  return found && !found.aggregate ? found : undefined
})
const boardName = computed(() => board.value?.label ?? boardKey.value.replaceAll('~', '/'))
const post = ref<Post>()
const loading = ref(false)
const error = ref('')
const retry = ref(0)
const mediaFailed = ref(false)

const full = computed(() => post.value?.files.full)
const video = computed(() => /\.(mp4|webm)(?:[?#]|$)/i.test(full.value ?? ''))
const image = computed(() => {
  const files = post.value?.files
  if (!files) return undefined
  return files.sample || (video.value ? undefined : files.full) || files.preview
})
const zoom = usePinchZoom(stage, mediaImage)
const zoomed = zoom.zoomed
const uiState = useUiStore()

// A zoomed image hides the app's controls. The fit button shows on zooming,
// on mouse movement and on a tap, then fades after a moment.
watch(zoomed, (value) => { uiState.immersive = value }, { immediate: true })
onBeforeUnmount(() => { uiState.immersive = false })
const fitVisible = ref(false)
let fitTimer: ReturnType<typeof setTimeout> | undefined
let fitHeld = false
function showFit() {
  if (!zoomed.value) return
  fitVisible.value = true
  clearTimeout(fitTimer)
  if (!fitHeld) fitTimer = setTimeout(() => { fitVisible.value = false }, 1800)
}
function holdFit(held: boolean) {
  fitHeld = held
  showFit()
}
watch(zoomed, (value) => {
  if (value) showFit()
  else {
    clearTimeout(fitTimer)
    fitVisible.value = false
  }
})
onBeforeUnmount(() => clearTimeout(fitTimer))

let tap: { x: number; y: number; time: number } | undefined
function stagePointerDown(event: PointerEvent) {
  tap = event.pointerType === 'mouse' ? undefined : { x: event.clientX, y: event.clientY, time: performance.now() }
}
function stagePointerMove(event: PointerEvent) {
  if (event.pointerType === 'mouse') showFit()
}
function stagePointerUp(event: PointerEvent) {
  if (tap && performance.now() - tap.time < 350 && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 10) showFit()
  tap = undefined
}

// With a mouse one click zooms in or back out, unless the press dragged the
// zoomed image. Touch keeps double tap and pinch.
let press: { x: number; y: number; type: string } | undefined
const dragging = ref(false)
function imagePointerDown(event: PointerEvent) {
  press = { x: event.clientX, y: event.clientY, type: event.pointerType }
  dragging.value = false
}
function imagePointerMove(event: PointerEvent) {
  if (press?.type === 'mouse' && event.buttons === 1 && zoomed.value &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5) dragging.value = true
}
function imageClick(event: MouseEvent) {
  const wasDrag = dragging.value
  dragging.value = false
  if (event.button !== 0 || press?.type !== 'mouse' || wasDrag) return
  zoom.toggleAt({ x: event.clientX, y: event.clientY })
}
function imageDoubleClick(event: MouseEvent) {
  if (press?.type === 'mouse') return
  zoom.toggleAt({ x: event.clientX, y: event.clientY })
}

// Zooming in swaps the sample for the original once it has decoded.
watch([zoomed, full], async ([isZoomed, original]) => {
  if (!isZoomed || !original || video.value || sharp.value === original || original === image.value) return
  const loader = new Image()
  loader.referrerPolicy = mediaReferrer(original)
  loader.src = original
  try {
    await loader.decode()
    if (full.value === original) sharp.value = original
  } catch {
    // Keep showing the sample.
  }
})

const transitionName = computed(() => post.value && activePostTransition.value === post.value.id ? 'tanaka-post-image' : undefined)

watch([() => route.params.id, board, retry], async ([param, selected], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  const handoff = galleryHandoff.value
  post.value = handoff?.post.id === Number(param) && handoff?.board === boardKey.value ? handoff?.post : undefined
  zoom.reset()
  sharp.value = undefined
  shareResult.value = ''
  error.value = ''
  mediaFailed.value = false
  loading.value = false

  const id = Number(param)
  if (typeof param !== 'string' || !/^\d+$/.test(param) || !Number.isSafeInteger(id) || id < 1) {
    error.value = 'Invalid post ID.'
    return
  }

  if (!selected) {
    // Boards outside the user's list are detected once, then resolve here.
    const key = boardKey.value
    loading.value = !post.value
    const found = await ensureBoard(key)
    if (!current || key !== boardKey.value) return
    loading.value = false
    if (!found) {
      post.value = undefined
      error.value = `Tanaka could not read ${boardName.value}.`
    }
    return
  }

  loading.value = !post.value
  try {
    const result = await selected.post(id)
    if (current) {
      post.value = result
      void recordActivity({ kind: 'post', board: selected.key, postId: id })
    }
  } catch (reason) {
    if (current && !post.value) {
      const status = reason instanceof BoardHttpError ? reason.status : undefined
      error.value = status === 404
        ? `Post not found on ${boardName.value}.`
        : needsSignInToRead(reason)
          ? `${boardName.value} does not allow reading from this site. Sign in to read it through Tanaka.`
          : `Could not load this post from ${boardName.value}.`
    }
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })

// Tags grouped by category; tags the board did not categorise count as general.
const tagGroups = computed(() => {
  const tags = post.value?.tags
  if (!tags) return []
  const seen = new Set<string>()
  const groups = tagCategories.map((category) => {
    const list = (tags[category.key] ?? []).filter((tag) => tag && !seen.has(tag))
    list.forEach((tag) => seen.add(tag))
    return { ...category, tags: list }
  })
  const general = groups.find((group) => group.key === 'general')
  general?.tags.push(...tags.all.filter((tag) => tag && !seen.has(tag)))
  return groups.filter((group) => group.tags.length)
})

const source = computed(() => {
  try {
    const url = new URL(post.value?.source ?? '')
    if (url.protocol === 'https:' || url.protocol === 'http:') return url
  } catch {
    // The board may return a free-form source instead of a link.
  }
})

function updateDetails() {
  const rect = info.value?.getBoundingClientRect()
  inDetails.value = Boolean(rect && rect.top < window.innerHeight - 155)
}
useEventListener(window, 'scroll', updateDetails, { passive: true })
useEventListener(window, 'resize', updateDetails, { passive: true })
watch(info, updateDetails, { flush: 'post' })
watch(stage, (element) => {
  const handoff = galleryHandoff.value
  if (element && handoff?.fromKeyboard && handoff.post.id === Number(route.params.id)) element.focus({ preventScroll: true })
}, { flush: 'post' })

function showInfo() {
  info.value?.scrollIntoView({
    block: 'start',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  })
}

watch(compactFavorite, async () => {
  const element = favoriteDock.value
  if (!element || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const before = element.getBoundingClientRect()
  element.getAnimations().forEach((animation) => animation.cancel())
  await nextTick()
  const after = element.getBoundingClientRect()
  if (!after.width || !before.width) return
  element.animate(
    [{ transform: `translate(${before.x - after.x}px, ${before.y - after.y}px)` }, { transform: 'none' }],
    { duration: 300, easing: 'cubic-bezier(0.2, 0.75, 0.22, 1)' }
  )
}, { flush: 'pre' })

async function back(event?: MouseEvent) {
  if (event && !plainClick(event)) return
  event?.preventDefault()
  const handoff = galleryHandoff.value
  activePostTransition.value = handoff?.post.id === post.value?.id && handoff?.board === boardKey.value ? post.value?.id : undefined
  await nextTick()
  void transitionPost(() => galleryBack(router, backLink.value)).catch(() => {})
}

function keyboard(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented ||
      (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, .chrome-wrapper'))) return
  if (zoomed.value) zoom.reset()
  else if (mobile?.value && inDetails.value) stage.value?.scrollIntoView({ behavior: 'smooth' })
  else void back()
}
useEventListener(window, 'keydown', keyboard)

let swipeStart: { x: number; y: number } | undefined
function startSwipe(event: TouchEvent) {
  swipeStart = event.touches.length === 1 && !zoomed.value
    ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : undefined
}
function endSwipe(event: TouchEvent) {
  const finger = event.changedTouches[0]
  if (finger && swipeStart && !event.touches.length) {
    const x = finger.clientX - swipeStart.x
    const y = Math.abs(finger.clientY - swipeStart.y)
    if (x > 80 && x > y * 1.8) void back()
  }
  swipeStart = undefined
}

async function share() {
  shareResult.value = ''
  try {
    const url = post.value ? new URL(router.resolve(postLink(boardKey.value, post.value.id)).href, location.origin).href : location.href
    if (navigator.share) await navigator.share({ title: `${boardName.value} #${post.value?.id}`, url })
    else {
      await navigator.clipboard.writeText(url)
      shareResult.value = 'Link copied.'
    }
  } catch (reason) {
    if (!(reason instanceof DOMException && reason.name === 'AbortError')) shareResult.value = 'Could not share the link.'
  }
}
</script>

<template>
  <article class="post-detail" :class="{ 'is-detail': inDetails }">
    <section
      ref="stage"
      class="post-stage"
      :class="{ zoomed }"
      aria-label="Post media"
      tabindex="-1"
      @touchstart.passive="startSwipe"
      @touchend.passive="endSwipe"
      @touchcancel="swipeStart = undefined"
      @pointerdown="stagePointerDown"
      @pointermove="stagePointerMove"
      @pointerup="stagePointerUp"
    >
      <RouterLink v-if="!mobile && !post" v-slot="{ href }" :to="backLink" custom>
        <a class="back-link" :href="href" @click="back">Back to posts</a>
      </RouterLink>
      <p v-if="loading" class="stage-message" role="status"><Loader size="3.5rem" /><span class="visually-hidden">Loading post…</span></p>
      <div v-else-if="error" class="stage-message" role="alert">
        <p>{{ error }}</p>
        <button v-if="error.startsWith('Could not')" type="button" class="button button-primary" @click="retry++">Try again</button>
      </div>
      <template v-else-if="post">
        <p v-if="mediaFailed || (!video && !image)" class="stage-message" role="status">Media unavailable.</p>
        <video v-else-if="video" :src="full" :referrerpolicy="mediaReferrer(full)" :poster="post.files.preview" :style="{ viewTransitionName: transitionName }" controls playsinline preload="metadata" @error="mediaFailed = true" />
        <img
          v-else
          ref="mediaImage"
          :src="sharp ?? image"
          :referrerpolicy="mediaReferrer(sharp ?? image)"
          :alt="`${boardName} post #${post.id}`"
          :style="{ viewTransitionName: transitionName, ...zoom.style.value }"
          :class="{ 'is-zoomed': zoomed, 'is-dragging': dragging }"
          draggable="false"
          @error="mediaFailed = true"
          @pointerdown="imagePointerDown"
          @pointermove="imagePointerMove"
          @click="imageClick"
          @dblclick="imageDoubleClick"
        >
        <Transition name="fit">
          <button
            v-if="image && !video && zoomed"
            v-show="fitVisible"
            class="zoom-reset"
            type="button"
            aria-label="Fit image"
            title="Fit image"
            @click="zoom.reset()"
            @pointerenter="holdFit(true)"
            @pointerleave="holdFit(false)"
            @focus="holdFit(true)"
            @blur="holdFit(false)"
          >
            <img :src="zoomOutIcon" alt="">
          </button>
        </Transition>
      </template>
    </section>
    <template v-if="post">
      <Transition name="dock-action">
        <button v-if="mobile && !inDetails && !zoomed" class="detail-more" type="button" aria-label="Post information" @click="showInfo">
          <img :src="moreIcon" alt="">
        </button>
      </Transition>
      <section ref="info" class="post-info" aria-label="Post information">
        <RouterLink v-if="!mobile" v-slot="{ href }" :to="backLink" custom>
          <a class="back-link info-back" :href="href" @click="back">Back to posts</a>
        </RouterLink>
        <h1 class="visually-hidden">Post #{{ post.id }}</h1>
        <div class="post-tools">
          <button v-if="image && !video" type="button" :aria-pressed="zoomed" aria-label="Zoom image" @click="stage?.scrollIntoView(); zoom.toggleAt()">
            <img :src="zoomIcon" alt=""> {{ post.dimensions.width }} × {{ post.dimensions.height }}
          </button>
          <span v-else>{{ post.dimensions.width }} × {{ post.dimensions.height }}</span>
          <a v-if="full" :href="full" target="_blank" rel="noopener noreferrer">Original file <img :src="downloadIcon" alt=""></a>
        </div>

        <div class="post-actions">
          <button type="button" class="visual-action" @click="share"><img :src="shareIcon" alt=""> Share</button>
          <AddToAlbum
            v-if="auth.user"
            :key="`${auth.user.id}:${boardKey}:${post.id}`"
            :board="boardKey"
            :post-id="post.id"
            visual
          />
          <RouterLink v-else :to="signIn" class="visual-action"><img :src="albumIcon" alt=""> Add to Album</RouterLink>
          <div ref="favoriteDock" class="favorite-dock" :class="{ 'favorite-compact': compactFavorite, 'favorite-hidden': compactFavorite && zoomed }">
            <ProfileFavorite
              v-if="auth.user"
              :key="`favorite:${auth.user.id}:${boardKey}:${post.id}`"
              :board="boardKey"
              :post-id="post.id"
              :compact="compactFavorite"
              :synced="Boolean(board?.account?.syncFavorites)"
              :board-name="boardName"
            />
            <RouterLink v-else :to="signIn" class="visual-action" aria-label="Sign in to favorite">
              <img :src="compactFavorite ? compactHeart : heartIcon" alt=""><span v-show="!compactFavorite">Favorite</span>
            </RouterLink>
          </div>
        </div>
        <p v-if="shareResult" class="share-result" role="status">{{ shareResult }}</p>

        <h2 class="grad-type">Information</h2>
        <div class="post-metadata">
          <div>
            <a :href="board?.postUrl(post.id)" target="_blank" rel="noopener noreferrer">
              <img :src="boardIcon" alt="">{{ boardName }}
            </a>
            <ul>
              <li v-if="post.createdAt">{{ post.createdAt.slice(0, 10) }}</li>
              <li v-if="Number.isFinite(post.votes.score)" class="post-score">{{ post.votes.score }} <img :src="scoreIcon" alt="score"></li>
              <li v-if="post.rating" class="post-rating">{{ post.rating }} rating</li>
            </ul>
          </div>
          <a v-if="source" :href="source.href" target="_blank" rel="noopener noreferrer">{{ source.hostname.replace(/^www\./, '') }} <img :src="sourceIcon" alt=""></a>
        </div>

        <h2 v-if="tagGroups.length" class="grad-type">Tags</h2>
        <section v-for="group in tagGroups" :key="group.key" class="tag-group" :aria-labelledby="`tags-${group.key}`">
          <h3 :id="`tags-${group.key}`" class="tag-category-title">{{ group.label }}</h3>
          <ul class="post-tags">
            <li v-for="tag in group.tags" :key="tag" :class="`tag-${group.key}`">
              <RouterLink :to="galleryLink(boardKey, { tags: tag })">{{ displayTag(tag) }}</RouterLink>
            </li>
          </ul>
        </section>
      </section>
    </template>
  </article>
</template>

<style scoped>
.post-detail {
  overflow-anchor: none;
  padding-block-end: 7rem;
}
.post-stage {
  display: grid;
  place-items: center;
  position: relative;
  min-height: calc(100svh - var(--safe-top));
  background: #080808;
  color: hsl(var(--neutral-light));
}
.post-stage > img, .post-stage > video {
  display: block;
  max-width: 100%;
  max-height: calc(100svh - 8rem);
  object-fit: contain;
}
.post-stage { overflow: hidden; }
.post-stage > img {
  touch-action: pan-y;
  cursor: zoom-in;
  transition: transform 260ms cubic-bezier(0.2, 0.75, 0.22, 1);
  will-change: transform;
}
@media (pointer: coarse) {
  .post-stage > img:not(.is-zoomed) { cursor: auto; }
}
.post-stage > img.is-zoomed {
  touch-action: none;
  cursor: zoom-out;
}
.post-stage > img.is-dragging { cursor: grabbing; }
.post-stage .back-link {
  position: absolute;
  z-index: 1;
  top: 0.75rem;
  left: 0.75rem;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.5rem;
  padding: 0 1rem;
  border: 0;
  border-radius: 999px;
  background: hsl(var(--compl-background) / 82%);
  backdrop-filter: blur(8px);
  color: hsl(var(--neutral-light));
  font-size: 0.85rem;
  font-weight: 700;
}
.zoom-reset {
  position: absolute;
  z-index: 1;
  top: max(0.75rem, calc(var(--safe-top) + 0.5rem));
  right: max(0.75rem, env(safe-area-inset-right));
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: hsl(var(--compl-background) / 45%);
  backdrop-filter: blur(6px);
  opacity: 0.75;
  transition: opacity 150ms, background-color 150ms;
}
.zoom-reset:hover, .zoom-reset:focus-visible {
  opacity: 1;
  background: hsl(var(--compl-background) / 75%);
}
.zoom-reset img { width: 1.1rem; height: 1.1rem; }
.fit-enter-active, .fit-leave-active { transition: opacity 260ms var(--gallery-ease); }
.fit-enter-from, .fit-leave-to { opacity: 0; }
.favorite-hidden {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}
.stage-message {
  display: grid;
  justify-items: center;
  gap: 0.75rem;
  margin: 0;
  padding: 1.5rem;
  color: hsl(var(--text-muted));
  text-align: center;
}
.stage-message p { margin: 0; }
.share-result {
  margin: 0.25rem 0 0;
  color: hsl(var(--text-muted));
  font-size: 0.85rem;
  text-align: center;
}
.info-back {
  margin-block-end: 0.9rem;
}
.post-info {
  padding: 0.75rem 1.25rem 1rem;
  scroll-margin-top: calc(var(--safe-top) + 1rem);
}
.post-info h2 {
  width: fit-content;
  margin-block: 1.65rem 0.9rem;
  font-size: clamp(1.55rem, 5vw, 1.85rem);
}
.post-tools, .post-metadata {
  display: flex;
  justify-content: space-between;
  align-items: start;
  flex-wrap: wrap;
  gap: 1rem;
}
.post-tools { color: hsl(var(--primary-light)); }
.post-tools button, .post-tools a, .post-metadata a {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  background: transparent;
  border: 0;
  color: inherit;
  font-weight: 700;
  padding: 0;
  text-decoration: none;
}
.post-tools a:hover, .post-metadata a:hover, .post-tags a:hover { text-decoration: underline; }
.post-actions {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  justify-items: center;
  align-items: start;
  gap: 0.5rem;
  margin-block-start: 1.25rem;
}
.visual-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 0.55rem;
  min-width: 4.65rem;
  min-height: 4.65rem;
  font-size: 0.76rem;
  font-weight: 700;
  padding: 0.5rem;
  border: 0;
  border-radius: var(--radius-s);
  background: transparent;
  color: inherit;
  text-align: center;
  text-decoration: none;
  transition: background-color 150ms;
}
.visual-action:hover { background: hsl(var(--neutral-light) / 7%); }
.post-actions :deep(input), .post-actions :deep(select) { max-width: 100%; }
.favorite-dock, .post-actions :deep(.add-to-album) { min-width: 0; }
.post-metadata ul, .post-tags {
  padding: 0;
  list-style: none;
}
.post-metadata ul {
  display: grid;
  gap: 0.1rem;
  margin: 0.35rem 0 0 1.9rem;
  color: hsl(var(--text-muted));
  font-size: 0.8rem;
}
.post-score { color: var(--tag-character); }
.post-rating { color: var(--tag-copyright); }
.tag-group + .tag-group { margin-block-start: 1rem; }
.tag-group .tag-category-title { margin-block-end: 0.2rem; }
.post-tags { margin: 0; }
.post-tags li { margin-block: 0.15rem; }
.post-tags a { display: inline-block; padding-block: 0.25rem; text-decoration: none; font-weight: 700; }
a { color: inherit; }
.detail-more, .favorite-compact {
  position: fixed;
  z-index: 980;
  bottom: calc(var(--safe-bottom) + 2.625rem);
  border: 0;
  border-radius: 50%;
  color: hsl(var(--neutral-light));
}
.detail-more {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  left: max(1.375rem, env(safe-area-inset-left));
  background: hsl(var(--wine) / 90%);
}
.favorite-compact { right: max(1.375rem, env(safe-area-inset-right)); }
.favorite-compact > .visual-action {
  width: 2.75rem;
  height: 2.75rem;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border-radius: 50%;
  background: hsl(var(--wine) / 90%);
}
.dock-action-enter-active, .dock-action-leave-active {
  transition: opacity 210ms var(--gallery-ease), transform 260ms var(--gallery-ease);
}
.dock-action-enter-from, .dock-action-leave-to { opacity: 0; transform: translateY(0.65rem) scale(0.9); }
@media (min-width: 1025px) {
  .post-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 24rem;
    gap: 1rem;
    padding-inline: 1rem;
  }
  .post-stage {
    align-self: start;
    position: sticky;
    top: var(--header-height);
    min-height: calc(100svh - var(--header-height) - 1rem);
    border-radius: 0.9rem;
    overflow: hidden;
  }
  .post-stage > img, .post-stage > video { max-height: calc(100svh - var(--header-height) - 1rem); }
  .post-info { scroll-margin-top: calc(var(--header-height) + 1rem); }
}
@media (max-width: 1024px) {
  .post-info {
    min-height: calc(100svh - 8rem);
    scroll-margin-top: max(calc(var(--safe-top) + 1rem), 14svh);
  }
}
@media (prefers-reduced-motion: reduce) {
  .dock-action-enter-active, .dock-action-leave-active { transition: none; }
}
</style>
