<script setup lang="ts">
import { dataSaver, privateSession } from '@/modules/browsing'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'
import { useUiStore, Mode } from '@/stores/ui'
import { useRoute, useRouter } from 'vue-router'
import { useSignOut } from '@/modules/signOut'
import { plainClick, returnToGallery } from '@/modules/galleryNavigation'
import { appearanceWanted } from '@/modules/galleryLayout'
import { reduceMotion } from '@/modules/interfaceSettings'
import { animateKey, mountKey } from '@/modules/flyKey'
import { springEnter, springLeave } from '@/modules/motion'
import { offlineStatus, visibleAttention, visibleSyncState } from '@/modules/offlineStatus'
import { syncHeadline } from '@/modules/syncText'

const authStore = useAuthStore()
const uiState = useUiStore()
const route = useRoute()
const router = useRouter()
const { pending: signingOut, error: signOutError, signOut } = useSignOut()

const mounted = ref(false)
onMounted(() => { mounted.value = true })

const hasSidebar = computed(() =>
  route.name === 'posts' || route.name === 'feed' || route.name === 'favorites' || route.name === 'album' || route.name === 'pools'
)
const isSearchColumnRoute = computed(() =>
  route.name === 'posts' || route.name === 'favorites' || route.name === 'album'
)
const defaultPanel = computed<Mode.Home | Mode.Search | null>(() =>
  route.name === 'feed' ? Mode.Home : hasSidebar.value ? Mode.Search : null
)
const dockPanelOpen = computed(() =>
  !uiState.immersive && (hasSidebar.value || uiState.mode === Mode.Home || uiState.mode === Mode.Search)
)
let lastDockSearch = defaultPanel.value !== Mode.Home
const dockShowingSearch = computed(() => {
  if (!dockPanelOpen.value) return lastDockSearch
  const next = hasSidebar.value
    ? (uiState.mode === Mode.Home || uiState.mode === Mode.Search
        ? uiState.mode === Mode.Search
        : defaultPanel.value === Mode.Search)
    : uiState.activePanelMode === Mode.Search
  lastDockSearch = next
  return next
})

// Spring enter/leave applies only to the floating popout on non-sidebar pages;
// docking and undocking across routes switches immediately with the page.
let panelWasDocked = hasSidebar.value
watch(hasSidebar, (_, before) => {
  panelWasDocked = Boolean(before)
}, { flush: 'sync' })

function enterDockPanel(el: Element, done: () => void) {
  if (hasSidebar.value) {
    done()
    return
  }
  springEnter(el, done)
}

function leaveDockPanel(el: Element, done: () => void) {
  if (panelWasDocked || hasSidebar.value) {
    panelWasDocked = false
    done()
    return
  }
  springLeave(el, done)
}

const keyIcon = ref<SVGSVGElement>()

function focusDockedSearch() {
  void nextTick(() => {
    const field = document.querySelector<HTMLElement>('#gallery-settings input[aria-label="Add tag"], #gallery-settings .pool-search input')
    if (field && !field.closest('[inert]')) field.focus({ preventScroll: true })
  })
}

function toggleUi(mode: Mode) {
  if (hasSidebar.value && (mode === Mode.Home || mode === Mode.Search)) {
    if (mode === defaultPanel.value) {
      uiState.close()
      if (mode === Mode.Search) focusDockedSearch()
      return
    }
    if (uiState.mode === mode) {
      uiState.close()
    } else {
      uiState.mode = mode
      if (mode === Mode.Search) focusDockedSearch()
    }
    return
  }
  if (mode != uiState.mode) {
    uiState.mode = mode
    if (mode === Mode.Account && !authStore.isLoggedIn && !reduceMotion() && keyIcon.value) {
      animateKey(keyIcon.value, { float: false })
    }
  } else {
    uiState.close()
  }
}

