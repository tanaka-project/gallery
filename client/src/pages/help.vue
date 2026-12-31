<route>
name: help
meta:
  title: Help
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { reduceMotion } from '@/modules/interfaceSettings'
import { settingsLink } from '@/modules/settingsNavigation'
import { revealBlurred } from '@/modules/preferences'
import { runShortcut } from '@/modules/shortcuts'
import { startTour, tours } from '@/modules/tours'
import { useAuthStore } from '@/stores/auth'
import HelpKey from '@/components/help/helpKey.vue'
import HelpSearchVisual from '@/components/help/helpSearchVisual.vue'
import HelpGesturesVisual from '@/components/help/helpGesturesVisual.vue'
import HelpVaultVisual from '@/components/help/helpVaultVisual.vue'
import HelpBlurPlayground from '@/components/help/helpBlurPlayground.vue'

interface HelpSection {
  hash: string
  label: string
  icon: string
}

const sections: HelpSection[] = [
  { hash: '#start', label: 'Overview & tours', icon: 'page-help' },
  { hash: '#search', label: 'Search & tags', icon: 'mode-search' },
  { hash: '#controls', label: 'Controls', icon: 'preferences-controls' },
  { hash: '#boards', label: 'Boards & Vault', icon: 'preferences-boards' },
  { hash: '#library', label: 'Albums & history', icon: 'page-albums' },
  { hash: '#app', label: 'Offline & more', icon: 'preferences-data' }
]

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const compact = useMediaQuery('(max-width: 1024px)')

const selected = computed(() => sections.find((item) => item.hash === route.hash))
const current = computed(() => selected.value ?? sections[0])
const controlTab = ref<'touch' | 'desktop'>(compact.value ? 'touch' : 'desktop')

watch(compact, (isCompact) => {
  controlTab.value = isCompact ? 'touch' : 'desktop'
})

watch(() => [selected.value?.hash, current.value.hash], () => {
  if (window.scrollY > 0) {
    window.scrollTo({ top: 0, behavior: reduceMotion() ? 'instant' : 'smooth' })
  }
})
</script>

