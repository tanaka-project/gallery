<script setup lang="ts">
import { dataSaver, privateSession } from '@/modules/browsing'
import { computed, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'
import { useUiStore, Mode } from '@/stores/ui'
import { useRoute, useRouter } from 'vue-router'
import { useSignOut } from '@/modules/signOut'
import { plainClick, returnToGallery } from '@/modules/galleryNavigation'
import { appearanceWanted } from '@/modules/galleryLayout'
import { reduceMotion } from '@/modules/interfaceSettings'
import { animateKey, mountKey } from '@/modules/flyKey'
import { offlineStatus, visibleAttention, visibleSyncState } from '@/modules/offlineStatus'
import { syncHeadline } from '@/modules/syncText'

const authStore = useAuthStore()
const uiState = useUiStore()
const route = useRoute()
const router = useRouter()
const { pending: signingOut, error: signOutError, signOut } = useSignOut()

const hasSidebar = computed(() => route.name === 'posts' || route.name === 'feed' || route.name === 'favorites' || route.name === 'album' || route.name === 'pools')

const keyIcon = ref<SVGSVGElement>()

function toggleUi(mode: Mode) {
  if (mode === Mode.Search && hasSidebar.value) {
    uiState.close()
    document.querySelector<HTMLElement>('#gallery-settings input[aria-label="Add tag"], .pool-search input')?.focus()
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

// Popouts behave like menus: navigation, Escape and clicks elsewhere dismiss them.
// The gallery always shows its search column, so search reads as active there
// unless the pins popout covers it. Elsewhere it is active only while open.
const searchVisible = computed(() => hasSidebar.value ? uiState.mode !== Mode.Home : uiState.mode === Mode.Search)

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
  if (!event.target.closest('.modal, .tanaka-mode-toggles, .account-chip, .sync-indicator')) uiState.close()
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
          :aria-expanded="uiState.mode == Mode.Home"
          @click="toggleUi(Mode.Home)"
        >
          <Icon name="mode-pin" />
        </button>
        <button
          type="button"
          class="button button-quiet button-icon"
          :aria-expanded="hasSidebar ? undefined : uiState.mode == Mode.Search"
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

    <Modal :active="uiState.mode == Mode.Home" :dock="[0, 0]">
      <section class="pins-popout" aria-label="Pinned searches">
        <div class="pins-popout-head">
          <h2 class="popout-title">Pins</h2>
          <RouterLink
            v-if="authStore.isLoggedIn"
            class="button button-quiet button-s pins-feed-link"
            :to="{ name: 'feed' }"
            @click="uiState.close"
          >
            Feed <Icon name="ui-layout" />
          </RouterLink>
        </div>
        <Pins v-if="authStore.isLoggedIn" />
        <div v-else class="pins-signin">
          <p class="page-subtitle">Sign in to pin searches.</p>
          <RouterLink class="button button-primary" data-tip="Sign in" data-shortcut="go-account" :to="{ name: 'signin', query: { redirect: route.fullPath } }">Sign in</RouterLink>
        </div>
      </section>
    </Modal>
    <Modal v-if="!hasSidebar" :active="uiState.mode == Mode.Search" :dock="[0, 0]">
      <UiPanelSearch />
    </Modal>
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

.pins-popout-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin: 0 0 1rem;
}

.pins-popout-head .popout-title {
  margin: 0;
}

.pins-feed-link {
  color: hsl(var(--link));
}

.pins-feed-link.router-link-active {
  background: var(--fill-tint);
}

.popout-title {
  margin: 0 0 1rem;
  font-size: var(--type-title);
  font-weight: 800;
}

.pins-signin {
  display: grid;
  justify-items: center;
  gap: var(--space-4);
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
