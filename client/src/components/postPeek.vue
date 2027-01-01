<script setup lang="ts">
import { reduceMotion, noMotion } from '@/modules/interfaceSettings'
import { ageOf } from '@/modules/age'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import type { PeekTarget } from '@/modules/postPeek'
import { boardLabel, galleryLink, postLink, resolveBoard } from '@/modules/boards'
import { tagCategories } from '@/modules/tagCategories'
import { displayTag } from '@/modules/searchQuery'
import { easeInQuad, easeOutExpo, springEnter, springLeave, stopMotion } from '@/modules/motion'
import FloatingCard from './floatingCard.vue'
import AddToAlbum from './addToAlbum.vue'
import { bounds, cardEnter, glide, placeFor, pushes, type Placement, type Side } from '@/modules/floatingCard'
import { useAuthStore } from '@/stores/auth'
import { isFavorite } from '@/modules/accountMirror'
import { enqueueFavorite } from '@/modules/outbox'
import { syncsFavorites } from '@/modules/boardAccounts'
import { postTags } from '@/modules/favoriteSearch'
import { announce } from '@/modules/shortcuts'
import { rememberNewTabVisit } from '@/modules/activity'
import { runReverseSearchFromUrl } from '@/modules/reverseSearch'
import { playableFile } from '@/modules/postMedia'
import scoreIcon from '@/assets/gallery/score.svg'
import sourceIcon from '@/assets/gallery/source.svg'

// Details of the post the pointer rests on or the keyboard focuses in a grid,
// as Danbooru's post tooltips: a glass card beside the picture. At rest it
// holds no controls and takes no pointer, so it never stands between the
// pointer and the next tile. On right-click (or long press in context menu
// mode) the card glides its corner to the cursor, becomes interactive (tags,
// creator, source), and opens the post context menu directly below it.
const props = defineProps<{ target?: PeekTarget; removeFromAlbum?: () => void }>()
const emit = defineEmits<{ dismiss: []; favorite: [payload: { key: string; wanted: boolean }] }>()

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const compactViewport = useMediaQuery('(max-width: 600px)')

const surface = ref<InstanceType<typeof FloatingCard>>()
const card = computed(() => surface.value?.peekElement)
const menuEl = ref<HTMLElement>()
const scrimEl = ref<HTMLElement>()
const shown = ref<PeekTarget>()
const side = ref<Side>('below')
const busyFavorite = ref(false)
// When a link lives inside an open modal <dialog> (e.g. TagWiki), teleport
// into that dialog so the browser's modal inertness does not block clicks.
const teleportTo = ref<HTMLElement | string>('body')
function syncHost(target?: PeekTarget) {
  if (!target) {
    if (teleportTo.value instanceof HTMLElement && !teleportTo.value.isConnected) teleportTo.value = 'body'
    return
  }
  const modal = target.element.closest<HTMLDialogElement>('dialog[open]')
  teleportTo.value = modal && modal.isConnected ? modal : 'body'
}

// Keep the AddToAlbum picker alive after the context menu closes.
const albumTarget = ref<{ board: string; postId: number; rating?: string }>()
const albumPicker = ref<InstanceType<typeof AddToAlbum>>()

const isMenu = computed(() => Boolean(shown.value?.menu))
const isSheet = computed(() => Boolean(shown.value?.menu && (shown.value.menu.touch || compactViewport.value)))