<template>
  <div class="help-shell">
    <article class="page page-wide help-page">
      <header class="page-header">
        <BackButton v-if="compact && selected" :to="{ name: 'help', hash: '' }" label="Help" />
        <h1 class="page-title grad-type">{{ compact && selected ? selected.label : 'Tanaka’s Field Guide' }}</h1>
        <p v-if="!compact || !selected" class="page-subtitle">
          Tanaka forgot everything once, so Tanaka wrote the good parts down. Skip whatever you already know.
        </p>
      </header>

      <nav v-if="!compact || !selected" v-thumb:sun-start="'[aria-current]'" class="help-nav" aria-label="Help sections"
        data-spotlight>
        <RouterLink v-for="item in sections" :key="item.hash" class="nav-link" active-class="" exact-active-class=""
          :to="{ name: 'help', hash: item.hash }" :aria-current="!compact && current === item ? 'location' : undefined">
          <Icon :name="item.icon" thickness="1.6" />
          {{ item.label }}
        </RouterLink>
      </nav>

      <div v-if="!compact || selected" class="help-content">
        <!-- 1. Overview & tours -->
        <section v-if="current.hash === '#start'" class="help-section" aria-labelledby="help-start-title">
          <h2 id="help-start-title" class="section-title">Overview &amp; tours</h2>

          <div class="help-block">
            <h3>Take a quick tour</h3>
            <p>
              Prefer clicking around to reading? Pick a short walkthrough below. Guided tours
              react as you use the real interface, and you can back out with
              <HelpKey id="close" /> or Close.
            </p>
            <div class="tour-grid">
              <article v-for="tour in tours" :key="tour.id" class="tour-card card">
                <div class="tour-head">
                  <span class="tour-icon" aria-hidden="true">
                    <Icon :name="tour.icon" thickness="1.6" />
                  </span>
                  <span class="tour-meta">
                    {{ tour.steps.length }} steps<template v-if="tour.needsAccount && !auth.user"> · Account</template>
                  </span>
                </div>
                <h4>{{ tour.title }}</h4>
                <p>{{ tour.summary }}</p>
                <div class="tour-foot">
                  <button type="button" class="button button-tour button-m" @click="startTour(tour.id, router)">
                    Start tour
                  </button>
                </div>
              </article>
            </div>
          </div>

          <div v-if="!compact" class="help-block">
            <h3>Three shortcuts worth remembering</h3>
            <div class="list" data-spotlight>
              <button type="button" class="list-row quick-row" @click="runShortcut('palette')">
                <span class="quick-text">
                  <strong>Command palette</strong>
                  <span>Jump anywhere or run any action without hunting through menus.</span>
                </span>
                <HelpKey id="palette" />
              </button>

              <button type="button" class="list-row quick-row" @click="runShortcut('sheet')">
                <span class="quick-text">
                  <strong>Shortcut sheet</strong>
                  <span>Lists every key that works on the page you’re looking at right now.</span>
                </span>
                <HelpKey id="sheet" />
              </button>

              <button type="button" class="list-row quick-row" :aria-pressed="revealBlurred"
                @click="revealBlurred = !revealBlurred">
                <span class="quick-text">
                  <strong>Quick unblur</strong>
                  <span>Peek at blurred ratings, then press it again when someone teleports behind you.</span>
                </span>
                <HelpKey id="reveal" />
              </button>
            </div>
          </div>

          <div v-else class="help-block">
            <h3>Three gestures worth remembering</h3>
            <div class="card help-list">
              <p><strong>Pinch the grid</strong> to resize thumbnails, or pinch <strong>vertically</strong> to toggle
                square
                tiles.</p>
              <p><strong>Long press a thumbnail</strong> to peek, reveal a blurred post, or open its menu.</p>
              <p><strong>Pull down on a post</strong> to close it and land right back in the gallery.</p>
            </div>
            <p class="help-link-row">
              <RouterLink :to="{ name: 'help', hash: '#controls' }">See all gestures and shortcuts</RouterLink>
            </p>
          </div>
        </section>

        <!-- 2. Search & discovery -->
        <section v-else-if="current.hash === '#search'" class="help-section" aria-labelledby="help-search-title">
          <h2 id="help-search-title" class="section-title">Search &amp; tags</h2>

          <div class="help-block">
            <h3>Type like a human</h3>
            <p>
              Type tags with spaces, like <code>blue hair</code> instead of <code>blue_hair</code>.
              Add each tag with
              <kbd key="Enter">Enter</kbd>.
              Tanaka puts the underscores back for you. Start a tag with a minus sign (<code>-animated</code>) or press
              <kbd>Shift</kbd>+<kbd>Enter</kbd> to exclude it, and click any chosen tag to edit it in place.
            </p>
            <HelpSearchVisual kind="anatomy" />
          </div>

          <div class="help-block">
            <h3>Search by image</h3>
            <p>
              Found a mystery screenshot? Drop it right onto Tanaka — matches appear in the gallery just like any other
              search, with similarity badges on each post.
            </p>
            <div class="card help-list">
              <p>
                <strong>Four ways to start:</strong> paste an image or direct image URL anywhere on the page, drag a
                file or an image from another tab, paste an image URL straight into the search field, or click the image
                button inside it.
              </p>
              <p>
                <strong>Exact hash first:</strong> Tanaka always checks MD5 hashes across your enabled boards first —
                it’s instant, free, and works even without signing in.
              </p>
              <p>
                <strong>Visual search (IQDB &amp; SauceNAO):</strong> On Danbooru2 boards with a connected account
                (key permission <code>iqdb_queries:create</code>), Tanaka runs visual IQDB search directly from your
                browser. Add your own SauceNAO API key (encrypted in your Vault) to search SauceNAO too and list
                external sources like Pixiv in the sidebar.
              </p>
              <p>
                <strong>Switch boards or jump straight in:</strong> Changing the board scope re-runs the same image on
                that board. Turn on <strong>Open clear match automatically</strong> if you want unmistakable single hits
                to open straight in the viewer.
              </p>
            </div>
            <p class="help-link-row">
              Choose engines, add a SauceNAO key, or toggle auto-open in
              <RouterLink :to="settingsLink('content')">Preferences → Search &amp; filters</RouterLink>.
            </p>
          </div>

          <div class="help-block">
            <h3>Criteria, sorting &amp; board differences</h3>
            <p>
              Filters like width, height, shape, score, file type and age live in their own panel apart from tags,
              and Tanaka translates them into each board’s own syntax.
            </p>
            <div class="notice">
              <p>
                <strong>Missing a filter?</strong> Moebooru boards (such as Konachan and yande.re) don’t support
                file type, post age, or sorting by favorites, so Tanaka hides those there and in <em>All boards</em>
                instead of pretending they work.
              </p>
            </div>
          </div>

          <div class="help-block">
            <h3>All boards vs. your own library</h3>
            <p>
              Switch the board picker to <strong>All boards</strong> to search every enabled board at once. Tanaka will
              even
              tidy up dupes for you.
              When you’re inside <strong>Favorites</strong> or an <strong>Album</strong>, the search bar searches your
              saved
              posts
              instead, including filtering by which board they came from.
            </p>
          </div>

          <div class="help-block">
            <h3>Pins, tag tools &amp; jumping back to newest</h3>
            <div class="card help-list">
              <p>
                <strong>Pin a search:</strong> Found a tag combo you check every week? Pin it with
                <HelpKey id="grid-pin" />
                and it appears on Home and in your quick keys (
                <HelpKey id="grid-pin-run" /> in the grid, or
                <HelpKey id="go-pin" /> from anywhere).
              </p>
              <p>
                <strong>Wiki &amp; artist pages:</strong> Tap a tag’s wiki or info button to see what it means without
                leaving
                the post.
                Artist tags open a card with their links and wiki entry.
              </p>
              <p>
                <strong>Back to newest:</strong> Already scrolled deep into Posts? Click <strong>Posts</strong> in the
                navigation again
                to drop your saved page position and jump straight back to the newest results.
              </p>
            </div>
            <HelpSearchVisual kind="tag-tools" />
          </div>
        </section>

        <!-- 3. Controls & gestures -->
        <section v-else-if="current.hash === '#controls'" class="help-section" aria-labelledby="help-controls-title">
          <h2 id="help-controls-title" class="section-title">Controls</h2>

          <div v-thumb="'[aria-selected=true]'" class="segmented" role="tablist" aria-label="Control type">
            <button type="button" role="tab" :aria-selected="controlTab === 'touch'" @click="controlTab = 'touch'">
              Touch
            </button>
            <button type="button" role="tab" :aria-selected="controlTab === 'desktop'" @click="controlTab = 'desktop'">
              Mouse &amp; keyboard
            </button>
          </div>

          <template v-if="controlTab === 'touch'">
            <HelpGesturesVisual kind="touch" />
            <p class="help-link-row">
              Tune hold duration, double-tap action, and gestures in
              <RouterLink :to="settingsLink('controls', 'touch')">Preferences → Controls</RouterLink>.
            </p>
          </template>

          <template v-else>
            <div class="help-block">
              <h3>Mouse &amp; trackpad</h3>
              <div class="card help-list">
                <p>
                  <strong>Trackpad pinch:</strong> Pinch in the gallery to resize thumbnails.
                  Hold <code>Shift</code> while pinching to switch between original aspect ratios and square tiles.
                </p>
                <p>
                  <strong>Hover peek:</strong> Rest your pointer on a thumbnail to preview details and tags,
                  or to peek through a blurred rating. Adjust the delay (or turn it off) in
                  <RouterLink :to="settingsLink('controls', 'mouse')">Controls</RouterLink>.
                </p>
                <p>
                  <strong>Click &amp; wheel on a post:</strong> Clicking cycles zoom levels. The mouse wheel zooms
                  when the info column sits beside the image and scrolls when it’s below; holding <code>Ctrl</code> /
                  <code>⌘</code> + wheel always zooms.
                </p>
              </div>
              <HelpGesturesVisual kind="viewer" />
            </div>

            <div class="help-block">
              <h3>Keyboard power moves</h3>
              <div class="card shortcut-list">
                <div class="shortcut-row">
                  <span class="shortcut-keys">
                    <HelpKey id="grid-favorite" /> /
                    <HelpKey id="grid-unfavorite" />
                  </span>
                  <span><strong>Favorite from the grid:</strong> point at a thumbnail (or focus it with arrow keys) and
                    favorite without opening it.</span>
                </div>
                <div class="shortcut-row">
                  <span class="shortcut-keys">
                    <HelpKey id="go-gallery" />
                  </span>
                  <span><strong>Go to anywhere:</strong> press the go-to sequence to jump between Gallery, Pools,
                    Recents, Favorites, Albums and Preferences.</span>
                </div>
                <div class="shortcut-row">
                  <span class="shortcut-keys">
                    <HelpKey id="post-album-index" /> /
                    <HelpKey id="post-album" />
                  </span>
                  <span><strong>One-key album filing:</strong> inside a post, press a number to add it straight to one
                    of your first nine albums, or open the picker.</span>
                </div>
                <div class="shortcut-row">
                  <span class="shortcut-keys">
                    <HelpKey id="post-notes" /> /
                    <HelpKey id="post-find-notes" />
                  </span>
                  <span><strong>Notes &amp; translations:</strong> show notes, open the first note, or hide them;
                    search inside note text with the second shortcut.</span>
                </div>
                <div class="shortcut-row">
                  <span class="shortcut-keys">
                    <HelpKey id="post-original" /> /
                    <HelpKey id="post-copy" />
                  </span>
                  <span><strong>Original file &amp; copy:</strong> switch between sample and full original, or copy the
                    image directly to your clipboard.</span>
                </div>
              </div>
              <p class="help-link-row">
                Remap any shortcut or disable single-letter keys in
                <RouterLink :to="settingsLink('controls', 'keyboard')">Preferences → Controls</RouterLink>.
              </p>
            </div>
          </template>
        </section>

        <!-- 4. Boards & Vault -->
        <section v-else-if="current.hash === '#boards'" class="help-section" aria-labelledby="help-boards-title">
          <h2 id="help-boards-title" class="section-title">Boards &amp; Vault</h2>

          <div class="help-block">
            <h3>Guest browsing vs. signed-in boards</h3>
            <p>
              You don’t need a Tanaka account to browse public boards like Danbooru or Safebooru; your browser talks
              to them directly.
            </p>
            <div class="notice">
              <p>
                <strong>Why some boards ask you to sign in:</strong> Boards such as Konachan and yande.re block direct
                cross-site browser requests. Signing in to Tanaka lets Tanaka’s server relay those requests for you.
              </p>
            </div>
          </div>

          <div class="help-block">
            <h3>Adding custom boards &amp; board accounts</h3>
            <div class="card help-list">
              <p>
                <strong>Any Danbooru2 or Moebooru site:</strong> Open
                <RouterLink :to="settingsLink('boards')">Board connections</RouterLink>, paste the board’s address,
                and Tanaka detects its software automatically.
              </p>
              <p>
                <strong>Two-way favorites:</strong> Connect your board username and API key (or password on Moebooru)
                to see everything your board account can see and keep favorites synced in both directions.
              </p>
            </div>
          </div>

          <div class="help-block">
            <h3>How the Treasure Box (Vault) works</h3>
            <p>
              Your browser encrypts your board credentials before sending them to Tanaka. The server only stores the
              locked box. Not even Tanaka can read what’s inside.
            </p>
            <HelpVaultVisual />
            <div class="notice notice-error">
              <p>
                <strong>Save a recovery code.</strong> An email recovery link gets you back into your Tanaka account,
                but it cannot unlock your vault. Save a recovery code in
                <RouterLink :to="settingsLink('account')">Account &amp; security</RouterLink>
                so you don’t have to reconnect your boards if you lose a device or password.
              </p>
            </div>
            <p>
              <strong>Passkeys &amp; minimal accounts:</strong> You can sign in with a passkey alone, with no password or
              email address needed. Add an email only if you want sign-in alerts and email recovery.
            </p>
          </div>
        </section>

        <!-- 5. Albums, pools & history -->
        <section v-else-if="current.hash === '#library'" class="help-section" aria-labelledby="help-library-title">
          <h2 id="help-library-title" class="section-title">Albums &amp; history</h2>

          <div class="help-block">
            <h3>Pools vs. Albums</h3>
            <div class="compare-grid">
              <article class="card compare-card">
                <div class="compare-head">
                  <Icon name="page-pools" thickness="1.6" />
                  <h4>Pools</h4>
                </div>
                <p>
                  Series maintained on a single board (comics, artbooks, and numbered sets). Read them in order right
                  inside Tanaka.
                </p>
              </article>

              <article class="card compare-card">
                <div class="compare-head">
                  <Icon name="page-albums" thickness="1.6" />
                  <h4>Albums</h4>
                </div>
                <p>
                  Your own collections across <em>any</em> boards. Mix Danbooru, Konachan, yande.re, and custom boards
                  in one place.
                </p>
              </article>
            </div>
          </div>

          <div class="help-block">
            <h3>Sharing &amp; collaborative albums</h3>
            <div class="card help-list">
              <p>
                <strong>Public links:</strong> Share any album by link. Anyone with the link can browse its posts,
                even without a Tanaka account.
              </p>
              <p>
                <strong>Link previews:</strong> If you publish a preview card for chat apps, apps like Discord can keep
                a cached copy of the title and preview thumbnails even after you revoke the link.
              </p>
              <p>
                <strong>Inviting others:</strong> Invite friends to add posts to an album. Enable pending review if you
                want to approve new additions before they appear.
              </p>
            </div>
          </div>

          <div class="help-block">
            <h3>Recents (History timeline)</h3>
            <p>
              Recents remembers posts you viewed along with the search or album you came from, synced across your
              devices.
              Open the appearance menu in Recents to switch between <strong>Side by side</strong> and <strong>Full
                width</strong>
              timeline layouts or adjust row height.
            </p>
            <p class="help-link-row">
              Pause saving views or searches anytime in
              <RouterLink :to="settingsLink('privacy')">Preferences → Privacy</RouterLink>
              (turning recording off leaves existing history in place).
            </p>
          </div>
        </section>

        <!-- 6. App, offline & more -->
        <section v-else class="help-section" aria-labelledby="help-app-title">
          <h2 id="help-app-title" class="section-title">Offline &amp; more</h2>

          <div class="help-block">
            <h3>Blurring ratings in public</h3>
            <p>
              Pick which ratings stay blurred in the grid from the gallery appearance menu or
              <RouterLink :to="settingsLink('content')">Search &amp; filters</RouterLink>.
              Press
              <HelpKey id="reveal" /> to reveal everything for a moment, or hover / long-press a single post to peek.
              Tanaka will not look either.
            </p>
            <HelpBlurPlayground />
          </div>

          <div class="help-block">
            <h3>Install Tanaka &amp; offline mode</h3>
            <div class="card help-list">
              <p>
                <strong>Install to home screen:</strong> On iPhone or iPad, open Safari’s Share menu and choose
                <em>Add to Home Screen</em>. On Android or desktop, use your browser’s Install button.
              </p>
              <p>
                <strong>Offline library &amp; outbox:</strong> Your saved library metadata stays available offline, and
                changes you make (like favorites) queue up until you’re back online.
              </p>
              <p>
                <strong>Offline images:</strong> Choose in
                <RouterLink :to="settingsLink('offline')">Data &amp; storage</RouterLink>
                whether to keep <em>Recent images</em> or also automatically download your <em>Favorites</em>
                (including full-size originals) up to a storage limit.
              </p>
            </div>
          </div>

          <div class="help-block">
            <h3>Webhooks &amp; data export</h3>
            <div class="card help-list">
              <p>
                <strong>Webhooks:</strong> Send new favorites or album updates automatically to Discord or your own JSON
                endpoint. Set up personal or per-album webhooks in
                <RouterLink :to="settingsLink('webhooks')">Preferences → Webhooks</RouterLink>.
              </p>
              <p>
                <strong>Take your data with you:</strong> Export your entire Tanaka library as JSON anytime in
                <RouterLink :to="settingsLink('account')">Account &amp; security</RouterLink>.
              </p>
            </div>
          </div>

          <p class="help-signoff">
            Still stuck, or found a weird quirk? Tell Tanaka on the
            <RouterLink :to="{ name: 'about' }">About</RouterLink> page.
            (And yes, some buttons and favorites do extra things if you’re lucky in gacha games.)
          </p>
        </section>
      </div>
    </article>
    <SnowStreetFooter />
  </div>