// On sidebar pages the docked column always shows either Pins or Search, so one
// of the two pill buttons reads as active. Elsewhere they open the floating panel.
const activeDockedPanel = computed<Mode.Home | Mode.Search | null>(() => {
  if (!hasSidebar.value) return null
  if (uiState.mode === Mode.Home || uiState.mode === Mode.Search) return uiState.mode
  return defaultPanel.value
})
const pinsVisible = computed(() => hasSidebar.value ? activeDockedPanel.value === Mode.Home : uiState.mode === Mode.Home)
const searchVisible = computed(() => hasSidebar.value ? activeDockedPanel.value === Mode.Search : uiState.mode === Mode.Search)

const onPost = computed(() => route.name === 'post')
const showOptions = computed(() => appearanceWanted.value && !onPost.value)
const galleryLink = computed(() => ({ name: 'posts', query: route.query }))
const accountTip = computed(() => {
  if (uiState.mode === Mode.Account) return 'Close account menu'
  const base = authStore.isLoggedIn ? 'Account' : 'Sign in, preferences and help'
  return [base, privateSession.value && 'Private session', dataSaver.value && 'Data saver',
    visibleAttention.value && syncHeadline(visibleSyncState.value)].filter(Boolean).join(' · ')
})

function backToGallery(event: MouseEvent) {
  if (!plainClick(event)) return
  event.preventDefault()
  void returnToGallery(router, route)
}

watch(() => route.fullPath, () => { if (uiState.isOpen) uiState.close() })
useEventListener(document, 'keydown', (event: KeyboardEvent) => {
  if (event.key === 'Escape' && !event.defaultPrevented && uiState.isOpen) uiState.close()
})
useEventListener(document, 'pointerdown', (event: PointerEvent) => {
  if (!uiState.isOpen || !(event.target instanceof Element)) return
  if (!event.target.closest('.modal, .dock-popout, #gallery-settings, .tanaka-mode-toggles, .account-chip, .sync-indicator')) uiState.close()
})
</script>

