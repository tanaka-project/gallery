<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue'
import { isMobileKey } from './types/symbols'
import { useMediaQuery } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import LoosePostPeek from '@/components/loosePostPeek.vue'
import { appearanceWanted } from '@/modules/galleryLayout'
const auth = useAuthStore()
const galleries = ['PoolIndex', 'PoolGallery', 'PostsGallery', 'FeedGallery', 'RecentsGallery', 'FavoritesGallery', 'AlbumGallery', 'SharedAlbumGallery']
// Kept grids hold one account's posts. Signing out or into another account
// drops them; the account arriving at startup or a guest signing in keeps
// the page that is open.
const account = ref(0)
watch(() => auth.user?.id, (next, previous) => { if (previous !== undefined && next !== previous) account.value++ })
const uiState = useUiStore()
const isMobileScreen = useMediaQuery('(max-width: 1024px)')

// Only change UI mode if panels are closed
// to prevent data loss ex. on orientation change
let lastMobileState = isMobileScreen.value
const isMobile = computed(() => {
  if (!uiState.isOpen) {
    lastMobileState = isMobileScreen.value
  }
  return lastMobileState
})

provide(isMobileKey, isMobile)

const skipLink = ref<HTMLAnchorElement>()

// Promote the skip link into the top layer only for keyboard focus so it
// clears the header and stays invisible otherwise.
function showSkipLink() {
  const el = skipLink.value
  if (!el || typeof el.showPopover !== 'function' || !el.matches(':focus-visible')) return
  try {
    if (!el.matches(':popover-open')) el.showPopover()
  } catch {
    // Ignore when disconnected or unsupported.
  }
}

function hideSkipLink() {
  const el = skipLink.value
  if (!el || typeof el.hidePopover !== 'function') return
  try {
    if (el.matches(':popover-open')) el.hidePopover()
  } catch {
    // Ignore when disconnected or unsupported.
  }
}

// The skip link goes to the grid's current post where there is a grid,
// otherwise to the page's heading.
function skipToContent() {
  hideSkipLink()
  const tile = document.querySelector<HTMLElement>('main .post-masonry [data-tile][tabindex="0"]')
  const target = tile ?? document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('main')
  if (!target) return
  if (!tile && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: Boolean(tile) })
  if (tile) tile.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <a
    ref="skipLink"
    class="skip-link glass-rim"
    popover="manual"
    href="#content"
    @focus="showSkipLink"
    @blur="hideSkipLink"
    @click.prevent="skipToContent"
  >Skip to content</a>
  <SignInDialog />
  <RecoveryCodes />
  <TheMobileInterface v-if="isMobile" />
  <!-- On the phone the appearance control sits in the corner beside the dock. -->
  <GalleryOptions v-if="isMobile && appearanceWanted" />
  <TheHeader v-if="!isMobile" />
  
  <main
    id="content"
    class="safe-area"
    :class="{ 'safe-area-widescreen': !isMobile }"
  >
    <RouterView v-slot="{ Component }">
      <!-- Grids stay alive so a post returns into its tile, drawn where it
           was. The cache belongs to one account and goes with it. -->
      <KeepAlive :key="account" :include="galleries">
        <component :is="Component" />
      </KeepAlive>
    </RouterView>
  </main>
  <div class="modal-mount" />
  <VaultUnlock v-if="auth.user" />
  <ReverseSearchDrop />
  <LoosePostPeek />
  <ShortcutLayer />
  <TourGuide />
  <AppTooltip />
  <div
    class="status-bar-shade"
    aria-hidden="true"
  />
  <svg class="gradient-defs" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="tanaka-sunset-fill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="hsl(6 84% 75%)" />
        <stop offset="1" stop-color="hsl(355 75% 66%)" />
      </linearGradient>
    </defs>
  </svg>
</template>

<style>
:root {
}

@media (min-width: 1025px) {
  html { scrollbar-gutter: stable; }
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

::view-transition-group(tanaka-post-image) {
  animation-duration: 330ms;
  animation-timing-function: var(--ease-out-soft);
}

::view-transition-old(tanaka-post-image),
::view-transition-new(tanaka-post-image) {
  height: 100%;
  object-fit: cover;
}

/* Every z-index in the page content stays inside it (see --z-popout). */
main {
  position: relative;
  isolation: isolate;
  min-height: 100svh;
}

.safe-area {
  padding-block-start: var(--safe-top);
  padding-block-end: var(--safe-bottom);
}

/* The header's padding counts toward the full-height minimum, so short
   pages fit the window without a scroll. */
.safe-area-widescreen {
  box-sizing: border-box;
  padding-block-start: var(--header-height);
  padding-block-start: calc(var(--header-height) + var(--safe-top));
}

.modal-mount {
  pointer-events: none;
  position: fixed;
  z-index: var(--z-popout);
  inset: 0;
  inset-block-start: var(--header-height);
  inset-block-start: var(--safe-top);
  inset-block-start: calc(var(--header-height) + var(--safe-top));
}

/* Only holds the favorite star's gradient; fixed so it adds no height */
.gradient-defs {
  position: fixed;
  width: 0;
  height: 0;
  overflow: hidden;
}

.status-bar-shade {
  pointer-events: none;
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: var(--safe-top);
  background: linear-gradient(to bottom, hsl(var(--compl-background)), transparent);
}
</style>
