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
import { consolidateVisits, historyView as section, historyViews } from '@/modules/timeline'
import { settingsLink } from '@/modules/settingsNavigation'
import { recording, boardLabel, loadActivity, loadTimeline, searchLabel, setPinned, type Activity, type Visit } from '@/modules/activity'
import { isNetworkFailure, tanakaRequest } from '@/modules/tanakaApi'
import { offlineStatus } from '@/modules/offlineStatus'
import { albumItemKey, fetchPosts } from '@/modules/albums'
import { useGalleryLayout, type GalleryEntry, useAppearanceControl } from '@/modules/galleryLayout'
import { activePostTransition } from '@/modules/galleryNavigation'
import { growFrom, springEnter, springLeave, stopMotion } from '@/modules/motion'
import type { Post } from '@/modules/safebooru'

defineOptions({ name: 'RecentsGallery' })

const ui = useUiStore()
const auth = useAuthStore()
const activity = ref<Activity>()
const posts = ref<Record<string, Post>>({})
const postsLoading = ref(false)
const error = ref('')
const offlineFailed = ref(false)
const notice = ref('')
const restored = ref(false)
const busy = ref(false)
const editing = ref(false)
const selected = ref(new Set<number>())
const selectedVisits = ref(new Set<string>())
const { size, square, gap, mobile } = useGalleryLayout()
const compact = computed(() => mobile?.value ?? false)
const showPosts = computed(() => section.value === 'Posts' || (!compact.value && section.value === 'Searches'))
const showSearches = computed(() => section.value === 'Searches' || (!compact.value && section.value === 'Posts'))
const desktopView = computed({
  get: () => section.value === 'Timeline' ? 'Timeline' : 'Posts & Searches',
  set: (value: string) => { section.value = value === 'Timeline' ? 'Timeline' : 'Posts' }
})
const visits = ref<Visit[]>([])
const consolidatedVisits = computed(() => consolidateVisits(visits.value))
function expandVisits(keys: string[]) {
  const byKey = new Map(consolidatedVisits.value.map(v => [v.visit, v.visitIds]))
  return [...new Set(keys.flatMap(key => byKey.get(key) ?? [key]))]
}
const more = ref(false)
const paging = ref(false)
let timelineRequest = 0

async function refreshVisits(append = false) {
  const request = ++timelineRequest
  paging.value = true
  try {
    // Keep older pages on Back, including an anchor displaced by a new visit.
    const page = await loadTimeline(append ? visits.value.length : 0)
    while (!append && page.more && request === timelineRequest && page.visits.length < visits.value.length) {
      const next = await loadTimeline(page.visits.length)
      page.visits.push(...next.visits)
      page.more = next.more
    }
    if (request !== timelineRequest) return
    const anchor = !append && active && window.scrollY > 0
      ? Array.from(document.querySelectorAll<HTMLElement>('[data-visit]')).find(el => el.getBoundingClientRect().bottom > 0)
      : undefined
    const top = anchor?.getBoundingClientRect().top
    const combined = append ? [...visits.value, ...page.visits] : page.visits
    visits.value = [...new Map(combined.map(v => [v.visit, v])).values()]
    more.value = page.more
    await nextTick()
    if (anchor?.isConnected && top !== undefined && active && request === timelineRequest) {
      window.scrollBy({ top: anchor.getBoundingClientRect().top - top, behavior: 'instant' })
    }
    const needed = page.visits.flatMap(v => v.posts).filter(item => !posts.value[albumItemKey(item)])
    if (needed.length) {
      const loaded = await fetchPosts(needed)
      if (request === timelineRequest) Object.assign(posts.value, loaded.posts)
    }
  } catch {
    if (request === timelineRequest) error.value = 'Could not refresh the timeline.'
  } finally {
    if (request === timelineRequest) paging.value = false
  }
}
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
type Removal = { visits: string[] } | { ids: number[] } | { clear: Scope }
const confirmation = ref<HTMLDialogElement>()
const pending = ref<Removal>()
const undo = ref<{ token: string; count: number; label: string }>()
// The bar's timer, which its countdown line shows; id restarts the line.
const countdown = ref<{ ms: number; id: number }>()
let timer: number | undefined
function dismiss() {
  clearTimeout(timer)
  countdown.value = undefined
  restored.value = false
  undo.value = undefined
  ui.meterShift = null
  notice.value = ''
}
function finish() {
  selected.value.clear()
  selectedVisits.value.clear()
  editing.value = false
  closeConfirmation()
}
function toggle(id: number) {
  if (!selected.value.delete(id)) selected.value.add(id)
}
const visible = computed(() => [
  ...(showSearches.value ? activity.value?.searches ?? [] : []),
  ...(showPosts.value ? activity.value?.posts ?? [] : [])
])
const timelineShown = computed(() => section.value === 'Timeline')
const selectedCount = computed(() => timelineShown.value ? selectedVisits.value.size : selected.value.size)
const selectable = computed(() => timelineShown.value ? consolidatedVisits.value.length : visible.value.length)
const all = computed(() => timelineShown.value
  ? consolidatedVisits.value.length > 0 && consolidatedVisits.value.every(v => selectedVisits.value.has(v.visit))
  : visible.value.length > 0 && visible.value.every(item => selected.value.has(item.id)))
