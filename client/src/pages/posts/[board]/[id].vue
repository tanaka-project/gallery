<route>
name: post
meta:
  title: Post
  requiresAuth: false
  flushHeader: true
</route>

<script setup lang="ts">
import { controls } from '@/modules/controls'
import { reduceMotion } from '@/modules/interfaceSettings'
import { BoardHttpError, BoardNetworkError } from 'zen-bridge'
import { computed, inject, nextTick, onBeforeUnmount, provide, ref, shallowRef, watch, watchEffect } from 'vue'
import { useEventListener, useLocalStorage, useResizeObserver } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import PostRelations from '@/components/postRelations.vue'
import { ensureBoard, needsSignInToRead, postLink, resolveBoard } from '@/modules/boards'
import ArtistCommentary from '@/components/artistCommentary.vue'
import { loadCommentary } from '@/modules/artistCommentary'
import { loadComments } from '@/modules/postComments'
import type { Post } from '@/modules/safebooru'
import { recordActivity } from '@/modules/activity'
import { mediaReferrer } from '@/modules/preferences'
import { isUgoira, playableFile, stillFile, videoStill } from '@/modules/postMedia'
import PostNotes from '@/components/postNotes.vue'
import StageVideo from '@/components/stageVideo.vue'
import { ambientGlow, whenIdle } from '@/modules/ambient'
import { usePinchZoom } from '@/modules/pinchZoom'
import { dialLayout, readoutOf } from '@/components/zoomDial.vue'
import { activePostTransition, galleryHandoff, gallerySequence, returnToGallery } from '@/modules/galleryNavigation'
import { announce, ariaKeys, lastInput, useShortcuts } from '@/modules/shortcuts'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumsApi } from '@/modules/albums'
import { tagCategories } from '@/modules/tagCategories'
import { isMobileKey } from '@/types/symbols'
import moreIcon from '@/assets/search/more.svg'
import zoomIcon from '@/assets/gallery/zoom.svg'
import zoomOutIcon from '@/assets/gallery/zoom-out.svg'
import TagWiki from '@/components/tagWiki.vue'
import { openWikiKey } from '@/types/symbols'
import { factsMode, infoColumnWidth, infoSide, originalFirst, relationsMode, stageGlow, tagOrder, tagSearchTools, visibleActions, zoomDial, visibleInfoBlocks, wheelZoom, swipeNavigation } from '@/modules/postViewer'
import PostColumnHandle from '@/components/postColumnHandle.vue'
import { displayTag, parseTagQuery } from '@/modules/searchQuery'
import PostNavigation,{ type ListPosition } from '@/components/postNavigation.vue'
import PostInfoTools from '@/components/postInfoTools.vue'
import PostFavoriteFloat from '@/components/postFavoriteFloat.vue'
import { enqueueFavorite } from '@/modules/outbox'
import { syncsFavorites } from '@/modules/boardAccounts'
import { isFavorite } from '@/modules/accountMirror'
import AddToAlbum from '@/components/addToAlbum.vue'
import PostInfoActions from '@/components/postInfoActions.vue'
import PostInfoOrigin from '@/components/postInfoOrigin.vue'
import PostInfoStatus from '@/components/postInfoStatus.vue'
import PostInfoFacts from '@/components/postInfoFacts.vue'
import PostInfoTags from '@/components/postInfoTags.vue'
import { cssEase } from '@/modules/motion'

const route = useRoute()
const router = useRouter()
const mobile = inject(isMobileKey)
const stage = ref<HTMLElement>()
const info = ref<HTMLElement>()
// The actions block lives under v-for, so Vue collects its refs in an array.
const actionBlocks = ref<InstanceType<typeof PostInfoActions>[]>([])
const shortcutAlbum = ref<InstanceType<typeof AddToAlbum>>()
const inDetails = ref(false)
const mediaImage = ref<HTMLImageElement>()
const noteReader = ref<InstanceType<typeof PostNotes>>()
const stageVideo = ref<InstanceType<typeof StageVideo>>()
const mediaMessage = ref<{ $el: HTMLElement }>()
const sharp = ref<string>()
const shareResult = ref('')
const signIn = computed(() => ({ name: 'signin', query: { redirect: route.fullPath } }))
const auth = useAuthStore()
const boardKey = computed(() => String(route.params.board ?? ''))
const board = computed(() => {
  const found = resolveBoard(boardKey.value)
  return found && !found.aggregate ? found : undefined
})
const tagWiki = ref<InstanceType<typeof TagWiki>>()
// Wiki links in the commentary, comments and status reason open the same card as a tag's "?".
provide(openWikiKey, (title, from) => tagWiki.value?.showTitle(title, from))

const boardName = computed(() => board.value?.label ?? boardKey.value.replaceAll('~', '/'))
const post = ref<Post>()
const relationsEmpty = ref(false)
const navigationEmpty = ref(true)
const infoBlocks = visibleInfoBlocks
const hasAction = (id: 'album' | 'favorite') =>
  infoBlocks.value.some(block => block.id === 'actions') && visibleActions.value.includes(id)
const albumControl = computed(() => shortcutAlbum.value ?? actionBlocks.value[0])
const loading = ref(false)
const error = ref('')
// Set when the load failed on the network: the failed loader replaces the Oops tag.
const errorNetwork = ref(false)
const retry = ref(0)
const mediaFailed = ref(false)

const full = computed(() => post.value?.files.full)
// The glow has two layers. A new glow is painted on the idle one and the two
// crossfade, so stepping to another post keeps the old glow until the new one
// is ready instead of going dark in between.
const glowLayers = ref(['', ''])
const glowLayer = ref(0)
const glowOn = ref(false)
const ambient = computed(() => glowOn.value ? glowLayers.value[glowLayer.value] ?? '' : '')
watch(() => post.value?.files.preview, (src, _, onCleanup) => {
  if (!src) {
    glowOn.value = false
    return
  }
  let current = true
  onCleanup(() => { current = false })
  whenIdle(() => {
    if (!current) return
    ambientGlow(src).then((glow) => {
      if (!current) return
      const idle = 1 - glowLayer.value
      glowLayers.value[idle] = glow
      glowLayer.value = idle
      glowOn.value = true
    }, () => {
      // No CORS on this board's CDN: the stage stays plain.
      if (current) glowOn.value = false
    })
  })
}, { immediate: true })
// The file the stage plays, for a video or an ugoira; `image` is the still otherwise.
const playable = computed(() => post.value ? playableFile(post.value.files) : undefined)
const video = computed(() => Boolean(playable.value))
// An ugoira plays like a GIF: silent and looping, starting on its own unless motion is reduced.
const ugoira = computed(() => Boolean(post.value && isUgoira(post.value.files)))
const poster = computed(() => post.value && video.value ? videoStill(post.value) : undefined)
// Danbooru tags a clip made to repeat; it loops like an ugoira, with its sound.
const looping = computed(() => ugoira.value || Boolean(post.value?.tags.all.includes('looping_animation')))
// The player takes the post's shape from the start, so it neither starts at the
// browser's default size nor grows once the video's own size is known.
const videoShape = computed<Record<string, string>>(() => {
  const { width, height } = post.value?.dimensions ?? {}
  const shape: Record<string, string> = {}
  if (width && height) shape['--video-ratio'] = `${width / height}`
  return shape
})
const image = computed(() => post.value ? stillFile(post.value.files) : undefined)
// v shows the sample again over a loaded original, until pressed again.
const preferSample = ref(false)
// Under the stage the page scrolls with the wheel, so the plain wheel zooms
// only when asked to; Ctrl or Cmd with the wheel always zooms.
// The zoom takes the picture, or the video on the stage.
const zoomTarget = shallowRef<HTMLElement>()
watchEffect(() => { zoomTarget.value = mediaImage.value ?? stageVideo.value?.video })
const zoom = usePinchZoom(stage, zoomTarget, () => post.value?.dimensions.width, () => {
  if (wheelZoom.value !== 'auto') return wheelZoom.value
  return infoSide.value === 'below' ? 'off' : 'auto'
})
const zoomed = zoom.zoomed
const uiState = useUiStore()

// A zoomed image hides the app's controls. The fit button shows on zooming,
// on mouse movement and on a tap, then fades after a moment.
watch(zoomed, (value) => { uiState.immersive = value }, { immediate: true })
onBeforeUnmount(() => { uiState.immersive = false })
const fitVisible = ref(false)
// With a mouse the zoom controls show on movement over the stage at any
// scale; with touch only while zoomed, where pinch does the rest.
const zoomByMouse = ref(false)
let fitTimer: ReturnType<typeof setTimeout> | undefined
let fitHeld = false
function showFit() {
  fitVisible.value = true
  clearTimeout(fitTimer)
  if (!fitHeld) fitTimer = setTimeout(() => { fitVisible.value = false }, 1800)
}
function holdFit(held: boolean) {
  fitHeld = held
  showFit()
}
watch(zoomed, (value) => {
  if (value || zoomByMouse.value) showFit()
  else {
    clearTimeout(fitTimer)
    fitVisible.value = false
  }
})
const zoomReadout = computed(() => {
  void layoutTick.value
  void loadedSrc.value
  return readoutOf(zoom.scale.value, zoom.nativeScale())
})
onBeforeUnmount(() => clearTimeout(fitTimer))

