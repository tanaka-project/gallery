<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { springEnter, springLeave } from '@/modules/motion'
import { ageOf } from '@/modules/age'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'
import { boards } from '@/modules/boards'
import { albumsApi, isPolicyRestricted, normalizeRatingPolicy, type Album, type RatingPolicy } from '@/modules/albums'
import type { SearchRating } from '@/modules/searchQuery'
import {
  createWebhook,
  defaultWebhookConfig,
  deleteWebhook,
  eventLabel,
  isDiscordWebhookUrl,
  listWebhookDeliveries,
  testWebhook,
  updateWebhook,
  type WebhookConfig,
  type WebhookDelivery,
  type WebhookEvent,
  type WebhookFormat,
  type WebhookItem,
  type WebhookPreviewMode,
  type WebhookTestOutcome
} from '@/modules/webhooks'

const props = defineProps<{
  open: boolean
  hook?: WebhookItem | null
  albumId?: number
  albumTitle?: string
  albumRatings?: Partial<RatingPolicy> | null
}>()

const emit = defineEmits<{
  close: []
  saved: [hook: WebhookItem]
  deleted: [id: number]
}>()

const auth = useAuthStore()
const dialog = ref<HTMLDialogElement>()
const mounted = ref(false)
let closing = false

const tab = ref<'settings' | 'deliveries'>('settings')
const isEditing = computed(() => Boolean(props.hook))
const effectiveAlbumId = computed(() => props.hook?.albumId ?? props.albumId)
const isAlbumHook = computed(() => Boolean(effectiveAlbumId.value))
const albumPolicy = computed(() => normalizeRatingPolicy(props.albumRatings))
const albumUnrestricted = computed(() => isAlbumHook.value && !isPolicyRestricted(props.albumRatings))

// Form state
const format = ref<WebhookFormat>('discord')
const formatManuallyChosen = ref(false)
const url = ref('')
const name = ref('')
const enabled = ref(true)
const events = ref<WebhookEvent[]>([])
const scopeBoard = ref('')
const scopeAlbumId = ref<number | null>(null)
const delayPreset = ref<string>('10')
const customDelay = ref<number>(10)
const ratings = ref<SearchRating[]>(['safe', 'sensitive', 'questionable', 'explicit'])
const previewMode = ref<WebhookPreviewMode>('general')
const contentBoardLink = ref(true)
const contentTanakaLink = ref(true)
const contentTags = ref(false)
const contentAlbumName = ref(true)
const contentNote = ref(true)
const includeSync = ref(false)

// UI state
const busy = ref('')
const error = ref('')
const revealedSecret = ref('')
const copiedSecret = ref(false)
const testResult = ref<WebhookTestOutcome | null>(null)
const confirmingDelete = ref(false)
const deliveries = ref<WebhookDelivery[]>([])
const loadingDeliveries = ref(false)
const userAlbums = ref<Album[]>([])

const delayPresets = [
  { value: '0', label: 'Instant (0s)' },
  { value: '10', label: '10 seconds' },
  { value: '30', label: '30 seconds' },
  { value: '60', label: '1 minute' },
  { value: '300', label: '5 minutes' },
  { value: 'custom', label: 'Custom…' }
] as const

const formatOptions: readonly { value: WebhookFormat; label: string; description: string }[] = [
  { value: 'discord', label: 'Discord', description: 'Rich embeds with optional previews' },
  { value: 'json', label: 'JSON', description: 'Signed payload for n8n, Home Assistant or custom endpoints' }
]

const previewOptions: readonly { value: WebhookPreviewMode; label: string; description: string }[] = [
  { value: 'off', label: 'Off', description: 'Links only, no images' },
  { value: 'general', label: 'General only', description: 'Show previews for safe/general posts' },
  { value: 'all', label: 'All allowed', description: 'Show previews for every rating allowed above' }
]

const primaryEvents = computed<readonly { value: WebhookEvent; label: string }[]>(() => {
  if (isAlbumHook.value) {
    return [
      { value: 'album.item_added', label: 'Item added' },
      { value: 'album.member_joined', label: 'Member joined' }
    ]
  }
  return [
    { value: 'favorite.added', label: 'Favorite added' },
    { value: 'album.item_added', label: 'Album item added' },
    { value: 'album.created', label: 'Album created' }
  ]
})

