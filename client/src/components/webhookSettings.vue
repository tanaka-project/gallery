<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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

watch(
  () => [auth.user?.id ?? 0, Boolean(blocked.value)] as const,
  ([userId, isBlocked]) => {
    if (userId && !isBlocked) void load()
  },
  { immediate: true }
)

function openNew() {
  editingHook.value = null
  editorOpen.value = true
}

function openEdit(hook: WebhookItem) {
  editingHook.value = hook
  editorOpen.value = true
}

function hookHelp(hook: WebhookItem): string {
  const base = `${webhookSummary(hook)} · ${hook.urlHint}`
  return !hook.enabled && hook.disabledReason ? `${base} — ${hook.disabledReason}` : base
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

      <PreferencePanel
        title="Personal webhooks"
        :help="loading && !hooks.length ? 'Loading…' : 'Send your favorites or album changes to Discord or a JSON endpoint.'"
        :empty="!personalHooks.length"
      >
        <template #actions>
          <button
            type="button"
            class="button button-primary button-m"
            :disabled="Boolean(blocked)"
            @click="openNew"
          >
            New webhook
          </button>
        </template>

        <SettingRow
          v-for="hook in personalHooks"
          :key="hook.id"
          :name="`webhook-${hook.id}`"
          :label="hook.name"
          :help="hookHelp(hook)"
        >
          <div class="hook-actions">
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
              class="button button-m button-quiet"
              :disabled="Boolean(blocked)"
              @click="openEdit(hook)"
            >
              Edit
            </button>
          </div>
        </SettingRow>
      </PreferencePanel>

      <PreferencePanel v-if="albumHooks.length" title="Album webhooks">
        <SettingRow
          v-for="hook in albumHooks"
          :key="hook.id"
          :name="`webhook-${hook.id}`"
          :label="hook.name"
          :help="hookHelp(hook)"
        >
          <div class="hook-actions">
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
              class="button button-m button-quiet"
              :disabled="Boolean(blocked)"
              @click="openEdit(hook)"
            >
              Edit
            </button>
          </div>
        </SettingRow>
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
.hook-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.is-disabled {
  opacity: 0.45;
  pointer-events: none;
}
</style>
