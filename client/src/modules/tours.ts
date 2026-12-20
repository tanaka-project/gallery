import { computed, ref } from 'vue'
import type { RouteLocationNormalizedLoaded, RouteLocationRaw, Router } from 'vue-router'
import { clearLastPress } from '@/modules/motion'
import { settingsLink } from '@/modules/settingsNavigation'

export type TourId = 'search' | 'gallery' | 'post' | 'vault'

export interface TourContext {
  route: RouteLocationNormalizedLoaded
  mobile: boolean
  signedIn: boolean
  /** Current gallery layout values from useGalleryLayout. */
  columns: number
  square: boolean
  /** True when the user clicked inside the highlighted target during this step. */
  targetInteracted: boolean
  /** Snapshot captured when this step started, for detecting changes. */
  initial: Record<string, unknown>
}

export interface TourStep {
  id: string
  title: string
  body: (ctx: TourContext) => string
  /** Optional short prompt showing what action auto-advances this step. */
  hint?: (ctx: TourContext) => string | undefined
  /** CSS selector for the live element to highlight. */
  target?: (ctx: TourContext) => string | undefined
  /** Capture baseline values when entering this step. */
  snapshot?: (ctx: TourContext) => Record<string, unknown>
  /** Reactive check: returning true marks the step complete and auto-advances. */
  completeWhen?: (ctx: TourContext) => boolean
  /** Optional safe UI action to emulate when the user clicks Next instead of doing it manually. */
  emulateOnNext?: (ctx: TourContext) => void
}

export interface TourDef {
  id: TourId
  icon: string
  title: string
  summary: string
  needsAccount: boolean
  startRoute: RouteLocationRaw
  /** Route names where this tour makes sense; navigating elsewhere ends it. */
  allowedRoutes: string[]
  /** Optional starting step index given the current route (e.g. already on a post). */
  initialStep?: (route: RouteLocationNormalizedLoaded) => number
  steps: TourStep[]
}

const liveSearch = '.sp:not(.sp-preview)'

function queryKey(route: RouteLocationNormalizedLoaded, key: string) {
  const value = route.query[key]
  return Array.isArray(value) ? value.join(',') : String(value ?? '')
}

function countSelector(selector: string) {
  return typeof document === 'undefined' ? 0 : document.querySelectorAll(selector).length
}

function exists(selector: string) {
  return typeof document !== 'undefined' && Boolean(document.querySelector(selector))
}

function isFocused(selector: string) {
  if (typeof document === 'undefined' || !document.activeElement) return false
  return document.activeElement.matches(selector)
}

