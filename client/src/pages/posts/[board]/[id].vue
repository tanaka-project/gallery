<route>
name: post
meta:
  title: Post
  requiresAuth: false
  flushHeader: true
</route>

<script setup lang="ts">
import { dataSaver, nearby } from '@/modules/browsing'
import { controls } from '@/modules/controls'
import { reduceMotion } from '@/modules/interfaceSettings'
import { BoardHttpError, BoardNetworkError } from 'zen-bridge'
import { computed, inject, nextTick, onBeforeUnmount, provide, ref, shallowRef, watch, watchEffect } from 'vue'
import { useEventListener, useLocalStorage, useResizeObserver } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import PostRelations from '@/components/postRelations.vue'
import { boardRetryDelays, ensureBoard, needsSignInToRead, postLink, resolveBoard } from '@/modules/boards'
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
import { factsMode, hiddenActions, infoColumnWidth, infoSide, originalFirst, relationsMode, stageGlow, tagOrder, tagSearchTools, visibleActions, zoomDial, visibleInfoBlocks, wheelZoom, swipeNavigation } from '@/modules/postViewer'
import PostColumnHandle from '@/components/postColumnHandle.vue'
import { displayTag, parseTagQuery } from '@/modules/searchQuery'
import PostNavigation,{ type ListPosition } from '@/components/postNavigation.vue'
import PostInfoTools from '@/components/postInfoTools.vue'
import PostFavoriteFloat from '@/components/postFavoriteFloat.vue'
import { enqueueFavorite } from '@/modules/outbox'
import { showingPost } from '@/modules/favoriteSearch'
import { syncsFavorites } from '@/modules/boardAccounts'
import { isFavorite } from '@/modules/accountMirror'
import AddToAlbum from '@/components/addToAlbum.vue'
import PostInfoActions from '@/components/postInfoActions.vue'
import PostInfoOrigin from '@/components/postInfoOrigin.vue'
import PostInfoStatus from '@/components/postInfoStatus.vue'
import PostInfoFacts from '@/components/postInfoFacts.vue'
import PostInfoTags from '@/components/postInfoTags.vue'
import { ratingCodeFromPost } from '@/modules/albums'

const route = useRoute()
const router = useRouter()
const mobile = inject(isMobileKey)
const stage = ref<HTMLElement>()
const track = ref<HTMLElement>()
const info = ref<HTMLElement>()
// The actions block lives under v-for, so Vue collects its refs in an array.
const actionBlocks = ref<InstanceType<typeof PostInfoActions>[]>([])
const shortcutAlbum = ref<InstanceType<typeof AddToAlbum>>()
const inDetails = ref(false)
const mediaImage = ref<HTMLImageElement>()
const noteReader = ref<InstanceType<typeof PostNotes>>()
const stageVideo = ref<InstanceType<typeof StageVideo>>()
const mediaMessage = ref<{ $el: HTMLElement }>()
// Active media renders inside the track's v-for, so function refs keep each
// single ref up to date without Vue collecting arrays or clobbering on swap.
function setMediaImage(el: unknown) {
  if (el instanceof HTMLImageElement) mediaImage.value = el
  else if (!mediaImage.value?.isConnected) mediaImage.value = undefined
}
function setStageVideo(el: unknown) {
  if (el) stageVideo.value = el as InstanceType<typeof StageVideo>
  else if (!stageVideo.value?.root?.isConnected) stageVideo.value = undefined
}
function setMediaMessage(el: unknown) {
  if (el) mediaMessage.value = el as { $el: HTMLElement }
  else if (!mediaMessage.value?.$el?.isConnected) mediaMessage.value = undefined
}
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
// Its tags go with a favorite or an album item made here, for favorites search.
watch(post, (shownPost) => { if (shownPost) showingPost(boardKey.value, shownPost) })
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
const avatarCropOpen = ref(false)
const staticImageRe = /\.(jpe?g|png)(?:$|\?)/i
const avatarImageUrl = computed(() => {
  const current = post.value
  if (!current || playableFile(current.files)) return ''
  for (const candidate of [current.files.sample, current.files.full, current.files.preview]) {
    if (candidate && staticImageRe.test(candidate)) return candidate
  }
  return ''
})
const avatarFullUrl = computed(() => {
  const current = post.value
  if (!current || playableFile(current.files)) return ''
  const candidate = current.files.full
  return candidate && staticImageRe.test(candidate) ? candidate : ''
})
const canSetAvatar = computed(() => {
  const current = post.value
  if (!auth.user || !current || current.state === 'deleted' || current.state === 'banned' || !avatarImageUrl.value) return false
  const rating = ratingCodeFromPost(current.rating)
  return rating === 'g' || rating === 's' || rating === 'gs'
})
const avatarInitialCrop = computed(() => {
  const saved = auth.user?.avatar
  const current = post.value
  if (!saved || !current) return null
  if (saved.board !== boardKey.value || saved.postId !== current.id) return null
  return { x: saved.cropX, y: saved.cropY, size: saved.cropSize }
})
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
  return infoSide.value === 'below' ? 'off' : mobile?.value ? 'auto' : 'on'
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
const nativeRequested = ref(false)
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
  if (current < target - 0.01 || (!dataSaver.value && !nativeRequested.value && !originalRequested.value)) return 'native'
  if (target < magnifyScale && current < magnifyScale - 0.01) return 'magnify'
  return 'fit'
})
function step(point?: { x: number; y: number }) {
  const next = nextStep.value
  if (next === 'fit') return zoom.reset(true)
  if (next === 'magnify') return zoom.zoomTo(zoom.nativeScale() ? magnifyScale : 2.5, point)
  nativeRequested.value = true
  const native = zoom.nativeScale() ?? 1
  if (native > 1.01) zoom.zoomTo(native, point)
}