</template>

<style scoped>
.help-shell {
  display: grid;
  grid-template-rows: 1fr auto;
  min-height: calc(100svh - var(--header-bottom) - var(--safe-bottom));
}

.help-page {
  display: grid;
  grid-template-columns: 16rem minmax(0, 1fr);
  column-gap: var(--space-6);
  align-items: start;
  align-content: start;
}

.page-header {
  grid-column: 1 / -1;
}

.help-nav {
  display: grid;
  gap: var(--space-1);
  position: sticky;
  top: calc(var(--header-bottom) + 1rem);
}

.nav-link {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding-inline: 1.6rem 0.8rem;
  min-height: var(--size-l);
  font-weight: 700;
  border-radius: 999px;
}

.nav-link :deep(svg) {
  width: 1.4rem;
  height: 1.4rem;
  flex: none;
}

.help-content {
  max-width: 48rem;
}

.help-content .notice {
  text-align: start;
  line-height: 1.55;
}

.help-content .notice p {
  margin: 0;
}

.help-section {
  display: grid;
  gap: var(--space-5);
}

.help-block {
  display: grid;
  gap: var(--space-3);
}

.help-block h3 {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
}

.help-block>p {
  margin: 0;
  line-height: 1.6;
}

.help-list {
  display: grid;
  gap: var(--space-3);
}

