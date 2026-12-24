<script setup lang="ts">
import { dockLift, easeOutExpo, expoOut } from '@/modules/motion'
import { reduceMotion } from '@/modules/interfaceSettings'
import { nextTick, onMounted, onBeforeUnmount, ref, computed, watch } from 'vue'
import { useEventListener, useMediaQuery } from '@vueuse/core'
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
const showActions = ref(false)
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

const standalone = useMediaQuery('(display-mode: standalone)')
const browserDock = computed(() => !standalone.value && CSS.supports('-webkit-touch-callout', 'none'))

// Retain the same panel geometry through the closing transition.
const fullSearch = computed(() => route.name !== 'pools'
  && uiState.activePanelMode === Mode.Search)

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
const movingDock = ref(false)
const morphDuration = 520
const homeTravel = 760
const tapExit = 460
const coastExit = 340
const homeExit = ref<'tap' | 'coast' | null>(null)
let coasting = false
let lastTop = 0
let lastTime = 0
let coastSpeed = 0
const searchTravel = 400
const listTravel = 760
const listOffset = 288
const sheetMotion = {
  '--search-travel': searchTravel + 'ms',
  '--home-travel': homeTravel + 'ms',
  '--sheet-expo': easeOutExpo,
  '--home-dock': dockLift,
}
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
    root.style.setProperty('--viewport-height', height + 'px')
    root.style.setProperty('--viewport-width', width + 'px')
    root.style.setProperty('--viewport-y', y + 'px')
    root.style.setProperty('--viewport-x', x + 'px')
    if (fullSearch.value && searching.value) {
      root.classList.toggle('keyboard-space', document.documentElement.clientHeight - height > 120)
      const nextStop = content.offsetTop
      if (nextStop !== peek) {
        const pulled = gesture ? Math.max(0, peek - sheet.scrollTop) : 0
        cancelSettle()
        peek = nextStop
        sheet.scrollTop = Math.max(0, peek - pulled)
      }
    }
  }

  const panelTop = content.offsetTop - Math.max(0, sheet.scrollTop)
  const expansion = Math.max(0, Math.min(1, 1 - panelTop / 200))
  root.style.setProperty('--panel-expansion', String(expansion))
  // Keep the hidden dock aligned for a close from any scroll position.
  const gap = dock.value ? parseFloat(getComputedStyle(dock.value).bottom) || 0 : 34
  const home = uiState.mode === Mode.Home
  const dockHeight = dock.value?.offsetHeight ?? 60
  const distanceToRest = height - panelTop - gap - (home ? dockHeight / 2 : dockHeight)
  const lift = home ? Math.max(0, distanceToRest) : 0
  // Fully expanded, the avatar parks just below the status bar.
  const safeTop = safeProbe.value?.offsetHeight ?? 0
  const ceiling = safeTop + 16
  showActions.value = home && panelTop <= ceiling
  // Distance the rows have travelled past the avatar's sticky threshold.
  if (home) content.style.setProperty('--home-overlap', Math.max(0, ceiling + dockHeight / 2 - panelTop) + 'px')
  dock.value?.style.setProperty('--dock-lift', Math.min(lift, Math.max(0, height - gap - dockHeight - ceiling)) + 'px')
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

// Start the list with the sheet and let it coast after the sheet stops.
// Scroll real rows so a finger can take over at their current position.
let listFrame = 0
function stopListGlide() {
  cancelAnimationFrame(listFrame)
  listFrame = 0
}

function glideSearchList() {
  stopListGlide()
  const list = panel.value?.querySelector<HTMLElement>('.sp-mobile .sp-scroll')
  if (!list) return
  if (reduceMotion()) {
    list.scrollTop = list.scrollHeight
    return
  }
  let start: number | undefined
  function step(now: number) {
    if (!list?.clientHeight || !searching.value) return
    start ??= now
    const elapsed = now - start
    const end = list.scrollHeight - list.clientHeight
    const progress = Math.min(1, elapsed / listTravel)
    if (end > 0) list.scrollTop = end - Math.min(listOffset, end) * (1 - expoOut(progress))
    if (progress < 1 && (end > 0 || elapsed < 160)) listFrame = requestAnimationFrame(step)
  }
  listFrame = requestAnimationFrame(step)
}