export const tours: TourDef[] = [
  {
    id: 'search',
    icon: 'mode-search',
    title: 'Search without underscores',
    summary: 'Add tags with spaces, exclude one, combine with criteria and sorting, then pin the search.',
    needsAccount: false,
    startRoute: { name: 'posts' },
    allowedRoutes: ['posts'],
    steps: [
      {
        id: 'search-open',
        title: 'Focus the search field',
        body: (ctx) => ctx.mobile
          ? 'Tap the Search icon in the bottom pill to open the search sheet.'
          : 'Click the tag input in the search panel (or press Q) to start building a search.',
        hint: (ctx) => ctx.mobile ? 'Open Search in the bottom pill' : 'Click the search field or press Q',
        target: (ctx) => ctx.mobile ? '.tanaka-mode-toggles' : `${liveSearch} .tag-input`,
        completeWhen: (ctx) => ctx.mobile
          ? exists(`${liveSearch}.sp-mobile`)
          : isFocused(`${liveSearch} .field-inner`),
        emulateOnNext: (ctx) => {
          if (ctx.mobile) {
            if (!exists(`${liveSearch}.sp-mobile`)) {
              document.querySelector<HTMLElement>('.tanaka-mode-toggles button[aria-label="Search"]')?.click()
            }
          } else {
            document.querySelector<HTMLElement>(`${liveSearch} .field-inner`)?.focus()
          }
        }
      },
      {
        id: 'search-tag',
        title: 'Type a tag with spaces',
        body: () => 'Type something like "blue hair" and press Enter. Tanaka adds the underscores for you. Prefix with "-" to exclude a tag.',
        hint: () => 'Add any tag to the search',
        target: () => `${liveSearch} .tag-input`,
        snapshot: (ctx) => ({
          tags: queryKey(ctx.route, 'tags'),
          terms: countSelector(`${liveSearch} .sp-term`)
        }),
        completeWhen: (ctx) =>
          queryKey(ctx.route, 'tags') !== ctx.initial.tags ||
          countSelector(`${liveSearch} .sp-term`) > Number(ctx.initial.terms ?? 0)
      },
      {
        id: 'search-filters',
        title: 'Combine with ratings, sort, or criteria',
        body: (ctx) => ctx.mobile
          ? 'Switch to the Filters tab to pick ratings, sort order, or criteria like minimum width and score.'
          : 'Ratings, sort order, and criteria (size, score, file type, age) live below the tag list and translate per board.',
        hint: () => 'Change a rating, sort order, or add a criterion',
        target: (ctx) => ctx.mobile ? `${liveSearch} .sp-tabs` : `${liveSearch} .sp-filters`,
        snapshot: (ctx) => ({
          tags: queryKey(ctx.route, 'tags'),
          rating: queryKey(ctx.route, 'rating'),
          sort: queryKey(ctx.route, 'sort'),
          criteria: countSelector(`${liveSearch} .sp-criterion`)
        }),
        completeWhen: (ctx) =>
          queryKey(ctx.route, 'rating') !== ctx.initial.rating ||
          queryKey(ctx.route, 'sort') !== ctx.initial.sort ||
          countSelector(`${liveSearch} .sp-criterion`) !== Number(ctx.initial.criteria ?? 0)
      },
      {
        id: 'search-pin',
        title: 'Pin searches you come back to',
        body: (ctx) => ctx.signedIn
          ? 'Tap the pin icon inside the search field (or press P) to save this search to Home and quick keys 1-9.'
          : 'When signed in, a pin icon appears in the search field so you can save favorite tag combos to Home.',
        hint: (ctx) => ctx.signedIn ? 'Try pinning this search, or click Done' : undefined,
        target: () => `${liveSearch} .search-pin, ${liveSearch} .tag-input`,
        snapshot: () => ({ pinned: exists(`${liveSearch} .search-pin[aria-pressed="true"]`) }),
        completeWhen: (ctx) =>
          ctx.signedIn && exists(`${liveSearch} .search-pin[aria-pressed="true"]`) !== Boolean(ctx.initial.pinned)
      }
    ]
  },
  {
    id: 'gallery',
    icon: 'page-posts',
    title: 'Gallery & quick actions',
    summary: 'Resize and reshape thumbnails, switch boards, and favorite or peek right from the grid.',
    needsAccount: false,
    startRoute: { name: 'posts' },
    allowedRoutes: ['posts'],
    steps: [
      {
        id: 'gallery-appearance',
        title: 'Open gallery appearance',
        body: () => 'This glass pill controls thumbnail size, Original vs. Square tiles, and blurred ratings right on the grid.',
        hint: () => 'Click the appearance pill',
        target: () => '.options-pill, .options-corner',
        completeWhen: () => exists('.options-popout'),
        emulateOnNext: () => {
          if (!exists('.options-popout')) {
            clearLastPress()
            const trigger = document.querySelector<HTMLElement>('.options-pill, .options-corner')
            trigger?.focus({ preventScroll: true })
            trigger?.click()
          }
        }
      },
      {
        id: 'gallery-resize',
        title: 'Resize or reshape tiles',
        body: (ctx) => ctx.mobile
          ? 'Drag the Thumbnails slider or switch Shape. Tip: you can also pinch the grid (or pinch vertically for shape).'
          : 'Drag the Thumbnails slider or switch Shape. On a trackpad, pinch to resize or Shift + pinch to change shape.',
        hint: () => 'Change thumbnail size or shape',
        target: () => '.options-popout',
        snapshot: (ctx) => ({ columns: ctx.columns, square: ctx.square }),
        completeWhen: (ctx) => ctx.columns !== ctx.initial.columns || ctx.square !== ctx.initial.square,
        emulateOnNext: () => {
          if (exists('.options-popout')) {
            document.querySelector<HTMLElement>('.options-pill, .options-corner')?.click()
          }
        }
      },
      {
        id: 'gallery-board',
        title: 'Switch boards or search All boards',
        body: () => 'Click the board title at the top of the search panel to switch boards or browse All boards at once.',
        hint: () => 'Pick another board, or click Next',
        target: () => `${liveSearch} .sp-scope`,
        snapshot: (ctx) => ({ board: queryKey(ctx.route, 'board') }),
        completeWhen: (ctx) => queryKey(ctx.route, 'board') !== ctx.initial.board
      },
      {
        id: 'gallery-quick',
        title: 'Act right from the grid',
        body: (ctx) => ctx.mobile
          ? 'Long press any thumbnail to peek, reveal a blurred post, or open its menu (configurable in Controls).'
          : 'Rest your pointer on any thumbnail to peek at details, or point and press F to favorite without opening it.',
        target: () => '.post-container'
      }
    ]
  },
  {
    id: 'post',
    icon: 'preferences-viewer',
    title: 'Viewing a post',
    summary: 'Zoom or toggle original files, open a tag’s wiki card, check notes, and file posts into albums.',
    needsAccount: false,
    startRoute: { name: 'posts' },
    allowedRoutes: ['posts', 'post'],
    initialStep: (route) => (route.name === 'post' ? 1 : 0),
    steps: [
      {
        id: 'post-open',
        title: 'Open any post',
        body: () => 'Click or tap any thumbnail in the gallery to open the post viewer.',
        hint: () => 'Open a post from the grid',
        target: () => '.post-container',
        completeWhen: (ctx) => ctx.route.name === 'post',
        emulateOnNext: (ctx) => {
          if (ctx.route.name !== 'post') {
            document.querySelector<HTMLElement>('.post-container')?.click()
          }
        }
      },
      {
        id: 'post-stage',
        title: 'Zoom, pan & original file',
        body: (ctx) => ctx.mobile
          ? 'Double tap the image to zoom (or favorite), pinch to zoom, and pull down to close back to the grid.'
          : 'Click the image to cycle zoom, use the wheel to zoom, drag the handle beside the info column, or press V for original size.',
        hint: () => 'Click the picture, or press Next',
        target: () => '.post-stage',
        completeWhen: (ctx) => ctx.targetInteracted
      },
      {
        id: 'post-wiki',
        title: 'Check a tag’s wiki or artist card',
        body: () => 'Tap the small ? or i button next to any tag to open its wiki entry or artist links without leaving the post.',
        hint: () => 'Open any tag’s wiki or artist card',
        target: () => '.tag-wiki-open',
        completeWhen: () => exists('.tag-wiki[open]')
      },
      {
        id: 'post-actions',
        title: 'Favorite, share & file into albums',
        body: (ctx) => ctx.mobile
          ? 'Use the action tiles to favorite, share, copy, or add this post to an album.'
          : 'Use the action tiles here, or press F to favorite, P to pick an album, or 1-9 to file straight into your first nine albums.',
        target: () => '.post-actions'
      }
    ]
  },
  {
    id: 'vault',
    icon: 'preferences-boards',
    title: 'Boards & the Treasure Box',
    summary: 'See where to add a custom board and how Tanaka’s encrypted vault protects board keys.',
    needsAccount: true,
    startRoute: settingsLink('boards'),
    allowedRoutes: ['profile/preference'],
    steps: [
      {
        id: 'vault-add-board',
        title: 'Add any Danbooru2 or Moebooru board',
        body: () => 'Click Add board to pick a preset or paste any Danbooru2 or Moebooru address. Tanaka detects its software automatically.',
        hint: () => 'Try clicking Add board, or press Next',
        target: () => '#boards .page-title-row .button-primary',
        completeWhen: () => exists('#boards dialog[open]'),
        emulateOnNext: () => {
          const dialog = document.querySelector<HTMLDialogElement>('#boards dialog[open]')
          dialog?.close()
        }
      },
      {
        id: 'vault-connect',
        title: 'Connect a board account',
        body: (ctx) => ctx.signedIn
          ? 'Click Account beside a board to enter your username and API key (or password on Moebooru) for two-way favorite sync.'
          : 'Sign in to Tanaka to connect your board accounts here for two-way favorite sync.',
        hint: (ctx) => ctx.signedIn ? 'Click Account on any board, or press Next' : undefined,
        target: (ctx) => ctx.signedIn ? '#boards .board-list button[aria-controls^="account-"]' : '#boards .board-list',
        completeWhen: () => exists('#boards .account-panel')
      },
      {
        id: 'vault-box',
        title: 'Tanaka’s Treasure Box (Vault)',
        body: () => 'Your browser encrypts board keys before saving them. Email recovery cannot unlock the vault, so save a recovery code in Account & security.',
        target: () => '#boards .panel:last-of-type, #boards'
      }
    ]
  }
]

