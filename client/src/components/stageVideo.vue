<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useEventListener, useLocalStorage } from '@vueuse/core'
import { vUgoira } from '@/directives/ugoira'
import { ariaKeys } from '@/modules/shortcuts'
import playIcon from '@/assets/gallery/play.svg'
import pauseIcon from '@/assets/gallery/pause.svg'
import soundIcon from '@/assets/gallery/sound.svg'
import mutedIcon from '@/assets/gallery/muted.svg'
import fullscreenIcon from '@/assets/gallery/fullscreen.svg'
import fullscreenExitIcon from '@/assets/gallery/fullscreen-exit.svg'
import loopIcon from '@/assets/gallery/loop.svg'

// The stage's player (docs/design-system.md, the Stage exception). The
// browser's own controls covered the picture on iOS and came back on every
// loop in Chromium, so the stage draws its own.
//
// An ugoira is an animation, not a film: it has no controls and plays like a
// GIF. A click or a tap pauses and resumes it, and a play button shows while
// it stands still (paused, refused autoplay, reduced motion).
//
// A video has a glass bar over its lower edge: play, time, seek, loop, sound
// and full screen. Loop starts on for a clip the board tags as looping. It shows while the video is paused, on mouse movement and
// while the pointer or focus is on it; a tap on the video shows or hides it.
// A mouse click on the video plays or pauses it. Before the first play a
// play button sits in the middle instead.
const props = defineProps<{
  src: string
  poster?: string
  referrer: ReferrerPolicy
  ugoira: boolean
  loop: boolean
  autoplay: boolean
  /** `--video-ratio`, the post's width over its height, when known. */
  shape: Record<string, string>
  transitionName?: string
  /** The stage's zoom transform, applied to the video and not to the bar. */
  zoomStyle?: Record<string, string | undefined>
  zoomed?: boolean
}>()
const emit = defineEmits<{ error: [] }>()

const root = ref<HTMLElement>()
const video = ref<HTMLVideoElement>()
const playing = ref(false)
const started = ref(false)
const ended = ref(false)
const current = ref(0)
const duration = ref(0)
const muted = ref(props.ugoira)
const fullscreen = ref(false)
const looping = ref(props.loop)

// The volume and mute of the last video heard carry over to the next one. An
// ugoira has no sound and stays muted.
const sound = useLocalStorage('tanaka-video-sound', { volume: 1, muted: false })
onMounted(() => {
  const element = video.value
  if (!element || props.ugoira) return
  element.volume = sound.value.volume
  element.muted = muted.value = sound.value.muted
})
function volumeChanged() {
  const element = video.value!
  muted.value = element.muted
  if (!props.ugoira) sound.value = { volume: element.volume, muted: element.muted }
}

// The bar: shown while paused, for a while after activity, and while held.
const active = ref(false)
let activeTimer: ReturnType<typeof setTimeout> | undefined
let held = false
function wake() {
  active.value = true
  clearTimeout(activeTimer)
  if (!held) activeTimer = setTimeout(() => { active.value = false }, 1800)
}
function sleep() {
  clearTimeout(activeTimer)
  active.value = false
}
function hold(value: boolean) {
  held = value
  wake()
}
const barShown = computed(() => !props.ugoira && started.value && (!playing.value || active.value))
const bigPlay = computed(() => props.ugoira ? !playing.value : !started.value || (ended.value && !playing.value))

// The fill follows playback every frame, not only on timeupdate.
let frame = 0
function follow() {
  cancelAnimationFrame(frame)
  const tick = () => {
    if (video.value && !seeking) current.value = video.value.currentTime
    if (playing.value) frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  clearTimeout(activeTimer)
})

// Playback events wake nothing: a loop sends them on every pass, and the bar
// would flash each time. Only the user's own actions show it.
function onPlay() {
  playing.value = true
  started.value = true
  ended.value = false
  follow()
}
function onPause() {
  playing.value = false
  if (video.value) current.value = video.value.currentTime
}
function onEnded() {
  if (props.ugoira) return
  ended.value = true
}
function onMetadata() {
  const length = video.value?.duration
  duration.value = length && Number.isFinite(length) ? length : 0
}