const removalEvents = computed<readonly { value: WebhookEvent; label: string }[]>(() => {
  if (isAlbumHook.value) {
    return [{ value: 'album.item_removed', label: 'Item removed' }]
  }
  return [
    { value: 'favorite.removed', label: 'Favorite removed' },
    { value: 'album.item_removed', label: 'Album item removed' }
  ]
})

const showRemovalsInline = computed(() =>
  format.value === 'json' || removalEvents.value.some((ev) => events.value.includes(ev.value))
)

const showsFavoriteEvents = computed(() =>
  !isAlbumHook.value && (events.value.includes('favorite.added') || events.value.includes('favorite.removed'))
)

const showsAlbumEvents = computed(() =>
  !isAlbumHook.value && (events.value.includes('album.item_added') || events.value.includes('album.item_removed') || events.value.includes('album.created'))
)

function resetFromProps() {
  error.value = ''
  revealedSecret.value = ''
  copiedSecret.value = false
  testResult.value = null
  confirmingDelete.value = false
  tab.value = 'settings'
  formatManuallyChosen.value = Boolean(props.hook)

  const hook = props.hook
  const cfg = hook?.config ?? defaultWebhookConfig(isAlbumHook.value)
  format.value = hook?.format ?? 'discord'
  url.value = ''
  name.value = hook?.name ?? ''
  enabled.value = hook?.enabled ?? true
  events.value = [...cfg.events]
  scopeBoard.value = cfg.scopeBoard ?? ''
  scopeAlbumId.value = cfg.scopeAlbumId ?? null

  const d = cfg.delaySeconds ?? 10
  customDelay.value = d
  delayPreset.value = ['0', '10', '30', '60', '300'].includes(String(d)) ? String(d) : 'custom'

  ratings.value = [...cfg.ratings]
  previewMode.value = cfg.previewMode ?? 'general'
  contentBoardLink.value = cfg.content.boardLink
  contentTanakaLink.value = cfg.content.tanakaLink
  contentTags.value = cfg.content.tags
  contentAlbumName.value = cfg.content.albumName
  contentNote.value = cfg.content.note
  includeSync.value = cfg.origins.includes('sync')
}

watch(url, (next) => {
  if (!formatManuallyChosen.value && isDiscordWebhookUrl(next)) {
    format.value = 'discord'
  }
})

watch(() => props.open, async (isOpen) => {
  if (!isOpen) {
    const element = dialog.value
    if (element?.open && !closing) {
      closing = true
      springLeave(element, () => {
        closing = false
        element.close()
        mounted.value = false
      })
    } else if (!closing) {
      mounted.value = false
    }
    return
  }
  closing = false
  resetFromProps()
  mounted.value = true
  await nextTick()
  if (dialog.value && !dialog.value.open) {
    dialog.value.showModal()
    springEnter(dialog.value, () => {})
  }
  if (!isAlbumHook.value) {
    void loadUserAlbums()
  }
})

watch(tab, (next) => {
  if (next === 'deliveries' && props.hook) {
    void loadDeliveries()
  }
})

async function loadUserAlbums() {
  try {
    userAlbums.value = await tanakaRequest<Album[]>(albumsApi)
  } catch {
    userAlbums.value = []
  }
}

async function loadDeliveries() {
  if (!props.hook) return
  loadingDeliveries.value = true
  try {
    deliveries.value = await listWebhookDeliveries(props.hook.id)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not load deliveries.'
  } finally {
    loadingDeliveries.value = false
  }
}

function chooseFormat(next: WebhookFormat) {
  format.value = next
  formatManuallyChosen.value = true
}

function toggleEvent(ev: WebhookEvent) {
  if (events.value.includes(ev)) {
    events.value = events.value.filter((item) => item !== ev)
  } else {
    events.value = [...events.value, ev]
  }
}

function resolvedDelay(): number {
  if (delayPreset.value !== 'custom') return Number(delayPreset.value)
  const n = Math.round(Number(customDelay.value) || 0)
  return Math.max(0, Math.min(3600, n))
}

function buildConfig(): WebhookConfig {
  return {
    version: 1,
    events: [...events.value],
    scopeBoard: isAlbumHook.value ? '' : scopeBoard.value,
    scopeAlbumId: isAlbumHook.value ? null : scopeAlbumId.value,
    delaySeconds: resolvedDelay(),
    ratings: [...ratings.value],
    previewMode: previewMode.value,
    content: {
      boardLink: contentBoardLink.value,
      tanakaLink: contentTanakaLink.value,
      tags: contentTags.value,
      albumName: contentAlbumName.value,
      note: contentNote.value
    },
    origins: !isAlbumHook.value && includeSync.value ? ['user', 'sync'] : ['user']
  }
}

