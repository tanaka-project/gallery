<script setup lang="ts">
// The account popout lists Preferences right below, so it leaves out the
// link to the offline settings.
defineProps<{ settingsLink?: boolean }>()
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { offlineStatus, syncIssues, type SyncState } from '@/modules/offlineStatus'
import { dismissFailed, flushOutbox } from '@/modules/outbox'
import { requestUnlock } from '@/modules/vault'
import { applyUpdate, formatBytes } from '@/modules/updates'
import { formatTime, syncHeadline } from '@/modules/syncText'
import { announce } from '@/modules/shortcuts'

// Connection and sync, in the account popout (desktop) and the Home sheet
// (mobile). Each issue gets a row with its glyph, what it means and the next
// step; with nothing to report, one quiet row says when the account last
// synced. Below, what this device keeps for offline use.

const auth = useAuthStore()
const retrying = ref(false)

interface Action { label: string; run: () => unknown; disabled?: boolean }
interface Row { state: SyncState; title: string; text: string; action?: Action }

const signedIn = computed(() => auth.isLoggedIn)

const rows = computed<Row[]>(() => {
  const s = offlineStatus
  const list = syncIssues.value
    .filter((state) => signedIn.value || state === 'offline' || state === 'unreachable' || state === 'update')
    .map((state): Row => {
      const title = syncHeadline(state)
      switch (state) {
        case 'offline': return {
          state, title,
          text: signedIn.value
            ? 'Your changes are saved on this device. Tanaka will sync them when you’re back online.'
            : 'Showing what this device saved.'
        }
        case 'unreachable': return {
          state, title,
          text: signedIn.value ? 'Your changes are safe on this device. Tanaka will sync them when the server is back.' : 'Account features are temporarily unavailable.',
          action: { label: retrying.value ? 'Trying…' : 'Try again', run: retry, disabled: retrying.value }
        }
        case 'failed': return { state, title, text: 'The server rejected these changes. They’ll stay here until you dismiss them.' }
        case 'pending': return {
          state, title,
          text: s.online ? 'Saved on this device. Tanaka will sync them shortly.' : 'Saved on this device until you reconnect.',
          action: s.online ? { label: s.syncing ? 'Syncing…' : 'Sync now', run: syncNow, disabled: s.syncing } : undefined
        }
        case 'locked': return {
          state, title,
          text: 'Saved to your Tanaka account. Unlock your board accounts to finish syncing.',
          action: { label: 'Unlock', run: unlock }
        }
        case 'connecting': return {
          state, title,
          text: 'Signed in from this device. The session is confirmed before changes are sent.'
        }
        case 'update': return {
          state, title,
          text: 'A new episode of Tanaka is ready! You can reload without losing pending changes.',
          action: { label: 'Reload', run: applyUpdate }
        }
        default: return { state, title, text: '' }
      }
    })
  if (list.length) return list
  return [{
    state: 'ok',
    title: signedIn.value ? 'Synced' : 'Online',
    text: !signedIn.value
      ? 'Connected to Tanaka.'
      : s.lastSync ? `Everything is saved to your account. Last synced at ${formatTime(s.lastSync)}.` : 'Everything is saved to your account.'
  }]
})

const storage = computed(() => {
  const { mode, budget, used, entries } = offlineStatus.media
  if (mode === 'off') return { label: 'Offline copies are off', value: '', share: undefined }
  const label = mode === 'recent' ? 'Recent images' : 'Recent images and favorites'
  const value = budget === undefined
    ? `${formatBytes(used)} · ${entries} ${entries === 1 ? 'image' : 'images'}`
    : `${formatBytes(used)} of ${formatBytes(budget)}`
  return { label, value, share: budget ? Math.min(1, used / budget) : undefined }
})

const copying = computed(() => {
  const { active, done, total } = offlineStatus.prefetch
  return active && total > 0 ? { done, total, share: done / total } : undefined
})

async function syncNow() {
  await flushOutbox()
  announce(offlineStatus.pending ? `${offlineStatus.pending} still waiting` : 'Everything is synced')
}

async function retry() {
  retrying.value = true
  try {
    await auth.readAccount()
    if (auth.isLoggedIn) await flushOutbox()
  } catch {
    // Still unreachable; the row stays.
  } finally {
    retrying.value = false
  }
  announce(offlineStatus.apiReachable ? 'Connected to Tanaka' : 'Tanaka is still unreachable')
}

async function unlock() {
  const unlocked = await requestUnlock()
  announce(unlocked ? 'Board accounts unlocked' : 'Board accounts stay locked')
}
</script>

