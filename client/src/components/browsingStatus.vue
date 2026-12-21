<script setup lang="ts">
import { dataSaver, privateSession } from '@/modules/browsing'
import { settingsLink } from '@/modules/settingsNavigation'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
</script>

<template>
  <div v-if="privateSession || dataSaver" class="browsing-status">
    <RouterLink v-if="privateSession" class="button button-quiet" :to="settingsLink('privacy', 'browsing', 'private')" @click="ui.close">
      <Icon name="mode-mask" /> Private session
    </RouterLink>
    <RouterLink v-if="dataSaver" class="button button-quiet" :to="settingsLink('offline', 'network', 'saver')" @click="ui.close">
      <Icon name="mode-saver" class="leaf" /> Data saver
    </RouterLink>
  </div>
</template>

<style scoped>
.browsing-status {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
}
.leaf { color: hsl(var(--aer)); }
</style>