function play() {
  const element = video.value
  if (!element) return
  if (ended.value && !looping.value) element.currentTime = 0
  void element.play().catch(() => {})
  wake()
}
function toggle() {
  const element = video.value
  if (!element) return
  if (element.paused || element.ended) play()
  else {
    element.pause()
    wake()
  }
}
function toggleLoop() {
  looping.value = !looping.value
  wake()
}
function toggleMute() {
  const element = video.value
  if (!element || props.ugoira) return
  element.muted = !element.muted
  // Unmuting at no volume would stay silent.
  if (!element.muted && element.volume === 0) element.volume = 1
  wake()
}

// A click or a tap on the picture itself. A press that moved is a swipe on
// the stage, not a click.
let press: { x: number; y: number; type: string } | undefined
function pressDown(event: PointerEvent) {
  press = { x: event.clientX, y: event.clientY, type: event.pointerType }
}
function pictureClick(event: MouseEvent) {
  const moved = press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10
  const touch = press?.type === 'touch' || press?.type === 'pen'
  press = undefined
  if (moved) return
  if (props.ugoira || !started.value || !touch) return toggle()
  if (barShown.value && playing.value) sleep()
  else wake()
}
function pointerMove(event: PointerEvent) {
  if (event.pointerType === 'mouse') wake()
}