<template>
  <header class="widescreen-header" :class="{ 'header-flush': Boolean(route.meta.flushHeader) }">
    <div class="header-blur" aria-hidden="true">
      <div v-for="i in 6" :key="i" :style="{ '--i': i - 1 }" />
    </div>
    <div class="header-start">
    <div class="tanaka-floating-pill tanaka-floating-pill-flex-layout">
      <div v-thumb="'[aria-expanded=true], [aria-pressed=true]'" class="tanaka-mode-toggles on-gradient">
        <button
          type="button"
          class="button button-quiet button-icon"
          aria-label="Pinned searches"
          data-tip="Pinned searches"
          :aria-expanded="hasSidebar ? undefined : pinsVisible"
          :aria-pressed="hasSidebar ? pinsVisible : undefined"
          @click="toggleUi(Mode.Home)"
        >
          <Icon name="mode-pin" />
        </button>
        <button
          type="button"
          class="button button-quiet button-icon"
          :aria-expanded="hasSidebar ? undefined : searchVisible"
          :aria-pressed="hasSidebar ? searchVisible : undefined"
          aria-label="Open search"
          data-tip="Search" data-shortcut="search"
          @click="toggleUi(Mode.Search)"
        >
          <Icon name="mode-search" />
        </button>
      </div>
    </div>
    <Transition name="header-back">
      <div v-if="onPost" class="tanaka-floating-pill header-back">
        <div class="tanaka-mode-toggles on-gradient">
          <RouterLink v-slot="{ href }" :to="galleryLink" custom>
            <a class="button button-quiet button-icon" :href="href" aria-label="Back to posts" data-tip="Back to posts" data-shortcut="close" @click="backToGallery">
              <Icon name="ui-arrow-left" />
            </a>
          </RouterLink>
        </div>
      </div>
    </Transition>
    </div>
    <Navigation />
    <div class="auth">
      <GalleryOptions v-if="showOptions" />
      <button
        type="button"
        class="trigger trigger-large glass account-chip"
        :class="{ 'has-sync': visibleAttention || dataSaver, 'with-options': showOptions }"
        :aria-label="accountTip"
        :data-tip="accountTip"
        data-shortcut="go-account"
        :aria-expanded="uiState.mode == Mode.Account"
        @click="toggleUi(Mode.Account)"
      >
        <span class="account-avatar" aria-hidden="true">
          <Transition name="disguise">
            <Icon v-if="uiState.mode === Mode.Account && authStore.isLoggedIn" name="ui-chevron-left" class="close-account" />
            <Avatar v-else-if="authStore.isLoggedIn" :masked="privateSession" />
          </Transition>
          <svg v-if="!authStore.isLoggedIn" ref="keyIcon" class="account-key" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <g :ref="mountKey" class="flying-key" />
          </svg>
        </span>
        <span class="account-label" :class="{ muted: privateSession }">{{ authStore.isLoggedIn ? authStore.username : 'Account' }}</span>
        <span class="account-sync saver" :class="{ 'is-active': dataSaver }" aria-hidden="true">
          <span class="account-sync-inner"><Icon name="mode-saver" /></span>
        </span>
        <span class="account-sync" :class="{ 'is-active': visibleAttention }" :data-sync="visibleSyncState" aria-hidden="true">
          <span class="account-sync-inner"><SyncGlyph :state="visibleSyncState" :busy="offlineStatus.syncing" /></span>
        </span>
      </button>
    </div>

    <Teleport v-if="mounted" to=".modal-mount">
      <Transition :css="false" @enter="enterDockPanel" @leave="leaveDockPanel">
        <aside
          v-show="dockPanelOpen"
          id="gallery-settings"
          class="dock-popout glass-rim"
          :class="{ 'is-docked': hasSidebar }"
          :aria-label="dockShowingSearch ? 'Search' : 'Pinned searches'"
        >
          <div class="dock-popout-track" :class="{ 'is-search': dockShowingSearch }">
            <div class="dock-popout-pane" :inert="!dockPanelOpen || dockShowingSearch">
              <PinsPanel :active="dockPanelOpen && !dockShowingSearch" :docked-feed="route.name === 'feed'" show-all />
            </div>
            <div class="dock-popout-pane" :inert="!dockPanelOpen || !dockShowingSearch">
              <div v-if="route.name === 'pools'" class="pool-column">
                <PoolSearch @search="uiState.close" />
                <GalleryAppearance pool-previews />
              </div>
              <SearchPanel v-else :column="isSearchColumnRoute" @search="uiState.close" />
            </div>
          </div>
        </aside>
      </Transition>
    </Teleport>
    <Modal :active="uiState.mode == Mode.Account" :dock="[100, 0]" width="21rem">
      <section class="account-popout" aria-label="Profile">
        <div v-if="authStore.isLoggedIn" class="account-identity">
          <div class="account-popout-avatar"><Avatar :masked="privateSession" /></div>
          <div>
            <h2 class="account-name grad-type">{{ authStore.username }}</h2>
            <p v-if="authStore.user?.email" class="page-subtitle">{{ authStore.user.email }}</p>
          </div>
          <button type="button" class="button button-quiet button-icon sign-out" aria-label="Sign out"
            data-tip="Sign out" :disabled="signingOut" @click="signOut">
            <Icon name="page-sign-out" />
          </button>
        </div>
        <SyncSummary />
        <div class="account-controls">
          <ProfilePreferences />
          <BrowsingToggles />
        </div>
        <RouterLink v-if="!authStore.isLoggedIn" class="button button-primary" :to="{ name: 'signin', query: { redirect: route.fullPath } }">Sign in</RouterLink>
        <p v-if="signOutError" class="notice notice-error" role="alert">{{ signOutError }}</p>
        <AccountFooter />
      </section>
    </Modal>
  </header>
</template>

