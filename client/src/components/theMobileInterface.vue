<script setup lang="ts">
import { reduceMotion } from '@/modules/interfaceSettings'
import { nextTick, onMounted, onBeforeUnmount, ref, computed, watch } from 'vue'
import { useEventListener, useLocalStorage, useMediaQuery } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { useUiStore, Mode } from '@/stores/ui'
import { useRoute, useRouter } from 'vue-router'
import { dataSaver, privateSession } from '@/modules/browsing'
import { preferenceSection, settingsLink } from '@/modules/settingsNavigation'
import { returnToGallery } from '@/modules/galleryNavigation'
import backIcon from '@/assets/gallery/back.svg'

import { Home, Search } from '@/components/panels'

const uiState = useUiStore()
const route = useRoute()
const router = useRouter()
const onPost = computed(() => route.name === 'post')
const inPreferences = computed(() => route.name === 'profile/preference' && !!preferenceSection(route.hash))
const backMode = computed(() => onPost.value || inPreferences.value)
const actionLabel = computed(() => onPost.value ? 'Back to posts' : inPreferences.value ? 'Back to Preferences' : 'Open search')
const searching = computed(() => uiState.mode === Mode.Search)
const { isOpen } = storeToRefs(uiState)
const dockAtRest = ref(false)
const expanded = ref(false)
const scrolledPast = ref(false)
const dockMode = computed(() => dockAtRest.value ? Mode.Closed : uiState.mode)
const activePanel = computed(() =>
  uiState.activePanelMode === Mode.Search ? Search : Home
)

const chrome = ref<HTMLElement>()
const container = ref<HTMLElement>()
const panel = ref<HTMLElement>()
const dock = ref<HTMLElement>()
const searchTrigger = ref<HTMLButtonElement>()
const safeProbe = ref<HTMLElement>()

// Temporary LAN experiment. Keep the existing sheet and keyboard geometry.
const dockLab = import.meta.env.DEV
const variants = ['Original', 'Fixed', 'Delayed', 'Asymmetric'] as const
const variant = dockLab ? useLocalStorage('tanaka-dock-lab', 'Original') : ref('Original')
const standalone = useMediaQuery('(display-mode: standalone)')
let restEdge = 0
let settleViewport: ReturnType<typeof setTimeout> | undefined

function nextVariant() {
  const index = variants.findIndex(name => name === variant.value)
  variant.value = variants[(index + 1) % variants.length]
}

function trackDockEdge(root: HTMLElement, edge: number) {
  clearTimeout(settleViewport)
  const setEdge = () => {
    const glide = !reduceMotion() && (variant.value === 'Delayed' || edge > restEdge)
    root.classList.toggle('glide-edge', glide)
    restEdge = edge
    root.style.setProperty('--rest-edge', edge + 'px')
  }
  if (isOpen.value || !restEdge || (variant.value === 'Asymmetric' && edge < restEdge)) setEdge()
  else settleViewport = setTimeout(setEdge, 140)
}

function dockAction() {
  if (!backMode.value) return openSearch()
  uiState.close()
  if (inPreferences.value) void router.push({ name: 'profile/preference' })
  else void returnToGallery(router, route)
}

watch(() => route.name, () => { if (uiState.isOpen) uiState.close() })

let peek = 0
let layoutFrame = 0
let returningToPeek = false
let settleTimer: ReturnType<typeof setTimeout> | undefined
let gesture: { y: number; time: number; speed: number } | undefined
let userScrolled = false
let releaseSpeed = 0
let priorOverflow: string | undefined
let dockTimer: ReturnType<typeof setTimeout> | undefined
let lastViewport = ''

