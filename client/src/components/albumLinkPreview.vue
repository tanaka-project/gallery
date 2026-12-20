<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { albumItemKey, albumsApi, fetchPosts, publicPreview, type AlbumDetail, type AlbumItem } from '@/modules/albums'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ album: AlbumDetail; token: string; invite?: number }>()
const auth = useAuthStore()
const path = `${albumsApi}/${props.album.id}/access/card` + (props.invite ? '?invite=' + props.invite : '')
type Card = { key: string; title: string; image: string }
type Choice = { item: AlbumItem; url: string }
const live = ref<Card>()
const draft = ref<Card>()
const card = computed(() => draft.value ?? live.value)
const picking = ref(false)
const choices = ref<Choice[]>([])
const selected = ref<AlbumItem[]>([])
const panel = ref<HTMLElement>()
const busy = ref('')
const error = ref('')
const failedPicture = ref<number>()
const loaded = ref(false)
const offset = ref(0)
const candidates = computed(() => props.album.items.filter(item =>
  props.album.boards?.[item.board]?.family !== 'moebooru' && (!item.rating || item.rating === 'g')
).reverse())

async function run(message: string, work: () => Promise<void>) {
  if (busy.value) return
  busy.value = message
  error.value = ''
  failedPicture.value = undefined
  try {
    await work()
  } catch (reason) {
    if (reason instanceof Error && 'pictureNumber' in reason && typeof reason.pictureNumber === 'number') {
      failedPicture.value = reason.pictureNumber
    }
    error.value = reason instanceof Error ? reason.message : 'Could not load the preview.'
  } finally {
    busy.value = ''
    await nextTick()
    panel.value?.querySelector('[aria-invalid=true]')?.scrollIntoView({ block: 'nearest' })
    panel.value?.scrollIntoView({ block: 'nearest' })
  }
}

function load() {
  return run('Loading preview…', async () => {
    const saved = await tanakaRequest<Card>(path)
    live.value = saved.key ? saved : undefined
    loaded.value = true
  })
}
onMounted(load)

function more() {
  return run('Loading pictures…', async () => {
    const batch = candidates.value.slice(offset.value, offset.value + 12)
    const { posts, failed } = await fetchPosts(batch)
    if (failed && !Object.keys(posts).length) throw new Error('Could not load pictures. Try again.')
    for (const item of batch) {
      const post = posts[albumItemKey(item)]
      const url = post?.rating === 'safe' && publicPreview(post, 'small')
      if (url) choices.value.push({ item, url })
    }
    offset.value += batch.length
  })
}

function index(item: AlbumItem) {
  return selected.value.findIndex(other => albumItemKey(other) === albumItemKey(item))
}
function toggle(item: AlbumItem) {
  failedPicture.value = undefined
  error.value = ''
  const at = index(item)
  if (at >= 0) selected.value.splice(at, 1)
  else if (selected.value.length < 3) selected.value.push(item)
}
function choose() {
  failedPicture.value = undefined
  draft.value = undefined
  picking.value = true
  if (!offset.value) void more()
}
function render() {
  return run('Checking pictures and making your preview…', async () => {
    const items = selected.value.map(({ board, postId }) => ({ board, postId }))
    draft.value = await tanakaRequest<Card>(path, 'POST', { items, token: props.token }, auth.csrfToken)
    picking.value = false
  })
}
function save(next?: Card) {
  return run('Saving…', async () => {
    await tanakaRequest(path, next ? 'PUT' : 'DELETE', next ? { key: next.key } : { token: props.token }, auth.csrfToken)
    live.value = next
    draft.value = undefined
    selected.value = []
  })
}
</script>

