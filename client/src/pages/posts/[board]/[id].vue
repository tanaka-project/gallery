<route>
name: post
meta:
  title: Post
  requiresAuth: false
  flushHeader: true
</route>

<script setup lang="ts">
import { BoardHttpError, BoardNetworkError, type PostStatusDetail } from 'zen-bridge'
import { computed, inject, nextTick, onBeforeUnmount, provide, ref, shallowRef, useId, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import PostRelations from '@/components/postRelations.vue'
import { ensureBoard, galleryLink, needsSignInToRead, postLink, resolveBoard, wikiTitle } from '@/modules/boards'
import DText from '@/components/dtext.vue'
import ArtistCommentary from '@/components/artistCommentary.vue'
import PostCommentList from '@/components/postCommentList.vue'
import { parseDText } from '@/modules/dtext'
import { loadCommentary } from '@/modules/artistCommentary'
import { commentsVersion, knownComments, loadComments, visibleCount } from '@/modules/postComments'
import type { PostComments } from '@/modules/safebooru'
import type { Post } from '@/modules/safebooru'
import { recordActivity } from '@/modules/activity'
import { mediaReferrer } from '@/modules/preferences'
import { ambientGlow, whenIdle } from '@/modules/ambient'
import { usePinchZoom } from '@/modules/pinchZoom'
import { dialLayout, readoutOf } from '@/components/zoomDial.vue'
import { activePostTransition, galleryHandoff, gallerySequence, returnToGallery } from '@/modules/galleryNavigation'
import { announce, ariaKeys, lastInput, titled, useShortcuts } from '@/modules/shortcuts'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumsApi } from '@/modules/albums'
import { displayTag } from '@/modules/searchQuery'
import { tagCategories } from '@/modules/tagCategories'
import { isMobileKey } from '@/types/symbols'
import moreIcon from '@/assets/search/more.svg'
import zoomIcon from '@/assets/gallery/zoom.svg'
import zoomOutIcon from '@/assets/gallery/zoom-out.svg'
import actualSizeIcon from '@/assets/gallery/actual-size.svg'
import downloadIcon from '@/assets/gallery/download.svg'
import shareIcon from '@/assets/gallery/share.svg'
import albumIcon from '@/assets/gallery/album.svg'
import boardIcon from '@/assets/gallery/board.svg'
import { ageOf } from '@/modules/age'
import heartIcon from '@/assets/favorite-heart.svg'
import compactHeart from '@/assets/gallery/favorite-compact.svg'
import TagWiki from '@/components/tagWiki.vue'
import { tagCategoryKey } from '@/modules/tagCategories'
import { openWikiKey } from '@/types/symbols'
import TagGlyph from '@/components/tagGlyph.vue'
import { useTagSearchLinks } from '@/modules/tagSearchLinks'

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
const signIn = computed(() => ({ name: 'signin', query: { redirect: route.fullPath } }))
const auth = useAuthStore()
const boardKey = computed(() => String(route.params.board ?? ''))
const board = computed(() => {
  const found = resolveBoard(boardKey.value)
  return found && !found.aggregate ? found : undefined
})
const tagSearch = useTagSearchLinks(boardKey)
const tagWiki = ref<InstanceType<typeof TagWiki>>()
// Wiki links in the commentary, comments and status reason open the same card as a tag's "?".
function openWiki(title: string, from: HTMLElement) {
  const tag = wikiTitle(title)
  void tagWiki.value?.show(tag, tagCategoryKey(tag), from)
}
provide(openWikiKey, openWiki)

function searchLabel(tag: string, excluded: boolean) {
  const state = tagSearch.state(tag)
  if (excluded) return state === -1 ? 'Stop excluding from search' : 'Exclude from search'
  return state === 1 ? 'Remove from search' : 'Add to search'
}

const boardName = computed(() => board.value?.label ?? boardKey.value.replaceAll('~', '/'))
const post = ref<Post>()
const relationsEmpty = ref(false)
const loading = ref(false)
const error = ref('')
// Set when the load failed on the network: the failed loader replaces the Oops tag.
const errorNetwork = ref(false)
const retry = ref(0)
const mediaFailed = ref(false)