// Zooming in, or asking for full size, swaps the sample for the original once
// it has decoded.
const originalLoading = ref(false)
const wantsOriginal = computed(() => originalRequested.value ||
  (!dataSaver.value && (zoomed.value || nativeRequested.value)))
watch([wantsOriginal, full, preferSample], async ([wanted, original]) => {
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
const originalAtOnce = computed(() => originalFirst.value && !dataSaver.value && !deferOriginal.value && !video.value && Boolean(full.value) && full.value !== image.value && full.value !== originalBroken.value ? full.value : undefined)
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
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => {
    current = false
    clearTimeout(retryTimer)
  })
  const handoff = galleryHandoff.value
  post.value = handoff?.post.id === Number(param) && handoff?.board === boardKey.value ? handoff?.post : undefined
  zoom.reset()
  sharp.value = undefined
  originalLoading.value = false
  nativeRequested.value = false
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
  const hasPreview = Boolean(post.value)
  const loadDetails = () => {
    void loadCommentary(selected, id)
    void loadComments(selected, id)
  }
  if (hasPreview) loadDetails()

  const loadPost = async (attempt: number) => {
    try {
      const result = await selected.post(id)
      if (!current) return
      post.value = result
      if (!hasPreview) loadDetails()
      void recordActivity({ kind: 'post', board: selected.key, postId: id })
    } catch (reason) {
      if (!current || hasPreview) return
      const delay = boardRetryDelays[attempt]
      if (delay !== undefined && reason instanceof BoardNetworkError) {
        retryTimer = setTimeout(() => void loadPost(attempt + 1), delay)
        return
      }
      const status = reason instanceof BoardHttpError ? reason.status : undefined
      errorNetwork.value = reason instanceof BoardNetworkError
      error.value = status === 404
        ? `Post not found on ${boardName.value}.`
        : needsSignInToRead(reason)
          ? `${boardName.value} does not allow reading from this site. Sign in to read it through Tanaka.`
          : `Could not load this post from ${boardName.value}.`
    }
    loading.value = false
  }
  await loadPost(0)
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

// One-finger touch gestures on the stage of an unzoomed post. Horizontal
// swipes between posts are handled natively by the scroll-snap `.stage-track`
// (for both touch and trackpad). This handler owns pull-to-dismiss, plus the
// fallback horizontal swipe when the track is unavailable (reduced motion,
// outside a list, or swiping right on the first post to go back).
interface Swipe {
  x: number
  y: number
  canPull: boolean
  startIndex?: number
  startedAt: number
  /** Started on a control or a video, whose own drags are not ours. */
  onControl: boolean
  mode?: 'pull' | 'other' | 'recover'
  stalled?: { left: number; time: number }
  motion?: { x: number; time: number; velocity: number }
  last: { y: number; time: number }
  speed: number
}
let swipe: Swipe | undefined
let retryFrame = 0
const installed = Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
const stackedPWA = computed(() => installed && (mobile?.value || infoSide.value === 'below'))

// Let native scrolling lead. Recover only if the finger keeps travelling
// while the strip stays near its starting position for multiple frames.
function followStalledSwipe(current: Swipe, dx: number, dy: number, event: TouchEvent) {
  const el = track.value
  const index = current.startIndex
  if (!el || index === undefined || current.onControl || trackLocked.value ||
      current.mode === 'pull' || activeIndex.value !== index) return false
  const origin = slideOffset(index)
  const time = event.timeStamp
  if (current.mode !== 'recover') {
    if (Math.abs(dx) < 24 || Math.abs(dx) < Math.abs(dy) * 1.8 ||
        Math.abs(el.scrollLeft - origin) > 40 || origin - dx < 0 ||
        origin - dx > el.scrollWidth - el.clientWidth) {
      current.stalled = undefined
      return false
    }
    const sample = current.stalled
    if (!sample || Math.abs(el.scrollLeft - sample.left) > 1) {
      current.stalled = { left: el.scrollLeft, time }
      return false
    }
    if (time - sample.time < 32 || Math.abs(origin - dx - el.scrollLeft) < 32) return false
    current.mode = 'recover'
    el.classList.add('is-recovering')
  }
  if (event.cancelable) event.preventDefault()
  const last = current.motion
  const velocity = last && time > last.time ? (last.x - dx) / (time - last.time) : 0
  current.motion = { x: dx, time, velocity }
  el.scrollLeft = origin - dx
  return true
}

function cancelRecovery() {
  if (swipe?.mode !== 'recover') return
  track.value?.classList.remove('is-recovering')
  alignTrack(activeIndex.value)
}

// Installed iOS can return to the original slide immediately. Leave native
// momentum alone and only recover a horizontal swipe that went nowhere.
function retryStalledSwipe(index: number, step: 1 | -1) {
  retryFrame = requestAnimationFrame(() => {
    retryFrame = requestAnimationFrame(() => {
      if (trackLocked.value || glideFrame || pendingTarget !== undefined ||
          activeIndex.value !== index || trackDisplaced() || !canStep(step)) return
      void neighbour(step)
    })
  })
}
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
  cancelAnimationFrame(retryFrame)
  cancelRecovery()
  stopGlide()
  pendingTarget = undefined
  const finger = event.touches[0]
  if (event.touches.length !== 1 || zoomed.value || leaving || !finger) {
    swipe = undefined
    if (!leaving) pull.value = undefined
    return
  }
  const sideBySide = Boolean(!mobile?.value && infoSide.value !== 'below')
  const target = event.target instanceof Element ? event.target : undefined
  swipe = {
    startIndex: stackedPWA.value && hasTrack.value && !trackDisplaced() &&
      target?.closest('.stage-track') ? activeIndex.value : undefined,
    startedAt: event.timeStamp,
    x: finger.clientX,
    y: finger.clientY,
    onControl: Boolean(target?.closest('button, a, input, select, textarea, [role=slider]')),
    canPull: Boolean(controls.value.pull && !video.value && (mediaImage.value || mediaMessage.value) &&
      !trackDisplaced() &&
      !target?.closest('button, a, [role=slider], .stage-video') && (sideBySide || window.scrollY <= 1)),
    last: { y: finger.clientY, time: event.timeStamp },
    speed: 0
  }
}
function moveSwipe(event: TouchEvent) {
  const finger = event.touches[0]
  if (!swipe || !finger) return
  if (event.touches.length > 1 || zoomed.value) {
    cancelRecovery()
    swipe = undefined
    pull.value = undefined
    return
  }
  const dx = finger.clientX - swipe.x
  const dy = finger.clientY - swipe.y
  if (followStalledSwipe(swipe, dx, dy, event)) return
  // Decided after a few pixels; only block native scrolling while undecided
  // when moving clearly downward, or iOS Safari cancels horizontal track
  // swipes on the first touchmove (especially in sticky landscape layout).
  if (!swipe.mode && Math.hypot(dx, dy) >= 6) {
    swipe.mode = swipe.canPull && dy > 0 && dy >= Math.abs(dx) ? 'pull' : 'other'
  }
  if (swipe.mode === 'other' || !swipe.canPull) return
  if (!swipe.mode && (stackedPWA.value || !(dy > 0 && dy > Math.abs(dx)))) return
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
  if (current?.mode === 'recover') {
    const last = current.motion
    const velocity = last && event.timeStamp - last.time < 80 ? last.velocity : 0
    const stride = trackStride()
    const projected = (track.value?.scrollLeft ?? 0) + Math.max(-stride, Math.min(stride, velocity * 160))
    const target = Math.max(0, Math.min(listItems.value.length - 1, Math.round(projected / stride)))
    glideTrack(target)
    track.value?.classList.remove('is-recovering')
    if (target === activeIndex.value) clearInfoFade()
    return
  }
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
  if (Math.abs(x) <= 80 || Math.abs(x) <= y * 1.8 || current.onControl) return
  const step = x < 0 ? 1 : -1
  if (hasTrack.value) {
    if (activeIndex.value === 0 && x > 0 && (track.value?.scrollLeft ?? 0) <= 1) void back()
    else if (current.startIndex !== undefined && current.startIndex === activeIndex.value &&
        (Math.abs(x) >= trackStride() / 2 || Math.abs(x) > (event.timeStamp - current.startedAt) * 0.5)) {
      retryStalledSwipe(current.startIndex, step)
    }
    return
  }
  if (swipeNavigation.value && canStep(step)) void neighbour(step)
  else if (x > 0) void back()
}
function cancelSwipe() {
  cancelRecovery()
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
let stepToken = 0
let cancelWait: (() => void) | undefined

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

// --- Carousel (native scroll-snap track) ------------------------------------
// Every loaded post in the opening gallery sequence gets a lightweight snap
// slot in `.stage-track`, while only the active post and a configurable ghost window
// around the current scroll position render media. Because scrollLeft never
// teleports back to a centre slot, rapid consecutive trackpad or touch swipes
// chain seamlessly across posts, and route/detail updates commit once settled.
const stageWidth = ref(0)
useResizeObserver(stage, () => { stageWidth.value = stage.value?.clientWidth ?? 0 })
const slideGap = 16
const ghostWindow = computed(() => dataSaver.value ? 0 : Number(nearby.value))
const listItems = computed(() => {
  const sequence = gallerySequence.value
  const handoff = galleryHandoff.value
  if (!sequence || !handoff || handoff.returnTo !== sequence.returnTo) return []
  return sequence.posts()
})
const activeIndex = computed(() => listPosition.value?.index ?? -1)
const hasTrack = computed(() =>
  swipeNavigation.value && !reduceMotion() && activeIndex.value >= 0 && listItems.value.length > 1
)
// While zoomed, pulling down, or without a list, lock horizontal scrolling on
// the track without collapsing slides so the active media stays mounted.
const trackLocked = computed(() => !hasTrack.value || zoomed.value || Boolean(pull.value))
// Defer neighbouring ghosts only until the first image on the page finishes
// loading; keep them mounted across swipe commits so Safari's scroll-snap
// track is not churned mid-deceleration.
const trackPrimed = ref(false)
watch(() => Boolean(video.value || mediaFailed.value || !displayedLoading.value), (ready) => {
  if (ready) trackPrimed.value = true
}, { immediate: true })
const ghostsReady = computed(() => !zoomed.value && !reduceMotion() && trackPrimed.value)
const viewIndex = ref(0)

interface Ghost {
  frame?: ReturnType<typeof frame>
  /** The picture to draw; none for a post without one. */
  src?: string
  /** A post with nothing to show at all (a hidden post), drawn as the stage draws it. */
  unavailable?: boolean
}
function ghostOf(item?: { post: Post }): Ghost | undefined {
  if (!item) return undefined
  const files = item.post.files
  const isVideo = Boolean(playableFile(files))
  const src = isVideo ? videoStill(item.post) : stillFile(files)
  return src ? { src, frame: isVideo ? undefined : frame(item.post.dimensions) } : { unavailable: !isVideo }
}

interface TrackSlot {
  key: string
  index: number
  active: boolean
  ghost?: Ghost
}
const trackSlots = computed<TrackSlot[]>(() => {
  if (!hasTrack.value) return [{ key: 'current', index: 0, active: true }]
  const items = listItems.value
  const active = activeIndex.value
  const center = viewIndex.value
  const radius = ghostWindow.value
  const showGhosts = ghostsReady.value
  return items.map((item, index) => {
    if (index === active) return { key: item.key, index, active: true }
    const near = showGhosts && (Math.abs(index - center) <= radius || (radius > 0 && Math.abs(index - active) <= 1))
    return { key: item.key, index, active: false, ghost: near ? ghostOf(item) : undefined }
  })
})

const trackStride = () => (track.value?.getBoundingClientRect().width ?? 0) + slideGap
function slideOffset(index: number) {
  const el = track.value
  if (!el) return 0
  const child = el.children[index] as HTMLElement | undefined
  return child ? child.offsetLeft : index * trackStride()
}
function nearestIndex() {
  const el = track.value
  const stride = trackStride()
  const count = listItems.value.length
  if (!el || stride <= slideGap || count <= 1) return Math.max(0, activeIndex.value)
  return Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / stride)))
}
function trackDisplaced() {
  const el = track.value
  if (!el || !hasTrack.value || activeIndex.value < 0) return false
  return Math.abs(el.scrollLeft - slideOffset(activeIndex.value)) > 2
}
function alignTrack(index: number) {
  const el = track.value
  if (!el || index < 0) return
  stopGlide()
  viewIndex.value = index
  const target = hasTrack.value ? slideOffset(index) : 0
  el.scrollLeft = target
  lastScrollLeft = target
  stage.value?.classList.remove('is-sliding')
  clearInfoFade()
}

