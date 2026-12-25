<route>
name: about
meta:
  title: About Tanaka
  requiresAuth: false
</route>

<script setup lang="ts">
import { settingsLink } from '@/modules/settingsNavigation'
import { currentVersion } from 'virtual:changelog'

const repository = 'https://github.com/tanaka-project/gallery'
const projectFiles = repository + '/blob/neoslop'
const feedbackUrl = import.meta.env.VITE_FEEDBACK_URL?.trim() || repository + '/issues'
</script>

<template>
  <div class="about-shell">
    <article class="page">
      <header class="page-header">
        <div class="about-brand">
          <img class="about-logo" src="@/assets/logo.svg" alt="">
          <BetaBadge />
          <RouterLink class="about-version" :to="{ name: 'changelog' }">v{{ currentVersion }}</RouterLink>
        </div>
        <h1 class="page-title grad-type">Tanaka is Tanaka!</h1>
        <p class="page-subtitle">Tanaka knows this because it says so on her shirt.</p>
      </header>
      <p>Browse imageboards, save favorites and bring pictures from different boards together in one album. The pictures
        belong to their artists. Tanaka just helps you find them again.</p>

      <h2 class="section-title">Help Tanaka improve</h2>
      <p>
        <a :href="feedbackUrl">Report a bug or suggest an idea</a>.
        For bugs, include the board, browser, device and steps to reproduce the problem.
        Leave out passwords, API keys and private links.
      </p>
      <p>
        <strong>Found a security problem? </strong>
        <a :href="repository + '/security/advisories/new'">Report it privately on GitHub</a>.
        Please keep the details out of public issues.
        See the <a :href="projectFiles + '/SECURITY.md'">security policy</a> for what to include.
      </p>
      <p>
        Want to add a board or fix a bug?
        Read the <a :href="projectFiles + '/CONTRIBUTING.md'">contributing guide</a>
        and explore <a :href="repository">Tanaka’s source on GitHub</a>.
        Tanaka uses the <a :href="projectFiles + '/LICENSE'">GNU AGPL v3.0</a> license.
      </p>

      <h2 class="section-title">Privacy &amp; security</h2>
      <p>
        <strong>Your account.</strong> Tanaka stores your name, optional email and avatar, sign-in records
        and device sessions, including IP addresses and browser details. Your library includes boards,
        connected usernames and IDs, favorites, post tags, albums, memberships and pinned searches.
      </p>
      <p>
        <strong>Recents.</strong> Viewed posts can include the search or album you came from.
        Choose whether to save views and searches in <RouterLink :to="settingsLink('privacy')">Privacy</RouterLink>.
        Turning recording off leaves existing history in place.
      </p>
      <p>
        <strong>Board keys.</strong> Your browser encrypts board credentials before saving them in Tanaka’s vault.
        When Tanaka makes a signed request for you, its server receives the unlocked credential for that request.
        The <a :href="projectFiles + '/docs/security-model.md'">security model</a> explains how this works.
      </p>
      <p>
        <strong>Pictures.</strong> Your browser loads media from boards and their image hosts, which can see your
        IP address. Tanaka can relay board requests and stores a copy of your cropped avatar.
      </p>
      <p>
        <strong>On this device.</strong> Tanaka keeps preferences, offline library data and pending changes.
        Manage cached images in <RouterLink :to="settingsLink('offline')">Data &amp; storage</RouterLink>.
      </p>
      <p>
        <strong>Sharing.</strong> Album members can see your name, avatar and contributions.
        Anyone with a public album link can see its contents.
        Tanaka stores link previews you create. If you publish one, chat apps can keep a copy of the title and pictures after you revoke the link.
        Webhooks can send activity to destinations configured by you or an album owner.
      </p>
      <p>
        <strong>Your data.</strong> You can <RouterLink :to="settingsLink('account')">export or delete your account
        </RouterLink>
        in Account &amp; security. Deletion can’t recall messages already sent, clear every device’s cache or revoke keys
        at a board.
      </p>

      <h2 class="section-title">About the slop</h2>
      <p>
        Tanaka began as a hobby project before AI took over her world, then spent a long time buried in the snow — hungry,
        but thankfully indestructible. Reviving and finishing her only happened with heavy help from
        coding agents. The design, features, hand-crafted icons and easter eggs are still human work,
        not a one-shot prompt, but agent-written code has its own quirks and blind spots.
        Tanaka doesn’t hide that. The <a :href="repository">source is open</a> so anyone can read it,
        audit it, or help make it better.
      </p>
    </article>
    <SnowStreetFooter />
  </div>
</template>

<style scoped>
.about-shell {
  display: grid;
  grid-template-rows: 1fr auto;
  min-height: calc(100svh - var(--header-bottom) - var(--safe-bottom));
}

.about-shell > .page {
  align-self: start;
}

@media (max-width: 1024px) {
  .about-shell {
    min-height: calc(100svh - var(--safe-top) - var(--safe-bottom));
  }
}

.about-brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-block-end: var(--space-2);
}

.about-logo {
  width: 3rem;
  height: 3rem;
}

.about-version {
  font-size: var(--type-meta);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

article>p {
  line-height: 1.6;
}
</style>