function toggleVisit(visit: string) {
  if (!selectedVisits.value.delete(visit)) selectedVisits.value.add(visit)
}
function toggleAll() {
  const remove = all.value
  if (timelineShown.value) {
    for (const { visit } of consolidatedVisits.value) {
      if (remove) selectedVisits.value.delete(visit)
      else selectedVisits.value.add(visit)
    }
    return
  }
  for (const item of visible.value) {
    if (remove) selected.value.delete(item.id)
    else selected.value.add(item.id)
  }
}
// The confirmation moves as every dialog does: it grows from what opened
// it and shrinks away. Its text stays until it has gone (pending clears on
// close), so it never blanks while fading.
let closing = false
// The trigger is the button that asked, when there is one. Focus is no
// guide: Safari leaves it where it was on a click, which may be an item of
// a menu that has since closed. Without a trigger the press point places it.
function confirmRemoval(action: Removal, trigger?: EventTarget | null) {
  const el = confirmation.value
  if (!el) return
  pending.value = action
  closing = false
  stopMotion(el)
  if (!el.open) el.showModal()
  if (!growFrom(el, trigger instanceof Element ? trigger : undefined)) el.style.transformOrigin = ''
  springEnter(el, () => {})
}
function closeConfirmation() {
  const el = confirmation.value
  if (!el?.open || closing) return
  closing = true
  springLeave(el, () => {
    if (closing) el.close()
    closing = false
  })
}
// A click on the backdrop lands on the dialog itself, outside its box.
function backdropClick(event: MouseEvent) {
  const el = confirmation.value
  const box = el?.getBoundingClientRect()
  if (event.target !== el || !box) return
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeConfirmation()
}
// What a removal takes, in words for the confirmation and the Undo bar.
const plural = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`
function removalParts(action: Removal) {
  if ('visits' in action) {
    const chosen = consolidatedVisits.value.filter(v => v.visitIds.some(id => action.visits.includes(id)))
    return { visits: chosen.length || action.visits.length, searches: chosen.filter(v => v.search).length, posts: chosen.reduce((n, v) => n + v.posts.length, 0) }
  }
  if ('ids' in action) {
    const searches = activity.value?.searches.filter(item => action.ids.includes(item.id)) ?? []
    const posts = activity.value?.posts.filter(item => action.ids.includes(item.id)).length ?? 0
    return { visits: 0, searches: searches.length, posts, search: searches.length === 1 && !posts ? searches[0] : undefined }
  }
  return { visits: 0, searches: 0, posts: 0 }
}
const wording = computed(() => {
  const action = pending.value
  if (!action) return undefined
  if ('clear' in action) return action.clear === 'search'
    ? { title: 'Clear all searches?', button: 'Clear searches',
        text: 'Every search leaves Recents, including those older than the 50 shown. Visits keep their viewed posts. Pinned searches stay on Home.' }
    : { title: 'Clear all viewed posts?', button: 'Clear viewed posts',
        text: 'Every viewed post leaves Recents, including those older than the 100 shown. Visits keep their searches; a visit without one disappears. Favorites and albums aren\'t affected.' }
  const parts = removalParts(action)
  const viewed = (them: string) => parts.posts === 1 ? `the post viewed in ${them}` : `the ${parts.posts} posts viewed in ${them}`
  if ('visits' in action) {
    const one = parts.visits === 1
    const them = one ? 'it' : 'them'
    const taken = parts.searches && parts.posts ? `${one ? 'Its search' : 'Their searches'} and ${viewed(them)}`
      : parts.searches ? (one ? 'Its search' : 'Their searches') : parts.posts ? viewed(them).replace(/^t/, 'T') : (one ? 'It' : 'They')
    return {
      title: one ? 'Remove this visit?' : `Remove ${parts.visits} visits?`,
      button: one ? 'Remove visit' : `Remove ${parts.visits} visits`,
      text: `${taken} leave${!one || parts.posts > 1 || (parts.searches && parts.posts) ? '' : 's'} the timeline. Anything you also opened in another visit stays in Recents. Pins, favorites and albums aren't affected.`
    }
  }
  if (parts.search) {
    return {
      title: 'Remove this search from every visit?',
      subject: `${searchLabel(parts.search)} · ${boardLabel(parts.search.board)}`,
      button: 'Remove search',
      text: `It leaves Searches and every visit it started. The posts you viewed from it stay.${parts.search.pinnedAt ? ' It stays pinned on Home.' : ''}`
    }
  }
  if (parts.searches && !parts.posts) return {
    title: `Remove ${parts.searches} searches from every visit?`, button: `Remove ${parts.searches} searches`,
    text: 'They leave Searches and every visit they started. The posts you viewed from them stay. Pinned ones stay on Home.'
  }
  if (parts.posts && !parts.searches) {
    const one = parts.posts === 1
    return {
      title: one ? 'Remove this post from every visit?' : `Remove ${parts.posts} posts from every visit?`,
      button: one ? 'Remove post' : `Remove ${parts.posts} posts`,
      text: `${one ? 'It leaves' : 'They leave'} Viewed posts and every visit where you opened ${one ? 'it' : 'them'}. A visit left with nothing disappears. Favorites and albums aren't affected.`
    }
  }
  return {
    title: `Remove ${plural(parts.searches, 'search', 'searches')} and ${plural(parts.posts, 'post')} from every visit?`,
    button: 'Remove',
    text: 'They leave Recents and every visit they appear in. A visit left with nothing disappears. Pins, favorites and albums aren\'t affected.'
  }
})
function removedLabel(action: Removal) {
  if ('clear' in action) return action.clear === 'search' ? 'Searches cleared' : 'Viewed posts cleared'
  const parts = removalParts(action)
  if ('visits' in action) return parts.visits === 1 ? 'Visit removed' : `${parts.visits} visits removed`
  const named = [parts.searches && (parts.searches === 1 ? 'search' : `${parts.searches} searches`),
    parts.posts && (parts.posts === 1 ? 'post' : `${parts.posts} posts`)].filter(Boolean) as string[]
  const text = named.join(' and ') + ' removed'
  return named.length === 1 && /^[a-z]/.test(text) ? text[0].toUpperCase() + text.slice(1) : text
}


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

