<route>
name: recents
meta:
  title: Recents
  nav:
    icon: page-recents
    order: 5
    authOnly: true
  requiresAuth: true
</route>

<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue'
import { until, useMediaQuery, useIntervalFn } from '@vueuse/core'
import { onBeforeRouteLeave } from 'vue-router'
import { divergence } from '@/modules/divergence'
import { useUiStore } from '@/stores/ui'
import { useAuthStore } from '@/stores/auth'
import { loadActivity, setPinned, type Activity } from '@/modules/activity'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumItemKey, fetchPosts } from '@/modules/albums'
import { useGalleryLayout, type GalleryEntry } from '@/modules/galleryLayout'
import { activePostTransition } from '@/modules/galleryNavigation'
import type { Post } from '@/modules/safebooru'

defineOptions({ name: 'RecentsGallery' })

const ui = useUiStore()
const auth = useAuthStore()
const activity = ref<Activity>()
const posts = ref<Record<string, Post>>({})
const postsLoading = ref(false)
const error = ref('')
const notice = ref('')
const restored = ref(false)
const busy = ref(false)
const editing = ref(false)
const selected = ref(new Set<number>())
const { size, square, gap, mobile } = useGalleryLayout()
const compact = computed(() => mobile?.value ?? false)
const section = ref<'Posts' | 'Searches'>('Posts')
const now = ref(new Date())
useIntervalFn(() => { now.value = new Date() }, 30000)
const viewedEntries = computed<GalleryEntry[]>(() => (activity.value?.posts ?? []).flatMap(({ board, postId }) => {
  const post = posts.value[albumItemKey({ board, postId })]
  return post ? [{ post, page: 1, board }] : []
}))
const postIds = computed(() => new Map(activity.value?.posts.map(item => [albumItemKey(item), item.id])))
function historyId(entry: GalleryEntry) {
  return postIds.value.get(albumItemKey({ board: entry.board!, postId: entry.post.id }))!
}
const missing = computed(() => activity.value?.posts.filter(item => !posts.value[albumItemKey(item)]) ?? [])
const groups = computed(() => {
  const today = new Date(now.value)
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const result = new Map<string, Activity['searches']>()
  for (const search of activity.value?.searches ?? []) {
    const date = new Date(search.seenAt ?? '')
    const group = date >= today ? 'Today' : date >= yesterday ? 'Yesterday' : 'Earlier'
    if (!result.has(group)) result.set(group, [])
    result.get(group)!.push(search)
  }
  return [...result]
})

type Scope = 'search' | 'post'
type Removal = { ids: number[] } | { clear: Scope }
const confirmation = ref<HTMLDialogElement>()
const pending = ref<Removal>()
const undo = ref<{ token: string; count: number }>()
let timer: number | undefined
function dismiss() {
  clearTimeout(timer)
  restored.value = false
  undo.value = undefined
  ui.meterShift = null
  notice.value = ''
}
function finish() {
  selected.value.clear()
  editing.value = false
  confirmation.value?.close()
  pending.value = undefined
}
function toggle(id: number) {
  if (!selected.value.delete(id)) selected.value.add(id)
}
const visible = computed(() => [
  ...(!compact.value || section.value === 'Searches' ? activity.value?.searches ?? [] : []),
  ...(!compact.value || section.value === 'Posts' ? activity.value?.posts ?? [] : [])
])
const all = computed(() => visible.value.length > 0 && visible.value.every(item => selected.value.has(item.id)))
function toggleAll() {
  const remove = all.value
  for (const item of visible.value) {
    if (remove) selected.value.delete(item.id)
    else selected.value.add(item.id)
  }
}
function confirmRemoval(action: Removal) {
  pending.value = action
  confirmation.value?.showModal()
}
const question = computed(() => {
  const action = pending.value
  if (!action) return ''
  if ('ids' in action) return 'Remove ' + action.ids.length + ' from history?'
  return action.clear === 'post' ? 'Clear all viewed posts?' : 'Clear all searches?'
})

let generation = 0
let account = 0
let active = true
interface Change { from: string; reverse: boolean }
function publish(result: Activity, shift?: Change) {
  const to = divergence(result)
  activity.value = result
  ui.recentsReading = to
  if (active && shift) ui.meterShift = { ...shift, to }
}

