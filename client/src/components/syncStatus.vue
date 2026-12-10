<script setup lang="ts">
import { computed, ref } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { attention, offlineStatus } from '@/modules/offlineStatus'
import { dismissFailed, flushOutbox, outbox } from '@/modules/outbox'
import { requestUnlock } from '@/modules/vault'
import { applyUpdate, formatBytes } from '@/modules/updates'
import { announce } from '@/modules/shortcuts'

// A small icon left of the account pill. It is shown only while something
// needs attention; opening it explains the state and offers the next step.

const open = ref(false)
const root = ref<HTMLElement>()
onClickOutside(root, () => { open.value = false })

const tone = computed(() => offlineStatus.online && offlineStatus.apiReachable && !offlineStatus.failed.length ? 'calm' : 'alert')

const connection = computed(() => {
  if (!offlineStatus.online) return 'Offline. Showing what this device saved. Changes are kept here and sent when you reconnect.'
  if (!offlineStatus.apiReachable) return 'Cannot reach the Tanaka server right now. Changes are kept here and retried.'
  return 'Connected.'
})

const media = computed(() => {
  const { mode, budget, used } = offlineStatus.media
  const limit = budget === undefined ? 'no limit' : formatBytes(budget)
  const label = mode === 'off' ? 'Off' : mode === 'recent' ? 'Recent images' : 'Recent images and favorite copies'
  return { label, text: `${formatBytes(used)} of ${limit}` }
})

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

async function syncNow() {
  await flushOutbox()
  announce(offlineStatus.pending ? `${plural(offlineStatus.pending, 'change', 'changes')} still waiting` : 'Everything is synced')
}

async function unlock() {
  const unlocked = await requestUnlock()
  announce(unlocked ? 'Board accounts unlocked' : 'Board accounts stay locked')
}

async function dismiss(id: number) {
  await dismissFailed(id)
}

const hasOutbox = computed(() => outbox.rows.length > 0)
</script>

<template>
  <div ref="root" class="sync-status">
    <button
      v-if="attention"
      type="button"
      class="trigger glass sync-status-trigger"
      :class="`sync-status-${tone}`"
      :aria-expanded="open"
      aria-haspopup="dialog"
      aria-label="Connection and sync"
      title="Connection and sync"
      @click="open = !open"
    >
      <svg class="sync-status-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path class="sync-status-fill" d="M7 17.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.7 9.5a3.75 3.75 0 0 1 .3 7.48Z" />
        <path d="M7 17.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.7 9.5a3.75 3.75 0 0 1 .3 7.48Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M4 4l16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      </svg>
    </button>
    <section v-if="attention && open" class="sync-panel" role="dialog" aria-label="Connection and sync" @keydown.esc.stop="open = false">
      <h2 class="sync-panel-title">Connection</h2>
      <p class="sync-panel-text">{{ connection }}</p>
      <p v-if="offlineStatus.sessionCached" class="sync-panel-text">
        Signed in on this device. Your account is confirmed again when you reconnect.
      </p>

      <template v-if="offlineStatus.pending > 0 || hasOutbox">
        <h2 class="sync-panel-title">Waiting to sync</h2>
        <p v-if="offlineStatus.pending > 0" class="sync-panel-text">
          {{ plural(offlineStatus.pending, 'change is', 'changes are') }} saved here and not yet sent.
        </p>
        <button v-if="offlineStatus.pending > 0" type="button" class="button button-small" :disabled="!offlineStatus.online || offlineStatus.syncing" @click="syncNow">
          {{ offlineStatus.syncing ? 'Syncing…' : 'Sync now' }}
        </button>
      </template>

      <template v-if="offlineStatus.waitingUnlock > 0">
        <h2 class="sync-panel-title">Board favorites</h2>
        <p class="sync-panel-text">
          {{ plural(offlineStatus.waitingUnlock, 'favorite waits', 'favorites wait') }} for your board accounts to unlock.
          Saved here and on Tanaka; the board is updated once unlocked.
        </p>
        <button type="button" class="button button-small" @click="unlock">Unlock board accounts</button>
      </template>

      <template v-if="offlineStatus.failed.length">
        <h2 class="sync-panel-title">Not saved</h2>
        <ul class="sync-panel-list">
          <li v-for="item in offlineStatus.failed" :key="item.id">
            <span class="sync-panel-item">{{ item.label }}</span>
            <span class="sync-panel-text">{{ item.reason }}</span>
            <button type="button" class="button button-small" @click="dismiss(item.id)">Dismiss</button>
          </li>
        </ul>
      </template>

      <template v-if="offlineStatus.updateReady">
        <h2 class="sync-panel-title">Update</h2>
        <p class="sync-panel-text">A new version of Tanaka is ready.</p>
        <button type="button" class="button button-small" @click="applyUpdate">Reload to update</button>
      </template>

      <h2 class="sync-panel-title">Saved on this device</h2>
      <p class="sync-panel-text">{{ media.label }}: {{ media.text }}</p>
      <p v-if="offlineStatus.prefetch.active" class="sync-panel-text">
        Copying favorites: {{ offlineStatus.prefetch.done }} of {{ offlineStatus.prefetch.total }}
      </p>
      <p v-if="offlineStatus.lastSync" class="sync-panel-text">
        Last synced {{ new Date(offlineStatus.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }}
      </p>
      <RouterLink class="button button-quiet button-small" :to="{ name: 'profile/preference', hash: '#offline' }" @click="open = false">
        Storage settings
      </RouterLink>
    </section>
  </div>
</template>

<style scoped>
.sync-status {
  position: relative;
  display: inline-flex;
}

.sync-status-trigger {
  width: 2.75rem;
  height: 2.75rem;
  display: grid;
  place-items: center;
  padding: 0;
}

.sync-status-icon {
  width: 1.35rem;
  height: 1.35rem;
}

.sync-status-fill {
  fill: currentColor;
  fill-opacity: 0.4;
}

.sync-status-calm { color: hsl(var(--sky)); }
.sync-status-alert { color: hsl(var(--terra)); }

.sync-panel {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  z-index: 20;
  width: min(20rem, calc(100vw - 2rem));
  max-height: min(70vh, 32rem);
  overflow: auto;
  display: grid;
  gap: 0.4rem;
  padding: 1rem;
  border-radius: var(--radius-m, 1rem);
  background: hsl(var(--surface-raised, var(--neutral-light)));
  box-shadow: var(--shadow-float);
}

.sync-panel-title {
  margin: 0.4rem 0 0;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  opacity: 0.75;
}

.sync-panel-text {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.4;
}

.sync-panel-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0.5rem;
}

.sync-panel-item {
  display: block;
  font-weight: 600;
}
</style>
