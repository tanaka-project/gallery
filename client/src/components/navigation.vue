<script setup lang="ts">
import { lightingEnabled, reduceMotion } from '@/modules/interfaceSettings'
import { ignite } from '@/modules/ignite'
import { flipAlbum } from '@/modules/flipAlbum'
import { shufflePool } from '@/modules/shufflePool'
import { turnHem } from '@/modules/turnHem'
import { isNavigationFailure, NavigationFailureType, useRoute, useRouter, type RouteLocationRaw, type RouteRecordNormalized } from 'vue-router'
import RecentsLabel from '@/components/recentsLabel.vue'
import { recentsWrites, recording } from '@/modules/activity'
import { lastGalleryMode } from '@/modules/galleryNavigation'
import { inject, computed, ref, watch } from 'vue'
import { Mode, useUiStore } from '@/stores/ui'
import { useAuthStore } from '@/stores/auth'
import { isMobileKey } from '@/types/symbols'
const isMobile = inject(isMobileKey)

const uiState = useUiStore()
const authStore = useAuthStore()
const router = useRouter()
const currentRoute = useRoute()

const recentsTip = computed(() => recording.value.message ? 'Recents · ' + recording.value.message : 'Recents')

// Only one desktop Recents link is rendered by the route loop.
const recents = ref<InstanceType<typeof RecentsLabel>[]>([])

// A first visit waits for the page's activity response. Repeat clicks replay it.
let waitingForReading = false
// Each record Recents takes flashes the microwave in its link.
watch(recentsWrites, () => recents.value[0]?.flash())
watch(() => uiState.meterShift, shift => {
  if (!shift || currentRoute.name !== 'recents' || isMobile?.value || reduceMotion()) return
  recents.value[0]?.play(shift.to, shift)
})
watch(() => uiState.recentsReading, reading => {
  if (reading && waitingForReading && currentRoute.name === 'recents') {
    waitingForReading = false
    recents.value[0]?.play(reading)
  }
})
watch(() => currentRoute.name, name => {
  if (name !== 'recents') waitingForReading = false
})

// On the posts or feed page, the Gallery link refreshes from the newest
// results. On other pages, Gallery returns to whichever mode was used last.
const onPosts = computed(() => currentRoute.name === 'posts')
const onFeed = computed(() => currentRoute.name === 'feed')

function routeTarget(route: RouteRecordNormalized): RouteLocationRaw {
  if (route.name === 'posts' && authStore.isLoggedIn && (onFeed.value || (!onPosts.value && lastGalleryMode.value === 'feed'))) {
    return { name: 'feed' }
  }
  return route.path
}

async function newestPosts() {
  const query = { ...currentRoute.query }
  delete query.page
  // Read by the grid when it starts the search again, so the saved position is dropped.
  uiState.postsFresh = true
  const failure = await router.replace({ name: 'posts', query })
  if (isNavigationFailure(failure, NavigationFailureType.duplicated)) uiState.retryPosts()
  else if (failure) uiState.postsFresh = false
}