const similarImageUrl = computed(() => {
  const p = post.value
  if (!p || playableFile(p.files)) return ''
  const candidate = p.files.sample || p.files.full || p.files.preview
  return candidate && /\.(jpe?g|png|webp|gif)(?:[?#]|$)/i.test(candidate) ? candidate : ''
})

function findSimilar() {
  const url = similarImageUrl.value
  if (!url) return
  dismiss()
  void runReverseSearchFromUrl(url)
}

function dismiss() {
  emit('dismiss')
}

// --- Content ----------------------------------------------------------------

const post = computed(() => shown.value?.post)
const boardKey = computed(() => shown.value?.boardKey ?? shown.value?.board ?? '')

const postRoute = computed(() => {
  if (!post.value || !boardKey.value) return undefined
  const base = postLink(boardKey.value, post.value.id)
  return route.name === 'posts' ? { ...base, query: route.query } : base
})
const postHref = computed(() => (postRoute.value ? router.resolve(postRoute.value).href : ''))
const boardPostUrl = computed(() => {
  if (!post.value || !boardKey.value) return ''
  return resolveBoard(boardKey.value)?.postUrl(post.value.id) ?? ''
})
const favorited = computed(() => (post.value && boardKey.value ? Boolean(isFavorite(boardKey.value, post.value.id)) : false))

function tagRoute(tag: string) {
  return galleryLink(boardKey.value, { tags: tag })
}

const named = computed(() => {
  const tags = post.value?.tags
  if (!tags) return []
  return tagCategories.filter((category) => category.key !== 'general' && category.key !== 'meta').map((category) => {
    const list = (tags[category.key] ?? []).filter(Boolean)
    return { ...category, shown: list.slice(0, 4), more: Math.max(0, list.length - 4) }
  }).filter((group) => group.shown.length)
})

const general = computed(() => {
  const tags = post.value?.tags
  if (!tags) return { shown: [], more: 0, long: false }
  const placed = new Set(tagCategories.filter((category) => category.key !== 'general').flatMap((category) => tags[category.key] ?? []))
  const list = [...new Set([...(tags.general ?? []), ...tags.all.filter((tag) => !placed.has(tag))])].filter(Boolean)
  const shown = list.slice(0, 24)
  // About three lines of the card's width; a longer list fades out instead.
  return { shown, more: Math.max(0, list.length - 24), long: shown.join('  ').length > 120 }
})

const tagCount = computed(() => post.value?.tagCount?.all || post.value?.tags.all.length || 0)

const kind = computed(() => {
  const file = post.value?.files.full ?? post.value?.files.sample ?? ''
  const extension = file.match(/\.([a-z0-9]+)(?:[?#]|$)/i)?.[1]?.toLowerCase()
  if (!extension) return undefined
  // Danbooru keeps an ugoira's frames as a zip; it plays as an animation.
  if (extension === 'zip') return 'Ugoira'
  return extension === 'jpeg' ? 'JPG' : extension.toUpperCase()
})

const moving = computed(() => ['MP4', 'WEBM', 'GIF', 'Ugoira'].includes(kind.value ?? ''))

const age = computed(() => ageOf(post.value?.createdAt))
const date = computed(() => post.value?.createdAt ? new Date(post.value.createdAt).toLocaleString() : undefined)

const sourceHref = computed(() => {
  try {
    const url = new URL(post.value?.source ?? '')
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href
  } catch {
    // A free-form source, not a link.
  }
  return ''
})

const source = computed(() => {
  if (sourceHref.value) return new URL(sourceHref.value).hostname.replace(/^www\./, '')
  return post.value?.source?.trim() ? 'Source' : undefined
})

const family = computed(() => {
  const value = post.value
  if (!value) return undefined
  if (value.children?.length) return value.parent ? 'Parent and child' : `${value.children.length} ${value.children.length === 1 ? 'child' : 'children'}`
  return value.parent ? 'Child post' : undefined
})

// --- Actions ----------------------------------------------------------------

async function toggleFavorite() {
  const current = post.value
  const board = boardKey.value
  if (!current || !board || busyFavorite.value) return
  if (!auth.user) {
    announce('Sign in to favorite posts.')
    dismiss()
    return
  }
  const wanted = !favorited.value
  const key = shown.value?.key
  if (key) emit('favorite', { key, wanted })
  busyFavorite.value = true
  try {
    await enqueueFavorite(board, current.id, wanted, syncsFavorites(board), postTags(board, current))
    announce(`${wanted ? 'Favorited' : 'Unfavorited'} post #${current.id}`)
  } catch (reason) {
    announce(reason instanceof Error ? reason.message : 'Could not update the favorite.')
  } finally {
    busyFavorite.value = false
    dismiss()
  }
}

function removePost() {
  props.removeFromAlbum?.()
  dismiss()
}

async function openAddToAlbum() {
  const current = post.value
  const board = boardKey.value
  if (!current || !board) return
  if (!auth.user) {
    announce('Sign in to add posts to an album.')
    dismiss()
    return
  }
  albumTarget.value = { board, postId: current.id, rating: current.rating }
  dismiss()
  await nextTick()
  await albumPicker.value?.openPicker()
}

async function copyText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text)
    announce(message)
  } catch {
    announce('Could not copy to clipboard.')
  }
  dismiss()
}

function copyLink() {
  if (!postHref.value) return
  void copyText(new URL(postHref.value, location.origin).href, 'Link copied')
}

function copyPostId() {
  if (!post.value) return
  void copyText(String(post.value.id), `Copied #${post.value.id}`)
}

// --- Placement --------------------------------------------------------------

/** The tile's picture as it will be drawn once its lift has settled. The lift
 *  glides in over the time the card waits, and a card that follows from tile
 *  to tile opens sooner than that: measuring the frame mid-glide would put
 *  the card where the picture is about to grow over it. So the settled box is
 *  worked out from the link's own box and the lift the grid sets. */
function anchorRect(element: HTMLElement, source: PeekTarget['source']) {
  const frame = element.querySelector('.post-frame')
  const box = element.getBoundingClientRect()
  if (!frame) return box
  // The grid's link is the anchor; elsewhere (the Recents timeline) a
  // wrapper is, with the focusable link inside it.
  const lifted = source !== 'touch' && (element.matches(':focus-visible, :has(:focus-visible)') || (matchMedia('(hover: hover)').matches && element.matches(':hover')))
  if (!lifted) return frame.getBoundingClientRect()
  const style = getComputedStyle(element)
  const amount = parseFloat(style.getPropertyValue('--tile-lift-amount')) || 0
  const scale = 1 + ((parseFloat(style.getPropertyValue('--tile-lift-scale')) || 1) - 1) * amount
  const rise = (parseFloat(style.getPropertyValue('--tile-lift')) || 0) * amount
  const origin = (parseFloat(style.getPropertyValue('--tile-lift-origin')) || 50) / 100
  const width = box.width * scale
  const height = box.height * scale
  const left = box.left + box.width * origin - width * origin
  const top = box.top + box.height / 2 - height / 2 + rise
  return new DOMRect(left, top, width, height)
}

let placed: Placement | undefined
let resizing: Animation | undefined
function apply(element: HTMLElement, next: Placement) {
  placed = next
  side.value = next.side
  // Placed with left and top, not transform: the motion's scale and
  // translate compose before transform, so a positioning transform would move
  // the origin away from the card and the card would fly in from elsewhere.
  element.style.left = `${Math.round(next.x)}px`
  element.style.top = `${Math.round(next.y)}px`
  element.style.transformOrigin = `${Math.round(next.originX)}px ${Math.round(next.originY)}px`
}

function placeMenuPair(cardEl: HTMLElement, target: PeekTarget) {
  const anchor = target.menu
  if (!anchor) return
  const menu = menuEl.value
  if (menu && !menu.matches(':popover-open')) menu.showPopover?.()
  const area = bounds()
  const gap = 8
  const cardW = cardEl.offsetWidth
  const cardH = cardEl.offsetHeight

  if (isSheet.value) {
    const sheetH = menu?.offsetHeight ?? 0
    const x = Math.round(Math.max(area.left, (window.innerWidth - cardW) / 2))
    const maxY = window.innerHeight - sheetH - gap - cardH
    const y = Math.round(Math.max(area.top, maxY))
    apply(cardEl, { x, y, side: 'above', originX: cardW / 2, originY: cardH })
    return
  }

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), v))
  const menuW = menu?.offsetWidth ?? cardW
  const pairW = Math.max(cardW, menuW)
  const flipLeft = anchor.x + pairW > area.right && anchor.x - pairW >= area.left
  const rawX = flipLeft ? anchor.x - cardW : anchor.x
  const x = clamp(rawX, area.left, area.right - pairW)

  // Reset maxHeight before measuring natural menu height.
  if (menu) menu.style.maxHeight = ''
  const naturalMenuH = menu?.offsetHeight ?? 0
  const maxMenuH = Math.max(160, area.bottom - area.top - cardH - gap)
  const menuH = Math.min(naturalMenuH, maxMenuH)

  // Place the peek card's corner right at the cursor, with the context menu
  // opening directly below it so the first menu item sits right under the pointer.
  let cardY = anchor.y - gap / 2 - cardH
  if (cardY < area.top) cardY = area.top
  let menuY = cardY + cardH + gap
  if (menuY + menuH > area.bottom) {
    menuY = Math.max(area.top + cardH + gap, area.bottom - menuH)
    cardY = Math.max(area.top, menuY - gap - cardH)
  }

  const originX = flipLeft ? cardW : 0
  const originY = cardY + cardH <= anchor.y + 4 ? cardH : 0
  apply(cardEl, { x, y: cardY, side: 'above', originX, originY })

  if (menu) {
    menu.style.left = `${Math.round(x)}px`
    menu.style.top = `${Math.round(menuY)}px`
    menu.style.width = `${Math.round(cardW)}px`
    menu.style.maxHeight = `${Math.round(Math.max(160, area.bottom - menuY))}px`
    menu.style.transformOrigin = `${Math.round(originX)}px 0px`
  }
}