<style scoped>
.widescreen-header {
  position: fixed;
  z-index: var(--z-chrome);
  width: 100%;
  /* The header starts under the status bar, as the layout below it assumes
     (--header-height + --safe-top in App.vue). */
  height: calc(var(--header-height) + var(--safe-top));
  display: grid;
  align-items: center;
  justify-content: space-between;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  column-gap: var(--space-3);
  box-sizing: border-box;
  padding: calc(0.75rem + var(--safe-top)) 1.25rem 0.75rem;
  background: linear-gradient(to bottom, hsl(var(--compl-background)), transparent);
}

/* Progressive blur: each layer doubles the radius of the one below it and shows
   through a mask band that overlaps its neighbours, so the steps blend into a
   blur that grows toward the top edge. The layers sit behind the header content
   as siblings of the controls, never as their ancestor, because a masked or
   filtered ancestor would cut the controls' own backdrop blur off from the page. */
.header-blur {
  --steps: 6;
  --band: calc(100% / (var(--steps) + 1));
  position: absolute;
  z-index: -1;
  inset: 0 0 auto;
  /* Run past the header so the weakest blur fades out over the content below.
     Pages that pin content right under the header set `flushHeader` in their
     route meta, and the blur then ends at the header's edge instead. */
  height: calc(100% + var(--header-overhang));
  pointer-events: none;
}

.header-blur > div {
  position: absolute;
  inset: 0;
  backdrop-filter: blur(calc(0.5px * pow(2, var(--i))));
  mask-image: linear-gradient(
    to top,
    transparent calc(var(--i) * var(--band)),
    black calc((var(--i) + 1) * var(--band)),
    black calc((var(--i) + 2) * var(--band)),
    transparent calc((var(--i) + 3) * var(--band))
  );
}

.header-flush .header-blur {
  height: 100%;
}

/* The strongest layer stays opaque up to the top edge. */
.header-blur > div:last-child {
  mask-image: linear-gradient(
    to top,
    transparent calc(var(--i) * var(--band)),
    black calc((var(--i) + 1) * var(--band))
  );
}

.header-start {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  justify-self: start;
}

/* The pill hugs its buttons with the same gap on every side, so the
   highlight and the pill stay concentric. */
.tanaka-floating-pill {
  height: auto;
}

/* A one-button pill: the same gradient and inset as the mode pill, round. */
.header-back img {
  width: 1.25rem;
  height: 1.25rem;
  filter: drop-shadow(0 0 0.5em hsl(var(--accent)));
}

.header-back-enter-active,
.header-back-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft), transform var(--dur-glide) var(--ease-out-soft);
}

.header-back-enter-from,
.header-back-leave-to {
  opacity: 0;
  transform: translateX(-0.75rem) scale(0.8);
}

html.reduce-motion .header-back-enter-active,
html.reduce-motion .header-back-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}

html.reduce-motion .header-back-enter-from,
html.reduce-motion .header-back-leave-to {
  transform: none;
}

.auth {
  width: 100%;
  min-width: 0;
  height: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  container-type: inline-size;
  container-name: header-auth;
}

/* The 36px avatar/key slot sits 4px inside the 44px chip on every side. */
.trigger.account-chip {
  gap: 0;
  padding: 0.25rem 0.9rem 0.25rem 0.25rem;
  min-width: 0;
}

.trigger.account-chip.has-sync {
  padding-inline-end: 0.7rem;
}

.account-avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
}

.account-avatar > * { grid-area: 1 / 1; }

.account-key {
  display: block;
  width: 1.45rem;
  height: 1.45rem;
  overflow: visible;
  color: hsl(var(--neutral-light));
}