.help-list p {
  margin: 0;
  line-height: 1.55;
  color: hsl(var(--text-muted));
}

.help-list strong {
  color: hsl(var(--neutral-light));
  font-weight: 700;
}

.help-link-row {
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}

.tour-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: var(--space-3);
}

.tour-card {
  display: grid;
  grid-template-rows: auto auto 1fr auto;
  gap: var(--space-2);
}

.tour-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.tour-icon {
  color: hsl(var(--aer));
}

.tour-icon :deep(svg) {
  width: 1.4rem;
  height: 1.4rem;
}

.tour-meta {
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

.tour-card h4 {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
}

.tour-card p {
  margin: 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  line-height: 1.5;
}

.tour-foot {
  margin-top: var(--space-2);
}

.button-tour {
  --fill: linear-gradient(to bottom, hsl(var(--aer)), hsl(var(--aqua)));
  --ink: hsl(var(--compl-background));
  background: var(--fill);
  color: var(--ink);
  box-shadow:
    inset 0 1px 0 hsl(0deg 0% 100% / 38%),
    inset 0 -1px 0 hsl(173deg 45% 24% / 30%),
    0 0.4rem 1rem -0.35rem hsl(var(--aqua) / 65%);
}

.quick-row {
  width: 100%;
  justify-content: space-between;
  padding: var(--space-3) var(--inset-l);
  text-align: start;
  border: 0;
  color: inherit;
}

.quick-text {
  display: grid;
  gap: 0;
}

.quick-text strong {
  font-size: var(--type-control-l);
  font-weight: 700;
}

.quick-text span {
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}

.shortcut-list {
  display: grid;
  gap: var(--space-3);
}

.shortcut-row {
  display: grid;
  grid-template-columns: 7.5rem minmax(0, 1fr);
  align-items: baseline;
  gap: var(--space-3);
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  line-height: 1.5;
}

.shortcut-row strong {
  color: hsl(var(--neutral-light));
  font-weight: 700;
}

.shortcut-keys {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
}

.compare-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--space-3);
}

.compare-card {
  display: grid;
  align-content: start;
  gap: var(--space-2);
}

.compare-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: hsl(var(--primary-light));
}

.compare-head :deep(svg) {
  width: 1.4rem;
  height: 1.4rem;
}

.compare-head h4 {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
  color: hsl(var(--neutral-light));
}

.compare-card p {
  margin: 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  line-height: 1.5;
}

.help-signoff {
  margin: 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  line-height: 1.6;
}

@media (width > 1024px) {
  .help-section>.section-title {
    position: absolute;
    clip-path: inset(50%);
    margin: 0;
  }
}

@media (max-width: 1024px) {
  .help-shell {
    min-height: calc(100svh - var(--safe-top) - var(--safe-bottom));
  }

  .help-section>.section-title {
    display: none;
  }

  .help-page {
    grid-template-columns: minmax(0, 1fr);
  }

  .help-nav {
    position: relative;
    top: 0;
  }

  .nav-link {
    min-height: 3.25rem;
    font-size: var(--type-heading);
  }
}

@media (max-width: 560px) {
  .shortcut-row {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-1);
  }
}
</style>