function openSheet() {
  const sheet = container.value
  if (!sheet || !chrome.value) return
  if (fullSearch.value && panel.value) {
    lastViewport = ''
    layout()
    peek = panel.value.offsetTop
    sheet.scrollTop = peek
    layout()
    glideSearchList()
    return
  }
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
  coasting = false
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

function dismissBackdrop() {
  if (uiState.mode === Mode.Home) homeExit.value = 'tap'
  uiState.close()
}

function stopDockTransition() {
  clearTimeout(dockTimer)
  movingDock.value = false
}

watch(isOpen, (open) => {
  stopListGlide()
  if (open) homeExit.value = null
  let duration = 360
  // Capture the exposed part before Vue changes the open layout. A sheet
  // scrolled past its top still needs to clear the entire viewport.
  const sheet = container.value
  if (!open && sheet && panel.value && activePanel.value === Home) {
    const top = panel.value.offsetTop - Math.max(0, sheet.scrollTop)
    const inset = Math.max(0, Math.min(top, sheet.clientHeight))
    sheet.style.setProperty('--exit-inset', inset + 'px')
    if (homeExit.value) {
      const tap = homeExit.value === 'tap'
      duration = tap ? tapExit : coastExit
      // Match the initial slope to the remaining scroll speed, not the
      // original flick. Cap it so a fast fling cannot overshoot the dock.
      const speed = performance.now() - lastTime < 80 ? coastSpeed : 0
      const slope = Math.min(2, speed * duration / Math.max(1, sheet.clientHeight - inset))
      chrome.value?.style.setProperty('--exit-duration', duration + 'ms')
      chrome.value?.style.setProperty('--exit-curve', tap
        ? 'cubic-bezier(.24, .38, .25, 1)'
        : `cubic-bezier(.3, ${.3 * slope}, .32, 1)`)
    }
  }
  clearTimeout(dockTimer)
  movingDock.value = !reduceMotion()
  if (movingDock.value) {
    if (open && uiState.mode === Mode.Home) duration = homeTravel
    if (open && fullSearch.value) duration = searchTravel
    dockTimer = setTimeout(stopDockTransition, duration + (homeExit.value ? 40 : 0))
  }
})

watch(isOpen, (open) => {
  cancelSettle()
  gesture = undefined
  coasting = false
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
    layout()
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
  if (fullSearch.value) {
    const distance = peek - top
    return distance >= Math.min(120, peek * 0.3) || (releaseSpeed > 0.65 && distance >= 36)
  }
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
    if (coasting && uiState.mode === Mode.Home) {
      // The scroll event can beat the queued layout by a frame. Align the
      // hidden dock with the sticky avatar before the return transition.
      layout()
      dock.value?.getBoundingClientRect()
      homeExit.value = 'coast'
    }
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
  coasting = false
  const point = event.touches[0]
  if (!point) return
  // Freeze the handoff decision for this touch, even if the list
  // reaches its boundary while the finger is still down.
  if (fullSearch.value && event.target instanceof Element) {
    const list = event.target.closest<HTMLElement>('.sp-scroll, .sp-terms, .sp-criteria')
    if (list) list.classList.toggle('at-start', list.scrollTop <= 1)
  }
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
  coasting = event.type === 'touchend' && top >= peek - 1 && uiState.mode === Mode.Home
  lastTop = top
  lastTime = performance.now()
  coastSpeed = 0
  if (event.type === 'touchend' && top < peek - 1) settleSheet()
  else scheduleSettle()
}

function wheel() {
  coasting = false
  cancelSettle()
  stopDockTransition()
  userScrolled = true
  releaseSpeed = 0
  scheduleSettle()
}

function sheetScroll() {
  queueLayout()
  const top = container.value?.scrollTop ?? peek
  if (coasting && isOpen.value) {
    const now = performance.now()
    coastSpeed = Math.max(0, lastTop - top) / Math.max(1, now - lastTime)
    lastTime = now
    lastTop = top
  }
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
  stopListGlide()
  cancelSettle()
  stopDockTransition()
  cancelAnimationFrame(layoutFrame)
  if (priorOverflow !== undefined) document.body.style.overflow = priorOverflow
})
</script>

<template>
  <header ref="chrome" :style="sheetMotion" class="chrome-wrapper"
    :class="{ 'coast-exit': homeExit === 'coast' && !isOpen, 'home-exit': homeExit && !isOpen, 'moving-dock': movingDock, 'home-morph': activePanel === Home, 'avatar-on-sheet': dockMode === Mode.Home, 'full-search': fullSearch, 'browser-dock': browserDock, 'back-mode': backMode, 'is-searching': searching, 'is-open': isOpen, 'has-actions': showActions, 'is-immersive': uiState.immersive && !isOpen }"
    @pointerdown.capture="stopListGlide" @wheel.capture.passive="stopListGlide" @keydown.capture="stopListGlide"
    @input.capture="stopListGlide" @keydown.esc="!$event.defaultPrevented && uiState.close()">
    <div ref="safeProbe" class="safe-probe" aria-hidden="true" />
    <!-- collapsible bottom panel -->
    <div ref="container" class="panel-container" :inert="!isOpen" :aria-hidden="!isOpen" @scroll.passive="sheetScroll"
      @scrollend="settleSheet" @touchstart.passive="touchStart" @touchmove.passive="touchMove"
      @touchend.passive="touchEnd" @touchcancel.passive="touchEnd" @wheel.passive="wheel">
      <div class="panel-pad" aria-hidden="true" @click="dismissBackdrop" />
      <!-- A zero-height sibling leaves panel.offsetTop and the scroll range
           unchanged. Its center travels with the sheet until it parks. -->
      <div v-if="activePanel === Home" class="avatar-anchor" aria-hidden="true">
        <div class="sheet-avatar">
          <Avatar :masked="privateSession" />
        </div>
      </div>
      <div ref="panel" class="panel">
        <keep-alive>
          <component :is="activePanel" v-bind="activePanel === Search ? { inputTarget: '#mobile-search-pill' } : {}" />
        </keep-alive>
      </div>
    </div>
    <!-- Account actions and browsing toggles, beside the parked avatar -->
    <div id="mobile-sheet-topbar" class="sheet-topbar" />
    <!-- nav-pill -->
    <div ref="dock" class="nav-dock">
      <div v-show="!isOpen" class="dock-status">
        <Transition name="sync-indicator">
          <RouterLink v-if="dataSaver" class="saver" :to="settingsLink('offline', 'network', 'saver')"
            aria-label="Data saver is on" data-tip="Data saver is on">
            <Icon name="mode-saver" size="1.6rem" />
          </RouterLink>
        </Transition>
        <SyncStatus @open="openSyncSummary" />
      </div>
      <PillContainer class="nav-pill" :active="dockMode" :resize-duration="activePanel === Home ? morphDuration : 300">
        <PillItem :mode="Mode.Closed" class="pill-modes">
          <div class="tanaka-mode-toggles on-gradient">
            <button type="button" class="button button-quiet button-icon"
              :aria-label="privateSession ? 'Home menu · Private session' : 'Home menu'"
              :aria-expanded="uiState.mode === Mode.Home"
              @click="uiState.mode = uiState.mode === Mode.Home ? Mode.Closed : Mode.Home">
              <Transition name="disguise">
                <span v-if="privateSession" class="masked-home" aria-hidden="true">
                  <Avatar masked />
                </span>
                <Icon v-else name="mode-home" />
              </Transition>
            </button>
            <button ref="searchTrigger" type="button" class="button button-quiet button-icon" :aria-label="actionLabel"
              :data-tip="actionLabel" :data-shortcut="onPost ? 'close' : inPreferences ? undefined : 'search'"
              @click="dockAction">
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
  --sheet-duration: var(--dur-glide);
  --sheet-curve: var(--ease-out-soft);
  --dock-gap: max(2.125rem, calc(var(--safe-bottom) + 0.5rem));
}