async function save() {
  if (busy.value) return
  if (!isEditing.value && !url.value.trim()) {
    error.value = 'Enter an HTTPS webhook URL.'
    return
  }
  if (events.value.length === 0) {
    error.value = 'Choose at least one event.'
    return
  }
  busy.value = 'save'
  error.value = ''
  try {
    const config = buildConfig()
    let saved: WebhookItem
    if (props.hook) {
      saved = await updateWebhook(props.hook.id, {
        name: name.value.trim(),
        url: url.value.trim() || undefined,
        format: format.value,
        enabled: enabled.value,
        config
      }, auth.csrfToken)
    } else {
      saved = await createWebhook({
        albumId: effectiveAlbumId.value,
        name: name.value.trim() || undefined,
        url: url.value.trim(),
        format: format.value,
        enabled: enabled.value,
        config
      }, auth.csrfToken)
    }
    emit('saved', saved)
    if (saved.secret) {
      revealedSecret.value = saved.secret
      copiedSecret.value = false
    } else {
      emit('close')
    }
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not save webhook.'
  } finally {
    busy.value = ''
  }
}

async function rotateSecret() {
  if (!props.hook || busy.value) return
  busy.value = 'rotate'
  error.value = ''
  try {
    const updated = await updateWebhook(props.hook.id, { rotateSecret: true }, auth.csrfToken)
    if (updated.secret) {
      revealedSecret.value = updated.secret
      copiedSecret.value = false
    }
    emit('saved', updated)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not rotate secret.'
  } finally {
    busy.value = ''
  }
}

async function sendTest() {
  if (!props.hook || busy.value) return
  busy.value = 'test'
  error.value = ''
  testResult.value = null
  try {
    testResult.value = await testWebhook(props.hook.id, auth.csrfToken)
    if (tab.value === 'deliveries') void loadDeliveries()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not send test.'
  } finally {
    busy.value = ''
  }
}

async function reenable() {
  if (!props.hook || busy.value) return
  busy.value = 'reenable'
  error.value = ''
  try {
    const updated = await updateWebhook(props.hook.id, { enabled: true }, auth.csrfToken)
    enabled.value = true
    emit('saved', updated)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not re-enable webhook.'
  } finally {
    busy.value = ''
  }
}

async function remove() {
  if (!props.hook || busy.value) return
  busy.value = 'delete'
  error.value = ''
  try {
    await deleteWebhook(props.hook.id, auth.csrfToken)
    emit('deleted', props.hook.id)
    emit('close')
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not delete webhook.'
  } finally {
    busy.value = ''
  }
}

async function copySecret() {
  if (!revealedSecret.value) return
  try {
    await navigator.clipboard.writeText(revealedSecret.value)
    copiedSecret.value = true
  } catch {
    error.value = 'Could not copy the secret.'
  }
}

function deliveryStatusText(d: WebhookDelivery): string {
  if (d.status === 'sent') return d.lastStatusCode ? `Sent · ${d.lastStatusCode}` : 'Sent'
  if (d.status === 'pending') return d.attempts > 0 ? `Retrying (${d.attempts})` : 'Pending'
  if (d.status === 'dropped') return 'Skipped'
  return d.lastStatusCode ? `Failed · ${d.lastStatusCode}` : 'Failed'
}

let pressedOutside = false
function outside(event: MouseEvent) {
  const box = dialog.value?.getBoundingClientRect()
  if (event.target !== dialog.value || !box) return false
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}
function backdropClick(event: MouseEvent) {
  if (pressedOutside && outside(event)) emit('close')
  pressedOutside = false
}
</script>

