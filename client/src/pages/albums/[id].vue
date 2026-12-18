<route>
name: album
meta:
  title: Album
  requiresAuth: true
</route>

<script setup lang="ts">
import { useAppearanceControl } from '@/modules/galleryLayout'
import { computed, inject, onActivated, onDeactivated, ref, shallowRef, watch } from 'vue'
import { isMobileKey } from '@/types/symbols'
import { openAlbum, savedResults } from '@/modules/galleryResults'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumDetail, isLocalAlbum, updateAlbumLocal } from '@/modules/accountMirror'
import { offlineStatus } from '@/modules/offlineStatus'
import { enqueueAlbumItem } from '@/modules/outbox'
import {
  albumBoardName,
  albumItemKey,
  albumPostLink,
  albumsApi,
  fetchPosts,
  publicPreview,
  ratingCodeLabel,
  type Album,
  type AlbumDetail,
  type AlbumItem
} from '@/modules/albums'
import type { Post } from '@/modules/safebooru'
import { mediaReferrer } from '@/modules/preferences'
import { announce, useShortcuts } from '@/modules/shortcuts'
import { storedPosts } from '@/modules/postCache'
import { rememberTagCategory } from '@/modules/tagCategories'
import {
  albumScope, favoriteSearchFrom, favoriteSearchQuery, indexSavedPosts, isFiltered, matchesOnDevice, searchAlbum, tagIndex
} from '@/modules/favoriteSearch'

defineOptions({ name: 'AlbumGallery' })

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const mobile = inject(isMobileKey)
const album = ref<AlbumDetail>()
const loading = ref(false)
const pending = ref(false)
const error = ref('')
const managing = ref(false)
const reviewing = ref(false)
const showMyPending = ref(false)
const showHidden = ref(false)
const pendingPosts = shallowRef<Record<string, Post>>({})

// The page stays alive while a post from it is open, so it follows the
// route's id only while the route is its own.
const albumId = ref(String(route.params.id))
watch(() => route.name === 'album' ? String(route.params.id) : undefined, (id) => { if (id !== undefined) albumId.value = id })
const path = computed(() => `${albumsApi}/${encodeURIComponent(albumId.value)}`)
const isOwner = computed(() => album.value?.role === 'owner')

const pendingItems = computed(() => album.value?.pendingItems ?? [])
const myPending = computed(() => album.value?.myPending ?? [])
const hiddenItems = computed(() => album.value?.hiddenItems ?? [])

const shareLink = computed(() => {
  if (!album.value?.shareToken) return undefined
  return new URL(router.resolve({
    name: 'shared-album', params: { token: album.value.shareToken }
  }).href, window.location.origin).href
})

const subtitle = computed(() => {
  const current = album.value
  if (!current) return ''
  const parts = [`${current.items.length} ${current.items.length === 1 ? 'post' : 'posts'}`]
  if (current.role === 'member' && current.ownerName) parts.push(`by ${current.ownerName}`)
  if (current.memberCount > 0) parts.push(`${current.memberCount + 1} members`)
  if (current.role === 'owner' && current.shareToken) parts.push('link on')
  return parts.join(' · ')
})

const canSelectItem = (item: AlbumItem) => {
  if (!album.value) return false
  if (album.value.role === 'owner') return true
  return item.addedBy === auth.user?.id
}

const hasEditableItems = computed(() => {
  if (!album.value) return false
  if (album.value.role === 'owner') return album.value.items.length > 0 || (showHidden.value && hiddenItems.value.length > 0)
  return album.value.items.some((item) => item.addedBy === auth.user?.id)
})

async function reloadAlbum() {
  const address = path.value
  try {
    const result = await albumDetail(Number(albumId.value))
    if (address === path.value) album.value = result
  } catch {
    // Keep current view on background refresh error.
  }
}

