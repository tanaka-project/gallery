<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { springEnter, springLeave } from '@/modules/motion'
import { ageOf } from '@/modules/age'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'
import { offlineStatus } from '@/modules/offlineStatus'
import { isLocalAlbum, removeAlbumLocal, updateAlbumLocal } from '@/modules/accountMirror'
import {
  albumsApi,
  isPolicyRestricted,
  normalizeRatingPolicy,
  policySummary,
  type Album,
  type AlbumDetail,
  type AlbumInvite,
  type AlbumMember,
  type AlbumMembersResponse,
  type RatingPolicy
} from '@/modules/albums'
import {
  listWebhooks,
  updateWebhook,
  type WebhookItem
} from '@/modules/webhooks'
import AlbumLinkPreview from '@/components/albumLinkPreview.vue'
import WebhookEditorDialog from '@/components/webhookEditorDialog.vue'
import WebhookRow from '@/components/webhookRow.vue'

const props = defineProps<{
  album: AlbumDetail
  open: boolean
}>()

const emit = defineEmits<{
  close: []
  updated: [album: Partial<Album>]
  reload: []
  deleted: []
  left: []
}>()

const router = useRouter()
const auth = useAuthStore()
const dialog = ref<HTMLDialogElement>()
const tab = ref<'sharing' | 'webhooks' | 'settings'>('sharing')

const isOwner = computed(() => props.album.role === 'owner')
const address = computed(() => `${albumsApi}/${encodeURIComponent(String(props.album.id))}`)
const blocked = computed(() => {
  if (!offlineStatus.online || !offlineStatus.apiReachable) return 'Needs a connection.'
  if (isLocalAlbum(props.album.id)) return 'Available once this album is saved to your account.'
  return ''
})

const shareEnabled = computed({
  get: () => Boolean(props.album.shareToken),
  set: (value: boolean) => { void toggleShare(value) }
})

const shareLink = computed(() => {
  if (!props.album.shareToken) return ''
  return new URL(router.resolve({
    name: 'shared-album', params: { token: props.album.shareToken }
  }).href, window.location.origin).href
})

const shareOptions = [
  { value: false, label: 'Off' },
  { value: true, label: 'On' }
] as const

const busy = ref('')
const error = ref('')
const copiedKey = ref('')
const preview = ref<string>()
function togglePreview(token: string) {
  preview.value = preview.value === token ? undefined : token
}

// Sharing state
const membersData = ref<AlbumMembersResponse>()
const invites = ref<AlbumInvite[]>([])
const loadingAccess = ref(false)
const showInviteForm = ref(false)
const inviteExpiry = ref<number | null>(168)
const inviteMaxUses = ref<number | null>(5)
const confirmingMember = ref<number | null>(null)

// Settings state
const title = ref(props.album.title)
const policy = ref<RatingPolicy>(normalizeRatingPolicy(props.album.ratings))
const confirmingDelete = ref(false)
const confirmingLeave = ref(false)

// Webhooks state
const albumHooks = ref<WebhookItem[]>([])
const loadingHooks = ref(false)
const togglingHookId = ref<number | null>(null)
const hookEditorOpen = ref(false)
const editingHook = ref<WebhookItem | null>(null)

watch(() => props.album.title, (next) => { title.value = next })
watch(() => props.album.ratings, (next) => { policy.value = normalizeRatingPolicy(next) })

const mounted = ref(false)
let closing = false

watch(() => props.open, async (isOpen) => {
  error.value = ''
  copiedKey.value = ''
  confirmingMember.value = null
  confirmingDelete.value = false
  confirmingLeave.value = false
  showInviteForm.value = false
  preview.value = undefined
  title.value = props.album.title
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
  mounted.value = true
  tab.value = 'sharing'
  await nextTick()
  if (dialog.value && !dialog.value.open) {
    dialog.value.showModal()
    springEnter(dialog.value, () => {})
  }
  if (!blocked.value) {
    void loadAccess()
    if (isOwner.value) void loadAlbumHooks()
  }
})

async function loadAlbumHooks() {
  loadingHooks.value = true
  try {
    albumHooks.value = await listWebhooks(props.album.id)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not load webhooks.'
  } finally {
    loadingHooks.value = false
  }
}

function openNewHook() {
  editingHook.value = null
  hookEditorOpen.value = true
}

function openEditHook(hook: WebhookItem) {
  editingHook.value = hook
  hookEditorOpen.value = true
}

