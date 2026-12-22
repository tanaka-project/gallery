<script setup lang="ts">
import { dataSaver, privateSession } from '@/modules/browsing'
import { ariaKeys } from '@/modules/shortcuts'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <div class="browsing-toggles" role="group" aria-label="Browsing modes">
    <button v-if="auth.isLoggedIn" type="button" class="button button-icon private" aria-label="Private session"
      data-shortcut="private-session"
      :data-tip="privateSession ? 'Private session on' : 'Private session off'"
      :aria-keyshortcuts="ariaKeys('private-session') || undefined"
      :aria-pressed="privateSession" @click="privateSession = !privateSession">
      <Icon name="mode-mask" />
    </button>
    <button type="button" class="button button-icon saver" aria-label="Data saver"
      data-shortcut="data-saver"
      :data-tip="dataSaver ? 'Data saver on' : 'Data saver off'"
      :aria-keyshortcuts="ariaKeys('data-saver') || undefined"
      :aria-pressed="dataSaver" @click="dataSaver = !dataSaver">
      <Icon name="mode-saver" />
    </button>
  </div>
</template>

<style scoped>
.browsing-toggles {
  display: flex;
  gap: var(--space-1);
}
.private { --tone: var(--lux); }
.saver { --tone: var(--aer); }
.button[aria-pressed="true"] {
  color: hsl(var(--tone));
  --_fill: hsl(var(--tone) / 16%);
  --_rim: hsl(var(--tone) / 35%);
}
</style>