<template>
  <dialog
    ref="dialog"
    v-glide-size
    class="webhook-dialog popover glass-rim"
    :aria-label="isEditing ? 'Edit webhook' : 'New webhook'"
    @cancel.prevent="emit('close')"
    @pointerdown="pressedOutside = outside($event)"
    @click="backdropClick"
  >
    <div v-if="mounted" class="dialog-body">
      <header class="dialog-header">
        <h2 class="dialog-title">
          {{ isEditing ? (hook?.name || 'Webhook') : (isAlbumHook ? 'New album webhook' : 'New webhook') }}
        </h2>
        <button type="button" class="button button-quiet button-s" @click="emit('close')">Done</button>
      </header>

      <div v-if="isEditing" v-thumb class="segmented" role="tablist" aria-label="Webhook sections">
        <button type="button" role="tab" :aria-selected="tab === 'settings'" @click="tab = 'settings'">Settings</button>
        <button type="button" role="tab" :aria-selected="tab === 'deliveries'" @click="tab = 'deliveries'">Deliveries</button>
      </div>

      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

      <div v-if="revealedSecret" class="sunk-panel secret-box" role="status">
        <p class="secret-title">Signing secret (shown once)</p>
        <p class="hint">Verify <code>X-Tanaka-Signature</code> (HMAC-SHA256) on incoming requests with this key.</p>
        <div class="row">
          <input
            class="secret-value"
            :value="revealedSecret"
            readonly
            aria-label="Webhook signing secret"
            @focus="($event.target as HTMLInputElement).select()"
          >
          <button type="button" class="button button-primary button-m" @click="copySecret">
            {{ copiedSecret ? 'Copied' : 'Copy' }}
          </button>
        </div>
      </div>

      <!-- Settings tab -->
      <form v-if="tab === 'settings'" class="section-stack" @submit.prevent="save">
        <div v-if="hook && !hook.enabled && hook.disabledReason" class="notice notice-error disabled-banner" role="alert">
          <span>{{ hook.disabledReason }}</span>
          <button type="button" class="button button-s" :disabled="busy !== ''" @click="reenable">
            {{ busy === 'reenable' ? 'Enabling…' : 'Re-enable' }}
          </button>
        </div>

        <p v-if="albumUnrestricted" class="notice">
          This album allows every rating. Set a rating limit in Settings or narrow the ratings below so explicit posts stay out of a public channel.
        </p>

        <div class="field-group">
          <span id="webhook-format-label" class="group-label">Format</span>
          <RadioList
            :model-value="format"
            :options="formatOptions"
            labelledby="webhook-format-label"
            size="m"
            @update:model-value="chooseFormat"
          />
        </div>

        <label class="field">
          Webhook URL
          <input
            v-model="url"
            type="url"
            :required="!isEditing"
            :placeholder="isEditing ? hook?.urlHint : (format === 'discord' ? 'https://discord.com/api/webhooks/…' : 'https://…')"
            autocomplete="off"
            spellcheck="false"
            :disabled="busy !== ''"
          >
          <span v-if="isEditing" class="hint">Leave blank to keep the saved URL.</span>
        </label>

        <label class="field">
          Name
          <input
            v-model="name"
            type="text"
            maxlength="80"
            :placeholder="albumTitle || (format === 'discord' ? 'Discord' : 'Webhook')"
            :disabled="busy !== ''"
          >
        </label>

        <fieldset class="field-group">
          <legend class="group-label">Events</legend>
          <div class="chip-row" data-spotlight>
            <label v-for="ev in primaryEvents" :key="ev.value" class="chip chip-check">
              <input type="checkbox" :checked="events.includes(ev.value)" @change="toggleEvent(ev.value)">
              <span>{{ ev.label }}</span>
            </label>
            <template v-if="showRemovalsInline">
              <label v-for="ev in removalEvents" :key="ev.value" class="chip chip-check">
                <input type="checkbox" :checked="events.includes(ev.value)" @change="toggleEvent(ev.value)">
                <span>{{ ev.label }}</span>
              </label>
            </template>
          </div>
        </fieldset>

        <details v-glide-size class="advanced-options">
          <summary class="trigger trigger-s">
            <span>Options</span>
            <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </summary>

          <div class="advanced-body">
            <fieldset v-if="!showRemovalsInline" class="field-group">
              <legend class="group-label">Removal events</legend>
              <div class="chip-row" data-spotlight>
                <label v-for="ev in removalEvents" :key="ev.value" class="chip chip-check">
                  <input type="checkbox" :checked="events.includes(ev.value)" @change="toggleEvent(ev.value)">
                  <span>{{ ev.label }}</span>
                </label>
              </div>
              <p class="hint">Removals within the delay already cancel the pending add automatically.</p>
            </fieldset>

            <div v-if="!isAlbumHook" class="scope-grid">
              <label class="field field-s">
                Board scope
                <span class="trigger select select-s">
                  <select v-model="scopeBoard" :disabled="busy !== ''">
                    <option value="">Any board</option>
                    <option v-for="b in boards" :key="b.key" :value="b.key">{{ b.label || b.key }}</option>
                  </select>
                  <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </span>
              </label>
              <label v-if="showsAlbumEvents" class="field field-s">
                Album scope
                <span class="trigger select select-s">
                  <select v-model="scopeAlbumId" :disabled="busy !== ''">
                    <option :value="null">Any album</option>
                    <option v-for="a in userAlbums" :key="a.id" :value="a.id">{{ a.title }}</option>
                  </select>
                  <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </span>
              </label>
            </div>

            <div class="field field-s">
              Delay
              <div class="delay-row field-box">
                <span class="trigger select select-s">
                  <select v-model="delayPreset" :disabled="busy !== ''">
                    <option v-for="opt in delayPresets" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                  <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </span>
                <input
                  v-if="delayPreset === 'custom'"
                  v-model.number="customDelay"
                  type="number"
                  min="0"
                  max="3600"
                  aria-label="Delay in seconds"
                  class="delay-custom"
                >
              </div>
              <span class="hint">
                Removing within the delay cancels the message, and rapid additions are grouped into one. Once sent, a message cannot be taken back.
              </span>
            </div>

            <div class="field-group">
              <span id="webhook-ratings-label" class="group-label">Allowed ratings</span>
              <RatingStrip
                v-model="ratings"
                kind="include"
                labelledby="webhook-ratings-label"
                :disabled="busy !== ''"
              />
              <p v-if="isAlbumHook && isPolicyRestricted(albumPolicy)" class="hint">
                The album's rating policy is always enforced as a ceiling before delivery.
              </p>
            </div>

            <div class="field-group">
              <span id="webhook-previews-label" class="group-label">Previews</span>
              <RadioList
                v-model="previewMode"
                :options="previewOptions"
                labelledby="webhook-previews-label"
                size="m"
              />
            </div>

            <fieldset class="field-group">
              <legend class="group-label">Include in message</legend>
              <div class="chip-row" data-spotlight>
                <label class="chip chip-check">
                  <input v-model="contentBoardLink" type="checkbox">
                  <span>Board link</span>
                </label>
                <label class="chip chip-check">
                  <input v-model="contentTanakaLink" type="checkbox">
                  <span>Tanaka link</span>
                </label>
                <label class="chip chip-check">
                  <input v-model="contentTags" type="checkbox">
                  <span>Tags</span>
                </label>
                <label class="chip chip-check">
                  <input v-model="contentAlbumName" type="checkbox">
                  <span>Album name</span>
                </label>
              </div>
              <p v-if="(isAlbumHook || showsAlbumEvents) && contentAlbumName && contentTanakaLink" class="hint">
                Album name links to the album's read-only share link when enabled, otherwise to the member album page.
              </p>
            </fieldset>

            <div v-if="showsFavoriteEvents" class="field-group">
              <label class="check">
                <input v-model="includeSync" type="checkbox">
                <span>Include board sync imports</span>
              </label>
              <p class="hint">
                Also fire for favorites imported from a connected board. Not recommended unless you know what you're doing — a first sync can queue hundreds of messages.
              </p>
            </div>

            <div v-if="isEditing && format === 'json'" class="field-group">
              <div class="row between">
                <span class="group-label">Signing secret</span>
                <button
                  type="button"
                  class="button button-s"
                  :disabled="busy !== ''"
                  @click="rotateSecret"
                >
                  {{ busy === 'rotate' ? 'Rotating…' : 'Rotate secret' }}
                </button>
              </div>
              <p class="hint">Sent as <code>X-Tanaka-Signature: sha256=…</code> on every JSON request.</p>
            </div>
          </div>
        </details>

        <p v-if="testResult" class="notice" :class="{ 'notice-error': !testResult.ok }" role="status">
          {{ testResult.ok
            ? `Test delivered (HTTP ${testResult.statusCode || 200}).`
            : `Test failed: ${testResult.error || 'Unknown error'}` }}
        </p>

        <footer class="dialog-footer">
          <div class="row">
            <button
              v-if="isEditing"
              type="button"
              class="button button-m"
              :disabled="busy !== ''"
              @click="sendTest"
            >
              {{ busy === 'test' ? 'Sending…' : 'Send test' }}
            </button>
            <template v-if="isEditing && confirmingDelete">
              <button type="button" class="button button-quiet button-m" @click="confirmingDelete = false">Cancel</button>
              <button type="button" class="button button-danger button-m" :disabled="busy !== ''" @click="remove">
                {{ busy === 'delete' ? 'Deleting…' : 'Confirm delete' }}
              </button>
            </template>
            <button
              v-else-if="isEditing"
              type="button"
              class="button button-quiet button-m button-danger"
              :disabled="busy !== ''"
              @click="confirmingDelete = true"
            >
              Delete
            </button>
          </div>
          <button type="submit" class="button button-primary button-m" :disabled="busy !== ''">
            {{ busy === 'save' ? 'Saving…' : (isEditing ? 'Save' : 'Create webhook') }}
          </button>
        </footer>
      </form>

      <!-- Deliveries tab -->
      <div v-else class="section-stack">
        <div class="row between">
          <p class="meta">Recent deliveries (kept for 7 days)</p>
          <button type="button" class="button button-s" :disabled="busy !== ''" @click="sendTest">
            {{ busy === 'test' ? 'Sending…' : 'Send test' }}
          </button>
        </div>

        <p v-if="testResult" class="notice" :class="{ 'notice-error': !testResult.ok }" role="status">
          {{ testResult.ok
            ? `Test delivered (HTTP ${testResult.statusCode || 200}).`
            : `Test failed: ${testResult.error || 'Unknown error'}` }}
        </p>

        <p v-if="loadingDeliveries && !deliveries.length" class="meta">Loading…</p>
        <ul v-else-if="deliveries.length" class="list" data-spotlight aria-label="Recent webhook deliveries">
          <li v-for="d in deliveries" :key="d.id" class="list-row delivery-row">
            <div class="row-text">
              <span class="row-title">
                {{ eventLabel(d.event) }}
                <template v-if="d.postId"> · #{{ d.postId }}</template>
              </span>
              <span class="row-meta">
                {{ ageOf(d.createdAt) || 'just now' }}
                <template v-if="d.actorName"> · {{ d.actorName }}</template>
                <template v-if="d.lastError"> · {{ d.lastError }}</template>
              </span>
            </div>
            <span class="delivery-status" :class="`status-${d.status}`">{{ deliveryStatusText(d) }}</span>
          </li>
        </ul>
        <p v-else class="meta">No deliveries yet.</p>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.webhook-dialog {
  box-sizing: border-box;
  width: min(34rem, calc(100vw - 2rem));
  max-height: calc(100dvh - 3rem);
  padding: 0;
  border: 0;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  color: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
  overflow: hidden;
}

