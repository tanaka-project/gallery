<script setup lang="ts">
import { dataSaver } from '@/modules/browsing'
import { controls, holdDelay, hoverDelay } from '@/modules/controls'
import { useElementVisibility } from '@vueuse/core'
import { preferences } from '@/modules/interfaceSettings'
import { pointerAway } from '@/modules/pointerAway'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { Fidelity, CensorCriteria } from '@/types/common'
import type { Post } from '@/modules/safebooru'
import { mediaReferrer } from '@/modules/preferences'
import { isUgoira, isVideoFile, playableFile, videoStill } from '@/modules/postMedia'
import { vUgoira } from '@/directives/ugoira'
import { displayTag } from '@/modules/searchQuery'

defineOptions({ inheritAttrs: false })

const emit = defineEmits<{ pictureAvailable: [available: boolean] }>()
const props = withDefaults(
  defineProps<{
    data: Post
    fidelity?: Fidelity
    censor?: CensorCriteria
    revealed?: boolean
    crop?: boolean
    /** Show the whole picture inside the frame instead of filling it. */
    fit?: boolean
    to: RouteLocationRaw
    navigate?: (event: MouseEvent) => void
    /** Opens this address in a new tab instead of the route. */
    href?: string
    label?: string
    /** A finger holds this tile, which starts its motion when that waits for a hold. */
    held?: boolean
    /** Show the favorite star in the tile's icon pill. */
    favorite?: boolean
    /** Reverse-search similarity percentage (0–100) shown in the bottom-right corner. */
    match?: number
  }>(),
  {
    fidelity: Fidelity.Preview,
    censor: () => ({
      ratings: ['questionable', 'explicit'],
      spoilers: true
    })
  }
)

const isCensored = computed(() => {
  // Revealed explicitly
  if (props.revealed) return false
  const criteria = props.censor
  // If no criteria provided, assume uncensored
  if (!criteria) return false
  // Check by censor criteria
  if (criteria.ratings?.includes(props.data.rating)) return true
  if (criteria.spoilers && props.data.tags.meta?.includes('spoiler'))
    return true
  if (criteria.tags?.some((tag) => props.data.tags.all.includes(tag)))
    return true
  // No match, resolve uncensored
  return false
})

const sampleFailed = ref(false)
const loaded = ref(false)
const error = ref(false)
// A blurred tile loads only its preview until the pointer rests on it, so a
// grid of hidden pictures never downloads the larger sample. Once that
// sample has been fetched in the background, the tile swaps to it.
const sampleReady = ref(false)
const restingOn = ref(false)
const revealHover = ref(false)
let revealTimer: ReturnType<typeof setTimeout> | undefined
let restTimer: ReturnType<typeof setTimeout> | undefined
const preferred = computed(() => {
  if (sampleFailed.value) return undefined
  // A video's sample is the video itself, an ugoira's is its WebM and a GIF's
  // is the GIF: past the preview, such a tile shows the larger still the board
  // renders for it, and its motion plays above that still.
  const files = props.data.files
  if (dataSaver.value && files.preview) return files.preview
  const url = props.fidelity !== Fidelity.Preview && motionKind.value ? videoStill(props.data) : files[props.fidelity]
  return url && !isVideoFile(url) ? url : undefined
})