/* A transformed ancestor would bind the fixed dock to the JS viewport. */
.chrome-wrapper:not(.is-open) {
  transform: none;
}

/* Keep the sheet mounted through its exit. At rest Safari should see
   only the actual controls, without a viewport-sized fixed box. */
.browser-dock:not(.is-open, .moving-dock) {
  display: contents;
}

.browser-dock:not(.is-open, .moving-dock)> :not(.nav-dock) {
  display: none;
}

.browser-dock .nav-dock {
  z-index: var(--z-chrome);
}

.browser-dock:not(.is-open) .nav-dock {
  width: max-content;
  margin-inline: auto;
}

/* Most travel happens early. Keep the final pixels on the same curve. */
.home-morph.is-open {
  --sheet-duration: var(--home-travel);
}

.full-search.is-open {
  --sheet-duration: var(--search-travel);
}

@supports (transition-timing-function: linear(0, 1)) {
  .full-search.is-open, .home-morph.is-open {
    --sheet-curve: var(--sheet-expo);
  }
  .home-morph.is-open {
    --dock-curve: var(--home-dock);
  }
}

.chrome-wrapper.home-morph.is-open .nav-dock {
  bottom: var(--mobile-dock-gap);
}

.chrome-wrapper:not(.is-open) .nav-dock {
  position: fixed;
  bottom: var(--mobile-dock-gap);
}

