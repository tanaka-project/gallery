<script setup lang="ts">
import { useUiStore } from '@/stores/ui'
const ui = useUiStore()
</script>

<template>
  <RouterLink class="button button-small preferences-link" data-tip="Preferences" data-shortcut="go-preferences" :to="{ name: 'profile/preference' }" @click="ui.close">
    <Icon name="page-preferences" size="1.15rem" /> Preferences
  </RouterLink>
</template>

<style scoped>
.preferences-link { justify-self: center; margin-block: 0.5rem; }
</style>