watch(path, async (_address, _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  album.value = undefined
  error.value = ''
  managing.value = false
  reviewing.value = false
  showMyPending.value = false
  showHidden.value = false
  loading.value = true
  try {
    const result = await albumDetail(Number(albumId.value))
    if (current) album.value = result
  } catch (reason) {
    if (current) error.value = (reason as Error).message
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })

// Fetch post previews whenever the approval or my-pending list is expanded.
watch([reviewing, showMyPending, pendingItems, myPending], async ([rev, mine, pItems, mItems]) => {
  const list = [...(rev ? pItems : []), ...(mine ? mItems : [])]
  if (!list.length) return
  try {
    const result = await fetchPosts(list)
    pendingPosts.value = { ...pendingPosts.value, ...result.posts }
  } catch {
    // Cards still render board + post ID if preview fails.
  }
})

// The page stays alive between visits; each return reads the album again in
// place, as a post may have left or joined it meanwhile.
let visited = false
onActivated(async () => {
  if (!visited) {
    visited = true
    return
  }
  if (!album.value || loading.value || pending.value) return
  await reloadAlbum()
})

async function change(action: (active: AlbumDetail, address: string) => Promise<void>) {
  const active = album.value
  if (!active || pending.value) return
  pending.value = true
  error.value = ''
  try {
    await action(active, path.value)
  } catch (reason) {
    if (album.value === active) error.value = (reason as Error).message
  } finally {
    pending.value = false
  }
}

function applyUpdate(patch: Partial<Album>) {
  if (!album.value) return
  album.value = { ...album.value, ...patch }
}

function postRatingCode(item: AlbumItem): string | undefined {
  const post = pendingPosts.value[albumItemKey(item)]
  const raw = post?.rating?.toLowerCase()
  if (raw === 'general' || raw === 'g') return 'g'
  if (raw === 'sensitive' || raw === 's') return 's'
  if (raw === 'questionable' || raw === 'q') return 'q'
  if (raw === 'explicit' || raw === 'e') return 'e'
  if (raw === 'safe') return 'gs'
  return item.rating ?? undefined
}

function approveItems(items: AlbumItem[]) {
  if (!items.length) return
  return change(async (_active, address) => {
    await tanakaRequest(`${address}/access/pending/approve`, 'POST', {
      items: items.map((item) => ({
        board: item.board,
        postId: item.postId,
        rating: postRatingCode(item)
      }))
    }, auth.csrfToken)
    await reloadAlbum()
    if (!pendingItems.value.length) reviewing.value = false
  })
}

function rejectItems(items: AlbumItem[]) {
  if (!items.length) return
  return change(async (_active, address) => {
    await tanakaRequest(`${address}/access/pending/reject`, 'POST', {
      items: items.map((item) => ({ board: item.board, postId: item.postId }))
    }, auth.csrfToken)
    await reloadAlbum()
    if (!pendingItems.value.length) reviewing.value = false
  })
}

function withdrawPending(item: AlbumItem) {
  return change(async (_active, address) => {
    const query = new URLSearchParams({ board: item.board, postId: String(item.postId) })
    await tanakaRequest(`${address}/items?${query}`, 'DELETE', undefined, auth.csrfToken)
    await reloadAlbum()
    if (!myPending.value.length) showMyPending.value = false
  })
}

// l copies the share link for the owner, creating it first when the album has none.
useShortcuts({
  'album-link': async () => {
    if (!album.value || !isOwner.value) return
    if (!shareLink.value) {
      await change(async (active, address) => {
        const updated = await tanakaRequest<Album>(`${address}/share`, 'PUT', undefined, auth.csrfToken)
        active.shareToken = updated.shareToken
        updateAlbumLocal({ id: active.id, shareToken: updated.shareToken })
      })
    }
    if (!shareLink.value) return announce(error.value || 'Could not create the share link.')
    try {
      await navigator.clipboard.writeText(shareLink.value)
      announce('Share link copied')
    } catch {
      announce('Could not copy the link.')
    }
  }
}, { when: () => route.name === 'album' })

// Editing: posts are chosen in the grid, whose tiles neither open nor lift,
// and removed together from the bar at the foot.
const editing = ref(false)
const selected = ref(new Set<string>())
const grid = ref<{ choosable: string[] }>()
const hiddenGrid = ref<{ choosable: string[] }>()
const confirmation = ref<HTMLDialogElement>()
const choosable = computed(() => [
  ...(grid.value?.choosable ?? []),
  ...(showHidden.value ? (hiddenGrid.value?.choosable ?? []) : [])
])
const all = computed(() => choosable.value.length > 0 && choosable.value.every((key) => selected.value.has(key)))

function finish() {
  selected.value.clear()
  editing.value = false
  confirmation.value?.close()
}
function toggle(key: string) {
  if (!selected.value.delete(key)) selected.value.add(key)
}
function toggleAll() {
  const clear = all.value
  for (const key of choosable.value) {
    if (clear) selected.value.delete(key)
    else selected.value.add(key)
  }
}
function removeSelected() {
  if (selected.value.size > 1) confirmation.value?.showModal()
  else void remove()
}
function remove() {
  const keys = new Set(selected.value)
  return change(async (active) => {
    const allKnown = [...active.items, ...(active.hiddenItems ?? [])]
    for (const item of allKnown.filter((row) => keys.has(albumItemKey(row)) && canSelectItem(row))) {
      await enqueueAlbumItem(Number(albumId.value), item.board, item.postId, false)
    }
    active.items = active.items.filter((row) => !keys.has(albumItemKey(row)))
    if (active.hiddenItems) active.hiddenItems = active.hiddenItems.filter((row) => !keys.has(albumItemKey(row)))
    if (found.value) found.value = found.value.filter((row) => !keys.has(albumItemKey(row)))
    finish()
  })
}
watch(albumId, finish)
watch(showHidden, (visible) => {
  if (!visible) {
    for (const item of hiddenItems.value) selected.value.delete(albumItemKey(item))
  }
})
onDeactivated(() => {
  finish()
  managing.value = false
})

// The search panel offers the album shown as its scope.
watch(album, (shown) => { if (shown) openAlbum.value = { id: shown.id, title: shown.title } }, { immediate: true })

// Searching the album: the tags, ratings and boards in the address narrow
// it down, as on Favorites. The album keeps its own order.
// Like the id, the search follows the address only while it is the album's.
const query = ref(route.query)
watch(() => route.name === 'album' ? route.query : undefined, (next) => { if (next) query.value = next })
const search = computed(() => ({ ...favoriteSearchFrom(query.value), sort: 'newest' as const }))
const filtered = computed(() => isFiltered(search.value))
const searchKey = computed(() => JSON.stringify(favoriteSearchQuery(search.value)))
const found = ref<AlbumItem[]>()
const foundKey = ref('')
const untagged = ref(0)
const onDevice = ref(false)
const shown = computed(() => filtered.value ? found.value : album.value?.items)
let searchGeneration = 0

async function runSearch() {
  const current = ++searchGeneration
  const active = album.value
  if (!active) return
  const id = Number(albumId.value)
  // An album made offline, or any album while offline, searches the posts
  // this device still has.
  if (isLocalAlbum(id) || !offlineStatus.online) {
    savedResults.value = undefined
    if (!filtered.value) return
    const posts = await storedPosts(active.items)
    if (current !== searchGeneration) return
    found.value = active.items.filter((item) => {
      const post = posts.get(albumItemKey(item))
      return post && matchesOnDevice(item.board, post, search.value)
    })
    foundKey.value = searchKey.value
    onDevice.value = true
    return
  }
  try {
    const result = await searchAlbum(id, search.value)
    if (current !== searchGeneration) return
    onDevice.value = false
    found.value = result.items
    foundKey.value = searchKey.value
    savedResults.value = { scope: albumScope(id), key: searchKey.value, facets: result.facets, boards: result.boards }
    untagged.value = result.waiting
    for (const category of ['artist', 'copyright', 'character', 'general'] as const) {
      const categoryId = { artist: 1, copyright: 3, character: 4, general: 0 }[category]
      for (const facet of result.facets[category]) rememberTagCategory(facet.tag, categoryId)
    }
    if (result.waiting > 0) void indexSavedPosts()
  } catch (reason) {
    if (current === searchGeneration && filtered.value) error.value = (reason as Error).message
  }
}

let showing = true
onActivated(() => { showing = true })
onDeactivated(() => { showing = false })
// Each album read, and each search, asks again; so does the end of a round
// of reading tags, after which more posts may match.
watch([() => album.value?.items, searchKey], () => { if (showing) void runSearch() })
watch(() => tagIndex.running, (running, was) => { if (was && !running && showing) void runSearch() })

// The header (or the phone's corner) shows the grid's appearance control.
useAppearanceControl(() => Boolean(album.value))
</script>

<template>
  <!-- As the gallery: the search panel, named after the album, in a column
       on the desktop; on the phone the pill opens it. -->
  <article :class="[mobile ? 'page page-wide' : 'gallery', { editing }]">
    <aside v-if="!mobile" id="gallery-settings" class="gallery-column" aria-label="Search">
      <SearchPanel column />
    </aside>
    <div :class="{ 'gallery-results': !mobile, 'album-results': !mobile }">
    <header class="page-header">
      <RouterLink class="back-link" :to="{ name: 'albums' }">Albums</RouterLink>
      <div v-if="album" class="page-title-row" :class="{ 'visually-hidden': !mobile }">
        <h1 class="page-title grad-type">{{ album.title }}</h1>
      </div>
      <div v-if="album" class="album-meta">
        <div class="album-meta-main">
          <p class="page-subtitle">{{ subtitle }}</p>
          <div class="album-actions">
            <button
              v-if="editing || hasEditableItems"
              type="button"
              class="button button-m"
              :aria-pressed="editing"
              :disabled="pending"
              @click="editing ? finish() : editing = true"
            >
              {{ editing ? 'Done' : 'Edit' }}
            </button>
            <button
              type="button"
              class="button button-m"
              :disabled="pending"
              @click="managing = true"
            >
              {{ isOwner ? 'Share & settings' : 'Album info' }}
            </button>
          </div>
        </div>
        <div
          v-if="(isOwner && pendingItems.length) || (!isOwner && myPending.length) || (isOwner && hiddenItems.length && !filtered)"
          class="album-actions"
        >
          <button
            v-if="isOwner && pendingItems.length"
            type="button"
            class="button button-m status-pill"
            :aria-pressed="reviewing"
            :aria-expanded="reviewing"
            @click="reviewing = !reviewing"
          >
            {{ pendingItems.length }} pending
          </button>
          <button
            v-if="!isOwner && myPending.length"
            type="button"
            class="button button-m status-pill"
            :aria-pressed="showMyPending"
            :aria-expanded="showMyPending"
            @click="showMyPending = !showMyPending"
          >
            {{ myPending.length }} pending
          </button>
          <button
            v-if="isOwner && hiddenItems.length && !filtered"
            type="button"
            class="button button-m status-pill"
            :aria-pressed="showHidden"
            :aria-expanded="showHidden"
            @click="showHidden = !showHidden"
          >
            {{ hiddenItems.length }} hidden
          </button>
        </div>
      </div>
    </header>
    <p v-if="loading" class="loading-state loading-state-initial" role="status"><Loader /> Loading album…</p>
    <OfflineNotice v-if="error && !album && !offlineStatus.online">{{ error }}</OfflineNotice>
    <p v-else-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <template v-if="album">
      <!-- Owner approval queue (expanded from header pill) -->
      <section v-if="isOwner && reviewing && pendingItems.length" class="queue-block card" aria-label="Posts waiting for approval">
        <div class="queue-head">
          <span class="queue-heading">{{ pendingItems.length }} {{ pendingItems.length === 1 ? 'post' : 'posts' }} waiting for approval</span>
          <div class="album-actions">
            <button
              v-if="pendingItems.length > 1"
              type="button"
              class="button button-primary button-s"
              :disabled="pending"
              @click="approveItems(pendingItems)"
            >
              Approve all
            </button>
            <button type="button" class="button button-quiet button-s" @click="reviewing = false">Hide</button>
          </div>
        </div>
        <ul class="list" data-spotlight aria-label="Pending posts">
          <li v-for="item in pendingItems" :key="albumItemKey(item)" class="list-row queue-row">
            <RouterLink class="queue-post" :to="albumPostLink(item)">
              <img
                v-if="pendingPosts[albumItemKey(item)] && publicPreview(pendingPosts[albumItemKey(item)], 'small')"
                class="queue-thumb"
                :src="publicPreview(pendingPosts[albumItemKey(item)], 'small')"
                :referrerpolicy="mediaReferrer(publicPreview(pendingPosts[albumItemKey(item)], 'small'))"
                alt=""
              >
              <span v-else class="queue-thumb queue-thumb-empty" aria-hidden="true">#</span>
              <span class="queue-text">
                <span class="queue-title">{{ albumBoardName(item.board) }} #{{ item.postId }}</span>
                <span class="queue-meta">
                  {{ item.addedByName ? `by ${item.addedByName} · ` : '' }}{{ item.ratingVerified ? ratingCodeLabel(item.rating) : `Unverified (${ratingCodeLabel(postRatingCode(item))})` }}
                </span>
              </span>
            </RouterLink>
            <div class="album-actions">
              <button type="button" class="button button-primary button-s" :disabled="pending" @click="approveItems([item])">Approve</button>
              <button type="button" class="button button-quiet button-s button-danger" :disabled="pending" @click="rejectItems([item])">Reject</button>
            </div>
          </li>
        </ul>
      </section>

      <!-- Member's own pending posts (expanded from header pill) -->
      <section v-if="!isOwner && showMyPending && myPending.length" class="queue-block card" aria-label="Your pending posts">
        <div class="queue-head">
          <span class="queue-heading">Waiting for owner approval</span>
          <button type="button" class="button button-quiet button-s" @click="showMyPending = false">Hide</button>
        </div>
        <ul class="list" data-spotlight aria-label="Your pending posts">
          <li v-for="item in myPending" :key="albumItemKey(item)" class="list-row queue-row">
            <RouterLink class="queue-post" :to="albumPostLink(item)">
              <img
                v-if="pendingPosts[albumItemKey(item)] && publicPreview(pendingPosts[albumItemKey(item)], 'small')"
                class="queue-thumb"
                :src="publicPreview(pendingPosts[albumItemKey(item)], 'small')"
                :referrerpolicy="mediaReferrer(publicPreview(pendingPosts[albumItemKey(item)], 'small'))"
                alt=""
              >
              <span v-else class="queue-thumb queue-thumb-empty" aria-hidden="true">#</span>
              <span class="queue-text">
                <span class="queue-title">{{ albumBoardName(item.board) }} #{{ item.postId }}</span>
                <span class="queue-meta">{{ item.ratingVerified ? ratingCodeLabel(item.rating) : 'Waiting for rating check' }}</span>
              </span>
            </RouterLink>
            <button type="button" class="button button-quiet button-s button-danger" :disabled="pending" @click="withdrawPending(item)">
              Withdraw
            </button>
          </li>
        </ul>
      </section>

      <UntaggedNotice v-if="untagged > 0 && !onDevice" :count="untagged" kind="post" :filtered="filtered" />
      <p v-if="filtered && onDevice" class="notice saved-search-notice" role="status">Offline, the search covers only posts this device has seen recently.</p>
      <AlbumItems
        v-if="shown"
        ref="grid"
        :key="filtered ? foundKey : 'all'"
        :items="shown"
        :busy="pending"
        :editing
        :selected
        :can-select="canSelectItem"
        :empty="filtered ? 'Tanaka couldn’t find anything.' : 'Tanaka brought the album. You bring the pictures!'"
        @toggle="toggle"
      >
        <template v-if="filtered && search.tags.length > 1" #empty><p>Maybe one fewer tag?</p></template>
      </AlbumItems>
      <p v-else-if="!error" class="loading-state" role="status"><Loader /> Searching the album…</p>

      <section v-if="isOwner && showHidden && hiddenItems.length && !filtered" class="hidden-section" aria-label="Hidden posts">
        <h2 class="hidden-heading">Hidden by rating policy</h2>
        <AlbumItems
          ref="hiddenGrid"
          :items="hiddenItems"
          :busy="pending"
          :editing
          :selected
          :can-select="canSelectItem"
          @toggle="toggle"
        />
      </section>
    </template>
    </div>
    <AlbumManageDialog
      v-if="album"
      :album="album"
      :open="managing"
      @close="managing = false"
      @updated="applyUpdate"
      @reload="reloadAlbum"
      @deleted="router.replace({ name: 'albums' })"
      @left="router.replace({ name: 'albums' })"
    />
    <div v-if="editing" class="selection-bar popover glass-rim">
      <button class="button button-quiet button-m" :disabled="pending || !choosable.length" @click="toggleAll">{{ all ? 'Deselect all' : 'Select all' }}</button>
      <span role="status">{{ selected.size }} selected</span>
      <button class="button button-quiet button-danger button-m" :disabled="pending || !selected.size" @click="removeSelected">Remove</button>
    </div>
    <dialog ref="confirmation" class="popover glass-rim" aria-labelledby="remove-question">
      <h2 id="remove-question">Remove {{ selected.size }} posts from this album?</h2>
      <p>They stay on their boards and in your favorites.</p>
      <div class="actions">
        <button class="button button-m" autofocus @click="confirmation?.close()">Cancel</button>
        <button class="button button-danger button-m" :disabled="pending" @click="remove">Remove</button>
      </div>
    </dialog>
  </article>
</template>

<style scoped>
.album-results > .page-header { margin-block-end: var(--space-3); }
.album-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); }
.album-meta-main { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
.album-meta-main > .page-subtitle { margin: 0; }
.album-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.status-pill { --_fill: var(--fill-tint); }

.queue-block {
  display: grid;
  gap: var(--space-2);
  margin-block-end: var(--space-4);
  padding: var(--space-3);
}

.queue-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-inline: var(--space-1);
}

