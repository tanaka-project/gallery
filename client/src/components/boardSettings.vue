<script setup lang="ts">
import { boardAddress } from '@/modules/boardAddress'
import VaultSettings from '@/components/vaultSettings.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { springEnter, springLeave, stopMotion } from '@/modules/motion'
import { useRoute } from 'vue-router'
import {
  addBoard, boardCatalog, boardKey, boards, canConnectAccount, detectBoard, loadBoardProfile, moebooruPasswordSignIn,
  galleryLink, removeBoard, type Board, type BoardFamily
} from '@/modules/boards'
import { connectBoardAccount, disconnectBoardAccount, setFavoriteSync, setRelayReads, syncFavoritesNow, type SyncProgress } from '@/modules/boardAccounts'
import { requestUnlock, vaultState, withVault } from '@/modules/vault'
import { danbooruPermissions } from '@/modules/danbooruPermissions'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const auth = useAuthStore()
onMounted(() => {
  if (auth.user) void loadBoardProfile()
})
const url = ref('')
const mode = ref<BoardFamily | 'auto'>('auto')
const checking = ref(false)
const error = ref('')
const added = ref('')
const busy = ref('')
const opened = ref('')
const username = ref('')
const secret = ref('')
// How a Moebooru account signs in. An API key needs no salt and is checked
// when the account is connected.
const moebooruKind = ref<'apikey' | 'password'>('apikey')
const accountError = ref('')
const accountNote = ref('')
let active = true
const dialog = ref<HTMLDialogElement>()
let closing = false
function openDialog() {
  error.value = added.value = ''
  const el = dialog.value
  if (!el) return
  el.showModal()
  springEnter(el, () => {})
}
function closeDialog() {
  const el = dialog.value
  if (!el || closing) return
  closing = true
  springLeave(el, () => {
    error.value = ''
    el.close()
    closing = false
  })
}
onBeforeUnmount(() => {
  active = false
  if (dialog.value) stopMotion(dialog.value)
})

const suggestions = computed(() => boardCatalog.filter((preset) => !boards.value.some((board) => board.key === preset.key)))
const familyName = (family: BoardFamily) => family === 'danbooru2' ? 'Danbooru2' : 'Moebooru'

function statusNote(board: Board) {
  if (board.relayStatus === 'blocked') return 'blocked by board'
  if (board.relayStatus === 'challenge') return 'security check'
  return ''
}

function accountLine(board: Board) {
  const family = board.corsReads === false && !board.base.startsWith('http:')
    ? `${familyName(board.family)}, through Tanaka`
    : familyName(board.family)
  const parts = [family]
  if (board.account) {
    parts.push(board.account.username)
    if (board.account.syncFavorites) parts.push('favorites synced')
  }
  const note = statusNote(board)
  if (note) parts.push(note)
  return parts.join(' · ')
}

async function save() {
  error.value = ''
  added.value = ''
  const base = boardAddress(url.value)
  if (!base) {
    error.value = 'Enter a board address like danbooru.donmai.us.'
    return
  }
  checking.value = true
  try {
    let family = mode.value
    if (family === 'auto') {
      const known = [...boards.value, ...boardCatalog].find((board) => board.key === boardKey(base))?.family
      try {
        family = known ?? await detectBoard(base)
      } catch {
        error.value = auth.user
          ? 'Tanaka couldn’t identify this board. Choose its software and try again.'
          : 'Could not reach the board from this browser. Choose its software, or sign in so Tanaka can check it for you.'
        return
      }
    }
    if (!active) return
    const key = await addBoard(base, family)
    added.value = key
    closeDialog()
    url.value = ''
    mode.value = 'auto'
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not add this board.'
  } finally {
    checking.value = false
  }
}

async function run(key: string, action: () => Promise<unknown>) {
  busy.value = key
  error.value = ''
  accountError.value = ''
  try {
    await action()
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : 'Could not update this board.'
    if (opened.value === key) accountError.value = message
    else error.value = message
  } finally {
    busy.value = ''
  }
}

function addPreset(preset: (typeof boardCatalog)[number]) {
  added.value = ''
  void run(preset.key, async () => {
    added.value = await addBoard(preset.base, preset.family)
    closeDialog()
  })
}

