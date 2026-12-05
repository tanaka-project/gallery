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
  <article class="board-settings">
    <h1>Image boards</h1>
    <ul class="board-list">
      <li v-for="board in boards.filter((item) => !item.id.startsWith('profile-'))" :key="board.id">
        <RouterLink :to="{ name: 'posts', query: { board: boardQuery(board.id) } }">{{ board.label }}</RouterLink>
        <span>{{ board.family === 'danbooru2' ? 'Danbooru2' : 'Moebooru' }}</span>
      </li>
      <li v-for="board in accountBoards" :key="board.id">
        <RouterLink :to="{ name: 'posts', query: { board: board.id } }">{{ board.label }}</RouterLink>
        <span>{{ board.family === 'danbooru2' ? 'Danbooru2' : 'Moebooru' }}</span>
        <button type="button" :disabled="changing" @click="updateBoard(() => hideAccountBoard(board.id, !board.archived))">
          {{ board.archived ? 'Show in gallery' : 'Hide from gallery' }}
        </button>
      </li>
    </ul>

    <form v-if="auth.user" class="board-form" @submit.prevent="save">
      <h2>Add a board</h2>
      <p>The board must allow public requests from this site.</p>
      <label>
        Board URL
        <input v-model="url" type="url" placeholder="https://board.example" required :disabled="checking">
      </label>
      <label>
        Board software
        <select v-model="mode" :disabled="checking">
          <option value="auto">Detect automatically</option>
          <option value="danbooru2">Danbooru2</option>
          <option value="moebooru">Moebooru</option>
        </select>
      </label>
      <button type="submit" :disabled="checking">{{ checking ? 'Checking board…' : 'Add board' }}</button>
      <p v-if="error" role="alert">{{ error }}</p>
    </form>
    <RouterLink v-else :to="{ name: 'signin', query: { redirect: route.fullPath } }">Sign in to add a board</RouterLink>
  </article>
</template>

<style scoped>
.board-settings {
  max-inline-size: 40rem;
  margin-inline: auto;
  padding: 1rem 1rem 6rem;
}
.board-list, .board-form {
  display: grid;
  gap: 0.75rem;
}
.board-list {
  list-style: none;
  padding: 0;
}
.board-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
  overflow-wrap: anywhere;
}
.board-form label {
  display: grid;
  gap: 0.3rem;
}
.board-form button, .board-list button {
  justify-self: start;
}
.board-form :is(button, input, select), .board-list button {
  min-block-size: 2.75rem;
}
</style>
