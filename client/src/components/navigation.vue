<script setup lang="ts">
import routes from '~pages'
import { RouteRecordRaw } from 'vue-router'
import { inject, computed } from 'vue'
import { useUiStore } from '@/stores/ui'
import { useAuthStore } from '@/stores/auth'
import { isMobileKey } from '@/types/symbols'
const isMobile = inject(isMobileKey)

const uiState = useUiStore()
const authStore = useAuthStore()

function getOrder(route: RouteRecordRaw): number {
  const { meta } = route
  if (meta?.nav?.order) {
    return meta.nav.order
  }
  return Infinity
}

function hasAccessPermission(route: RouteRecordRaw): boolean {
  const { meta } = route
  if (meta?.nav?.authOnly) {
    return authStore.isLoggedIn
  }
  return true
}

const navigableRoutes = computed(() =>
  routes
    .filter((route) => route.meta?.nav)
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
  display: grid;
  grid-template-columns: repeat(3, auto);
  padding: 1em;
  gap: 1em;
  justify-content: center;
  margin: 0;
  list-style: none;
  color: hsl(var(--neutral-light));
}

.navigation-item {
  --x: 50%;
  --y: 50%;

  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.25em 0.5em;
  border-radius: 999em;
  overflow: hidden;
  transition: box-shadow 500ms;
  -webkit-tap-highlight-color: transparent;
  z-index: 1;
}

.stack .navigation-item {
  width: 8ch;
  border-radius: 1em;
}

.navigation-item a {
  color: inherit;
  text-decoration: none;
  display: block;
  width: 100%;
  height: 100%;
}

.navigation-item a.router-link-active {
  color: hsl(var(--primary-text));
}

.navigation-item-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 0.5rem;
}

.stack .navigation-item-content .icon {
  height: 2.5em;
  margin-block-end: 1em;
}

.navigation-item-content .label {
  font-size: 0.85em;
}

/* linear */

.navigation-list.linear {
  display: flex;
  padding-block: 0;
}

.linear .navigation-item-content {
  flex-direction: row;
  filter:
    drop-shadow(0 0.15rem 0.4rem hsl(var(--compl-background)))
    drop-shadow(0 0       0.2rem hsl(var(--compl-background) / 60%));
}

.linear .navigation-item-content .icon {
  height: 1.5em;
  margin-inline-end: 0.25em;
}

.linear .navigation-item-content .label {
  font-size: 0.95em;
}

/* pointer candy */

.navigation-item:hover {
  box-shadow: inset 0 0 1em hsl(var(--neutral-light) / 20%);
}

.navigation-item::before {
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

nav:hover .navigation-item::before {
  opacity: 0.5;
}

nav .navigation-item:hover::before {
  transition: opacity 100ms;
  opacity: 1;
}
</style>