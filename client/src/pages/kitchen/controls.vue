<route>
name: kitchencontrols
meta:
  title: Controls kitchen
</route>

<script setup lang="ts">
// Every control and form element in Tanaka as it is today, grouped by kind,
// so the unified design can be reviewed one variant at a time. Each specimen
// has an id (B1, I8...) for notes.
//
// Specimens are drawn three ways, and each says which:
// - core: the shared classes from base.css, exactly as the app uses them.
// - component: the real component.
// - replica: a control styled in its own component's scoped CSS. Scoped
//   styles cannot be borrowed, so its rules are copied below under .kr-*,
//   from the source on 2026-12-12. They drift if the source changes.
//
// Hover, press and focus cannot be forced from CSS. The state bar adds
// .kc-hover, .kc-press and .kc-focus to every control on the page; the
// unscoped block at the end mirrors the core rules for them, and each replica
// repeats its own state rules for them.
import { computed, provide, ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import KitchenSpec from '@/devtools/kitchenSpec.vue'
import KitchenTarget from '@/devtools/kitchenTarget.vue'
import { kitchenKey, type Backdrop, type ForcedState } from '@/devtools/kitchenState'
import { preferences } from '@/modules/interfaceSettings'
import type { SearchRating } from '@/modules/searchQuery'

import backIcon from '@/assets/gallery/back.svg'
import shareIcon from '@/assets/gallery/share.svg'
import albumIcon from '@/assets/gallery/album.svg'
import copyImageIcon from '@/assets/gallery/copy-image.svg'
import copyLinkIcon from '@/assets/gallery/copy-link.svg'
import sendIcon from '@/assets/gallery/send.svg'
import chevronIcon from '@/assets/gallery/chevron.svg'
import layoutIcon from '@/assets/gallery/layout.svg'
import actualSizeIcon from '@/assets/gallery/actual-size.svg'
import sourceIcon from '@/assets/gallery/source.svg'
import boardIcon from '@/assets/gallery/board.svg'
import languageIcon from '@/assets/gallery/language.svg'
import moreIcon from '@/assets/search/more.svg'
import removeIcon from '@/assets/search/remove.svg'
import clearIcon from '@/assets/search/clear.svg'
import submitIcon from '@/assets/search/submit.svg'
import tagIcon from '@/assets/search/tag.svg'
import criteriaIcon from '@/assets/search/criteria.svg'
import sortingIcon from '@/assets/search/sorting.svg'

const forced = ref<ForcedState>('live')
const backdrop = ref<Backdrop>('sky')
const boxes = ref(false)
const notes = useLocalStorage<Record<string, string>>('tanaka-kitchen-controls-notes', {})
provide(kitchenKey, { forced, backdrop, boxes, notes })

const forcedStates = ['live', 'hover', 'press', 'focus', 'disabled'] as const
const backdrops = ['sky', 'surface', 'photo'] as const

const noteCount = computed(() => Object.keys(notes.value).length)
const copied = ref(false)
async function copyNotes() {
  const text = Object.entries(notes.value)
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([id, note]) => `- **${id}**: ${note.trim().replace(/\n+/g, ' ')}`)
    .join('\n')
  await navigator.clipboard.writeText(text)
  copied.value = true
  setTimeout(() => (copied.value = false), 1600)
}
function clearNotes() {
  if (confirm('Remove every note on this page?')) notes.value = {}
}

// Live state for the interactive specimens
const shape = ref<'original' | 'square'>('square')
const mode = ref<'off' | 'blur' | 'on'>('blur')
const section = ref<'tags' | 'criteria' | 'sorting'>('tags')
const sort = ref('newest')
const pinned = ref(true)
const favorite = ref(false)
const excluded = ref(false)
const translated = ref(true)
const homeOpen = ref(true)
const modeOpen = ref<'pin' | 'search'>('pin')
const choice = ref<'system' | 'on' | 'off'>('system')
const lighting = computed({
  get: () => preferences.value.lighting,
  set: (value: boolean) => { preferences.value = { ...preferences.value, lighting: value } }
})
const motion = computed({
  get: () => preferences.value.motion,
  set: (value) => { preferences.value = { ...preferences.value, motion: value } }
})
const transparency = computed({
  get: () => preferences.value.transparency,
  set: (value) => { preferences.value = { ...preferences.value, transparency: value } }
})
const contrast = computed({
  get: () => preferences.value.contrast,
  set: (value) => { preferences.value = { ...preferences.value, contrast: value } }
})
const ratings = ref<SearchRating[]>(['safe', 'sensitive'])
const software = ref('danbooru')
const panel = ref('facts')
const viewerTab = ref('stage')
const factsOpen = ref(false)
const accountOpen = ref(false)
const columns = ref(5)
const sensitivity = ref(1)
const checked = ref(true)
const offline = ref('wifi')
const paletteActive = ref(1)
const suggestionActive = ref(0)
const settingsTab = ref('mouse')

const heartPath = 'M9.30996 3.98996C5.63783 3.98996 2.65996 6.93724 2.65996 10.5735C2.65996 13.5088 3.82371 20.4753 15.279 27.5177C15.4842 27.6425 15.7198 27.7085 15.96 27.7085C16.2002 27.7085 16.4357 27.6425 16.6409 27.5177C28.0962 20.4753 29.26 13.5088 29.26 10.5735C29.26 6.93724 26.2821 3.98996 22.61 3.98996C18.9378 3.98996 15.96 7.97996 15.96 7.97996C15.96 7.97996 12.9821 3.98996 9.30996 3.98996Z'
const compactHeartPath = 'M5.25 2.25C3.17925 2.25 1.5 3.912 1.5 5.9625C1.5 7.61775 2.15625 11.5463 8.616 15.5175C8.73171 15.5879 8.86455 15.6251 9 15.6251C9.13545 15.6251 9.26829 15.5879 9.384 15.5175C15.8438 11.5463 16.5 7.61775 16.5 5.9625C16.5 3.912 14.8207 2.25 12.75 2.25C10.6793 2.25 9 4.5 9 4.5C9 4.5 7.32075 2.25 5.25 2.25Z'

const sections = [
  ['target', 'Target'], ['problems', 'Problems'], ['buttons', 'Text buttons'], ['text', 'Text actions'], ['icons', 'Icon buttons'],
  ['modes', 'Mode pill'], ['toggles', 'Toggles'], ['choices', 'Choices'], ['chips', 'Chips'],
  ['triggers', 'Triggers'], ['tiles', 'Tiles'], ['nav', 'Navigation'], ['rows', 'Rows'],
  ['fields', 'Fields'], ['checks', 'Checks'], ['sliders', 'Sliders'], ['keys', 'Keycaps'], ['focus', 'Focus']
] as const
</script>