function remove(board: Board) {
  if (opened.value === board.key) opened.value = ''
  void run(board.key, () => removeBoard(board.key))
}

watch(vaultState, state => {
  if (state === 'locked') {
    opened.value = ''
    username.value = ''
    secret.value = ''
  }
})

function toggleAccount(board: Board) {
  opened.value = opened.value === board.key ? '' : board.key
  username.value = board.account?.username ?? ''
  secret.value = ''
  moebooruKind.value = 'apikey'
  accountError.value = ''
  accountNote.value = ''
}

function connect(board: Board) {
  void run(board.key, async () => {
    const kind = moebooruPasswordSignIn(board) ? moebooruKind.value : 'apikey'
    await withVault(() => connectBoardAccount(board.key, username.value, secret.value, kind))
    secret.value = ''
    accountNote.value = board.family === 'moebooru' && kind === 'password'
      ? 'Account saved. The board will check your password when you favorite your first post.'
      : 'Account connected.'
  })
}

function sync(board: Board, enabled: boolean) {
  accountNote.value = ''
  void run(board.key, async () => {
    const imported = await withVault(() => setFavoriteSync(board.key, enabled, showProgress))
    accountNote.value = enabled ? importedText(imported) : 'New favorites will stay in Tanaka.'
  })
}

function toggleRelayReads(board: Board, enabled: boolean) {
  accountNote.value = ''
  void run(board.key, async () => {
    await setRelayReads(board.key, enabled)
    accountNote.value = enabled
      ? 'Tanaka will use this account when reading this board.'
      : 'Tanaka will read this board anonymously.'
  })
}

function needsRelayReads(board: Board) {
  return board.corsReads === false || board.base.startsWith('http:')
}

function syncNow(board: Board) {
  accountNote.value = ''
  void run(board.key, async () => {
    accountNote.value = importedText(await withVault(() => syncFavoritesNow(board.key, false, showProgress)))
  })
}

const showProgress: SyncProgress = (stage, count, total) => {
  accountNote.value = stage === 'reading'
    ? `Reading favorites from the board… ${count}`
    : `Adding favorites to Tanaka… ${count} of ${total}`
}

const copied = ref(false)
async function copyPermissions() {
  await navigator.clipboard.writeText(danbooruPermissions.flatMap((group) => group.permissions).join('\n')).catch(() => {})
  copied.value = true
  setTimeout(() => { copied.value = false }, 1500)
}

function importedText(count: number) {
  return count ? `Tanaka brought back ${count.toLocaleString()} favorite${count === 1 ? '' : 's'} from the board!` : 'All caught up!'
}
</script>