<template>
  <section ref="panel" class="link-preview" aria-label="Link preview" :aria-busy="!!busy">
    <template v-if="picking">
      <p>Pick one General picture for a cover or up to three for a collage.</p>
      <div v-if="choices.length" class="choices">
        <button v-for="{ item, url } in choices" :key="albumItemKey(item)" type="button"
          :aria-label="item.board + ' #' + item.postId" :aria-pressed="index(item) >= 0"
          :aria-invalid="failedPicture === index(item) + 1 || undefined"
          :disabled="!!busy || (selected.length === 3 && index(item) < 0)" @click="toggle(item)">
          <img :src="url" alt="" referrerpolicy="no-referrer">
          <b v-if="index(item) >= 0">{{ index(item) + 1 }}</b>
        </button>
      </div>
      <p v-else-if="!busy && !error">No eligible pictures here. Only public General JPEGs and PNGs can be used.</p>
      <div class="actions">
        <button type="button" class="button button-m button-primary" :disabled="!!busy || !selected.length" @click="render">Make preview</button>
        <button v-if="offset < candidates.length" type="button" class="button button-m" :disabled="!!busy" @click="more">More</button>
        <button type="button" class="button button-m button-quiet" :disabled="!!busy" @click="picking = false; error = ''">Cancel</button>
      </div>
    </template>
    <template v-else-if="loaded">
      <figure>
        <img :src="card ? 'data:image/jpeg;base64,' + card.image : '/tanaka-gallery.png'" alt="">
        <figcaption>
          <strong>{{ card?.title || (invite ? 'Album invitation on Tanaka' : 'Shared album on Tanaka') }}</strong>
          {{ invite ? 'Review the invitation and decide whether to join this album.' : 'Open Tanaka to browse the pictures in this album.' }}
        </figcaption>
      </figure>
      <p v-if="draft">Publish this title and these pictures for this link? Chat apps may keep a copy even after you revoke it.</p>
      <p v-else-if="live" role="status">Published for this link. The preview stays the same when you add posts.</p>
      <div class="actions">
        <button v-if="draft" type="button" class="button button-m button-primary" :disabled="!!busy" @click="save(draft)">Publish</button>
        <button type="button" class="button button-m" :disabled="!!busy" @click="choose">{{ draft ? 'Edit' : card ? 'Change pictures' : 'Choose pictures' }}</button>
        <button v-if="draft" type="button" class="button button-m button-quiet" :disabled="!!busy" @click="draft = undefined; error = ''">Cancel</button>
        <button v-else-if="live" type="button" class="button button-m button-quiet" :disabled="!!busy" @click="save()">Use default</button>
      </div>
    </template>
    <p v-if="busy" role="status">{{ busy }}</p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <button v-if="!loaded && error" type="button" class="button button-m" @click="load">Retry</button>
  </section>
</template>

<style scoped>
.link-preview { display: grid; min-width: 0; gap: var(--space-3); padding-block: var(--space-2); font-size: var(--type-meta); }
p, figure { margin: 0; }
figure { overflow: hidden; border-radius: var(--radius-m); background: hsl(var(--surface-sunken)); }
figcaption { display: grid; gap: var(--space-1); padding: var(--space-3); color: hsl(var(--text-muted)); overflow-wrap: anywhere; }
strong { font-size: var(--type-body); color: hsl(var(--neutral-light)); }
img { display: block; width: 100%; aspect-ratio: 1200 / 630; object-fit: cover; }
.actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.choices { display: grid; grid-template-columns: repeat(auto-fill, minmax(4rem, 1fr)); gap: var(--space-2); max-height: 32svh; overflow-y: auto; padding: var(--space-1); }
.choices button { position: relative; border: 0; border-radius: var(--radius-s); padding: 0; background: none; cursor: default; }
.choices img { aspect-ratio: 1; border-radius: inherit; }
.choices button[aria-pressed=true] { outline: 2px solid hsl(var(--primary-light)); }
.choices button[aria-invalid=true] { outline: 3px dashed hsl(var(--danger)); }
.choices button[aria-invalid=true] b { color: hsl(var(--danger)); }
.notice-error { overflow-wrap: anywhere; }
.choices button:disabled { opacity: 0.55; }
.choices b { position: absolute; right: var(--space-1); bottom: var(--space-1); display: grid; place-items: center; width: var(--size-s); aspect-ratio: 1; border-radius: 50%; background: hsl(var(--surface)); color: hsl(var(--neutral-light)); }
</style>