async function toggleAlbumHook(hook: WebhookItem, next: boolean) {
  if (togglingHookId.value !== null || blocked.value) return
  togglingHookId.value = hook.id
  error.value = ''
  try {
    const updated = await updateWebhook(hook.id, { enabled: next }, auth.csrfToken)
    albumHooks.value = albumHooks.value.map((item) => (item.id === updated.id ? updated : item))
    emit('updated', { hasWebhooks: albumHooks.value.some((h) => h.enabled) })
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not update webhook.'
  } finally {
    togglingHookId.value = null
  }
}

function onHookSaved(saved: WebhookItem) {
  const exists = albumHooks.value.some((item) => item.id === saved.id)
  albumHooks.value = exists
    ? albumHooks.value.map((item) => (item.id === saved.id ? saved : item))
    : [saved, ...albumHooks.value]
  editingHook.value = saved
  emit('updated', { hasWebhooks: albumHooks.value.some((h) => h.enabled) })
}

function onHookDeleted(id: number) {
  albumHooks.value = albumHooks.value.filter((item) => item.id !== id)
  emit('updated', { hasWebhooks: albumHooks.value.some((h) => h.enabled) })
}

async function loadAccess() {
  loadingAccess.value = true
  error.value = ''
  try {
    const requests: Promise<unknown>[] = [
      tanakaRequest<AlbumMembersResponse>(`${address.value}/access/members`).then((res) => {
        membersData.value = res
      })
    ]
    if (isOwner.value) {
      requests.push(
        tanakaRequest<AlbumInvite[]>(`${address.value}/access/invites`).then((res) => {
          invites.value = res
        })
      )
    }
    await Promise.all(requests)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not load album access.'
  } finally {
    loadingAccess.value = false
  }
}

async function run(key: string, work: () => Promise<void>) {
  if (busy.value) return
  busy.value = key
  error.value = ''
  try {
    await work()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not update this album.'
  } finally {
    busy.value = ''
  }
}

function toggleShare(enabled: boolean, reset = false) {
  if (blocked.value) return
  return run('share', async () => {
    const updated = await tanakaRequest<Album>(
      `${address.value}/share`,
      enabled ? 'PUT' : 'DELETE',
      enabled && reset ? { reset: true } : undefined,
      auth.csrfToken
    )
    updateAlbumLocal({ id: props.album.id, shareToken: updated.shareToken })
    emit('updated', { shareToken: updated.shareToken })
    copiedKey.value = ''
  })
}

async function copyText(key: string, value: string) {
  try {
    await navigator.clipboard.writeText(value)
    copiedKey.value = key
  } catch {
    error.value = 'Could not copy the link.'
  }
}

function inviteUrl(token: string) {
  return new URL(router.resolve({
    name: 'album-invite', params: { token }
  }).href, window.location.origin).href
}

function inviteMeta(invite: AlbumInvite) {
  const parts: string[] = []
  if (invite.expiresAt) {
    const ms = Date.parse(invite.expiresAt) - Date.now()
    if (ms <= 0) parts.push('Expired')
    else if (ms < 3600_000) parts.push('Less than an hour left')
    else if (ms < 86_400_000) parts.push(`${Math.ceil(ms / 3600_000)}h left`)
    else parts.push(`${Math.ceil(ms / 86_400_000)}d left`)
  } else {
    parts.push('No expiry')
  }
  if (invite.maxUses !== null) {
    parts.push(`${invite.uses}/${invite.maxUses} ${invite.maxUses === 1 ? 'use' : 'uses'}`)
  } else {
    parts.push(invite.uses === 0 ? 'Unlimited uses' : `${invite.uses} used · unlimited`)
  }
  return parts.join(' · ')
}

function memberMeta(member: AlbumMember) {
  const joined = ageOf(member.joinedAt)
  const posts = `${member.itemCount} ${member.itemCount === 1 ? 'post' : 'posts'}`
  return joined ? `Joined ${joined} · ${posts}` : posts
}

function createInvite() {
  return run('create-invite', async () => {
    const created = await tanakaRequest<AlbumInvite>(
      `${address.value}/access/invites`,
      'POST',
      { expiresInHours: inviteExpiry.value, maxUses: inviteMaxUses.value },
      auth.csrfToken
    )
    invites.value = [created, ...invites.value]
    showInviteForm.value = false
    await copyText(`invite-${created.id}`, inviteUrl(created.token))
  })
}