<template>
    <section id="boards" aria-labelledby="boards-title">
      <div class="page-title-row">
        <h2 id="boards-title" class="section-title">Board connections</h2>
        <button class="button button-primary button-m" :disabled="!!busy" @click="openDialog">Add board</button>
      </div>
      <ul v-if="boards.length" class="list board-list">
        <li v-for="board in boards" :key="board.key" class="board-entry">
          <div class="list-row">
            <RouterLink class="list-main" :to="galleryLink(board.key)">
              <span class="list-title">{{ board.label }}</span>
              <small class="list-meta">{{ accountLine(board) }}</small>
            </RouterLink>
            <button
              v-if="auth.user"
              type="button"
              class="button button-m button-quiet"
              :aria-expanded="opened === board.key"
              :aria-controls="`account-${board.key}`"
              @click="toggleAccount(board)"
            >
              Account
            </button>
            <button type="button" class="button button-m button-quiet button-danger" :disabled="busy === board.key" @click="remove(board)">Remove</button>
          </div>
          <div v-if="opened === board.key" :id="`account-${board.key}`" class="account-panel stack">
            <template v-if="!canConnectAccount(board)">
              <p class="page-subtitle">Tanaka can browse this board, but can’t sign in yet.</p>
            </template>
            <div v-else-if="vaultState === 'locked'" class="locked-accounts">
              <p>Board accounts are locked in this browser.</p>
              <button type="button" class="button button-primary button-m" @click="requestUnlock()">Unlock</button>
            </div>
            <template v-else-if="board.account">
              <p>Signed in as <strong>{{ board.account.username }}</strong>.</p>
              <div class="row account-setting-row" :inert="busy === board.key">
                <strong>Sync favorites</strong>
                <PreferenceChoice :model-value="board.account.syncFavorites" label="Sync favorites"
                  :options="[false, true]" @update:model-value="sync(board, $event)" />
              </div>
              <div v-if="needsRelayReads(board)" class="row account-setting-row" :inert="busy === board.key">
                <div class="relay-read-label">
                  <strong>Read with account</strong>
                  <p class="page-subtitle">
                    Includes your key on read requests through Tanaka, without storing or logging it.
                    Shared albums stay public.
                  </p>
                </div>
                <PreferenceChoice :model-value="Boolean(board.account.allowRelayReads)" label="Read with account"
                  :options="[false, true]" @update:model-value="toggleRelayReads(board, $event)" />
              </div>
              <div class="row">
                <button v-if="board.account.syncFavorites" type="button" class="button button-m" :disabled="busy === board.key" @click="syncNow(board)">Sync now</button>
                <button type="button" class="button button-m button-quiet button-danger" :disabled="busy === board.key" @click="run(board.key, () => disconnectBoardAccount(board.key))">Disconnect</button>
              </div>
            </template>
            <form v-else class="stack" @submit.prevent="connect(board)">
              <label class="field">
                Username
                <input v-model="username" autocomplete="off" required :disabled="busy === board.key">
              </label>
              <div v-if="moebooruPasswordSignIn(board)" class="field">
                Sign in with
                <PreferenceChoice v-model="moebooruKind" label="Sign in with" :inert="busy === board.key"
                  :options="['apikey', 'password'] as const" :labels="{ apikey: 'API key', password: 'Password' }" />
              </div>
              <label class="field">
                {{ board.family === 'moebooru' && moebooruPasswordSignIn(board) && moebooruKind === 'password' ? 'Password' : 'API key' }}
                <input v-model="secret" type="password" autocomplete="off" required :disabled="busy === board.key">
              </label>
              <details v-if="board.family === 'danbooru2'" v-glide-size class="key-permissions">
                <summary class="trigger trigger-s">Permissions for the API key<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>
                <dl>
                  <template v-for="group in danbooruPermissions" :key="group.purpose">
                    <dt>{{ group.purpose }}</dt>
                    <dd><code v-for="permission in group.permissions" :key="permission">{{ permission }}</code></dd>
                  </template>
                </dl>
                <button type="button" class="button button-m button-quiet" @click="copyPermissions">{{ copied ? 'Copied' : 'Copy list' }}</button>
              </details>
              <p v-if="board.base.startsWith('http:')" class="notice" role="note">
                This board does not use HTTPS, so your account details travel unencrypted
                every time Tanaka uses the account.
              </p>
              <p v-else-if="board.corsReads === false" class="notice" role="note">
                Tanaka loads this board for you. Reads stay anonymous unless you turn on Read with account.
              </p>
              <p v-if="board.relayStatus === 'blocked' && (board.corsReads === false || board.family === 'moebooru')" class="notice" role="note">
                This board is blocking requests from Tanaka, so connecting an account or
                saving changes won’t work right now.
              </p>
              <p v-else-if="board.relayStatus === 'challenge' && (board.corsReads === false || board.family === 'moebooru')" class="notice" role="note">
                This board is asking Tanaka for a security check right now. Connecting or
                saving changes may fail until it clears.
              </p>
              <button type="submit" class="button button-primary button-m" :disabled="busy === board.key">
                {{ busy === board.key ? 'Checking…' : 'Connect account' }}
              </button>
            </form>
            <p v-if="accountError" class="notice notice-error" role="alert">{{ accountError }}</p>
            <p v-else-if="accountNote" class="notice" role="status">{{ accountNote }}</p>
          </div>
        </li>
      </ul>
      <p v-else class="notice">No boards.</p>
      <p v-if="error && !dialog?.open" class="notice notice-error" role="alert">{{ error }}</p>
      <p v-if="added" class="notice" role="status">
        Added. <RouterLink :to="galleryLink(added)">Browse it</RouterLink>
      </p>
      <dialog ref="dialog" class="board-form popover" aria-labelledby="add-title"
        @cancel.prevent="!checking && !busy && closeDialog()" @keydown.stop>
        <div class="stack">
          <h3 id="add-title">Add a board</h3>
          <div v-if="suggestions.length" class="chips" aria-label="Suggested boards">
            <button
              v-for="preset in suggestions"
              :key="preset.key"
              type="button"
              class="chip"
              :data-tip="preset.note"
              :disabled="checking || !!busy"
              @click="addPreset(preset)"
            >
              + {{ preset.label }}
            </button>
          </div>
          <form class="stack" @submit.prevent="!checking && !busy && save()">
            <label class="field">
              Board URL
              <input v-model="url" type="text" inputmode="url" autocapitalize="none" spellcheck="false" placeholder="board.example" required :disabled="checking">
            </label>
            <div class="field">
              Board software
              <PreferenceChoice v-model="mode" label="Board software" :inert="checking || !!busy"
                :options="['auto', 'danbooru2', 'moebooru'] as const"
                :labels="{ auto: 'Detect', danbooru2: 'Danbooru2', moebooru: 'Moebooru' }" />
            </div>
            <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
            <div class="row actions">
              <button type="button" class="button button-m" :disabled="checking || !!busy" @click="closeDialog">Cancel</button>
              <button type="submit" class="button button-primary button-m" :disabled="checking || !!busy">{{ checking ? 'Checking…' : 'Add board' }}</button>
            </div>
          </form>
        </div>
      </dialog>
      <div v-if="!auth.user" class="notice signin-note">
        <p>Sign in to connect board accounts.</p>
        <RouterLink class="button button-primary button-m" :to="{ name: 'signin', query: { redirect: route.fullPath } }">Sign in</RouterLink>
      </div>
      <VaultSettings v-if="auth.user" />
    </section>
