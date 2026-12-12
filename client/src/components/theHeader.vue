<script setup lang="ts">
import { computed, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'
import { useUiStore, Mode } from '@/stores/ui'
import { useRoute, useRouter } from 'vue-router'
import { useSignOut } from '@/modules/signOut'
import { plainClick, returnToGallery } from '@/modules/galleryNavigation'
import backIcon from '@/assets/gallery/back.svg'

const authStore = useAuthStore()
const uiState = useUiStore()
const route = useRoute()
const router = useRouter()
const { pending: signingOut, error: signOutError, signOut } = useSignOut()

function toggleUi(mode: Mode) {
  if (mode === Mode.Search && route.name === 'posts') {
    uiState.close()
    document.querySelector<HTMLElement>('#gallery-settings input[aria-label="Add tag"]')?.focus()
    return
  }
  if (mode != uiState.mode) {
    uiState.mode = mode
  } else {
    uiState.close()
  }
}

// Popouts behave like menus: navigation, Escape and clicks elsewhere dismiss them.
// The gallery always shows its search column, so search reads as active there
// unless the pins popout covers it. Elsewhere it is active only while open.
const searchVisible = computed(() => route.name === 'posts' ? uiState.mode !== Mode.Home : uiState.mode === Mode.Search)

const onPost = computed(() => route.name === 'post')
const galleryLink = computed(() => ({ name: 'posts', query: route.query }))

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
      <div v-thumb="'.mode-toggle-active'" class="tanaka-mode-toggles on-gradient">
        <button
          type="button"
          class="button button-quiet mode-toggle-activatable"
          :class="{ 'mode-toggle-active': uiState.mode == Mode.Home }"
          aria-label="Pinned searches"
          data-tip="Pinned searches"
          :aria-expanded="uiState.mode == Mode.Home"
          @click="toggleUi(Mode.Home)"
        >
          <Icon name="mode-pin" />
        </button>
        <button
          type="button"
          class="button button-quiet mode-toggle-activatable"
          :class="{ 'mode-toggle-active': searchVisible }"
          :aria-expanded="route.name === 'posts' ? undefined : uiState.mode == Mode.Search"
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
              <img :src="backIcon" alt="">
            </a>
          </RouterLink>
        </div>
      </div>
    </Transition>
    </div>
    <Navigation />
    <div class="auth">
      <SyncStatus class="header-sync" :expanded="uiState.mode == Mode.Account" @open="toggleUi(Mode.Account)" />
      <button
        v-if="authStore.isLoggedIn"
        type="button"
        class="trigger trigger-large glass account-chip"
        data-tip="Account" data-shortcut="go-account"
        :aria-expanded="uiState.mode == Mode.Account"
        @click="toggleUi(Mode.Account)"
      >
        <span class="account-avatar"><Avatar /></span>
        {{ authStore.username }}
      </button>
      <button v-if="!authStore.isLoggedIn" class="button button-icon button-quiet account-chip"
        aria-label="Guest profile and preferences" :aria-expanded="uiState.mode === Mode.Account" @click="toggleUi(Mode.Account)">
        <Icon name="page-preferences" size="1.4rem" />
      </button>
      <RouterLink v-if="!authStore.isLoggedIn" class="button button-primary" data-tip="Sign in" data-shortcut="go-account" :to="{ name: 'signin' }">
        Sign in
      </RouterLink>
    </div>

    <Modal :active="uiState.mode == Mode.Home" :dock="[0, 0]">
      <section class="pins-popout" aria-label="Pinned searches">
        <h2 class="popout-title">Pins</h2>
        <Pins v-if="authStore.isLoggedIn" />
        <div v-else class="pins-signin">
          <p class="page-subtitle">Sign in to pin searches.</p>
          <RouterLink class="button button-primary" data-tip="Sign in" data-shortcut="go-account" :to="{ name: 'signin', query: { redirect: route.fullPath } }">Sign in</RouterLink>
        </div>
      </section>
    </Modal>
    <Modal v-if="route.name !== 'posts'" :active="uiState.mode == Mode.Search" :dock="[0, 0]">
      <UiPanelSearch />
    </Modal>
    <Modal :active="uiState.mode == Mode.Account" :dock="[100, 0]" width="19rem">
      <section v-if="authStore.isLoggedIn" class="account-popout" aria-label="Account">
        <div class="account-popout-avatar"><Avatar /></div>
        <h2 class="account-name grad-type">{{ authStore.username }}</h2>
        <p class="page-subtitle">{{ authStore.user?.email }}</p>
        <SyncSummary class="account-sync" />
        <ProfilePreferences />
        <div class="account-actions">
          <RouterLink class="button button-quiet" to="/help">Help</RouterLink>
          <button type="button" class="button button-quiet button-danger" :disabled="signingOut" @click="signOut">Sign out</button>
        </div>
        <p v-if="signOutError" class="notice notice-error" role="alert">{{ signOutError }}</p>
      </section>
      <section v-else class="account-popout" aria-label="Connection">
        <SyncSummary />
        <ProfilePreferences />
        <RouterLink class="button button-primary button-block account-guest-signin" :to="{ name: 'signin', query: { redirect: route.fullPath } }">Sign in</RouterLink>
      </section>
    </Modal>
  </header>
</template>

<style scoped>
.widescreen-header {
  position: fixed;
  z-index: 999;
  width: 100%;
  height: var(--header-height);
  display: grid;
  align-items: center;
  justify-content: space-between;
  grid-template-columns: repeat(3, 1fr);
  box-sizing: border-box;
  padding: 0.75rem 1.25rem;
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
  gap: 0.5rem;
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

.tanaka-mode-toggles {
  gap: 0.15rem;
  margin: 0.3rem;
  flex-wrap: nowrap;
  min-width: max-content;
}

.mode-toggle-activatable {
  padding-inline: 0.85rem;
}

/* The open mode inverts on the pill, like a selection */
.mode-toggle-active {
  --_fill: hsl(var(--neutral-light));
  --_layer: transparent;
  --_lip: var(--lit-inverted-lip);
  --_drop: var(--lit-inverted-drop);
  color: hsl(var(--primary-dark));
}

.has-thumb > .mode-toggle-active {
  --_fill: transparent;
  --_lip: transparent;
  --_drop: transparent;
}

.mode-toggle-active :deep(svg) {
  filter: none;
}

.auth {
  height: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
}

/* The 36px avatar sits 4px inside the 44px chip on every side */
.trigger.account-chip {
  gap: 0.6rem;
  padding: 0.25rem 1rem 0.25rem 0.25rem;
}

.account-avatar {
  width: 2.25rem;
  height: 2.25rem;
}

.popout-title {
  margin: 0 0 1rem;
  font-size: var(--type-title);
  font-weight: 800;
}

.pins-signin {
  display: grid;
  justify-items: center;
  gap: 1rem;
}

.account-popout {
  display: grid;
  justify-items: center;
  gap: 0.35rem;
  width: 100%;
}

.account-popout-avatar {
  width: 4.5rem;
  height: 4.5rem;
  margin-block-end: 0.5rem;
  border-radius: 50%;
  box-shadow: 0 0 0 4px hsl(var(--surface)), 0 0 0 6px hsl(var(--primary-light) / 50%);
}

.account-name {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}

.account-sync {
  margin-block-start: 1rem;
}

.account-guest-signin {
  margin-block-start: 0.75rem;
}

/* The connection icon sits just left of the account, a little apart */
.auth :deep(.header-sync) {
  margin-inline-end: 0.35rem;
}

.account-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
  width: 100%;
  margin-block-start: 1rem;
  padding-block-start: 0.75rem;
  border-top: 1px solid hsl(var(--line));
}
</style>
