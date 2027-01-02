<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { feedQueryFor, feedRatingsFromQuery } from '@/modules/feed'
import { ratingOptions, type SearchRating } from '@/modules/searchQuery'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const props = withDefaults(
  defineProps<{
    active?: boolean
    dockedFeed?: boolean
    showAll?: boolean
  }>(),
  {
    active: true,
    dockedFeed: false,
    showAll: false
  }
)

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const uiState = useUiStore()
const id = useId()

// Mount Pins lazily so pages whose default panel is Search do not fetch pin
// previews until the user actually slides over to Pins.
const everActive = ref(props.active)
watch(() => props.active, (on) => {
  if (on) everActive.value = true
}, { immediate: true })

const allRatings = ratingOptions.map((option) => option.value) as SearchRating[]
const ratings = computed(() => feedRatingsFromQuery(route.query))
const hasRatingFilter = computed(() => Boolean(ratings.value))
const activeRatings = computed<SearchRating[]>({
  get: () => ratings.value ?? [...allRatings],
  set: (next) => {
    void router.replace({ name: 'feed', query: feedQueryFor(next) })
  }
})

function resetRatings() {
  void router.replace({ name: 'feed', query: { rating: undefined } })
}

const scrollBox = ref<HTMLElement>()
const scrollInner = ref<HTMLElement>()

function syncScrollFade(el: HTMLElement | undefined) {
  if (!el) return
  const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const size = parseFloat(getComputedStyle(el).getPropertyValue('--fade-size')) * rootSize || 0
  const max = el.scrollHeight - el.clientHeight
  if (max <= 1 || size <= 0) {
    el.style.setProperty('--fade-start', '0px')
    el.style.setProperty('--fade-end', '0px')
    return
  }
  const top = Math.max(0, Math.min(max, el.scrollTop))
  const start = top <= 1 ? 0 : Math.min(size, top)
  const remaining = max - top
  const end = remaining <= 1 ? 0 : Math.min(size, remaining)
  el.style.setProperty('--fade-start', `${start}px`)
  el.style.setProperty('--fade-end', `${end}px`)
}

let fadeFrame = 0
function scheduleFade() {
  if (fadeFrame) return
  fadeFrame = requestAnimationFrame(() => {
    fadeFrame = 0
    syncScrollFade(scrollBox.value)
  })
}

useEventListener(scrollBox, 'scroll', scheduleFade, { passive: true })
useResizeObserver(scrollBox, scheduleFade)
useResizeObserver(scrollInner, scheduleFade)
watch([scrollBox, () => props.active], () => {
  void nextTick(() => syncScrollFade(scrollBox.value))
}, { immediate: true })
</script>

<template>
  <section class="pins-panel" aria-label="Pinned searches">
    <div class="pins-panel-head">
      <h2 class="pins-panel-title grad-type">Pins</h2>
      <RouterLink
        v-if="authStore.isLoggedIn && !dockedFeed"
        class="button button-m button-quiet pins-feed-link"
        data-tip="Feed"
        data-shortcut="go-feed"
        :to="{ name: 'feed' }"
      >
        Feed <Icon name="ui-layout" />
      </RouterLink>
    </div>

    <div ref="scrollBox" class="pins-panel-scroll">
      <div ref="scrollInner" class="pins-panel-scroll-inner">
        <Pins v-if="authStore.isLoggedIn && everActive" :active="active" :show-all="showAll" />
        <div v-else-if="!authStore.isLoggedIn" class="pins-signin">
          <p class="page-subtitle">Sign in to pin searches.</p>
          <RouterLink
            class="button button-primary"
            data-tip="Sign in"
            data-shortcut="go-account"
            :to="{ name: 'signin', query: { redirect: route.fullPath } }"
          >Sign in</RouterLink>
        </div>
      </div>
    </div>

    <Transition name="pins-footer">
      <div v-if="dockedFeed && authStore.isLoggedIn" class="pins-panel-footer">
        <div class="pins-panel-rating">
          <div class="pins-panel-rating-head">
            <span :id="`${id}-rating`" class="tag-category-title">Rating</span>
            <button
              v-if="hasRatingFilter"
              type="button"
              class="button button-quiet button-s"
              @click="resetRatings"
            >Reset</button>
          </div>
          <RatingStrip v-model="activeRatings" kind="include" :labelledby="`${id}-rating`" />
        </div>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.pins-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  height: 100%;
  min-height: 0;
  color: hsl(var(--neutral-light));
  text-align: start;
}

.pins-panel-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: var(--size-m);
}

.pins-panel-title {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}

.pins-feed-link {
  margin-inline-end: calc(var(--inset-m) * -1);
}

.pins-panel-scroll {
  --fade-size: 2.5rem;
  flex: 1 1 auto;
  height: 0;
  min-height: 5rem;
  margin-inline: calc(var(--space-2) * -1);
  padding-inline: var(--space-2);
  padding-block: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scroll-padding-block: var(--fade-size);
  mask:
    linear-gradient(black, black) no-clip subtract,
    linear-gradient(to bottom, black, transparent) 0 0 / 100% var(--fade-start, 0px) no-repeat no-clip,
    linear-gradient(to bottom, transparent, black) 0 100% / 100% var(--fade-end, 0px) no-repeat no-clip;
}

.pins-panel-scroll-inner {
  min-width: 0;
}

.pins-signin {
  display: grid;
  justify-items: center;
  gap: var(--space-3);
  padding-block: var(--space-4);
  text-align: center;
}

.pins-panel-footer {
  flex: none;
  padding-block-start: var(--space-3);
  border-block-start: 1px solid hsl(var(--line));
}

.pins-panel-rating {
  display: grid;
  gap: var(--space-2);
}

.pins-panel-rating-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  height: var(--size-s);
}

.pins-footer-enter-active,
.pins-footer-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft), transform var(--dur-glide) var(--ease-out-soft);
}

.pins-footer-enter-from,
.pins-footer-leave-to {
  opacity: 0;
  transform: translateY(0.75rem);
}

html.reduce-motion .pins-footer-enter-active,
html.reduce-motion .pins-footer-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}

html.reduce-motion .pins-footer-enter-from,
html.reduce-motion .pins-footer-leave-to {
  transform: none;
}
</style>
