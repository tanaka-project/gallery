<script setup lang="ts">
import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumsApi, type Album, type AlbumItem } from '@/modules/albums'
import albumIcon from '@/assets/gallery/album.svg'

const props = defineProps<AlbumItem & { visual?: boolean }>()
const auth = useAuthStore()
const albums = ref<Album[]>([])
const selected = ref<number>()
const title = ref('')
const saved = ref<Album>()
const open = ref(false)
const pending = ref(false)
const error = ref('')

async function toggle() {
  open.value = !open.value
  if (!open.value) return
  error.value = ''
  pending.value = true
  try {
    albums.value = await tanakaRequest<Album[]>(albumsApi)
    selected.value = albums.value[0]?.id
  } catch (reason) {
    error.value = (reason as Error).message
  } finally {
    pending.value = false
  }
}

async function add() {
  error.value = ''
  pending.value = true
  try {
    let album = albums.value.find((row) => row.id === selected.value)
    if (!album) {
      album = await tanakaRequest<Album>(albumsApi, 'POST', { title: title.value }, auth.csrfToken)
      albums.value.push(album)
      selected.value = album.id
    }
    await tanakaRequest(`${albumsApi}/${album.id}/items`, 'POST', {
      board: props.board, postId: props.postId
    }, auth.csrfToken)
    saved.value = album
    open.value = false
    title.value = ''
  } catch (reason) {
    error.value = (reason as Error).message
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="add-to-album" :class="{ 'visual-album': visual }" @keydown.esc.stop="open = false">
    <button
      type="button"
      :class="visual ? 'album-action' : 'button'"
      :disabled="pending && !open"
      :aria-expanded="open"
      @click="toggle"
    >
      <img v-if="visual" :src="albumIcon" alt="">
      {{ saved ? 'Saved' : 'Add to Album' }}
    </button>
    <Transition name="album-chooser">
      <form v-if="open" class="album-form popover stack" @submit.prevent="add">
        <h2 class="album-form-title">Add to album</h2>
        <label v-if="albums.length" class="field">
          Album
          <select v-model="selected" :disabled="pending">
            <option v-for="album in albums" :key="album.id" :value="album.id">{{ album.title }}</option>
            <option :value="undefined">New album…</option>
          </select>
        </label>
        <label v-if="selected === undefined" class="field">
          New album name
          <input v-model="title" required maxlength="100" :disabled="pending" placeholder="e.g. Amagami">
        </label>
        <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
        <div class="row album-form-actions">
          <button type="button" class="button button-quiet" @click="open = false">Cancel</button>
          <button type="submit" class="button button-primary" :disabled="pending">Add post</button>
        </div>
      </form>
    </Transition>
    <p v-if="error && !open" class="album-status" role="alert">{{ error }}</p>
    <p v-if="saved" class="album-status" role="status">
      In <RouterLink :to="{ name: 'album', params: { id: saved.id } }">{{ saved.title }}</RouterLink>
    </p>
  </section>
</template>

<style scoped>
.add-to-album {
  display: grid;
  justify-items: center;
  gap: 0.25rem;
  margin: 0;
}

.album-action {
  display: inline-flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 0.55rem;
  min-width: 4.65rem;
  min-height: 4.65rem;
  padding: 0.5rem;
  border: 0;
  border-radius: var(--radius-s);
  background: transparent;
  color: inherit;
  font-size: 0.76rem;
  font-weight: 700;
  transition: background-color 150ms;
}

.album-action:hover,
.album-action[aria-expanded='true'] {
  background: hsl(var(--neutral-light) / 7%);
}

.album-status {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: 0.75rem;
  text-align: center;
}

.album-status a {
  font-weight: 700;
  text-decoration: none;
}

.album-form {
  width: min(100%, 22rem);
  text-align: start;
}

.visual-album .album-form {
  position: absolute;
  z-index: 4;
  top: calc(100% + 0.5rem);
  left: 0;
  right: 0;
  margin-inline: auto;
}

.album-form-title {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 800;
}

.album-form-actions {
  justify-content: flex-end;
}

.album-chooser-enter-active, .album-chooser-leave-active {
  transition: opacity 180ms var(--gallery-ease), transform 220ms var(--gallery-ease);
}

.album-chooser-enter-from, .album-chooser-leave-to {
  opacity: 0;
  transform: translateY(-0.4rem);
}

@media (prefers-reduced-motion: reduce) {
  .album-chooser-enter-active, .album-chooser-leave-active { transition: none; }
}
</style>
