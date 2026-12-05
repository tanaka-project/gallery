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
    <button type="button" :class="{ 'album-action': visual }" :disabled="pending" :aria-expanded="open" @click="toggle">
      <img v-if="visual" :src="albumIcon" alt="">
      Add to album
    </button>
    <Transition name="album-chooser">
    <form v-if="open" @submit.prevent="add">
      <div v-if="albums.length" class="album-choice">
        <label for="album-choice">Album</label>
        <select id="album-choice" v-model="selected" :disabled="pending">
          <option v-for="album in albums" :key="album.id" :value="album.id">{{ album.title }}</option>
          <option :value="undefined">New album</option>
        </select>
      </div>
      <label v-if="selected === undefined">
        New album name
        <input v-model="title" required maxlength="100" :disabled="pending">
      </label>
      <button type="submit" :disabled="pending">Add post</button>
    </form>
    </Transition>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="saved" role="status">
      Added to <RouterLink :to="{ name: 'album', params: { id: saved.id } }">{{ saved.title }}</RouterLink>.
    </p>
  </section>
</template>

<style scoped>
.add-to-album {
  margin-block: 0.75rem;
}

.visual-album { margin: 0; }
.album-action {
  display: inline-flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  min-width: 4.65rem;
  min-height: 4.65rem;
  font-size: 0.76rem;
  font-weight: 700;
  gap: 0.55rem;
  border: 0;
  border-radius: 0.8rem;
  background: transparent;
  color: inherit;
}
.visual-album form {
  position: absolute;
  z-index: 4;
  top: 4.65rem;
  left: 0;
  right: 0;
  margin-inline: auto;
  padding: 1rem;
  border-radius: 0.8rem;
  background: hsl(var(--compl-dark));
  box-shadow: 0 0.5rem 1.5rem #0008;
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

form,
label,
.album-choice {
  display: grid;
  gap: 0.5rem;
}

form {
  max-width: 24rem;
  margin-block-start: 0.75rem;
}

form button {
  justify-self: start;
}
</style>