let pendingTarget: number | undefined
let lastCommittedIndex = -1
let lastScrollLeft = 0
let lastTrackWidth = 0
let fadingInUntil = 0
let glideFrame = 0
let scrollFrame = 0
let scrollFallbackTimer: ReturnType<typeof setTimeout> | undefined
const supportsScrollEnd = typeof HTMLElement !== 'undefined' && 'onscrollend' in HTMLElement.prototype

// Gently dim the sidebar 1:1 with user trackpad/touch scroll as the active
// post leaves centre (never to blank 0), then ease it back to 1 once the new
// post commits. Keyboard/button glides skip this so rapid stepping stays calm.
const infoDimFloor = 0.38
function updateInfoFade(left: number) {
  if (stackedPWA.value) return
  const panel = info.value
  if (!panel || !hasTrack.value || activeIndex.value < 0) return
  const stride = trackStride()
  if (stride <= slideGap) return
  const distance = Math.abs(left - slideOffset(activeIndex.value))
  if (performance.now() < fadingInUntil && distance <= 24) return
  fadingInUntil = 0
  if (distance <= 1) {
    panel.style.transition = ''
    panel.style.opacity = ''
    return
  }
  const progress = Math.min(1, distance / (stride * 0.5))
  const opacity = 1 - progress * (1 - infoDimFloor)
  panel.style.transition = 'none'
  panel.style.opacity = String(opacity)
}