<template>
  <section class="sync-summary" aria-label="Connection and sync">
    <ul class="sync-rows" role="list">
      <li v-for="row in rows" :key="row.state" class="sync-row" :data-sync="row.state">
        <SyncGlyph class="sync-row-glyph" :state="row.state" :busy="row.state === 'pending' && offlineStatus.syncing" />
        <div class="sync-row-body">
          <p class="sync-row-title">{{ row.title }}</p>
          <p v-if="row.text" class="sync-row-text">{{ row.text }}</p>
          <ul v-if="row.state === 'failed'" class="sync-failed" role="list">
            <li v-for="item in offlineStatus.failed" :key="item.id" class="sync-failed-item">
              <div>
                <p class="sync-failed-label">{{ item.label }}</p>
                <p class="sync-row-text">{{ item.reason }}</p>
              </div>
              <button type="button" class="button button-quiet button-m" :aria-label="`Dismiss: ${item.label}`" @click="dismissFailed(item.id)">Dismiss</button>
            </li>
          </ul>
          <button
            v-if="row.action"
            type="button"
            class="button button-m sync-row-action"
            :disabled="row.action.disabled"
            @click="row.action.run()"
          >
            {{ row.action.label }}
          </button>
        </div>
      </li>
    </ul>

    <div v-if="signedIn" class="sync-device">
      <div class="sync-meter-line">
        <span>{{ storage.label }}</span>
        <span class="sync-meter-value">{{ storage.value }}</span>
      </div>
      <div v-if="storage.share !== undefined" class="sync-meter" aria-hidden="true">
        <span :style="{ scale: `${storage.share} 1` }" />
      </div>
      <template v-if="copying">
        <div class="sync-meter-line">
          <span>Copying favorites{{ offlineStatus.online ? '' : ' (paused)' }}</span>
          <span class="sync-meter-value">{{ copying.done }} of {{ copying.total }}</span>
        </div>
        <div class="sync-meter sync-meter-progress" aria-hidden="true">
          <span :style="{ scale: `${copying.share} 1` }" />
        </div>
      </template>
      <RouterLink v-if="settingsLink !== false" class="sync-settings-link" :to="{ name: 'profile/preference', hash: '#offline' }">
        Offline settings
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.sync-summary {
  display: grid;
  gap: var(--space-2);
  width: 100%;
  text-align: start;
}

.sync-rows {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.sync-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-s);
  background: var(--fill-track);
}

.sync-row-glyph {
  color: var(--sync-tone);
}

.sync-row-body {
  display: grid;
  justify-items: start;
  /* Lines of one item: the leading spaces them, not a gap */
  /* The title's first line sits on the glyph's centre */
  padding-block-start: 0.1rem;
}

.sync-row-title {
  margin: 0;
  font-size: var(--type-control-l);
  font-weight: 700;
  line-height: 1.3;
}

.sync-row-text {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  line-height: 1.4;
  text-wrap: pretty;
}

.sync-row-action {
  margin-block-start: var(--space-2);
}

.sync-failed {
  display: grid;
  gap: var(--space-2);
  width: 100%;
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}

.sync-failed-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  padding-block-start: var(--space-2);
  border-top: 1px solid hsl(var(--line));
}

.sync-failed-label {
  margin: 0;
  overflow: hidden;
  font-size: var(--type-control-m);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sync-device {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3) 0;
  font-size: var(--type-meta);
}

.sync-meter-line {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  margin-block-start: var(--space-1);
}

.sync-meter-value {
  color: hsl(var(--text-muted));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.sync-meter {
  height: 0.25rem;
  overflow: hidden;
  border-radius: 999px;
  background: var(--fill-track);
}

.sync-meter > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: hsl(var(--neutral-light) / 55%);
  transform-origin: left;
  transition: scale var(--dur-glide) var(--ease-out-soft);
}

.sync-meter-progress > span {
  background: hsl(var(--aer));
}

.sync-settings-link {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: var(--space-1);
  margin-block-start: var(--space-2);
  color: hsl(var(--link));
  font-weight: 700;
  text-decoration: none;
}

.sync-settings-link svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: translate var(--dur-snap) var(--ease-out-soft);
}

@media (hover: hover) {
  .sync-settings-link:hover svg {
    translate: 0.15rem 0;
  }
}

html.reduce-motion .sync-meter > span,
html.reduce-motion .sync-settings-link svg {
  transition: none;
}
</style>