function layout() {
  const root = chrome.value
  const sheet = container.value
  const content = panel.value
  const viewport = window.visualViewport
  if (!root || !sheet || !content) return
  const height = viewport?.height ?? window.innerHeight
  const width = viewport?.width ?? window.innerWidth
  const y = viewport?.offsetTop ?? 0
  const x = viewport?.offsetLeft ?? 0
  const geometry = [height, width, y, x].join(',')
  if (geometry !== lastViewport) {
    lastViewport = geometry
    if (dockLab) trackDockEdge(root, y + height)
    root.style.setProperty('--viewport-height', height + 'px')
    root.style.setProperty('--viewport-width', width + 'px')
    root.style.setProperty('--viewport-y', y + 'px')
    root.style.setProperty('--viewport-x', x + 'px')
  }

  const panelTop = content.offsetTop - Math.max(0, sheet.scrollTop)
  const expansion = Math.max(0, Math.min(1, 1 - panelTop / 200))
  root.style.setProperty('--panel-expansion', String(expansion))
  expanded.value = expansion > 0.92
  scrolledPast.value = panelTop < -24
  // The dock is centered independently of the sheet and follows only its vertical edge.
  const gap = dock.value ? parseFloat(getComputedStyle(dock.value).bottom) || 0 : 34
  const home = uiState.mode === Mode.Home
  const dockHeight = dock.value?.offsetHeight ?? 60
  const distanceToRest = height - panelTop - gap - (home ? dockHeight / 2 : dockHeight)
  const lift = home ? Math.max(0, distanceToRest) : 0
  // Fully expanded, the avatar parks just below the status bar.
  const ceiling = (safeProbe.value?.offsetHeight ?? 0) + 16
  root.style.setProperty('--dock-lift', Math.min(lift, Math.max(0, height - gap - dockHeight - ceiling)) + 'px')
  // Home follows the sheet. Search stays docked until the sheet passes its upper edge.
  if (!isOpen.value || distanceToRest >= 8) dockAtRest.value = false
  else if (distanceToRest <= 1) dockAtRest.value = true
  if (isOpen.value && userScrolled && !gesture && panelTop >= height) uiState.close()
}

function queueLayout() {
  if (layoutFrame) return
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = 0
    layout()
  })
}

function cancelSettle() {
  clearTimeout(settleTimer)
  const sheet = container.value
  if (returningToPeek && sheet) sheet.scrollTo({ top: sheet.scrollTop, behavior: 'instant' })
  returningToPeek = false
}

function openSheet() {
  const sheet = container.value
  if (!sheet || !chrome.value) return
  peek = Math.round((window.visualViewport?.height ?? window.innerHeight) / 2)
  chrome.value.style.setProperty('--sheet-peek', peek + 'px')
  sheet.scrollTop = peek
  // A short form can fit above the dock even when it needs more than half
  // the screen. Keep the usual half-height stop when pulled back down.
  const form = panel.value?.querySelector<HTMLElement>('[data-fit-sheet]')
  if (form && panel.value && dock.value) {
    const bottom = form.getBoundingClientRect().bottom - panel.value.getBoundingClientRect().top
    const inset = parseFloat(getComputedStyle(dock.value).bottom) || 0
    const room = sheet.clientHeight - dock.value.offsetHeight - inset - 16
    sheet.scrollTop = Math.max(peek, panel.value.offsetTop - Math.max(0, room - bottom))
  }
  layout()
}

function reopenSheet() {
  cancelSettle()
  gesture = undefined
  userScrolled = false
  releaseSpeed = 0
  openSheet()
}

// The connection icon opens Home and brings its summary below the pins into view.
let revealSummary = false
function openSyncSummary() {
  revealSummary = true
  uiState.mode = Mode.Home
}

async function showSummary() {
  revealSummary = false
  await nextTick()
  const sheet = container.value
  const summary = panel.value?.querySelector('.home-sync')
  if (!sheet || !summary) return
  const viewport = window.visualViewport?.height ?? window.innerHeight
  const overflow = summary.getBoundingClientRect().bottom - (viewport - 24)
  if (overflow > 0) sheet.scrollTo({ top: sheet.scrollTop + overflow, behavior: reduceMotion() ? 'instant' : 'smooth' })
}

function openSearch() {
  if (searching.value) reopenSheet()
  else uiState.mode = Mode.Search
}

function stopDockTransition() {
  clearTimeout(dockTimer)
  chrome.value?.classList.remove('moving-dock')
}