function revokeInvite(invite: AlbumInvite) {
  return run(`revoke-${invite.id}`, async () => {
    await tanakaRequest(`${address.value}/access/invites/${invite.id}`, 'DELETE', undefined, auth.csrfToken)
    invites.value = invites.value.filter((row) => row.id !== invite.id)
  })
}

function removeMember(member: AlbumMember) {
  return run(`member-${member.userId}`, async () => {
    await tanakaRequest(`${address.value}/access/members/${member.userId}`, 'DELETE', undefined, auth.csrfToken)
    if (membersData.value) {
      membersData.value = {
        ...membersData.value,
        members: membersData.value.members.filter((row) => row.userId !== member.userId)
      }
      const memberCount = membersData.value.members.length
      updateAlbumLocal({ id: props.album.id, memberCount })
      emit('updated', { memberCount })
    }
    confirmingMember.value = null
  })
}

function saveTitle() {
  const next = title.value.trim()
  if (!next || next === props.album.title) return
  return run('rename', async () => {
    const updated = await tanakaRequest<Album>(address.value, 'PATCH', { title: next }, auth.csrfToken)
    updateAlbumLocal({ id: props.album.id, title: updated.title })
    emit('updated', { title: updated.title })
  })
}

function savePolicy(next: RatingPolicy) {
  const previous = policy.value
  policy.value = next
  return run('policy', async () => {
    try {
      const updated = await tanakaRequest<Album>(address.value, 'PATCH', { ratings: next }, auth.csrfToken)
      updateAlbumLocal({ id: props.album.id, ratings: updated.ratings })
      emit('updated', { ratings: updated.ratings })
      emit('reload')
    } catch (reason) {
      policy.value = previous
      throw reason
    }
  })
}

function deleteAlbum() {
  return run('delete', async () => {
    await tanakaRequest(address.value, 'DELETE', undefined, auth.csrfToken)
    removeAlbumLocal(props.album.id)
    emit('deleted')
    emit('close')
  })
}

