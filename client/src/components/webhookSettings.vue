<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { offlineStatus } from '@/modules/offlineStatus'
import {
  listWebhooks,
  updateWebhook,
  webhookSummary,
  type WebhookItem
} from '@/modules/webhooks'
import WebhookEditorDialog from '@/components/webhookEditorDialog.vue'

const auth = useAuthStore()
const hooks = ref<WebhookItem[]>([])
const loading = ref(false)
const error = ref('')
const togglingId = ref<number | null>(null)

const editorOpen = ref(false)
const editingHook = ref<WebhookItem | null>(null)

const blocked = computed(() =>
  !offlineStatus.online || !offlineStatus.apiReachable ? 'Needs a connection.' : ''
)

const personalHooks = computed(() => hooks.value.filter((h) => !h.albumId))
const albumHooks = computed(() => hooks.value.filter((h) => Boolean(h.albumId)))

const toggleOptions = [
  { value: false, label: 'Off' },
  { value: true, label: 'On' }
] as const

async function load() {
  if (!auth.user || blocked.value) return
  loading.value = true
  error.value = ''
  try {
    hooks.value = await listWebhooks()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not load webhooks.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
})

function openNew() {
  editingHook.value = null
  editorOpen.value = true
}

function openEdit(hook: WebhookItem) {
  editingHook.value = hook
  editorOpen.value = true
}

async function toggleEnabled(hook: WebhookItem, next: boolean) {
  if (togglingId.value !== null || blocked.value) return
  togglingId.value = hook.id
  error.value = ''
  try {
    const updated = await updateWebhook(hook.id, { enabled: next }, auth.csrfToken)
    hooks.value = hooks.value.map((item) => (item.id === updated.id ? updated : item))
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not update webhook.'
  } finally {
    togglingId.value = null
  }
}

function onSaved(saved: WebhookItem) {
  const index = hooks.value.findIndex((item) => item.id === saved.id)
  if (index >= 0) {
    hooks.value = hooks.value.map((item) => (item.id === saved.id ? saved : item))
  } else {
    hooks.value = [saved, ...hooks.value]
  }
  editingHook.value = saved
}

function onDeleted(id: number) {
  hooks.value = hooks.value.filter((item) => item.id !== id)
}
</script>

<template>
  <section class="preferences-panel">
    <h2 class="section-title">Webhooks</h2>
    <RouterLink
      v-if="!auth.user"
      class="button button-m"
      :to="{ name: 'signin', query: { redirect: $route.fullPath } }"
    >
      Sign in
    </RouterLink>
    <template v-else>
      <p v-if="blocked" class="notice" role="status">{{ blocked }}</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

      <PreferencePanel title="Personal webhooks">
        <div class="panel-actions">
          <button
            type="button"
            class="button button-primary button-m"
            :disabled="Boolean(blocked)"
            @click="openNew"
          >
            New webhook
          </button>
        </div>

        <p v-if="loading && !hooks.length" class="meta">Loading…</p>
        <ul v-else-if="personalHooks.length" class="list" data-spotlight aria-label="Personal webhooks">
          <li v-for="hook in personalHooks" :key="hook.id" class="list-row hook-row">
            <div class="row-text">
              <span class="row-title">{{ hook.name }}</span>
              <span class="row-meta">{{ webhookSummary(hook) }} · {{ hook.urlHint }}</span>
              <span v-if="!hook.enabled && hook.disabledReason" class="row-error">{{ hook.disabledReason }}</span>
            </div>
            <div class="row-controls">
              <StateSwitch
                :model-value="hook.enabled"
                :options="toggleOptions"
                :label="`Enable ${hook.name}`"
                size="s"
                :class="{ 'is-disabled': Boolean(blocked) || togglingId === hook.id }"
                @update:model-value="(value: boolean) => toggleEnabled(hook, value)"
              />
              <button
                type="button"
                class="button button-s"
                :disabled="Boolean(blocked)"
                @click="openEdit(hook)"
              >
                Edit
              </button>
            </div>
          </li>
        </ul>
        <p v-else class="meta">No personal webhooks yet.</p>
      </PreferencePanel>

      <PreferencePanel v-if="albumHooks.length" title="Album webhooks">
        <ul class="list" data-spotlight aria-label="Album webhooks">
          <li v-for="hook in albumHooks" :key="hook.id" class="list-row hook-row">
            <div class="row-text">
              <span class="row-title">{{ hook.name }}</span>
              <span class="row-meta">{{ webhookSummary(hook) }} · {{ hook.urlHint }}</span>
              <span v-if="!hook.enabled && hook.disabledReason" class="row-error">{{ hook.disabledReason }}</span>
            </div>
            <div class="row-controls">
              <StateSwitch
                :model-value="hook.enabled"
                :options="toggleOptions"
                :label="`Enable ${hook.name}`"
                size="s"
                :class="{ 'is-disabled': Boolean(blocked) || togglingId === hook.id }"
                @update:model-value="(value: boolean) => toggleEnabled(hook, value)"
              />
              <button
                type="button"
                class="button button-s"
                :disabled="Boolean(blocked)"
                @click="openEdit(hook)"
              >
                Edit
              </button>
            </div>
          </li>
        </ul>
      </PreferencePanel>

      <WebhookEditorDialog
        :open="editorOpen"
        :hook="editingHook"
        @close="editorOpen = false"
        @saved="onSaved"
        @deleted="onDeleted"
      />
    </template>
  </section>
</template>

<style scoped>
.panel-actions {
  display: flex;
  justify-content: flex-start;
  margin-bottom: var(--space-3);
}

.hook-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.row-text {
  display: grid;
  min-width: 0;
}

.row-title {
  font: var(--type-control-m);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-meta {
  font: var(--type-meta);
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-error {
  font: var(--type-meta);
  color: var(--danger);
}

.row-controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}

.meta {
  margin: 0;
  font: var(--type-meta);
  color: var(--text-muted);
}
</style>