watch(isOpen, (open) => {
  cancelSettle()
  stopDockTransition()
  chrome.value?.classList.add('moving-dock')
  dockTimer = setTimeout(stopDockTransition, 360)
  gesture = undefined
  userScrolled = false
  releaseSpeed = 0
  if (open) {
    priorOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    openSheet()
    if (revealSummary) void showSummary()
  } else {
    revealSummary = false
    document.body.style.overflow = priorOverflow ?? ''
    priorOverflow = undefined
    queueLayout()
  }
}, { flush: 'post' })

watch(searching, async (open) => {
  queueLayout()
  if (open) {
    if (dockAtRest.value) {
      await nextTick()
      if (searching.value) reopenSheet()
    }
    return
  }
  const composer = chrome.value?.querySelector('#mobile-search-pill')
  const active = document.activeElement
  if (active instanceof HTMLElement && composer?.contains(active)) {
    active.blur()
    await nextTick()
    if (!onPost.value) searchTrigger.value?.focus({ preventScroll: true })
  }
}, { flush: 'pre' })

function shouldDismiss(top: number) {
  return top < peek * 0.3 || (releaseSpeed > 0.65 && top < peek * 0.78)
}

function settleSheet() {
  const sheet = container.value
  if (!sheet || !isOpen.value || gesture || !userScrolled || returningToPeek) return
  clearTimeout(settleTimer)
  userScrolled = false
  const start = Math.max(0, sheet.scrollTop)
  if (start >= peek - 1) return
  if (shouldDismiss(start)) {
    uiState.close()
    return
  }

  returningToPeek = !reduceMotion()
  sheet.scrollTo({ top: peek, behavior: returningToPeek ? 'smooth' : 'instant' })
}

function scheduleSettle() {
  clearTimeout(settleTimer)
  if (!gesture && userScrolled && !returningToPeek) settleTimer = setTimeout(settleSheet, 120)
}

function touchStart(event: TouchEvent) {
  const point = event.touches[0]
  if (!point) return
  cancelSettle()
  stopDockTransition()
  userScrolled = true
  releaseSpeed = 0
  gesture = { y: point.clientY, time: event.timeStamp, speed: 0 }
}

function touchMove(event: TouchEvent) {
  const point = event.touches[0]
  if (!gesture || !point) return
  const elapsed = event.timeStamp - gesture.time
  if (elapsed < 8) return
  gesture = { y: point.clientY, time: event.timeStamp, speed: (point.clientY - gesture.y) / elapsed }
}

function touchEnd(event: TouchEvent) {
  if (event.touches.length) return
  releaseSpeed = gesture && event.type === 'touchend' && event.timeStamp - gesture.time < 85 ? gesture.speed : 0
  gesture = undefined
  const top = container.value?.scrollTop ?? peek
  if (event.type === 'touchend' && top < peek - 1) settleSheet()
  else scheduleSettle()
}

function wheel() {
  cancelSettle()
  stopDockTransition()
  userScrolled = true
  releaseSpeed = 0
  scheduleSettle()
}

function sheetScroll() {
  queueLayout()
  const top = container.value?.scrollTop ?? peek
  if (returningToPeek) {
    if (Math.abs(top - peek) < 1) returningToPeek = false
    return
  }
  if (!gesture && userScrolled && releaseSpeed > 0.65 && shouldDismiss(top)) settleSheet()
  else scheduleSettle()
}

useEventListener(window, 'resize', queueLayout, { passive: true })
useEventListener(window.visualViewport, 'resize', queueLayout, { passive: true })
useEventListener(window.visualViewport, 'scroll', queueLayout, { passive: true })
onMounted(() => {
  if (isOpen.value) openSheet()
  else layout()
})

onBeforeUnmount(() => {
  clearTimeout(settleViewport)
  cancelSettle()
  stopDockTransition()
  cancelAnimationFrame(layoutFrame)
  if (priorOverflow !== undefined) document.body.style.overflow = priorOverflow
})
</script>