function place(element: HTMLElement, target: PeekTarget) {
  if (target.menu) {
    placeMenuPair(element, target)
    return
  }
  // An anchor out of the page measures as an empty box at 0,0; the card keeps
  // its place and goes with it instead (see modules/postPeek.ts).
  if (!target.element.isConnected) return
  apply(element, placeFor(anchorRect(target.element, target.source), element.offsetWidth, element.offsetHeight, target.source === 'touch' ? 'touch' : 'mouse'))
}

// --- Motion -----------------------------------------------------------------

function towardTile(distance: number) {
  const [x, y] = pushes[side.value]
  return `${x * distance}px ${y * distance}px`
}

function enter(el: Element, done: () => void) {
  const element = el as HTMLElement
  // A manual popover sits in the top layer, so a card for a link inside the
  // wiki card (a modal dialog) shows above it, not under its backdrop.
  if (!element.matches(':popover-open')) element.showPopover?.()
  if (shown.value) place(element, shown.value)
  stopMotion(element)
  cardEnter(element, towardTile(28), done)
}

function leave(el: Element, done: () => void) {
  const element = el as HTMLElement
  element.getAnimations().forEach((animation) => animation.cancel())
  if (noMotion()) return done()
  // Back into the picture it came from, quicker than it came.
  const keyframes: PropertyIndexedKeyframes = reduceMotion()
    ? { opacity: [1, 0] }
    : { opacity: [1, 0], translate: ['0px 0px', towardTile(18)], scale: [1, 0.8] }
  element.animate(keyframes, { duration: reduceMotion() ? 110 : 170, easing: easeInQuad, fill: 'forwards' }).finished.then(done, done)
}