<template>
  <div class="page page-wide kitchen">
    <header class="page-header">
      <h1 class="page-title grad-type">Controls kitchen</h1>
      <p class="page-subtitle">
        Every control and form element in Tanaka as it is today, grouped by kind. Each variant has an id for notes.
        <strong>core</strong> uses the shared classes from base.css, <strong>component</strong> is the real component,
        <strong>replica</strong> copies a control's scoped CSS from its component (2026-12-12).
        The measured box is in px: width×height, padding, corner radius, font size/weight and the gap to its siblings.
      </p>
    </header>

    <!-- The state bar: forced state, backdrop, the app's interface settings and notes -->
    <div class="kitchen-bar glass-rim">
      <div class="bar-group">
        <span class="bar-label">State</span>
        <div v-thumb class="segmented segmented-small" role="radiogroup" aria-label="Forced state">
          <button v-for="state in forcedStates" :key="state" type="button" role="radio" :aria-checked="forced === state" @click="forced = state">{{ state }}</button>
        </div>
      </div>
      <div class="bar-group">
        <span class="bar-label">Backdrop</span>
        <div v-thumb class="segmented segmented-small" role="radiogroup" aria-label="Backdrop">
          <button v-for="value in backdrops" :key="value" type="button" role="radio" :aria-checked="backdrop === value" @click="backdrop = value">{{ value }}</button>
        </div>
      </div>
      <div class="bar-group">
        <span class="bar-label">Lighting</span>
        <PreferenceChoice v-model="lighting" class="segmented-small" label="Lighting" :options="([true, false] as const)" />
      </div>
      <div class="bar-group">
        <span class="bar-label">Transparency</span>
        <PreferenceChoice v-model="transparency" class="segmented-small" label="Transparency" :options="(['system', 'on', 'off'] as const)" />
      </div>
      <div class="bar-group">
        <span class="bar-label">Contrast</span>
        <PreferenceChoice v-model="contrast" class="segmented-small" label="Contrast" :options="(['system', 'on', 'off'] as const)" />
      </div>
      <div class="bar-group">
        <span class="bar-label">Motion</span>
        <PreferenceChoice v-model="motion" class="segmented-small" label="Motion" :options="(['system', 'full', 'reduced', 'none'] as const)" />
      </div>
      <div class="bar-group bar-end">
        <button type="button" class="button button-small" :aria-pressed="boxes" @click="boxes = !boxes">Boxes</button>
        <button type="button" class="button button-small button-primary" :disabled="!noteCount" @click="copyNotes">
          {{ copied ? 'Copied' : `Copy notes (${noteCount})` }}
        </button>
        <button type="button" class="button button-small button-quiet button-danger" :disabled="!noteCount" @click="clearNotes">Clear</button>
      </div>
    </div>

    <p class="bar-hint">Lighting, transparency, contrast and motion are your real interface settings. Forced states add the hover, press and focus look without the pointer; live components only show their core parts forced.</p>

    <nav class="kitchen-toc" aria-label="Kinds">
      <a v-for="[key, label] in sections" :key="key" :href="`#${key}`">{{ label }}</a>
    </nav>

    <KitchenTarget />

    <!-- Problems -->
    <section id="problems" class="kind">
      <h2 class="section-title">Problems across kinds</h2>
      <ol class="problems">
        <li>
          <strong>Nine focus looks.</strong> The core ring (2px gap, 4px ring, glow) on core classes; the global 2px outline at +2px
          everywhere else; outline at −2px (search field buttons, rating pill, term rows, setting rows); at 0 (Unblurred);
          in primary-text instead of primary-light (comment more, quote summary); a hand-copied core ring (board select);
          3px accent at −3px (gallery tiles); outline on the wrapper (shortcut search); none at all (palette field, column handle).
          Base fields also get both their border colour and the global outline. See <a href="#focus">Focus</a>.
        </li>
        <li>
          <strong>Seven hover looks.</strong> Core layer, halo and spotlight; the same layer hand-copied as a box-shadow
          (board select, suggestions); background tints at 6%, 10% and 60% compl; the press layer at 14% as hover (palette);
          glyph scale 1.1 (sync); an inset 2px ring that is also the selected look (viewer preview); and no hover (search
          history and submit, resolution button, key-capture).
        </li>
        <li>
          <strong>Lighting only reaches core classes.</strong> Spotlight, touch ripple and press scale skip every own control:
          tag tools, rating pill, reply cancel, search field buttons, sync indicator, palette rows, artist links, key buttons
          and every text action. Press is scale 0.95 on core, 0.92 on the sync glyph, none elsewhere.
        </li>
        <li>
          <strong>Six looks for "on".</strong> aria-pressed tint (core), sunset on glass, a class <code>.is-on</code> with
          primary-text and no aria-pressed (tag tools, wiki footer), a hard-coded primary-dark/20% (exclude), colour and
          strike only (rating pill), and an inset ring identical to hover (viewer preview). The panel chips are an exclusive
          choice marked as toggles, so they tint instead of lighting.
        </li>
        <li>
          <strong>Spacing between neighbours:</strong> 0.1, 0.125, 0.15, 0.2, 0.25, 0.3, 0.35, 0.45, 0.5, 0.6, 0.75, 0.9 and 1rem,
          and the two move buttons in viewer order have none. The --space-* tokens are used only in the sync summary and
          offline notice. A Try again button sits 0.6rem under a notice in one place and 0.25rem in another.
        </li>
        <li>
          <strong>Sizes off the scale.</strong> Icon buttons at 1.3, 1.7, 2 and 2.25rem besides the three tokens; fields at
          2.25, 2.35, 2.75 and 3rem; rows at 2.1, 2.25, 2.4, 2.85rem and none; keycaps at 1.25, 1.85 and 2.4rem. Glyphs inside
          buttons: 0.85, 0.9, 0.92, 1, 1.05, 1.1, 1.15, 1.25, 1.4, 1.5 and 1.6rem.
        </li>
        <li>
          <strong>Corner radii:</strong> 999px, 50%, 30px (tag field), 0.45rem (key buttons), 0.35rem (keycaps), --radius-s,
          --radius-m, derived calc() values, and none (search submit, so its focus outline is square in a round field).
        </li>
        <li>
          <strong>Chevrons:</strong> 0.95, 1, 1.1rem and the native details marker, turned by transform in some and by rotate
          in others, at 150 or 200ms.
        </li>
        <li>
          <strong>Destructive actions:</strong> Revoke and Remove are danger quiet, viewer Reset is danger tonal, and Remove
          board and Remove saved images are plain quiet.
        </li>
        <li>
          <strong>Bugs found on the way.</strong> The album tile's remove button enlarges its hit area with ::before, which is
          also the glass rim ring, so the ring draws 0.4rem outside the button (I16). SettingLink sets background directly
          and loses the touch ripple (N4). kitchen/loader's swatch <code>span.chip</code> collides with the core .chip class.
          The palette field and the column handle have no visible focus. Fields inside <code>.field</code> render at the
          label's 0.8rem/600 instead of 1rem: reset.css sets <code>font-size: 100%</code> on form controls, which outranks
          the zero-specificity field rule in base.css, and an iPhone zooms in on focus below 16px (F1). The header mode toggles mark the open mode with a
          class, so the spotlight still lights it (M1). The send button's disabled icon is dimmed twice (I4).
        </li>
      </ol>
    </section>

    <!-- Text buttons -->
    <section id="buttons" class="kind">
      <h2 class="section-title">Text buttons</h2>
      <p class="kind-intro">
        The core .button family is consistent in itself. The drift is around it: the Home sheet's hybrid size, the
        Unblurred pill, inconsistent danger, and the sizes chosen for the same action in different places (Try again is
        primary size-l on the stage and tonal size-m in Relations and the wiki).
      </p>
      <div class="specs">
        <KitchenSpec id="B1" name="Tonal .button (size-l)" origin="core" :where="['index.vue:429 Load more', 'pools, help: Browse posts', 'albums/[id]: Open (small)']">
          <button type="button" class="button">Load more</button>
          <button type="button" class="button" aria-expanded="true">Open</button>
        </KitchenSpec>
        <KitchenSpec id="B2" name="Primary .button-primary" origin="core" :where="['theHeader:116 Sign in', 'index.vue Try again', 'auth submit (block)', 'vaultUnlock Unlock']">
          <button type="button" class="button button-primary">Sign in</button>
          <button type="button" class="button button-primary button-small">Copy link</button>
        </KitchenSpec>
        <KitchenSpec id="B3" name="Quiet .button-quiet" origin="core" :where="['theHeader:142 Help', 'addToAlbum Cancel', 'vaultUnlock Cancel', 'boardSettings Remove board (no danger)']">
          <button type="button" class="button button-quiet">Cancel</button>
          <button type="button" class="button button-quiet button-small">Remove board</button>
        </KitchenSpec>
        <KitchenSpec id="B4" name="Danger: quiet vs tonal" origin="core" issue="Revoke and Remove are danger quiet, viewer Reset is danger tonal; other destructive actions have no danger at all." :where="['albums/[id]:168 Revoke', 'shortcutEditor:207 Remove', 'viewerSettings:53 Reset']">
          <button type="button" class="button button-quiet button-small button-danger">Revoke</button>
          <button type="button" class="button button-small button-danger">Reset</button>
        </KitchenSpec>
        <KitchenSpec id="B5" name="Sizes: default, small, tiny" origin="core" issue="Only one -tiny text button exists (Edit blocks, in a notice); the other buttons in notices are -small." :where="['viewerSettings:91 Edit blocks (tiny)', 'recents, favorites: Try again (small)']">
          <button type="button" class="button">Default</button>
          <button type="button" class="button button-small">Small</button>
          <button type="button" class="button button-tiny">Tiny</button>
        </KitchenSpec>
        <KitchenSpec id="B6" name="Home sheet top bar actions" origin="replica" issue="size-l height with small-button padding (0.75rem) and font (0.8rem), a 1.5rem icon, and Sign Out without danger (desktop has it)." :where="['panels/uiPanelHome.vue:16 Help', 'panels/uiPanelHome.vue:20 Sign Out']">
          <button type="button" class="button button-quiet kr-topbar-action"><Icon name="page-preferences" />Help</button>
          <button type="button" class="button button-quiet kr-topbar-action">Sign Out</button>
        </KitchenSpec>
        <KitchenSpec id="B7" name="Unblurred pill with keycap" origin="replica" issue="Own pill: background-colour hover and press, outline focus at offset 0, no spotlight, negative margins to fit the heading." :where="['tagSearch.vue:581 .blur-paused']">
          <div class="kr-group-head">
            <span>Ratings</span>
            <button type="button" class="kr-blur-paused">Unblurred <kbd>B</kbd></button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="B8" name="Block button" origin="core" :where="['auth.vue:67 submit', 'pinSearch.vue:71 Pin (small, toggle)', 'theHeader:150 guest Sign in']">
          <div class="kc-column">
            <button type="button" class="button button-primary button-block">Sign in</button>
          </div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Text actions -->
    <section id="text" class="kind">
      <h2 class="section-title">Text actions and links</h2>
      <p class="kind-intro">
        Buttons drawn as text. None use the system: three font sizes, three vertical paddings, some recolour on hover and
        some only underline, some underline on focus and some do not, and the resolution button reacts to nothing.
      </p>
      <div class="specs">
        <KitchenSpec id="T1" name="Comment actions" origin="replica" :where="['commentItem.vue:118–123 .comment-action']">
          <div class="kr-comment-actions">
            <button type="button" class="kr-comment-action">Reply</button>
            <button type="button" class="kr-comment-action">Delete</button>
            <button type="button" class="kr-comment-action is-danger">Delete it</button>
            <button type="button" class="kr-comment-action" disabled>Keep</button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="T2" name="Show less, show earlier, fold" origin="replica" issue="0.8rem/600 muted, 0.8rem/600 with no padding, and italic at the inherited size." :where="['commentItem.vue:107 .comment-less', 'artistCommentary.vue:112 .commentary-less', 'postCommentList.vue:79 .comments-earlier', 'commentItem.vue:86 .comment-fold']">
          <button type="button" class="kr-comment-less">Show less</button>
          <button type="button" class="kr-comment-less kr-earlier">Show 4 earlier comments</button>
          <button type="button" class="kr-comment-fold">Hidden for its low score. Show it</button>
        </KitchenSpec>
        <KitchenSpec id="T3" name="Post tools row" origin="replica" issue="The resolution button has no hover at all; the quality line underlines; the link underlines on hover only." :where="['postInfoTools.vue:20 resolution', 'postInfoTools.vue:24 .post-quality', 'postInfoTools.vue:41 Original file']">
          <div class="kr-post-tools">
            <button type="button"><img :src="actualSizeIcon" alt="" width="24">2480 × 3508</button>
            <button type="button" class="post-quality">Sample</button>
            <a href="#T3"><img :src="sourceIcon" alt="" width="24">Original file</a>
          </div>
        </KitchenSpec>
        <KitchenSpec id="T4" name="Links with an arrow or icon" origin="replica" issue="Sync link slides its chevron and has no focus state; the facts source and board link underline on hover and focus; the back link only changes colour." :where="['syncSummary.vue:161 .sync-settings-link', 'postInfoFacts.vue:64 .facts-source', 'postInfoOrigin.vue:13 .origin-board', 'base.css .back-link']">
          <a href="#T4" class="kr-sync-link">Offline settings<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></a>
          <a href="#T4" class="kr-facts-source"><img :src="sourceIcon" alt="" width="18"><span>pixiv.net</span></a>
          <a href="#T4" class="back-link">Albums</a>
        </KitchenSpec>
        <KitchenSpec id="T5" name="Inline links" origin="core" issue="The global link rule. The sign-in switch removes the underline but still gains it on hover." :where="['auth.vue:72', 'boardSettings.vue:257 Browse it', 'postCommentList.vue:119']">
          <p class="kc-prose">Read the <a href="#T5">help</a> or <a href="#T5" class="kr-auth-switch">create an account</a>.</p>
        </KitchenSpec>
      </div>
    </section>

    <!-- Icon buttons -->
    <section id="icons" class="kind">
      <h2 class="section-title">Icon buttons</h2>
      <p class="kind-intro">
        Core round buttons come in l, m and s, tonal, quiet or glass. Beside them live four scoped families (search field,
        tag tools, reply cancel, rating pill) and the sync indicator, each with its own size, hover and focus.
      </p>
      <div class="specs">
        <KitchenSpec id="I1" name="Quiet .button-icon (size-l)" origin="core" :where="['theHeader:112 guest account', 'viewerOrder.vue:24 move up/down', 'theMobileInterface:321 (on gradient)']">
          <button type="button" class="button button-quiet button-icon" aria-label="Preferences"><Icon name="page-preferences" size="1.4rem" /></button>
          <button type="button" class="button button-quiet button-icon" aria-label="Back"><img :src="backIcon" alt=""></button>
        </KitchenSpec>
        <KitchenSpec id="I2" name="Tonal .button-icon.button-small" origin="core" :where="['postNavigation.vue:80–107', 'tagWiki.vue:452 search tag', 'shortcutEditor.vue:152 find by shortcut']">
          <button type="button" class="button button-icon button-small" aria-label="Previous"><img :src="chevronIcon" alt="" class="kc-flip"></button>
          <button type="button" class="button button-icon button-small" aria-label="Next"><img :src="chevronIcon" alt=""></button>
          <button type="button" class="button button-icon button-small" aria-label="Search"><img :src="tagIcon" alt=""></button>
        </KitchenSpec>
        <KitchenSpec id="I3" name="Quiet .button-icon.button-small" origin="core" :where="['tagWiki.vue:386 back, :397 close', 'tagSearch.vue:528 options, :538 remove']">
          <button type="button" class="button button-quiet button-icon button-small" aria-label="Options"><img :src="moreIcon" alt="" class="kc-1rem"></button>
          <button type="button" class="button button-quiet button-icon button-small" aria-label="Remove"><img :src="clearIcon" alt="" class="kc-1rem"></button>
        </KitchenSpec>
        <KitchenSpec id="I4" name="Tiny send inside the comment field" origin="replica" issue="Disabled dims the icon twice (opacity 0.45 on the button and 0.5 on the icon)." :where="['commentComposer.vue:109 .composer-send']">
          <button type="button" class="button button-icon button-tiny kr-send" aria-label="Send" disabled><img :src="sendIcon" alt=""></button>
          <button type="button" class="button button-icon button-tiny button-primary kr-send" aria-label="Send"><img :src="sendIcon" alt=""></button>
        </KitchenSpec>
        <KitchenSpec id="I5" name="Glass icon buttons over a picture" origin="core" stage="photo" :where="['[id].vue:1318 Post information (l)', '[id].vue:1286 Fit image (m)', 'postFavoriteFloat.vue:29 (l)']">
          <button type="button" class="button glass button-icon" aria-label="Information"><img :src="moreIcon" alt=""></button>
          <button type="button" class="button glass button-icon button-small" aria-label="Fit image"><img :src="actualSizeIcon" alt="" class="kc-zoom-icon"></button>
        </KitchenSpec>
        <KitchenSpec id="I6" name="Glass toggle (translation, favorite)" origin="core" stage="photo" :where="['artistCommentary.vue:103 .commentary-switch', 'profileFavorite.vue:83 compact']">
          <button type="button" class="button glass button-icon button-small" :aria-pressed="translated" aria-label="Translation" @click="translated = !translated"><img :src="languageIcon" alt=""></button>
          <button type="button" class="button glass button-icon" :aria-pressed="favorite" aria-label="Favorite" @click="favorite = !favorite">
            <svg viewBox="0 0 18 18" class="kc-heart" aria-hidden="true"><path class="heart-fill" :d="compactHeartPath" /><path :d="compactHeartPath" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
        </KitchenSpec>
        <KitchenSpec id="I7" name="Glass trigger as an icon button" origin="core" stage="photo" issue="Mixes .trigger and .button-icon classes; the icon button's radius wins over the trigger's." :where="['index.vue:346 mobile layout toggle']">
          <button type="button" class="trigger glass button-icon kr-layout-toggle" aria-label="Layout" aria-expanded="false"><img :src="layoutIcon" alt=""></button>
        </KitchenSpec>
        <KitchenSpec id="I8" name="Search field buttons" origin="replica" stage="surface" issue="Three siblings, three looks: exclude has a 6% compl hover and a hard-coded tint; history has no hover and a grey #858585; submit has no hover and no radius, so its focus outline is square." :where="['tagSearch.vue:630 exclude', 'tagSearch.vue:662 history', 'tagSearch.vue:677 submit']">
          <div class="kr-tag-input">
            <button type="button" class="kr-icon-button kr-exclude" :aria-pressed="excluded" aria-label="Exclude" @click="excluded = !excluded"><img :src="removeIcon" alt=""></button>
            <span class="kr-tag-placeholder">Add tags</span>
            <button type="button" class="kr-icon-button kr-history" aria-label="History" aria-expanded="false">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
            <button type="button" class="kr-icon-button kr-submit" aria-label="Search"><img :src="submitIcon" alt=""></button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="I9" name="Tag tools (?, +, −)" origin="replica" issue="1.7rem, background-only hover, .is-on with no aria-pressed, focus keeps the global outline, rest opacity 0.8." :where="['postInfoTags.vue:29 wiki', 'postInfoTags.vue:39 add, :46 exclude']">
          <div class="kr-tag-row">
            <button type="button" class="kr-tag-tool">?</button>
            <span class="kr-tag-name">hatsune_miku</span>
            <span class="kr-tag-tools">
              <button type="button" class="kr-tag-tool is-on">+</button>
              <button type="button" class="kr-tag-tool">−</button>
            </span>
          </div>
        </KitchenSpec>
        <KitchenSpec id="I10" name="Reply chip cancel" origin="replica" issue="1.3rem, hover tint compl/60%, focus is the same tint plus the global outline." :where="['commentComposer.vue:92 .composer-reply-cancel']">
          <p class="kr-composer-reply">Replying to <strong>kotone</strong>
            <button type="button" class="kr-reply-cancel" aria-label="Cancel reply"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
          </p>
        </KitchenSpec>
        <KitchenSpec id="I11" name="Sync indicator" origin="replica" issue="No layer: hover scales the glyph 1.1, press 0.92, aria-expanded has no look, global focus outline." :where="['syncStatus.vue:20 .sync-indicator']">
          <button type="button" class="kr-sync-indicator" data-sync="unreachable" aria-label="Sync"><SyncGlyph state="unreachable" /></button>
          <button type="button" class="kr-sync-indicator" data-sync="pending" aria-label="Sync"><SyncGlyph state="pending" /></button>
        </KitchenSpec>
        <KitchenSpec id="I12" name="Move up and down, no gap" origin="core" issue="Two size-l quiet buttons touching; the row has no gap." :where="['viewerOrder.vue:24']">
          <div class="kr-order-row">
            <span>Tags</span>
            <button type="button" class="button button-quiet button-icon" aria-label="Up"><img :src="chevronIcon" alt="" class="kc-up"></button>
            <button type="button" class="button button-quiet button-icon" aria-label="Down" disabled><img :src="chevronIcon" alt="" class="kc-down"></button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="I13" name="Album tile remove" origin="replica" stage="photo" issue="Bug: the hit area ::before (inset −0.4rem) is also the glass rim ring, so with lighting on the ring draws outside the button." :where="['albumItems.vue:112 .remove-item']">
          <div class="kr-album-tile">
            <button type="button" class="button glass button-icon button-small kr-remove-item" aria-label="Remove"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" /></svg></button>
          </div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Mode pill -->
    <section id="modes" class="kind">
      <h2 class="section-title">Mode pill on the gradient</h2>
      <p class="kind-intro">
        Desktop marks the open mode with a class and pill-shaped buttons; mobile uses round buttons with no open state; the
        back button beside the desktop pill is round. The core has an inverted selection for .on-gradient that none of them use.
      </p>
      <div class="specs">
        <KitchenSpec id="M1" name="Desktop header modes and back" origin="replica" issue="Open mode is .mode-toggle-active (not aria), so the spotlight still lights it; gap 0.15rem, margin 0.3rem." :where="['theHeader.vue:61–93', 'component-common.css .tanaka-mode-toggles']">
          <div class="tanaka-floating-pill tanaka-floating-pill-flex-layout">
            <div v-thumb="'.kr-mode-active'" class="tanaka-mode-toggles on-gradient kr-mode-toggles">
              <button type="button" class="button button-quiet kr-mode-activatable" :class="{ 'kr-mode-active': modeOpen === 'pin' }" :aria-expanded="modeOpen === 'pin'" aria-label="Pinned" @click="modeOpen = 'pin'"><Icon name="mode-pin" /></button>
              <button type="button" class="button button-quiet kr-mode-activatable" :class="{ 'kr-mode-active': modeOpen === 'search' }" :aria-expanded="modeOpen === 'search'" aria-label="Search" @click="modeOpen = 'search'"><Icon name="mode-search" /></button>
            </div>
          </div>
          <div class="tanaka-floating-pill">
            <div class="tanaka-mode-toggles on-gradient kr-mode-toggles">
              <a href="#M1" class="button button-quiet button-icon" aria-label="Back"><img :src="backIcon" alt="" class="kc-125"></a>
            </div>
          </div>
        </KitchenSpec>
        <KitchenSpec id="M2" name="Mobile pill modes" origin="replica" issue="Round 2.75rem buttons, gap 0.25rem, no open state and no thumb." :where="['theMobileInterface.vue:321, :324']">
          <div class="tanaka-floating-pill kr-mobile-pill">
            <div class="tanaka-mode-toggles on-gradient kr-mobile-toggles">
              <button type="button" class="button button-quiet button-icon" aria-label="Home" @click="homeOpen = !homeOpen"><Icon name="mode-home" /></button>
              <button type="button" class="button button-quiet button-icon" aria-label="Search"><Icon name="mode-search" /></button>
            </div>
          </div>
        </KitchenSpec>
        <KitchenSpec id="M3" name="Core .on-gradient selection" origin="core" issue="The system's own inverted selection (aria-checked), currently unused by the pills." :where="['base.css .on-gradient']">
          <div class="tanaka-floating-pill tanaka-floating-pill-flex-layout">
            <div class="tanaka-mode-toggles on-gradient kr-mode-toggles" role="radiogroup" aria-label="Mode">
              <button type="button" class="button button-quiet kr-mode-activatable" role="radio" :aria-checked="modeOpen === 'pin'" aria-label="Pinned" @click="modeOpen = 'pin'"><Icon name="mode-pin" /></button>
              <button type="button" class="button button-quiet kr-mode-activatable" role="radio" :aria-checked="modeOpen === 'search'" aria-label="Search" @click="modeOpen = 'search'"><Icon name="mode-search" /></button>
            </div>
          </div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Toggles -->
    <section id="toggles" class="kind">
      <h2 class="section-title">Toggles</h2>
      <p class="kind-intro">One thing switched on or off. Core uses aria-pressed and the wine tint (sunset on glass); the rest invent their own.</p>
      <div class="specs">
        <KitchenSpec id="G1" name="Core aria-pressed button and chip" origin="core" :where="['pinSearch.vue:71 Pin this search', 'shortcutEditor.vue:156 Modified']">
          <button type="button" class="button button-small" :aria-pressed="pinned" @click="pinned = !pinned"><Icon name="mode-pin" />Pinned</button>
          <button type="button" class="chip" :aria-pressed="pinned" @click="pinned = !pinned">Modified</button>
        </KitchenSpec>
        <KitchenSpec id="G2" name="Class .is-on without aria-pressed" origin="replica" issue="Wiki footer: --_fill tint with primary-text (core uses --ink-tint). The state is only in the label." :where="['tagWiki.vue:458 add, :465 exclude']">
          <button type="button" class="button button-icon button-small kr-wiki-on">+</button>
          <button type="button" class="button button-icon button-small">−</button>
        </KitchenSpec>
        <KitchenSpec id="G3" name="Viewer preview blocks" origin="replica" stage="surface" issue="Hover and pressed are the same inset 2px ring; no press, spotlight or ripple." :where="['viewerSettings.vue:59 stage, :65 blocks, :81 Show blocks']">
          <div class="kr-preview">
            <button type="button" class="kr-preview-stage" :aria-pressed="viewerTab === 'stage'" @click="viewerTab = 'stage'">Stage</button>
            <div class="kr-preview-column">
              <button type="button" :aria-pressed="viewerTab === 'facts'" @click="viewerTab = 'facts'">Facts</button>
              <button type="button" :aria-pressed="viewerTab === 'tags'" @click="viewerTab = 'tags'">Tags</button>
            </div>
          </div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Choices -->
    <section id="choices" class="kind">
      <h2 class="section-title">Exclusive choices</h2>
      <p class="kind-intro">
        One of several. The core segmented control with its sliding thumb is used most, but every caller retunes its inline
        padding (0.15, 0.25, 0.3, 0.4 and 0.9rem) and only PreferenceChoice handles arrow keys. The rating pill imitates it,
        the sort chips skip the thumb, the panel chips use toggles, and offline mode uses native radios.
      </p>
      <div class="specs">
        <KitchenSpec id="S1" name="PreferenceChoice" origin="component" :where="['preferenceChoice.vue (about 20 settings)']">
          <PreferenceChoice v-model="choice" label="Example" :options="(['system', 'on', 'off'] as const)" />
        </KitchenSpec>
        <KitchenSpec id="S2" name="Segmented small with glyphs" origin="core" issue="Own min-width 2.4rem instead of 3.1rem." :where="['galleryAppearance.vue:51 shape', ':88 details, :97 blur']">
          <div v-thumb class="segmented segmented-small kr-shape-choice" role="radiogroup" aria-label="Shape">
            <button type="button" role="radio" :aria-checked="shape === 'original'" aria-label="Original" @click="shape = 'original'"><span class="kr-glyph-original" /></button>
            <button type="button" role="radio" :aria-checked="shape === 'square'" aria-label="Square" @click="shape = 'square'"><span class="kr-glyph-square" /></button>
          </div>
          <div v-thumb class="segmented segmented-small" role="radiogroup" aria-label="Questionable">
            <button v-for="value in (['off', 'blur', 'on'] as const)" :key="value" type="button" role="radio" :aria-checked="mode === value" @click="mode = value"><RatingStateIcon :state="value" /> {{ value }}</button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="S3" name="Search sections as tabs" origin="core" :where="['tagSearch.vue:562 role=tab']">
          <div v-thumb class="segmented" role="tablist" aria-label="Search">
            <button type="button" role="tab" :aria-selected="section === 'tags'" @click="section = 'tags'"><img :src="tagIcon" alt="" class="kc-1rem">Tags</button>
            <button type="button" role="tab" :aria-selected="section === 'criteria'" @click="section = 'criteria'"><img :src="criteriaIcon" alt="" class="kc-1rem">Criteria</button>
            <button type="button" role="tab" :aria-selected="section === 'sorting'" @click="section = 'sorting'"><img :src="sortingIcon" alt="" class="kc-1rem">Sorting</button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="S4" name="Viewer and board segmented" origin="replica" issue="padding-inline 0.4rem (viewer) and 0.25rem (board software), no arrow keys." :where="['viewerSettings.vue:94, :126, :136', 'boardSettings.vue:248']">
          <div v-thumb class="segmented kr-seg-tight" role="radiogroup" aria-label="Software">
            <button v-for="value in ['danbooru', 'moebooru', 'gelbooru']" :key="value" type="button" role="radio" :aria-checked="software === value" @click="software = value">{{ value }}</button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="S5" name="Settings tabs as links" origin="replica" issue="Links with aria-current, not role=tab; padding-inline 0.3rem." :where="['controlsSettings.vue:37']">
          <nav v-thumb="'[aria-current=location]'" class="segmented kr-seg-links" aria-label="Control type">
            <a v-for="value in ['keyboard', 'mouse', 'trackpad', 'touch']" :key="value" href="#S5" :aria-current="settingsTab === value ? 'location' : undefined" @click.prevent="settingsTab = value">{{ value }}</a>
          </nav>
        </KitchenSpec>
        <KitchenSpec id="S6" name="Sort chips without a thumb" origin="core" issue="Chips stretched by a 2-column grid; the checked chip fills itself." :where="['tagSearch.vue:593 .sort-options']">
          <div class="kr-sort-options" role="radiogroup" aria-label="Sort">
            <button v-for="value in ['newest', 'oldest', 'score', 'favorites']" :key="value" type="button" class="chip" role="radio" :aria-checked="sort === value" @click="sort = value">{{ value }}</button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="S7" name="Panel chips as toggles" origin="replica" issue="An exclusive choice marked with aria-pressed, so the selected one is tinted, not lit; size-s." :where="['viewerSettings.vue:88']">
          <div class="chips kr-panel-chips" role="group" aria-label="Panel">
            <button v-for="value in ['facts', 'tags', 'comments', 'related']" :key="value" type="button" class="chip" :aria-pressed="panel === value" @click="panel = value">{{ value }}</button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="S8" name="Rating picker" origin="component" wide issue="The pill is an own segmented look-alike (gap 0.125rem, background hover, outline −2px, no spotlight) and the modes place their thumb by hand." :where="['ratingPicker.vue:56 pill, :73 expand, :91 modes']">
          <RatingPicker v-model="ratings" />
        </KitchenSpec>
        <KitchenSpec id="S9" name="Native radios" origin="replica" issue="Native radios with no size rule, not .check and not a segmented radiogroup like every other exclusive choice." :where="['offlineSettings.vue:65']">
          <fieldset class="kr-offline-modes">
            <label v-for="value in ['wifi', 'always', 'never']" :key="value" class="kr-offline-mode">
              <input v-model="offline" type="radio" name="kc-offline" :value="value">
              <span><strong>{{ value }}</strong><small>Save pictures for offline use</small></span>
            </label>
          </fieldset>
        </KitchenSpec>
      </div>
    </section>

    <!-- Chips -->
    <section id="chips" class="kind">
      <h2 class="section-title">Chips</h2>
      <div class="specs">
        <KitchenSpec id="C1" name="Chip sizes" origin="core" issue="Default size-m; the shortcut lookup and panel chips force size-s with different padding." :where="['boardSettings.vue:229 suggested boards (m)', 'shortcutEditor.vue:151 lookup (s)']">
          <button type="button" class="chip">danbooru.donmai.us</button>
          <button type="button" class="chip kr-chip-s">Ctrl K ×</button>
          <button type="button" class="chip" disabled>busy</button>
        </KitchenSpec>
      </div>
    </section>

    <!-- Triggers and disclosures -->
    <section id="triggers" class="kind">
      <h2 class="section-title">Triggers and disclosures</h2>
      <p class="kind-intro">Things that open a popout or expand in place: core triggers, a select dressed as a trigger, glass pills, and three kinds of details summary.</p>
      <div class="specs">
        <KitchenSpec id="D1" name="Core triggers" origin="core" :where="['base.css .trigger, .trigger-large']">
          <button type="button" class="trigger" :aria-expanded="accountOpen" @click="accountOpen = !accountOpen">Layout <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
          <button type="button" class="trigger trigger-large">Large</button>
        </KitchenSpec>
        <KitchenSpec id="D2" name="Glass triggers" origin="core" stage="photo" issue="The account chip pads 0.25rem around the avatar; gallery options is size-m." :where="['theHeader.vue:101 account chip', 'galleryOptions.vue:33']">
          <button type="button" class="trigger trigger-large glass kr-account-chip" aria-expanded="false"><span class="kr-avatar">K</span>kotone</button>
          <button type="button" class="trigger glass" aria-expanded="false"><img :src="layoutIcon" alt="" class="kc-11">5</button>
        </KitchenSpec>
        <KitchenSpec id="D3" name="Facts pill" origin="replica" stage="photo" issue="Glass with its own compl/45% fill, gap 0.9rem; chevron 1.1rem turned by transform." :where="['postInfoFacts.vue:44']">
          <button type="button" class="button glass button-small kr-facts-pill" :aria-expanded="factsOpen" @click="factsOpen = !factsOpen">
            <span>★ 128</span><span>💬 4</span>
            <svg class="kr-facts-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
        </KitchenSpec>
        <KitchenSpec id="D4" name="Board select" origin="replica" issue="A native select dressed as trigger-large with hand-copied hover and ring; no press or spotlight; its own chevron." :where="['tagSearch.vue:503']">
          <span class="kr-board-select"><select aria-label="Board"><option>Safebooru</option><option>Danbooru</option></select></span>
        </KitchenSpec>
        <KitchenSpec id="D5" name="Details summaries" origin="replica" issue="A pill summary with chevron (quote), and native markers in muted text (permissions, old links, dtext expand)." :where="['commentItem.vue:91 quote', 'boardSettings.vue:205', 'tagWiki.vue:425', 'dtext expand']">
          <details class="kr-comment-quote"><summary>Quoting kotone<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary><p>Quoted text</p></details>
          <details class="kr-native-details"><summary>Permissions</summary><p>Read, write</p></details>
        </KitchenSpec>
      </div>
    </section>

    <!-- Tiles -->
    <section id="tiles" class="kind">
      <h2 class="section-title">Tile actions</h2>
      <div class="specs">
        <KitchenSpec id="A1" name="Post page actions" origin="core" wide issue="Icons have no size rule (their intrinsic 31.92px); the favorite heart is set to 2rem. Copy link has no tooltip." :where="['postInfoActions.vue:42–69', 'addToAlbum.vue:88 (visual)', 'profileFavorite.vue:83']">
          <div class="kr-post-actions" data-spotlight>
            <button type="button" class="tile-action"><img :src="shareIcon" alt="">Share</button>
            <button type="button" class="tile-action" aria-expanded="false"><img :src="albumIcon" alt="">Add to Album</button>
            <button type="button" class="tile-action" :aria-pressed="favorite" @click="favorite = !favorite">
              <svg viewBox="0 0 31.92 31.92" class="kc-heart-tile" aria-hidden="true"><path class="heart-fill" :d="heartPath" /><path :d="heartPath" fill="none" stroke="currentColor" stroke-width="2.66" stroke-linecap="round" stroke-linejoin="round" /></svg>
              Favorite
            </button>
            <button type="button" class="tile-action"><img :src="copyImageIcon" alt="">Copy image</button>
            <button type="button" class="tile-action"><img :src="copyLinkIcon" alt="">Copy link</button>
            <button type="button" class="tile-action" disabled><img :src="boardIcon" alt="">Disabled</button>
          </div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Navigation -->
    <section id="nav" class="kind">
      <h2 class="section-title">Navigation links</h2>
      <p class="kind-intro">
        .nav-link in five shapes: header (pill, sun), Home sheet (tile), preferences (pill, current in primary-light),
        setting links (rectangle, its own background), pin headers (radius-s, padding on the link instead of an inner box).
      </p>
      <div class="specs">
        <KitchenSpec id="N1" name="Header navigation" origin="component" wide issue="Live: linear on desktop, the stack on mobile widths." :where="['navigation.vue:51']">
          <Navigation />
        </KitchenSpec>
        <KitchenSpec id="N2" name="Preferences section nav" origin="replica" issue="Current page in primary-light (base says neutral-light), no fill and no thumb; hover layer still applies to it." :where="['profile/preferences.vue:41']">
          <nav class="kr-pref-nav" data-spotlight aria-label="Sections">
            <a v-for="(value, index) in ['Interface', 'Controls', 'Boards', 'Storage']" :key="value" href="#N2" class="nav-link" :aria-current="index === 1 ? 'location' : undefined"><Icon :name="index === 3 ? 'page-storage' : index === 2 ? 'page-boards' : index === 1 ? 'preferences-controls' : 'preferences-interface'" size="1.25rem" />{{ value }}</a>
          </nav>
        </KitchenSpec>
        <KitchenSpec id="N3" name="Setting link" origin="component" issue="Rectangle with background set directly, which replaces the core --_glow and loses the touch ripple." :where="['settingLink.vue:8']">
          <div class="kc-column">
            <SettingLink section="controls" panel="mouse" setting="wheel" label="Wheel" value="zoom" />
          </div>
        </KitchenSpec>
        <KitchenSpec id="N4" name="Pin header" origin="replica" issue="radius-s, padding on the link itself, margin-inline 0.4rem." :where="['pins.vue:94']">
          <div class="kc-column"><a href="#N4" class="nav-link kr-pin-header">rating:general 1girl</a></div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Rows -->
    <section id="rows" class="kind">
      <h2 class="section-title">List rows and options</h2>
      <p class="kind-intro">
        Four row families: core .list-row (spotlight, press layer, dividers), palette rows (press-strength background as hover),
        suggestion options (hover layer hand-copied), artist links (background hover). Heights 2.25, 2.4rem and unset.
      </p>
      <div class="specs">
        <KitchenSpec id="L1" name="Core list rows" origin="core" issue="The focusable element is the inner link, so focus shows the global outline, not the ring." :where="['recents.vue:97', 'boardSettings.vue:154']">
          <ul class="list kc-column">
            <li class="list-row"><a href="#L1" class="list-main"><span class="list-title">1girl solo</span><span class="list-meta">2 hours ago</span></a></li>
            <li class="list-row"><a href="#L1" class="list-main"><span class="list-title">landscape</span><span class="list-meta">Yesterday</span></a></li>
          </ul>
        </KitchenSpec>
        <KitchenSpec id="L2" name="Command palette rows" origin="replica" issue="Active is a background at the press strength (14%); hover follows the pointer; no focus look." :where="['commandPalette.vue:286']">
          <div class="kr-palette kc-column glass-rim">
            <input class="kr-palette-field" placeholder="Type a command" aria-label="Command">
            <div v-for="(value, index) in ['Go to Albums', 'Toggle search', 'Open preferences']" :key="value" class="kr-palette-row" :class="{ 'is-active': paletteActive === index }" role="option" :aria-selected="paletteActive === index" data-force @pointermove="paletteActive = index">
              {{ value }}<kbd>G</kbd><kbd>{{ value[6] }}</kbd>
            </div>
          </div>
        </KitchenSpec>
        <KitchenSpec id="L3" name="Tag suggestions" origin="replica" issue="Hover and selected are a hand-copied inset layer; no press, spotlight or focus." :where="['tagSearch.vue:686 recent, :707 suggestions']">
          <ul class="kr-suggestions kc-column" role="listbox" aria-label="Suggestions">
            <li v-for="(value, index) in ['hatsune_miku', 'hatsune_miku_(append)', 'hat']" :key="value"><button type="button" role="option" :aria-selected="suggestionActive === index" :class="index === 0 ? 'tag-character' : ''" @mouseenter="suggestionActive = index">{{ value }}<small>12 345 posts</small></button></li>
          </ul>
        </KitchenSpec>
        <KitchenSpec id="L4" name="Artist link rows" origin="replica" issue="A list-row look-alike: background hover, no press, spotlight or dividers." :where="['tagWiki.vue:416']">
          <ul class="kr-artist-links kc-column">
            <li><a href="#L4"><span>pixiv</span><span>pixiv.net/users/1</span><img :src="sourceIcon" alt=""></a></li>
            <li><a href="#L4"><span>twitter</span><span>x.com/artist</span><img :src="sourceIcon" alt=""></a></li>
          </ul>
        </KitchenSpec>
      </div>
    </section>

    <!-- Fields -->
    <section id="fields" class="kind">
      <h2 class="section-title">Text fields and selects</h2>
      <p class="kind-intro">
        The base field (2.75rem, radius-s, border-colour focus plus the global outline) and six departures: the album name pill,
        the compact share link, the comment field (2.35rem, concentric with its send button), the search field pill (3rem,
        30px radius, light), the palette field (no focus), and the shortcut search pill (outline on the wrapper).
      </p>
      <div class="specs">
        <KitchenSpec id="F1" name="Base field and select" origin="core" issue="Bug: the text is 0.8rem/600 from the label, not the intended 1rem (reset.css font-size: 100% beats base.css), so an iPhone zooms in on focus." :where="['auth.vue:45–53', 'boardSettings.vue:198, :202', 'addToAlbum.vue:106, :113', 'offlineSettings.vue:83 select']">
          <div class="kc-column stack">
            <label class="field">Username<input placeholder="kotone" autocomplete="off"></label>
            <label class="field">Album<select><option>Favourites</option><option>Skies</option></select></label>
          </div>
        </KitchenSpec>
        <KitchenSpec id="F2" name="Number with a unit" origin="replica" :where="['tagSearch.vue:613, :620']">
          <label class="field kc-column">Minimum width<span class="kr-unit-field field-box"><input type="number" value="1920"><span>px</span></span></label>
        </KitchenSpec>
        <KitchenSpec id="F3" name="Album name pill and share link" origin="replica" issue="Pill radius on one, compact 2.25rem on the other; both base fields otherwise." :where="['albums/index.vue:80', 'albums/[id].vue:164']">
          <form class="kr-create-album kc-column" @submit.prevent><input placeholder="New album" aria-label="Album name"><button type="button" class="button button-primary">Create</button></form>
          <div class="row kc-column"><input class="kr-share-link" readonly value="https://tanaka.example/a/3f9c" aria-label="Share link"><button type="button" class="button button-primary button-small">Copy link</button></div>
        </KitchenSpec>
        <KitchenSpec id="F4" name="Comment field with send" origin="replica" :where="['commentComposer.vue:97']">
          <div class="kr-composer kc-column">
            <textarea class="kr-composer-field" rows="1" placeholder="Write a comment" aria-label="Comment" />
            <button type="button" class="button button-icon button-tiny button-primary kr-send kr-composer-send" aria-label="Send"><img :src="sendIcon" alt=""></button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="F5" name="Search field (see I8)" origin="replica" stage="surface" issue="Light pill, 30px radius, hard-coded #893637 text; the stripped input keeps the global outline on focus." :where="['tagSearch.vue:629, :640']">
          <div class="kr-tag-input kc-column">
            <button type="button" class="kr-icon-button kr-exclude" aria-label="Exclude" aria-pressed="false"><img :src="removeIcon" alt=""></button>
            <input class="kr-tag-field" placeholder="Add tags" aria-label="Tags">
            <button type="button" class="kr-icon-button kr-submit" aria-label="Search"><img :src="submitIcon" alt=""></button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="F6" name="Palette field" origin="replica" issue="No focus state at all (outline none, no border change)." :where="['commandPalette.vue:265']">
          <div class="kr-palette kc-column glass-rim"><input class="kr-palette-field" placeholder="Type a command" aria-label="Command"></div>
        </KitchenSpec>
        <KitchenSpec id="F7" name="Shortcut search pill" origin="replica" issue="Focus is a 2px outline on the wrapper with no offset; the toolbar is glass without the rim light." :where="['shortcutEditor.vue:147–157']">
          <div class="kr-tools kc-column">
            <div class="kr-search">
              <input type="search" placeholder="Search actions or keys" aria-label="Search actions">
              <button type="button" class="chip kr-chip-s">Ctrl K ×</button>
              <button type="button" class="button button-small button-icon" aria-label="Find by shortcut"><kbd>⌘</kbd></button>
            </div>
            <button type="button" class="chip" aria-pressed="false">Modified</button>
            <button type="button" class="button button-quiet button-small">Reset all</button>
          </div>
        </KitchenSpec>
        <KitchenSpec id="F8" name="Key capture" origin="replica" issue="Own button: no hover, press or disabled look; global focus outline." :where="['shortcutEditor.vue:192']">
          <button type="button" class="kr-capture kc-column"><kbd>Ctrl</kbd>+<kbd>K</kbd></button>
        </KitchenSpec>
      </div>
    </section>

    <!-- Checks -->
    <section id="checks" class="kind">
      <h2 class="section-title">Checkboxes</h2>
      <div class="specs">
        <KitchenSpec id="X1" name="Native checkbox in .check" origin="core" issue="accent-color primary-dark; ranges nearby use primary-light. viewerOrder repeats min-height; offline settings use their own grid label." :where="['viewerSettings.vue:107–144', 'auth.vue:62', 'boardSettings.vue:182', 'viewerOrder.vue:20']">
          <label class="check"><input v-model="checked" type="checkbox">Remember me</label>
          <label class="check"><input type="checkbox" disabled>Disabled</label>
        </KitchenSpec>
      </div>
    </section>

    <!-- Sliders -->
    <section id="sliders" class="kind">
      <h2 class="section-title">Sliders and handles</h2>
      <p class="kind-intro">Native ranges with only an accent colour, in two different accents and two label layouts; the column handle has no focus ring.</p>
      <div class="specs">
        <KitchenSpec id="R1" name="Thumbnails per row" origin="replica" issue="Native track and thumb, accent primary-dark, custom stop dots." :where="['galleryAppearance.vue:61']">
          <div class="kr-slider kc-column">
            <input v-model.number="columns" type="range" min="2" max="12" step="1" aria-label="Columns">
            <span class="kr-stops" aria-hidden="true"><i v-for="stop in 11" :key="stop" :class="{ 'is-current': stop - 1 === columns - 2 }" :style="{ '--stop': stop - 1 }" /></span>
          </div>
        </KitchenSpec>
        <KitchenSpec id="R2" name="Sensitivity and column width" origin="replica" issue="accent-color primary-light; value after the slider in one, inside the label in the other." :where="['controlsSettings.vue:72', 'viewerSettings.vue:97']">
          <label class="kr-sensitivity kc-column"><input v-model.number="sensitivity" type="range" min="0.25" max="3" step="0.05">{{ sensitivity.toFixed(2) }}×</label>
        </KitchenSpec>
        <KitchenSpec id="R3" name="Column resize handle" origin="replica" issue="outline none; hover, focus and drag all show the same 3px line." :where="['postColumnHandle.vue:61']">
          <div class="kr-handle-demo"><div class="kr-column-handle" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize" /></div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Keycaps -->
    <section id="keys" class="kind">
      <h2 class="section-title">Keycaps</h2>
      <p class="kind-intro">One base kbd, resized in the shortcut editor (1.85rem) and the capture field (2.4rem), and shrunk to 0.68rem text in the composer hint. Key buttons recolour the cap on hover and have no other states.</p>
      <div class="specs">
        <KitchenSpec id="K1" name="Base kbd at different text sizes" origin="core" :where="['base.css kbd', 'appTooltip.vue:118 (0.75rem)', 'commentComposer.vue:184 (0.68rem)']">
          <span class="kc-keys" style="font-size: 1rem"><kbd>G</kbd><kbd>Ctrl</kbd></span>
          <span class="kc-keys" style="font-size: 0.75rem"><kbd>G</kbd><kbd>Ctrl</kbd></span>
          <span class="kc-keys" style="font-size: 0.68rem"><kbd>⌘</kbd><kbd>Enter</kbd></span>
        </KitchenSpec>
        <KitchenSpec id="K2" name="Shortcut editor key buttons" origin="replica" issue="Transparent button, radius 0.45rem, hover recolours the cap only; next to core buttons that light up." :where="['shortcutEditor.vue:172']">
          <div class="kr-keys">
            <button type="button" class="kr-key"><kbd>G</kbd><kbd>A</kbd></button>
            <button type="button" class="kr-key" disabled><kbd>Esc</kbd></button>
            <button type="button" class="button button-icon button-small button-quiet kr-add" aria-label="Add">+</button>
          </div>
        </KitchenSpec>
      </div>
    </section>

    <!-- Focus -->
    <section id="focus" class="kind">
      <h2 class="section-title">Focus treatments side by side</h2>
      <p class="kind-intro">Drawn statically, so they can be compared without tabbing. Use State: focus above to see them on the real specimens.</p>
      <div class="specs">
        <KitchenSpec id="X9" name="Nine focus looks" origin="replica" wide>
          <div class="kr-focus-grid">
            <figure><span class="kr-focus-box kr-f-core">Core ring</span><figcaption>core classes</figcaption></figure>
            <figure><span class="kr-focus-box kr-f-global">Global</span><figcaption>outline +2px</figcaption></figure>
            <figure><span class="kr-focus-box kr-f-inset">Inset</span><figcaption>outline −2px</figcaption></figure>
            <figure><span class="kr-focus-box kr-f-zero">Flush</span><figcaption>outline 0</figcaption></figure>
            <figure><span class="kr-focus-box kr-f-text">Text tone</span><figcaption>primary-text +2px</figcaption></figure>
            <figure><span class="kr-focus-box kr-f-tile">Tile</span><figcaption>3px accent −3px</figcaption></figure>
            <figure><span class="kr-focus-box kr-f-field">Field</span><figcaption>border + outline</figcaption></figure>
            <figure><span class="kr-focus-box kr-f-wrap">Wrapper</span><figcaption>outline 0, on parent</figcaption></figure>
            <figure><span class="kr-focus-box">None</span><figcaption>palette, handle</figcaption></figure>
          </div>
        </KitchenSpec>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* Page chrome */
