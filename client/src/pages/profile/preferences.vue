<route>
name: profile/preference
meta:
  title: Preferences
  nav:
    icon: page-preferences
    order: 6
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  addBoard, boardBase, boardCatalog, boardKey, boards, canConnectAccount, detectBoard,
  galleryLink, removeBoard, type Board, type BoardFamily
} from '@/modules/boards'
import { connectBoardAccount, disconnectBoardAccount, setFavoriteSync, syncFavoritesNow, type SyncProgress } from '@/modules/boardAccounts'
import { requestUnlock, vaultState, withVault } from '@/modules/vault'
import { danbooruPermissions } from '@/modules/danbooruPermissions'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const auth = useAuthStore()
const url = ref('')
const mode = ref<BoardFamily | 'auto'>('auto')
const checking = ref(false)
const error = ref('')
const added = ref('')
const busy = ref('')
const opened = ref('')
const username = ref('')
const secret = ref('')
const accountError = ref('')
const accountNote = ref('')
let active = true
onBeforeUnmount(() => { active = false })

const suggestions = computed(() => boardCatalog.filter((preset) => !boards.value.some((board) => board.key === preset.key)))
const familyName = (family: BoardFamily) => family === 'danbooru2' ? 'Danbooru2' : 'Moebooru'

function accountLine(board: Board) {
  if (!board.account) return familyName(board.family)
  return `${familyName(board.family)} · ${board.account.username}${board.account.syncFavorites ? ' · favorites synced' : ''}`
}

async function save() {
  error.value = ''
  added.value = ''
  const base = boardBase(url.value)
  if (!base) {
    error.value = 'Enter an absolute HTTP or HTTPS board URL without credentials, a query, or a fragment.'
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
          ? 'Could not detect the board. Choose Danbooru2 or Moebooru and try again.'
          : 'Could not reach the board from this browser. Choose its software, or sign in so Tanaka can check it for you.'
        return
      }
    }
    if (!active) return
    const key = await addBoard(base, family)
    added.value = key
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
  })
}

function remove(board: Board) {
  if (opened.value === board.key) opened.value = ''
  void run(board.key, () => removeBoard(board.key))
}

function toggleAccount(board: Board) {
  opened.value = opened.value === board.key ? '' : board.key
  username.value = board.account?.username ?? ''
  secret.value = ''
  accountError.value = ''
  accountNote.value = ''
}

function connect(board: Board) {
  void run(board.key, async () => {
    await withVault(() => connectBoardAccount(board.key, username.value, secret.value))
    secret.value = ''
    accountNote.value = board.family === 'moebooru'
      ? 'Account saved. The board checks the password on your first favorite.'
      : 'Account connected.'
  })
}

function sync(board: Board, enabled: boolean) {
  accountNote.value = ''
  void run(board.key, async () => {
    const imported = await withVault(() => setFavoriteSync(board.key, enabled, showProgress))
    accountNote.value = enabled ? importedText(imported) : 'Favorites stay in Tanaka only.'
  })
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
  return count ? `Imported ${count} favorite${count === 1 ? '' : 's'} from the board.` : 'Favorites are up to date.'
}
</script>