function enterScrim(el: Element, done: () => void) {
  const element = el as HTMLElement
  if (!element.matches(':popover-open')) element.showPopover?.()
  // Ensure the peek card and context menu sit above the scrim in the top layer.
  if (card.value?.matches(':popover-open')) {
    card.value.hidePopover?.()
    card.value.showPopover?.()
  }
  if (menuEl.value?.matches(':popover-open')) {
    menuEl.value.hidePopover?.()
    menuEl.value.showPopover?.()
  }
  if (noMotion() || !isSheet.value) return done()
  element.animate({ opacity: [0, 1] }, { duration: 200, easing: easeOutExpo }).finished.then(done, done)
}

function leaveScrim(el: Element, done: () => void) {
  const element = el as HTMLElement
  if (noMotion() || !isSheet.value) return done()
  element.animate({ opacity: [1, 0] }, { duration: 150, easing: easeInQuad, fill: 'forwards' }).finished.then(done, done)
}

function enterMenu(el: Element, done: () => void) {
  const element = el as HTMLElement
  if (!element.matches(':popover-open')) element.showPopover?.()
  if (card.value && shown.value) placeMenuPair(card.value, shown.value)
  stopMotion(element)
  if (noMotion()) return done()
  if (isSheet.value) {
    const keyframes: PropertyIndexedKeyframes = reduceMotion()
      ? { opacity: [0, 1] }
      : { opacity: [0, 1], translate: ['0 28%', '0 0'] }
    element.animate(keyframes, { duration: reduceMotion() ? 140 : 280, easing: easeOutExpo }).finished.then(done, done)
    return
  }
  springEnter(element, done)
}

