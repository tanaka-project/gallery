<route>
name: album-invite
meta:
  title: Album invite
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { openSignIn } from '@/modules/signInPrompt'
import { tanakaRequest } from '@/modules/tanakaApi'
import { refreshAccountMirror } from '@/modules/accountMirror'
import { albumInvitesApi, isPolicyRestricted, policySummary, type AlbumInvitePreview } from '@/modules/albums'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const token = computed(() => String(route.params.token ?? ''))
const preview = ref<AlbumInvitePreview>()
const loading = ref(true)
const joining = ref(false)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  preview.value = undefined
  try {
    preview.value = await tanakaRequest<AlbumInvitePreview>(
      `${albumInvitesApi}/${encodeURIComponent(token.value)}`
    )
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'This invite link is no longer valid.'
  } finally {
    loading.value = false
  }
}

watch([token, () => auth.user?.id], () => { void load() }, { immediate: true })

const summary = computed(() => {
  const data = preview.value
  if (!data) return ''
  const posts = `${data.itemCount} ${data.itemCount === 1 ? 'post' : 'posts'}`
  if (data.memberCount > 0) {
    return `${posts} · ${data.memberCount + 1} members`
  }
  return posts
})

async function join() {
  if (!auth.isLoggedIn) {
    openSignIn(route.fullPath)
    return
  }
  joining.value = true
  error.value = ''
  try {
    const result = await tanakaRequest<{ albumId: number; joined: boolean }>(
      `${albumInvitesApi}/${encodeURIComponent(token.value)}/join`,
      'POST',
      undefined,
      auth.csrfToken
    )
    if (auth.user) void refreshAccountMirror(auth.user.id).catch(() => {})
    await router.push({ name: 'album', params: { id: result.albumId } })
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not join this album.'
  } finally {
    joining.value = false
  }
}
</script>

<template>
  <AccountCard :title="preview ? preview.albumTitle : 'Album invite'">
    <p v-if="loading" class="loading-state" role="status"><Loader /> Checking invite…</p>
    <template v-else-if="error && !preview">
      <p class="notice notice-error" role="alert">{{ error }}</p>
      <RouterLink class="button button-block" :to="{ name: auth.isLoggedIn ? 'albums' : 'posts' }">
        {{ auth.isLoggedIn ? 'Open albums' : 'Browse posts' }}
      </RouterLink>
    </template>
    <div v-else-if="preview" class="stack">
      <div class="invite-owner">
        <span class="invite-avatar"><Avatar :src="preview.ownerAvatar ?? null" :name="preview.ownerName" /></span>
        <p class="invite-meta">
          Invited by <strong>{{ preview.ownerName }}</strong> · {{ summary }}
        </p>
      </div>
      <p v-if="isPolicyRestricted(preview.ratings)" class="invite-meta">
        {{ policySummary(preview.ratings) }}
      </p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <template v-if="preview.isOwner || preview.alreadyMember">
        <p class="invite-note">
          {{ preview.isOwner ? 'This is your own album.' : 'You’re already a member of this album.' }}
        </p>
        <RouterLink class="button button-primary button-block" :to="{ name: 'album', params: { id: preview.albumId } }">
          Open album
        </RouterLink>
      </template>
      <template v-else-if="auth.isLoggedIn">
        <p class="invite-note">
          You’ll be able to add posts and remove your own. Other members will see your display name ({{ auth.user?.name }}).
        </p>
        <button type="button" class="button button-primary button-block" :disabled="joining" @click="join">
          {{ joining ? 'Joining…' : 'Join album' }}
        </button>
      </template>
      <template v-else>
        <p class="invite-note">Sign in to join and add posts to this album.</p>
        <button type="button" class="button button-primary button-block" @click="join">
          Sign in to join
        </button>
      </template>
    </div>
  </AccountCard>
</template>

<style scoped>
.invite-meta {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}

.invite-meta strong {
  color: hsl(var(--neutral-light));
}

.invite-note {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
}
.invite-owner {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.invite-avatar {
  width: 1.75rem;
  height: 1.75rem;
  flex: none;
}

</style>