.webhook-dialog[open] {
  display: flex;
  flex-direction: column;
}

.webhook-dialog::backdrop {
  background: hsl(var(--compl-background) / 55%);
}

.dialog-body {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-5);
  overflow-y: auto;
  overscroll-behavior: contain;
  min-height: 0;
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.dialog-title {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}

.section-stack {
  display: grid;
  gap: var(--space-4);
}

.field-group {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: 0;
}

.group-label {
  margin: 0;
  padding-inline-start: var(--inset-s);
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.advanced-options > summary {
  width: fit-content;
}

.advanced-body {
  display: grid;
  gap: var(--space-4);
  margin-top: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-m);
  background: var(--fill-track);
  box-shadow: var(--sunk);
}

.scope-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: var(--space-2);
}

.scope-grid .select,
.delay-row .select {
  width: 100%;
}

.delay-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.delay-custom {
  width: 6.5rem;
  flex-shrink: 0;
}

.secret-box {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-m);
  background: var(--fill-track);
  box-shadow: var(--sunk);
}

.secret-title {
  margin: 0;
  font-size: var(--type-control-m);
  font-weight: 700;
}

.secret-value {
  flex: 1;
  min-width: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.row.between {
  justify-content: space-between;
}

.disabled-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.dialog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding-top: var(--space-2);
}

.meta,
.hint,
.row-meta {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}

.field-group > .hint,
.meta {
  padding-inline-start: var(--inset-s);
}

.delivery-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-inline: var(--space-3);
}

.row-text {
  display: grid;
  min-width: 0;
}

.row-title {
  font-size: var(--type-control-l);
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.delivery-status {
  flex-shrink: 0;
  font-size: var(--type-control-s);
  font-weight: 700;
  color: hsl(var(--text-muted));
}

.delivery-status.status-failed {
  color: hsl(var(--danger));
}

@media (max-width: 600px) {
  .webhook-dialog {
    width: calc(100vw - 1rem);
  }
  .dialog-body {
    padding: var(--space-4);
  }
  .scope-grid {
    grid-template-columns: 1fr;
  }
}
</style>
