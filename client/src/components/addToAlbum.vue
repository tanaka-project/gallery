<script setup lang="ts">
import { nextTick, ref } from 'vue'
import FloatingCard from './floatingCard.vue'
import PopTransition from './popTransition.vue'
import type { Album, AlbumItem } from '@/modules/albums'
import { readAlbums } from '@/modules/accountMirror'
import { enqueueAlbumCreate, enqueueAlbumItem } from '@/modules/outbox'
import albumIcon from '@/assets/gallery/album.svg'
import { announce, ariaKeys } from '@/modules/shortcuts'

const props = defineProps<AlbumItem & { visual?: boolean; shortcutOnly?: boolean }>()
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
    albums.value = await readAlbums()
    selected.value = albums.value[0]?.id
  } catch (reason) {
    error.value = (reason as Error).message
  } finally {
    pending.value = false
  }
}

const picker = ref<InstanceType<typeof FloatingCard>>()
const trigger = ref<HTMLButtonElement>()
const form = ref<HTMLFormElement>()
function close() {
  if (props.shortcutOnly) return picker.value?.close()
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}

// p opens the picker with its first control focused; 1–9 add the post to an
// album by its place in the picker.
async function openPicker() {
  if (!open.value) await toggle()
  await nextTick()
  if (props.shortcutOnly) picker.value?.show()
  form.value?.querySelector<HTMLElement>('select, input')?.focus()
}
async function addToIndex(number: number) {
  if (pending.value) return
  if (!albums.value.length) {
    try {
      albums.value = await readAlbums()
    } catch (reason) {
      return announce((reason as Error).message)
    }
  }
  const album = albums.value[number - 1]
  if (!album) return announce(albums.value.length ? `There is no album ${number}. You have ${albums.value.length}.` : 'No albums yet. Press P to create one.')
  selected.value = album.id
  await add()
  announce(error.value || `Added to ${album.title}`)
}
defineExpose({ openPicker, addToIndex })

async function add() {
  error.value = ''
  pending.value = true
  try {
    let album = albums.value.find((row) => row.id === selected.value)
    if (!album) {
      album = await enqueueAlbumCreate(title.value)
      albums.value.push(album)
      selected.value = album.id
    }
    await enqueueAlbumItem(album.id, props.board, props.postId, true)
    saved.value = album
    if (props.shortcutOnly && open.value) {
      announce('Added to ' + album.title)
      void close()
    } else open.value = false
    title.value = ''
  } catch (reason) {
    error.value = (reason as Error).message
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section :class="{ 'add-to-album': !shortcutOnly, 'shortcut-album': shortcutOnly, 'visual-album': visual }" @keydown.esc.stop="close">
    <button
      v-if="!shortcutOnly" ref="trigger"
      data-tip="Add to album" data-shortcut="post-album"
      type="button"
      :aria-keyshortcuts="ariaKeys('post-album')"
      :class="visual ? 'tile-action' : 'button'"
      :disabled="pending && !open"
      :aria-expanded="open"
      @click="toggle"
    >
      <img v-if="visual" :src="albumIcon" alt="">
      {{ saved ? 'Saved' : 'Add to Album' }}
    </button>
    <component :is="shortcutOnly ? FloatingCard : PopTransition"
      ref="picker"
      v-bind="shortcutOnly ? { 'aria-label': 'Add to album', onDismissed: () => open = false } : {}">
      <form v-if="open" ref="form" class="stack" :class="shortcutOnly ? 'shortcut-form' : 'album-form popover glass-rim'" @submit.prevent="add">
        <h2 class="album-form-title">Add to album</h2>
        <label v-if="albums.length" class="field">
          Album
          <span class="trigger select">
            <select v-model="selected" :disabled="pending">
              <option v-for="(album, index) in albums" :key="album.id" :value="album.id">{{ index < 9 ? `${index + 1} · ` : '' }}{{ album.title }}</option>
              <option :value="undefined">New album…</option>
            </select>
            <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </span>
        </label>
        <label v-if="selected === undefined" class="field">
          New album name
          <input v-model="title" required maxlength="100" :disabled="pending" placeholder="e.g. Amagami">
        </label>
        <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
        <div class="row album-form-actions">
          <button type="button" class="button button-quiet" @click="close">Cancel</button>
          <button type="submit" class="button button-primary" :disabled="pending">Add post</button>
        </div>
      </form>
    </component>
    <p v-if="!shortcutOnly && error && !open" class="album-status" role="alert">{{ error }}</p>
    <p v-if="!shortcutOnly && saved" class="album-status" role="status">
      In <RouterLink :to="{ name: 'album', params: { id: saved.id } }">{{ saved.title }}</RouterLink>
    </p>
  </section>
</template>

<style scoped>
.shortcut-album { display: contents; }
.add-to-album {
  display: grid;
  justify-items: center;
  gap: var(--space-1);
  margin: 0;
}

.album-status {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  text-align: center;
}

.album-status a {
  font-weight: 700;
  text-decoration: none;
}

.shortcut-form {
  padding: var(--radius-m);
  overflow: auto;
}

.album-form {
  position: relative;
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
  font-size: var(--type-heading);
  font-weight: 700;
}

.album-form-actions {
  justify-content: flex-end;
}



</style>