// Keep the original tile in place until the return transition finishes.
async function refresh(shift?: Change) {
  const request = ++generation
  error.value = ''
  postsLoading.value = false
  if (!shift) ui.recentsReading = null
  try {
    const result = await loadActivity()
    if (request !== generation) return
    if (activePostTransition.value !== undefined) await until(activePostTransition).toBeUndefined()
    if (request !== generation) return
    const initial = !activity.value
    publish(result, shift)
    const needed = result.posts.filter(item => !posts.value[albumItemKey(item)])
    if (!needed.length) return
    // Older entries may enter the latest 50. Board latency must not block Undo.
    postsLoading.value = initial
    const previews = fetchPosts(needed.map(({ board, postId }) => ({ board, postId })))
    void previews.then(loaded => {
      if (request === generation) Object.assign(posts.value, loaded.posts)
    }).catch(() => {
      // The missing items remain selectable by board and ID.
    }).finally(() => {
      if (request === generation) postsLoading.value = false
    })
  } catch {
    if (request !== generation) return
    if (activity.value) ui.recentsReading = divergence(activity.value)
    error.value = 'Could not refresh your history.'
  }
}

async function change(action: Removal | { token: string } | { pin: Activity['searches'][number] }) {
  if (!activity.value || busy.value || !auth.user) return
  const owner = account
  const previous = activity.value
  const from = divergence(previous)
  busy.value = true
  ++generation
  postsLoading.value = false
  confirmation.value?.close()
  try {
    if ('pin' in action) {
      await setPinned(action.pin, !action.pin.pinnedAt, auth.csrfToken)
      if (account === owner) await refresh()
      return
    }
    const restoring = 'token' in action
    if (!restoring) {
      // Hide immediately. A fresh response fills the window from older history.
      const keep = (entry: { id: number; kind: Scope }) =>
        'clear' in action ? action.clear !== entry.kind : !action.ids.includes(entry.id)
      activity.value = { ...previous, searches: previous.searches.filter(keep), posts: previous.posts.filter(keep) }
    }
    const result = await tanakaRequest<{ token: string; count: number }>(
      restoring ? '/activity/undo' : '/activity/remove', 'POST', action, auth.csrfToken)
    if (owner !== account) return
    dismiss()
    finish()
    ui.historyVersion++
    if (!restoring) {
      undo.value = result
    } else {
      restored.value = true
    }
    timer = window.setTimeout(dismiss, restoring ? 2500 : 10000)
    await refresh({ from, reverse: restoring })
  } catch (reason) {
    if (owner !== account) return
    activity.value = previous
    if ('token' in action) dismiss()
    notice.value = reason instanceof Error ? reason.message : 'Could not update history.'
  } finally {
    if (owner === account) busy.value = false
  }
}
function removeSelected() {
  const ids = [...selected.value]
  if (ids.length > 1) confirmRemoval({ ids })
  else if (ids.length) void change({ ids })
}
watch(() => auth.user?.id, id => {
  account++
  generation++
  finish()
  dismiss()
  busy.value = postsLoading.value = false
  ui.recentsReading = null
  activity.value = undefined
  posts.value = {}
  section.value = 'Posts'
  if (id !== undefined) void refresh()
}, { immediate: true })

const offsets = { Searches: 0, Posts: 0 }
onBeforeRouteLeave(() => {
  if (compact.value) offsets[section.value] = window.scrollY
})
let visited = false
onActivated(() => {
  active = true
  if (visited && !busy.value) void refresh()
  if (visited && compact.value && section.value === 'Searches') {
    window.scrollTo({ top: offsets.Searches, behavior: 'instant' })
  }
  visited = true
})
onDeactivated(() => {
  active = false
  finish()
})
onUnmounted(() => { account++; generation++; dismiss() })

watch(section, async (next, previous) => {
  if (!compact.value || !active) return
  offsets[previous] = window.scrollY
  await nextTick()
  // The posts grid measures its columns on the first frame after mounting.
  requestAnimationFrame(() => {
    if (active && section.value === next) window.scrollTo({ top: offsets[next], behavior: 'instant' })
  })
})
</script>