const full = computed(() => post.value?.files.full)
const ambient = ref('')
watch(() => post.value?.files.preview, (src, _, onCleanup) => {
  ambient.value = ''
  if (!src) return
  let current = true
  onCleanup(() => { current = false })
  whenIdle(() => {
    if (!current) return
    ambientGlow(src).then((glow) => { if (current) ambient.value = glow }, () => {
      // No CORS on this board's CDN: the stage stays plain.
    })
  })
}, { immediate: true })
const video = computed(() => /\.(mp4|webm)(?:[?#]|$)/i.test(full.value ?? ''))
const image = computed(() => {
  const files = post.value?.files
  if (!files) return undefined
  return files.sample || (video.value ? undefined : files.full) || files.preview
})
const favoriteControl = ref<{ set: (wanted: boolean) => Promise<void> }>()
const albumControl = ref<{ openPicker: () => Promise<void>; addToIndex: (number: number) => Promise<void> }>()
// v shows the sample again over a loaded original, until pressed again.
const preferSample = ref(false)
const zoom = usePinchZoom(stage, mediaImage, () => post.value?.dimensions.width)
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
  if (event.pointerType !== 'mouse') return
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
function imageClick(event: MouseEvent) {
  const wasDrag = dragging.value
  dragging.value = false
  if (event.button !== 0 || press?.type !== 'mouse' || wasDrag) return
  step({ x: event.clientX, y: event.clientY })
}
function imageDoubleClick(event: MouseEvent) {
  if (press?.type === 'mouse') return
  step({ x: event.clientX, y: event.clientY })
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
const dialReadout = computed(() => readoutOf(zoom.scale.value, dial.value?.native))
// The cursor hides at once under the readout but comes back only once the
// dial's leaving (about 560ms, see .dial-anchor-leave-active) is three
// quarters done, so it does not pop up over a dial still on screen.
const cursorHidden = ref(false)
let cursorTimer: ReturnType<typeof setTimeout> | undefined
watch(() => dialVisible.value && Boolean(dial.value?.onPointer), (hide) => {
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
  if (!point || video.value) return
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
const stepAction = computed(() => ({
  native: { label: 'Show at full size', icon: actualSizeIcon },
  magnify: { label: 'Zoom in', icon: zoomIcon },
  fit: { label: 'Fit image', icon: zoomOutIcon }
})[nextStep.value])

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
const displayed = computed(() => preferSample.value ? image.value : sharp.value ?? image.value)
const loadedSrc = ref<string>()
function imageLoaded(event: Event) {
  loadedSrc.value = (event.currentTarget as HTMLImageElement).getAttribute('src') ?? undefined
}
const displayedLoading = computed(() => Boolean(displayed.value) && loadedSrc.value !== displayed.value)
const fetching = computed(() => Boolean(post.value && !video.value && !mediaFailed.value && (displayedLoading.value || originalLoading.value)))
const quality = computed(() => {
  const files = post.value?.files
  if (!files || video.value || !displayed.value || mediaFailed.value) return
  if (originalLoading.value) return { state: 'loading', label: 'Loading original' }
  if (displayedLoading.value) return { state: 'loading', label: 'Loading' }
  if (displayed.value === files.full) return { state: 'original', label: 'Original' }
  const { sampleWidth, sampleHeight } = post.value!.dimensions
  if (displayed.value === files.sample) {
    return { state: 'sample', label: sampleWidth && sampleHeight ? `Sample ${sampleWidth} × ${sampleHeight}` : 'Sample' }
  }
  return { state: 'sample', label: 'Preview' }
})
// The label switches between the sample and the original, as the v key does,
// once the post has an original file of its own.
const qualityToggle = computed(() => {
  const files = post.value?.files
  return Boolean(quality.value && quality.value.state !== 'loading' && files?.full && files.full !== image.value)
})

// The resolution button zooms the stage. Scroll to it only when the picture
// is out of view: on desktop the stage is sticky and always in view, and
// scrolling it into view would push the information column up.
function zoomFromInfo() {
  const rect = mediaImage.value?.getBoundingClientRect()
  if (rect && (rect.top < 0 || rect.bottom > window.innerHeight)) stage.value?.scrollIntoView({ block: 'start' })
  step()
}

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
  return groups.filter((group) => group.tags.length)
})

const age = computed(() => ageOf(post.value?.createdAt))
// Why a deleted or removed post is gone, from the board. The board may send the
// reason with the post or only on request, which can cost a request.
const statusDetail = ref<PostStatusDetail>()
const statusCard = computed(() => {
  const name = boardName.value
  switch (post.value?.state) {
    case 'deleted': return { title: 'Deleted', fallback: `This post was deleted from ${name}. The board gave no reason.` }
    case 'banned': return { title: 'Removed', fallback: `This post was taken down from ${name}, for example at an artist's request. The board gave no reason.` }
    case 'hidden': return { title: 'Hidden', fallback: `${name} does not show this post to you.` }
    default: return undefined
  }
})
const statusBlocks = computed(() => {
  const reason = statusDetail.value?.reason?.trim()
  return reason && board.value ? parseDText(reason, board.value.base, board.value.family) : []
})
const statusAge = computed(() => ageOf(statusDetail.value?.createdAt))
const statusAgeLabel = computed(() => statusDetail.value?.createdAt ? new Date(statusDetail.value.createdAt).toLocaleString() : undefined)
watch(post, async (value) => {
  statusDetail.value = value?.statusDetail
  if (!value || !board.value || value.statusDetail || (value.state !== 'deleted' && value.state !== 'banned')) return
  const detail = await board.value.statusDetail(value).catch(() => undefined)
  if (post.value === value) statusDetail.value = detail
}, { immediate: true })
const factsOpen = ref(false)
const factsId = useId()
const ratingName = computed(() => post.value?.rating ? post.value.rating[0].toUpperCase() + post.value.rating.slice(1) : '')
// The comments were asked for beside the post; a count that arrives later still shows.
const comments = shallowRef<PostComments>()
watch(() => [board.value, post.value?.id, commentsVersion.value] as const, ([selected, id], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  if (!selected || id === undefined) {
    comments.value = undefined
    return
  }
  const known = knownComments(selected, id)
  comments.value = known.value
  if (!known.known) void loadComments(selected, id).then((value) => { if (current) comments.value = value })
}, { immediate: true })
const commentCount = computed(() => visibleCount(comments.value))
const commentCountText = computed(() => comments.value?.capped ? `${commentCount.value}+` : String(commentCount.value))
const factsLabel = computed(() => {
  const value = post.value
  const parts = [
    Number.isFinite(value?.votes.score) ? `Score ${value?.votes.score}` : '',
    commentCount.value ? `${commentCountText.value} ${commentCount.value === 1 ? 'comment' : 'comments'}` : '',
    value?.rating ? `${value.rating} rating` : ''
  ].filter(Boolean)
  return `${parts.join(', ') || 'Details'}. ${factsOpen.value ? 'Hide details' : 'Show details'}`
})
const createdLabel = computed(() => post.value?.createdAt ? new Date(post.value.createdAt).toLocaleString() : undefined)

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

function back() {
  void returnToGallery(router, route)
}

function keyboard(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented ||
      (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, dialog, .chrome-wrapper'))) return
  if (zoomed.value) zoom.reset(true)
  else if (mobile?.value && inDetails.value) stage.value?.scrollIntoView({ behavior: 'smooth' })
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
  mode?: 'pull' | 'other'
  last: { y: number; time: number }
  speed: number
}
let swipe: Swipe | undefined
const pull = ref<{ x: number; y: number; progress: number }>()
const pullStyle = computed(() => {
  const value = pull.value
  const element = mediaImage.value
  if (!value || !element) return undefined
  // The image scales from its top-left corner (see pinchZoom.ts); the
  // translate keeps it shrinking about its centre.
  const scale = 1 - value.progress * 0.4
  const x = value.x + (1 - scale) * element.offsetWidth / 2
  const y = value.y + (1 - scale) * element.offsetHeight / 2
  return { translate: `${x}px ${y}px`, scale: String(scale) }
})
let leaving = false
let leaveTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(leaveTimer))

function startSwipe(event: TouchEvent) {
  const finger = event.touches[0]
  if (event.touches.length !== 1 || zoomed.value || leaving || !finger) {
    swipe = undefined
    if (!leaving) pull.value = undefined
    return
  }
  const sticky = Boolean(stage.value && getComputedStyle(stage.value).position === 'sticky')
  const target = event.target instanceof Element ? event.target : undefined
  swipe = {
    x: finger.clientX,
    y: finger.clientY,
    canPull: Boolean(image.value && !video.value && !mediaFailed.value && mediaImage.value &&
      !target?.closest('button, a, video') && (sticky || window.scrollY <= 1)),
    last: { y: finger.clientY, time: event.timeStamp },
    speed: 0
  }
}
function moveSwipe(event: TouchEvent) {
  const finger = event.touches[0]
  if (!swipe || !finger) return
  if (event.touches.length > 1 || zoomed.value) {
    swipe = undefined
    pull.value = undefined
    return
  }
  const dx = finger.clientX - swipe.x
  const dy = finger.clientY - swipe.y
  // Decided after a few pixels; until then a pull keeps the page from
  // starting a scroll or its overscroll bounce.
  if (!swipe.mode && Math.hypot(dx, dy) >= 6) swipe.mode = swipe.canPull && dy > 0 && dy >= Math.abs(dx) ? 'pull' : 'other'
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
  if (x > 80 && x > y * 1.8) void back()
}
function cancelSwipe() {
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
async function neighbour(step: 1 | -1) {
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
  if (!list[index + step] && step > 0) {
    if (!sequence.more()) return announce('This is the last post')
    stepping = true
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
    stepping = false
    ;({ list, index } = find())
  }
  const target = list[index + step]
  if (!target) return announce(step > 0 ? 'This is the last post' : 'This is the first post')
  galleryHandoff.value = {
    ...handoff,
    post: target.post,
    board: target.board,
    tileKey: target.key,
    fromKeyboard: handoff.fromKeyboard || lastInput.value === 'keyboard',
    scrollTop: sequence.scrollTopFor(target.key) ?? handoff.scrollTop
  }
  await router.replace(target.location)
  announce(`Post #${target.post.id}, ${index + step + 1} of ${list.length}`)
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
  if (video.value || !image.value) return
  if (zoomed.value) return zoom.reset(true)
  originalRequested.value = true
  preferSample.value = false
  const native = zoom.nativeScale()
  if (native && native > 1.01) zoom.zoomTo(native)
  else announce('The image is shown at full size')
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
  if (video.value || !image.value) return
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
async function copyImage(event: KeyboardEvent) {
  if (window.getSelection()?.toString()) return false
  const src = displayed.value
  const link = postUrl()
  const copyLink = async (note: string) => {
    try {
      await navigator.clipboard.writeText(link)
      announce(note)
    } catch {
      announce('Could not copy.')
    }
  }
  if (video.value || !src || mediaFailed.value) return copyLink('Link copied')
  if (!ambient.value || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    return copyLink(`${boardName.value} does not allow copying its images here. Link copied instead.`)
  }
  void event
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
    announce('Image copied')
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
  'post-previous': (event) => { if (event.target instanceof HTMLVideoElement) return false; if (zoomed.value && event.key === 'ArrowLeft') pan(event); else void neighbour(-1) },
  'post-next': (event) => { if (event.target instanceof HTMLVideoElement) return false; if (zoomed.value && event.key === 'ArrowRight') pan(event); else void neighbour(1) },
  'post-pan': (event) => {
    if (!zoomed.value || event.target instanceof HTMLVideoElement) return false
    pan(event)
  },
  'post-favorite': { when: ready, run: () => { if (!signInFirst()) void favoriteControl.value?.set(true) } },
  'post-unfavorite': { when: ready, run: () => { if (!signInFirst()) void favoriteControl.value?.set(false) } },
  'post-album': { when: ready, run: () => { if (!signInFirst()) void albumControl.value?.openPicker() } },
  'post-album-index': { when: ready, run: (_, digit) => { if (digit && !signInFirst()) void albumControl.value?.addToIndex(digit) } },
  'post-album-remove': { when: ready, run: removeFromAlbum },
  'post-native': { when: ready, run: toggleNative },
  'post-original': { when: ready, run: toggleOriginal },
  'post-zoom-in': { when: ready, run: () => zoomStep(1.5) },
  'post-zoom-out': { when: ready, run: () => zoomStep(1 / 1.5) },
  'post-fit': { when: ready, run: () => zoom.reset(true) },
  'post-info': { when: ready, run: focusInfo },
  'post-tags': { when: ready, run: focusTags },
  'post-link': { when: ready, run: share },
  'post-copy': { when: ready, run: copyImage },
  'post-source': { when: ready, run: () => openExternal(source.value?.href, 'This post has no source link') },
  'post-board': { when: ready, run: () => openExternal(post.value && board.value?.postUrl(post.value.id), `This post cannot be opened on ${boardName.value}`) }
})
</script>

<template>
  <article class="post-detail" :class="{ 'is-detail': inDetails }">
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
        <div class="post-ambient" :class="{ 'is-lit': ambient && !mediaFailed }" :style="ambient ? { background: ambient } : undefined" aria-hidden="true" />
        <div class="post-grain" :class="{ 'is-lit': ambient && !mediaFailed }" aria-hidden="true" />
        <Transition name="progress">
          <div v-if="fetching" class="stage-progress" aria-hidden="true" />
        </Transition>
        <LoaderStatus
          v-if="mediaFailed || (!video && !image)"
          class="stage-message"
          failed
          size="3.5rem"
          message="Media unavailable."
        />
        <video v-else-if="video" :src="full" :referrerpolicy="mediaReferrer(full)" :poster="post.files.preview" :style="{ viewTransitionName: transitionName }" controls playsinline preload="metadata" @error="mediaFailed = true" />
        <img
          v-else
          ref="mediaImage"
          :src="displayed"
          :referrerpolicy="mediaReferrer(displayed)"
          :alt="`${boardName} post #${post.id}`"
          :style="{ viewTransitionName: transitionName, ...zoom.style.value, ...pullStyle }"
          :class="[`next-${nextStep}`, { 'is-zoomed': zoomed, 'is-dragging': dragging, 'is-dialing': cursorHidden }]"
          draggable="false"
          @load="imageLoaded"
          @error="mediaFailed = true"
          @pointerdown="imagePointerDown"
          @pointermove="imagePointerMove"
          @click="imageClick"
          @dblclick="imageDoubleClick"
        >
        <Transition name="dial">
          <div
            v-if="dial && dialVisible"
            class="zoom-dial-shade"
            :style="{ left: `${dial.x}px`, top: `${dial.y - dialLayout.hub}px`, '--dial-radius': `${dialLayout.radius}px` }"
            aria-hidden="true"
          />
        </Transition>
        <Transition name="dial-anchor">
          <div v-if="dial && dialVisible" class="zoom-dial-anchor" :style="{ left: `${dial.x}px`, top: `${dial.y}px` }">
            <ZoomDial :scale="zoom.scale.value" :native="dial.native" :max="dial.max" :from="dial.from" />
          </div>
        </Transition>
        <Transition name="dial-readout">
          <output
            v-if="dial && dialVisible"
            class="glass zoom-dial-readout"
            :class="{ 'is-native': dialReadout.native }"
            :style="{ left: `${dial.x}px`, top: `${dial.y}px` }"
            aria-hidden="true"
          >{{ dialReadout.text }}</output>
        </Transition>
        <Transition name="fit">
          <button
            v-if="image && !video && zoomed"
            v-show="fitVisible"
            class="button glass button-icon button-small zoom-reset"
            type="button"
            aria-label="Fit image"
            :title="titled('Fit image', 'post-fit')"
            :aria-keyshortcuts="ariaKeys('post-fit')"
            @click="zoom.reset(true)"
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
        <button v-if="mobile && !inDetails && !zoomed" class="button glass button-icon detail-more" type="button" aria-label="Post information" @click="showInfo">
          <img :src="moreIcon" alt="">
        </button>
      </Transition>
      <section ref="info" class="post-info" aria-label="Post information" tabindex="-1">
        <h1 class="visually-hidden">Post #{{ post.id }}</h1>
        <div class="post-tools">
          <div class="post-size">
            <button v-if="image && !video" type="button" :aria-label="`${stepAction.label}, ${post.dimensions.width} × ${post.dimensions.height}`" :title="stepAction.label" @click="zoomFromInfo">
              <img :src="stepAction.icon" alt=""> {{ post.dimensions.width }} × {{ post.dimensions.height }}
            </button>
            <span v-else>{{ post.dimensions.width }} × {{ post.dimensions.height }}</span>
            <component
              :is="qualityToggle ? 'button' : 'p'"
              v-if="quality"
              class="post-quality"
              :class="`is-${quality.state}`"
              :type="qualityToggle ? 'button' : undefined"
              :role="qualityToggle ? undefined : 'status'"
              :aria-label="qualityToggle ? `${quality.label}. ${quality.state === 'original' ? 'Show the sample' : 'Show the original'}` : undefined"
              :title="qualityToggle ? (quality.state === 'original' ? 'Show the sample' : 'Show the original') : undefined"
              @click="qualityToggle && toggleOriginal()"
            >
              <Loader v-if="quality.state === 'loading'" size="0.95rem" />
              <span v-else class="quality-mark" aria-hidden="true" />
              {{ quality.label }}
            </component>
          </div>
          <a v-if="full" :href="full" target="_blank" rel="noopener noreferrer">Original file <img :src="downloadIcon" alt=""></a>
        </div>

        <div class="post-actions" data-spotlight>
          <button type="button" class="tile-action" :title="titled('Share', 'post-link')" :aria-keyshortcuts="ariaKeys('post-link')" @click="share"><img :src="shareIcon" alt=""> Share</button>
          <AddToAlbum
            v-if="auth.user"
            ref="albumControl"
            :key="`${auth.user.id}:${boardKey}:${post.id}`"
            :board="boardKey"
            :post-id="post.id"
            visual
          />
          <RouterLink v-else :to="signIn" class="tile-action"><img :src="albumIcon" alt=""> Add to Album</RouterLink>
          <div ref="favoriteDock" class="favorite-dock" :class="{ 'favorite-compact': compactFavorite, 'favorite-hidden': compactFavorite && zoomed }">
            <ProfileFavorite
              v-if="auth.user"
              ref="favoriteControl"
              :key="`favorite:${auth.user.id}:${boardKey}:${post.id}`"
              :board="boardKey"
              :post-id="post.id"
              :compact="compactFavorite"
              :synced="Boolean(board?.account?.syncFavorites)"
              :board-name="boardName"
            />
            <RouterLink v-else :to="signIn" :class="compactFavorite ? 'button glass button-icon' : 'tile-action'" aria-label="Sign in to favorite">
              <img :src="compactFavorite ? compactHeart : heartIcon" alt=""><span v-show="!compactFavorite">Favorite</span>
            </RouterLink>
          </div>
        </div>
        <p v-if="shareResult" class="share-result" role="status">{{ shareResult }}</p>

        <h2 class="grad-type">Information</h2>
        <ArtistCommentary v-if="board" :board="board" :post-id="post.id" />
        <div class="post-origin">
          <a class="origin-board" :href="board?.postUrl(post.id)" target="_blank" rel="noopener noreferrer" :title="`Open on ${boardName}`">
            <img :src="boardIcon" alt=""><span class="origin-name">{{ boardName }}</span><span class="origin-id">#{{ post.id }}</span>
          </a>
          <time v-if="age" class="origin-age" :datetime="post.createdAt" :title="createdLabel">{{ age }}</time>
        </div>

        <aside v-if="statusCard" class="status-card" :class="`is-${post.state}`" role="status">
          <header>
            <strong>{{ statusCard.title }}</strong>
            <time v-if="statusAge" :datetime="statusDetail?.createdAt" :title="statusAgeLabel">{{ statusAge }}</time>
          </header>
          <DText
            v-if="statusBlocks.length"
            class="status-reason"
            :blocks="statusBlocks"
            :board="boardKey"
            :board-base="board?.base"
            :wiki-href="(title) => board?.wikiUrl(wikiTitle(title)) ?? '#'"
            @wiki="openWiki"
          />
          <p v-else>{{ statusCard.fallback }}</p>
        </aside>

        <div class="post-facts">
          <button
            class="button glass button-small facts-pill"
            type="button"
            :aria-expanded="factsOpen"
            :aria-controls="factsId"
            :aria-label="factsLabel"
            :title="factsOpen ? 'Hide details' : 'Show details'"
            @click="factsOpen = !factsOpen"
          >
            <span v-if="Number.isFinite(post.votes.score)" class="fact fact-score">
              <span class="mark mark-score" aria-hidden="true" /><span>{{ post.votes.score }}</span>
            </span>
            <span v-if="commentCount" class="fact fact-comments">
              <span class="mark mark-comment" aria-hidden="true" /><span>{{ commentCountText }}</span>
            </span>
            <span v-if="post.rating" class="fact fact-rating" :class="`rating-${post.rating}`">
              <Icon :name="`rating-${post.rating}`" size="1.65rem" thickness="1.6" />
            </span>
            <svg class="facts-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          <a v-if="source" class="facts-source" :href="source.href" target="_blank" rel="noopener noreferrer" :title="source.href">
            <span class="facts-source-text"><bdi>{{ source.hostname.replace(/^www\./, '') }}</bdi></span><span class="mark mark-source" role="img" aria-label="Source" />
          </a>
        </div>
        <div :id="factsId" class="facts-detail" :class="{ 'is-open': factsOpen }" :inert="!factsOpen">
          <div class="facts-clip">
          <div class="facts-card">
          <dl class="facts-list">
            <div v-if="post.rating" class="facts-row">
              <dt>Rating</dt>
              <dd :class="`rating-${post.rating}`"><Icon :name="`rating-${post.rating}`" size="1.45rem" thickness="1.6" />{{ ratingName }}</dd>
            </div>
            <div v-if="Number.isFinite(post.votes.up) && Number.isFinite(post.votes.down)" class="facts-row">
              <dt>Votes</dt>
              <dd>
                <span class="fact-up" title="Upvotes"><span class="mark mark-score" aria-hidden="true" />{{ post.votes.up }}</span>
                <span class="fact-down" title="Downvotes"><span class="mark mark-score is-down" aria-hidden="true" />{{ Math.abs(post.votes.down) }}</span>
              </dd>
            </div>
          </dl>
          <PostCommentList v-if="board && comments" :board="board" :post-id="post.id" :comments="comments" />
          </div>
          </div>
        </div>

        <template v-if="post.parent !== undefined || post.hasChildren">
          <h2 v-show="!relationsEmpty" class="grad-type">Related posts</h2>
          <PostRelations v-show="!relationsEmpty" :post="post" :board-key="boardKey" :board="board" @empty="relationsEmpty = $event" />
        </template>

        <h2 v-if="tagGroups.length" class="grad-type">Tags</h2>
        <section v-for="group in tagGroups" :key="group.key" class="tag-group" :aria-labelledby="`tags-${group.key}`">
          <h3 :id="`tags-${group.key}`" class="tag-category-title">{{ group.label }}</h3>
          <ul class="post-tags">
            <li v-for="tag in group.tags" :key="tag" :class="`tag-${group.key}`">
              <button
                class="tag-tool tag-wiki-open"
                type="button"
                :aria-label="`${group.key === 'artist' ? 'Artist info' : 'Wiki'}: ${displayTag(tag)}`"
                :title="group.key === 'artist' ? 'Artist info' : 'Wiki'"
                aria-haspopup="dialog"
                @click="tagWiki?.show(tag, group.key, $event.currentTarget as HTMLElement)"
              ><TagGlyph :name="group.key === 'artist' ? 'info' : 'wiki'" /></button>
              <RouterLink class="tag-name" :to="galleryLink(boardKey, { tags: tag })">{{ displayTag(tag) }}</RouterLink>
              <span class="tag-tools">
                <RouterLink
                  class="tag-tool"
                  :class="{ 'is-on': tagSearch.state(tag) === 1 }"
                  :to="tagSearch.link(tag, false)"
                  :aria-label="`${searchLabel(tag, false)}: ${displayTag(tag)}`"
                  :title="searchLabel(tag, false)"
                ><TagGlyph name="add" /></RouterLink>
                <RouterLink
                  class="tag-tool"
                  :class="{ 'is-on': tagSearch.state(tag) === -1 }"
                  :to="tagSearch.link(tag, true)"
                  :aria-label="`${searchLabel(tag, true)}: ${displayTag(tag)}`"
                  :title="searchLabel(tag, true)"
                ><TagGlyph name="exclude" /></RouterLink>
              </span>
            </li>
          </ul>
        </section>
      </section>
      <TagWiki ref="tagWiki" :board="board" :board-key="boardKey" />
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
.post-ambient {
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
  transition: opacity 500ms var(--gallery-ease);
}
.post-ambient.is-lit { opacity: 0.55; }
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
  transition: opacity 500ms var(--gallery-ease);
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
  animation: stage-progress 1.15s var(--gallery-ease) infinite;
}
@keyframes stage-progress {
  from { transform: translateX(-100%); }
  to { transform: translateX(230%); }
}
.progress-enter-active { transition: opacity 200ms 160ms; }
.progress-leave-active { transition: opacity 260ms var(--gallery-ease); }
.progress-enter-from, .progress-leave-to { opacity: 0; }
.post-stage > img, .post-stage > video {
  position: relative;
  display: block;
  max-width: 100%;
  max-height: calc(100svh - 8rem);
  object-fit: contain;
}
.post-stage { overflow: hidden; }
.post-stage > img {
  touch-action: pan-y;
  transform-origin: 0 0;
  transition: transform 260ms cubic-bezier(0.2, 0.75, 0.22, 1),
    translate 320ms cubic-bezier(0.2, 0.75, 0.22, 1), scale 320ms cubic-bezier(0.2, 0.75, 0.22, 1);
  /*will-change: transform;*/
}
/* Pulling the picture down follows the finger and dims the stage toward the
   page behind it; letting go short of leaving springs both back. */
.post-stage { transition: background-color 320ms var(--gallery-ease); }
.post-stage.is-pulling { background-color: rgb(8 8 8 / calc(1 - 0.75 * var(--pull, 0))); }
.post-stage.is-pulling > img, .post-stage.is-pulling > .post-ambient, .post-stage.is-pulling > .post-grain { transition: none; }
.post-stage.is-pulling > .post-ambient.is-lit { opacity: calc(0.55 * (1 - var(--pull, 0))); }
.post-stage.is-pulling > .post-grain.is-lit { opacity: calc(0.3 * (1 - var(--pull, 0))); }
.post-stage > img.is-zoomed { touch-action: none; }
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
.zoom-reset {
  position: absolute;
  z-index: 1;
  top: max(0.75rem, calc(var(--safe-top) + 0.5rem));
  right: max(0.75rem, env(safe-area-inset-right));
}
.zoom-reset img { width: 1.1rem; height: 1.1rem; }
/* The dial's shade is a sibling of the image, not part of the dial: blend
   modes only mix within the nearest stacking context, and the dial's anchor
   makes its own (translate, and scale and opacity while it fades). Here the
   shade multiplies the picture darker, keeping its texture and hue, and the
   lit strokes screen onto it like light. The shade is a soft band along the
   arc only: a ring around the arc's centre, strongest on the arc and cut off
   there, so nothing inside the arc's circle darkens, fading outward past the
   labels; a conic mask trims it to the dial's ±52° window and fades it toward
   its ends. The glass readout needs none. */
.zoom-dial-shade {
  --_shade: var(--compl-background);
  position: absolute;
  z-index: 2;
  width: calc(var(--dial-radius) * 2 + 170px);
  aspect-ratio: 1;
  translate: -50% -50%;
  background: radial-gradient(circle closest-side,
    transparent calc(var(--dial-radius) - 0.5px),
    hsl(var(--_shade) / 78%) var(--dial-radius),
    hsl(var(--_shade) / 64%) calc(var(--dial-radius) + 14px),
    hsl(var(--_shade) / 40%) calc(var(--dial-radius) + 34px),
    hsl(var(--_shade) / 17%) calc(var(--dial-radius) + 56px),
    hsl(var(--_shade) / 5%) calc(var(--dial-radius) + 72px),
    transparent calc(var(--dial-radius) + 82px));
  -webkit-mask: conic-gradient(from 116deg, transparent, #000 30deg, #000 98deg, transparent 128deg);
  mask: conic-gradient(from 116deg, transparent, #000 30deg, #000 98deg, transparent 128deg);
  mix-blend-mode: multiply;
  pointer-events: none;
}
.zoom-dial-anchor {
  position: absolute;
  z-index: 2;
  translate: -50% 0;
  mix-blend-mode: screen;
  pointer-events: none;
}
/* The readout is ordinary glass over the picture, outside the HUD's blend. */
.zoom-dial-readout {
  position: absolute;
  z-index: 2;
  translate: -50% -50%;
  min-width: 3.1rem;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  background: var(--_fill);
  box-shadow: inset 0 1px 0 var(--_hi), inset 0 0 0 1px var(--_rim);
  font-size: 0.9rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  font-variant-numeric: tabular-nums;
  text-align: center;
  pointer-events: none;
}
.zoom-dial-readout.is-native { color: hsl(48deg 100% 88%); }
.dial-readout-enter-active { transition: opacity 160ms var(--gallery-ease), scale 220ms var(--gallery-ease); }
.dial-readout-leave-active { transition: opacity 200ms ease-in 250ms, scale 200ms ease-in 250ms; }
.dial-readout-enter-from, .dial-readout-leave-to { opacity: 0; scale: 0.8; }
/* The shade fades in slowly and out after the dial's strokes have gone; the
   dial animates its own parts (zoomDial.vue), and its anchor only waits for
   them on leaving. */
.dial-enter-active { transition: opacity 180ms var(--gallery-ease); }
.dial-leave-active { transition: opacity 380ms var(--gallery-ease) 200ms; }
.dial-enter-from, .dial-leave-to { opacity: 0; }
.dial-anchor-leave-active { transition: opacity 100ms linear 460ms; }
.dial-anchor-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .dial-leave-active { transition-delay: 0ms; }
  .dial-anchor-leave-active { transition: opacity 200ms; }
  .dial-readout-enter-active, .dial-readout-leave-active { transition: opacity 200ms; }
  .dial-readout-enter-from, .dial-readout-leave-to { scale: none; }
}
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
.post-info {
  padding: 0.75rem 1.25rem 1rem;
  scroll-margin-top: calc(var(--safe-top) + 1rem);
}
.post-info h2 {
  width: fit-content;
  margin-block: 1.65rem 0.9rem;
  font-size: clamp(1.55rem, 5vw, 1.85rem);
}
.post-tools {
  display: flex;
  justify-content: space-between;
  align-items: start;
  flex-wrap: wrap;
  gap: 1rem;
}
.post-tools { color: hsl(var(--primary-light)); }
.post-size { display: grid; gap: 0.3rem; }
.post-quality {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 1rem;
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: 0.78rem;
  font-weight: 600;
}
.post-quality.is-original { color: hsl(var(--primary-text)); }
/* A hollow ring for a reduced version, a lit dot for the original. */
.quality-mark {
  width: 0.5rem;
  height: 0.5rem;
  margin-inline: 0.225rem;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px currentColor;
  flex: none;
}
.is-original .quality-mark {
  background: radial-gradient(circle at 50% 35%, hsl(var(--lux)), hsl(var(--primary-dark)));
  box-shadow: 0 0 0.45rem 0.05rem hsl(var(--primary-dark) / 65%);
}
.post-tools button, .post-tools a {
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
.post-tools a:hover, .post-tags a:hover { text-decoration: underline; }
/* The quality line as a button keeps its paragraph type, not the button's. */
.post-tools button.post-quality { gap: 0.45rem; margin: 0; color: hsl(var(--text-muted)); font-size: 0.78rem; font-weight: 600; cursor: pointer; }
.post-tools button.post-quality.is-original { color: hsl(var(--primary-text)); }
.post-tools button.post-quality:is(:hover, :focus-visible) { text-decoration: underline; }
.post-actions {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  justify-items: center;
  align-items: start;
  gap: 0.5rem;
  margin-block-start: 1.25rem;
}
.post-actions .tile-action { text-align: center; }
.post-actions :deep(input), .post-actions :deep(select) { max-width: 100%; }
.favorite-dock, .post-actions :deep(.add-to-album) { min-width: 0; }
.post-tags {
  padding: 0;
  list-style: none;
}
/* Where the post lives, then its standing and source, in two lines. */
.post-origin, .post-facts {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
}
.post-facts { margin-block-start: 0.75rem; }
.origin-board {
  display: inline-flex;
  align-items: baseline;
  gap: 0.55rem;
  min-width: 0;
  color: inherit;
  font-weight: 700;
  text-decoration: none;
}
.origin-board img { align-self: center; width: 1.3rem; flex: none; }
.origin-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.origin-id { flex: none; color: hsl(var(--text-muted) / 70%); font-size: 0.8rem; font-weight: 700; }
.origin-board:is(:hover, :focus-visible) .origin-name { text-decoration: underline; }
.origin-age { flex: none; color: hsl(var(--neutral-light)); font-size: 0.85rem; font-weight: 600; }
/* Why the board no longer shows this post. */
.status-card {
  --_ink: hsl(var(--neutral-light));
  margin-block-start: 0.75rem;
  padding: 0.7rem 0.9rem;
  border-radius: var(--radius-s);
  background: rgb(233 101 113 / 20%);
  color: var(--_ink);
  font-size: 0.88rem;
}
.status-card header { display: flex; align-items: baseline; gap: 0.45rem; }
.status-card strong { color: hsl(var(--primary-text)); font-size: 0.95rem; }
.status-card time { color: #fff; font-size: 0.95rem; font-weight: 600; }
.status-card p, .status-card .status-reason { margin: 0.3rem 0 0; }
/* The glass pill keeps its width; the source gives way and loses the start of its domain. */
.facts-pill { --_fill: hsl(var(--compl) / 45%); flex: none; gap: 0.9rem; padding-inline: 0.9rem 0.7rem; }
.fact { display: inline-flex; align-items: center; gap: 0.3rem; font-weight: 700; }
.fact-score { color: var(--tag-character); }
.fact-rating { --chip: var(--rating-safe); color: hsl(var(--chip)); }
/* The button's icon rule would shrink the glyph to the text size. */
.fact-rating svg { width: 1.35rem; height: 1.35rem; }
.fact-rating.rating-sensitive, .facts-card .rating-sensitive { --chip: var(--rating-sensitive); }
.fact-rating.rating-questionable, .facts-card .rating-questionable { --chip: var(--rating-questionable); }
.fact-rating.rating-explicit, .facts-card .rating-explicit { --chip: var(--rating-explicit); }
.facts-chevron {
  width: 1.1rem;
  height: 1.1rem;
  margin-inline-start: -0.35rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform var(--dur-snap, 0.15s);
}
.facts-pill[aria-expanded='true'] .facts-chevron { transform: rotate(180deg); }
/* An icon painted in the surrounding text colour. */
.mark {
  display: inline-block;
  width: 1.1rem;
  height: 1.1rem;
  flex: none;
  background: currentColor;
  -webkit-mask: var(--mark) center / contain no-repeat;
  mask: var(--mark) center / contain no-repeat;
}
.mark-score { --mark: url('@/assets/gallery/score.svg'); }
.mark-source { --mark: url('@/assets/gallery/source.svg'); }
.mark-comment { --mark: url('@/assets/gallery/comment.svg'); }
.mark.is-down { transform: scaleY(-1); }
/* The card grows below the pill so the source link stays in view. The height
   animates as a grid row; the padding lives inside the clip so it grows with it,
   and the rows fade and rise in a beat after the space opens, and fade out first. */
.facts-detail {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows var(--dur-glide) var(--ease-out-soft);
}
.facts-detail.is-open { grid-template-rows: 1fr; }
/* The clip reaches 0.75rem past the column on each side, with the content
   padded back in, so the glow of a lit control at the edge (the comment send
   button) is not cut off while the text stays aligned. */
.facts-clip { min-height: 0; margin-inline: -0.75rem; padding-inline: 0.75rem; overflow: hidden; contain: layout; }
.facts-list { margin: 0; }
.facts-card {
  margin: 0;
  padding-block-start: 0.75rem;
  opacity: 0;
  transform: translateY(-0.3rem);
  transition: opacity var(--dur-snap) linear, transform var(--dur-snap) linear;
}
.facts-detail.is-open .facts-card {
  opacity: 1;
  transform: none;
  transition: opacity var(--dur-glide) var(--ease-out-soft) 60ms, transform var(--dur-glide) var(--ease-out-soft) 60ms;
}
.facts-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding-block: 0.3rem; font-size: 0.85rem; }
.facts-row dt { color: hsl(var(--text-muted)); font-weight: 600; }
.facts-row dd { display: inline-flex; align-items: center; gap: 1rem; margin: 0; font-weight: 700; }
.facts-row dd[class*='rating-'] { gap: 0.4rem; color: hsl(var(--chip, var(--rating-safe))); }
.fact-up, .fact-down { display: inline-flex; align-items: center; gap: 0.3rem; }
.fact-up { color: var(--tag-character); }
.fact-down { color: hsl(var(--primary-dark)); }
@media (prefers-reduced-motion: reduce) { .facts-detail, .facts-card, .facts-detail.is-open .facts-card { transition: none; } }
.facts-source {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  flex: 0 1 auto;
  min-width: 0;
  color: hsl(var(--primary-light));
  font-weight: 600;
  text-decoration: none;
}
.facts-source:is(:hover, :focus-visible) .facts-source-text { text-decoration: underline; }
/* Right-to-left puts the ellipsis at the start; bdi keeps the domain itself in order. */
.facts-source-text { min-width: 0; overflow: hidden; direction: rtl; text-overflow: ellipsis; white-space: nowrap; }
.tag-group + .tag-group { margin-block-start: 1rem; }
.tag-group .tag-category-title { margin-block-end: 0.2rem; }
.post-tags { margin: 0; }
.post-tags li { display: flex; align-items: center; gap: 0.35rem; margin-block: 0.15rem; }
.post-tags .tag-name { flex: 1; min-width: 0; padding-block: 0.25rem; text-decoration: none; font-weight: 700; overflow-wrap: anywhere; }
/* Wiki before the name, add and exclude after it: quiet beside the tag,
   clear on its row's hover. */
.tag-tools { display: flex; flex: none; gap: 0.1rem; }
.tag-tool {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: hsl(var(--neutral-light) / 72%);
  font-size: 1.05rem;
  text-decoration: none;
  opacity: 0.8;
  cursor: pointer;
  transition: opacity 150ms, background-color 150ms, color 150ms;
}
.tag-wiki-open { margin-inline-start: -0.35rem; }
/* A finger-sized target without spacing the rows apart. */
.tag-tool::before { content: ''; position: absolute; inset: -0.3rem -0.05rem; }
.post-tags li:is(:hover, :focus-within) .tag-tool { opacity: 1; }
.tag-tool:is(:hover, :focus-visible) { background: var(--layer-hover); color: hsl(var(--neutral-light)); }
.tag-tool.is-on { opacity: 1; background: var(--fill-tint); color: hsl(var(--primary-text)); }
@media (hover: none) { .tag-tool { opacity: 1; } }
a { color: inherit; }
.detail-more, .favorite-compact {
  position: fixed;
  z-index: 980;
  bottom: calc(var(--safe-bottom) + 2.625rem);
}
.detail-more { left: max(1.375rem, env(safe-area-inset-left)); }
.favorite-compact { right: max(1.375rem, env(safe-area-inset-right)); }
.dock-action-enter-active, .dock-action-leave-active {
  transition: opacity 210ms var(--gallery-ease), transform 260ms var(--gallery-ease);
}
.dock-action-enter-from, .dock-action-leave-to { opacity: 0; transform: translateY(0.65rem) scale(0.9); }
@media (min-width: 1025px) {
  .post-detail {
    padding-block-end: 1rem;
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
  .stage-progress::before { width: 100%; animation: stage-progress-pulse 1.4s ease-in-out infinite alternate; }
}
@keyframes stage-progress-pulse {
  from { opacity: 0.35; transform: none; }
  to { opacity: 1; transform: none; }
}
</style>