<template>
  <article class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Preferences</h1>
    </header>

    <OfflineSettings />

    <section id="boards" aria-labelledby="boards-title">
      <h2 id="boards-title" class="section-title">Image boards</h2>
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
              class="button button-small button-quiet"
              :aria-expanded="opened === board.key"
              :aria-controls="`account-${board.key}`"
              @click="toggleAccount(board)"
            >
              Account
            </button>
            <button type="button" class="button button-small button-quiet" :disabled="busy === board.key" @click="remove(board)">Remove</button>
          </div>
          <div v-if="opened === board.key" :id="`account-${board.key}`" class="account-panel stack">
            <template v-if="!canConnectAccount(board)">
              <p class="page-subtitle">Tanaka cannot sign in to this Moebooru board yet.</p>
            </template>
            <div v-else-if="vaultState === 'locked'" class="locked-accounts">
              <p>Board accounts are locked in this browser.</p>
              <button type="button" class="button button-primary button-small" @click="requestUnlock()">Unlock</button>
            </div>
            <template v-else-if="board.account">
              <p>Signed in as <strong>{{ board.account.username }}</strong>.</p>
              <label class="check">
                <input
                  type="checkbox"
                  :checked="board.account.syncFavorites"
                  :disabled="busy === board.key"
                  @change="sync(board, ($event.target as HTMLInputElement).checked)"
                >
                Sync favorites
              </label>
              <div class="row">
                <button v-if="board.account.syncFavorites" type="button" class="button button-small" :disabled="busy === board.key" @click="syncNow(board)">Sync now</button>
                <button type="button" class="button button-small button-quiet" :disabled="busy === board.key" @click="run(board.key, () => disconnectBoardAccount(board.key))">Disconnect</button>
              </div>
            </template>
            <form v-else class="stack" @submit.prevent="connect(board)">
              <label class="field">
                Username
                <input v-model="username" autocomplete="off" required :disabled="busy === board.key">
              </label>
              <label class="field">
                {{ board.family === 'danbooru2' ? 'API key' : 'Password' }}
                <input v-model="secret" type="password" autocomplete="off" required :disabled="busy === board.key">
              </label>
              <details v-if="board.family === 'danbooru2'" class="key-permissions">
                <summary>Permissions for the API key</summary>
                <dl>
                  <template v-for="group in danbooruPermissions" :key="group.purpose">
                    <dt>{{ group.purpose }}</dt>
                    <dd><code v-for="permission in group.permissions" :key="permission">{{ permission }}</code></dd>
                  </template>
                </dl>
                <button type="button" class="button button-small button-quiet" @click="copyPermissions">{{ copied ? 'Copied' : 'Copy list' }}</button>
              </details>
              <button type="submit" class="button button-primary button-small" :disabled="busy === board.key">
                {{ busy === board.key ? 'Checking…' : 'Connect account' }}
              </button>
            </form>
            <p v-if="accountError" class="notice notice-error" role="alert">{{ accountError }}</p>
            <p v-else-if="accountNote" class="notice" role="status">{{ accountNote }}</p>
          </div>
        </li>
      </ul>
      <p v-else class="notice">No boards.</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

      <div class="board-form card stack">
        <h3>Add a board</h3>
        <div v-if="suggestions.length" class="chips" aria-label="Suggested boards">
          <button
            v-for="preset in suggestions"
            :key="preset.key"
            type="button"
            class="chip"
            :title="preset.note"
            :disabled="busy === preset.key"
            @click="addPreset(preset)"
          >
            + {{ preset.label }}
          </button>
        </div>
        <form class="stack" @submit.prevent="save">
          <label class="field">
            Board URL
            <input v-model="url" type="url" placeholder="https://board.example" required :disabled="checking">
          </label>
          <div class="field">
            <span id="board-software">Board software</span>
            <div v-thumb class="segmented" role="radiogroup" aria-labelledby="board-software">
              <button type="button" role="radio" :aria-checked="mode === 'auto'" :disabled="checking" @click="mode = 'auto'">Detect</button>
              <button type="button" role="radio" :aria-checked="mode === 'danbooru2'" :disabled="checking" @click="mode = 'danbooru2'">Danbooru2</button>
              <button type="button" role="radio" :aria-checked="mode === 'moebooru'" :disabled="checking" @click="mode = 'moebooru'">Moebooru</button>
            </div>
          </div>
          <button type="submit" class="button button-primary" :disabled="checking">{{ checking ? 'Checking board…' : 'Add board' }}</button>
        </form>
        <p v-if="added" class="notice" role="status">
          Added. <RouterLink :to="galleryLink(added)">Browse it</RouterLink>
        </p>
      </div>
      <div v-if="!auth.user" class="notice signin-note">
        <p>Sign in to connect board accounts.</p>
        <RouterLink class="button button-primary button-small" :to="{ name: 'signin', query: { redirect: route.fullPath } }">Sign in</RouterLink>
      </div>
    </section>
  </article>
</template>

<style scoped>
.board-list {
  margin-block-end: 1.25rem;
}

.board-entry {
  position: relative;
}

.board-entry + .board-entry::before {
  content: '';
  position: absolute;
  top: 0;
  inset-inline: 0.75rem;
  height: 1px;
  background: hsl(var(--line));
}

.account-panel {
  margin: 0 0.75rem 0.85rem;
  padding: 0.9rem;
  border-radius: var(--radius-s);
  background: hsl(var(--surface-sunken));
}

.account-panel p {
  margin: 0;
}

.account-panel .check small {
  display: block;
  color: hsl(var(--text-muted));
  font-size: 0.78rem;
}

.account-panel form > .button,
.board-form form > .button {
  justify-self: start;
}

.key-permissions {
  font-size: 0.82rem;
}

.key-permissions summary {
  cursor: pointer;
  color: hsl(var(--text-muted));
  font-weight: 700;
}

.key-permissions dl {
  display: grid;
  gap: 0.15rem 0;
  margin: 0.6rem 0;
}

.key-permissions dt {
  margin-block-start: 0.45rem;
  font-weight: 700;
}

.key-permissions dd {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin: 0;
}

.key-permissions code {
  padding: 0.1rem 0.4rem;
  border-radius: 0.35rem;
  background: hsl(var(--neutral-light) / 8%);
  font-size: 0.75rem;
}

.locked-accounts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

.board-form h3 {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 800;
}

.board-form .chips {
  justify-content: start;
}

.board-form .segmented > button {
  font-size: 0.8rem;
}

.signin-note {
  margin-block-start: 1rem;
}
</style>