<template>
  <section class="page page-wide" :class="{ editing }">
    <header class="page-header">
      <div class="page-title-row">
        <h1 class="page-title grad-type">Recents</h1>
        <button v-if="activity && (editing || activity.posts.length || activity.searches.length)" class="button button-m"
          :aria-pressed="editing" :disabled="busy" @click="editing ? finish() : editing = true">{{ editing ? 'Done' : 'Edit' }}</button>
      </div>
      <PreferenceChoice v-if="compact && activity" v-model="section" label="History" :options="(['Posts', 'Searches'] as const)" />
    </header>
    <p v-if="error" class="notice notice-error" role="alert">
      {{ error }} <button class="button button-m" @click="refresh()">Try again</button>
    </p>
    <p v-else-if="!activity" class="loading-state loading-state-initial" role="status"><Loader /> Loading your activity…</p>
    <div v-if="activity" class="recents">
      <section v-show="!compact || section === 'Searches'" class="recent-searches" aria-labelledby="recent-searches">
        <div class="section-head">
          <h2 id="recent-searches" :class="compact ? 'visually-hidden' : 'section-title'">Searches</h2>
          <button v-if="editing && activity.searches.length" class="button button-danger button-quiet button-s"
            :disabled="busy" @click="confirmRemoval({ clear: 'search' })">Clear searches</button>
        </div>
        <p v-if="!activity.searches.length" class="notice">No recent searches.</p>
        <div class="history-list">
          <template v-for="[day, searches] in groups" :key="day">
            <h3 v-if="day !== 'Today'" class="day">{{ day }}</h3>
            <ul class="list" data-spotlight>
              <RecentSearch v-for="search in searches" :key="search.id" :search :now="now.getTime()" :editing :busy
                :selected="selected.has(search.id)" @select="toggle(search.id)" @pin="change({ pin: search })"
                @remove="change({ ids: [search.id] })" />
            </ul>
          </template>
        </div>
      </section>
      <section v-if="!compact || section === 'Posts'" class="recent-posts" aria-labelledby="recent-posts">
        <div class="section-head">
          <h2 id="recent-posts" :class="compact ? 'visually-hidden' : 'section-title'">Viewed posts</h2>
          <button v-if="editing && activity.posts.length" class="button button-danger button-quiet button-s"
            :disabled="busy" @click="confirmRemoval({ clear: 'post' })">Clear viewed posts</button>
          <GalleryOptions v-else />
        </div>
        <p v-if="!activity.posts.length" class="notice">Nothing viewed yet.</p>
        <p v-else-if="postsLoading" class="loading-state" role="status"><Loader /> Loading posts…</p>
        <template v-else>
          <PostList v-if="viewedEntries.length" v-model:size="size" v-model:square="square"
            :entries="viewedEntries" :gap :selecting="editing" label="Viewed posts">
            <template v-if="editing" #overlay="{ entry }">
              <label class="check select-post">
                <input type="checkbox" :disabled="busy" :checked="selected.has(historyId(entry))"
                  :aria-label="'Select ' + entry.board + ' post ' + entry.post.id" @change="toggle(historyId(entry))">
              </label>
            </template>
          </PostList>
          <p v-if="missing.length && !editing" class="notice">Some posts could not be loaded.</p>
          <ul v-if="editing && missing.length" class="list" data-spotlight>
            <li v-for="item in missing" :key="item.id" class="list-row">
              <label class="list-main check">
                <input type="checkbox" :checked="selected.has(item.id)" :disabled="busy" @change="toggle(item.id)">
                {{ item.board }} #{{ item.postId }}
              </label>
            </li>
          </ul>
        </template>
      </section>
    </div>

    <div v-if="notice || editing || undo || restored" class="history-bar popover glass-rim">
      <template v-if="notice">
        <span role="alert">{{ notice }}</span>
        <button class="button button-s" @click="notice = ''">Dismiss</button>
      </template>
      <template v-else-if="editing">
        <button class="button button-quiet button-m" :disabled="busy || !visible.length" @click="toggleAll">{{ all ? 'Deselect all' : 'Select all' }}</button>
        <span role="status">{{ selected.size }} selected</span>
        <button class="button button-quiet button-danger button-m" :disabled="busy || !selected.size" @click="removeSelected">Remove</button>
      </template>
      <HistoryMeter v-if="compact && !editing && !notice && ui.meterShift" :shift="ui.meterShift" />
      <template v-if="!editing && !notice && undo">
        <span role="status">{{ compact ? 'Removed' : undo.count > 1 ? undo.count + ' removed from history' : 'Removed from history' }}</span>
        <button class="button button-m" :disabled="busy" @click="change({ token: undo.token })">Undo</button>
      </template>
      <span v-else-if="!editing && !notice && restored" role="status">History restored</span>
    </div>
    <dialog ref="confirmation" class="popover glass-rim" aria-labelledby="remove-question">
      <h2 id="remove-question">{{ question }}</h2>
      <p v-if="pending && 'clear' in pending">This includes older entries beyond the latest 50.</p>
      <p>Pins, favorites and albums stay as they are.</p>
      <div class="actions">
        <button class="button button-m" autofocus @click="confirmation?.close()">Cancel</button>
        <button class="button button-danger button-m" :disabled="busy" @click="pending && change(pending)">Remove</button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.page-header { gap: var(--space-3); margin-bottom: var(--space-3); }