let tap: { x: number; y: number; time: number } | undefined
function stagePointerDown(event: PointerEvent) {
  tap = event.pointerType === 'mouse' ? undefined : { x: event.clientX, y: event.clientY, time: performance.now() }
}
function stagePointerMove(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  zoomByMouse.value = true
  showFit()
  if (dialVisible.value) placeDial({ x: event.clientX, y: event.clientY })
}
function stagePointerUp(event: PointerEvent) {
  if (tap && performance.now() - tap.time < 350 && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 10) showFit()
  tap = undefined
}

// With a mouse one click zooms in or back out, unless the press dragged the
// zoomed image. Touch keeps double tap and pinch.
let press: { x: number; y: number; type: string; at: number } | undefined
const dragging = ref(false)
function imagePointerDown(event: PointerEvent) {
  press = { x: event.clientX, y: event.clientY, type: event.pointerType, at: performance.now() }
  dragging.value = false
}
function imagePointerMove(event: PointerEvent) {
  if (press?.type === 'mouse' && event.buttons === 1 && zoomed.value &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5) dragging.value = true
}
const floatingFavorite = ref<InstanceType<typeof PostFavoriteFloat>>()
const clickCursor = computed(() => controls.value.click === 'nothing' ? 'idle'
  : controls.value.click === 'full size' ? (zoomed.value ? 'fit' : 'native') : nextStep.value)
function activateImage(action: typeof controls.value.doubleTap, event: MouseEvent) {
  if (action === 'favorite') {
    if (!signInFirst()) void floatingFavorite.value?.favorite()
  } else if (action === 'full size') toggleNative()
  else if (action === 'zoom') step({ x: event.clientX, y: event.clientY })
}
function imageClick(event: MouseEvent) {
  const wasDrag = dragging.value
  dragging.value = false
  if (event.button !== 0 || press?.type !== 'mouse' || wasDrag) return
  activateImage(controls.value.click, event)
}
function imageDoubleClick(event: MouseEvent) {
  if (press?.type === 'mouse') return
  activateImage(controls.value.doubleTap, event)
}

// The zoom dial appears at the point a zoom goes to and fades 0.8 s after the
// last zoom, or after a pinch ends. Its glass readout takes the mouse
// cursor's place, which hides while the readout sits exactly on it; above a
// pinch or tap it stands clear of the hand. While it shows it sticks to the
// mouse pointer even between zooms; a pinch moves it only once the midpoint
// has moved 48px, so it does not tremble between the fingers. x and y are the
// readout's centre in the stage.
const dial = ref<{ x: number; y: number; onPointer: boolean; native?: number; max: number; from: number }>()
const dialVisible = ref(false)
// Hidden by the viewer's settings, the dial still tracks the zoom; it is just not drawn.
const dialShown = computed(() => zoomDial.value && dialVisible.value)
const dialReadout = computed(() => readoutOf(zoom.scale.value, dial.value?.native))
// The cursor hides at once under the readout but comes back only once the
// dial's leaving (about 560ms, see .dial-anchor-leave-active) is three
// quarters done, so it does not pop up over a dial still on screen.
const cursorHidden = ref(false)
let cursorTimer: ReturnType<typeof setTimeout> | undefined
watch(() => dialShown.value && Boolean(dial.value?.onPointer), (hide) => {
  clearTimeout(cursorTimer)
  if (hide) cursorHidden.value = true
  else cursorTimer = setTimeout(() => { cursorHidden.value = false }, 420)
})
onBeforeUnmount(() => clearTimeout(cursorTimer))
let dialTimer: ReturnType<typeof setTimeout> | undefined
let settledScale = 1
let dialFocus: { x: number; y: number } | undefined
function hideDialSoon() {
  clearTimeout(dialTimer)
  if (zoom.gesturing.value) return
  dialTimer = setTimeout(() => {
    dialVisible.value = false
    settledScale = zoom.scale.value
  }, 800)
}
function placeDial(point: { x: number; y: number }) {
  const rect = stage.value?.getBoundingClientRect()
  if (!rect) return
  // The readout sits on a mouse pointer; over a finger the whole dial ends
  // 56px above it. Then it is kept inside the stage.
  const touch = press?.type === 'touch' && (zoom.gesturing.value || performance.now() - press.at < 1000)
  const lift = touch ? 56 + dialLayout.height - dialLayout.hold : 0
  const within = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high))
  const wantX = point.x - rect.left
  const wantY = point.y - rect.top - lift
  const reach = dialLayout.width / 2 + 8
  const x = within(wantX, reach, rect.width - reach)
  const y = within(wantY, dialLayout.hold + 8, rect.height - (dialLayout.height - dialLayout.hold) - 8)
  dialFocus = point
  dial.value = {
    x,
    y,
    onPointer: !touch && Math.hypot(x - wantX, y - wantY) < 1,
    native: zoom.nativeScale(),
    max: zoom.maxScale(),
    from: dialVisible.value ? dial.value?.from ?? settledScale : settledScale
  }
}
watch(zoom.activity, () => {
  const point = zoom.focus.value
  if (!point) return
  const moved = !dialFocus || Math.hypot(point.x - dialFocus.x, point.y - dialFocus.y) > 48
  if (!dialVisible.value || moved) placeDial(point)
  dialVisible.value = true
  hideDialSoon()
})
watch(zoom.gesturing, (value) => { if (!value && dialVisible.value) hideDialSoon() })
onBeforeUnmount(() => clearTimeout(dialTimer))

// A click, double tap or the resolution button steps through:
//   native  load the original and show it at 100 %, one image pixel per device
//           pixel. When the fitted picture already reaches that, it only
//           loads the original and does not grow.
//   magnify 2×, offered only when 100 % was below 2×.
//   fit     back to the fitted picture.
// The cursor and the resolution button's icon show the next step. Boards that
// report no size get a plain 2.5× toggle.
const originalRequested = ref(false)
const layoutTick = ref(0)
useEventListener(window, 'resize', () => { layoutTick.value++ }, { passive: true })
type Step = 'native' | 'magnify' | 'fit'
const magnifyScale = 2
const nextStep = computed<Step>(() => {
  void layoutTick.value
  void loadedSrc.value
  const current = zoom.scale.value
  const native = zoom.nativeScale()
  if (!native) return zoomed.value ? 'fit' : 'magnify'
  const target = Math.max(1, native)
  if (current < target - 0.01 || !originalRequested.value) return 'native'
  if (target < magnifyScale && current < magnifyScale - 0.01) return 'magnify'
  return 'fit'
})
function step(point?: { x: number; y: number }) {
  const next = nextStep.value
  if (next === 'fit') return zoom.reset(true)
  if (next === 'magnify') return zoom.zoomTo(zoom.nativeScale() ? magnifyScale : 2.5, point)
  originalRequested.value = true
  const native = zoom.nativeScale() ?? 1
  if (native > 1.01) zoom.zoomTo(native, point)
}

// Zooming in, or asking for full size, swaps the sample for the original once
// it has decoded.
const originalLoading = ref(false)
watch([() => zoomed.value || originalRequested.value, full, preferSample], async ([wanted, original]) => {
  if (!wanted || !original || video.value || preferSample.value || sharp.value === original || original === image.value || originalLoading.value) return
  const loader = new Image()
  loader.referrerPolicy = mediaReferrer(original)
  loader.src = original
  originalLoading.value = true
  try {
    await loader.decode()
    if (full.value === original) sharp.value = original
  } catch {
    // Keep showing the sample.
  } finally {
    if (full.value === original) originalLoading.value = false
  }
})