function activate(event: MouseEvent, route: RouteRecordNormalized) {
  uiState.close()
  // RouterLink's own click handler runs first and has already prevented the
  // default, so this checks the button and modifiers itself.
  const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
  if (route.name === 'posts' && onPosts.value && plain) {
    event.preventDefault()
    void newestPosts()
    return
  }
  if (route.name === 'posts' && onFeed.value && plain) {
    event.preventDefault()
    window.scrollTo(0, 0)
    uiState.retryPosts()
    return
  }
  if (isMobile?.value || reduceMotion() || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  if (route.name === 'recents') {
    const reading = currentRoute.name === 'recents' && uiState.recentsReading
    waitingForReading = !reading
    if (reading) recents.value[0]?.play(reading)
    return
  }
  playIcon(event.currentTarget as HTMLElement)
}

// Home is kept alive. Replay only the current tile as the sheet settles,
// without invoking the link's navigation or search side effects.
const grid = ref<HTMLElement>()
watch(() => uiState.mode, (mode, _, onCleanup) => {
  if (mode !== Mode.Home || !isMobile?.value || reduceMotion()) return
  const timer = setTimeout(() => {
    const link = grid.value?.querySelector<HTMLElement>('.stack .router-link-active, .stack .is-active')
    if (link?.isConnected && !reduceMotion()) playIcon(link)
  }, 320)
  onCleanup(() => clearTimeout(timer))
}, { immediate: true })

function playIcon(link: HTMLElement) {
  const icon = link.querySelector('svg')
  if (icon?.classList.contains('favorite-star')) ignite(link, 'menu')
  if (icon?.classList.contains('posts-icon')) turnHem(icon)
  if (icon?.classList.contains('album-icon')) flipAlbum(icon)
  if (icon?.classList.contains('pools-icon')) shufflePool(icon)
  if (icon?.classList.contains('recents-icon') && lightingEnabled()) {
    icon.querySelector('.charge')?.animate([
      { opacity: 0 }, { opacity: .35, offset: .47 }, { opacity: 1, offset: .82 }, { opacity: 0 }
    ], 450)
  }
  icon?.querySelectorAll('.preference-thumb').forEach((slider, index) => {
    slider.getAnimations().forEach(animation => animation.cancel())
    slider.animate([
      { transform: 'translateY(0)' },
      { transform: `translateY(${index ? -4 : 4}px)` },
      { transform: 'translateY(0)' }
    ], { duration: 720, delay: index * 75, easing: 'ease-in-out' })
  })
}

function getOrder(route: RouteRecordNormalized): number {
  const { meta } = route
  if (meta?.nav?.order) {
    return meta.nav.order
  }
  return Infinity
}

function hasAccessPermission(route: RouteRecordNormalized): boolean {
  const { meta } = route
  if (meta?.nav?.authOnly) {
    return authStore.isLoggedIn
  }
  return true
}

const navigableRoutes = computed(() =>
  router.getRoutes()
    .filter((route) => route.meta?.nav && !route.aliasOf)
    .filter(hasAccessPermission)
    .sort((a, b) => getOrder(a) - getOrder(b))
)

</script>

<template>
  <nav ref="grid">
    <ul
      v-thumb:sun="'.navigation-item:has(> .router-link-active, > .is-active)'"
      class="navigation-list"
      :class="{ linear: !isMobile, stack: isMobile }"
      data-spotlight
    >
      <li
        v-for="route in navigableRoutes"
        :key="route.name"
        class="navigation-item"
      >
        <router-link
          class="nav-link"
          :class="{ 'is-active': route.name === 'posts' && onFeed }"
          :data-tip="route.name === 'recents' ? recentsTip : route.name === 'posts' && onPosts ? 'Newest posts' : route.name === 'posts' && onFeed ? 'Refresh feed' : route.meta.title"
          :data-shortcut="route.name === 'posts' ? 'go-gallery' : 'go-' + String(route.name)"
          :to="routeTarget(route)"
          @click="activate($event, route)"
          :aria-label="route.name === 'recents' ? recentsTip : undefined"
        >
          <div v-if="route.name === 'recents' && !isMobile" class="navigation-item-content label">
            <RecentsLabel ref="recents" />
          </div>
          <div v-else class="navigation-item-content">
            <svg v-if="route.meta.nav?.icon === 'page-posts'" class="icon posts-icon"
              viewBox="0 0 24 24" fill="none" stroke-width="1.5" aria-hidden="true">
              <use class="still" href="#icon-page-posts" />
              <clipPath id="posts-window"><use href="#posts-frame" /></clipPath>
              <g class="turn" opacity="0">
                <g clip-path="url(#posts-window)" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
                  <path class="lining" />
                  <path class="fabric" stroke="none" fill="currentColor" opacity=".4" />
                  <path class="hem" />
                  <path class="folds" />
                </g>
                <use href="#posts-frame" />
              </g>
            </svg>
            <svg v-else-if="route.meta.nav?.icon === 'page-albums'" class="icon album-icon"
              viewBox="0 0 24 24" fill="none" stroke-width="1.5" aria-hidden="true">
              <defs>
                <path id="album-cover" d="M3.5 17.85V7C3.5 3 4.5 2 8.5 2H15.5C19.5 2 20.5 3 20.5 7V15H6.35C4.78 15 3.5 16.28 3.5 17.85Z" />
                <mask id="album-opening" maskUnits="userSpaceOnUse" x="-4" y="-16" width="40" height="44">
                  <rect x="-4" y="-16" width="40" height="44" fill="white" />
                  <use class="cover" href="#album-cover" fill="black" />
                </mask>
                <mask id="album-pages" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
                  <rect width="24" height="24" fill="white" />
                  <rect class="photo" opacity="0" x="-4.5" y="-10.5" width="9" height="10" fill="black" />
                </mask>
              </defs>
              <g mask="url(#album-opening)">
                <use href="#album-block" mask="url(#album-pages)" />
                <path class="photo" opacity="0" fill="currentColor" fill-rule="evenodd"
                  d="M-5 -11H5V0H-5ZM-3.5 -9.5H3.5V-3H-3.5Z" />
              </g>
              <g class="cover">
                <use href="#album-cover" stroke="currentColor" stroke-linejoin="round" />
                <path d="M11 2L14.5 15M12 7.5L4 9.5" stroke="currentColor" stroke-linecap="round" />
              </g>
              <use href="#album-edge" />
            </svg>
            <svg v-else-if="route.meta.nav?.icon === 'page-pools'" class="icon pools-icon"
              viewBox="0 0 24 24" fill="currentColor" stroke-width="1.5" aria-hidden="true">
              <mask id="pool-behind" maskUnits="userSpaceOnUse" x="-12" y="-12" width="48" height="48">
                <rect x="-12" y="-12" width="48" height="48" fill="white" />
                <use class="pool-front" href="#pool-picture" fill="black" color="black" />
              </mask>
              <g mask="url(#pool-behind)">
                <use class="pool-back" href="#pool-picture" fill-opacity=".4" />
              </g>
              <use class="pool-front" href="#pool-picture" fill-opacity="0" />
            </svg>
            <FavoriteStar v-else-if="route.meta.nav?.icon === 'page-favorites'" menu class="icon" />
            <RecentsIcon v-else-if="route.name === 'recents'" class="icon recents-icon" />
            <Icon v-else :name="route.meta!.nav!.icon" />
            <div class="label">
              {{ route.meta!.title }}
            </div>
          </div>
        </router-link>
      </li>
      <!-- In the Home sheet's grid, Preferences is the last tile; the desktop
           header keeps it in the account popout. -->
      <li v-if="isMobile" class="navigation-item">
        <router-link
          class="nav-link"
          data-tip="Preferences"
          data-shortcut="go-preferences"
          :to="{ name: 'profile/preference' }"
          @click="uiState.close"
        >
          <div class="navigation-item-content">
            <!-- Keep the rails fixed at the ends while the two thumbs travel. -->
            <svg class="icon preference-sliders" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
              <g class="preference-thumb">
                <path d="M6.5 -2V5M6.5 15V22" />
                <rect x="3.5" y="5" width="6" height="10" rx="2" />
              </g>
              <g class="preference-thumb">
                <path d="M17.5 2V9M17.5 19V26" />
                <rect x="14.5" y="9" width="6" height="10" rx="2" fill="currentColor" fill-opacity=".4" />
              </g>
            </svg>
            <div class="label">Preferences</div>
          </div>
        </router-link>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.preference-sliders { clip-path: inset(calc(100% * 1.25 / 24) 0); }
.album-icon, .pools-icon { overflow: visible; }
.pool-front, .pool-back { transform-origin: 14.47px 11px; }
.pool-back { transform: translate(-5.4px, 2.2px) rotate(-31deg) scale(.97); }
.cover { transform-origin: 3.5px 15px; }

.navigation-list {
  position: relative;
  margin: 0;
  padding: 0;
  list-style: none;
  color: hsl(var(--neutral-light));
}

.navigation-item {
  -webkit-tap-highlight-color: transparent;
}

.nav-link {
  display: block;
}

.navigation-item-content {
  display: flex;
  align-items: center;
  justify-content: center;
}

/* stack: the icon grid in the Home panel; the sun sits under the current
   tile, as in the header. */

.navigation-list.stack {
  /* The sun sits inside the tile, under its label */
  --sun-lift: 9px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
  max-width: 24rem;
  margin-inline: auto;
  padding-block: 0.5rem;
}

.stack .nav-link {
  border-radius: var(--radius-m);
}

.stack .navigation-item-content {
  flex-direction: column;
  gap: var(--space-3);
  padding: 1rem 0.25rem;
}

.stack .navigation-item-content .icon {
  width: 2.5rem;
  height: 2.5rem;
}

.stack .label {
  font-size: var(--type-control-l);
  font-weight: 700;
  white-space: nowrap;
}

/* linear: the desktop header, with the sun under the current page */

.navigation-list.linear {
  display: flex;
  justify-content: center;
  gap: var(--space-1);
  padding-block-end: 0.45rem;
}

.linear .nav-link {
  border-radius: 999px;
}

.linear .navigation-item-content {
  gap: var(--space-2);
  padding: 0.55rem 0.85rem;
  filter:
    drop-shadow(0 0.15rem 0.4rem hsl(var(--compl-background)))
    drop-shadow(0 0 0.2rem hsl(var(--compl-background) / 60%));
}

.linear .navigation-item-content .icon {
  width: 1.25rem;
  height: 1.25rem;
}

.linear .label {
  font-size: var(--type-control-l);
  font-weight: 700;
}
</style>
