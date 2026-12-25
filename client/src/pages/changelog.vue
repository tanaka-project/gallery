<route>
name: changelog
meta:
  title: Changelog
  requiresAuth: false
</route>

<script setup lang="ts">
import { currentVersion, releases } from 'virtual:changelog'

const repository = 'https://github.com/tanaka-project/gallery'
const dateFormatter = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

function formatDate(isoDate: string) {
  const parsed = new Date(`${isoDate}T00:00:00Z`)
  return Number.isNaN(parsed.getTime()) ? isoDate : dateFormatter.format(parsed)
}
</script>

<template>
  <div class="changelog-shell">
    <article class="page">
      <header class="page-header">
        <div class="changelog-brand">
          <RouterLink class="changelog-back" :to="{ name: 'about' }">About Tanaka</RouterLink>
          <span class="changelog-sep" aria-hidden="true">·</span>
          <span class="changelog-current">v{{ currentVersion }}</span>
          <BetaBadge />
        </div>
        <h1 class="page-title grad-type">Changelog</h1>
        <p class="changelog-meta">
          Also published on
          <a :href="repository + '/releases'" target="_blank" rel="noopener noreferrer">GitHub Releases</a>.
        </p>
      </header>

      <div class="release-list">
        <section
          v-for="release in releases"
          :id="'v' + release.version"
          :key="release.version"
          class="release"
          :aria-labelledby="'release-title-' + release.version"
        >
          <header class="release-header">
            <h2 :id="'release-title-' + release.version" class="release-version">
              <a :href="'#v' + release.version">v{{ release.version }}</a>
            </h2>
            <div class="release-meta">
              <time class="release-date" :datetime="release.date">{{ formatDate(release.date) }}</time>
              <span class="changelog-sep" aria-hidden="true">·</span>
              <a
                class="release-github"
                :href="`${repository}/releases/tag/v${release.version}`"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub
              </a>
            </div>
          </header>

          <blockquote v-if="release.note" class="release-note">
            <p>{{ release.note }}</p>
          </blockquote>

          <div class="release-sections">
            <div v-for="section in release.sections" :key="section.title" class="release-section">
              <h3 class="release-section-title">{{ section.title }}</h3>
              <ul class="release-items">
                <li v-for="(item, index) in section.items" :key="index">{{ item }}</li>
              </ul>
            </div>
          </div>
        </section>
      </div>
    </article>
    <SnowStreetFooter />
  </div>
</template>

<style scoped>
.changelog-shell {
  display: grid;
  grid-template-rows: 1fr auto;
  min-height: calc(100svh - var(--header-bottom) - var(--safe-bottom));
}

.changelog-shell > .page {
  align-self: start;
}

@media (max-width: 1024px) {
  .changelog-shell {
    min-height: calc(100svh - var(--safe-top) - var(--safe-bottom));
  }
}

.changelog-brand {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-block-end: var(--space-2);
  font-size: var(--type-meta);
  font-weight: 600;
}

.changelog-sep {
  color: hsl(var(--text-muted));
  user-select: none;
}

.changelog-current {
  color: hsl(var(--text-muted));
  font-variant-numeric: tabular-nums;
}

.changelog-meta {
  margin: var(--space-2) 0 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}

.release-list {
  display: grid;
  gap: var(--space-5);
  margin-block-start: var(--space-5);
}

.release {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-5);
  border-radius: var(--radius-m);
  background: var(--surface);
  scroll-margin-top: calc(var(--header-bottom) + var(--space-4));
}

.release-header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
}

.release-version {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.release-version > a {
  color: hsl(var(--neutral-light));
  text-decoration: none;
}

.release-version > a:is(:hover, :focus-visible) {
  color: hsl(var(--link));
  text-decoration: underline;
}

.release-meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
}

.release-date {
  font-variant-numeric: tabular-nums;
}

.release-note {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-s);
  border-inline-start: 3px solid hsl(var(--primary-light));
  background: var(--fill-track);
  color: hsl(var(--neutral-light));
  font-size: var(--type-body);
  line-height: 1.6;
}

.release-note > p {
  margin: 0;
}

.release-sections {
  display: grid;
  gap: var(--space-4);
}

.release-section {
  display: grid;
  gap: var(--space-2);
}

.release-section-title {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-heading);
  font-weight: 700;
  line-height: 1.3;
}

.release-items {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding-inline-start: 1.25rem;
  font-size: var(--type-body);
  line-height: 1.6;
}

.release-items > li {
  text-wrap: pretty;
}

@media (max-width: 640px) {
  .release {
    padding: var(--space-4);
  }
}
</style>