.kitchen {
  --kc-bar-top: calc(var(--header-height) + 0.5rem);
}

.kitchen-bar {
  position: sticky;
  top: var(--kc-bar-top);
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1.25rem;
  margin-block-end: 0.75rem;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
}

@media (max-width: 1024px) {
  .kitchen-bar {
    position: static;
  }
}

.bar-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.bar-end {
  margin-inline-start: auto;
}

.bar-label {
  color: hsl(var(--text-muted));
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.bar-hint {
  max-width: 48rem;
  margin: 0 0 1rem;
  color: hsl(var(--text-muted));
  font-size: 0.75rem;
}

.kitchen-toc {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.9rem;
  margin-block-end: 2rem;
  font-size: 0.85rem;
  font-weight: 700;
}

.kitchen-toc a {
  color: hsl(var(--primary-text));
  text-decoration: none;
}

.kind {
  margin-block-end: 3rem;
  scroll-margin-top: calc(var(--kc-bar-top) + 9rem);
}

.kind-intro {
  max-width: 48rem;
  margin: 0 0 1rem;
  color: hsl(var(--text-muted));
  font-size: 0.9rem;
  line-height: 1.5;
}

.specs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
  gap: 1rem;
}

.problems {
  display: grid;
  gap: 0.75rem;
  max-width: 56rem;
  margin: 0;
  padding-inline-start: 1.25rem;
  font-size: 0.9rem;
  line-height: 1.55;
}