<template>
  <header
    ref="chrome"
    :data-dock="dockLab && !isOpen ? variant : undefined"
    class="chrome-wrapper"
    :class="{ 'back-mode': backMode, 'is-searching': searching, 'is-open': isOpen, 'is-expanded': expanded, 'is-scrolled': scrolledPast, 'is-immersive': uiState.immersive && !isOpen }"
    @keydown.esc="!$event.defaultPrevented && uiState.close()"
  >
    <div ref="safeProbe" class="safe-probe" aria-hidden="true" />
    <button v-if="dockLab && !isOpen && !uiState.immersive" type="button"
      class="dock-lab button button-m" @click="nextVariant">
      {{ standalone ? 'PWA' : 'Web' }} · {{ variant }}
    </button>
    <!-- collapsible bottom panel -->
    <div
      ref="container"
      class="panel-container"
      :inert="!isOpen"
      :aria-hidden="!isOpen"
      @scroll.passive="sheetScroll"
      @scrollend="settleSheet"
      @touchstart.passive="touchStart"
      @touchmove.passive="touchMove"
      @touchend.passive="touchEnd"
      @touchcancel.passive="touchEnd"
      @wheel.passive="wheel"
    >
      <div
        class="panel-pad"
        aria-hidden="true"
        @click="uiState.close"
      />
      <div
        ref="panel"
        class="panel"
      >
        <keep-alive>
          <component :is="activePanel" v-bind="activePanel === Search ? { inputTarget: '#mobile-search-pill' } : {}" />
        </keep-alive>
      </div>
    </div>
    <div class="sheet-shade" aria-hidden="true" />
    <!-- Account actions and browsing toggles, beside the parked avatar -->
    <div id="mobile-sheet-topbar" class="sheet-topbar" />
    <!-- nav-pill -->
    <div ref="dock" class="nav-dock">
      <div v-show="!isOpen" class="dock-status">
        <Transition name="sync-indicator">
          <RouterLink v-if="dataSaver" class="saver" :to="settingsLink('offline', 'network', 'saver')" aria-label="Data saver is on" data-tip="Data saver is on">
            <Icon name="mode-saver" size="1.6rem" />
          </RouterLink>
        </Transition>
        <SyncStatus @open="openSyncSummary" />
      </div>
      <PillContainer class="nav-pill" :active="dockMode">
        <PillItem :mode="Mode.Closed" class="pill-modes">
          <div class="tanaka-mode-toggles on-gradient">
            <button type="button" class="button button-quiet button-icon" :aria-label="privateSession ? 'Home menu · Private session' : 'Home menu'" :aria-expanded="uiState.mode === Mode.Home" @click="uiState.mode = uiState.mode === Mode.Home ? Mode.Closed : Mode.Home">
              <Transition name="disguise">
                <span v-if="privateSession" class="masked-home" aria-hidden="true"><Avatar masked /></span>
                <Icon v-else name="mode-home" />
              </Transition>
            </button>
            <button
              ref="searchTrigger"
              type="button"
              class="button button-quiet button-icon"
              :aria-label="actionLabel"
              :data-tip="actionLabel"
              :data-shortcut="onPost ? 'close' : inPreferences ? undefined : 'search'"
              @click="dockAction"
            >
              <Transition name="mode-icon" mode="out-in">
                <img v-if="backMode" :src="backIcon" alt="">
                <Icon v-else name="mode-search" />
              </Transition>
            </button>
          </div>
        </PillItem>
        <PillItem :mode="Mode.Search" class="pill-search-slot" background="hsl(var(--neutral-light))">
          <div id="mobile-search-pill" />
        </PillItem>
        <PillItem :mode="Mode.Home" class="pill-avatar">
          <Avatar :masked="privateSession" />
        </PillItem>
      </PillContainer>
    </div>
  </header>
</template>

