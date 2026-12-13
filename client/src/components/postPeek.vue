<script setup lang="ts">
import { reduceMotion, noMotion, lightingEnabled } from '@/modules/interfaceSettings'
import { ageOf } from '@/modules/age'
import { computed, nextTick, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import type { PeekTarget } from '@/modules/postPeek'
import { boardLabel } from '@/modules/boards'
import { tagCategories } from '@/modules/tagCategories'
import { displayTag } from '@/modules/searchQuery'
import { easeInQuad, easeOutExpo, spring, stopMotion } from '@/modules/motion'
import scoreIcon from '@/assets/gallery/score.svg'
import sourceIcon from '@/assets/gallery/source.svg'

// Details of the post the pointer rests on or the keyboard focuses in a grid,
// as Danbooru's post tooltips: a glass card beside the picture. It holds no
// controls and takes no pointer, so it never stands between the pointer and
// the next tile. Screen readers hear the tile's own description instead.
const props = defineProps<{ target?: PeekTarget }>()

const card = ref<HTMLElement>()
const shown = ref<PeekTarget>()
type Side = 'below' | 'above' | 'right' | 'left'
const side = ref<Side>('below')

// --- Content ----------------------------------------------------------------

const post = computed(() => shown.value?.post)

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
  return extension === 'jpeg' ? 'JPG' : extension.toUpperCase()
})

const moving = computed(() => ['MP4', 'WEBM', 'GIF', 'ZIP'].includes(kind.value ?? ''))

const age = computed(() => ageOf(post.value?.createdAt))
const date = computed(() => post.value?.createdAt ? new Date(post.value.createdAt).toLocaleString() : undefined)

const source = computed(() => {
  try {
    const url = new URL(post.value?.source ?? '')
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.hostname.replace(/^www\./, '')
  } catch {
    // A free-form source, not a link.
  }
  return post.value?.source?.trim() ? 'Source' : undefined
})

const family = computed(() => {
  const value = post.value
  if (!value) return undefined
  if (value.children?.length) return value.parent ? 'Parent and child' : `${value.children.length} ${value.children.length === 1 ? 'child' : 'children'}`
  return value.parent ? 'Child post' : undefined
})

// --- Placement --------------------------------------------------------------

const margin = 12
const gap = 10

function bounds() {
  // The desktop header is fixed over the top of the page.
  return { top: window.innerWidth > 1024 ? 84 : margin, bottom: window.innerHeight - margin, left: margin, right: window.innerWidth - margin }
}

/** The tile's picture as drawn, lift included. */
function anchorRect(element: HTMLElement) {
  return (element.querySelector('.post-frame') ?? element).getBoundingClientRect()
}

interface Placement { x: number; y: number; side: Side; originX: number; originY: number }

function placeFor(element: HTMLElement, width: number, height: number, touch = false): Placement {
  const tile = anchorRect(element)
  const area = bounds()
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), value))
  const centreX = clamp(tile.left + tile.width / 2 - width / 2, area.left, area.right - width)
  const alongY = clamp(tile.top, area.top, area.bottom - height)
  const options = ([
    { side: 'below', x: centreX, y: tile.bottom + gap, room: area.bottom - tile.bottom - gap - height },
    { side: 'above', x: centreX, y: tile.top - gap - height, room: tile.top - gap - height - area.top },
    { side: 'right', x: tile.right + gap, y: alongY, room: area.right - tile.right - gap - width },
    { side: 'left', x: tile.left - gap - width, y: alongY, room: tile.left - gap - width - area.left }
  ] as const).map((option) => ({ ...option, side: option.side as Side }))
  // Under a finger the hand covers what lies below the tile: above comes first.
  if (touch) options.unshift(...options.splice(1, 1))
  const fitting = options.find((option) => option.room >= 0)
  const best = fitting ?? options.reduce((a, b) => (b.room > a.room ? b : a))
  const x = clamp(best.x, area.left, area.right - width)
  const y = clamp(best.y, area.top, area.bottom - height)
  // The card grows from the point of its edge nearest the picture.
  const originX = best.side === 'right' ? 0 : best.side === 'left' ? width : clamp(tile.left + tile.width / 2 - x, 16, width - 16)
  const originY = best.side === 'below' ? 0 : best.side === 'above' ? height : clamp(tile.top + tile.height / 2 - y, 16, height - 16)
  return { x, y, side: best.side, originX, originY }
}

let placed: Placement | undefined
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

function place(element: HTMLElement, target: PeekTarget) {
  // An anchor out of the page measures as an empty box at 0,0; the card keeps
  // its place and goes with it instead (see modules/postPeek.ts).
  if (!target.element.isConnected) return
  apply(element, placeFor(target.element, element.offsetWidth, element.offsetHeight, target.source === 'touch'))
}

// --- Motion -----------------------------------------------------------------