.problems a {
  color: hsl(var(--primary-text));
}

/* Helpers for specimens */
.kc-column {
  width: 100%;
}

.kc-prose {
  margin: 0;
}

.kc-flip {
  transform: scaleX(-1);
}

.kc-down {
  rotate: -90deg;
}

.kc-up {
  rotate: 90deg;
}

.button img.kc-1rem,
.kc-1rem {
  width: 1rem;
  height: 1rem;
}

.button img.kc-125 {
  width: 1.25rem;
  height: 1.25rem;
}

.kc-11 {
  width: 1.1rem;
}

.button img.kc-zoom-icon {
  width: 1.1rem;
  height: 1.1rem;
}

.kc-heart {
  width: 1.15rem;
  height: 1.15rem;
}

.kc-heart-tile {
  width: 2rem;
  height: 2rem;
}

.kc-keys {
  display: inline-flex;
  gap: 0.2rem;
}

/* ----- Replicas, copied from each component's scoped CSS ----- */

/* panels/uiPanelHome.vue */
.kr-topbar-action {
  padding-inline: 0.75rem;
  font-size: 0.8rem;
}

.button.kr-topbar-action svg {
  width: 1.5rem;
  height: 1.5rem;
}

/* tagSearch.vue .group-head > .blur-paused */
.kr-group-head {
  display: flex;
  align-items: center;
  width: 100%;
  font-size: 0.8rem;
  font-weight: 700;
}