<style scoped>
.chrome-wrapper {
  position: fixed;
  inset: 0 auto auto 0;
  width: var(--viewport-width, 100vw);
  height: var(--viewport-height, 100dvh);
  transform: translate3d(var(--viewport-x, 0px), var(--viewport-y, 0px), 0);
  z-index: var(--z-chrome);
  pointer-events: none;
  --dock-gap: max(2.125rem, calc(var(--safe-bottom) + 0.5rem));
}

/* Let Safari position Fixed itself. The timed variants use viewport
   coordinates from the top, independent of the wrapper's changing height. */
.dock-lab {
  position: absolute;
  top: calc(var(--safe-top) + var(--space-2));
  right: var(--space-2);
  pointer-events: auto;
  background: hsl(var(--compl-background));
  color: white;
}

.chrome-wrapper[data-dock]:not([data-dock="Original"]) {
  transform: none;
  --rest-gap: calc(var(--safe-bottom) + var(--space-3));
}

@media (display-mode: standalone) {
  .chrome-wrapper[data-dock] { --rest-gap: calc(var(--safe-bottom) + var(--space-2)); }
}

.chrome-wrapper[data-dock="Fixed"] .nav-dock {
  position: fixed;
  bottom: var(--rest-gap);
}

.chrome-wrapper:is([data-dock="Delayed"], [data-dock="Asymmetric"]) {
  height: var(--rest-edge);
}

.chrome-wrapper:is([data-dock="Delayed"], [data-dock="Asymmetric"]) .nav-dock {
  bottom: var(--rest-gap);
}

.chrome-wrapper[data-dock="Asymmetric"] {
  /* Clamp even mid-transition when the toolbar comes back. */
  max-height: calc(var(--viewport-height) + var(--viewport-y));
}

@media (prefers-reduced-motion: no-preference) {
  .chrome-wrapper.glide-edge:is([data-dock="Delayed"], [data-dock="Asymmetric"]) {
    transition: height var(--dur-glide) var(--ease-out-soft);
  }
}

.panel-container {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  overflow-anchor: none;
  overscroll-behavior-y: contain;
  transform: translate3d(0, 100%, 0);
  transition: transform var(--dur-glide) var(--ease-out-soft);
}

.is-open .panel-container {
  pointer-events: auto;
  transform: translate3d(0, 0, 0);
  transition-duration: var(--dur-glide);
}

.panel-pad {
  height: calc(var(--sheet-peek, 40vh) + 50%);
}

.panel {
  position: relative;
  isolation: isolate;
  box-sizing: border-box;
  color: #fff;
  min-height: 100%;
  background-image:
    linear-gradient(
      to bottom,
      hsl(var(--compl-dark)) calc(10% + 90% * var(--panel-expansion, 0)),
      hsl(var(--compl-dark) / 85%)
    );
  margin-inline: auto;
  width: calc(95% + 5% * var(--panel-expansion, 0));
  border-radius: calc(var(--radius-m) * (1 - var(--panel-expansion, 0))) calc(var(--radius-m) * (1 - var(--panel-expansion, 0))) 0 0;
  padding-inline: 1.25rem;
  /* Room for the parked avatar; content slides into it as the sheet expands. */
  padding-block: 2rem calc(2rem + var(--safe-top) + 3.75rem);
  text-align: center;
  box-shadow: 0 -0.5rem 2.5rem hsl(var(--compl-background) / 35%);
}

/* Grain breaks up banding in the long, faint gradient while it animates */
.panel::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background-image: var(--noise);
  background-size: 140px;
  mix-blend-mode: soft-light;
  opacity: 0.22;
  pointer-events: none;
}

.panel > * {
  transform: translate3d(0, calc(var(--panel-expansion, 0) * (var(--safe-top) + 3.75rem)), 0);
}

.sheet-shade {
  position: absolute;
  inset: 0 0 auto;
  height: calc(var(--safe-top) + 6rem);
  background: linear-gradient(hsl(var(--compl-dark)) 55%, hsl(var(--compl-dark) / 0%));
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}

.is-open.is-scrolled:not(.is-searching) .sheet-shade {
  opacity: 1;
}