function leaveMenu(el: Element, done: () => void) {
  const element = el as HTMLElement
  element.getAnimations().forEach((animation) => animation.cancel())
  if (noMotion()) return done()
  if (isSheet.value) {
    const keyframes: PropertyIndexedKeyframes = reduceMotion()
      ? { opacity: [1, 0] }
      : { opacity: [1, 0], translate: ['0 0', '0 28%'] }
    element.animate(keyframes, { duration: reduceMotion() ? 110 : 180, easing: easeInQuad, fill: 'forwards' }).finished.then(done, done)
    return
  }
  springLeave(element, done)
}

function onMenuKeydown(event: KeyboardEvent) {
  const items = [...(menuEl.value?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])]
  if (!items.length) return
  const index = items.indexOf(document.activeElement as HTMLElement)
  let next: number | undefined
  if (event.key === 'ArrowDown') next = (index + 1 + items.length) % items.length
  else if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = items.length - 1
  if (next === undefined) return
  event.preventDefault()
  items[next]?.focus()
}

// Track whether the scrim itself received the pointerdown so lifting a touch
// hold that started on a tile does not immediately close the sheet.
let scrimPressed = false
function onScrimPointerDown(event: PointerEvent) {
  scrimPressed = event.target === scrimEl.value
}
function onScrimClick(event: MouseEvent) {
  if (scrimPressed && event.target === scrimEl.value) dismiss()
  scrimPressed = false
}

// From one tile to the next (or from hover preview to pinned context menu)
// the open card glides smoothly instead of closing and opening again.
watch(() => props.target, async (next, previous) => {
  syncHost(next)
  if (!next || !previous || !card.value) {
    shown.value = next
    if (next?.menu) {
      await nextTick()
      if (card.value && shown.value) place(card.value, shown.value)
    }
    return
  }
  const samePost = next.key === previous.key
  const menuChanged = Boolean(next.menu) !== Boolean(previous.menu)
    || next.menu?.x !== previous.menu?.x
    || next.menu?.y !== previous.menu?.y
  if (samePost && !menuChanged) {
    shown.value = next
    return
  }
  const element = card.value
  const from = placed
  const heightBefore = element.getBoundingClientRect().height
  resizing?.cancel()

  let ghost: HTMLElement | undefined
  let ghostFrom = 1
  let ghostBox: { top: number; left: number; width: number } | undefined
  if (!samePost) {
    element.querySelectorAll('.peek-ghost').forEach((old) => old.remove())
    const body = element.querySelector<HTMLElement>('.peek-body')
    ghost = body?.cloneNode(true) as HTMLElement | undefined
    ghostFrom = body ? Number(getComputedStyle(body).opacity) : 1
    ghostBox = body ? { top: body.offsetTop, left: body.offsetLeft, width: body.offsetWidth } : undefined
  }

  shown.value = next
  await nextTick()
  if (!card.value || card.value !== element || !shown.value) return
  place(element, shown.value)
  if (!from || !placed || reduceMotion()) return
  const dx = from.x - placed.x
  const dy = from.y - placed.y
  if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
    element.animate({ translate: [`${dx}px ${dy}px`, '0px 0px'] }, { ...glide, composite: 'add' })
  }
  if (!samePost) {
    const heightAfter = element.getBoundingClientRect().height
    if (Math.abs(heightBefore - heightAfter) >= 1) {
      resizing = element.animate({ height: [`${heightBefore}px`, `${heightAfter}px`] }, glide)
    }
    element.querySelector('.peek-body')?.animate({ opacity: [0, 1] }, { duration: 220, easing: easeOutExpo })
    if (ghost && ghostBox) {
      ghost.classList.add('peek-ghost')
      ghost.setAttribute('aria-hidden', 'true')
      Object.assign(ghost.style, { top: `${ghostBox.top}px`, left: `${ghostBox.left}px`, width: `${ghostBox.width}px` })
      element.append(ghost)
      const gone = () => ghost!.remove()
      ghost.animate({ opacity: [ghostFrom, 0] }, { duration: 160, easing: easeInQuad }).finished.then(gone, gone)
    }
  }
})