.kr-blur-paused {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: calc(0.3rem - 1rem) -0.4rem -1rem auto;
  padding: 0.2rem 0.4rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: hsl(var(--primary-light));
  font: inherit;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 160ms var(--ease-out-soft);
}

.kr-blur-paused:is(:hover, .kc-hover) {
  background-color: hsl(var(--neutral-light) / 10%);
}

.kr-blur-paused:is(:active, .kc-press) {
  background-color: hsl(var(--neutral-light) / 16%);
}

.kr-blur-paused:is(:focus-visible, .kc-focus) {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: 0;
}

/* commentItem.vue */
.kr-comment-actions {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.2rem 0.9rem;
}

.kr-comment-action {
  padding: 0.15rem 0;
  border: 0;
  background: none;
  color: hsl(var(--text-muted));
  font: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}

.kr-comment-action:is(:hover, :focus-visible, .kc-hover, .kc-focus) {
  color: #fff;
  text-decoration: underline;
}

.kr-comment-action.is-danger {
  color: hsl(var(--primary-text));
}

.kr-comment-action:disabled {
  opacity: 0.55;
  cursor: default;
  text-decoration: none;
}

.kr-comment-less {
  padding: 0.2rem 0;
  border: 0;
  background: none;
  color: hsl(var(--text-muted));
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

/* postCommentList.vue .comments-earlier */
.kr-comment-less.kr-earlier {
  padding: 0;
}

.kr-comment-fold {
  padding: 0;
  border: 0;
  background: none;
  color: hsl(var(--text-muted));
  font: inherit;
  font-size: 0.85rem;
  font-style: italic;
  text-align: start;
  cursor: pointer;
}

.kr-comment-less:is(:hover, :focus-visible, .kc-hover, .kc-focus),
.kr-comment-fold:is(:hover, :focus-visible, .kc-hover, .kc-focus) {
  text-decoration: underline;
}

/* postInfoTools.vue */
.kr-post-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  justify-content: space-between;
  gap: 1rem;
  width: 100%;
  color: hsl(var(--primary-light));
}