// Opening Timeline or Searches must not fetch the 100-post gallery.
function loadPreviews(result: Activity, request: number, initial: boolean) {
  const needed = result.posts.filter(item => !posts.value[albumItemKey(item)])
  if (!needed.length) return
  // Older entries may enter the latest 100. Board latency must not block Undo.
  postsLoading.value = initial
  const previews = fetchPosts(needed.map(({ board, postId }) => ({ board, postId })))
  void previews.then(loaded => {
    if (request === generation) Object.assign(posts.value, loaded.posts)
  }).catch(() => {
    // The missing items remain selectable by board and ID.
  }).finally(() => {
    if (request === generation) postsLoading.value = false
  })
}

// Keep the original tile in place until the return transition finishes.
async function refresh(shift?: Change) {
  const request = ++generation
  error.value = ''
  offlineFailed.value = false
  postsLoading.value = false
  if (!offlineStatus.online) {
    offlineFailed.value = !activity.value
    return
  }
  if (!shift) ui.recentsReading = null
  try {
    const result = await loadActivity()
    if (request !== generation) return
    if (activePostTransition.value !== undefined) await until(activePostTransition).toBeUndefined()
    if (request !== generation) return
    const initial = !activity.value
    publish(result, shift)
    if (section.value === 'Timeline') void refreshVisits()
    if (showPosts.value) loadPreviews(result, request, initial)
  } catch (reason) {
    if (request !== generation) return
    if (activity.value) ui.recentsReading = divergence(activity.value)
    if (isNetworkFailure(reason) || !offlineStatus.online) {
      offlineFailed.value = !activity.value
      return
    }
    error.value = 'Could not refresh your history.'
  }
}