.account-label {
  margin-inline-start: var(--space-2);
  max-width: 10rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-label.muted { color: hsl(var(--text-muted)); }

.saver { --sync-tone: hsl(var(--aer)); }

.account-sync {
  display: grid;
  grid-template-columns: 0fr;
  color: var(--sync-tone);
  opacity: 0;
  transition: grid-template-columns var(--dur-glide) var(--ease-out-soft), opacity var(--dur-snap) var(--ease-out-soft);
}

.account-sync.is-active {
  grid-template-columns: 1fr;
  opacity: 1;
}

.account-sync-inner {
  display: grid;
  place-items: center;
  min-width: 0;
  overflow: hidden;
  padding-inline-start: 0;
  transform: scale(0.6);
  transition: padding-inline-start var(--dur-glide) var(--ease-out-soft), transform var(--dur-glide) var(--ease-out-soft);
}

.account-sync.is-active .account-sync-inner {
  padding-inline-start: var(--space-2);
  transform: none;
}

.account-sync-inner > svg {
  width: 1.35rem;
  height: 1.35rem;
}

html.reduce-motion .account-sync,
html.reduce-motion .account-sync-inner {
  transition: none;
}

@container header-auth (max-width: 24rem) {
  .trigger.account-chip.with-options .account-label { display: none; }
  .trigger.account-chip.with-options { padding-inline-end: 0.25rem; }
  .trigger.account-chip.with-options.has-sync { padding-inline-end: 0.7rem; }
}

@container header-auth (max-width: 14rem) {
  .account-label { display: none; }
  .trigger.account-chip { padding-inline-end: 0.25rem; }
  .trigger.account-chip.has-sync { padding-inline-end: 0.7rem; }
}

/* Single unified left panel: floats with shadow on non-sidebar pages and
   docks in place with zero shadow on gallery/sidebar pages. */
.dock-popout {
  position: absolute;
  inset-inline-start: var(--space-5);
  inset-block-start: var(--header-overhang);
  box-sizing: border-box;
  width: min(var(--dock-width, 19.5rem), calc(100vw - 2 * var(--space-5)));
  height: calc(100dvh - var(--header-bottom) - var(--header-overhang) - 0.5rem);
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  transition: box-shadow var(--dur-glide) var(--ease-out-soft);
  overflow: clip;
  pointer-events: all;
  transform-origin: 0% 0%;
}

.dock-popout.is-docked {
  box-shadow: none;
}

.dock-popout-track {
  display: flex;
  width: 200%;
  height: 100%;
  transform: translateX(0);
  transition: transform var(--dur-glide) var(--ease-out-soft);
}

.dock-popout-track.is-search {
  transform: translateX(-50%);
}

html.reduce-motion .dock-popout,
html.reduce-motion .dock-popout-track {
  transition: none;
}

.dock-popout-pane {
  box-sizing: border-box;
  flex: 0 0 50%;
  width: 50%;
  height: 100%;
  min-width: 0;
  padding: 1.25rem;
  overflow: hidden;
}

.dock-popout-pane :deep(.sp-column),
.dock-popout-pane :deep(.sp-box) {
  position: static;
  height: 100%;
  padding: 0;
  border-radius: 0;
  background: none;
}

.pool-column {
  box-sizing: border-box;
  display: grid;
  align-content: start;
  gap: var(--space-4);
  height: 100%;
  margin-inline: calc(var(--space-2) * -1);
  padding-inline: var(--space-2);
  padding-block: var(--space-1);
  overflow-y: auto;
  color: hsl(var(--neutral-light));
}

.pool-column :deep(.search-title) {
  justify-self: start;
  font-size: var(--type-title);
}

.popout-title {
  margin: 0 0 1rem;
  font-size: var(--type-title);
  font-weight: 800;
}

.account-popout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
}

.account-identity {
  text-align: start;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-2) 0 var(--space-2) var(--space-2);
  overflow-wrap: anywhere;
}

.account-popout-avatar {
  width: 3rem;
  height: 3rem;
  border-radius: 50%;
  box-shadow: 0 0 0 4px hsl(var(--surface)), 0 0 0 6px hsl(var(--primary-light) / 50%);
}

.account-name {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}

.account-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-2);
}

.close-account {
  width: 1.5rem;
  height: 1.5rem;
  rotate: 90deg;
}

.sign-out:is(:hover, :focus-visible) { color: hsl(var(--danger)); }
</style>