.kr-post-tools :is(button, a) {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-weight: 700;
  text-decoration: none;
}

.kr-post-tools a:is(:hover, .kc-hover) {
  text-decoration: underline;
}

.kr-post-tools button.post-quality {
  gap: 0.45rem;
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.kr-post-tools button.post-quality:is(:hover, :focus-visible, .kc-hover, .kc-focus) {
  text-decoration: underline;
}

/* syncSummary.vue .sync-settings-link */
.kr-sync-link {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  color: hsl(var(--primary-text));
  font-weight: 700;
  text-decoration: none;
}

.kr-sync-link svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: translate var(--dur-snap) var(--ease-out-soft);
}

.kr-sync-link:is(:hover, .kc-hover) svg {
  translate: 0.15rem 0;
}

/* postInfoFacts.vue .facts-source */
.kr-facts-source {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  color: hsl(var(--primary-light));
  font-weight: 600;
  text-decoration: none;
}

.kr-facts-source:is(:hover, :focus-visible, .kc-hover, .kc-focus) span {
  text-decoration: underline;
}

/* auth.vue .auth-switch a */
.kr-auth-switch {
  font-weight: 700;
  text-decoration: none;
}

/* commentComposer.vue .composer-send */
.button.kr-send img {
  width: 0.9rem;
  height: 0.9rem;
  transform: translateX(0.05rem);
}

.kr-send:disabled img {
  opacity: 0.5;
}

/* index.vue .layout-toggle */
.kr-layout-toggle {
  min-height: var(--size-l);
}

/* tagSearch.vue: the field and its buttons */
.kr-tag-input {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  min-height: 3rem;
  padding-inline: 2px;
  border-radius: 30px;
  background: hsl(var(--neutral-light));
  color: #893637;
  box-shadow: 0 0.5rem 1rem rgb(0 0 0 / 40%);
}

.kr-tag-placeholder {
  flex: 1;
  min-width: 6rem;
}

.kr-tag-field {
  flex: 1;
  min-width: 0;
  width: 0;
  min-height: 2.75rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 1rem;
}

.kr-tag-field::placeholder {
  color: inherit;
}

.kr-icon-button {
  display: inline-grid;
  place-items: center;
  min-width: 2rem;
  min-height: 2rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.kr-exclude {
  flex: none;
  width: 2.75rem;
  height: 2.75rem;
  margin-inline-end: 0.35rem;
  border-radius: 50%;
  transition: background-color var(--dur-snap);
}

.kr-exclude img {
  filter: brightness(0) saturate(100%) invert(27%) sepia(24%) saturate(1800%) hue-rotate(320deg);
  opacity: 0.5;
  transition: opacity var(--dur-snap);
}

.kr-exclude:is(:hover, .kc-hover) {
  background: hsl(var(--compl-background) / 6%);
}

.kr-exclude[aria-pressed='true'] {
  background: hsl(var(--primary-dark) / 20%);
}

.kr-exclude[aria-pressed='true'] img {
  opacity: 1;
}

.kr-exclude:is(:focus-visible, .kc-focus),
.kr-submit:is(:focus-visible, .kc-focus),
.kr-history:is(:focus-visible, .kc-focus) {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: -2px;
}

.kr-history {
  flex: none;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  color: #858585;
}

.kr-history[aria-expanded='true'] {
  background: rgb(0 0 0 / 8%);
}

.kr-history svg {
  width: 1.25rem;
  height: 1.25rem;
}

.kr-submit {
  flex: none;
  width: 2.75rem;
  height: 2.75rem;
}

.kr-submit img {
  scale: -1 1;
  translate: -2.3% 13.2%;
}

/* postInfoTags.vue */
.kr-tag-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  width: 100%;
}

.kr-tag-name {
  flex: 1;
  padding-block: 0.25rem;
  color: hsl(var(--primary-light));
  font-weight: 700;
}

