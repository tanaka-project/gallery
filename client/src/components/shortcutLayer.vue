<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { Mode, useUiStore } from '@/stores/ui'
import { isMobileKey } from '@/types/symbols'
import { loadActivity, searchLabel, searchLink, type SavedSearch } from '@/modules/activity'
import { galleryHandoff, lastGalleryMode } from '@/modules/galleryNavigation'
import { dataSaver, privateSession } from '@/modules/browsing'
import { revealBlurred } from '@/modules/preferences'
import {
  announce, announceFor, announcement, cancelSequence, catalog, installShortcuts, keyCaps, lastInput, paletteRequest,
  reducedMotion, sequenceHint, pendingSequence, activeIds, useShortcuts
} from '@/modules/shortcuts'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const uiState = useUiStore()
const mobile = inject(isMobileKey)
installShortcuts()

// --- Search ---------------------------------------------------------------

// Where focus was before `q`, so Esc from an untouched field goes back there.
let beforeSearch: HTMLElement | undefined
function visibleField() {
  return [...document.querySelectorAll<HTMLInputElement>('input[aria-label="Add tag"], input[aria-label="Pool name"]')]
    .find((field) => !field.closest('[inert]') && (field.offsetParent !== null || field.getClientRects().length > 0))
}
async function focusSearch() {
  const active = document.activeElement
  beforeSearch = active instanceof HTMLElement && active !== document.body ? active : undefined
  if (!mobile?.value && (route.name === 'posts' || route.name === 'favorites' || route.name === 'album' || route.name === 'pools')) {
    uiState.close()
    await nextTick()
  } else {
    uiState.mode = Mode.Search
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  const field = visibleField()
  field?.focus({ preventScroll: true })
  field?.select()
}
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !beforeSearch) return
  const field = event.target
  if (!(field instanceof HTMLInputElement) || field !== visibleField()) return
  if (field.getAttribute('aria-expanded') === 'true' || field.value) return
  const target = beforeSearch
  beforeSearch = undefined
  // After the panel's own Esc handling, which may move focus.
  setTimeout(() => { if (target.isConnected) target.focus({ preventScroll: true }) }, 30)
}, { capture: true })

// --- Go to ----------------------------------------------------------------

const lastGallery = ref<string>()
router.afterEach((to) => { if (to.name === 'posts' || to.name === 'feed') lastGallery.value = to.fullPath })

const pins = ref<SavedSearch[]>()
async function loadPins() {
  if (!auth.user) return (pins.value = [])
  try {
    pins.value = (await loadActivity()).pinned
  } catch {
    pins.value ??= []
  }
  return pins.value
}
async function runPin(number?: number) {
  if (!number) return
  if (!auth.user) {
    announce('Sign in to use pinned searches.')
    return
  }
  const list = await loadPins()
  const pin = list[number - 1]
  if (!pin) announce(list.length ? `There is no pin ${number}. You have ${list.length}.` : 'No pinned searches yet.')
  else void router.push(searchLink(pin))
}

function goAccount() {
  if (!auth.user) return router.push({ name: 'signin', query: { redirect: route.fullPath } })
  uiState.mode = mobile?.value ? Mode.Home : Mode.Account
}

function scroll(direction: 1 | -1, event: KeyboardEvent) {
  window.scrollBy({ top: direction * Math.round(window.innerHeight * 0.2), behavior: event.repeat || reducedMotion() ? 'instant' : 'smooth' })
}