export const activeTourId = ref<TourId | null>(null)
export const stepIndex = ref(0)
export const stepCompleted = ref(false)

export const activeTour = computed(() =>
  activeTourId.value ? tours.find((tour) => tour.id === activeTourId.value) ?? null : null
)

export const currentStep = computed(() =>
  activeTour.value ? activeTour.value.steps[stepIndex.value] ?? null : null
)

export async function startTour(id: TourId, router: Router) {
  const tour = tours.find((item) => item.id === id)
  if (!tour) return
  stepCompleted.value = false
  const initial = tour.initialStep?.(router.currentRoute.value) ?? 0
  if (initial === 0) {
    await router.push(tour.startRoute)
  }
  activeTourId.value = id
  stepIndex.value = initial
}

export function nextStep(router?: Router, ctx?: TourContext) {
  const tour = activeTour.value
  if (!tour) return
  if (ctx) {
    tour.steps[stepIndex.value]?.emulateOnNext?.(ctx)
  }
  stepCompleted.value = false
  if (stepIndex.value + 1 < tour.steps.length) {
    stepIndex.value += 1
  } else {
    endTour()
    if (router) void router.push({ name: 'help', hash: '#start' })
  }
}

export function prevStep() {
  if (!activeTour.value) return
  stepCompleted.value = false
  if (stepIndex.value > 0) stepIndex.value -= 1
}

export function endTour() {
  activeTourId.value = null
  stepIndex.value = 0
  stepCompleted.value = false
}