function leaveAlbum() {
  return run('leave', async () => {
    await tanakaRequest(`${address.value}/access/members/me`, 'DELETE', undefined, auth.csrfToken)
    removeAlbumLocal(props.album.id)
    emit('left')
    emit('close')
  })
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
    class="album-dialog popover glass-rim"
    :aria-label="isOwner ? 'Share and settings' : 'Album info'"
    @cancel.prevent="emit('close')"
    @pointerdown="pressedOutside = outside($event)"
    @click="backdropClick"
  >
    <div v-if="mounted" class="dialog-body">
      <header class="dialog-header">
        <h2 class="dialog-title">{{ isOwner ? 'Share & settings' : 'Album info' }}</h2>
        <button type="button" class="button button-quiet button-s" @click="emit('close')">Done</button>
      </header>

      <div v-if="isOwner" v-thumb class="segmented" role="tablist" aria-label="Album sections">
        <button type="button" role="tab" :aria-selected="tab === 'sharing'" @click="tab = 'sharing'">Sharing</button>
        <button type="button" role="tab" :aria-selected="tab === 'webhooks'" @click="tab = 'webhooks'">Webhooks</button>
        <button type="button" role="tab" :aria-selected="tab === 'settings'" @click="tab = 'settings'">Settings</button>
      </div>

      <p v-if="blocked" class="notice" role="status">{{ blocked }}</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

      <!-- Owner: Sharing -->
      <div v-if="isOwner && tab === 'sharing'" class="section-stack">
        <section class="group">
          <SettingRow
            name="album-share-link"
            label="Read-only link"
            help="Anyone with the link can view without signing in."
          >
            <StateSwitch
              v-model="shareEnabled"
              :options="shareOptions"
              label="Read-only link"
              size="m"
              :class="{ 'is-disabled': Boolean(blocked) || busy !== '' }"
            />
          </SettingRow>
          <div v-if="shareLink" class="share-box">
            <input
              class="share-link"
              :value="shareLink"
              readonly
              aria-label="Shared album link"
              @focus="($event.target as HTMLInputElement).select()"
            >
            <div class="row share-actions">
              <button
                type="button"
                class="button button-primary button-m"
                @click="copyText('share', shareLink)"
              >
                {{ copiedKey === 'share' ? 'Copied' : 'Copy link' }}
              </button>
              <a class="button button-m" :href="shareLink">Open</a>
              <button type="button" class="trigger" :aria-expanded="preview === album.shareToken"
                :disabled="!!blocked || !!busy" @click="togglePreview(album.shareToken!)">
                Preview
                <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              <button
                type="button"
                class="button button-quiet button-m button-danger"
                :disabled="Boolean(blocked) || busy !== ''"
                @click="toggleShare(true, true)"
              >
                Reset
              </button>
            </div>
            <AlbumLinkPreview v-if="preview && preview === album.shareToken" :key="preview" :album="album" :token="preview" />
          </div>
        </section>

        <section class="group">
          <div class="group-head">
            <h3 class="group-label">Invites</h3>
            <button
              type="button"
              class="button button-s"
              :disabled="Boolean(blocked) || busy !== ''"
              :aria-expanded="showInviteForm"
              @click="showInviteForm = !showInviteForm"
            >
              {{ showInviteForm ? 'Cancel' : 'New invite' }}
            </button>
          </div>

          <form v-if="showInviteForm" class="sunk-panel" @submit.prevent="createInvite">
            <div class="invite-controls">
              <label class="field field-s">
                Expires
                <span class="trigger select select-s">
                  <select v-model="inviteExpiry" :disabled="busy !== ''">
                    <option :value="24">24 hours</option>
                    <option :value="168">7 days</option>
                    <option :value="720">30 days</option>
                    <option :value="null">Never</option>
                  </select>
                  <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </span>
              </label>
              <label class="field field-s">
                Uses
                <span class="trigger select select-s">
                  <select v-model="inviteMaxUses" :disabled="busy !== ''">
                    <option :value="1">1 use</option>
                    <option :value="5">5 uses</option>
                    <option :value="25">25 uses</option>
                    <option :value="null">Unlimited</option>
                  </select>
                  <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </span>
              </label>
            </div>
            <p class="hint">Members can add posts and remove their own.</p>
            <div class="row end">
              <button type="submit" class="button button-primary button-m" :disabled="busy !== ''">
                {{ busy === 'create-invite' ? 'Creating…' : 'Create & copy link' }}
              </button>
            </div>
          </form>

          <p v-if="loadingAccess && !invites.length" class="meta">Loading…</p>
          <ul v-else-if="invites.length" class="list" data-spotlight aria-label="Active invites">
            <li v-for="invite in invites" :key="invite.id" class="list-row access-row invite-row">
              <div class="row-text">
                <button type="button" class="trigger trigger-s invite-preview"
                  :aria-expanded="preview === invite.token" :disabled="!!blocked || !!busy"
                  @click="togglePreview(invite.token)">
                  Preview
                  <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </button>
                <span class="row-meta">{{ inviteMeta(invite) }}</span>
              </div>
              <div class="row">
                <button
                  type="button"
                  class="button button-s"
                  @click="copyText(`invite-${invite.id}`, inviteUrl(invite.token))"
                >
                  {{ copiedKey === `invite-${invite.id}` ? 'Copied' : 'Copy' }}
                </button>
                <button
                  type="button"
                  class="button button-quiet button-s button-danger"
                  :disabled="busy !== ''"
                  @click="revokeInvite(invite)"
                >
                  Revoke
                </button>
              </div>
              <AlbumLinkPreview v-if="preview === invite.token" :key="invite.token" :album="album" :token="invite.token" :invite="invite.id" />
            </li>
          </ul>
          <p v-else-if="!showInviteForm" class="meta">No active invites.</p>
        </section>

        <section class="group">
          <h3 class="group-label">Members</h3>
          <p v-if="loadingAccess && !membersData" class="meta">Loading…</p>
          <ul v-else-if="membersData?.members.length" class="list" data-spotlight aria-label="Album members">
            <li v-for="member in membersData.members" :key="member.userId" class="list-row access-row">
              <div class="person-cell">
                <span class="person-avatar"><Avatar :src="member.avatar ?? null" :name="member.name" /></span>
                <div class="row-text">
                  <span class="row-title">{{ member.name }}</span>
                  <span class="row-meta">{{ memberMeta(member) }}</span>
                </div>
              </div>
              <div v-if="confirmingMember === member.userId" class="row">
                <button type="button" class="button button-quiet button-s" @click="confirmingMember = null">Cancel</button>
                <button
                  type="button"
                  class="button button-danger button-s"
                  :disabled="busy !== ''"
                  @click="removeMember(member)"
                >
                  Remove
                </button>
              </div>
              <button
                v-else
                type="button"
                class="button button-quiet button-s button-danger"
                :disabled="busy !== ''"
                @click="confirmingMember = member.userId"
              >
                Remove
              </button>
            </li>
          </ul>
          <p v-if="confirmingMember !== null" class="hint">Their posts stay in the album.</p>
          <p v-else-if="membersData && !membersData.members.length" class="meta">Only you so far.</p>
        </section>
      </div>

      <!-- Owner: Webhooks -->
      <div v-else-if="isOwner && tab === 'webhooks'" class="section-stack">
        <p v-if="!isPolicyRestricted(album.ratings)" class="notice">
          This album has no rating limit. Set one in Settings or narrow each webhook's rating filter.
        </p>

        <section class="group">
          <div class="group-head">
            <h3 class="group-label">Album webhooks</h3>
            <button
              type="button"
              class="button button-primary button-s"
              :disabled="Boolean(blocked)"
              @click="openNewHook"
            >
              Add webhook
            </button>
          </div>

          <p v-if="loadingHooks && !albumHooks.length" class="meta">Loading…</p>
          <div v-else-if="albumHooks.length" class="hook-list" aria-label="Album webhooks">
            <WebhookRow
              v-for="hook in albumHooks"
              :key="hook.id"
              :hook="hook"
              :disabled="Boolean(blocked)"
              :busy="togglingHookId === hook.id"
              @toggle="(value) => toggleAlbumHook(hook, value)"
              @edit="openEditHook(hook)"
            />
          </div>
          <p v-else class="meta">No webhooks for this album yet. Fires for any member's approved additions.</p>
        </section>
      </div>

      <!-- Owner: Settings -->
      <div v-else-if="isOwner && tab === 'settings'" class="section-stack">
        <form class="group" @submit.prevent="saveTitle">
          <label class="field">
            Album name
            <div class="rename-row">
              <input v-model="title" required maxlength="100" :disabled="Boolean(blocked) || busy !== ''">
              <button
                type="submit"
                class="button button-primary button-m"
                :disabled="Boolean(blocked) || busy !== '' || !title.trim() || title.trim() === album.title"
              >
                Save
              </button>
            </div>
          </label>
        </form>

        <section class="group">
          <h3 id="album-rating-policy-label" class="group-label">Allowed ratings</h3>
          <RatingStrip
            kind="policy"
            :policy="policy"
            labelledby="album-rating-policy-label"
            :disabled="Boolean(blocked) || busy !== ''"
            @update:policy="savePolicy"
          />
          <p class="hint">
            Blocked posts are hidden, not deleted. Moebooru Safe follows the stricter of General and Sensitive.
          </p>
        </section>

        <section class="group danger-group">
          <h3 class="group-label">Danger zone</h3>
          <div v-if="!confirmingDelete" class="danger-row">
            <p class="hint">Deletes this album and its invites for everyone. Posts stay on their boards.</p>
            <button
              type="button"
              class="button button-quiet button-m button-danger"
              :disabled="Boolean(blocked) || busy !== ''"
              @click="confirmingDelete = true"
            >
              Delete album
            </button>
          </div>
          <div v-else class="sunk-panel">
            <p class="hint">Delete “{{ album.title }}” for good? Posts stay on their boards and in your favorites.</p>
            <div class="row end">
              <button type="button" class="button button-m" @click="confirmingDelete = false">Cancel</button>
              <button type="button" class="button button-danger button-m" :disabled="busy !== ''" @click="deleteAlbum">
                Delete album
              </button>
            </div>
          </div>
        </section>
      </div>

      <!-- Member: Album info -->
      <div v-else class="section-stack">
        <p v-if="album.hasWebhooks" class="notice">
          Additions to this album are posted to a webhook with your username.
        </p>

        <section v-if="isPolicyRestricted(album.ratings)" class="group">
          <h3 class="group-label">Allowed ratings</h3>
          <p class="meta">{{ policySummary(album.ratings) }}</p>
        </section>

        <section class="group">
          <h3 class="group-label">People</h3>
          <p v-if="loadingAccess && !membersData" class="meta">Loading…</p>
          <ul v-else-if="membersData" class="list" aria-label="Album people">
            <li class="list-row access-row">
              <div class="person-cell">
                <span class="person-avatar"><Avatar :src="membersData.owner.avatar ?? null" :name="membersData.owner.name" /></span>
                <div class="row-text">
                  <span class="row-title">{{ membersData.owner.name }}</span>
                  <span class="row-meta">Owner</span>
                </div>
              </div>
            </li>
            <li v-for="member in membersData.members" :key="member.userId" class="list-row access-row">
              <div class="person-cell">
                <span class="person-avatar"><Avatar :src="member.avatar ?? null" :name="member.name" /></span>
                <div class="row-text">
                  <span class="row-title">{{ member.name }}{{ member.userId === auth.user?.id ? ' (you)' : '' }}</span>
                  <span class="row-meta">{{ memberMeta(member) }}</span>
                </div>
              </div>
            </li>
          </ul>
        </section>

        <section class="group danger-group">
          <div v-if="!confirmingLeave" class="danger-row">
            <p class="hint">You can add posts and remove your own. Posts you added stay if you leave.</p>
            <button
              type="button"
              class="button button-quiet button-m button-danger"
              :disabled="Boolean(blocked) || busy !== ''"
              @click="confirmingLeave = true"
            >
              Leave album
            </button>
          </div>
          <div v-else class="sunk-panel">
            <p class="hint">Leave “{{ album.title }}”? Posts you added stay in the album.</p>
            <div class="row end">
              <button type="button" class="button button-m" @click="confirmingLeave = false">Cancel</button>
              <button type="button" class="button button-danger button-m" :disabled="busy !== ''" @click="leaveAlbum">
                Leave album
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  </dialog>

  <WebhookEditorDialog
    :open="hookEditorOpen"
    :hook="editingHook"
    :album-id="album.id"
    :album-title="album.title"
    :album-ratings="album.ratings"
    @close="hookEditorOpen = false"
    @saved="onHookSaved"
    @deleted="onHookDeleted"
  />
</template>

<style scoped>
.album-dialog {
  box-sizing: border-box;
  width: min(32rem, calc(100vw - 2rem));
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

.album-dialog[open] {
  display: flex;
  flex-direction: column;
}

.album-dialog::backdrop {
  background: hsl(var(--compl-background) / 55%);
}

.dialog-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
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

.section-stack, .group { grid-template-columns: minmax(0, 1fr); }

.section-stack {
  display: grid;
  gap: var(--space-5);
}

.group {
  display: grid;
  gap: var(--space-3);
}

.group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.group-label {
  margin: 0;
  padding-inline-start: var(--inset-s);
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}

.share-box {
  container-type: inline-size;
  display: grid;
  gap: var(--space-2);
}

@container (max-width: 22rem) {
  .share-actions .trigger { justify-content: center; }
  .row.share-actions { display: grid; grid-template-columns: 1fr 1fr; }
}

.share-link {
  width: 100%;
  box-sizing: border-box;
}

.sunk-panel {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-m);
  background: var(--fill-track);
  box-shadow: var(--sunk);
}

.invite-controls {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
}

.invite-controls .select {
  width: 100%;
}

.access-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-inline: var(--space-3);
}

