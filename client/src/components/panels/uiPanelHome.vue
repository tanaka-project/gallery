<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { Mode, useUiStore } from '@/stores/ui'
import { useSignOut } from '@/modules/signOut'
import { attention } from '@/modules/offlineStatus'
import { ref } from 'vue'
import { reduceMotion } from '@/modules/interfaceSettings'

// Mobile Home sheet. Desktop splits this into the pins and account popouts in the header.
const authStore = useAuthStore()
const uiState = useUiStore()
const { pending: signingOut, error: signOutError, signOut } = useSignOut()
const signin = ref<HTMLElement>()
function showSignin() {
  signin.value?.focus({ preventScroll: true })
  signin.value?.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'instant' : 'smooth' })
}
</script>

<template>
  <div class="home-panel">
    <Teleport defer to="#mobile-sheet-topbar">
      <div v-if="uiState.mode === Mode.Home" class="home-topbar home-topbar-floating">
        <button v-if="authStore.isLoggedIn" class="button button-quiet topbar-action" type="button" :disabled="signingOut" @click="signOut">
          <Icon name="page-sign-out" /> Sign out
        </button>
        <button v-else class="button button-quiet topbar-action" type="button" @click="showSignin">Sign in</button>
        <BrowsingToggles />
      </div>
    </Teleport>

    <h1 v-if="authStore.isLoggedIn" class="username-display">
      <span class="grad-type">{{ authStore.username }}</span>
    </h1>
    <div class="home-rows">
      <p v-if="signOutError" class="notice notice-error" role="alert">{{ signOutError }}</p>
      <Navigation />

      <section v-if="authStore.isLoggedIn" class="pins">
        <div class="pins-heading">
          <h2 class="pins-title">Pins</h2>
          <RouterLink class="button button-quiet button-s pins-feed-link" :to="{ name: 'feed' }" @click="uiState.close">
            Feed <Icon name="ui-layout" />
          </RouterLink>
        </div>
        <Pins />
      </section>
      <section v-else ref="signin" class="signin" tabindex="-1" aria-label="Sign in">
        <Auth embedded @done="uiState.close" />
      </section>

      <SyncSummary v-if="authStore.isLoggedIn || attention" class="home-sync" />
      <AccountFooter class="home-links" />
    </div>
  </div>
</template>

<style>
.home-panel, .home-rows {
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
  pointer-events: none;
}

.home-topbar > * { pointer-events: auto; }

.topbar-action {
  padding-inline: var(--space-2);
  font-size: var(--type-control-m);
}

.username-display {
  /* Match the avatar's sticky threshold, retaining the original grid slot. */
  position: sticky;
  top: calc(var(--park-center) + 2rem + var(--space-3));
  z-index: 1;
  min-width: 0;
  line-height: 1.2;
  margin-block: 0.75rem 0.5rem;
  font-size: var(--type-display);
  font-weight: 800;
  text-decoration: none;
  text-align: center;
}

.username-display > span {
  display: block;
  width: fit-content;
  max-width: 100%;
  margin-inline: auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Fade only the rows. Clip the invisible area out of hit testing too.
   The signed-in heading leaves a 1rem gap before the first row. */
.home-rows {
  --home-fade-start: calc(var(--home-overlap, 0px) - var(--space-4));
  mask-image: linear-gradient(transparent var(--home-fade-start), black calc(var(--home-fade-start) + var(--space-4)));
  clip-path: inset(max(0px, var(--home-fade-start)) 0 0);
}


.home-links {
  width: 100%;
  max-width: 26rem;
  justify-self: center;
}

.home-sync {
  justify-self: center;
  max-width: 26rem;
}

.pins {
  margin-block-start: 0.5rem;
}

.pins-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin: 0.5rem 0 1rem;
}

.pins-title {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}

.pins-feed-link {
  color: hsl(var(--link));
}

.pins-feed-link.router-link-active {
  background: var(--fill-tint);
}
</style>
