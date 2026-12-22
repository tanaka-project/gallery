<script setup lang="ts">
import { devMode } from '@/modules/devMode'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
</script>

<template>
  <div class="account-footer">
    <RouterLink class="button button-m button-quiet" to="/help" @click="ui.close">
      <Icon name="page-help" /> Help
    </RouterLink>
    <RouterLink v-if="devMode" class="button button-m button-quiet button-icon kitchen"
      to="/kitchen" aria-label="Kitchen" data-tip="Kitchen" @click="ui.close">
      <Icon name="page-kitchen" />
    </RouterLink>
    <RouterLink class="button button-m button-quiet about" to="/about"
      aria-label="About Tanaka (beta)" @click="ui.close">
      About <span class="about-mark" aria-hidden="true"><LogoMini /><BetaBadge /></span>
    </RouterLink>
  </div>
</template>

<style scoped>
.account-footer {
  display: grid;
  grid-template-columns: 1fr var(--size-m) 1fr;
  align-items: center;
  justify-items: start;
}
.kitchen { grid-column: 2; justify-self: center; }
.about { grid-column: 3; justify-self: end; }
.account-footer .button:not(.button-icon) { padding-inline: var(--space-3); }
.about, .about-mark { gap: var(--space-1); }
</style>