useShortcuts({
  search: () => { void focusSearch() },
  'scroll-up': (event) => scroll(-1, event),
  'scroll-down': (event) => scroll(1, event),
  reveal: () => {
    revealBlurred.value = !revealBlurred.value
    announce(revealBlurred.value ? 'Blurred ratings shown' : 'Ratings blurred again')
  },
  'private-session': () => {
    if (!auth.isLoggedIn) {
      announce('Sign in to use Private session.')
      return
    }
    privateSession.value = !privateSession.value
    announce(privateSession.value ? 'Private session on' : 'Private session off')
  },
  'data-saver': () => {
    dataSaver.value = !dataSaver.value
    announce(dataSaver.value ? 'Data saver on' : 'Data saver off')
  },
  palette: () => { paletteRequest.value = 'palette' },
  sheet: () => { paletteRequest.value = 'sheet' },
  submit: {
    inFields: true,
    run: () => {
      const form = document.activeElement instanceof HTMLElement ? document.activeElement.closest('form') : null
      if (!form) return false
      form.requestSubmit()
    }
  },
  'go-gallery': () => router.push(lastGallery.value ?? (auth.isLoggedIn && lastGalleryMode.value === 'feed' ? { name: 'feed' } : { name: 'posts' })),
  'go-pools': () => router.push({ name: 'pools' }),
  'go-recents': () => router.push({ name: 'recents' }),
  'go-favorites': () => router.push({ name: 'favorites' }),
  'go-albums': () => router.push({ name: 'albums' }),
  'go-account': goAccount,
  'go-preferences': () => router.push({ name: 'profile/preference' }),
  'go-feed': () => router.push({ name: 'feed' }),
  'go-pin': (_, digit) => runPin(digit)
})

// --- The Go to hint ---------------------------------------------------------

const showPins = computed(() => pendingSequence.value === 'g')
const feedPinCap = computed(() => {
  if (!showPins.value || !auth.isLoggedIn) return undefined
  const entry = catalog.find((item) => item.id === 'go-feed')
  const key = entry?.keys.find((k) => k === 'g Digit0')
  return key ? keyCaps(key.split(' ')[1])[0] : undefined
})

const goTargets = computed(() => catalog.flatMap(entry => {
  if (!activeIds.value.has(entry.id) || entry.id === 'go-pin') return []
  if (entry.id === 'go-feed' && feedPinCap.value) return []
  return entry.keys.filter(key => key.startsWith(pendingSequence.value + ' '))
    .map(key => ({ label: entry.label, key, icon: goIcons[entry.id], caps: keyCaps(key.split(' ')[1]) }))
}))

// The destinations fit one row when they can. Otherwise they split into
// even rows (3 and 4 rather than 6 and 1) that stay centred.
const viewportWidth = ref(window.innerWidth)
window.addEventListener('resize', () => { viewportWidth.value = window.innerWidth })
const goRows = computed(() => {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  // The hint is min(38rem, 100vw - 2rem) wide with a gap of 0.5rem around the tiles.
  const inner = Math.min(38 * rem, viewportWidth.value - 2 * rem) - rem
  const perRow = Math.max(1, Math.floor((inner + 0.5 * rem) / (4.65 * rem + 0.5 * rem)))
  const rows = Math.ceil(goTargets.value.length / perRow)
  const rest = [...goTargets.value]
  return Array.from({ length: rows }, (_, row) => rest.splice(0, Math.floor(rest.length / (rows - row))))
})
// The menu's own icons for each destination.
const goIcons: Record<string, string> = {
  'go-gallery': 'page-posts', 'go-pools': 'page-pools', 'go-recents': 'page-recents',
  'go-favorites': 'page-favorites', 'go-albums': 'page-albums', 'go-account': 'preferences-account',
  'go-preferences': 'page-preferences', 'go-feed': 'ui-layout'
}
watch(sequenceHint, (shown) => { if (shown && showPins.value) void loadPins() })

// --- Route focus ----------------------------------------------------------

// A keyboard navigation to another page focuses its heading and reads the
// title. The post view focuses its stage, and a return to the grid its tile.
router.afterEach((to, from) => {
  if (lastInput.value !== 'keyboard' || !from.name || to.name === from.name || to.name === 'post') return
  if (from.name === 'post' && to.fullPath === galleryHandoff.value?.returnTo) return
  void nextTick(() => setTimeout(() => {
    const active = document.activeElement
    // Something on the new page already took focus (a field, a tile).
    if (active && active !== document.body && document.querySelector('main')?.contains(active)) return
    const heading = document.querySelector<HTMLElement>('main h1')
    if (!heading) return
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
    heading.focus({ preventScroll: true })
    announce(document.title)
  }, 30))
})

const paletteMode = ref<'palette' | 'sheet'>()
watch(paletteRequest, (mode) => {
  if (!mode) return
  paletteRequest.value = undefined
  cancelSequence()
  paletteMode.value = mode
})
</script>

