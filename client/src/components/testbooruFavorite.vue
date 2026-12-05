<script setup lang="ts">
import { onMounted, ref } from 'vue'
import heart from '@/assets/favorite-heart.svg'
import compactHeart from '@/assets/gallery/favorite-compact.svg'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ postId: number; compact?: boolean }>()
const emit = defineEmits<{ reveal: [] }>()

type Connection =
  | { connected: false }
  | { connected: true; username: string }

const connection = ref<Connection>()
const favorited = ref<boolean>()
const username = ref('')
const apiKey = ref('')
const pending = ref(false)
const showConnectionForm = ref(false)
const error = ref('')
const auth = useAuthStore()

function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  return tanakaRequest<T>('/testbooru' + path, method, body, auth.csrfToken)
}

async function action(work: () => Promise<void>) {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    await work()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not reach Testbooru.'
  } finally {
    pending.value = false
  }
}

async function readFavorite() {
  favorited.value = undefined
  if (connection.value?.connected) {
    const result = await request<{ favorited: boolean }>(`/posts/${props.postId}/favorite`)
    favorited.value = result.favorited
  }
}

function load() {
  return action(async () => {
    connection.value = await request<Connection>('/connection')
    await readFavorite()
  })
}

function connect() {
  return action(async () => {
    try {
      connection.value = await request<Connection>('/connection', 'POST', {
        username: username.value.trim(),
        apiKey: apiKey.value.trim()
      })
      showConnectionForm.value = false
      await readFavorite()
    } finally {
      apiKey.value = ''
    }
  })
}

function disconnect() {
  return action(async () => {
    connection.value = await request<Connection>('/connection', 'DELETE')
    favorited.value = undefined
  })
}

function favorite() {
  if (!connection.value?.connected) {
    showConnectionForm.value = !showConnectionForm.value
    if (showConnectionForm.value && props.compact) emit('reveal')
    return
  }
  if (favorited.value === undefined) return
  return action(async () => {
    try {
      const result = await request<{ favorited: boolean }>(`/posts/${props.postId}/favorite`, 'PUT', {
        favorited: !favorited.value
      })
      favorited.value = result.favorited
    } catch (reason) {
      // If the request reached Testbooru but its response was lost, refresh the state.
      await readFavorite().catch(() => undefined)
      throw reason
    }
  })
}

onMounted(load)
</script>

<template>
  <section class="testbooru-favorite" :class="{ 'favorite-is-compact': compact }" aria-label="Testbooru favorite">
    <div class="favorite-actions">
      <button
        class="favorite-button"
        type="button"
        :aria-label="favorited ? 'Favorited' : 'Favorite'"
        :disabled="pending || (connection?.connected && favorited === undefined)"
        :aria-pressed="connection?.connected ? favorited : undefined"
        :aria-expanded="connection?.connected === false ? showConnectionForm : undefined"
        @click="favorite"
      >
        <img :src="compact ? compactHeart : heart" alt="">
        <span v-show="!compact">{{ favorited ? 'Favorited' : 'Favorite' }}</span>
      </button>
      <template v-if="connection?.connected && !compact">
        <span>{{ connection.username }} on Testbooru</span>
        <button type="button" :disabled="pending" @click="disconnect">Disconnect</button>
      </template>
    </div>

    <Transition name="favorite-chooser">
    <form v-if="showConnectionForm && !connection?.connected && !compact" class="connect-form" @submit.prevent="connect" @keydown.esc.stop="showConnectionForm = false">
      <h2>Connect Testbooru</h2>
      <label>
        Username
        <input v-model="username" required maxlength="100" autocapitalize="off" autocomplete="username">
      </label>
      <label>
        API key
        <input v-model="apiKey" type="password" required maxlength="256" autocomplete="off">
      </label>
      <button type="submit" :disabled="pending">Connect</button>
    </form>
    </Transition>
    <div v-if="error && !compact" role="alert">
      <p>{{ error }}</p>
      <button v-if="!showConnectionForm" type="button" :disabled="pending" @click="load">
        Refresh favorite status
      </button>
    </div>
  </section>
</template>

<style scoped>
.testbooru-favorite {
  margin: 0;
}

.favorite-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.favorite-button {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-width: 76px;
  min-height: 76px;
  color: hsl(var(--neutral-light));
  background: transparent;
  border: 0;
  border-radius: 0.75rem;
  font-size: 0.76rem;
  font-weight: bold;
}

.favorite-button[aria-pressed='true'] {
  background: hsl(var(--accent) / 25%);
  color: hsl(var(--neutral-light));
}

.favorite-is-compact .favorite-button {
  min-width: 2.75rem;
  min-height: 2.75rem;
  border-radius: 50%;
  background: #572d35e6;
}
.favorite-is-compact .favorite-button[aria-pressed='true'] {
  background: hsl(var(--accent));
}
.favorite-chooser-enter-active, .favorite-chooser-leave-active {
  transition: opacity 180ms var(--gallery-ease), transform 220ms var(--gallery-ease);
}
.favorite-chooser-enter-from, .favorite-chooser-leave-to { opacity: 0; transform: translateY(-0.4rem); }
@media (prefers-reduced-motion: reduce) {
  .favorite-chooser-enter-active, .favorite-chooser-leave-active { transition: none; }
}

.connect-form {
  display: grid;
  gap: 0.75rem;
  max-width: 24rem;
  margin-block: 0.75rem;
}

.connect-form h2 {
  margin-block: 0;
  font-size: 1.2rem;
}

.connect-form label {
  display: grid;
  gap: 0.25rem;
}

.connect-form button {
  justify-self: start;
}
</style>