// Seeking: the slider moves the playhead while it is dragged.
let seeking = false
const seekStep = computed(() => Math.max(0.1, Math.round(duration.value / 100 * 10) / 10))
const seekValue = computed({
  get: () => current.value,
  set: (value: number) => {
    seeking = false
    current.value = value
    if (video.value) video.value.currentTime = value
  }
})
function seekLive(value: number | undefined) {
  if (value === undefined) {
    seeking = false
    return
  }
  seeking = true
  current.value = value
  const element = video.value
  if (!element) return
  if (typeof element.fastSeek === 'function') element.fastSeek(value)
  else element.currentTime = value
}

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(whole / 60)
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`
}
const time = computed(() => `${clock(current.value)} / ${clock(duration.value)}`)

// Full screen holds the player with its bar; an iPhone only lets the video
// itself go full screen, with the system's controls.
const canFullscreen = computed(() => typeof document !== 'undefined' &&
  (document.fullscreenEnabled || 'webkitEnterFullscreen' in HTMLVideoElement.prototype))
function toggleFullscreen() {
  const element = root.value
  if (!element) return
  if (document.fullscreenElement) return void document.exitFullscreen().catch(() => {})
  if (document.fullscreenEnabled) return void element.requestFullscreen().catch(() => {})
  const native = video.value as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | undefined
  native?.webkitEnterFullscreen?.()
}
useEventListener(document, 'fullscreenchange', () => {
  fullscreen.value = Boolean(root.value && document.fullscreenElement === root.value)
  wake()
})

defineExpose({ root, video, toggle, toggleMute })
</script>

<template>
  <div
    ref="root"
    class="stage-video"
    :class="{ 'is-shaped': '--video-ratio' in shape, 'is-fullscreen': fullscreen, 'is-idle': !ugoira && started && playing && !barShown }"
    :style="{ viewTransitionName: transitionName, ...shape }"
    @pointermove="pointerMove"
  >
    <video
      ref="video"
      :src="src"
      :referrerpolicy="referrer"
      :poster="poster"
      :loop="looping && !ugoira"
      :class="{ 'is-zoomed': zoomed }"
      :style="zoomStyle"
      :muted="ugoira"
      :autoplay="autoplay"
      v-ugoira="ugoira"
      playsinline
      disablepictureinpicture
      preload="metadata"
      @pointerdown="pressDown"
      @click="pictureClick"
      @play="onPlay"
      @playing="onPlay"
      @pause="onPause"
      @ended="onEnded"
      @loadedmetadata="onMetadata"
      @durationchange="onMetadata"
      @volumechange="volumeChanged"
      @error="emit('error')"
    />
    <Transition name="video-fade">
      <button
        v-if="bigPlay"
        class="button glass button-icon video-play"
        type="button"
        aria-label="Play"
        data-tip="Play"
        data-shortcut="post-play"
        :aria-keyshortcuts="ariaKeys('post-play')"
        @click="play"
      >
        <img :src="playIcon" alt="">
      </button>
    </Transition>
    <Transition name="video-fade">
      <div
        v-if="!ugoira && started"
        v-show="barShown"
        class="glass glass-rim video-controls"
        role="group"
        aria-label="Video"
        @pointerenter="hold(true)"
        @pointerleave="hold(false)"
        @focusin="hold(true)"
        @focusout="hold(false)"
      >
        <button
          class="button button-quiet button-icon button-s"
          type="button"
          :aria-label="playing ? 'Pause' : 'Play'"
          :data-tip="playing ? 'Pause' : 'Play'"
          data-shortcut="post-play"
          :aria-keyshortcuts="ariaKeys('post-play')"
          @click="toggle"
        >
          <img :src="playing ? pauseIcon : playIcon" alt="">
        </button>
        <span class="video-time" aria-hidden="true">{{ time }}</span>
        <RangeSlider
          v-model="seekValue"
          class="video-seek"
          :max="duration"
          :step="seekStep"
          :disabled="!duration"
          label="Seek"
          :value-text="time"
          @live="seekLive"
        />
        <div class="button-group">
          <button
            class="button button-quiet button-icon button-s"
            type="button"
            aria-label="Loop"
            data-tip="Loop"
            :aria-pressed="looping"
            @click="toggleLoop"
          >
            <img :src="loopIcon" alt="">
          </button>
          <button
            class="button button-quiet button-icon button-s"
            type="button"
            :aria-label="muted ? 'Unmute' : 'Mute'"
            :data-tip="muted ? 'Unmute' : 'Mute'"
            data-shortcut="post-mute"
            :aria-keyshortcuts="ariaKeys('post-mute')"
            @click="toggleMute"
          >
            <img :src="muted ? mutedIcon : soundIcon" alt="">
          </button>
          <button
            v-if="canFullscreen"
            class="button button-quiet button-icon button-s"
            type="button"
            :aria-label="fullscreen ? 'Exit full screen' : 'Full screen'"
            :data-tip="fullscreen ? 'Exit full screen' : 'Full screen'"
            @click="toggleFullscreen"
          >
            <img :src="fullscreen ? fullscreenExitIcon : fullscreenIcon" alt="">
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.stage-video {
  position: relative;
  display: block;
}
.stage-video > video {
  display: block;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: var(--media-max-height);
  object-fit: contain;
}
/* Before its size is known the player keeps the size the video gives it. */
.stage-video:not(.is-shaped) > video { width: auto; height: auto; }
/* Zoomed like the stage's picture: scaled from the top-left corner, which
   must live in the stylesheet (see pinchZoom.ts). */
.stage-video > video {
  touch-action: pan-x pan-y;
  transform-origin: 0 0;
  transition: transform var(--dur-glide) var(--ease-out-soft);
}
.stage-video > video.is-zoomed { touch-action: none; }
.stage-video.is-idle { cursor: none; }

.stage-video.is-fullscreen {
  display: grid;
  place-items: center;
  width: 100vw;
  height: 100vh;
  aspect-ratio: auto;
  background: #000;
}
.stage-video.is-fullscreen > video { max-height: 100vh; }

/* Over the picture's middle, a glass play button of the default size. */
.video-play {
  position: absolute;
  top: 50%;
  left: 50%;
  translate: -50% -50%;
}
.video-play img { width: 1.25em; height: 1.25em; }

.video-controls {
  /* A glass pill around size-s buttons, concentric like the zoom pill: the
     gap is the same on every side. */
  --_gap: calc((var(--size-m) - var(--size-s)) / 2);
  position: absolute;
  inset-inline: var(--space-3);
  bottom: max(var(--space-3), env(safe-area-inset-bottom));
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--_gap);
  border-radius: 999px;
  background: var(--fill-glass);
  box-shadow: var(--glass-hi);
}
.video-controls img { width: 1rem; height: 1rem; }
.video-time {
  flex: none;
  font-size: var(--type-control-s);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.video-seek { flex: 1 1 auto; min-width: 4rem; }
.video-controls > .button-group { flex: none; display: flex; }

.video-fade-enter-active, .video-fade-leave-active { transition: opacity var(--dur-glide) var(--ease-out-soft); }
.video-fade-enter-from, .video-fade-leave-to { opacity: 0; }
</style>