<template>
  <div class="shortcut-toast glass-rim" :class="{ 'is-shown': announcement }" role="status" aria-live="polite">{{ announcement }}<CountdownLine v-if="announcement" :key="announcement" :duration="announceFor" /></div>
  <Transition name="goto">
    <section v-if="sequenceHint" class="goto-hint glass-rim" aria-label="Shortcut sequence" @pointerdown.prevent="cancelSequence">
      <template v-if="showPins && (feedPinCap || pins?.length)">
        <div class="goto-pins-head">
          <p class="goto-heading">Pinned searches</p>
          <span v-if="feedPinCap" class="goto-feed">
            <Icon name="ui-layout" class="goto-feed-icon" />
            <span>Feed</span>
            <kbd class="key-s key-zero">{{ feedPinCap }}</kbd>
          </span>
        </div>
        <ul v-if="pins?.length" class="goto-pins">
          <li v-for="(pin, index) in pins.slice(0, 9)" :key="index">
            <kbd class="key-s">{{ index + 1 }}</kbd>
            <span class="goto-pin">{{ searchLabel(pin) }}</span>
          </li>
        </ul>
      </template>
      <ul v-for="(row, index) in goRows" :key="index" class="goto-targets">
        <li v-for="entry in row" :key="entry.key" class="goto-target">
          <Icon v-if="entry.icon" :name="entry.icon" size="1.5rem" />
          <span class="goto-label">{{ entry.label }}</span>
          <span class="goto-caps"><kbd class="key-s" v-for="cap in entry.caps" :key="cap">{{ cap }}</kbd></span>
        </li>
      </ul>
      <p class="goto-more"><kbd>Space</kbd> all commands</p>
    </section>
  </Transition>
  <CommandPalette v-if="paletteMode" :mode="paletteMode" @close="paletteMode = undefined" />
</template>

<style scoped>
.shortcut-toast {
  position: fixed;
  z-index: var(--z-toast);
  left: 50%;
  bottom: calc(var(--safe-bottom, 0px) + 1.5rem);
  max-width: min(28rem, calc(100vw - 2rem));
  padding: 0.55rem 1rem;
  border-radius: 999px;
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  font-size: var(--type-body);
  transform: translate(-50%, 0.75rem);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-snap) var(--ease-out-soft), transform var(--dur-snap) var(--ease-out-soft);
}
/* The countdown keeps off the pill's round ends. */
.shortcut-toast { --countdown-inset: 1.15rem; }
.shortcut-toast.is-shown {
  opacity: 1;
  transform: translate(-50%, 0);
}

.goto-hint {
  --hint-gap: var(--space-2);
  position: fixed;
  z-index: calc(var(--z-toast) + 1);
  left: 50%;
  bottom: calc(var(--safe-bottom, 0px) + 1.25rem);
  width: min(38rem, calc(100vw - 2rem));
  box-sizing: border-box;
  padding: var(--hint-gap);
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  transform: translateX(-50%);
}
.goto-targets, .goto-pins {
  margin: 0;
  padding: 0;
  list-style: none;
}
.goto-targets {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--hint-gap);
}
.goto-target {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: var(--space-2);
  width: var(--size-tile);
  padding-block: var(--space-2);
}
.goto-caps { display: flex; gap: var(--space-1); }
.goto-label {
  max-width: 100%;
  margin-block-end: var(--space-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--type-label);
}
.goto-pins-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin: var(--space-2) var(--space-2) var(--space-3);
}
.goto-heading {
  margin: 0;
  font-size: var(--type-meta);
  font-weight: 700;
  color: hsl(var(--text-muted));
}
.goto-feed {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: hsl(var(--link));
  font-size: var(--type-control-m);
  font-weight: 700;
}
.goto-feed-icon {
  width: 1rem;
  height: 1rem;
}
.goto-pins {
  display: grid;
  gap: var(--space-2);
  padding-inline: var(--space-2);
  margin-block-end: var(--space-4);
}
.goto-pins li {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}
.goto-pin {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.goto-more {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  margin: var(--space-4) var(--space-2) var(--space-1);
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}
.goto-enter-active, .goto-leave-active { transition: opacity var(--dur-snap) var(--ease-out-soft), transform var(--dur-snap) var(--ease-out-soft); }
.goto-enter-from, .goto-leave-to { opacity: 0; transform: translate(-50%, 0.5rem); }
</style>
