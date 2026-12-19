<route>
name: about
meta:
  title: About Tanaka
  requiresAuth: false
</route>

<script setup lang="ts">
import { settingsLink } from '@/modules/settingsNavigation'

const feedbackUrl = import.meta.env.VITE_FEEDBACK_URL?.trim()
</script>

<template>
  <article class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Tanaka is Tanaka!</h1>
      <p class="page-subtitle">Tanaka knows this because it says so on her shirt.</p>
    </header>
    <p>Tanaka is a gallery for browsing imageboards, collecting your favorite posts and keeping pictures from different boards together in one album.</p>
    <p>The pictures belong to their artists. Tanaka just helps you find them again.</p>
    <h2 class="section-title">Privacy &amp; security</h2>
    <p><strong>Your account.</strong> Tanaka stores your name, optional email and avatar, sign-in records and device sessions, including IP addresses and browser details. Your library includes boards, connected usernames and IDs, favorites, post tags, albums, memberships and pinned searches.</p>
    <p><strong>Recents.</strong> Viewed posts can include the search or album you came from. Choose whether to save views and searches in <RouterLink :to="settingsLink('privacy')">Privacy</RouterLink>. Turning recording off leaves existing history in place.</p>
    <p><strong>Board keys.</strong> Your browser encrypts board credentials before saving them in Tanaka’s vault. When a board requires Tanaka to make a signed request for you, the server receives the unlocked credential for that request.</p>
    <p><strong>Pictures.</strong> Your browser loads media from boards and their image hosts, which can see your IP address. Tanaka can relay board requests and stores a copy of your cropped avatar. This device keeps preferences, offline library data and pending changes. Manage cached images in <RouterLink :to="settingsLink('offline')">Data &amp; storage</RouterLink>.</p>
    <p><strong>Sharing.</strong> Album members can see your name, avatar and contributions. Anyone with a public album link can see its contents. Webhooks can send activity to destinations configured by you or an album owner.</p>
    <p>Sign in to <RouterLink :to="settingsLink('account')">export or delete your account</RouterLink>. Deletion can’t recall messages already sent, clear every device’s cache or revoke keys at a board.</p>
    <template v-if="feedbackUrl">
      <h2 class="section-title">Bugs &amp; ideas</h2>
      <p><a :href="feedbackUrl">Send feedback</a>. For bugs, include your browser and what happened. Leave out passwords, keys and private links.</p>
    </template>
  </article>
</template>

<style scoped>
article > p { line-height: 1.6; }
</style>