function revealInfo() {
  const panel = info.value
  if (!panel || !panel.style.opacity) return
  if (reduceMotion()) {
    panel.style.transition = ''
    panel.style.opacity = ''
    return
  }
  fadingInUntil = performance.now() + 240
  panel.style.transition = ''
  void panel.offsetHeight
  panel.style.opacity = ''
}

function clearInfoFade() {
  fadingInUntil = 0
  const panel = info.value
  if (!panel) return
  panel.style.transition = ''
  panel.style.opacity = ''
}

function stopGlide() {
  if (!glideFrame) return
  cancelAnimationFrame(glideFrame)
  glideFrame = 0
  track.value?.classList.remove('is-gliding')
}

function glideTrack(targetIndex: number, duration = 260) {
  const el = track.value
  if (!el) return
  stopGlide()
  pendingTarget = targetIndex
  viewIndex.value = targetIndex
  stage.value?.classList.add('is-sliding')
  el.classList.add('is-gliding')
  const from = el.scrollLeft
  const to = slideOffset(targetIndex)
  const distance = to - from
  if (Math.abs(distance) < 1) {
    el.classList.remove('is-gliding')
    stage.value?.classList.remove('is-sliding')
    pendingTarget = undefined
    void commitIndex(targetIndex)
    return
  }
  const start = performance.now()
  const ease = (t: number) => 1 - (1 - t) ** 3
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration)
    el.scrollLeft = from + distance * ease(t)
    lastScrollLeft = el.scrollLeft
    if (t < 1) {
      glideFrame = requestAnimationFrame(step)
      return
    }
    glideFrame = 0
    el.classList.remove('is-gliding')
    stage.value?.classList.remove('is-sliding')
    pendingTarget = undefined
    void commitIndex(targetIndex)
  }
  glideFrame = requestAnimationFrame(step)
}