// A focused tile's card follows its tile while the page scrolls; resize keeps
// an open menu pair clamped inside the viewport.
let frame = 0
function follow() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    if (card.value && shown.value) place(card.value, shown.value)
  })
}
useEventListener(window, 'scroll', follow, { passive: true })
useEventListener(window, 'resize', follow, { passive: true })
</script>

<template>
  <Teleport :to="teleportTo">
    <Transition :css="false" @enter="enterScrim" @leave="leaveScrim">
      <div
        v-if="post && isMenu"
        ref="scrimEl"
        popover="manual"
        class="post-context-scrim"
        :class="{ 'is-sheet': isSheet }"
        @pointerdown="onScrimPointerDown"
        @click="onScrimClick"
        @contextmenu.prevent="dismiss"
      />
    </Transition>

    <Transition :css="false" @enter="enter" @leave="leave">
      <FloatingCard
        v-if="post"
        ref="surface"
        peek
        class="post-peek"
        :class="[`from-${side}`, { 'is-interactive': isMenu }]"
      >
        <div class="peek-body">
          <header class="peek-head">
            <RouterLink v-if="isMenu && postRoute" :to="postRoute" class="peek-id peek-link" @click="dismiss">#{{ post.id }}</RouterLink>
            <strong v-else class="peek-id">#{{ post.id }}</strong>
            <span v-if="shown?.board" class="peek-board">{{ boardLabel(shown.board) }}</span>
            <span v-if="post.rating" class="peek-rating" :class="`rating-${post.rating}`">{{ post.rating }}</span>
          </header>

          <ul class="peek-facts">
            <li v-if="Number.isFinite(post.votes?.score)" class="peek-score"><img :src="scoreIcon" alt="">{{ post.votes.score }}</li>
            <li v-if="post.dimensions.width">{{ post.dimensions.width }} × {{ post.dimensions.height }}</li>
            <li v-if="kind" :class="{ 'peek-moving': moving }">{{ kind }}</li>
            <li v-if="age" :data-tip="date">{{ age }}</li>
          </ul>

          <dl v-if="named.length" class="peek-named">
            <template v-for="group in named" :key="group.key">
              <dt class="visually-hidden">{{ group.label }}</dt>
              <dd>
                <template v-if="isMenu && boardKey">
                  <RouterLink
                    v-for="tag in group.shown"
                    :key="tag"
                    :to="tagRoute(tag)"
                    class="peek-link"
                    :class="`tag-${group.key}`"
                    @click="dismiss"
                  >{{ displayTag(tag) }}</RouterLink>
                </template>
                <template v-else>
                  <span v-for="tag in group.shown" :key="tag" :class="`tag-${group.key}`">{{ displayTag(tag) }}</span>
                </template>
                <span v-if="group.more" class="peek-more">+{{ group.more }}</span>
              </dd>
            </template>
          </dl>

          <p v-if="general.shown.length" class="peek-general" :class="{ 'is-long': general.long }">
            <template v-if="isMenu && boardKey">
              <RouterLink
                v-for="tag in general.shown"
                :key="tag"
                :to="tagRoute(tag)"
                class="peek-link"
                @click="dismiss"
              >{{ displayTag(tag) }}</RouterLink>
            </template>
            <template v-else>
              <span v-for="tag in general.shown" :key="tag">{{ displayTag(tag) }}</span>
            </template>
          </p>

          <footer class="peek-foot">
            <span>{{ tagCount }} tags</span>
            <span v-if="family">{{ family }}</span>
            <RouterLink
              v-if="isMenu && boardKey && post.creator?.name"
              :to="tagRoute(`user:${post.creator.name}`)"
              class="peek-link"
              @click="dismiss"
            >by {{ post.creator.name }}</RouterLink>
            <span v-else-if="post.creator?.name">by {{ post.creator.name }}</span>
            <a
              v-if="isMenu && sourceHref"
              :href="sourceHref"
              target="_blank"
              rel="noopener noreferrer"
              class="peek-source peek-link peek-source-link"
              @click="dismiss"
            >{{ source }}<img :src="sourceIcon" alt=""></a>
            <span v-else-if="source" class="peek-source">{{ source }}<img :src="sourceIcon" alt=""></span>
          </footer>
        </div>
      </FloatingCard>
    </Transition>

    <Transition :css="false" @enter="enterMenu" @leave="leaveMenu">
      <div
        v-if="post && isMenu"
        ref="menuEl"
        popover="manual"
        role="menu"
        :aria-label="`Post #${post.id} actions`"
        data-spotlight
        class="pop-menu glass-rim post-context-menu"
        :class="{ 'is-sheet': isSheet }"
        @keydown="onMenuKeydown"
      >
        <a
          v-if="postHref"
          :href="postHref"
          target="_blank"
          rel="noopener"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="rememberNewTabVisit(boardKey, post.id); dismiss()"
        >
          <svg class="menu-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 4h6v6M10 14 20 4M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
          </svg>
          Open in new tab
        </a>
        <button
          v-if="auth.user && boardKey"
          type="button"
          class="list-row pop-menu-item"
          role="menuitem"
          :disabled="busyFavorite"
          @click="toggleFavorite"
        >
          <svg class="menu-glyph" :class="{ 'is-favorited': favorited }" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9Z" />
          </svg>
          {{ favorited ? 'Unfavorite' : 'Favorite' }}
        </button>
        <button
          v-if="auth.user && boardKey"
          type="button"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="openAddToAlbum"
        >
          <svg class="menu-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2.5" />
            <path d="M12 9v6M9 12h6" />
          </svg>
          Add to album…
        </button>
        <button
          v-if="auth.user && removeFromAlbum"
          type="button"
          class="list-row pop-menu-item danger"
          role="menuitem"
          @click="removePost"
        >
          <svg class="menu-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2.5" />
            <path d="M9 12h6" />
          </svg>
          Remove from album
        </button>
        <button
          v-if="postHref"
          type="button"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="copyLink"
        >
          <svg class="menu-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11 7.2M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.7-1.7" />
          </svg>
          Copy link
        </button>
        <button
          type="button"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="copyPostId"
        >
          <svg class="menu-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5 7 19M17 5l-2 14M4 9h16M3 15h16" />
          </svg>
          Copy post ID
        </button>
        <button
          v-if="similarImageUrl"
          type="button"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="findSimilar"
        >
          <Icon name="mode-image-search" thickness="1.8" class="menu-glyph" />
          Find similar
        </button>
        <a
          v-if="boardPostUrl"
          :href="boardPostUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="dismiss"
        >
          <svg class="menu-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 0 0 18M12 3a13 13 0 0 1 0 18" />
          </svg>
          Open on {{ boardLabel(boardKey) }}
        </a>
        <a
          v-if="post.files.full"
          :href="post.files.full"
          target="_blank"
          rel="noopener noreferrer"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="dismiss"
        >
          <svg class="menu-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2.5" />
            <circle cx="8.5" cy="9.5" r="1.5" />
            <path d="m21 16-5-5-6 6-3-3-4 4" />
          </svg>
          Original file
        </a>
      </div>
    </Transition>
  </Teleport>

  <AddToAlbum
    v-if="albumTarget && auth.user"
    ref="albumPicker"
    :key="`peek-album:${auth.user.id}:${albumTarget.board}:${albumTarget.postId}`"
    :board="albumTarget.board"
    :post-id="albumTarget.postId"
    :rating="albumTarget.rating"
    shortcut-only
  />
