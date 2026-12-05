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
    <p v-if="connection?.connected && !compact" class="favorite-account">
      as {{ connection.username }}
      <button type="button" class="link-button" :disabled="pending" @click="disconnect">Disconnect</button>
    </p>

    <Transition name="favorite-chooser">
      <form
        v-if="showConnectionForm && !connection?.connected && !compact"
        class="connect-form popover stack"
        @submit.prevent="connect"
        @keydown.esc.stop="showConnectionForm = false"
      >
        <div>
          <h2>Connect Testbooru</h2>
          <p class="page-subtitle">Favorites are saved to your Testbooru account. Find the API key in your Testbooru profile.</p>
        </div>
        <label class="field">
          Username
          <input v-model="username" required maxlength="100" autocapitalize="off" autocomplete="username">
        </label>
        <label class="field">
          API key
          <input v-model="apiKey" type="password" required maxlength="256" autocomplete="off">
        </label>
        <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
        <div class="row connect-actions">
          <button type="button" class="button button-quiet" @click="showConnectionForm = false">Cancel</button>
          <button type="submit" class="button button-primary" :disabled="pending">Connect</button>
        </div>
      </form>
    </Transition>
    <div v-if="error && !compact && !showConnectionForm" class="favorite-error" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="link-button" :disabled="pending" @click="load">Retry</button>
    </div>
  </section>
</template>

<style scoped>
.testbooru-favorite {
  display: grid;
  justify-items: center;
  gap: 0.25rem;
  margin: 0;
}

.favorite-button {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-width: 4.65rem;
  min-height: 4.65rem;
  padding: 0.5rem;
  color: hsl(var(--neutral-light));
  background: transparent;
  border: 0;
  border-radius: var(--radius-s);
  font-size: 0.76rem;
  font-weight: 700;
  transition: background-color 150ms;
}

.favorite-button:hover,
.favorite-button[aria-expanded='true'] {
  background: hsl(var(--neutral-light) / 7%);
}

.favorite-button[aria-pressed='true'] {
  color: hsl(var(--primary-light));
}

.favorite-button[aria-pressed='true'] img {
  filter: drop-shadow(0 0 0.4rem hsl(var(--primary-dark) / 70%));
}

.favorite-account,
.favorite-error {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: 0.75rem;
  text-align: center;
}

.favorite-error p { margin: 0; }

.link-button {
  display: block;
  margin-inline: auto;
  padding: 0.25rem;
  border: 0;
  background: none;
  color: hsl(var(--primary-light));
  font-size: inherit;
  font-weight: 700;
}

.favorite-is-compact .favorite-button {
  min-width: 2.75rem;
  min-height: 2.75rem;
  padding: 0;
  border-radius: 50%;
  background: hsl(var(--wine) / 90%);
}

.favorite-is-compact .favorite-button[aria-pressed='true'] {
  background: var(--primary-gradient);
  color: #fff;
}

.connect-form {
  position: absolute;
  z-index: 4;
  top: calc(100% + 0.5rem);
  left: 0;
  right: 0;
  width: min(100%, 22rem);
  margin-inline: auto;
  text-align: start;
}

.connect-form h2 {
  margin: 0 0 0.3rem;
  font-size: 1.1rem;
  font-weight: 800;
}

.connect-form .page-subtitle {
  font-size: 0.8rem;
}

.connect-actions {
  justify-content: flex-end;
}

.favorite-chooser-enter-active, .favorite-chooser-leave-active {
  transition: opacity 180ms var(--gallery-ease), transform 220ms var(--gallery-ease);
}

.favorite-chooser-enter-from, .favorite-chooser-leave-to { opacity: 0; transform: translateY(-0.4rem); }

@media (prefers-reduced-motion: reduce) {
  .favorite-chooser-enter-active, .favorite-chooser-leave-active { transition: none; }
}
</style>