.invite-row { flex-wrap: wrap; row-gap: var(--space-1); padding-block: var(--space-2); }
.invite-preview { justify-self: start; margin-bottom: var(--space-1); }
.invite-row > .row { gap: var(--space-1); }
.invite-row > .link-preview { flex: 1 0 100%; }

.row-text {
  display: grid;
  min-width: 0;
}

.row-title {
  overflow: hidden;
  font-size: var(--type-control-l);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-meta, .meta, .hint {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}

.meta {
  padding-inline-start: var(--inset-s);
}

.rename-row {
  display: flex;
  gap: var(--space-2);
}

.rename-row input {
  flex: 1;
  min-width: 0;
}

.danger-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.danger-row .hint {
  flex: 1 1 14rem;
}

.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.row.end {
  justify-content: flex-end;
}

.hook-list {
  display: grid;
  gap: var(--space-2);
}

.is-disabled {
  opacity: 0.45;
  pointer-events: none;
}

@media (max-width: 370px) {
  .dialog-body > .segmented button { padding-inline: var(--space-1); }
  .dialog-title { font-size: var(--type-heading); }
}
@media (max-width: 600px) {
  .album-dialog {
    width: calc(100vw - 1rem);
  }
  .dialog-body {
    padding: var(--space-4);
  }
  .invite-controls {
    grid-template-columns: 1fr;
  }
}
.person-cell {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  flex: 1;
}

.person-avatar {
  width: 2rem;
  height: 2rem;
  flex: none;
}

</style>
