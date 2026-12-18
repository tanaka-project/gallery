<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue'
import FloatingCard from './floatingCard.vue'
import PopTransition from './popTransition.vue'
import {
  albumItemKey,
  albumsApi,
  fetchPosts,
  isPolicyRestricted,
  policyRuleFor,
  ratingCodeFromPost,
  ratingCodeLabel,
  type Album,
  type AlbumItem
} from '@/modules/albums'
import { albumContains, isLocalAlbum, readAlbums, setAlbumItemLocal } from '@/modules/accountMirror'
import { cachedPostTags } from '@/modules/favoriteSearch'
import { offlineStatus } from '@/modules/offlineStatus'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'
import { enqueueAlbumCreate, enqueueAlbumItem } from '@/modules/outbox'
import type { Post } from '@/modules/safebooru'
import albumIcon from '@/assets/gallery/album.svg'
import { announce, ariaKeys } from '@/modules/shortcuts'

const props = defineProps<AlbumItem & { visual?: boolean; shortcutOnly?: boolean }>()
const auth = useAuthStore()
const albums = ref<Album[]>([])
const coverPosts = shallowRef<Record<string, Post>>({})
const postRating = ref<string>(ratingCodeFromPost(props.rating ?? undefined))
const title = ref('')
const creating = ref(false)
const saved = ref<Album>()
const savedPending = ref(false)
const open = ref(false)
const pending = ref(false)
const error = ref('')

const ownAlbums = computed(() => albums.value.filter((album) => album.role !== 'member'))
const sharedAlbums = computed(() => albums.value.filter((album) => album.role === 'member'))
const ordered = computed(() => [...ownAlbums.value, ...sharedAlbums.value])

function indexOf(album: Album) {
  return ordered.value.findIndex((row) => row.id === album.id)
}

function covers(album: Album) {
  return (album.covers ?? []).flatMap((item) => coverPosts.value[albumItemKey(item)] ?? [])
}

function inAlbum(album: Album) {
  return albumContains(album.id, props.board, props.postId)
}

function ruleFor(album: Album) {
  if (!isPolicyRestricted(album.ratings) || !postRating.value) return 'allow'
  return policyRuleFor(album.ratings, postRating.value)
}

function isBlocked(album: Album) {
  return ruleFor(album) === 'block'
}

function albumMeta(album: Album) {
  const rule = ruleFor(album)
  if (rule === 'block') return `${ratingCodeLabel(postRating.value)} blocked`
  const parts: string[] = []
  if (album.role === 'member' && album.ownerName) parts.push(`by ${album.ownerName}`)
  if (rule === 'approve' && album.role === 'member') parts.push('Needs approval')
  if (inAlbum(album)) parts.push('In album')
  return parts.join(' · ')
}

async function resolveRating() {
  if (postRating.value) return
  const tags = await cachedPostTags(props.board, props.postId).catch(() => undefined)
  if (tags?.rating) postRating.value = tags.rating
}

async function loadAlbums() {
  const [list] = await Promise.all([readAlbums(), resolveRating()])
  albums.value = list
  creating.value = albums.value.length === 0
  const items = albums.value.flatMap((album) => album.covers ?? [])
  if (items.length) {
    void fetchPosts(items, 'background').then((result) => {
      coverPosts.value = result.posts
    }).catch(() => {})
  }
}

async function toggle() {
  open.value = !open.value
  if (!open.value) return
  error.value = ''
  pending.value = true
  try {
    await loadAlbums()
  } catch (reason) {
    error.value = (reason as Error).message
  } finally {
    pending.value = false
  }
}

const picker = ref<InstanceType<typeof FloatingCard>>()
const trigger = ref<HTMLButtonElement>()
const panel = ref<HTMLElement>()
function close() {
  creating.value = false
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
  panel.value?.querySelector<HTMLElement>('button.album-pick:not(:disabled), input')?.focus()
}

async function addToIndex(number: number) {
  if (pending.value) return
  if (!albums.value.length) {
    try {
      await loadAlbums()
    } catch (reason) {
      return announce((reason as Error).message)
    }
  } else {
    await resolveRating()
  }
  const album = ordered.value[number - 1]
  if (!album) {
    return announce(ordered.value.length
      ? `There is no album ${number}. You have ${ordered.value.length}.`
      : 'No albums yet. Press P to create one.')
  }
  if (isBlocked(album)) {
    return announce(`${album.title} blocks ${ratingCodeLabel(postRating.value)} posts.`)
  }
  await pickAlbum(album)
  if (error.value) return announce(error.value)
  announce(savedPending.value ? `Sent to ${album.title} for owner approval` : `Added to ${album.title}`)
}
defineExpose({ openPicker, addToIndex })

async function pickAlbum(album: Album) {
  if (isBlocked(album)) return
  error.value = ''
  pending.value = true
  savedPending.value = false
  try {
    // Online writes to restricted albums go directly to the server so
    // verification errors or approval status show immediately on the post.
    if (isPolicyRestricted(album.ratings) && offlineStatus.online && !isLocalAlbum(album.id)) {
      const tags = await cachedPostTags(props.board, props.postId).catch(() => undefined)
      const res = await tanakaRequest<{ status?: string; unverified?: boolean }>(
        `${albumsApi}/${album.id}/items`,
        'POST',
        { board: props.board, postId: props.postId, rating: postRating.value || tags?.rating, tags },
        auth.csrfToken
      )
      savedPending.value = res.status === 'pending'
      if (!savedPending.value) setAlbumItemLocal(album.id, { board: props.board, postId: props.postId }, true)
    } else {
      await enqueueAlbumItem(album.id, props.board, props.postId, true)
    }
    saved.value = album
    if (props.shortcutOnly && open.value) {
      announce(savedPending.value ? `Sent to ${album.title} for approval` : `Added to ${album.title}`)
      void close()
    } else {
      open.value = false
    }
  } catch (reason) {
    error.value = (reason as Error).message
  } finally {
    pending.value = false
  }
}