function settleTrack() {
  if (swipe?.mode === 'recover') return
  clearTimeout(scrollFallbackTimer)
  const el = track.value
  if (!el || !hasTrack.value || glideFrame) return
  pendingTarget = undefined
  stage.value?.classList.remove('is-sliding')
  const settled = nearestIndex()
  viewIndex.value = settled
  if (settled !== activeIndex.value && settled !== lastCommittedIndex) void commitIndex(settled)
  else if (performance.now() >= fadingInUntil) clearInfoFade()
}

function onTrackScroll() {
  if (!hasTrack.value || glideFrame) return
  if (!scrollFrame) {
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0
      const el = track.value
      if (!el || !hasTrack.value || glideFrame) return
      const left = el.scrollLeft
      const speed = Math.abs(left - lastScrollLeft)
      lastScrollLeft = left
      const displaced = trackDisplaced()
      stage.value?.classList.toggle('is-sliding', displaced)
      updateInfoFade(left)
      const nearest = nearestIndex()
      if (viewIndex.value !== nearest) viewIndex.value = nearest
      if (nearest >= listItems.value.length - 3 && gallerySequence.value?.hasMore()) {
        void gallerySequence.value.more()
      }
      // Commit as soon as the slide visually lands instead of waiting for
      // Safari's long sub-pixel scrollend deceleration tail, while skipping
      // high-speed passes during multi-post flicks.
      if (swipe?.mode !== 'recover' && nearest !== activeIndex.value && nearest !== lastCommittedIndex &&
          speed < 6 && Math.abs(left - slideOffset(nearest)) <= 16) {
        void commitIndex(nearest)
      }
    })
  }
  if (!supportsScrollEnd) {
    clearTimeout(scrollFallbackTimer)
    scrollFallbackTimer = setTimeout(settleTrack, 140)
  }
}

useEventListener(track, 'scroll', onTrackScroll, { passive: true })
if (supportsScrollEnd) useEventListener(track, 'scrollend', settleTrack)
const isSafari = typeof navigator !== 'undefined' && /^((?!chrome|chromium|crios|android|edg).)*safari/i.test(navigator.userAgent)
let wheelAccum = 0
let wheelLocked = false
let wheelLockedAt = 0
let wheelMinAbs = Infinity
let wheelTimer: ReturnType<typeof setTimeout> | undefined

function resetWheelGesture(snapBack = false) {
  clearTimeout(wheelTimer)
  wheelTimer = undefined
  const hadOffset = Math.abs(wheelAccum) > 1
  wheelAccum = 0
  wheelLocked = false
  wheelLockedAt = 0
  wheelMinAbs = Infinity
  if (snapBack && hadOffset && !glideFrame && hasTrack.value && activeIndex.value >= 0) {
    glideTrack(activeIndex.value, 300)
  } else if (!glideFrame) {
    track.value?.classList.remove('is-gliding')
  }
}

// On Safari, WebKit's scroll-snap-type: x mandatory fights trackpad momentum
// (resisting backward swipes and overshooting forward). Drive horizontal
// trackpad swipes directly via wheel -> glideTrack while leaving touch native.
useEventListener(track, 'wheel', (event: WheelEvent) => {
  if (!hasTrack.value || zoomed.value || event.ctrlKey || event.metaKey) return
  if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
  if (!isSafari) {
    if (Math.abs(event.deltaX) > 0) {
      stopGlide()
      pendingTarget = undefined
    }
    return
  }
  event.preventDefault()
  const el = track.value
  if (!el || activeIndex.value < 0) return
  const dx = event.deltaX
  const abs = Math.abs(dx)

  clearTimeout(wheelTimer)
  if (wheelLocked) {
    // Only unlock for a fresh gesture once the glide has settled and momentum
    // has truly decayed to a valley before rising again.
    wheelMinAbs = Math.min(wheelMinAbs, abs)
    const cooled = !glideFrame && performance.now() - wheelLockedAt > 260
    const restarted = cooled && wheelMinAbs <= 4 && abs >= 14
    if (!restarted) {
      wheelTimer = setTimeout(() => resetWheelGesture(false), 180)
      return
    }
    wheelLocked = false
    wheelAccum = 0
    wheelMinAbs = Infinity
  }

  const base = pendingTarget ?? activeIndex.value
  const count = listItems.value.length
  const nextAccum = wheelAccum + dx
  const dir = Math.sign(nextAccum)
  const atEdge = (dir < 0 && base <= 0) || (dir > 0 && base >= count - 1)
  const threshold = Math.min(180, Math.max(120, el.clientWidth * 0.16))

  wheelAccum = atEdge ? Math.max(-48, Math.min(48, wheelAccum + dx * 0.25)) : nextAccum
  if (!glideFrame) {
    el.classList.add('is-gliding')
    const baseOffset = slideOffset(base)
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
    el.scrollLeft = Math.max(0, Math.min(maxScroll, baseOffset + wheelAccum))
    lastScrollLeft = el.scrollLeft
    stage.value?.classList.toggle('is-sliding', Math.abs(wheelAccum) > 2)
    updateInfoFade(el.scrollLeft)
  }

  if (!atEdge && Math.abs(wheelAccum) >= threshold) {
    const target = Math.max(0, Math.min(count - 1, base + dir))
    wheelLocked = true
    wheelLockedAt = performance.now()
    wheelMinAbs = Infinity
    wheelAccum = 0
    if (target >= count - 3 && gallerySequence.value?.hasMore()) {
      void gallerySequence.value.more()
    }
    glideTrack(target, 320)
    wheelTimer = setTimeout(() => resetWheelGesture(false), 180)
    return
  }

  wheelTimer = setTimeout(() => resetWheelGesture(true), 140)
}, { passive: false })
useEventListener(track, 'pointerdown', () => {
  stopGlide()
  pendingTarget = undefined
  resetWheelGesture(false)
}, { passive: true })