/* Lines up with the avatar parked at the top of the expanded sheet. */
.sheet-topbar {
  position: absolute;
  inset-inline: 0;
  top: calc(var(--safe-top) + 1rem);
  height: 3.75rem;
  padding-inline: clamp(0.75rem, 50vw - 9.25rem, 1.25rem);
  pointer-events: none;
}

.safe-probe {
  position: absolute;
  visibility: hidden;
  height: var(--safe-top);
}

.chrome-wrapper:not(.is-expanded) :deep(.home-topbar-floating) {
  opacity: 0;
  visibility: hidden;
  transition: opacity var(--dur-snap), visibility 0s var(--dur-snap);
}

.nav-dock {
  position: absolute;
  inset-inline: 0;
  bottom: var(--dock-gap);
  bottom: max(var(--dock-gap), calc(var(--viewport-height, 100dvh) - 100svh + var(--dock-gap)));
  display: grid;
  justify-items: center;
  transform: translate3d(0, calc(-1 * var(--dock-lift, 0px)), 0);
}
.moving-dock .nav-dock {
  transition: transform var(--dur-glide) var(--ease-out-soft);
}

/* Keep both indicators centred above the closed dock. */
.dock-status {
  display: flex;
  width: max-content;
  position: absolute;
  inset-inline: 0;
  margin-inline: auto;
  bottom: calc(100% + 0.25rem);
  z-index: 2;
  pointer-events: auto;
}

.saver {
  display: grid;
  place-items: center;
  width: var(--size-l);
  height: var(--size-l);
  color: hsl(var(--aer));
  filter: drop-shadow(0 1px var(--space-1) hsl(var(--compl-background)));
}

.masked-home, .tanaka-mode-toggles button > svg { grid-area: 1 / 1; }
.masked-home {
  width: var(--size-m);
  height: var(--size-m);
  display: grid;
  place-items: center;
}

/* Keep focus on the outgoing Home button from scrolling the avatar off centre. */
.nav-pill {
  overflow: clip;
  font-size: 1.25em;
  height: 3em;
  touch-action: manipulation;
  pointer-events: auto;
  box-shadow: 0 0.25em 2em hsl(var(--compl-background));
}

.nav-dock {
  transition-property: opacity, translate;
  transition-duration: var(--dur-glide);
  transition-timing-function: var(--ease-out-soft);
}
.is-immersive .nav-dock {
  opacity: 0;
  translate: 0 1.5rem;
  pointer-events: none;
  visibility: hidden;
  transition-property: opacity, translate, visibility;
}
.back-mode .nav-pill {
  --default-bg: hsl(var(--accent) / 42%);
  backdrop-filter: blur(6px);
}

.is-searching .nav-pill { touch-action: auto; }
.is-searching .panel { padding-block-end: calc(5rem + var(--safe-top) + 3.75rem); }
/* Search parks no avatar at the top, so its content stays put as the sheet
   expands; the search panel's height relies on it. */
.is-searching .panel > * { transform: none; }

.pill-search-slot {
  display: grid;
  align-items: center;
  width: min(calc(var(--viewport-width, 100vw) - 1.5rem), 25rem);
  height: 100%;
  padding: 0;
}

/* Same gap on every side (60px pill, 44px buttons), so a button's highlight
   is concentric with the pill */
.pill-modes {
  padding: 0.4em;
}
.tanaka-mode-toggles {
  gap: var(--space-1);
}
.tanaka-mode-toggles > button {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
}
/* Override the Home button glyph size for both the monogram and mask. */
.masked-home :deep(.avatar-frame svg) {
  width: 100%;
  height: 100%;
  filter: none;
}

.mode-icon-enter-active, .mode-icon-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft), transform var(--dur-snap) var(--ease-out-soft);
}
.mode-icon-enter-from, .mode-icon-leave-to { opacity: 0; transform: translateX(0.3rem); }

html.reduce-motion .mode-icon-enter-active, html.reduce-motion .mode-icon-leave-active, html.reduce-motion .panel-container, html.reduce-motion .moving-dock .nav-dock { transition: none; }

.pill-avatar {
  height: 3em;
  width: 3em;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