.kr-tag-tools {
  display: flex;
  flex: none;
  gap: 0.1rem;
}

.kr-tag-tool {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: hsl(var(--neutral-light) / 72%);
  font-size: 1.05rem;
  text-decoration: none;
  opacity: 0.8;
  cursor: pointer;
  transition: opacity 150ms, background-color 150ms, color 150ms;
}

.kr-tag-tool::before {
  content: '';
  position: absolute;
  inset: -0.3rem -0.05rem;
}

.kr-tag-row:is(:hover, :focus-within) .kr-tag-tool {
  opacity: 1;
}

.kr-tag-tool:is(:hover, :focus-visible, .kc-hover, .kc-focus) {
  background: var(--layer-hover);
  color: hsl(var(--neutral-light));
}

.kr-tag-tool.is-on {
  opacity: 1;
  background: var(--fill-tint);
  color: hsl(var(--primary-text));
}

/* commentComposer.vue reply chip */
.kr-composer-reply {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin: 0;
  padding: 0.05rem 0.2rem 0.05rem 0.6rem;
  border-radius: 999px;
  background: hsl(var(--compl) / 35%);
  color: hsl(var(--text-muted));
  font-size: 0.75rem;
  font-weight: 600;
}

.kr-composer-reply strong {
  color: #fff;
}

.kr-reply-cancel {
  display: inline-grid;
  place-items: center;
  width: 1.3rem;
  height: 1.3rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: inherit;
  cursor: pointer;
  transition: background-color var(--dur-snap), color var(--dur-snap);
}

.kr-reply-cancel:is(:hover, :focus-visible, .kc-hover, .kc-focus) {
  background: hsl(var(--compl) / 60%);
  color: #fff;
}

.kr-reply-cancel svg {
  width: 0.85rem;
  height: 0.85rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
}

/* syncStatus.vue */
.kr-sync-indicator {
  display: grid;
  place-items: center;
  width: var(--size-l);
  height: var(--size-l);
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--sync-tone);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.kr-sync-indicator :deep(.sync-glyph) {
  width: 1.6rem;
  height: 1.6rem;
  filter: drop-shadow(0 1px 0.35rem hsl(var(--compl-background) / 85%));
  transition: scale var(--dur-snap) var(--ease-out-soft);
}

.kr-sync-indicator:is(:hover, .kc-hover) :deep(.sync-glyph) {
  scale: 1.1;
}

.kr-sync-indicator:is(:active, .kc-press) :deep(.sync-glyph) {
  scale: 0.92;
}

/* viewerOrder.vue */
.kr-order-row {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 2.85rem;
  border-top: 1px solid hsl(var(--line));
  font-size: 0.9rem;
  font-weight: 700;
}

.kr-order-row > span {
  flex: 1;
}

/* albumItems.vue */
.kr-album-tile {
  position: relative;
  width: 7rem;
  height: 7rem;
  border-radius: var(--radius-s);
  background: hsl(var(--compl) / 50%);
}

.kr-remove-item {
  position: absolute;
  top: 0.35rem;
  right: 0.35rem;
  color: hsl(var(--primary-text));
}

.kr-remove-item svg {
  width: 1rem;
  height: 1rem;
}

.kr-remove-item::before {
  content: '';
  position: absolute;
  inset: -0.4rem;
}

/* The header gives its pills their height; here they hug their buttons */
.spec-stage .tanaka-floating-pill {
  height: auto;
}

/* theHeader.vue mode toggles */
.kr-mode-toggles {
  gap: 0.15rem;
  margin: 0.3rem;
  flex-wrap: nowrap;
  min-width: max-content;
}

.kr-mode-activatable {
  padding-inline: 0.85rem;
}

.kr-mode-active {
  --_fill: hsl(var(--neutral-light));
  --_layer: transparent;
  --_lip: var(--lit-inverted-lip);
  --_drop: var(--lit-inverted-drop);
  color: hsl(var(--primary-dark));
}

.has-thumb > .kr-mode-active {
  --_fill: transparent;
  --_lip: transparent;
  --_drop: transparent;
}

/* theMobileInterface.vue */
.kr-mobile-pill {
  font-size: 1.25em;
  padding: 0.4em;
}

.kr-mobile-toggles {
  gap: 0.25rem;
  font-size: 1rem;
}

.kr-mobile-toggles > .button {
  display: grid;
  width: 2.75rem;
  height: 2.75rem;
}

/* tagWiki.vue footer */
.kr-wiki-on {
  --_fill: var(--fill-tint);
  color: hsl(var(--primary-text));
}

/* viewerSettings.vue preview */
.kr-preview {
  display: flex;
  gap: 0.65rem;
  width: 100%;
  padding: 0.65rem;
  border-radius: calc(var(--radius-s) + 0.65rem);
  background: hsl(var(--surface-sunken));
}

.kr-preview-column {
  display: grid;
  gap: 0.4rem;
  width: 6rem;
}

.kr-preview button {
  position: relative;
  min-height: 2.75rem;
  padding: 0.5rem 0.25rem;
  border: none;
  border-radius: var(--radius-s);
  background: hsl(var(--surface));
  color: inherit;
  font-size: 0.75rem;
  font-weight: 700;
}

.kr-preview .kr-preview-stage {
  flex: 1;
  min-height: 6rem;
  background: #100e18;
}

.kr-preview button:is(:hover, .kc-hover, [aria-pressed='true']) {
  box-shadow: inset 0 0 0 2px hsl(var(--primary-light));
}

/* galleryAppearance.vue shape glyphs */
.kr-shape-choice > button {
  min-width: 2.4rem;
}

.kr-glyph-original,
.kr-glyph-square {
  box-sizing: border-box;
  border: 2px solid currentColor;
  border-radius: 3px;
}

.kr-glyph-original {
  width: 0.55rem;
  height: 0.8rem;
}

.kr-glyph-square {
  width: 0.7rem;
  height: 0.7rem;
}

/* viewerSettings.vue and boardSettings.vue segmented */
.kr-seg-tight > button {
  padding-inline: 0.25rem;
  text-transform: capitalize;
}

/* controlsSettings.vue tabs */
.kr-seg-links > a {
  padding-inline: 0.3rem;
  text-transform: capitalize;
}

/* tagSearch.vue .sort-options */
.kr-sort-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
  width: 100%;
}

.kr-sort-options > .chip {
  text-transform: capitalize;
}

/* viewerSettings.vue panel chips */
.kr-panel-chips {
  justify-content: start;
}

.kr-panel-chips > .chip {
  min-height: var(--size-s);
  padding-inline: 0.75rem;
  text-transform: capitalize;
}

/* offlineSettings.vue */
.kr-offline-modes {
  display: grid;
  gap: 0.75rem;
  width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
}

.kr-offline-mode {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.75rem;
  align-items: start;
}

.kr-offline-mode > span {
  display: grid;
  gap: 0.2rem;
  text-transform: capitalize;
}

.kr-offline-mode small {
  color: hsl(var(--text-muted));
  text-transform: none;
}

/* shortcutEditor.vue lookup chip */
.chip.kr-chip-s {
  min-height: var(--size-s);
}

/* theHeader.vue account chip */
.kr-account-chip {
  gap: 0.6rem;
  padding: 0.25rem 1rem 0.25rem 0.25rem;
}

.kr-avatar {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  background: hsl(var(--primary-dark));
}

/* postInfoFacts.vue */
.kr-facts-pill {
  --_fill: hsl(var(--compl) / 45%);
  gap: 0.9rem;
  padding-inline: 0.9rem 0.7rem;
}

.kr-facts-chevron {
  width: 1.1rem;
  height: 1.1rem;
  margin-inline-start: -0.35rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  transition: transform var(--dur-snap, 0.15s);
}

.kr-facts-pill[aria-expanded='true'] .kr-facts-chevron {
  transform: rotate(180deg);
}

/* tagSearch.vue .board-select */
.kr-board-select select {
  appearance: none;
  min-width: 11rem;
  max-width: 100%;
  min-height: var(--size-l);
  padding: 0.45rem 2.6rem 0.45rem 1.1rem;
  border: 0;
  border-radius: 999px;
  background:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23f2e9e9' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")
    no-repeat right 0.9rem center / 0.95rem,
    var(--fill-tonal);
  color: hsl(var(--neutral-light));
  font: inherit;
  font-size: 0.9rem;
  font-weight: 700;
  cursor: pointer;
  transition: box-shadow var(--dur-snap);
}

.kr-board-select select:is(:hover, .kc-hover) {
  box-shadow: inset 0 0 0 100vmax var(--layer-hover), inset 0 0 1em hsl(var(--neutral-light) / 12%);
}

.kr-board-select select:is(:focus-visible, .kc-focus) {
  outline: none;
  box-shadow: 0 0 0 2px var(--ring-gap), 0 0 0 4px hsl(var(--primary-light)), 0 0 1rem 0.3rem hsl(var(--primary-dark) / 45%);
}

/* commentItem.vue quote, and native summaries elsewhere */
.kr-comment-quote {
  color: hsl(var(--text-muted));
}

.kr-comment-quote summary {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.05rem 0.4rem 0.05rem 0.6rem;
  border-radius: 999px;
  background: hsl(var(--compl) / 35%);
  font-size: 0.75rem;
  font-weight: 600;
  list-style: none;
  cursor: pointer;
  transition: background-color var(--dur-snap), color var(--dur-snap);
}

.kr-comment-quote summary::-webkit-details-marker {
  display: none;
}

.kr-comment-quote summary:is(:hover, :focus-visible, .kc-hover, .kc-focus) {
  background: hsl(var(--compl) / 60%);
  color: #fff;
}

.kr-comment-quote summary:is(:focus-visible, .kc-focus) {
  outline: 2px solid hsl(var(--primary-text));
  outline-offset: 2px;
}

.kr-comment-quote svg {
  width: 0.95rem;
  height: 0.95rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  transition: transform var(--dur-snap);
}

.kr-comment-quote[open] svg {
  transform: rotate(180deg);
}

.kr-comment-quote p,
.kr-native-details p {
  margin: 0.3rem 0 0;
  font-size: 0.8rem;
}

.kr-native-details summary {
  color: hsl(var(--text-muted));
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}

/* postInfoActions.vue */
.kr-post-actions {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
  width: min(100%, 22rem);
}

/* profile/preferences.vue */
.kr-pref-nav {
  display: grid;
  gap: 0.3rem;
  width: 100%;
}

.kr-pref-nav > .nav-link {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: var(--size-l);
  padding-inline: 0.8rem;
  border-radius: 999px;
  font-weight: 700;
}

.kr-pref-nav > .nav-link[aria-current] {
  color: hsl(var(--primary-light));
}

/* pins.vue */
.kr-pin-header {
  display: block;
  margin-inline: 0.4rem;
  padding: 0.55rem 0.85rem;
  border-radius: var(--radius-s);
}

/* commandPalette.vue */
.kr-palette {
  position: relative;
  padding-block-end: 0.35rem;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  box-shadow: var(--popout-shadow);
}

.kr-palette-field {
  box-sizing: border-box;
  width: 100%;
  min-height: 0;
  padding: 1rem 1.15rem;
  border: 0;
  border-bottom: 1px solid hsl(var(--line));
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 1.05rem;
  outline: none;
}