// Keep the active slide aligned on mount, external route jumps, or toggling
// the track on/off, without fighting a swipe we just committed in place.
watch([track, activeIndex, hasTrack], ([el, index, enabled]) => {
  if (!el) return
  lastTrackWidth = el.clientWidth
  if (!enabled) {
    stopGlide()
    pendingTarget = undefined
    el.scrollLeft = 0
    lastScrollLeft = 0
    stage.value?.classList.remove('is-sliding')
    clearInfoFade()
    return
  }
  if (index === lastCommittedIndex) {
    lastCommittedIndex = -1
    return
  }
  pendingTarget = undefined
  alignTrack(index)
}, { flush: 'post', immediate: true })

// Re-align only when the track's width actually changes (window resize or column drag).
useResizeObserver(track, () => {
  const width = track.value?.clientWidth ?? 0
  if (!width || width === lastTrackWidth) return
  lastTrackWidth = width
  if (hasTrack.value && activeIndex.value >= 0 && pendingTarget === undefined && !glideFrame) {
    alignTrack(activeIndex.value)
  }
})

// Re-confirm alignment when unlocking after zoom or pull-to-dismiss.
watch(trackLocked, (locked) => {
  if (!locked && hasTrack.value && activeIndex.value >= 0 && pendingTarget === undefined && !glideFrame) {
    alignTrack(activeIndex.value)
  }
}, { flush: 'post' })

onBeforeUnmount(() => {
  cancelWait?.()
  stopGlide()
  cancelAnimationFrame(retryFrame)
  cancelAnimationFrame(scrollFrame)
  clearTimeout(scrollFallbackTimer)
  clearTimeout(wheelTimer)
})