.queue-heading {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}

.queue-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2);
}

.queue-post {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  flex: 1 1 12rem;
  color: inherit;
  text-decoration: none;
}

.queue-thumb {
  flex: none;
  width: 3rem;
  height: 3rem;
  object-fit: cover;
  border-radius: var(--radius-s);
  background: var(--fill-track);
}

.queue-thumb-empty {
  display: grid;
  place-items: center;
  color: hsl(var(--text-muted));
  font-weight: 700;
}

.queue-text {
  display: grid;
  min-width: 0;
}

.queue-title {
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.queue-meta {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}

.hidden-section {
  display: grid;
  gap: var(--space-3);
  margin-block-start: var(--space-5);
  opacity: 0.78;
}

.hidden-heading {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-heading);
  font-weight: 700;
}

/* As Recents' bar: floating over the foot of the page, above the pill on the phone. */
.selection-bar, dialog { color: inherit; border: 0; }
.selection-bar, .actions { display: flex; align-items: center; gap: var(--space-2); justify-content: center; }
.selection-bar {
  position: fixed;
  z-index: var(--z-toast);
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(var(--safe-bottom, 0px) + 1.5rem);
  width: max-content;
  max-width: calc(100vw - 1rem);
  padding: var(--space-2);
  border-radius: calc(var(--size-m) / 2 + var(--space-2));
  font-size: var(--type-body);
}
/* Room to scroll the last posts out from under the bar */
.editing { padding-bottom: 10rem; }
@media (max-width: 1024px) {
  .editing { padding-bottom: 12rem; }
  .selection-bar { bottom: calc(var(--safe-bottom, 0px) + 7rem); font-size: var(--type-meta); gap: var(--space-1); }
}
dialog { width: min(24rem, 90vw); padding: var(--space-5); }
dialog::backdrop { background: #0008; }
dialog h2 { font-size: var(--type-title); margin: 0; }
dialog p { color: hsl(var(--text-muted)); }
.actions { justify-content: end; }
.saved-search-notice { margin-block-end: var(--space-4); }
</style>
