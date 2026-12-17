<script setup lang="ts">
import { reduceMotion, noMotion } from '@/modules/interfaceSettings'
import { ageOf } from '@/modules/age'
import { computed, nextTick, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import type { PeekTarget } from '@/modules/postPeek'
import { boardLabel } from '@/modules/boards'
import { tagCategories } from '@/modules/tagCategories'
import { displayTag } from '@/modules/searchQuery'
import { easeInQuad, easeOutExpo, stopMotion } from '@/modules/motion'
import FloatingCard from './floatingCard.vue'
import { cardEnter, glide, placeFor, pushes, type Placement, type Side } from '@/modules/floatingCard'
import scoreIcon from '@/assets/gallery/score.svg'
import sourceIcon from '@/assets/gallery/source.svg'

// Details of the post the pointer rests on or the keyboard focuses in a grid,
// as Danbooru's post tooltips: a glass card beside the picture. It holds no
// controls and takes no pointer, so it never stands between the pointer and
// the next tile. Screen readers hear the tile's own description instead.
const props = defineProps<{ target?: PeekTarget }>()

const surface = ref<InstanceType<typeof FloatingCard>>()
const card = computed(() => surface.value?.peekElement)
const shown = ref<PeekTarget>()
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
  // Danbooru keeps an ugoira's frames as a zip; it plays as an animation.
  if (extension === 'zip') return 'Ugoira'
  return extension === 'jpeg' ? 'JPG' : extension.toUpperCase()
})

const moving = computed(() => ['MP4', 'WEBM', 'GIF', 'Ugoira'].includes(kind.value ?? ''))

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

function place(element: HTMLElement, target: PeekTarget) {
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

// From one tile to the next the open card glides over and its content
// settles in, instead of closing and opening again.
watch(() => props.target, async (next, previous) => {
  if (!next || !previous || !card.value || next.key === previous.key) {
    shown.value = next
    return
  }
  const element = card.value
  const from = placed
  // The card as drawn now, mid-glide included, so a quick succession of tiles
  // carries on from where the card is instead of jumping to the last size.
  const heightBefore = element.getBoundingClientRect().height
  resizing?.cancel()
  // The old details stay behind as a copy that fades out over the new ones.
  element.querySelectorAll('.peek-ghost').forEach((old) => old.remove())
  const body = element.querySelector<HTMLElement>('.peek-body')
  const ghost = body?.cloneNode(true) as HTMLElement | undefined
  const ghostFrom = body ? Number(getComputedStyle(body).opacity) : 1
  const ghostBox = body && { top: body.offsetTop, left: body.offsetLeft, width: body.offsetWidth }
  shown.value = next
  await nextTick()
  if (!card.value || card.value !== element || !shown.value) return
  place(element, shown.value)
  if (!from || !placed || reduceMotion()) return
  const dx = from.x - placed.x
  const dy = from.y - placed.y
  element.animate({ translate: [`${dx}px ${dy}px`, '0px 0px'] }, { ...glide, composite: 'add' })
  // The card grows or shrinks to the next post's details; its own overflow
  // clips the content while it does. It is measured after placing, with no
  // height animation running, so placement always sees the settled size.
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
    const gone = () => ghost.remove()
    ghost.animate({ opacity: [ghostFrom, 0] }, { duration: 160, easing: easeInQuad }).finished.then(gone, gone)
  }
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
      <FloatingCard v-if="post" ref="surface" peek class="post-peek" :class="`from-${side}`">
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
      </FloatingCard>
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
  font-size: var(--type-meta);
  line-height: 1.4;
  pointer-events: none;
  isolation: isolate;
  overflow: hidden;
  will-change: translate, scale, opacity;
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


</style>
