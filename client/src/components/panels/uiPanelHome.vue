<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { useSignOut } from '@/modules/signOut'
import { attention } from '@/modules/offlineStatus'

// Mobile Home sheet. Desktop splits this into the pins and account popouts in the header.
const authStore = useAuthStore()
const uiState = useUiStore()
const { pending: signingOut, error: signOutError, signOut } = useSignOut()
</script>

<template>
  <div class="home-panel">
    <div v-if="authStore.isLoggedIn" class="home-topbar home-topbar-floating">
      <RouterLink class="button button-quiet topbar-action" to="/help" @click="uiState.close">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><circle cx="12" cy="12" r="4" /><path d="m5.3 5.3 3.9 3.9m5.6 0 3.9-3.9m0 13.4-3.9-3.9m-5.6 0-3.9 3.9" /></svg>
        Help
      </RouterLink>
      <button class="button button-quiet topbar-action" type="button" :disabled="signingOut" @click="signOut">
        Sign Out
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 12h9m-3 3 3-3-3-3M19 5V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1" /></svg>
      </button>
    </div>

    <h1 v-if="authStore.isLoggedIn" class="username-display grad-type">{{ authStore.username }}</h1>
    <p v-if="signOutError" class="notice notice-error" role="alert">{{ signOutError }}</p>
    <ProfilePreferences />
    <Navigation />

    <section v-if="authStore.isLoggedIn" class="pins">
      <h2 class="pins-title">Pins</h2>
      <Pins />
    </section>
    <section v-else class="signin">
      <Auth embedded />
    </section>

    <SyncSummary v-if="authStore.isLoggedIn || attention" class="home-sync" />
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
  /* Lines up with the avatar parked at the top of the expanded sheet. */
  position: absolute;
  z-index: 1;
  inset-inline: 0;
  top: -4.75rem;
  height: 3.75rem;
}

.topbar-action {
  padding-inline: 0.75rem;
  font-size: var(--type-control-m);
}

.topbar-action svg {
  width: 1.5rem;
  height: 1.5rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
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

.home-sync {
  justify-self: center;
  max-width: 26rem;
  margin-block-start: 1.5rem;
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