.page-title-row { justify-content: space-between; }
.recents { display: grid; gap: var(--space-5); grid-template-columns: minmax(0, 1fr); }
.section-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 2.75rem;
  margin-bottom: var(--space-2);
}
.section-head > :last-child:not(.section-title) { margin-left: auto; }
.section-title { margin: 0; }
.day {
  font-size: var(--type-control-s);
  letter-spacing: .06em;
  font-weight: 650;
  color: hsl(var(--text-muted));
  text-transform: uppercase;
}
h3.day { margin: var(--space-4) 0 var(--space-2) var(--space-3); }
h3.day:first-child { margin-top: 0; }
.recent-posts :deep(.tile-overlay) { z-index: 2; }
.select-post {
  position: absolute;
  inset: 0;
  align-items: start;
  justify-content: end;
  padding: var(--space-2);
  cursor: pointer;
  border-radius: var(--radius-s);
}
.select-post:has(:checked) { box-shadow: inset 0 0 0 3px hsl(var(--primary-light)); background: var(--fill-tint); }
.history-bar, dialog { color: inherit; border: 0; }
.history-bar, .actions { display: flex; align-items: center; gap: var(--space-2); justify-content: center; }
.history-bar {
  position: fixed;
  z-index: var(--z-toast);
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(var(--safe-bottom, 0px) + 1.5rem);
  padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
  width: max-content;
  max-width: calc(100vw - 1rem);
  font-size: var(--type-body);
}
.editing { padding-bottom: 10rem; }
.history-bar:has(> .button:first-child) {
  padding: var(--space-2);
  border-radius: calc(var(--size-m) / 2 + var(--space-2));
}
dialog { width: min(24rem, 90vw); padding: var(--space-5); }
dialog::backdrop { background: #0008; }
dialog h2 { font-size: var(--type-title); margin: 0; }
dialog p { color: hsl(var(--text-muted)); }
.actions { justify-content: end; }
@media (min-width: 1025px) {
  .recents { grid-template-columns: minmax(18rem, 20rem) minmax(0, 1fr); align-items: start; }
  .recent-searches { position: sticky; top: calc(var(--header-bottom) + var(--header-overhang)); }
  .history-list { max-height: calc(100dvh - var(--header-bottom, 0px) - 6rem); overflow: auto; scrollbar-width: thin; }
  .editing .history-list { max-height: calc(100dvh - var(--header-bottom, 0px) - 10rem); }
}
@media (max-width: 1024px) {
  .page-header :deep(.segmented) { width: 100%; }
  .page-header :deep(.segmented button) { flex: 1; }
  .history-bar { bottom: calc(var(--safe-bottom, 0px) + 7rem); font-size: var(--type-meta); gap: var(--space-1); }
  .section-head { height: var(--size-m); }
  .recent-searches .section-head:not(:has(button)) { height: 0; margin: 0; }
  .editing { padding-bottom: 12rem; }
}
</style>