// Which version the stage shows, for the progress line over the stage and
// the note under the resolution.
// With the viewer set to the original first, the stage asks for it at once and
// the sample is not fetched, unless the post has no separate original.
const originalBroken = ref('')
// Stepping to a post with a swipe or a button first slides its sample in; the
// original is asked for once the slide has settled (see releaseOriginal).
const deferOriginal = ref(false)
let deferToken = 0
const originalAtOnce = computed(() => originalFirst.value && !deferOriginal.value && !video.value && Boolean(full.value) && full.value !== image.value && full.value !== originalBroken.value ? full.value : undefined)
// An original that cannot be drawn gives way to the sample instead of a failed stage.
function imageError() {
  if (originalAtOnce.value && displayed.value === originalAtOnce.value) originalBroken.value = originalAtOnce.value
  else mediaFailed.value = true
}
// Both quality levels and the incoming slide share one original-sized fit.
function frame({ width, height }: Post['dimensions']) {
  if (!width || !height) return
  const ratio = width / height
  return { width: `min(100%, ${width}px, calc(var(--media-max-height) * ${ratio}))`, aspectRatio: String(ratio) }
}
const displayed = computed(() => preferSample.value ? image.value : sharp.value ?? originalAtOnce.value ?? image.value)
const loadedSrc = ref<string>()
const loadedSize = ref<{ width: number; height: number }>()
function imageLoaded(event: Event) {
  const img = event.currentTarget as HTMLImageElement
  loadedSrc.value = img.getAttribute('src') ?? undefined
  loadedSize.value = img.naturalWidth ? { width: img.naturalWidth, height: img.naturalHeight } : undefined
}
const displayedLoading = computed(() => Boolean(displayed.value) && loadedSrc.value !== displayed.value)
const fetching = computed(() => Boolean(post.value && !video.value && !mediaFailed.value && (displayedLoading.value || originalLoading.value)))
const quality = computed(() => {
  const files = post.value?.files
  if (!files || video.value || !displayed.value || mediaFailed.value) return
  const { width, height, sampleWidth, sampleHeight } = post.value!.dimensions
  const shown = loadedSize.value
  const size = (w?: number, h?: number) => w && h ? `${w} × ${h}` : undefined
  if (originalLoading.value) return { state: 'loading', label: 'Loading original', size: size(width, height) }
  if (displayedLoading.value) return { state: 'loading', label: 'Loading', size: size(shown?.width, shown?.height) }
  if (displayed.value === files.full) return { state: 'original', label: 'Original', size: size(width, height) }
  if (displayed.value === files.sample) return { state: 'sample', label: 'Sample', size: size(sampleWidth, sampleHeight) ?? size(shown?.width, shown?.height) }
  return { state: 'sample', label: 'Preview', size: size(shown?.width, shown?.height) }
})
// The label switches between the sample and the original, as the v key does,
// once the post has an original file of its own. It stays a button while a
// version loads, so the row keeps its size and a click can turn back.
const qualityToggle = computed(() => {
  const files = post.value?.files
  return Boolean(quality.value && files?.full && files.full !== image.value)
})

// The resolution button zooms the stage. Scroll to it only when the picture
// is out of view: on desktop the stage is sticky and always in view, and
// scrolling it into view would push the information column up.

const transitionName = computed(() => post.value && activePostTransition.value === post.value.id ? 'tanaka-post-image' : undefined)

