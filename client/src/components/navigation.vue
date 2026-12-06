<script setup lang="ts">
import { useRouter, type RouteRecordNormalized } from 'vue-router'
import { inject, computed } from 'vue'
import { useUiStore } from '@/stores/ui'
import { useAuthStore } from '@/stores/auth'
import { isMobileKey } from '@/types/symbols'
const isMobile = inject(isMobileKey)

const uiState = useUiStore()
const authStore = useAuthStore()
const router = useRouter()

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

function onPointerMove(e: MouseEvent) {
  if (e.currentTarget instanceof HTMLElement) {
    const targets = e.currentTarget.querySelectorAll('li')
    for (const target of Array.from(targets)) {
      const rect = target.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      target.style.setProperty('--x', `${x}px`)
      target.style.setProperty('--y', `${y}px`)
    }
  }
}
</script>

<template>
  <nav @mousemove="onPointerMove">
    <ul
      class="navigation-list"
      :class="{ linear: !isMobile, stack: isMobile }"
    >
      <li
        v-for="route in navigableRoutes"
        :key="route.name"
        class="navigation-item"
      >
        <router-link
          :to="route.path"
          @click="uiState.close"
        >
          <div class="navigation-item-content">
            <Icon
              :name="route.meta!.nav!.icon"
              thickness="1.5"
            />
            <div class="label">
              {{ route.meta!.title }}
            </div>
          </div>
        </router-link>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.navigation-list {
  margin: 0;
  padding: 0;
  list-style: none;
  color: hsl(var(--neutral-light));
}

.navigation-item {
  --x: 50%;
  --y: 50%;

  position: relative;
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
}

.navigation-item a {
  display: block;
  color: inherit;
  text-decoration: none;
}

.navigation-item a.router-link-active {
  color: hsl(var(--primary-light));
}

.navigation-item-content {
  display: flex;
  align-items: center;
  justify-content: center;
}

/* stack: the icon grid in the Home panel */

.navigation-list.stack {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  max-width: 24rem;
  margin-inline: auto;
  padding-block: 0.5rem;
}

.stack .navigation-item {
  border-radius: var(--radius-m);
  transition: background-color 150ms;
}

.stack .navigation-item:hover,
.stack .navigation-item:has(:focus-visible) {
  background: hsl(var(--neutral-light) / 7%);
}

.stack .navigation-item a:active {
  transform: scale(0.95);
}

.stack .navigation-item-content {
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem 0.25rem;
}

.stack .navigation-item-content .icon {
  width: 2.5rem;
  height: 2.5rem;
}

.stack .label {
  font-size: 0.95rem;
  font-weight: 700;
  white-space: nowrap;
}

/* linear: the desktop header */

.navigation-list.linear {
  display: flex;
  justify-content: center;
  gap: 0.25rem;
}

.linear .navigation-item {
  border-radius: 999px;
  transition: box-shadow 500ms;
}

.linear .navigation-item-content {
  gap: 0.4rem;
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
  font-size: 0.9rem;
  font-weight: 600;
}

/* pointer candy */

.linear .navigation-item:hover {
  box-shadow: inset 0 0 1em hsl(var(--neutral-light) / 20%);
}

.linear .navigation-item::before {
  pointer-events: none;
  position: absolute;
  content: "";
  display: block;
  width: 300%;
  aspect-ratio: 1;
  top: 0;
  left: 0;
  background: radial-gradient(hsl(var(--neutral-light) / 25%), hsl(var(--neutral-light) / 0%) 50%);
  opacity: 0;
  transform: translate(calc(-50% + var(--x)), calc(-50% + var(--y)));
  transition: opacity 500ms;
}

nav:hover .linear .navigation-item::before {
  opacity: 0.5;
}

nav .linear .navigation-item:hover::before {
  transition: opacity 100ms;
  opacity: 1;
}
</style>