</template>

<style scoped>
.post-peek {
  position: fixed;
  z-index: 50;
  /* The popover's own box (inset, margin, border, canvas colours) is reset. */
  inset: auto;
  top: 0;
  left: 0;
  margin: 0;
  border: 0;
  height: auto;
  width: min(19rem, calc(100vw - 24px));
  padding: var(--space-3) var(--space-4) var(--space-3);
  font-size: var(--type-meta);
  line-height: 1.4;
  pointer-events: none;
  isolation: isolate;
  overflow: hidden;
  will-change: translate, scale, opacity;
}

.post-peek.is-interactive {
  pointer-events: auto;
}

:where(.peek-link) {
  color: inherit;
  text-decoration: none;
  cursor: pointer;
  border-radius: var(--radius-xs);
}
:where(.peek-link):is(:hover, :focus-visible) {
  text-decoration: underline;
  text-underline-offset: 2px;
}
.peek-source-link {
  color: hsl(var(--link));
}

.peek-ghost {
  position: absolute;
  pointer-events: none;
}

.peek-body {
  display: grid;
  gap: var(--space-2);
}

.peek-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.peek-id {
  font-size: var(--type-heading);
  font-weight: 700;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}

.peek-board {
  overflow: hidden;
  color: hsl(var(--text-muted));
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The rating as a small tinted chip; the riskier, the warmer. */
.peek-rating {
  --chip: var(--rating-safe);
  margin-inline-start: auto;
  flex: none;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  background: hsl(var(--chip) / 18%);
  color: hsl(var(--chip));
  font-size: var(--type-label);
  font-weight: 700;
}
.peek-rating.rating-sensitive { --chip: var(--rating-sensitive); }
.peek-rating.rating-questionable { --chip: var(--rating-questionable); }
.peek-rating.rating-explicit { --chip: var(--rating-explicit); }

.peek-facts {
  display: flex;
  flex-wrap: wrap;
  margin: 0;
  padding: 0;
  list-style: none;
  color: hsl(var(--text-muted));
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.peek-facts li + li::before {
  content: '·';
  margin-inline: 0.4rem;
  opacity: 0.6;
}
.peek-score {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: hsl(var(--neutral-light));
}
.peek-score img, .peek-source img {
  width: 0.85rem;
  height: 0.85rem;
}
.peek-moving {
  color: hsl(var(--lux));
}

.peek-named {
  display: grid;
  /* Lines of one item: the leading spaces them, not a gap */
  margin: 0;
  font-weight: 700;
}
.peek-named dd {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-2);
  margin: 0;
}

.peek-more {
  color: hsl(var(--text-muted));
  font-weight: 600;
}

/* General tags fade out after three lines rather than ending on a cut word. */
.peek-general {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-2);
  max-height: calc(1.4em * 3);
  margin: 0;
  overflow: hidden;
  color: hsl(var(--neutral-light) / 78%);
}
.peek-general.is-long {
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 1.4em), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - 1.4em), transparent);
}

