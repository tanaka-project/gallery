import type { Directive } from 'vue'
import { mediaReferrer } from '@/modules/preferences'
import { limitWebmRange } from '@/modules/webmRange'

// `v-ugoira` loops a `<video>` playing an ugoira's WebM.
//
// Danbooru renders an ugoira from Pixiv's JPEG frames into full-range VP9
// (`color_range=pc`). Chromium decodes only its first frame and reports the
// end at once; with `loop` it seeks to the start forever and never moves.
// Safari plays it, but stops looping after a pass or two. So the element has
// no `loop`: an `ended` starts it again. An end that comes far sooner than the
// clip's length is that Chromium failure, and the clip is then fetched, its key
// frames marked limited range, and played from memory. The end counts as
// that failure when the element drew at most one frame, or played for less
// than half the clip's length. The picture then shows
// slightly more contrast, so this happens only where the file does not play.

interface UgoiraState {
  playingAt: number
  repaired: boolean
  /** Set from an end until the clip plays again, so one end is handled once. */
  ending: boolean
  timer?: ReturnType<typeof setTimeout>
  onPlaying: () => void
  onEnd: () => void
}

const states = new WeakMap<HTMLVideoElement, UgoiraState>()

// Repaired clips by their CDN address, so a tile and the stage share one copy.
const repaired = new Map<string, Promise<string | undefined>>()
const keepRepaired = 24

function repair(url: string) {
  let found = repaired.get(url)
  if (!found) {
    found = fetch(url, { mode: 'cors', referrerPolicy: mediaReferrer(url) })
      .then(async (response) => {
        if (!response.ok) return undefined
        const bytes = new Uint8Array(await response.arrayBuffer())
        if (!limitWebmRange(bytes)) return undefined
        return URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }))
      })
      .catch(() => undefined)
    repaired.set(url, found)
    while (repaired.size > keepRepaired) {
      const [oldest, address] = repaired.entries().next().value!
      repaired.delete(oldest)
      void address.then((blob) => { if (blob) URL.revokeObjectURL(blob) })
    }
  }
  return found
}

// Outside the `ended` handler: Chromium leaves a play() made inside it hanging.
function restart(video: HTMLVideoElement) {
  setTimeout(() => {
    if (!video.isConnected) return
    video.currentTime = 0
    void video.play().catch(() => {})
  })
}

function failedEnd(video: HTMLVideoElement, playingAt: number) {
  const frames = video.getVideoPlaybackQuality?.().totalVideoFrames
  if (frames !== undefined && frames <= 1) return true
  const length = Number.isFinite(video.duration) ? video.duration * 1000 : 0
  return Boolean(playingAt && length && performance.now() - playingAt < length / 2)
}

// Chromium may reach the end of a clip it cannot decode without sending
// `ended` (the element stays unpaused and ended), so the end is also read from
// `timeupdate` and from a check soon after the clip starts.
const atEnd = (video: HTMLVideoElement) => video.ended ||
  (Number.isFinite(video.duration) && video.duration > 0 && video.currentTime >= video.duration)

function attach(video: HTMLVideoElement) {
  const state: UgoiraState = {
    playingAt: 0,
    repaired: false,
    ending: false,
    onPlaying: () => {
      state.playingAt = performance.now()
      state.ending = false
      clearTimeout(state.timer)
      state.timer = setTimeout(() => { if (atEnd(video)) state.onEnd() }, 300)
    },
    onEnd: () => {
      if (state.ending || !atEnd(video)) return
      state.ending = true
      if (state.repaired || !failedEnd(video, state.playingAt)) return restart(video)
      state.repaired = true
      const source = video.currentSrc || video.src
      void repair(source).then((blob) => {
        if (!video.isConnected || (video.currentSrc || video.src) !== source) return
        if (!blob) return restart(video)
        video.src = blob
        void video.play().catch(() => {})
      })
    }
  }
  video.loop = false
  video.addEventListener('playing', state.onPlaying)
  video.addEventListener('ended', state.onEnd)
  video.addEventListener('timeupdate', state.onEnd)
  states.set(video, state)
  // It may have started, or even ended, before the directive was attached.
  if (!video.paused) state.onPlaying()
  if (atEnd(video)) state.onEnd()
}

function detach(video: HTMLVideoElement) {
  const state = states.get(video)
  if (!state) return
  clearTimeout(state.timer)
  video.removeEventListener('playing', state.onPlaying)
  video.removeEventListener('ended', state.onEnd)
  video.removeEventListener('timeupdate', state.onEnd)
  states.delete(video)
}

/** `v-ugoira="true"` on a `<video>` that plays an ugoira; false leaves the element alone. */
export const vUgoira: Directive<HTMLVideoElement, boolean | undefined> = {
  mounted(video, { value }) { if (value) attach(video) },
  updated(video, { value }) {
    if (value && !states.has(video)) attach(video)
    else if (!value) detach(video)
  },
  beforeUnmount: detach
}