.kr-palette-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-height: 2.4rem;
  margin: 0.35rem 0.5rem 0;
  padding: 0.3rem 0.65rem;
  border-radius: var(--radius-s);
  cursor: pointer;
}

.kr-palette-row kbd:first-of-type {
  margin-inline-start: auto;
}

.kr-palette-row.is-active {
  background: var(--layer-press);
}

/* tagSearch.vue .tag-suggestions */
.kr-suggestions {
  margin: 0;
  padding: 0.4rem;
  list-style: none;
  border-radius: var(--radius-s);
  background: hsl(var(--compl-background) / 70%);
}

.kr-suggestions button {
  width: 100%;
  min-height: var(--size-m);
  padding: 0.45rem 0.6rem;
  border: 0;
  border-radius: var(--radius-s);
  background: transparent;
  font-weight: 600;
  text-align: start;
  transition: box-shadow var(--dur-snap);
}

.kr-suggestions small {
  display: block;
  color: hsl(var(--text-muted));
}

.kr-suggestions button:is([aria-selected='true'], .kc-hover) {
  box-shadow: inset 0 0 0 100vmax var(--layer-hover);
}

/* tagWiki.vue .artist-links */
.kr-artist-links {
  display: grid;
  gap: 0.15rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kr-artist-links a {
  display: grid;
  grid-template-columns: 4.5rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  min-height: var(--size-m);
  padding-inline: 0.75rem;
  border-radius: var(--radius-s);
  color: inherit;
  text-decoration: none;
  transition: background-color 150ms;
}

.kr-artist-links a:is(:hover, :focus-visible, .kc-hover, .kc-focus) {
  background: var(--layer-hover);
}

.kr-artist-links img {
  width: 0.9rem;
  height: 0.9rem;
  opacity: 0.6;
}

/* tagSearch.vue .unit-field */
.kr-unit-field {
  position: relative;
  display: block;
}

.kr-unit-field input {
  padding-inline-end: 2.5rem;
  -moz-appearance: textfield;
}

.kr-unit-field input::-webkit-inner-spin-button,
.kr-unit-field input::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.kr-unit-field span {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0.95rem;
  display: grid;
  place-items: center;
  color: hsl(var(--text-muted));
  font-size: 0.85rem;
  pointer-events: none;
}

/* albums/index.vue and albums/[id].vue */
.kr-create-album {
  display: flex;
  gap: 0.6rem;
}

.kr-create-album input {
  flex: 1;
  min-width: 0;
  border-radius: 999px;
  padding-inline: 1.15rem;
}

.kr-share-link {
  flex: 1 1 10rem;
  min-height: 2.25rem;
  padding-block: 0.4rem;
  font-size: 0.85rem;
}

/* commentComposer.vue */
.kr-composer {
  --send-inset: 0.25rem;
  position: relative;
}

.kr-composer-field {
  display: block;
  min-height: calc(var(--size-s) + 2 * var(--send-inset));
  max-height: 14rem;
  padding-block: calc((var(--size-s) + 2 * var(--send-inset) - 2px - 1.5em) / 2);
  padding-inline: 0.85rem calc(var(--size-s) + var(--send-inset) + 0.5rem);
  border-radius: calc(var(--size-s) / 2 + var(--send-inset));
  font-size: 0.85rem;
  line-height: 1.5;
  resize: none;
  field-sizing: content;
}

.kr-composer-send {
  position: absolute;
  inset-block-end: var(--send-inset);
  inset-inline-end: var(--send-inset);
}

/* shortcutEditor.vue */
.kr-tools,
.kr-search,
.kr-keys,
.kr-capture,
.kr-key {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.kr-tools {
  flex-wrap: wrap;
  padding: 0.75rem;
  border-radius: calc(var(--size-l) / 2 + 0.75rem);
  background: var(--fill-glass);
}

.kr-search {
  flex: 1 1 16rem;
  min-width: 0;
  padding: 0.375rem 0.375rem 0.375rem 0.9rem;
  border-radius: 999px;
  background: hsl(var(--surface));
}

.kr-search:is(:focus-within, :has(.kc-focus)) {
  outline: 2px solid hsl(var(--primary-light));
}

.kr-search input {
  min-width: 0;
  min-height: var(--size-s);
  padding: 0;
  border: 0;
  background: none;
  outline: none;
  box-shadow: none;
  font-size: 0.9rem;
}

.kr-search .chip {
  max-width: calc(100% - 4rem);
  overflow: hidden;
}

.kr-search > :last-child {
  margin-left: auto;
  flex: none;
}

.kr-key,
.kr-capture {
  gap: 0.2rem;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
}

.kr-key {
  min-height: 2.1rem;
  border-radius: 0.45rem;
}

.kr-keys kbd,
.kr-key kbd {
  --key-size: 1.85rem;
  font-size: 0.8rem;
}

.kr-key:disabled {
  color: hsl(var(--text-muted));
}

.kr-key:is(:hover, .kc-hover):enabled kbd {
  color: hsl(var(--primary-light));
}

.kr-add {
  font-size: 1.2rem;
}

.kr-capture {
  justify-content: center;
  min-height: 5rem;
  border-radius: var(--radius-s);
  background: var(--fill-track);
  color: hsl(var(--primary-text));
}

.kr-capture kbd {
  --key-size: 2.4rem;
  font-size: 1.1rem;
}

/* galleryAppearance.vue slider */
.kr-slider {
  --thumb: 1rem;
  position: relative;
  padding-block-end: 0.6rem;
}

.kr-stops {
  position: absolute;
  inset: auto calc(var(--thumb) / 2) 0;
  height: 0.3rem;
  pointer-events: none;
}

.kr-stops i {
  position: absolute;
  left: calc(var(--stop) / 10 * 100%);
  width: 0.3rem;
  height: 0.3rem;
  margin-left: -0.15rem;
  border-radius: 50%;
  background: hsl(var(--neutral-light) / 28%);
  transition: background-color var(--dur-snap), scale var(--dur-snap);
}

.kr-stops i.is-current {
  background: hsl(var(--primary-light));
  scale: 1.35;
}

/* controlsSettings.vue sensitivity */
.kr-sensitivity {
  display: flex;
  align-items: center;
  gap: 1rem;
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}

.kr-sensitivity input {
  accent-color: hsl(var(--primary-light));
}

/* postColumnHandle.vue */
.kr-handle-demo {
  position: relative;
  display: flex;
  justify-content: center;
  width: 100%;
  height: 5rem;
  background: linear-gradient(90deg, hsl(var(--compl-dark)) 0 calc(50% - 0.5rem), transparent 0 calc(50% + 0.5rem), hsl(var(--compl-dark)) 0);
}

.kr-column-handle {
  position: relative;
  width: 1.25rem;
  height: 100%;
  cursor: col-resize;
  touch-action: none;
  outline: none;
}

.kr-column-handle::after {
  content: '';
  position: absolute;
  inset-block: 0;
  inset-inline: calc(50% - 1.5px);
  border-radius: 1.5px;
  background: hsl(var(--primary-light) / 70%);
  opacity: 0;
  transition: opacity 150ms;
}

.kr-column-handle:is(:hover, :focus-visible, .kc-hover, .kc-focus)::after {
  opacity: 1;
}

/* Focus looks, drawn statically */
.kr-focus-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
  gap: 1.5rem 1rem;
  width: 100%;
}

.kr-focus-grid figure {
  display: grid;
  justify-items: center;
  gap: 0.6rem;
  margin: 0;
}

.kr-focus-grid figcaption {
  color: hsl(var(--text-muted));
  font-size: 0.72rem;
}

.kr-focus-box {
  display: inline-grid;
  place-items: center;
  min-width: 6rem;
  min-height: var(--size-m);
  padding-inline: 0.9rem;
  border-radius: 999px;
  background: var(--fill-tonal);
  font-size: 0.8rem;
  font-weight: 700;
}

.kr-f-core { box-shadow: 0 0 0 2px var(--ring-gap), 0 0 0 4px hsl(var(--primary-light)), 0 0 1rem 0.3rem hsl(var(--primary-dark) / 45%); }
.kr-f-global { outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; }
.kr-f-inset { outline: 2px solid hsl(var(--primary-light)); outline-offset: -2px; }
.kr-f-zero { outline: 2px solid hsl(var(--primary-light)); outline-offset: 0; }
.kr-f-text { outline: 2px solid hsl(var(--primary-text)); outline-offset: 2px; }
.kr-f-tile { border-radius: 0.5rem; outline: 3px solid hsl(var(--accent)); outline-offset: -3px; }
.kr-f-field { border-radius: var(--radius-s); background: hsl(var(--surface-sunken) / 80%); box-shadow: inset 0 0 0 1px hsl(var(--primary-light)); outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; }
.kr-f-wrap { outline: 2px solid hsl(var(--primary-light)); outline-offset: 0; background: hsl(var(--surface)); }
</style>

<style>
/* Forced states (pages/kitchen/controls.vue): mirrors of the hover, press and
   focus rules for the core classes in base.css, and the global focus outline
   for everything else. Kept unscoped so they reach live components. */
.spec-stage :where(.kc-focus) {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: 2px;
}

.spec-stage :is(.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link, .list-row).kc-hover:not(:disabled) {
  --_layer: var(--layer-hover);
  --_halo: hsl(var(--neutral-light) / 12%);
}

.spec-stage :is(.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link, .list-row).kc-hover:not(:disabled, [aria-checked='true'], [role='tab'][aria-selected='true'], [aria-current]:not([aria-current='false']))::after {
  opacity: 1;
}

.spec-stage :is(.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link).kc-press:not(:disabled) {
  --_layer: var(--layer-press);
  transform: scale(0.95);
}

.spec-stage .list-row.kc-press {
  --_layer: var(--layer-press);
}

.spec-stage :is(.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link).kc-focus {
  outline: none;
  --_gap: var(--ring-gap);
  --_ring: hsl(var(--primary-light));
  --_ring-glow: hsl(var(--primary-dark) / 45%);
}

.spec-stage :is([aria-checked='true'], [role='tab'][aria-selected='true'], [aria-current]:not([aria-current='false'])):is(.kc-hover, .kc-press) {
  --_layer: transparent;
  --_halo: transparent;
  transform: none;
}

.spec-stage .button-primary.kc-hover:not(:disabled) {
  --g-top: hsl(var(--lux));
  --g-bot: hsl(4deg 80% 64%);
}

/* Base fields focus with their border and the global outline */
.spec-stage :where(input:not([type='checkbox'], [type='radio'], [type='range']), select, textarea).kc-focus {
  border-color: hsl(var(--primary-light));
  background-color: hsl(var(--surface-sunken) / 80%);
}

html.no-lighting .spec-stage :is(.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link, .list-row).kc-focus {
  --_ring-glow: transparent;
}

/* Boxes: every control's border box */
.kc-boxes :is(button, a, input, select, textarea, summary, kbd, [role='option'], [role='separator']) {
  outline: 1px dashed hsl(var(--aer) / 75%) !important;
  outline-offset: 0 !important;
}
</style>