</template>

<style scoped>
#boards > .page-title-row { margin-top: var(--space-2); flex-wrap: wrap; }
.board-form { width: min(28rem, calc(100vw - 2 * var(--space-4))); color: inherit; border: 0; }
.board-form::backdrop { background: hsl(var(--surface-sunken) / 65%); }
.actions { justify-content: flex-end; }
.board-list {
  margin-block-end: var(--space-5);
}

/* The buttons keep clear of the row's corners, so they stay pills: the row's
   radius from its end, and from its foot when they wrap under the name. */
.board-entry .list-row { padding-inline-end: var(--row-radius); }
@media (max-width: 600px) {
  .board-entry .list-row { flex-wrap: wrap; justify-content: flex-end; row-gap: 0; }
  .board-entry .list-row:has(.list-main + button + button) { padding-block-end: var(--row-radius); }
  .board-entry .list-main:has(+ button + button) { flex-basis: 100%; }
}
.board-entry {
  position: relative;
}

.account-panel {
  margin: 0 0.75rem 0.85rem;
  padding: 0.9rem;
  border-radius: var(--radius-s);
  background: var(--fill-track);
}

.account-panel p {
  margin: 0;
}

.account-panel form > .button {
  justify-self: start;
}

.key-permissions {
  font-size: var(--type-meta);
}

.key-permissions[open] summary {
  margin-block-end: var(--space-2);
}

.key-permissions dl {
  display: grid;
  margin: 0.6rem 0;
}

.key-permissions dt {
  margin-block-start: 0.45rem;
  font-weight: 700;
}

.key-permissions dd {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin: 0;
}

.key-permissions code {
  padding: 0.1rem 0.4rem;
  border-radius: var(--radius-xs);
  background: hsl(var(--neutral-light) / 8%);
  font-size: var(--type-control-s);
}

.locked-accounts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.board-form h3 {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 700;
}

.board-form .chips {
  justify-content: start;
}

.account-setting-row {
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3) var(--space-4);
}

.relay-read-label {
  flex: 1 1 15rem;
}

.relay-read-label .page-subtitle {
  margin: 0.3rem 0 0;
  font-size: var(--type-meta);
}

.signin-note {
  margin-block-start: 1rem;
}
</style>