// Motion: a GIF, or a video or an ugoira played muted, drawn over the tile's
// still once it can play, so starting and stopping never blanks the tile.
const clip = computed(() => playableFile(props.data.files))
const motionKind = computed(() => clip.value ? 'clip' : /\.gif(?:[?#]|$)/i.test(props.data.files.full ?? '') ? 'gif' : undefined)
const mediaBadge = computed<'video' | 'frames' | undefined>(() => {
  if (!motionKind.value) return undefined
  return motionKind.value === 'gif' || isUgoira(props.data.files) ? 'frames' : 'video'
})
const showBlur = computed(() => Boolean(isCensored.value && source.value && !error.value))
const showBlurIcon = computed(() => showBlur.value && (!revealHover.value || (!props.favorite && !mediaBadge.value)))
const iconCount = computed(() => (showBlurIcon.value ? 1 : 0) + (props.favorite ? 1 : 0) + (mediaBadge.value ? 1 : 0))
const blurOnly = computed(() => showBlur.value && !props.favorite && !mediaBadge.value)
const matchTone = computed(() => {
  if (props.match === undefined) return undefined
  if (props.match >= 85) return 'is-strong'
  if (props.match >= 55) return 'is-medium'
  return 'is-weak'
})
const frame = ref<HTMLElement>()
const inView = useElementVisibility(frame)
const pointerRests = ref(false)
let motionTimer: ReturnType<typeof setTimeout> | undefined
const motionFailed = ref(false)
const motionReady = ref(false)
const moving = computed(() => {
  const setting = preferences.value.gridMotion
  if (dataSaver.value || !motionKind.value || motionFailed.value || props.fidelity === Fidelity.Preview || setting === 'none') return false
  if (setting === 'gifs' && motionKind.value !== 'gif') return false
  if (!inView.value || (isCensored.value && !revealHover.value)) return false
  return !preferences.value.motionOnRest || pointerRests.value || Boolean(props.held)
})
watch(moving, (now) => { if (!now) motionReady.value = false })
function motionRestStart(event: PointerEvent) {
  clearTimeout(motionTimer)
  if (event.pointerType === 'touch') return
  motionTimer = setTimeout(() => { pointerRests.value = true }, hoverDelay.value)
}
function motionRestEnd() {
  clearTimeout(motionTimer)
  pointerRests.value = false
}
onBeforeUnmount(motionRestEnd)
const source = computed(() => {
  const preview = props.data.files.preview
  if (isCensored.value && !sampleReady.value && preview) return preview
  return preferred.value ?? preview
})
watch(() => props.data, () => {
  sampleFailed.value = false
  motionFailed.value = false
  sampleReady.value = false
  restEnd()
})
watch(source, (next) => {
  error.value = false
  // Swapping to the sample the pointer preloaded keeps the same picture on
  // screen, so the reveal animates from the blurred preview instead of
  // starting from a fresh element.
  if (!(sampleReady.value && next === preferred.value)) loaded.value = false
})

// Fetch the sample into the browser cache while the pointer rests here; the
// reveal's own wait then covers most of the download.
watch(restingOn, (resting) => {
  const url = preferred.value
  if (!resting || !isCensored.value || !url || url === props.data.files.preview) return
  const image = new Image()
  image.referrerPolicy = mediaReferrer(url)
  // Decoded, not just downloaded, so the swap paints at once with no blank frame.
  // A failed sample is left to the tile's own error path.
  image.src = url
  image.decode().then(() => { if (preferred.value === url) sampleReady.value = true }, () => {})
})
function restStart(event: PointerEvent) {
  restEnd()
  if (event.pointerType === 'touch' || !isCensored.value) return
  if (controls.value.mouseReveal !== 'Hover') return
  revealTimer = setTimeout(() => { revealHover.value = true }, hoverDelay.value)
  restTimer = setTimeout(() => { restingOn.value = true }, 250)
}
let suppressClick = false
function holdStart(event: PointerEvent) {
  suppressClick = false
  if (controls.value.mouseReveal !== 'Hold' || event.button !== 0 || event.pointerType !== 'mouse' || !isCensored.value) return
  restEnd()
  revealTimer = setTimeout(() => {
    restingOn.value = revealHover.value = suppressClick = true
  }, holdDelay.value)
}
function guardHold(event: MouseEvent) {
  if (!suppressClick || !event.detail) return
  suppressClick = false
  event.preventDefault()
  event.stopImmediatePropagation()
}
function restEnd() {
  clearTimeout(revealTimer)
  revealHover.value = false
  clearTimeout(restTimer)
  restingOn.value = false
}
onBeforeUnmount(restEnd)
watch(pointerAway, (away) => { if (away) { restEnd(); motionRestEnd() } })

/** Once the sample has shown, a blurred tile keeps it rather than dropping back to the preview. */
function onLoad() {
  loaded.value = true
  emit('pictureAvailable', true)
  if (source.value === preferred.value) sampleReady.value = true
}

function failed() {
  if (!sampleFailed.value && props.data.files.preview && source.value !== props.data.files.preview) {
    sampleFailed.value = true
  } else {
    error.value = true
    emit('pictureAvailable', false)
  }
}

/** Danbooru keeps a deleted post's picture, so it stays and only reads as deleted. */
const deletedShown = computed(() => props.data.state === 'deleted' && Boolean(source.value) && !error.value)

/** What stands in for the picture, told apart so a takedown never reads as a broken link. */
const placeholder = computed(() => {
  const { state } = props.data
  if (state === 'banned') return { text: 'Removed', hint: 'Removed from the board, for example at an artist\'s request' }
  if (state === 'deleted') return { text: 'Deleted', hint: 'Deleted from the board' }
  if (state === 'hidden') return { text: 'Hidden', hint: 'The board does not show this post to you' }
  if (error.value) return { text: 'Can\'t load', hint: 'The picture did not load' }
  return { text: 'No preview', hint: undefined }
})

/**
 * The post's own tags as faded rows behind a picture-less tile. Each row starts
 * past the edge and runs beyond the other, so the frame clips both ends. Rows
 * are seeded by the post id, so a tile keeps its pattern between renders.
 */
// The CSS sizes .tag-ghost to fill the tile with this many rows; keep the two in step.
const GHOST_ROWS = 14
const GHOST_ITEMS = 12
const ghostRows = computed(() => {
  const tags = props.data.tags
  if (!controls.value.tagBackdrop || !tags) return []
  const seen = new Set<string>()
  const pool: { name: string; kind: 'artist' | 'copyright' | 'character' | 'general' }[] = []
  for (const kind of ['artist', 'copyright', 'character', 'general'] as const) {
    for (const raw of tags[kind] ?? []) {
      if (!raw || seen.has(raw)) continue
      seen.add(raw)
      pool.push({ name: displayTag(raw), kind })
    }
  }
  if (!pool.length) return []
  return Array.from({ length: GHOST_ROWS }, (_, row) => {
    const start = (props.data.id + row * 5) % pool.length
    const items = Array.from({ length: GHOST_ITEMS }, (_, index) => pool[(start + index) % pool.length]!)
    return { items, offset: row % 2 ? '-24%' : '-6%' }
  })
})

const description = computed(() => {
  const { state } = props.data
  const suffix = state === 'deleted' ? ', deleted' : state === 'banned' ? ', removed' : state === 'hidden' ? ', hidden' : ''
  return props.label ?? `Open post #${props.data.id}${suffix}`
})

const aspect = computed(() => {
  const { width, height } = props.data.dimensions
  return props.crop || !(width > 0 && height > 0) ? '1 / 1' : `${width} / ${height}`
})
</script>

<template>
  <RouterLink v-slot="{ href, navigate }" :to="props.to" custom>
    <a
      v-bind="$attrs"
      :href="props.href ?? href"
      :target="props.href ? '_blank' : undefined"
      :rel="props.href ? 'noopener noreferrer' : undefined"
      :aria-label="description"
      class="post-container"
      :class="{ 'reveal-hover': revealHover }"
      :style="{ aspectRatio: aspect }"
      @click="props.href ? undefined : props.navigate ? props.navigate($event) : navigate($event)"
      @click.capture="guardHold"
      @pointerdown="holdStart"
      @pointerup="controls.mouseReveal === 'Hold' && restEnd()"
      @pointercancel="restEnd"
      @pointerenter="restStart($event); motionRestStart($event)"
      @pointerleave="restEnd(); motionRestEnd()"
    >
      <span ref="frame" class="post-frame">
      <img
        v-if="source && !error"
        :src="source"
        :referrerpolicy="mediaReferrer(source)"
        alt=""
        decoding="async"
        draggable="false"
        :class="['post-image', { ready: loaded, 'post-image-censored': isCensored, 'is-fit': props.fit, 'is-deleted': deletedShown }]"
        @load="onLoad"
        @error="failed"
      >
      <img
        v-if="moving && motionKind === 'gif' && source && !error"
        :src="props.data.files.full"
        :referrerpolicy="mediaReferrer(props.data.files.full)"
        alt=""
        aria-hidden="true"
        draggable="false"
        :class="['post-image', 'post-motion', { ready: motionReady, 'is-fit': props.fit }]"
        @load="motionReady = true"
        @error="motionFailed = true"
      >
      <video
        v-else-if="moving && clip && source && !error"
        :src="clip"
        :referrerpolicy="mediaReferrer(clip)"
        aria-hidden="true"
        :class="['post-image', 'post-motion', { ready: motionReady, 'is-fit': props.fit }]"
        muted
        :loop="!isUgoira(props.data.files)"
        v-ugoira="isUgoira(props.data.files)"
        autoplay
        playsinline
        disablepictureinpicture
        disableremoteplayback
        @playing="motionReady = true"
        @error="motionFailed = true"
      />
      <span v-if="!(source && !error)" class="unavailable" :class="{ 'has-ghost': ghostRows.length }" :data-tip="placeholder.hint">
        <span v-if="ghostRows.length" class="tag-ghost" aria-hidden="true">
          <span v-for="(row, rowIndex) in ghostRows" :key="rowIndex" class="ghost-row" :style="{ '--ghost-x': row.offset }">
            <span
              v-for="(tag, tagIndex) in row.items"
              :key="tagIndex"
              class="ghost-tag"
              :class="tag.kind !== 'general' ? `tag-${tag.kind}` : undefined"
            >{{ tag.name }}</span>
          </span>
        </span>
        <span class="unavailable-label">{{ placeholder.text }}</span>
      </span>
      <span v-if="showBlur" class="censor-tone" aria-hidden="true" />
      <span v-if="deletedShown" class="tile-badge tile-state">Deleted</span>
      <span
        v-if="iconCount > 0"
        class="tile-badge tile-icons"
        :class="{ 'is-circle': iconCount === 1, 'is-blur-only': blurOnly }"
        aria-hidden="true"
      >
        <RatingStateIcon v-if="showBlurIcon" state="blur" />
        <svg v-if="props.favorite" class="tile-icon is-favorite" viewBox="4 0.5 20 20" aria-hidden="true" focusable="false">
          <use href="#favorite-shape" fill="url(#tanaka-sunset-fill)" stroke="currentColor" stroke-width="1.8" />
        </svg>
        <Icon v-if="mediaBadge === 'video'" name="ui-play" class="tile-icon" />
        <Icon v-else-if="mediaBadge === 'frames'" name="ui-frames" class="tile-icon" />
      </span>
      <span v-if="props.match !== undefined" class="tile-badge tile-match" :class="matchTone">
        {{ Math.round(props.match) }}%
      </span>
      </span>
    </a>
  </RouterLink>
</template>

<style scoped>
.post-container {
  display: block;
  color: inherit;
  text-decoration: none;
  position: relative;
}

/* The picture lives in a frame that can lift and grow past the link while
   the link keeps its own box as the hover and click target, so a grown tile
   drawn over a neighbour never takes the pointer from it. */
.post-frame {
  position: absolute;
  inset: 0;
  display: block;
  overflow: hidden;
  border-radius: inherit;
  background-color: hsl(var(--compl-dark));
  pointer-events: none;
  transform: translate(var(--tile-shift-x, 0px), var(--tile-shift-y, var(--tile-rise, 0px))) scale(var(--tile-scale, 1));
  transform-origin: 50% 50%;
  view-transition-name: var(--tile-transition-name, none);
  box-shadow: var(--tile-shadow, 0 0 #0000);
  transition: transform var(--tile-lift-dur, var(--dur-glide)) var(--ease-out-soft), box-shadow var(--dur-glide) var(--ease-out-soft);
}

.post-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity var(--dur-snap) var(--ease-out-soft), filter var(--dur-snap), transform var(--dur-snap) var(--ease-out-soft);
}
.post-image.is-fit { position: relative; object-fit: contain; }
.post-image.post-motion { position: absolute; inset: 0; }
.post-image.ready { opacity: 1; }
/* The blur fades toward transparency at the picture's edges and lets the dark
   frame bleed in, so a blurred picture is drawn larger and cropped by the
   frame. It settles back to its own size as it clears. */
.post-image-censored {
  filter: blur(10px) saturate(0.8);
  transform: scale(1.2);
  /* Blurring again starts at once and settles slowly. */
  transition-duration: 200ms, 420ms, 720ms;
  transition-timing-function: var(--ease-out-soft), var(--ease-out-soft), cubic-bezier(0.16, 1, 0.3, 1);
}
/* A blurred preview clears only once the pointer rests on it, with the same
   wait as the post details card, so sweeping across the grid reveals
   nothing. Leaving blurs it again at once. Touch screens keep :hover on the
   last tile tapped, so there the grid's long press reveals it instead. */
@media (hover: hover) {
  .post-container.reveal-hover .post-image-censored {
    filter: none;
    transform: none;
    /* The reveal itself is quick once the wait is over. */
    transition-duration: var(--dur-snap);
    transition-timing-function: var(--ease-out-soft);
  }
}

/* A hidden preview reads as deliberately hidden, not as still loading:
   a fine screentone over the blur and the blur eye inside the icon pill. */
.censor-tone {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

/* Only the dots blend with the picture; the badges sit above them.
   Each fades on its own, since a fading parent would isolate the blend. */
.censor-tone::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: radial-gradient(hsl(var(--compl-background) / 55%) 1.1px, transparent 1.5px);
  background-size: 5px 5px;
  mix-blend-mode: overlay;
}

.censor-tone::before, .tile-icons.is-blur-only { transition: opacity var(--dur-snap) var(--ease-out-soft); }

@media (hover: hover) {
  .post-container.reveal-hover .censor-tone::before,
  .post-container.reveal-hover .tile-icons.is-blur-only { opacity: 0; }
}

/* Unified passive tile badges (docs/design-system.md): one dark glass-edge
   pill recipe without backdrop-filter so large grids stay fast. */
.tile-badge {
  --tile-badge-inset: calc(var(--space-1) * 1.5);
  position: absolute;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--size-xs);
  border-radius: 999px;
  background: hsl(var(--compl-background) / 72%);
  box-shadow: var(--glass-edge);
  color: hsl(var(--neutral-light));
  font-size: var(--type-control-s);
  font-weight: 700;
  line-height: 1;
  pointer-events: none;
  user-select: none;
}

/* Bottom-left icon cluster: a circle for one icon, a pill for two or more. */
.tile-icons {
  inset-block-end: var(--tile-badge-inset);
  inset-inline-start: var(--tile-badge-inset);
  height: 1.5rem;
  min-width: 1.5rem;
  padding-inline: 0.35rem;
  gap: var(--space-1);
  font-size: var(--type-control-m);
}
.tile-icons.is-circle {
  width: 1.5rem;
  padding-inline: 0;
}
.tile-icon {
  flex: none;
  width: 1em;
  height: 1em;
}
.tile-icon.is-favorite {
  width: 1.15em;
  height: 1.15em;
}

/* A deleted post keeps its picture, drawn quieter with a small label. */
.post-image.is-deleted.ready { opacity: 0.5; }
.tile-state {
  inset-block-start: var(--tile-badge-inset);
  inset-inline-start: var(--tile-badge-inset);
  padding-inline: var(--space-2);
}

/* Reverse-search similarity percentage in the bottom-right corner, tinted by confidence. */
.tile-match {
  inset-block-end: var(--tile-badge-inset);
  inset-inline-end: var(--tile-badge-inset);
  padding-inline: var(--space-2);
  font-variant-numeric: tabular-nums;
}
.tile-match.is-strong { color: var(--tag-character); }
.tile-match.is-medium { color: var(--tag-meta); }
.tile-match.is-weak { color: hsl(var(--text-muted)); }

/* Where tiles have gaps and corners, a hairline frame; never a tint. */
.post-frame::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: var(--tile-frame, 0 0 #0000);
  pointer-events: none;
}

.unavailable {
  /* A container, so the tag backdrop can size its text to the tile. */
  container-type: size;
  position: relative;
  display: grid;
  place-items: center;
  height: 100%;
  padding: 0.6rem;
  font-size: var(--type-meta);
  text-align: center;
  overflow: hidden;
}

/* The post's tags, faded and cut off at both edges behind the label. The text
   is sized from the tile's height so the rows always fill it top to bottom:
   GHOST_ROWS rows at a 1.25 line height make 17.5em, so the font is the
   tile height over 17.5. Bold text with that spacing keeps descenders clear
   of the line above. */
.tag-ghost {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  overflow: hidden;
  font-size: calc(100cqh / 17.5);
  font-weight: 700;
  line-height: 1.25;
  color: hsl(var(--neutral-light));
  opacity: 0.34;
  -webkit-mask-image: linear-gradient(transparent, #000 22%, #000 78%, transparent);
  mask-image: linear-gradient(transparent, #000 22%, #000 78%, transparent);
  pointer-events: none;
}
.ghost-row {
  position: relative;
  left: var(--ghost-x, 0);
  display: flex;
  gap: 1.1em;
  width: max-content;
  white-space: nowrap;
}
.ghost-tag { flex: none; }

/* With the tags behind it, the label sits on a glass pill so it stays legible. */
.has-ghost .unavailable-label {
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  background: hsl(var(--compl-background) / 72%);
  box-shadow: var(--glass-edge);
}
.unavailable-label { position: relative; }

/* No fade, but a blurred preview still waits before it clears. */

html.reduce-motion .post-image, html.reduce-motion .post-image-censored, html.reduce-motion .post-container.reveal-hover .post-image-censored, html.reduce-motion .censor-tone::before, html.reduce-motion .tile-icons.is-blur-only { transition-duration: 0s; }

html.reduce-motion .post-frame { transition: none; }
</style>