// With the viewer set to the original first, a post stepped to shows its
// sample until the slide is over, then the original takes its place once decoded.
async function releaseOriginal(token: number) {
  await nextTick()
  const source = full.value
  const wasPost = post.value?.id
  if (deferOriginal.value && !dataSaver.value && source && !video.value && source !== image.value) {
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

async function commitIndex(targetIndex: number) {
  const sequence = gallerySequence.value
  const handoff = galleryHandoff.value
  if (!sequence || !handoff || handoff.returnTo !== sequence.returnTo) return
  const target = sequence.posts()[targetIndex]
  if (!target) return
  if (target.post.id === Number(route.params.id) && target.board === boardKey.value) return
  lastCommittedIndex = targetIndex
  const token = ++deferToken
  deferOriginal.value = originalFirst.value && !dataSaver.value
  galleryHandoff.value = {
    ...handoff,
    post: target.post,
    board: target.board,
    tileKey: target.key,
    fromKeyboard: handoff.fromKeyboard || lastInput.value === 'keyboard',
    scrollTop: sequence.scrollTopFor(target.key) ?? handoff.scrollTop
  }
  await router.replace(target.location)
  await nextTick()
  if (!mobile?.value && infoSide.value !== 'below') info.value?.scrollTo({ top: 0 })
  revealInfo()
  void releaseOriginal(token)
}

async function neighbour(step: 1 | -1) {
  const sequence = gallerySequence.value
  const handoff = galleryHandoff.value
  if (!sequence || !handoff || handoff.returnTo !== sequence.returnTo) {
    announce('This post was not opened from a list.')
    return
  }
  if (stepping) {
    if (step > 0) return
    cancelWait?.()
  }
  const id = Number(route.params.id)
  const find = () => {
    const list = sequence.posts()
    return { list, index: list.findIndex((item) => item.post.id === id && item.board === boardKey.value) }
  }
  let { list, index } = find()
  if (index < 0) return announce('This post is no longer in its list.')
  const base = pendingTarget ?? index
  const targetIndex = base + step
  if (targetIndex < 0) return announce('This is the first post')
  if (targetIndex >= list.length && step > 0) {
    const token = ++stepToken
    stepping = true
    let aborted = false
    try {
      if (!sequence.more()) return announce('This is the last post')
      announce('Loading more posts…')
      const before = list.length
      await new Promise<void>((done) => {
        const stop = watch(
          [() => sequence.posts().length, () => sequence.hasMore()],
          ([length, hasMore]) => {
            if (length > before || !hasMore) finish()
          }
        )
        const timer = setTimeout(finish, 15000)
        cancelWait = () => {
          aborted = true
          finish()
        }
        function finish() {
          cancelWait = undefined
          stop()
          clearTimeout(timer)
          done()
        }
      })
      if (aborted || token !== stepToken) return
      ;({ list, index } = find())
      if (!list[targetIndex]) return announce('This is the last post')
      await nextTick()
      if (aborted || token !== stepToken) return
    } finally {
      if (token === stepToken) stepping = false
    }
  }
  if (!list[targetIndex]) return announce(step > 0 ? 'This is the last post' : 'This is the first post')
  if (hasTrack.value && !zoomed.value && track.value) {
    glideTrack(targetIndex)
    return
  }
  await commitIndex(targetIndex)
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
  nativeRequested.value = true
  if (!dataSaver.value) preferSample.value = false
  const native = zoom.nativeScale()
  if (native && native > 1.01) zoom.zoomTo(native)
  else announce(video.value ? 'The video is shown at full size' : 'The image is shown at full size')
}

function toggleOriginal() {
  const files = post.value?.files
  if (!files || video.value) return
  if (!files.full || files.full === image.value) return announce('This post has no separate original file')
  if (displayed.value === files.full) {
    originalRequested.value = false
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
        <div
          ref="track"
          class="stage-track"
          :class="{ 'is-locked': trackLocked }"
        >
          <div
            v-for="slot in trackSlots"
            :key="slot.key"
            class="stage-slide"
          >
            <template v-if="slot.active">
              <LoaderStatus
                v-if="mediaFailed || (!video && !image)"
                :ref="setMediaMessage"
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
                :ref="setStageVideo"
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
                :ref="setMediaImage"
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
            </template>
            <template v-else-if="slot.ghost">
              <img
                v-if="slot.ghost.src"
                class="stage-ghost"
                :src="slot.ghost.src"
                :referrerpolicy="mediaReferrer(slot.ghost.src)"
                :style="slot.ghost.frame"
                alt=""
                aria-hidden="true"
                draggable="false"
                decoding="async"
              >
              <div v-else class="stage-ghost stage-ghost-empty" aria-hidden="true">
                <LoaderStatus v-if="slot.ghost.unavailable" size="3.5rem" message="Media unavailable." class="stage-message" />
              </div>
            </template>
          </div>
        </div>
        <Transition name="progress">
          <div v-if="fetching" class="stage-progress" aria-hidden="true" />
        </Transition>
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
            class="glass glass-rim stage-pill zoom-controls"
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
        :key="`${auth.user.id}:${boardKey}:${post.id}`" :board="boardKey" :post-id="post.id" :rating="post.rating" />
      <AvatarCropDialog
        v-if="auth.user && post"
        :open="avatarCropOpen"
        :board="boardKey"
        :post-id="post.id"
        :image-url="avatarImageUrl"
        :full-url="avatarFullUrl"
        :initial-crop="avatarInitialCrop"
        @close="avatarCropOpen = false"
      />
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
              :overflow-ids="hiddenActions"
              :can-set-avatar="canSetAvatar"
              @share="share"
              @copy-image="copyImage()"
              @copy-link="copyPostLink"
              @set-avatar="avatarCropOpen = true"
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
.stage-track {
  grid-area: 1 / 1;
  justify-self: stretch;
  align-self: stretch;
  display: flex;
  gap: 16px;
  overflow-x: auto;
  overflow-y: hidden;
  overflow-anchor: none;
  scroll-snap-type: x mandatory;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  min-width: 0;
  border-radius: inherit;
}
.stage-track::-webkit-scrollbar { display: none; }
.stage-track.is-recovering,
.stage-track.is-locked {
  overflow-x: hidden;
  scroll-snap-type: none;
}
.stage-track.is-gliding {
  scroll-snap-type: none;
}
.stage-slide {
  flex: 0 0 100%;
  min-width: 100%;
  position: relative;
  display: grid;
  place-items: center;
  scroll-snap-align: start;
}
.stage-slide > img, .stage-slide > .stage-video {
  grid-area: 1 / 1;
  position: relative;
  display: block;
  max-width: 100%;
  max-height: var(--media-max-height);
  object-fit: contain;
}
.post-stage { --media-max-height: calc(100svh - 8rem); }
/* A video fills the stage as far as its shape allows, sized before it loads. */
.stage-slide > .stage-video.is-shaped {
  aspect-ratio: var(--video-ratio);
  width: min(100%, calc(var(--media-max-height) * var(--video-ratio)));
  height: auto;
}
.post-stage { overflow: clip; isolation: isolate; }
.stage-slide > img {
  touch-action: pan-x pan-y;
  transform-origin: 0 0;
  transition: transform var(--dur-glide) var(--ease-out-soft),
    translate var(--dur-glide) var(--ease-out-soft), scale var(--dur-glide) var(--ease-out-soft);
  /*will-change: transform;*/
}
/* Pulling the picture down follows the finger and dims the stage toward the
   page behind it; letting go short of leaving springs both back. */
.post-stage { transition: background-color var(--dur-glide) var(--ease-out-soft); }
.post-stage.is-pulling { background-color: rgb(8 8 8 / calc(1 - 0.75 * var(--pull, 0))); }
.post-stage.is-pulling .stage-slide > img, .post-stage.is-pulling > .post-ambient, .post-stage.is-pulling > .post-grain { transition: none; }
.post-stage.is-pulling > .post-ambient.is-lit { opacity: calc(var(--ambient-opacity) * (1 - var(--pull, 0))); }
.post-stage.is-pulling > .post-grain.is-lit { opacity: calc(0.3 * (1 - var(--pull, 0))); }
.stage-slide > img.is-zoomed { touch-action: none; }
.stage-slide > .stage-ghost { pointer-events: none; user-select: none; transition: none; }
.stage-slide > .stage-ghost-empty { grid-area: 1 / 1; display: grid; place-items: center; }
.post-stage > .stage-message, .stage-slide > .stage-message { grid-area: 1 / 1; transition: translate var(--dur-glide) var(--ease-out-soft), scale var(--dur-glide) var(--ease-out-soft); }
.post-stage.is-pulling .stage-message { transition: none; }
/* The cursor names the next click: full size, zoom in, or fit. */
.stage-slide > img.next-native { cursor: url('../../../assets/gallery/cursor-actual-size.svg') 14 14, zoom-in; }
.stage-slide > img.next-magnify { cursor: zoom-in; }
.stage-slide > img.next-fit { cursor: zoom-out; }
/* The dial's readout stands in for the cursor while it sits on it. */
.stage-slide > img.is-dialing { cursor: none; }
.stage-slide > img.is-dragging { cursor: grabbing; }
@media (pointer: coarse) {
  .stage-slide > img:not(.is-zoomed) { cursor: auto; }
}
.zoom-controls {
  position: absolute;
  z-index: 1;
  top: max(var(--space-3), calc(var(--safe-top) + var(--space-2)));
  right: max(var(--space-3), env(safe-area-inset-right));
}
.zoom-controls.below-find { translate: 0 calc(var(--size-m) + var(--space-3)); }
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
  transition: opacity 200ms var(--ease-out-soft);
}
.info-block { min-width: 0; }
.info-block > h2 { -webkit-user-select: none; user-select: none; }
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
    box-sizing: border-box;
    height: calc(100svh - var(--header-bottom));
    padding-block-end: 1rem;
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--info-width);
    gap: var(--space-4);
    padding-inline: 1rem;
    overflow: clip;
  }
  .post-detail.layout-left { grid-template-columns: var(--info-width) minmax(0, 1fr); }
  /* Placed by hand, so the grip can share their row without moving them. */
  .post-stage { grid-column: 1; grid-row: 1; }
  .post-info { grid-column: 2; grid-row: 1; }
  .layout-left .post-stage { grid-column: 2; }
  .layout-left .post-info { grid-column: 1; }
  /* Avoid position: sticky on the stage: in WebKit, nesting a scroll-snap
     overflow-x track inside a sticky ancestor breaks touch/trackpad snapping
     and lets the track bleed past rounded corners. The viewport-height grid
     keeps the stage fixed while .post-info scrolls its own column. */
  .post-stage {
    position: relative;
    height: 100%;
    min-height: 0;
    border-radius: var(--radius-s);
    clip-path: inset(0 round var(--radius-s));
    overflow: clip;
    isolation: isolate;
  }
  .post-stage { --media-max-height: calc(100svh - var(--header-bottom) - 1rem); }
  .post-info {
    box-sizing: border-box;
    height: 100%;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    scroll-margin-top: 1rem;
  }
  /* The information under the stage, which fills the window's width. */
  .post-detail.layout-below {
    display: block;
    height: auto;
    padding-inline: 0;
    overflow: visible;
  }
  .layout-below .post-stage, .layout-below .post-info { grid-column: auto; grid-row: auto; }
  /* Pulled up under the header (cancelling the page's padding for it), so the
     black and the glow run to the top edge; the picture keeps to the part
     below the header. */
  .layout-below .post-stage {
    box-sizing: border-box;
    position: relative;
    top: 0;
    height: auto;
    margin-block-start: calc(-1 * (var(--header-height) + var(--safe-top)));
    padding-block-start: var(--header-bottom);
    min-height: 100svh;
    border-radius: 0;
    clip-path: none;
  }
  .layout-below .post-stage { --media-max-height: calc(100svh - var(--header-bottom)); }
  .layout-below .post-info {
    box-sizing: border-box;
    width: min(100%, 44rem);
    height: auto;
    overflow: visible;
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
html.reduce-motion .post-info { transition: none; }
html.reduce-motion .dock-action-enter-active, html.reduce-motion .dock-action-leave-active { transition: none; }
html.reduce-motion .stage-progress::before { width: 100%; animation: stage-progress-pulse 1.4s ease-in-out infinite alternate; }
@keyframes stage-progress-pulse {
  from { opacity: 0.35; transform: none; }
  to { opacity: 1; transform: none; }
}
</style>