.panel-container {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  overflow-anchor: none;
  overscroll-behavior-y: contain;
  transform: translate3d(0, 100%, 0);
  transition: transform var(--sheet-duration) var(--sheet-curve);
}

.home-exit {
  --sheet-duration: var(--exit-duration);
  --sheet-curve: var(--exit-curve);
}

/* During inertial dismissal replace the scroll offset with the same
   visible spacer height. Unlike hidden, clip has no scroll position for
   late momentum updates to move. Keep taps on their existing scroll path. */
.home-exit .panel-container { overflow-y: hidden; }
.coast-exit .panel-container { overflow: clip; }
.coast-exit .panel-pad { height: var(--exit-inset); }

/* Leave just enough travel beyond the edge to clear the panel shadow. */
.home-morph.moving-dock:not(.is-open) .panel-container {
  transform: translate3d(0, calc(100% - var(--exit-inset, 0px) + var(--space-5)), 0);
}

.is-open .panel-container {
  pointer-events: auto;
  transform: translate3d(0, 0, 0);
}

/* Home opens halfway. Reset its starting position only after the
   full-height exit has cleared, including when closing from deep scroll. */
.chrome-wrapper:not(.is-open, .moving-dock) .panel-container {
  display: none;
}

@starting-style {
  .chrome-wrapper.is-open .panel-container {
    transform: translate3d(0, 100%, 0);
  }

  .chrome-wrapper.home-morph.is-open .panel-container {
    transform: translate3d(0, 50%, 0);
  }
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
    linear-gradient(to bottom,
      hsl(var(--compl-dark) / 85%),
      hsl(var(--compl-dark)) calc(40svh * (1 - var(--panel-expansion, 0))));
  margin-inline: auto;
  width: 100%;
  border-radius: calc(var(--radius-m) * (1 - var(--panel-expansion, 0))) calc(var(--radius-m) * (1 - var(--panel-expansion, 0))) 0 0;
  padding-inline: 1.25rem;
  padding-block: 2rem;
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

/* Keep the real pill for the opening/closing morph. */
.chrome-wrapper {
  --park-center: calc(var(--safe-top) + var(--space-4) + var(--mobile-dock-height) / 2);
}

.avatar-anchor {
  position: sticky;
  top: var(--park-center);
  height: 0;
  z-index: 1;
  pointer-events: none;
  visibility: hidden;
}

.sheet-avatar {
  position: relative;
  width: var(--mobile-dock-height);
  height: var(--mobile-dock-height);
  margin-inline: auto;
  translate: 0 -50%;
  font-size: 1.25em;
}

.avatar-on-sheet:not(.moving-dock) .avatar-anchor {
  visibility: visible;
}

.avatar-on-sheet:not(.moving-dock) .nav-dock,
.avatar-on-sheet:not(.moving-dock) .nav-dock :deep(.pill-item.is-active) {
  visibility: hidden;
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

.chrome-wrapper:not(.has-actions) :deep(.home-topbar-floating) {
  opacity: 0;
  visibility: hidden;
  transition: opacity var(--dur-snap), visibility 0s var(--dur-snap);
}

.chrome-wrapper:not(.has-actions) :deep(.home-topbar-floating > *) {
  pointer-events: none;
}

html:not(.reduce-motion) .sheet-topbar :deep(.home-topbar-floating > *) {
  transition: translate var(--dur-glide) var(--ease-out-soft);
}

html:not(.reduce-motion) .chrome-wrapper:not(.has-actions) :deep(.home-topbar-floating > :first-child) {
  translate: var(--space-5) 0;
}

html:not(.reduce-motion) .chrome-wrapper:not(.has-actions) :deep(.home-topbar-floating > :last-child) {
  translate: calc(-1 * var(--space-5)) 0;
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
  transition: transform var(--sheet-duration) var(--dock-curve, var(--sheet-curve));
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

.masked-home,
.tanaka-mode-toggles button>svg {
  grid-area: 1 / 1;
}

.masked-home {
  width: var(--size-m);
  height: var(--size-m);
  display: grid;
  place-items: center;
}

/* Keep focus on the outgoing Home button from scrolling the avatar off centre. */
.nav-dock .nav-pill {
  box-shadow: none;
  overflow: clip;
  font-size: 1.25em;
  height: var(--mobile-dock-height);
  touch-action: manipulation;
  pointer-events: auto;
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

.is-searching .nav-pill {
  touch-action: auto;
}

.is-searching .panel {
  padding-block-end: calc(5rem + var(--safe-top) + 3.75rem);
}

/* Search parks no avatar at the top, so its content stays put as the sheet
   expands; the search panel's height relies on it. */
.is-searching .panel>* {
  transform: none;
}

/* One viewport of travel, then one viewport of content. The input
   and the reserved bottom row share the same inset. */
.full-search {
  --search-gap: var(--mobile-dock-gap);
}

.full-search.keyboard-space {
  --search-gap: var(--space-2);
}

.full-search.is-open .nav-dock {
  bottom: var(--search-gap);
}

.full-search .panel-pad {
  height: 100%;
}

.full-search .panel {
  height: 100%;
  padding-block: calc(var(--safe-top) + var(--space-5)) calc(var(--mobile-dock-height) + var(--search-gap) + var(--space-3));
}

.full-search .panel::before {
  content: '';
  position: absolute;
  top: calc(var(--safe-top) + var(--space-4));
  inset-inline: 0;
  margin-inline: auto;
  width: var(--size-m);
  height: var(--space-1);
  border-radius: var(--radius-s);
  background: currentColor;
  opacity: 0.4;
  pointer-events: none;
}

@media (display-mode: standalone) {
  .full-search .panel::before {
    translate: 0 100%;
  }
}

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

.tanaka-mode-toggles>button {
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

.mode-icon-enter-active,
.mode-icon-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft), transform var(--dur-snap) var(--ease-out-soft);
}

.mode-icon-enter-from,
.mode-icon-leave-to {
  opacity: 0;
  transform: translateX(0.3rem);
}

html.reduce-motion .mode-icon-enter-active,
html.reduce-motion .mode-icon-leave-active,
html.reduce-motion .panel-container,
html.reduce-motion .moving-dock .nav-dock {
  transition: none;
}

/* Keep the sheet glide independent. Let the pill narrow past its resting
   width and rebound while the photo grows into the center. */
html:not(.reduce-motion) .home-morph .nav-pill {
  --morph-curve: cubic-bezier(.36, 0, .22, 1.15);
  transition-timing-function: var(--morph-curve);
}

@supports (transition-timing-function: linear(0, 1)) {
  html:not(.reduce-motion) .home-morph .nav-pill {
    --morph-curve: linear(0, .035 8%, .16 17%, .48 30%, .82 43%, 1 54%, 1.075 64%, 1.055 73%, .993 90%, 1);
  }
}

html:not(.reduce-motion) .home-morph :is(.pill-avatar, .pill-modes) {
  transform: none;
  transition: opacity var(--dur-snap) ease-out, visibility 0s var(--dur-snap);
}

html:not(.reduce-motion) .home-morph :is(.pill-avatar, .pill-modes).is-active {
  transition: opacity var(--dur-glide) ease-in-out, visibility 0s;
  transition-delay: 80ms, 0s;
}

/* The outgoing pane was hidden behind the sticky avatar. Make it
   paint immediately on handoff, even though it is already inert. */
html:not(.reduce-motion) .home-morph .pill-avatar:not(.is-active) {
  visibility: visible;
  transition: opacity var(--dur-glide) ease-in-out;
}

html:not(.reduce-motion) .home-morph .pill-avatar :deep(.avatar-frame) {
  scale: .58;
  transition: scale var(--pill-duration) var(--morph-curve);
}

html:not(.reduce-motion) .home-morph .pill-avatar.is-active :deep(.avatar-frame) {
  scale: 1;
}

.pill-avatar {
  height: 3em;
  width: 3em;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
