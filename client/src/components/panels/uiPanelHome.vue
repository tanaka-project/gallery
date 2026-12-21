<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { Mode, useUiStore } from '@/stores/ui'
import { useSignOut } from '@/modules/signOut'
import { attention } from '@/modules/offlineStatus'
import { devMode } from '@/modules/devMode'

// Mobile Home sheet. Desktop splits this into the pins and account popouts in the header.
const authStore = useAuthStore()
const uiState = useUiStore()
const { pending: signingOut, error: signOutError, signOut } = useSignOut()
</script>

<template>
  <div class="home-panel">
    <!-- Help and Sign Out flank the avatar parked at the top of the expanded
         sheet. They live in the chrome beside it, so they stay there while
         the sheet scrolls under them. -->
    <Teleport defer to="#mobile-sheet-topbar">
    <div v-if="authStore.isLoggedIn && uiState.mode === Mode.Home" class="home-topbar home-topbar-floating">
      <RouterLink class="button button-quiet topbar-action" to="/help" @click="uiState.close">
        <Icon name="page-help" />
        Help
      </RouterLink>
      <button class="button button-quiet topbar-action" type="button" :disabled="signingOut" @click="signOut">
        Sign out
        <Icon name="page-sign-out" />
      </button>
    </div>
    </Teleport>

    <h1 v-if="authStore.isLoggedIn" class="username-display grad-type">{{ authStore.username }}</h1>
    <p v-if="signOutError" class="notice notice-error" role="alert">{{ signOutError }}</p>
    <BrowsingStatus />
    <Navigation />

    <section v-if="authStore.isLoggedIn" class="pins">
      <h2 class="pins-title">Pins</h2>
      <Pins />
    </section>
    <section v-else class="signin">
      <Auth embedded @done="uiState.close" />
    </section>

    <SyncSummary v-if="authStore.isLoggedIn || attention" class="home-sync" />
    <div class="home-links">
      <RouterLink v-if="!authStore.isLoggedIn" class="button button-quiet" to="/help" @click="uiState.close"><Icon name="page-help" /> Help</RouterLink>
      <RouterLink class="button button-quiet" to="/about" aria-label="About Tanaka (beta)" @click="uiState.close">About <span class="about-mark" aria-hidden="true"><LogoMini /><BetaBadge /></span></RouterLink>
      <RouterLink v-if="devMode" class="button button-quiet" to="/kitchen" @click="uiState.close">Kitchen</RouterLink>
    </div>
  </div>
</template>

<style>
.home-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
}

.home-topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}

.home-topbar-floating {
  height: 100%;
  pointer-events: auto;
}

.topbar-action {
  padding-inline: 0.75rem;
  font-size: var(--type-control-m);
}

.username-display {
  justify-self: center;
  line-height: 1.2;
  margin-block: 0.75rem 0.5rem;
  font-size: var(--type-display);
  font-weight: 800;
  text-decoration: none;
  text-align: center;
}

.home-links {
  display: flex;
  justify-content: center;
  gap: var(--space-2);
}

.home-sync {
  justify-self: center;
  max-width: 26rem;
}

.pins {
  margin-block-start: 0.5rem;
}

.pins-title {
  margin: 0.5rem 0 1rem;
  font-size: var(--type-title);
  font-weight: 800;
}
</style>