watch(() => offlineStatus.online, (online) => {
  if (online && active && !activity.value) void refresh()
})

async function change(action: Removal | { token: string } | { pin: Activity['searches'][number] }) {
  if (!activity.value || busy.value || !auth.user) return
  const owner = account
  const previous = activity.value
  const from = divergence(previous)
  busy.value = true
  ++timelineRequest
  paging.value = false
  ++generation
  postsLoading.value = false
  closeConfirmation()
  try {
    if ('pin' in action) {
      await setPinned(action.pin, !action.pin.pinnedAt, auth.csrfToken)
      if (account === owner) await refresh()
      return
    }
    const restoring = 'token' in action
    const label = restoring ? '' : removedLabel(action)
    if (!restoring && !('visits' in action)) {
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
      if ('visits' in action) visits.value = visits.value.filter(v => !action.visits.includes(v.visit))
      else visits.value = []
      undo.value = { ...result, label }
    } else {
      restored.value = true
    }
    const ms = restoring ? 2500 : 10000
    timer = window.setTimeout(dismiss, ms)
    countdown.value = { ms, id: (countdown.value?.id ?? 0) + 1 }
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
function removeSelected(event: MouseEvent) {
  if (timelineShown.value) {
    if (selectedVisits.value.size) confirmRemoval({ visits: expandVisits([...selectedVisits.value]) }, event.currentTarget)
    return
  }
  const ids = [...selected.value]
  if (ids.length) confirmRemoval({ ids }, event.currentTarget)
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
  ++timelineRequest
  visits.value = []
  paging.value = more.value = false
  if (id !== undefined) void refresh()
}, { immediate: true })

const offsets = { Timeline: 0, Searches: 0, Posts: 0 }
onBeforeRouteLeave(() => {
  offsets[section.value] = window.scrollY
})
let visited = false
onActivated(() => {
  active = true
  if (visited && !busy.value) void refresh()
  if (!visited || section.value !== 'Posts') {
    window.scrollTo({ top: offsets[section.value], behavior: 'instant' })
  }
  visited = true
})
onDeactivated(() => {
  active = false
  finish()
})
onUnmounted(() => { account++; generation++; timelineRequest++; dismiss() })

watch(section, async (next, previous) => {
  if (!active) return
  finish()
  if (next === 'Timeline') void refreshVisits()
  if (showPosts.value && activity.value) loadPreviews(activity.value, generation, !viewedEntries.value.length)
  offsets[previous] = window.scrollY
  await nextTick()
  // The posts grid measures its columns on the first frame after mounting.
  requestAnimationFrame(() => {
    if (active && section.value === next) window.scrollTo({ top: offsets[next], behavior: 'instant' })
  })
})

// The header (or the phone's corner) shows the grid's appearance control.
watch(compact, () => {
  finish()
  if (active && showPosts.value && activity.value) loadPreviews(activity.value, generation, false)
})
useAppearanceControl(() => section.value === 'Timeline' || showPosts.value)
</script>

<template>
  <section class="page page-wide" :class="{ editing, 'timeline-page': section === 'Timeline' }">
    <header class="page-header">
      <h1 class="visually-hidden">Recents</h1>
      <PreferenceChoice v-if="compact" v-model="section" label="History" :options="historyViews" />
      <PreferenceChoice v-else v-model="desktopView" label="History" :options="['Timeline', 'Posts & Searches']" />
      <button v-if="activity && (editing || (section === 'Timeline' ? visits.length : visible.length))" class="button"
        :class="compact ? 'button-s' : 'button-m'" :aria-pressed="editing" :disabled="busy" @click="editing ? finish() : editing = true">{{ editing ? 'Done' : 'Edit' }}</button>
    </header>
    <div v-if="recording.message" class="recording" role="status">
      <RecentsIcon />
      <span>{{ recording.message }}. {{ recording.after }}</span>
      <RouterLink :to="settingsLink('privacy')">Privacy</RouterLink>
    </div>
    <OfflineNotice v-if="!activity && (!offlineStatus.online || offlineFailed)" :state="offlineStatus.online ? 'unreachable' : 'offline'">
      Your recent history will appear when you’re back online.
      <template v-if="offlineStatus.online" #actions>
        <button type="button" class="button button-m" @click="refresh()">Try again</button>
      </template>
    </OfflineNotice>
    <p v-else-if="error" class="notice notice-error" role="alert">
      {{ error }} <button class="button button-m" @click="refresh()">Try again</button>
    </p>
    <p v-else-if="!activity" class="loading-state loading-state-initial" role="status"><Loader /> Loading your activity…</p>
    <div v-if="activity" class="recents">
      <section v-if="section === 'Timeline'">
        <RecentTimeline :visits="consolidatedVisits" :posts :now :editing :busy :selected="selectedVisits" @select="toggleVisit"
          @pin="pin => change({ pin })" @remove-visit="visit => confirmRemoval({ visits: expandVisits([visit]) })" />
        <p v-if="paging" class="loading-state" role="status"><Loader /> Loading visits…</p>
        <div v-else-if="more" class="loading-state"><button class="button" @click="refreshVisits(true)">Load earlier visits</button></div>
        <p v-else-if="!visits.length && !error" class="notice">{{ recording.post || recording.search ? 'New visits will appear here.' : 'No recent visits.' }}</p>
      </section>
      <section v-if="showSearches" class="recent-searches" aria-labelledby="recent-searches">
        <div class="section-head">
          <h2 id="recent-searches" :class="compact ? 'visually-hidden' : 'section-title'">Searches</h2>
          <button v-if="editing && activity.searches.length" class="button button-danger button-quiet button-s"
            :disabled="busy" @click="confirmRemoval({ clear: 'search' }, $event.currentTarget)">Clear searches</button>
        </div>
        <p v-if="!activity.searches.length" class="notice">No recent searches.</p>
        <div class="history-list">
          <template v-for="[day, searches] in groups" :key="day">
            <h3 v-if="day !== 'Today'" class="day">{{ day }}</h3>
            <ul class="list" data-spotlight>
              <RecentSearch v-for="search in searches" :key="search.id" :search :now="now.getTime()" :editing :busy
                :selected="selected.has(search.id)" @select="toggle(search.id)" @pin="change({ pin: search })"
                @remove="confirmRemoval({ ids: [search.id] })" />
            </ul>
          </template>
        </div>
      </section>
      <section v-if="showPosts" class="recent-posts" aria-labelledby="recent-posts">
        <div class="section-head">
          <h2 id="recent-posts" :class="compact ? 'visually-hidden' : 'section-title'">Viewed posts</h2>
          <button v-if="editing && activity.posts.length" class="button button-danger button-quiet button-s"
            :disabled="busy" @click="confirmRemoval({ clear: 'post' }, $event.currentTarget)">Clear viewed posts</button>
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
        <button class="button button-quiet button-m" :disabled="busy || !selectable" @click="toggleAll">{{ all ? 'Deselect all' : 'Select all' }}</button>
        <span role="status">{{ selectedCount }} selected</span>
        <button class="button button-quiet button-danger button-m" :disabled="busy || !selectedCount" @click="removeSelected">Remove</button>
      </template>
      <HistoryMeter v-if="compact && !editing && !notice && ui.meterShift" :shift="ui.meterShift" />
      <template v-if="!editing && !notice && undo">
        <span role="status">{{ undo.label }}</span>
        <button class="button button-m" :disabled="busy" @click="change({ token: undo.token })">Undo</button>
      </template>
      <span v-else-if="!editing && !notice && restored" role="status">History restored</span>
      <CountdownLine v-if="countdown && !editing && !notice" :key="countdown.id" :duration="countdown.ms" />
    </div>
    <dialog ref="confirmation" class="popover glass-rim" aria-labelledby="remove-question" aria-describedby="remove-consequence"
      @cancel.prevent="closeConfirmation" @close="pending = undefined" @click="backdropClick">
      <!-- What is removed heads the dialog; a search's name stands under the
           question in smaller type, as part of it rather than the text. -->
      <header>
        <h2 id="remove-question">{{ wording?.title }}</h2>
        <p v-if="wording?.subject" class="subject">{{ wording.subject }}</p>
      </header>
      <p id="remove-consequence">{{ wording?.text }}</p>
      <div class="actions">
        <button class="button button-m" autofocus @click="closeConfirmation">Cancel</button>
        <button class="button button-danger button-m" :disabled="busy" @click="pending && change(pending)">{{ wording?.button }}</button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.page-header { gap: var(--space-3); margin-bottom: var(--space-3); }
.page-header { grid-template-columns: 1fr auto 1fr; align-items: center; }
.page-header :deep(.segmented) { grid-column: 2; justify-self: center; box-sizing: border-box; }
.page-header > .button { grid-column: 3; justify-self: end; }
.recording {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  font-size: var(--type-meta);
}
.recording svg { flex: none; width: var(--size-s); height: var(--size-s); }
.recording a { color: hsl(var(--lux)); padding-block: var(--space-2); }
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
}
h3.day { margin: var(--space-4) 0 var(--space-2) var(--space-3); }
h3.day:first-child { margin-top: 0; }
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
dialog { width: min(24rem, calc(100vw - 2 * var(--space-4))); padding: var(--space-5); }
dialog[open] { display: grid; gap: var(--space-4); }
dialog::backdrop { background: hsl(var(--surface-sunken) / 65%); }
/* Balanced and pretty wrapping: no word left alone on the last line. */
dialog h2 { font-size: var(--type-title); margin: 0; text-wrap: balance; }
dialog p { margin: 0; color: hsl(var(--text-muted)); font-size: var(--type-body); text-wrap: pretty; }
/* Lines of one item: the question and its subject take no gap. */
dialog .subject { font-size: var(--type-meta); font-weight: 600; overflow-wrap: anywhere; }
/* The countdown keeps off the bar's round ends. */
.history-bar { --countdown-inset: calc(var(--size-m) / 2 + var(--space-2)); }
.actions { justify-content: end; }
@media (min-width: 1025px) {
  .page-header :deep(.segmented) { width: 24rem; }
  .page-header :deep(.segmented button) { flex: 1; }
  .page:not(.timeline-page) .recents { grid-template-columns: minmax(18rem, 20rem) minmax(0, 1fr); align-items: start; }
  .recent-searches { position: sticky; top: calc(var(--header-bottom) + var(--header-overhang)); }
  .history-list { max-height: calc(100dvh - var(--header-bottom) - 6rem); overflow: auto; scrollbar-width: thin; }
  .editing .history-list { max-height: calc(100dvh - var(--header-bottom) - 10rem); }
}
@media (max-width: 1024px) {
  .page { padding-inline: var(--space-3); }
  .page-header :deep(.segmented) { width: min(24rem, 60vw); }
  .page-header :deep(.segmented button) { flex: 1; min-width: 0; }
  .history-bar { bottom: calc(var(--safe-bottom, 0px) + 7rem); font-size: var(--type-meta); gap: var(--space-1); }
  .section-head { height: var(--size-m); }
  .recent-searches .section-head:not(:has(button)) { height: 0; margin: 0; }
  .editing { padding-bottom: 12rem; }
}
/* On the phone the views take the row and Edit ends it, both at their own
   sizes rather than squeezed into a centred layout. */
@media (max-width: 600px) {
  .page-header { grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-2); }
  .page-header :deep(.segmented) { grid-column: 1; width: 100%; }
  .page-header > .button { grid-column: 2; }
}
</style>
