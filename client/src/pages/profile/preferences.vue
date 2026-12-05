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
import { onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  accountBoards, boardBase, boardQuery, boards, detectBoard,
  hideAccountBoard, saveAccountBoard, type BoardFamily
} from '@/modules/boards'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const changing = ref(false)
const url = ref('')
const mode = ref<BoardFamily | 'auto'>('auto')
const checking = ref(false)
const error = ref('')
let active = true
onBeforeUnmount(() => { active = false })

async function save() {
  error.value = ''
  const base = boardBase(url.value)
  if (!base) {
    error.value = 'Enter an absolute HTTP or HTTPS board URL without credentials, a query, or a fragment.'
    return
  }
  checking.value = true
  try {
    let family = mode.value
    if (family === 'auto') {
      const knownFamily = boards.value.find((board) => board.base === base)?.family
      try {
        family = knownFamily ?? await detectBoard(base)
      } catch {
        error.value = 'Could not detect the board. Choose Danbooru2 or Moebooru and try again.'
        return
      }
    }
    if (!active) return
    const known = boards.value.find((board) => board.base === base)
    if (known && known.family !== family) throw new Error('This URL is already saved with a different board type.')
    const id = known?.id ?? await saveAccountBoard(base, family)
    await router.push({ name: 'posts', query: { board: boardQuery(id) } })
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not save this board.'
  } finally {
    checking.value = false
  }
}
async function updateBoard(action: () => Promise<unknown>) {
  changing.value = true
  error.value = ''
  try {
    await action()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not update this board.'
  } finally {
    changing.value = false
  }
}
</script>

<template>
  <article class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Preferences</h1>
    </header>

    <section aria-labelledby="boards-title">
      <h2 id="boards-title" class="section-title">Image boards</h2>
      <ul class="list board-list">
        <li v-for="board in boards.filter((item) => !item.id.startsWith('profile-'))" :key="board.id" class="list-row">
          <RouterLink class="list-main" :to="{ name: 'posts', query: { board: boardQuery(board.id) } }">
            <span class="list-title">{{ board.label }}</span>
            <small class="list-meta">{{ board.family === 'danbooru2' ? 'Danbooru2' : 'Moebooru' }} · built in</small>
          </RouterLink>
        </li>
        <li v-for="board in accountBoards" :key="board.id" class="list-row" :class="{ archived: board.archived }">
          <RouterLink class="list-main" :to="{ name: 'posts', query: { board: board.id } }">
            <span class="list-title">{{ board.label }}</span>
            <small class="list-meta">{{ board.family === 'danbooru2' ? 'Danbooru2' : 'Moebooru' }}{{ board.archived ? ' · hidden' : '' }}</small>
          </RouterLink>
          <button
            type="button"
            class="button button-small button-quiet"
            :disabled="changing"
            @click="updateBoard(() => hideAccountBoard(board.id, !board.archived))"
          >
            {{ board.archived ? 'Show' : 'Hide' }}
          </button>
        </li>
      </ul>

      <form v-if="auth.user" class="board-form card stack" @submit.prevent="save">
        <div>
          <h3>Add a board</h3>
          <p class="page-subtitle">The board must allow public requests from this site.</p>
        </div>
        <label class="field">
          Board URL
          <input v-model="url" type="url" placeholder="https://board.example" required :disabled="checking">
        </label>
        <div class="field">
          <span id="board-software">Board software</span>
          <div class="segmented" role="group" aria-labelledby="board-software">
            <button type="button" :aria-pressed="mode === 'auto'" :disabled="checking" @click="mode = 'auto'">Detect</button>
            <button type="button" :aria-pressed="mode === 'danbooru2'" :disabled="checking" @click="mode = 'danbooru2'">Danbooru2</button>
            <button type="button" :aria-pressed="mode === 'moebooru'" :disabled="checking" @click="mode = 'moebooru'">Moebooru</button>
          </div>
        </div>
        <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
        <button type="submit" class="button button-primary" :disabled="checking">{{ checking ? 'Checking board…' : 'Add board' }}</button>
      </form>
      <div v-else class="notice">
        <p>Sign in to add your own boards.</p>
        <RouterLink class="button button-primary button-small" :to="{ name: 'signin', query: { redirect: route.fullPath } }">Sign in</RouterLink>
      </div>
    </section>
  </article>
</template>

<style scoped>
.board-list {
  margin-block-end: 1.25rem;
}

.archived .list-title {
  opacity: 0.55;
}

.board-form h3 {
  margin: 0 0 0.3rem;
  font-size: 1.15rem;
  font-weight: 800;
}

.board-form .segmented > button {
  font-size: 0.8rem;
}

.board-form > .button {
  justify-self: start;
}
</style>