.peek-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
  padding-top: var(--space-2);
  border-top: 1px solid hsl(var(--line));
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}
.peek-source {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  margin-inline-start: auto;
}

.post-context-scrim {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
}
.post-context-scrim.is-sheet {
  background: linear-gradient(to top, hsl(var(--compl-background) / 72%), hsl(var(--compl-background) / 32%) 55%, hsl(var(--compl-background) / 0%));
}

.post-context-menu {
  position: fixed;
  inset: auto;
  margin: 0;
  min-width: 14rem;
  box-sizing: border-box;
  will-change: transform, translate, scale, opacity;
}

.post-context-menu a.pop-menu-item {
  text-decoration: none;
  cursor: pointer;
}

.post-context-menu.is-sheet {
  inset: auto 0 0;
  width: 100%;
  max-width: none;
  max-height: 60dvh;
  padding: var(--space-3) var(--space-3) calc(var(--space-3) + env(safe-area-inset-bottom));
  border-radius: var(--radius-m) var(--radius-m) 0 0;
  background: hsl(var(--surface-raised));
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}
.post-context-menu.is-sheet .pop-menu-item {
  min-height: var(--size-l);
}

.pop-menu-item.danger { color: hsl(var(--danger)); }
.menu-glyph {
  width: 1.15em;
  height: 1.15em;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
  color: hsl(var(--text-muted));
}
.menu-glyph.is-favorited {
  fill: hsl(var(--primary-light));
  stroke: hsl(var(--primary-light));
  color: hsl(var(--primary-light));
}
</style>
