<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { useUiStore, Mode } from '@/stores/ui'

const authStore = useAuthStore()
const uiState = useUiStore()

function toggleUi(mode: Mode) {
  if (mode != uiState.mode) {
    uiState.mode = mode
  } else {
    uiState.close()
  }
}
</script>

<template>
  <header class="widescreen-header">
    <div class="tanaka-floating-pill tanaka-floating-pill-flex-layout">
      <div class="tanaka-mode-toggles">
        <button
          class="mode-toggle-activatable"
          :class="{ 'mode-toggle-active': uiState.mode == Mode.Home }"
          @click="toggleUi(Mode.Home)"
        >
          <Icon name="mode-home" />
        </button>
        <button
          class="mode-toggle-activatable"
          :class="{ 'mode-toggle-active': uiState.mode == Mode.Search }"
          @click="toggleUi(Mode.Search)"
        >
          <Icon name="mode-search" />
        </button>
      </div>
    </div>
    <Navigation />
    <div class="auth">
      <Avatar v-if="authStore.isLoggedIn" />
      <router-link
        v-else
        class="auth-link"
        :to="{ name: 'signin' }"
      >
        Sign In or Create Account
      </router-link>
    </div>
    <!-- Home panel -->
    <Modal
      :active="uiState.mode == Mode.Home"
      :dock="[0, 0]"
    >
      <UiPanelHome />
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
  padding: 1.25em;
  padding-block-start: 0.75em;
  background: linear-gradient(to bottom, hsl(var(--compl-background)), transparent);
}

.tanaka-mode-toggles {
  margin: 0.5em;
}

.mode-toggle-activatable {
  border-radius: 999em;
  padding: 0.25em 0.75em;
  margin-inline: 0;
  height: auto;
  transition: background-color 200ms;
}

.mode-toggle-activatable svg {
  height: 1.25em;
  margin-top: 0.15em;
}

.mode-toggle-active {
  background: hsl(var(--neutral-light));
  color: hsl(var(--primary-dark));
}

.mode-toggle-active svg {
  filter: none;
}

.auth {
  height: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
}

.auth-link {
  background-color: hsl(var(--neutral-light));
  color: hsl(var(--primary-dark));
  border: 0.2em solid;
  text-decoration: none;
  display: inline-block;
  padding: 0.5em 0.75em;
  border-radius: 999em;
  white-space: nowrap;
}
</style>