watch([() => route.params.id, board, retry], async ([param, selected], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  const handoff = galleryHandoff.value
  post.value = handoff?.post.id === Number(param) && handoff?.board === boardKey.value ? handoff?.post : undefined
  zoom.reset()
  sharp.value = undefined
  originalLoading.value = false
  originalRequested.value = false
  preferSample.value = false
  dialVisible.value = false
  settledScale = 1
  shareResult.value = ''
  error.value = ''
  errorNetwork.value = false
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
  // Asked for now, beside the post, so the commentary is ready when the Information section is drawn.
  void loadCommentary(selected, id)
  void loadComments(selected, id)
  try {
    const result = await selected.post(id)
    if (current) {
      post.value = result
      void recordActivity({ kind: 'post', board: selected.key, postId: id })
    }
  } catch (reason) {
    if (current && !post.value) {
      const status = reason instanceof BoardHttpError ? reason.status : undefined
      errorNetwork.value = reason instanceof BoardNetworkError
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
  const order = tagOrder.value
  return groups.filter((group) => group.tags.length).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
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
    behavior: reduceMotion() ? 'instant' : 'smooth'
  })
}

function back() {
  void returnToGallery(router, route)
}

function keyboard(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented ||
      (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, dialog, .chrome-wrapper'))) return
  if (zoomed.value) zoom.reset(true)
  else if (mobile?.value && inDetails.value) stage.value?.scrollIntoView({ behavior: reduceMotion() ? 'instant' : 'smooth' })
  else void back()
}
useEventListener(window, 'keydown', keyboard)

// One-finger swipes on the stage of an unzoomed post. Right goes back to the
// gallery. Down on the picture pulls it after the finger, shrinking it and
// letting the stage go dim; let go far or fast enough and it goes back, and
// the view transition carries the picture from where it was let go into its
// tile. Otherwise it springs back. The pull starts only where the page cannot
// scroll up any more: at the top of the phone layout, or anywhere on the
// sticky desktop stage. A swipe up still scrolls to the information.
interface Swipe {
  x: number
  y: number
  canPull: boolean
  /** Started on a control or a video, whose own horizontal drags are not ours. */
  onControl: boolean
  mode?: 'pull' | 'slide' | 'other'
  /** Where the carousel was when the finger came down (not 0 when it caught a slide in flight). */
  origin: number
  caught: boolean
  last: { y: number; time: number }
  speed: number
  /** Horizontal speed in px/ms, positive to the right, for a slide. */
  vx: number
  lastX: number
}
let swipe: Swipe | undefined
const pull = ref<{ x: number; y: number; progress: number }>()
const pullStyle = computed(() => {
  const value = pull.value
  const element = mediaImage.value ?? mediaMessage.value?.$el
  if (!value || !element) return undefined
  const scale = 1 - value.progress * 0.4
  // The "unavailable" mark scales about its own centre.
  if (!mediaImage.value) return { translate: `${value.x}px ${value.y}px`, scale: String(scale) }
  // The image scales from its top-left corner (see pinchZoom.ts); the
  // translate keeps it shrinking about its centre.
  const x = value.x + (1 - scale) * element.offsetWidth / 2
  const y = value.y + (1 - scale) * element.offsetHeight / 2
  return { translate: `${x}px ${y}px`, scale: String(scale) }
})
let leaving = false
let leaveTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(leaveTimer))

function startSwipe(event: TouchEvent) {
  const finger = event.touches[0]
  // A touch during a slide's flight catches the picture where it is.
  const caught = Boolean(flight && !committing && event.touches.length === 1)
  if (caught) flight?.stop()
  if (event.touches.length !== 1 || zoomed.value || leaving || committing || !finger) {
    swipe = undefined
    if (caught) settleSlide()
    if (!leaving) pull.value = undefined
    return
  }
  const sticky = Boolean(stage.value && getComputedStyle(stage.value).position === 'sticky')
  const target = event.target instanceof Element ? event.target : undefined
  swipe = {
    mode: caught ? 'slide' : undefined,
    origin: slideX,
    caught,
    x: finger.clientX,
    y: finger.clientY,
    onControl: Boolean(target?.closest('button, a, input, select, textarea, [role=slider]')),
    canPull: Boolean(controls.value.pull && !video.value && (mediaImage.value || mediaMessage.value) &&
      !target?.closest('button, a, [role=slider], .stage-video') && (sticky || window.scrollY <= 1)),
    last: { y: finger.clientY, time: event.timeStamp },
    speed: 0,
    vx: 0,
    lastX: finger.clientX
  }
}
function moveSwipe(event: TouchEvent) {
  const finger = event.touches[0]
  if (!swipe || !finger) return
  if (event.touches.length > 1 || zoomed.value) {
    if (swipe.mode === 'slide') settleSlide()
    swipe = undefined
    pull.value = undefined
    return
  }
  const dx = finger.clientX - swipe.x
  const dy = finger.clientY - swipe.y
  // Decided after a few pixels; until then a pull keeps the page from
  // starting a scroll or its overscroll bounce.
  if (!swipe.mode && Math.hypot(dx, dy) >= 6) {
    // A horizontal drag with a post to go to that way carries the picture
    // after the finger; elsewhere a swipe right still just leaves the post.
    if (slidable(dx, dy)) swipe.mode = 'slide'
    else swipe.mode = swipe.canPull && dy > 0 && dy >= Math.abs(dx) ? 'pull' : 'other'
  }
  if (swipe.mode === 'slide') {
    if (event.cancelable) event.preventDefault()
    const elapsed = event.timeStamp - swipe.last.time
    if (elapsed > 0) swipe.vx = (finger.clientX - swipe.lastX) / elapsed
    swipe.lastX = finger.clientX
    swipe.last = { y: finger.clientY, time: event.timeStamp }
    engage()
    const travel = slideTravel()
    // Past the loaded posts (the list has another page to fetch) or with no
    // post that way, the picture resists instead of following all the way.
    const x = swipe.origin + dx
    const side = x < 0 ? 1 : -1
    const follows = (side > 0 ? ghosts.value.next : ghosts.value.prev) && canStep(side)
    paint(follows ? Math.max(-travel, Math.min(travel, x)) : x * 0.25)
    return
  }
  if (swipe.mode === 'other' || !swipe.canPull || (!swipe.mode && dy < 0)) return
  if (event.cancelable) event.preventDefault()
  if (!swipe.mode) return
  const elapsed = event.timeStamp - swipe.last.time
  if (elapsed > 0) swipe.speed = (finger.clientY - swipe.last.y) / elapsed
  swipe.last = { y: finger.clientY, time: event.timeStamp }
  const y = Math.max(0, dy)
  pull.value = { x: dx * 0.6, y, progress: Math.min(1, y / (window.innerHeight * 0.55)) }
}
function endSwipe(event: TouchEvent) {
  const finger = event.changedTouches[0]
  const current = swipe
  if (event.touches.length) return
  swipe = undefined
  if (!finger || !current) return
  if (current.mode === 'pull') {
    const y = finger.clientY - current.y
    const flung = event.timeStamp - current.last.time < 100 && current.speed > 0.5
    if (y > 110 || (flung && y > 30)) leaveByPull()
    else pull.value = undefined
    return
  }
  const x = finger.clientX - current.x
  const y = Math.abs(finger.clientY - current.y)
  if (current.mode === 'slide') {
    // A finger that rested before lifting has no speed to give.
    const vx = event.timeStamp - current.last.time < 100 ? current.vx : 0
    const target = releaseTarget(slideX, vx, current.caught || Math.abs(x) > 24)
    if (target && canStep(target)) {
      // Without the next post's picture yet the stage settles first; the post
      // slides in once it has loaded.
      if (!(target > 0 ? ghosts.value.next : ghosts.value.prev)) settleSlide(vx * 1000)
      void neighbour(target, vx * 1000)
    } else settleSlide(vx * 1000)
    return
  }
  if (Math.abs(x) <= 80 || Math.abs(x) <= y * 1.8 || current.onControl) return
  // A swipe to the left brings the next post and one to the right the
  // previous. Where there is none that way (or no list), a swipe to the right
  // still leaves the post.
  const step = x < 0 ? 1 : -1
  if (swipeNavigation.value && canStep(step)) void neighbour(step)
  else if (x > 0) void back()
}
function cancelSwipe() {
  if (swipe?.mode === 'slide') settleSlide()
  swipe = undefined
  if (!leaving) pull.value = undefined
}
// The picture stays where it was let go for the transition to pick it up.
// Should the navigation not happen, it returns after a moment.
function leaveByPull() {
  leaving = true
  void back()
  clearTimeout(leaveTimer)
  leaveTimer = setTimeout(() => {
    leaving = false
    pull.value = undefined
  }, 1200)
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
// --- Shortcuts --------------------------------------------------------------

const postUrl = () => post.value ? new URL(router.resolve(postLink(boardKey.value, post.value.id)).href, location.origin).href : location.href

// a and d step through the grid the post was opened from. The grid stays
// alive behind the post and loads its next page when the end is reached.
let stepping = false

// Where the post is in the list it was opened from, for the navigation block
// and the swipe. Nothing when it was not opened from a list, or once it is no
// longer in it.
const listPosition = computed<ListPosition | undefined>(() => {
  const sequence = gallerySequence.value
  const handoff = galleryHandoff.value
  if (!sequence || !handoff || handoff.returnTo !== sequence.returnTo) return undefined
  const id = Number(route.params.id)
  const list = sequence.posts()
  const index = list.findIndex((item) => item.post.id === id && item.board === boardKey.value)
  if (index < 0) return undefined
  if (sequence.pool) return {
    title: sequence.pool.title, icon: 'page-pools', poolId: sequence.pool.id,
    index, total: list.length, hasMore: sequence.hasMore()
  }
  const target = router.resolve(sequence.returnTo)
  const tags = target.name === 'posts' ? parseTagQuery(target.query.tags).map(displayTag).join(' ') : ''
  const title = tags || (target.name === 'posts' ? 'Latest posts' : String(target.meta.title ?? 'This list'))
  const icon = tags ? 'mode-search' : target.name === 'album' ? 'page-albums' : String((target.meta.nav as { icon?: string } | undefined)?.icon ?? 'page-posts')
  return { title, icon, index, total: list.length, hasMore: sequence.hasMore() }
})
const canStep = (step: 1 | -1) => {
  const position = listPosition.value
  return Boolean(position && (step < 0 ? position.index > 0 : position.index + 1 < position.total || position.hasMore))
}

// --- Carousel ---------------------------------------------------------------
// The posts either side of this one in the list are drawn beside the picture
// from what the grid already loaded (their sample, else preview), so a swipe
// or a step button moves one picture out and the next in, as in a carousel.
// Only when the slide is done does the route change; the new post's picture
// is already in place and the detail loads behind it.
// While it moves, the picture and its neighbours are placed by hand (`paint`
// writes their `translate`, bypassing Vue so a frame costs no render). A finger
// that lets go sets a spring flying with the finger's speed; a key or a button
// uses the grid's keyboard curve. A touch catches the picture mid-flight.
const stageWidth = ref(0)
useResizeObserver(stage, () => { stageWidth.value = stage.value?.clientWidth ?? 0 })
const slideGap = 16
const slideTravel = () => (stage.value?.clientWidth ?? stageWidth.value) + slideGap
// Where the picture is now, and whether the carousel has taken the elements over.
let slideX = 0
let sliding = false
// While the route changes under a finished slide nothing may be caught.
let committing = false
// What the stage shows now: the picture, the video, or the "unavailable" mark.
const mainElement = (): HTMLElement | undefined => mediaImage.value ?? stageVideo.value?.root ?? mediaMessage.value?.$el
const ghostElements = () => Array.from(stage.value?.querySelectorAll<HTMLElement>(':scope > .stage-ghost') ?? [])
function paint(x: number) {
  slideX = x
  const travel = slideTravel()
  const main = mainElement()
  if (main) main.style.translate = `${x}px`
  for (const element of ghostElements()) element.style.translate = `${x + Number(element.dataset.side) * travel}px`
}
function engage() {
  if (sliding) return
  stage.value?.classList.add('is-sliding')
  sliding = true
  const main = mainElement()
  if (main) main.style.transition = 'none'
}
// Hands the elements back to Vue, the picture in the middle.
function release() {
  flight?.stop()
  stage.value?.classList.remove('is-sliding')
  sliding = false
  slideX = 0
  const main = mainElement()
  if (main) {
    // The picture's CSS transition on `translate` must not see this move: it
    // would carry the new post in from the side it just arrived from. Settle
    // the style with transitions off, then give them back.
    main.style.translate = ''
    void main.offsetWidth
    main.style.transition = ''
  }
  const travel = slideTravel()
  for (const element of ghostElements()) element.style.translate = `${Number(element.dataset.side) * travel}px`
}
interface Ghost {
  frame?: ReturnType<typeof frame>
  /** The picture to draw; none for a post without one. */
  src?: string
  /** A post with nothing to show at all (a hidden post), drawn as the stage draws it. */
  unavailable?: boolean
}
// What the stage draws for a neighbour: its still picture, or for a video or
// an ugoira the larger still its poster shows. Posts with none of them still take a slot, so
// the carousel moves past (and out of) them like any other.
function ghostOf(item?: { post: Post }): Ghost | undefined {
  if (!item) return undefined
  const files = item.post.files
  const video = Boolean(playableFile(files))
  const src = video ? videoStill(item.post) : stillFile(files)
  return src ? { src, frame: video ? undefined : frame(item.post.dimensions) } : { unavailable: !video }
}
// The pictures beside this one. They load once this post's own picture is
// there, so they never compete with it.
const ghosts = computed<{ prev?: Ghost; next?: Ghost }>(() => {
  const position = listPosition.value
  const sequence = gallerySequence.value
  if (!position || !sequence || !stageWidth.value || zoomed.value || reduceMotion()) return {}
  if (!(video.value || mediaFailed.value || !displayedLoading.value)) return {}
  const list = sequence.posts()
  return { prev: ghostOf(list[position.index - 1]), next: ghostOf(list[position.index + 1]) }
})
// Where a ghost waits at rest. After one is drawn anew, `paint` puts it back where it belongs.
const ghostStyle = (side: 1 | -1) => ({ translate: `${side * (stageWidth.value + slideGap)}px` })
watch(ghosts, () => { if (sliding) void nextTick(() => paint(slideX)) })
function slidable(dx: number, dy: number) {
  if (!swipeNavigation.value || !swipe || swipe.onControl || reduceMotion() || Math.abs(dx) <= Math.abs(dy) || !mainElement()) return false
  return canStep(dx < 0 ? 1 : -1)
}

// The motion in flight, if any. `stop` freezes it where it is and says how
// fast it was going (px/s); the promise it came with then ends false.
let flight: { stop: () => { x: number; v: number } } | undefined
onBeforeUnmount(() => flight?.stop())
const keyboardCurve = () => cssEase('--ease-out-soft')
function fly(target: number, velocity?: number) {
  flight?.stop()
  engage()
  return new Promise<boolean>((resolve) => {
    if (velocity === undefined) {
      const main = mainElement()
      const travel = slideTravel()
      const from = slideX
      const parts = [
        ...(main ? [{ element: main, offset: 0 }] : []),
        ...ghostElements().map((element) => ({ element, offset: Number(element.dataset.side) * travel }))
      ]
      const animations = parts.map(({ element, offset }) => element.animate(
        { translate: [`${from + offset}px`, `${target + offset}px`] },
        { duration: 280, easing: keyboardCurve(), fill: 'forwards' }
      ))
      const current = () => main ? parseFloat(getComputedStyle(main).translate) || 0 : from
      void Promise.all(animations.map((animation) => animation.finished)).then(() => {
        paint(target)
        animations.forEach((animation) => animation.cancel())
        flight = undefined
        resolve(true)
      }, () => {})
      flight = {
        stop() {
          const x = current()
          animations.forEach((animation) => animation.cancel())
          paint(x)
          flight = undefined
          resolve(false)
          return { x, v: 0 }
        }
      }
      return
    }
    // A critically damped spring, integrated by hand in small steps.
    const stiffness = 420
    const damping = 2 * Math.sqrt(stiffness)
    let x = slideX
    let v = Math.max(-8000, Math.min(8000, velocity))
    let last = performance.now()
    let frame = 0
    const step = (now: number) => {
      let rest = Math.min((now - last) / 1000, 1 / 20)
      last = now
      while (rest > 0) {
        const h = Math.min(rest, 1 / 240)
        v += (-stiffness * (x - target) - damping * v) * h
        x += v * h
        rest -= h
      }
      if (Math.abs(x - target) < 0.4 && Math.abs(v) < 8) {
        paint(target)
        flight = undefined
        resolve(true)
        return
      }
      paint(x)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    flight = {
      stop() {
        cancelAnimationFrame(frame)
        flight = undefined
        resolve(false)
        return { x, v }
      }
    }
  })
}
// A drag let go short of a post, or a glide that did not lead to one: the
// picture comes back to the middle, with the finger's speed (px/s).
function settleSlide(velocity = 0) {
  if (!sliding) return
  void fly(0, velocity).then((arrived) => { if (arrived) release() })
}
// Slides the neighbour in, from wherever the picture is now: 'done' once it
// has arrived, 'caught' when a finger took it, 'none' when there is nothing
// to slide (no picture beside it yet, zoomed, reduced motion).
async function glide(step: 1 | -1, velocity?: number): Promise<'done' | 'caught' | 'none'> {
  if (zoomed.value || reduceMotion() || !mainElement() || !(step > 0 ? ghosts.value.next : ghosts.value.prev)) return 'none'
  return (await fly(-step * slideTravel(), velocity)) ? 'done' : 'caught'
}
// What a finger lifted at offset `x` with horizontal speed `vx` (px/ms) means:
// a post to go to (1 next, -1 previous) or 0 to come back. The direction the
// finger was going decides before where it is: dragging far and flicking back
// returns, and a short flick forward goes on. A slow release goes by position.
function releaseTarget(x: number, vx: number, moved: boolean): 1 | -1 | 0 {
  const side = x < -30 ? 1 : x > 30 ? -1 : 0
  const heading = vx < 0 ? 1 : -1
  if (side !== 0 && Math.abs(vx) > 0.12 && heading !== side) return 0
  if (moved && Math.abs(vx) > 0.35) return heading
  return Math.abs(x) > Math.min(80, stageWidth.value * 0.25) ? side as 1 | -1 : 0
}
// With the viewer set to the original first, a post stepped to shows its
// sample until the slide is over, then the original takes its place once decoded.
async function releaseOriginal(token: number) {
  await nextTick()
  const source = full.value
  const wasPost = post.value?.id
  if (source && !video.value && source !== image.value) {
    originalLoading.value = true
    try {
      const loader = new Image()
      loader.referrerPolicy = mediaReferrer(source)
      loader.src = source
      await loader.decode()
    } catch {
      // The sample stays until the original shows.
    }
    if (token === deferToken && post.value?.id === wasPost) originalLoading.value = false
  }
  if (token === deferToken) deferOriginal.value = false
}

async function neighbour(step: 1 | -1, velocity?: number) {
  const sequence = gallerySequence.value
  const handoff = galleryHandoff.value
  if (!sequence || !handoff || handoff.returnTo !== sequence.returnTo || stepping) {
    if (!stepping) announce('This post was not opened from a list.')
    return
  }
  const id = Number(route.params.id)
  const find = () => {
    const list = sequence.posts()
    return { list, index: list.findIndex((item) => item.post.id === id && item.board === boardKey.value) }
  }
  let { list, index } = find()
  if (index < 0) return announce('This post is no longer in its list.')
  stepping = true
  let loaded = false
  try {
    if (!list[index + step] && step > 0) {
      if (!sequence.more()) return announce('This is the last post')
      announce('Loading more posts…')
      const before = list.length
      await new Promise<void>((done) => {
        const stop = watch(() => sequence.posts().length, (length) => {
          if (length > before) finish()
        })
        const timer = setTimeout(finish, 15000)
        function finish() {
          stop()
          clearTimeout(timer)
          done()
        }
      })
      loaded = true
      ;({ list, index } = find())
    }
    const target = list[index + step]
    if (!target) {
      settleSlide()
      return announce(step > 0 ? 'This is the last post' : 'This is the first post')
    }
    // A post that had to be fetched has no picture beside this one yet, so it
    // just replaces it; otherwise it slides in first.
    const slid = loaded ? 'none' : await glide(step, velocity)
    // A finger took the picture mid-slide: it decides what happens now.
    if (slid === 'caught') return
    committing = true
    if (slid === 'none') release()
    const token = ++deferToken
    deferOriginal.value = originalFirst.value
    galleryHandoff.value = {
      ...handoff,
      post: target.post,
      board: target.board,
      tileKey: target.key,
      fromKeyboard: handoff.fromKeyboard || lastInput.value === 'keyboard',
      scrollTop: sequence.scrollTopFor(target.key) ?? handoff.scrollTop
    }
    await router.replace(target.location)
    if (slid === 'done') {
      // The new post is drawn where the old one was; the track goes back to
      // the middle in the same frame, so nothing moves.
      await nextTick()
      if (Number(route.params.id) === target.post.id) release()
      else {
        committing = false
        settleSlide()
      }
    }
    void releaseOriginal(token)
  } finally {
    stepping = false
    committing = false
  }
}

function pan(event: KeyboardEvent) {
  const distance = event.repeat ? 60 : 90
  const [x, y] = ({ ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[event.key] ?? [0, 0]
  zoom.panBy(x * distance, y * distance)
}

function signInFirst() {
  if (auth.user) return false
  void router.push(signIn.value)
  return true
}

async function favoriteByKey(wanted: boolean) {
  if (!post.value || signInFirst()) return
  if (hasAction('favorite') && actionBlocks.value[0]) return actionBlocks.value[0].setFavorite(wanted)
  const key = boardKey.value
  const id = post.value.id
  if (isFavorite(key, id) === wanted) return announce(wanted ? 'Already a favorite' : 'Not a favorite')
  try {
    await enqueueFavorite(key, id, wanted, syncsFavorites(key))
    announce(wanted ? 'Favorited' : 'Unfavorited')
  } catch (reason) {
    announce(reason instanceof Error ? reason.message : 'Could not save this favorite.')
  }
}

async function removeFromAlbum() {
  const from = galleryHandoff.value?.returnTo
  const resolved = from ? router.resolve(from) : undefined
  if (!post.value || resolved?.name !== 'album') return announce('This post was not opened from an album.')
  if (signInFirst()) return
  const query = new URLSearchParams({ board: boardKey.value, postId: String(post.value.id) })
  try {
    await tanakaRequest(`${albumsApi}/${encodeURIComponent(String(resolved.params.id))}/items?${query}`, 'DELETE', undefined, auth.csrfToken)
    announce('Removed from the album')
  } catch (reason) {
    announce(reason instanceof Error ? reason.message : 'Could not remove the post from the album.')
  }
}

function toggleNative() {
  if (!video.value && !image.value) return
  if (zoomed.value) return zoom.reset(true)
  originalRequested.value = true
  preferSample.value = false
  const native = zoom.nativeScale()
  if (native && native > 1.01) zoom.zoomTo(native)
  else announce(video.value ? 'The video is shown at full size' : 'The image is shown at full size')
}

function toggleOriginal() {
  const files = post.value?.files
  if (!files || video.value) return
  if (!files.full || files.full === image.value) return announce('This post has no separate original file')
  if (displayed.value === files.full) {
    preferSample.value = true
    announce('Showing the sample')
  } else {
    preferSample.value = false
    originalRequested.value = true
    announce('Loading the original file')
  }
}

function zoomStep(factor: number) {
  if (!video.value && !image.value) return
  const next = zoom.scale.value * factor
  if (next <= 1.01) zoom.reset(true)
  else zoom.zoomTo(next)
}

function focusInfo() {
  if (mobile?.value) showInfo()
  info.value?.focus({ preventScroll: Boolean(mobile?.value) })
}

function focusTags() {
  const tag = info.value?.querySelector<HTMLElement>('.post-tags a')
  if (!tag) return announce('This post has no tags')
  tag.focus()
}

// The image goes to the clipboard as PNG, the type every browser accepts.
// Drawing it needs the board's CORS headers; the ambient glow already found
// out whether the board sends them, and without them the link is copied.
function note(message: string) {
  announce(message)
  shareResult.value = message
}
async function copyPostLink() {
  try {
    await navigator.clipboard.writeText(postUrl())
    note('Link copied.')
  } catch {
    note('Could not copy.')
  }
}
async function copyImage(event?: KeyboardEvent) {
  // The keyboard shortcut leaves a selected text to the browser's own copy.
  if (event && window.getSelection()?.toString()) return false
  shareResult.value = ''
  const src = displayed.value
  const link = postUrl()
  const copyLink = async (message: string) => {
    try {
      await navigator.clipboard.writeText(link)
      note(message)
    } catch {
      note('Could not copy.')
    }
  }
  if (video.value || !src || mediaFailed.value) return copyLink('Link copied')
  if (!ambient.value || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    return copyLink(`${boardName.value} does not allow copying its images here. Link copied instead.`)
  }
  const png = new Promise<Blob>((resolve, reject) => {
    const loader = new Image()
    loader.crossOrigin = 'anonymous'
    loader.referrerPolicy = mediaReferrer(src)
    loader.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = loader.naturalWidth
      canvas.height = loader.naturalHeight
      canvas.getContext('2d')?.drawImage(loader, 0, 0)
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not encode the image')), 'image/png')
    }
    loader.onerror = () => reject(new Error('Could not load the image'))
    loader.src = src
  })
  try {
    // Safari requires the item within the key press, with the data to follow.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    note('Image copied')
  } catch {
    await copyLink('Could not copy the image. Link copied instead.')
  }
}

function openExternal(url: string | undefined, missing: string) {
  if (!url) return announce(missing)
  window.open(url, '_blank', 'noopener,noreferrer')
}

const ready = () => Boolean(post.value)
useShortcuts({
  'post-previous': (event) => {
    if (event.target instanceof HTMLVideoElement) return false
    if (noteReader.value?.handleArrow(event)) return
    if (zoomed.value && event.key === 'ArrowLeft') pan(event)
    else void neighbour(-1)
  },
  'post-next': (event) => {
    if (event.target instanceof HTMLVideoElement) return false
    if (noteReader.value?.handleArrow(event)) return
    if (zoomed.value && event.key === 'ArrowRight') pan(event)
    else void neighbour(1)
  },
  'post-pan': (event) => {
    if (noteReader.value?.handleArrow(event)) return
    if (!zoomed.value || event.target instanceof HTMLVideoElement) return false
    pan(event)
  },
  'post-favorite': { when: ready, run: () => favoriteByKey(true) },
  'post-unfavorite': { when: ready, run: () => favoriteByKey(false) },
  'post-album': { when: ready, run: () => { if (!signInFirst()) void albumControl.value?.openPicker() } },
  'post-album-index': { when: ready, run: (_, digit) => { if (digit && !signInFirst()) void albumControl.value?.addToIndex(digit) } },
  'post-album-remove': { when: ready, run: removeFromAlbum },
  'post-native': { when: ready, run: toggleNative },
  'post-original': { when: ready, run: toggleOriginal },
  'post-zoom-in': { when: ready, run: () => zoomStep(1.5) },
  'post-zoom-out': { when: ready, run: () => zoomStep(1 / 1.5) },
  'post-fit': { when: ready, run: () => zoom.reset(true) },
  // Space keeps its own job on a focused button or slider.
  'post-play': { when: () => Boolean(stageVideo.value), run: (event) => { if (event.key === ' ' && (event.target as Element | null)?.closest?.('button, a, [role=slider]')) return false; stageVideo.value?.toggle() } },
  'post-mute': { when: () => Boolean(stageVideo.value), run: () => stageVideo.value?.toggleMute() },
  'post-info': { when: ready, run: focusInfo },
  'post-tags': { when: ready, run: focusTags },
  'post-link': { when: ready, run: share },
  'post-copy': { when: ready, run: copyImage },
  'post-source': { when: ready, run: () => openExternal(source.value?.href, 'This post has no source link') },
  'post-board': { when: ready, run: () => openExternal(post.value && board.value?.postUrl(post.value.id), `This post cannot be opened on ${boardName.value}`) }
})
</script>

<template>
  <article
    class="post-detail"
    :class="[`layout-${infoSide}`, { 'is-detail': inDetails }]"
    :style="{ '--info-width': `${infoColumnWidth}rem`, '--ambient-opacity': stageGlow / 100 }"
  >
    <section
      ref="stage"
      class="post-stage"
      :class="{ zoomed, 'is-pulling': pull }"
      :style="pull ? { '--pull': pull.progress } : undefined"
      aria-label="Post media"
      tabindex="0"
      @touchstart.passive="startSwipe"
      @touchmove="moveSwipe"
      @touchend.passive="endSwipe"
      @touchcancel.passive="cancelSwipe"
      @pointerdown="stagePointerDown"
      @pointermove="stagePointerMove"
      @pointerup="stagePointerUp"
    >
      <!-- A network failure keeps this same loader and toggles its failed state. -->
      <LoaderStatus
        v-if="loading || (error && errorNetwork)"
        class="stage-message"
        :failed="!loading"
        size="3.5rem"
        :message="loading ? 'Loading post…' : error"
        :quiet="loading"
      >
        <button v-if="!loading && error.startsWith('Could not')" type="button" class="button button-primary" @click="retry++">Try again</button>
      </LoaderStatus>
      <Oops v-else-if="error" class="stage-message" :message="error" role="alert">
        <button v-if="error.startsWith('Could not')" type="button" class="button button-primary" @click="retry++">Try again</button>
      </Oops>
      <template v-else-if="post">
        <template v-if="stageGlow">
          <div
            v-for="(layer, index) in glowLayers"
            :key="index"
            class="post-ambient"
            :class="{ 'is-lit': glowOn && glowLayer === index && !mediaFailed }"
            :style="layer ? { background: layer } : undefined"
            aria-hidden="true"
          />
        </template>
        <div v-if="stageGlow" class="post-grain" :class="{ 'is-lit': ambient && !mediaFailed }" aria-hidden="true" />
        <img
          v-if="ghosts.prev?.src"
          class="stage-ghost"
          :src="ghosts.prev.src"
          :referrerpolicy="mediaReferrer(ghosts.prev.src)"
          :style="{ ...ghosts.prev.frame, ...ghostStyle(-1) }"
          data-side="-1"
          alt=""
          aria-hidden="true"
          draggable="false"
          decoding="async"
        >
        <div v-else-if="ghosts.prev" class="stage-ghost stage-ghost-empty" :style="ghostStyle(-1)" data-side="-1" aria-hidden="true">
          <LoaderStatus v-if="ghosts.prev.unavailable" size="3.5rem" message="Media unavailable." class="stage-message" />
        </div>
        <img
          v-if="ghosts.next?.src"
          class="stage-ghost"
          :src="ghosts.next.src"
          :referrerpolicy="mediaReferrer(ghosts.next.src)"
          :style="{ ...ghosts.next.frame, ...ghostStyle(1) }"
          data-side="1"
          alt=""
          aria-hidden="true"
          draggable="false"
          decoding="async"
        >
        <div v-else-if="ghosts.next" class="stage-ghost stage-ghost-empty" :style="ghostStyle(1)" data-side="1" aria-hidden="true">
          <LoaderStatus v-if="ghosts.next.unavailable" size="3.5rem" message="Media unavailable." class="stage-message" />
        </div>
        <Transition name="progress">
          <div v-if="fetching" class="stage-progress" aria-hidden="true" />
        </Transition>
        <LoaderStatus
          v-if="mediaFailed || (!video && !image)"
          ref="mediaMessage"
          class="stage-message"
          :style="pullStyle"
          failed
          size="3.5rem"
          message="Media unavailable."
        />
        <!-- Keyed by its file: a new player for each post, so no state carries over. -->
        <StageVideo
          v-else-if="video && playable"
          :key="playable"
          ref="stageVideo"
          :src="playable"
          :referrer="mediaReferrer(playable)"
          :poster="poster"
          :ugoira="ugoira"
          :loop="looping"
          :autoplay="ugoira && !reduceMotion()"
          :shape="videoShape"
          :transition-name="transitionName"
          :zoom-style="zoom.style.value"
          :zoomed="zoomed"
          @error="mediaFailed = true"
        />
        <img
          v-else
          ref="mediaImage"
          :src="displayed"
          :referrerpolicy="mediaReferrer(displayed)"
          :alt="`${boardName} post #${post.id}`"
          :style="{ ...frame(post.dimensions), viewTransitionName: transitionName, ...zoom.style.value, ...pullStyle }"
          :class="[`next-${clickCursor}`, { 'is-zoomed': zoomed, 'is-dragging': dragging, 'is-dialing': cursorHidden }]"
          draggable="false"
          @load="imageLoaded"
          @error="imageError"
          @pointerdown="imagePointerDown"
          @pointermove="imagePointerMove"
          @click="imageClick"
          @dblclick="imageDoubleClick"
        >
        <PostNotes
          ref="noteReader"
          v-if="board && !video && !mediaFailed && image && post.dimensions.width && post.dimensions.height"
          :key="boardKey + ':' + post.id"
          :board="board"
          :post="post"
          :frame="{ ...frame(post.dimensions), ...zoom.style.value }"
          :size="loadedSize"
          :project-regions="zoom.projectRegions"
          @stop-pan="zoom.stopNotePan"
          :visible="fitVisible"
          @hold="holdFit"
          @reveal="showFit"
        />
        <Transition name="dial">
          <div
            v-if="dial && dialShown"
            class="zoom-dial-shade"
            :style="{ left: `${dial.x}px`, top: `${dial.y - dialLayout.hub}px`, '--dial-radius': `${dialLayout.radius}px` }"
            aria-hidden="true"
          />
        </Transition>
        <Transition name="dial-anchor">
          <div v-if="dial && dialShown" class="zoom-dial-anchor" :style="{ left: `${dial.x}px`, top: `${dial.y}px` }">
            <ZoomDial :scale="zoom.scale.value" :native="dial.native" :max="dial.max" :from="dial.from" />
          </div>
        </Transition>
        <Transition name="dial-readout">
          <output
            v-if="dial && dialShown"
            class="glass zoom-dial-readout"
            :class="{ 'is-native': dialReadout.native }"
            :style="{ left: `${dial.x}px`, top: `${dial.y}px` }"
            aria-hidden="true"
          >{{ dialReadout.text }}</output>
        </Transition>
        <Transition name="fit">
          <div
            v-if="(image || video) && (zoomed || zoomByMouse)"
            v-show="fitVisible"
            class="glass glass-rim zoom-controls"
            :class="{ 'below-find': noteReader?.searching && stageWidth < 540 }"
            role="group"
            aria-label="Zoom"
            @pointerenter="holdFit(true)"
            @pointerleave="holdFit(false)"
            @focusin="holdFit(true)"
            @focusout="holdFit(false)"
          >
            <div class="button-group">
              <button class="button button-quiet button-icon button-s" type="button" aria-label="Zoom out" data-tip="Zoom out" data-shortcut="post-zoom-out" :aria-keyshortcuts="ariaKeys('post-zoom-out')" :disabled="!zoomed" @click="zoomStep(1 / 1.5)">
                <img :src="zoomOutIcon" alt="">
              </button>
              <button class="button button-quiet button-s zoom-readout" :class="{ 'is-native': zoomReadout.native }" type="button" :aria-label="zoomed ? `${zoomReadout.text}. Fit image` : 'Show at full size'" :data-tip="zoomed ? 'Fit image' : 'Show at full size'" data-shortcut="post-native" :aria-keyshortcuts="ariaKeys('post-native')" @click="toggleNative">
                {{ zoomReadout.text }}
              </button>
              <button class="button button-quiet button-icon button-s" type="button" aria-label="Zoom in" data-tip="Zoom in" data-shortcut="post-zoom-in" :aria-keyshortcuts="ariaKeys('post-zoom-in')" @click="zoomStep(1.5)">
                <img :src="zoomIcon" alt="">
              </button>
            </div>
          </div>
        </Transition>
      </template>
    </section>
    <template v-if="post">
      <Transition name="dock-action">
        <PostFavoriteFloat
          v-if="mobile || controls.doubleTap === 'favorite'"
          v-show="mobile && !inDetails && !zoomed"
          ref="floatingFavorite"
          :post-id="post.id"
          :board-key="boardKey"
          :board-name="boardName"
          :sync-favorites="Boolean(board?.account?.syncFavorites)"
        />
      </Transition>
      <Transition name="dock-action">
        <button v-if="mobile && !inDetails && !zoomed" class="button glass button-icon detail-more" data-tip="Post information" data-shortcut="post-info" type="button" aria-label="Post information" @click="showInfo">
          <img :src="moreIcon" alt="">
        </button>
      </Transition>
      <AddToAlbum v-if="auth.user && !hasAction('album')" ref="shortcutAlbum" shortcut-only
        :key="`${auth.user.id}:${boardKey}:${post.id}`" :board="boardKey" :post-id="post.id" />
      <section ref="info" class="post-info" aria-label="Post information" tabindex="-1">
        <h1 class="visually-hidden">Post #{{ post.id }}</h1>
        <PostInfoStatus v-if="!infoBlocks.some(block => block.id === 'information')"
          :post="post" :board="board" :board-key="boardKey" :board-name="boardName" />
        <template v-for="block in infoBlocks" :key="block.id">
          <div v-if="block.id === 'actions'" class="info-block">
            <PostInfoTools
              :post="post"
              :full="full"
              :quality="quality"
              :quality-toggle="qualityToggle"
              @toggle-original="toggleOriginal"
            />
            <PostInfoActions
              ref="actionBlocks"
              :post-id="post.id"
              :board-key="boardKey"
              :board-name="boardName"
              :sync-favorites="Boolean(board?.account?.syncFavorites)"
              :ids="visibleActions"
              @share="share"
              @copy-image="copyImage()"
              @copy-link="copyPostLink"
            />
            <p v-if="shareResult" class="share-result" role="status">{{ shareResult }}</p>
          </div>

          <div v-else-if="block.id === 'navigation'" v-show="!navigationEmpty" class="info-block">
            <PostNavigation :post="post" :board-key="boardKey" :board="board" :list="listPosition" @step="neighbour" @empty="navigationEmpty = $event" />
          </div>

          <div v-else-if="block.id === 'information'" class="info-block">
            <h2 class="grad-type">Information</h2>
            <ArtistCommentary v-if="board" :board="board" :post-id="post.id" />
            <PostInfoOrigin :post-id="post.id" :created-at="post.createdAt" :board-name="boardName" :post-url="board?.postUrl(post.id)" />
            <PostInfoStatus :post="post" :board="board" :board-key="boardKey" :board-name="boardName" />
            <PostInfoFacts :post="post" :board="board" :source="source" :mode="factsMode" />
          </div>

          <div v-else-if="block.id === 'relations' && (post.parent !== undefined || post.hasChildren)" v-show="!relationsEmpty" class="info-block">
            <h2 class="grad-type">Related posts</h2>
            <PostRelations :post="post" :board-key="boardKey" :board="board" :mode="relationsMode" @empty="relationsEmpty = $event" />
          </div>

          <div v-else-if="block.id === 'tags' && tagGroups.length" class="info-block">
            <h2 class="grad-type">Tags</h2>
            <PostInfoTags :groups="tagGroups" :board-key="boardKey" :tools="tagSearchTools" @wiki="(tag, category, from) => tagWiki?.show(tag, category, from)" />
          </div>
        </template>
      </section>
      <PostColumnHandle v-if="infoSide !== 'below'" v-model:width="infoColumnWidth" :side="infoSide" />
      <TagWiki ref="tagWiki" :board="board" :board-key="boardKey" />
    </template>
  </article>
</template>

<style scoped src="@/components/zoomDialOverlay.css"></style>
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
.post-ambient {
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
  transition: opacity 500ms var(--ease-out-soft);
}
.post-ambient.is-lit { opacity: var(--ambient-opacity); }
/* Grain over the glow breaks up its banding. A sibling layer, so it blends
   with the stage under it and not only inside the glow's opacity group. */
.post-grain {
  position: absolute;
  inset: 0;
  background-image: var(--noise);
  background-size: 140px;
  mix-blend-mode: soft-light;
  opacity: 0;
  pointer-events: none;
  transition: opacity 500ms var(--ease-out-soft);
}
.post-grain.is-lit { opacity: 0.3; }
/* An indeterminate line over the stage while the shown picture or the
   original loads. It appears after a moment so cached pictures do not flash it. */
.stage-progress {
  position: absolute;
  z-index: 2;
  inset: 0 0 auto;
  height: 2px;
  overflow: hidden;
  pointer-events: none;
}
.stage-progress::before {
  content: '';
  position: absolute;
  inset: 0;
  width: 45%;
  background: linear-gradient(90deg, transparent, hsl(var(--primary-light)), hsl(var(--primary-dark)), transparent);
  box-shadow: 0 0 0.5rem hsl(var(--primary-dark) / 60%);
  animation: stage-progress 1.15s var(--ease-out-soft) infinite;
}
@keyframes stage-progress {
  from { transform: translateX(-100%); }
  to { transform: translateX(230%); }
}
.progress-enter-active { transition: opacity 200ms 160ms; }
.progress-leave-active { transition: opacity var(--dur-glide) var(--ease-out-soft); }
.progress-enter-from, .progress-leave-to { opacity: 0; }
.post-stage > img, .post-stage > .stage-video {
  grid-area: 1 / 1;
  position: relative;
  display: block;
  max-width: 100%;
  max-height: var(--media-max-height);
  object-fit: contain;
}
.post-stage { --media-max-height: calc(100svh - 8rem); }
/* A video fills the stage as far as its shape allows, sized before it loads. */
.post-stage > .stage-video.is-shaped {
  aspect-ratio: var(--video-ratio);
  width: min(100%, calc(var(--media-max-height) * var(--video-ratio)));
  height: auto;
}
.post-stage { overflow: hidden; }
.post-stage > img {
  touch-action: pan-y;
  transform-origin: 0 0;
  transition: transform var(--dur-glide) var(--ease-out-soft),
    translate var(--dur-glide) var(--ease-out-soft), scale var(--dur-glide) var(--ease-out-soft);
  /*will-change: transform;*/
}
/* Pulling the picture down follows the finger and dims the stage toward the
   page behind it; letting go short of leaving springs both back. */
.post-stage { transition: background-color var(--dur-glide) var(--ease-out-soft); }
.post-stage.is-pulling { background-color: rgb(8 8 8 / calc(1 - 0.75 * var(--pull, 0))); }
.post-stage.is-pulling > img, .post-stage.is-pulling > .post-ambient, .post-stage.is-pulling > .post-grain { transition: none; }
.post-stage.is-pulling > .post-ambient.is-lit { opacity: calc(var(--ambient-opacity) * (1 - var(--pull, 0))); }
.post-stage.is-pulling > .post-grain.is-lit { opacity: calc(0.3 * (1 - var(--pull, 0))); }
.post-stage > img.is-zoomed { touch-action: none; }
/* The neighbours of the carousel share the picture's grid cell, so they are
   centred and sized as it is, and wait a stage's width away. They move with
   the picture: by hand while dragging, with the tiles' keyboard curve on a
   step. */
.post-stage > .stage-ghost { pointer-events: none; user-select: none; transition: none; }
/* A neighbour without a picture takes the picture's cell too. */
.post-stage > .stage-ghost-empty { grid-area: 1 / 1; display: grid; place-items: center; }
.post-stage > .stage-message { grid-area: 1 / 1; transition: translate var(--dur-glide) var(--ease-out-soft), scale var(--dur-glide) var(--ease-out-soft); }
.post-stage.is-pulling > .stage-message { transition: none; }
/* The cursor names the next click: full size, zoom in, or fit. */
.post-stage > img.next-native { cursor: url('../../../assets/gallery/cursor-actual-size.svg') 14 14, zoom-in; }
.post-stage > img.next-magnify { cursor: zoom-in; }
.post-stage > img.next-fit { cursor: zoom-out; }
/* The dial's readout stands in for the cursor while it sits on it. */
.post-stage > img.is-dialing { cursor: none; }
.post-stage > img.is-dragging { cursor: grabbing; }
@media (pointer: coarse) {
  .post-stage > img:not(.is-zoomed) { cursor: auto; }
}
.zoom-controls {
  /* A glass pill around a group of size-s buttons, concentric: the gap is
     the same on every side. */
  --_gap: calc((var(--size-m) - var(--size-s)) / 2);
  position: absolute;
  z-index: 1;
  top: max(0.75rem, calc(var(--safe-top) + 0.5rem));
  right: max(0.75rem, env(safe-area-inset-right));
  display: flex;
  padding: var(--_gap);
  border-radius: 999px;
  background: var(--fill-glass);
  box-shadow: var(--glass-hi);
}
.zoom-controls.below-find { translate: 0 calc(var(--size-l) + var(--space-4)); }
.zoom-controls img { width: 1rem; height: 1rem; }
.zoom-readout {
  min-width: 3.25rem;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}
.zoom-readout.is-native { color: hsl(48deg 100% 88%); }
.dial-readout-enter-active { transition: opacity var(--dur-snap) var(--ease-out-soft), scale var(--dur-glide) var(--ease-out-soft); }
.dial-readout-leave-active { transition: opacity 200ms ease-in 250ms, scale 200ms ease-in 250ms; }
.dial-readout-enter-from, .dial-readout-leave-to { opacity: 0; scale: 0.8; }
/* The shade fades in slowly and out after the dial's strokes have gone; the
   dial animates its own parts (zoomDial.vue), and its anchor only waits for
   them on leaving. */
.dial-enter-active { transition: opacity var(--dur-snap) var(--ease-out-soft); }
.dial-leave-active { transition: opacity 380ms var(--ease-out-soft) 200ms; }
.dial-enter-from, .dial-leave-to { opacity: 0; }
.dial-anchor-leave-active { transition: opacity 100ms linear 460ms; }
.dial-anchor-leave-to { opacity: 0; }
html.reduce-motion .dial-leave-active { transition-delay: 0ms; }
html.reduce-motion .dial-anchor-leave-active { transition: opacity 200ms; }
html.reduce-motion .dial-readout-enter-active, html.reduce-motion .dial-readout-leave-active { transition: opacity 200ms; }
html.reduce-motion .dial-readout-enter-from, html.reduce-motion .dial-readout-leave-to { scale: none; }
.fit-enter-active, .fit-leave-active { transition: opacity var(--dur-glide) var(--ease-out-soft); }
.fit-enter-from, .fit-leave-to { opacity: 0; }
.stage-message {
  display: grid;
  justify-items: center;
  gap: var(--space-3);
  margin: 0;
  padding: 1.5rem;
  color: hsl(var(--text-muted));
  text-align: center;
}
.stage-message p { margin: 0; }
.share-result {
  margin: 0.25rem 0 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
  text-align: center;
}
.post-info {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: 0.75rem 1.25rem 1rem;
  scroll-margin-top: calc(var(--safe-top) + 1rem);
}
.info-block { min-width: 0; }
.post-info h2 {
  width: fit-content;
  margin-block: 0 0.9rem;
  font-size: var(--type-title);
}
a { color: inherit; }
.detail-more {
  position: fixed;
  z-index: 980;
  bottom: calc(var(--safe-bottom) + 2.625rem);
  left: max(1.375rem, env(safe-area-inset-left));
}
.dock-action-enter-active, .dock-action-leave-active {
  transition: opacity var(--dur-glide) var(--ease-out-soft), transform var(--dur-glide) var(--ease-out-soft);
}
.dock-action-enter-from, .dock-action-leave-to { opacity: 0; transform: translateY(0.65rem) scale(0.9); }
@media (min-width: 1025px) {
  .post-detail {
    position: relative;
    padding-block-end: 1rem;
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--info-width);
    gap: var(--space-4);
    padding-inline: 1rem;
  }
  .post-detail.layout-left { grid-template-columns: var(--info-width) minmax(0, 1fr); }
  /* Placed by hand, so the grip can share their row without moving them. */
  .post-stage { grid-column: 1; grid-row: 1; }
  .post-info { grid-column: 2; grid-row: 1; }
  .layout-left .post-stage { grid-column: 2; }
  .layout-left .post-info { grid-column: 1; }
  .post-stage {
    align-self: start;
    position: sticky;
    top: var(--header-bottom);
    min-height: calc(100svh - var(--header-bottom) - 1rem);
    border-radius: var(--radius-s);
    overflow: hidden;
  }
  .post-stage { --media-max-height: calc(100svh - var(--header-bottom) - 1rem); }
  .post-info { scroll-margin-top: calc(var(--header-bottom) + 1rem); }
  /* The information under the stage, which fills the window's width. */
  .post-detail.layout-below { display: block; padding-inline: 0; }
  .layout-below .post-stage, .layout-below .post-info { grid-column: auto; grid-row: auto; }
  /* Pulled up under the header (cancelling the page's padding for it), so the
     black and the glow run to the top edge; the picture keeps to the part
     below the header. */
  .layout-below .post-stage {
    box-sizing: border-box;
    position: relative;
    top: 0;
    margin-block-start: calc(-1 * (var(--header-height) + var(--safe-top)));
    padding-block-start: var(--header-bottom);
    min-height: 100svh;
    border-radius: 0;
  }
  .layout-below .post-stage { --media-max-height: calc(100svh - var(--header-bottom)); }
  .layout-below .post-info {
    box-sizing: border-box;
    width: min(100%, 44rem);
    margin-inline: auto;
    padding-block-start: 1.5rem;
  }
}
@media (max-width: 1024px) {
  .post-info {
    min-height: calc(100svh - 8rem);
    scroll-margin-top: max(calc(var(--safe-top) + 1rem), 14svh);
  }
}
html.reduce-motion .dock-action-enter-active, html.reduce-motion .dock-action-leave-active { transition: none; }
html.reduce-motion .stage-progress::before { width: 100%; animation: stage-progress-pulse 1.4s ease-in-out infinite alternate; }
@keyframes stage-progress-pulse {
  from { opacity: 0.35; transform: none; }
  to { opacity: 1; transform: none; }
}
</style>