const arrive = spring(1, 170, 20, 0)
const glide = spring(1, 220, 26, 0)
const pushes: Record<Side, [number, number]> = { below: [0, -1], above: [0, 1], right: [-1, 0], left: [1, 0] }
/** Toward the picture, in pixels. */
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
  if (noMotion()) return done()
  if (reduceMotion()) {
    element.animate({ opacity: [0, 1] }, { duration: 140, easing: 'linear' }).finished.then(done, done)
    return
  }
  // Out of the picture's edge: a short travel and a spring in scale, with a
  // pass of light across the glass once it lands.
  element.animate({ opacity: [0, 1] }, { duration: 260, easing: easeOutExpo })
  element.animate({ translate: [towardTile(28), '0px 0px'], scale: [0.6, 1] }, arrive).finished.then(done, done)
  element.classList.remove('is-lit')
  void element.offsetWidth
  if (lightingEnabled()) element.classList.add('is-lit')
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

// From one tile to the next the open card glides over and its content
// settles in, instead of closing and opening again.
watch(() => props.target, async (next, previous) => {
  if (!next || !previous || !card.value || next.key === previous.key) {
    shown.value = next
    return
  }
  const element = card.value
  const from = placed
  shown.value = next
  await nextTick()
  if (!card.value || card.value !== element || !shown.value) return
  place(element, shown.value)
  if (!from || !placed || reduceMotion()) return
  const dx = from.x - placed.x
  const dy = from.y - placed.y
  element.animate({ translate: [`${dx}px ${dy}px`, '0px 0px'] }, { ...glide, composite: 'add' })
  element.querySelector('.peek-body')?.animate({ opacity: [0.25, 1] }, { duration: 200, easing: easeOutExpo })
})

// A focused tile's card follows its tile while the page scrolls.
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
  <Teleport to="body">
    <Transition :css="false" @enter="enter" @leave="leave">
      <div v-if="post" ref="card" class="post-peek glass-rim" :class="`from-${side}`" popover="manual" aria-hidden="true">
        <div class="peek-body">
          <header class="peek-head">
            <strong class="peek-id">#{{ post.id }}</strong>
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
                <span v-for="tag in group.shown" :key="tag" :class="`tag-${group.key}`">{{ displayTag(tag) }}</span>
                <span v-if="group.more" class="peek-more">+{{ group.more }}</span>
              </dd>
            </template>
          </dl>

          <p v-if="general.shown.length" class="peek-general" :class="{ 'is-long': general.long }">
            <span v-for="tag in general.shown" :key="tag">{{ displayTag(tag) }}</span>
          </p>

          <footer class="peek-foot">
            <span>{{ tagCount }} tags</span>
            <span v-if="family">{{ family }}</span>
            <span v-if="post.creator?.name">by {{ post.creator.name }}</span>
            <span v-if="source" class="peek-source">{{ source }}<img :src="sourceIcon" alt=""></span>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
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
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  font-size: var(--type-meta);
  line-height: 1.4;
  pointer-events: none;
  isolation: isolate;
  overflow: hidden;
  will-change: translate, scale, opacity;
}

/* Light runs once along the glass as the card lands, from the side facing
   the picture: the light of the hour, not a line. */
.post-peek::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: linear-gradient(var(--sheen-angle, 180deg), hsl(var(--lux) / 0%) 30%, hsl(var(--lux) / 16%) 48%, hsl(var(--primary-light) / 10%) 54%, hsl(var(--lux) / 0%) 70%) no-repeat;
  background-size: 100% 260%;
  background-position: 50% 100%;
  opacity: 0;
  pointer-events: none;
}
.post-peek.from-above { --sheen-angle: 0deg; }
.post-peek.from-right { --sheen-angle: 90deg; }
.post-peek.from-left { --sheen-angle: 270deg; }
.post-peek.from-right::before, .post-peek.from-left::before { background-size: 260% 100%; background-position: 100% 50%; }
/* The band travels away from the picture and starts and ends wholly outside
   the card (at 260 %, 120 % and -20 % put it past either edge); the fade at
   both ends hides any rest. */
.post-peek { --sheen-from: 50% 120%; --sheen-to: 50% -20%; }
.post-peek.from-above { --sheen-from: 50% -20%; --sheen-to: 50% 120%; }
.post-peek.from-right { --sheen-from: 120% 50%; --sheen-to: -20% 50%; }
.post-peek.from-left { --sheen-from: -20% 50%; --sheen-to: 120% 50%; }
.post-peek.is-lit::before { animation: peek-sheen 900ms var(--ease-out-soft) 80ms; }

@keyframes peek-sheen {
  0% { opacity: 0; background-position: var(--sheen-from); }
  12% { opacity: 1; }
  80% { opacity: 1; }
  100% { opacity: 0; background-position: var(--sheen-to); }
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
  letter-spacing: 0.06em;
  text-transform: uppercase;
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

html.reduce-motion .post-peek.is-lit::before { animation: none; }
</style>