async function createAndAdd() {
  const name = title.value.trim()
  if (!name) return
  error.value = ''
  pending.value = true
  savedPending.value = false
  try {
    const album = await enqueueAlbumCreate(name)
    albums.value = [album, ...albums.value]
    await enqueueAlbumItem(album.id, props.board, props.postId, true)
    saved.value = album
    title.value = ''
    creating.value = false
    if (props.shortcutOnly && open.value) {
      announce('Added to ' + album.title)
      void close()
    } else {
      open.value = false
    }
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
      {{ saved ? (savedPending ? 'Pending' : 'Saved') : 'Add to Album' }}
    </button>
    <component :is="shortcutOnly ? FloatingCard : PopTransition"
      ref="picker"
      v-bind="shortcutOnly ? { 'aria-label': 'Add to album', onDismissed: () => { open = false; creating = false } } : {}">
      <div v-if="open" ref="panel" class="stack" :class="shortcutOnly ? 'shortcut-form' : 'album-form popover glass-rim'">
        <header class="picker-head">
          <h2 class="album-form-title">Add to album</h2>
          <button type="button" class="button button-quiet button-s" @click="close">Close</button>
        </header>

        <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

        <div v-if="ordered.length" class="picker-scroll">
          <template v-if="ownAlbums.length">
            <p v-if="sharedAlbums.length" class="picker-group-label">Your albums</p>
            <ul class="list" data-spotlight aria-label="Your albums">
              <li v-for="album in ownAlbums" :key="album.id">
                <button
                  type="button"
                  class="list-row album-pick"
                  :class="{ 'is-blocked': isBlocked(album) }"
                  :disabled="pending || isBlocked(album)"
                  @click="pickAlbum(album)"
                >
                  <span class="pick-cover" aria-hidden="true">
                    <PrintStack album :pool-key="'pick:' + album.id" :posts="covers(album)" />
                  </span>
                  <span class="pick-text">
                    <span class="pick-title">{{ album.title }}</span>
                    <span v-if="albumMeta(album)" class="pick-meta">{{ albumMeta(album) }}</span>
                  </span>
                  <kbd v-if="indexOf(album) < 9 && !isBlocked(album)" class="key-s">{{ indexOf(album) + 1 }}</kbd>
                </button>
              </li>
            </ul>
          </template>

          <template v-if="sharedAlbums.length">
            <p class="picker-group-label">Shared with you</p>
            <ul class="list" data-spotlight aria-label="Shared albums">
              <li v-for="album in sharedAlbums" :key="album.id">
                <button
                  type="button"
                  class="list-row album-pick"
                  :class="{ 'is-blocked': isBlocked(album) }"
                  :disabled="pending || isBlocked(album)"
                  @click="pickAlbum(album)"
                >
                  <span class="pick-cover" aria-hidden="true">
                    <PrintStack album :pool-key="'pick:' + album.id" :posts="covers(album)" />
                  </span>
                  <span class="pick-text">
                    <span class="pick-title">{{ album.title }}</span>
                    <span v-if="albumMeta(album)" class="pick-meta">{{ albumMeta(album) }}</span>
                  </span>
                  <kbd v-if="indexOf(album) < 9 && !isBlocked(album)" class="key-s">{{ indexOf(album) + 1 }}</kbd>
                </button>
              </li>
            </ul>
          </template>
        </div>

        <form v-if="creating" class="create-form" @submit.prevent="createAndAdd">
          <label class="field">
            New album name
            <input v-model="title" required maxlength="100" :disabled="pending" placeholder="e.g. Amagami">
          </label>
          <div class="row album-form-actions">
            <button v-if="ordered.length" type="button" class="button button-quiet button-m" @click="creating = false">Cancel</button>
            <button type="submit" class="button button-primary button-m" :disabled="pending">Create & add</button>
          </div>
        </form>
        <div v-else class="row album-form-actions">
          <button type="button" class="button button-quiet button-m" :disabled="pending" @click="creating = true">
            New album…
          </button>
        </div>
      </div>
    </component>
    <p v-if="!shortcutOnly && error && !open" class="album-status" role="alert">{{ error }}</p>
    <p v-if="!shortcutOnly && saved" class="album-status" role="status">
      {{ savedPending ? 'Waiting for approval in ' : 'In ' }}<RouterLink :to="{ name: 'album', params: { id: saved.id } }">{{ saved.title }}</RouterLink>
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
  width: min(100%, 24rem);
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

.picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.album-form-title {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
}

.picker-scroll {
  display: grid;
  gap: var(--space-3);
  max-height: 22rem;
  overflow: auto;
  overscroll-behavior: contain;
}

.picker-group-label {
  margin: 0;
  padding-inline-start: var(--inset-s);
  color: hsl(var(--text-muted));
  font-size: var(--type-label);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.album-pick {
  width: 100%;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2);
  border: 0;
  background: transparent;
  color: inherit;
  text-align: start;
}

.album-pick.is-blocked {
  opacity: 0.45;
}

.pick-cover {
  flex: none;
  width: 2.75rem;
  pointer-events: none;
}

.pick-text {
  flex: 1;
  min-width: 0;
  display: grid;
}

.pick-title {
  overflow: hidden;
  font-size: var(--type-control-l);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pick-meta {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}

.create-form {
  display: grid;
  gap: var(--space-3);
}

.album-form-actions {
  justify-content: flex-end;
}
</style>
