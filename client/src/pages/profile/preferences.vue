<route>
name: profile/preference
meta:
  title: Preferences
  requiresAuth: false
</route>

<script setup lang="ts">
import { morphPath } from '@/modules/morphPath'
import { reduceMotion } from '@/modules/interfaceSettings'
import { spring, easeInQuad } from '@/modules/motion'
import { windKey } from '@/modules/windKey'
import { preferenceSection, sections } from '@/modules/settingsNavigation'
import { computed, defineAsyncComponent, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useRoute } from 'vue-router'

const InterfaceSettings = defineAsyncComponent(() => import('@/components/interfaceSettings.vue'))
const ViewerSettings = defineAsyncComponent(() => import('@/components/viewerSettings.vue'))
const ContentSettings = defineAsyncComponent(() => import('@/components/contentSettings.vue'))
const AccountSettings = defineAsyncComponent(() => import('@/components/accountSettings.vue'))
const PrivacySettings = defineAsyncComponent(() => import('@/components/privacySettings.vue'))
const BoardSettings = defineAsyncComponent(() => import('@/components/boardSettings.vue'))
const WebhookSettings = defineAsyncComponent(() => import('@/components/webhookSettings.vue'))
const OfflineSettings = defineAsyncComponent(() => import('@/components/offlineSettings.vue'))
const ControlsSettings = defineAsyncComponent(() => import('@/components/controlsSettings.vue'))

const route = useRoute()
const compact = useMediaQuery('(max-width: 1024px)')
const selected = computed(() => preferenceSection(route.hash))
const current = computed(() => selected.value ?? sections[0])
const profileSpring = spring(1, 100, 60, 20)

function cycleCards(icon: SVGSVGElement) {
  const duration = 700
  // The drawing is already tilted -15 degrees, centred at (12, 10).
  const pose = (x: number, y: number, angle: number, offset: number) => ({
    transform: `translate(${x}px, ${y}px) rotate(${angle}deg)`, offset, easing: 'ease-in-out'
  })
  const front = pose(0, 0, 0, 0)
  const back = pose(0, 4, 15, 0)
  const above = pose(3, -6, 8, .48)
  const below = pose(-2, 10, 12, .48)
  // Swap the drawing order while the cards are clear of each other.
  const top = [front, above, { ...below }, pose(-1, 0, -3, .86), { ...front, offset: 1 }]
  const bottom = [back, below, { ...above }, { ...back, offset: 1 }]
  icon.querySelectorAll('.front-card').forEach(el => el.animate(top, duration))
  icon.querySelector('.back-card')?.animate(bottom, duration)

}

function animateCapture(ball: Element) {
  // Rolling without slipping: distance = radius × angle in radians.
  const roll = (degrees: number, offset: number) => ({
    transform: `translateX(${10 * degrees * Math.PI / 180}px) rotate(${degrees}deg)`,
    offset, easing: 'ease-in-out'
  })
  const beat = 620
  const button = ball.querySelector('circle')
  for (const [index, direction] of [1, -1, 1].entries()) {
    const timing = { duration: 420, delay: index * beat }
    ball.animate([
      roll(0, 0), roll(22 * direction, .28), roll(-12 * direction, .66), roll(0, 1)
    ], timing)
    button?.animate({ opacity: [0, 1, .7, 0] }, timing)
  }

  const click = 3 * beat
  button?.animate({ opacity: [0, 1, 0] }, { delay: click, duration: 220 })
  ball.parentElement?.querySelectorAll('.spark').forEach((star, index) => {
    const x = (index - 1) * 11
    const y = index === 1 ? -5 : 0
    star.animate([
      { transform: 'translate(12px, 3px) scale(0)', opacity: 0, easing: 'ease-out' },
      { transform: `translate(${12 + x * .8}px, ${y}px) scale(1)`, opacity: 1, offset: .42 },
      { transform: `translate(${12 + x}px, ${y - 2}px) scale(.25)`, opacity: 0 }
    ], { delay: click + 80, duration: 480 })
  })
}

function animatePrivacy(face: Element) {
  // Only slice the image during interference, keeping the resting outline seamless.
  const bands = face.querySelectorAll('.band')
  for (const delay of [0, 980]) {
    const timing = { delay, duration: 240, easing: 'steps(4, end)' }
    face.querySelector('.signal')?.animate({ opacity: [0, 0] }, timing)
    bands.forEach((band, index) => {
      const shift = [2, -3, 1, -2, 3][index] * (delay ? -1 : 1)
      band.animate([1, -.65, .35, -.2, 0].map(amount => ({
        transform: `translateX(${shift * amount}px)`, opacity: 1
      })), timing)
    })
  }
  const laugh = { delay: 240, duration: 370, iterations: 2, easing: 'ease-in-out' }
  face.querySelector('.smile')?.animate({
    transform: ['scale(1)', 'translateY(-.25px) scale(1.2, 1.22)', 'scale(1)']
  }, laugh)
  face.querySelector('.eyes')?.animate({
    transform: ['translateY(0)', 'translateY(-.55px)', 'translateY(0)']
  }, laugh)
}

// A local copy lets us bend the original paths without animating other sprite users.
function mountKey(el: unknown) {
  if (!(el instanceof SVGGElement) || el.childElementCount) return
  const key = document.getElementById('icon-preferences-account')
  key?.querySelectorAll('path').forEach(path => el.append(path.cloneNode()))
}

function animateKey(icon: SVGSVGElement) {
  const duration = 1800
  const lift = (y: number, offset: number) => ({
    transform: `translateY(${y}px)`, offset, easing: 'ease-in-out'
  })
  const clock = icon.querySelector('.flying-key')!.animate([
    lift(0, 0), lift(-1, .14), lift(-3.6, .32), lift(-2.6, .46),
    lift(-4.3, .64), lift(0, 1)
  ], duration)
  // Both outlines and translucent fills use absolute coordinate pairs in
  // the wings. Leave the centre untouched and bend more towards the tips.
  icon.querySelectorAll('.flying-key > path:not([stroke]):not(.key-light)').forEach(path => {
    morphPath(path, clock, drawing => {
      const beat = (height: number, offset: number) => {
        const bent = drawing.replace(/([\d.]+) ([\d.]+)/g, (pair, x, y) => {
          const reach = Math.max(0, Math.abs(Number(x) - 12) - 6) / 4.65
          return reach ? `${x} ${Number(y) + height * reach}` : pair
        })
        return { d: bent, offset }
      }
      return [
        beat(0, 0), beat(-2.6, .12), beat(3, .25), beat(-2.6, .44),
        beat(3, .57), beat(-.7, .79), beat(0, 1)
      ]
    }, true)
  })
  icon.querySelector('.key-light')?.animate({ opacity: [0, 1, 0] }, { delay: 960, duration: 620 })
}

function animateWebhooks(icon: SVGSVGElement) {
  // Copland OS core pulses a signal outward through the flanking arcs and
  // pings the three satellite nodes in a clockwise Wired relay.
  icon.querySelector('.core')?.animate([
    { transform: 'scale(1)', easing: 'ease-in' },
    { transform: 'scale(0.55)', offset: .18, easing: 'ease-out' },
    { transform: 'scale(1.38)', offset: .45, easing: 'ease-in-out' },
    { transform: 'scale(1)' }
  ], { duration: 540 })

  icon.querySelector('.pulse')?.animate([
    { transform: 'scale(0.9)', opacity: 0, strokeWidth: 1.5, easing: 'ease-out' },
    { transform: 'scale(1.6)', opacity: .75, strokeWidth: 1.1, offset: .22, easing: 'ease-out' },
    { transform: 'scale(4.6)', opacity: 0, strokeWidth: 0.35 }
  ], { delay: 90, duration: 760 })

  const flare = (dx: number) => [
    { transform: 'translateX(0)', easing: 'ease-out' },
    { transform: `translateX(${dx}px)`, offset: .38, easing: 'ease-in-out' },
    { transform: 'translateX(0)' }
  ]
  icon.querySelector('.eye-left')?.animate(flare(-1.45), { delay: 140, duration: 560 })
  icon.querySelector('.eye-right')?.animate(flare(1.45), { delay: 140, duration: 560 })

  const nodes: [string, string, number][] = [
    ['.node-top', 'translateY(-1.25px)', 220],
    ['.node-right', 'translate(1.1px, 0.65px)', 350],
    ['.node-left', 'translate(-1.1px, 0.65px)', 480]
  ]
  for (const [selector, shift, delay] of nodes) {
    icon.querySelector(selector)?.animate([
      { transform: 'translate(0, 0) scale(1)', easing: 'ease-out' },
      { transform: `${shift} scale(1.65)`, offset: .4, easing: 'ease-in-out' },
      { transform: 'translate(0, 0) scale(1)' }
    ], { delay, duration: 480 })
  }
}

function animatePreference(event: MouseEvent) {
  if (compact.value || reduceMotion() || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  const icon = (event.currentTarget as HTMLElement).querySelector('svg')
  if (!icon) return
  const grip = icon.querySelector('.grip')
  const profile = icon.querySelector('.profile')
  const scan = icon.querySelector('.scan')
  const steam = icon.querySelector('.steam')
  const cards = icon.classList.contains('cards')
  const ball = icon.querySelector('.ball')
  const face = icon.classList.contains('privacy')
  const key = icon.classList.contains('account-key')
  const copland = icon.classList.contains('copland')
  if (!grip && !profile && !scan && !steam && !cards && !ball && !face && !key && !copland) return
  icon.getAnimations({ subtree: true }).forEach(animation => animation.cancel())
  if (key) animateKey(icon)
  else if (copland) animateWebhooks(icon)
  else if (face) animatePrivacy(icon)
  else if (ball) animateCapture(ball)
  else if (cards) cycleCards(icon)
  else if (grip) windKey(grip)
  else if (steam) {
    // Let the gap open slowly, then cut it off with a fresh puff from below.
    const duration = 1900
    const drift = (x: number, y: number) => `translate(${x}px, ${y}px)`
    steam.animate([
      { transform: drift(0, 0), opacity: 1, easing: 'ease-in-out' },
      { transform: drift(6, -1), opacity: .8, offset: .43 },
      { transform: drift(9, -2), opacity: 0, offset: .51 },
      { transform: drift(9, -2), opacity: 0 }
    ], duration)
    icon.querySelector('.wisp')?.animate([
      { transform: drift(0, 0), easing: 'ease-in-out' },
      { transform: drift(-4, -2), offset: .45, easing: 'ease-out' },
      { transform: drift(1, -3), offset: .64, easing: 'ease-in-out' },
      { transform: drift(0, 0) }
    ], duration)
    icon.querySelector('.curl')?.animate([
      { transform: drift(0, 0), opacity: 1 },
      { transform: drift(-3, -5), opacity: 0, offset: .4 },
      { transform: drift(1, 3), opacity: 0, offset: .64 },
      { transform: drift(0, 0), opacity: 1 }
    ], duration)
    icon.querySelector('.fresh-steam')?.animate([
      { transform: drift(0, 15), opacity: 0 },
      { transform: drift(0, 15), opacity: 1, strokeWidth: 1.5, offset: .37, easing: 'ease-out' },
      { transform: 'scale(1.3)', strokeWidth: 1.5 / 1.3, opacity: 1, offset: .61, easing: 'ease-in-out' },
      { transform: drift(0, 0), opacity: 1 }
    ], duration)
  } else if (scan) {
    const duration = 1600
    scan.animate([
      { opacity: 0, transform: 'translateY(7px)' },
      { opacity: 1, transform: 'translateY(8px)', offset: .15 },
      { opacity: 1, transform: 'translateY(18px)', offset: .7 },
      { opacity: 0, transform: 'translateY(20px)', offset: .76 },
      { opacity: 0, transform: 'translateY(20px)' }
    ], duration)
    icon.querySelector('.lens-light')?.animate([
      { opacity: 0 }, { opacity: .2, offset: .15 }, { opacity: .08, offset: .72 },
      { opacity: .75, offset: .8 }, { opacity: 0 }
    ], duration)
  } else if (profile) {
    const close = 300
    const swipe = 660
    const open = profileSpring.duration * 2
    const duration = close + swipe + open
    const closed = close / duration
    const arrived = (close + swipe) / duration
    profile.animate([
      { transform: 'scale(1)', opacity: 1, easing: easeInQuad },
      { transform: 'scale(.5)', opacity: 0, offset: closed },
      { transform: 'scale(.5)', opacity: 0, offset: arrived, easing: profileSpring.easing },
      { transform: 'scale(1)', opacity: 1 }
    ], duration)
    // The original outline stops where the profile overlaps the post.
    icon.querySelectorAll('.post-corner').forEach(corner => corner.animate([
      { opacity: 0 }, { opacity: 1, offset: closed },
      { opacity: 1, offset: arrived, easing: profileSpring.easing }, { opacity: 0 }
    ], duration))
    icon.querySelector('.posts')?.animate(
      { transform: ['translateX(0)', 'translateX(-24px)'] },
      { delay: close, duration: swipe, easing: 'ease-in-out' }
    )
  }
}

watch(() => [selected.value?.hash, current.value.hash], () => {
  if (window.scrollY > 0) {
    window.scrollTo({ top: 0, behavior: reduceMotion() ? 'instant' : 'smooth' })
  }
})
</script>

<template>
  <article class="page page-wide preferences">
    <header class="page-header">
      <BackButton v-if="compact && selected" :to="{ name: 'profile/preference', hash: '' }" label="Preferences" />
      <h1 class="page-title grad-type">{{ compact && selected ? selected.label : 'Preferences' }}</h1>
    </header>
    <nav v-if="!compact || !selected" v-thumb:sun-start="'[aria-current]'" aria-label="Preferences" data-spotlight>
      <RouterLink v-for="item in sections" :key="item.hash" class="nav-link" active-class="" exact-active-class=""
        @click="animatePreference"
        :to="{ name: 'profile/preference', hash: item.hash }"
        :aria-current="!compact && current === item ? 'location' : undefined">
        <svg v-if="item.hash === '#controls'" class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <use href="#controls-shaft" />
          <use class="grip" href="#controls-grip" />
        </svg>
        <svg v-else-if="item.hash === '#interface'" class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <use href="#interface-pill" />
          <g class="posts">
            <g v-for="x in [0, 24]" :key="x" :transform="`translate(${x} 0)`">
              <use href="#interface-post" />
              <path class="post-corner" d="M11.89 7H15a4 4 0 0 1 4 4v4.75" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0" />
            </g>
          </g>
          <use class="profile" href="#interface-profile" />
        </svg>
        <svg v-else-if="item.hash === '#viewer'" class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <use href="#icon-preferences-viewer" />
          <g mask="url(#viewer-lens-mask)">
            <rect class="lens-light" width="24" height="24" fill="currentColor" opacity="0" />
            <path class="scan" d="M1 0H17" stroke="currentColor" stroke-width="1.5" opacity="0" />
          </g>
        </svg>
        <svg v-else-if="item.hash === '#content'" class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <clipPath id="steam-window"><use href="#content-frame" /></clipPath>
          <g clip-path="url(#steam-window)">
            <use class="wisp" href="#content-wisp" />
            <use class="curl" href="#content-curl" />
            <use class="steam" stroke-width="1.5" href="#content-steam" />
            <use class="fresh-steam" href="#content-steam" opacity="0" />
          </g>
          <use href="#content-frame" />
        </svg>
        <svg v-else-if="item.hash === '#boards'" class="icon cards" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <mask id="behind-card" maskUnits="userSpaceOnUse" x="-12" y="-12" width="48" height="48">
            <rect x="-12" y="-12" width="48" height="48" fill="white" />
            <use class="front-card" href="#school-id-outline" fill="black" />
          </mask>
          <g mask="url(#behind-card)">
            <use class="back-card" href="#school-id" />
          </g>
          <use class="front-card" href="#school-id" />
        </svg>
        <svg v-else-if="item.hash === '#webhooks'" class="icon copland" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <use href="#webhooks-base" />
          <circle class="pulse" cx="12" cy="10" r="2" stroke="currentColor" stroke-width="1.5" opacity="0" />
          <use class="core" href="#webhooks-center" />
          <use class="eye-left" href="#webhooks-eye-left" />
          <use class="eye-right" href="#webhooks-eye-right" />
          <use class="node-top" href="#webhooks-top" />
          <use class="node-right" href="#webhooks-right" />
          <use class="node-left" href="#webhooks-left" />
        </svg>
        <svg v-else-if="item.hash === '#offline'" class="icon capture" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <g class="ball">
            <use href="#icon-preferences-data" />
            <circle cx="12" cy="12" r="2.28" fill="currentColor" opacity="0" />
          </g>
          <path v-for="i in 3" :key="i" class="spark" fill="currentColor" opacity="0"
            d="M0 -3 0.9 -0.9 3 0 0.9 0.9 0 3 -0.9 0.9 -3 0 -0.9 -0.9Z" />
        </svg>
        <svg v-else-if="item.hash === '#privacy'" class="icon privacy" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <g class="signal">
            <use href="#privacy-outline" />
            <use class="smile" href="#privacy-smile" />
            <use class="eyes" href="#privacy-eyes" />
          </g>
          <use v-for="i in 5" :key="i" href="#icon-preferences-privacy" class="band" opacity="0"
            :style="{ clipPath: `inset(${(i - 1) * 20}% 0 ${(5 - i) * 20}% 0)` }" />
        </svg>
        <svg v-else-if="item.hash === '#account'" class="icon account-key" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <g :ref="mountKey" class="flying-key" />
        </svg>
        <Icon v-else :name="item.icon" thickness="1.6" />
        {{ item.label }}
      </RouterLink>
    </nav>
    <div v-if="!compact || selected" class="content">
      <InterfaceSettings v-if="current.hash === '#interface'" />
      <ControlsSettings v-else-if="current.hash === '#controls'" />
      <ViewerSettings v-else-if="current.hash === '#viewer'" />
      <ContentSettings v-else-if="current.hash === '#content'" />
      <AccountSettings v-else-if="current.hash === '#account'" />
      <PrivacySettings v-else-if="current.hash === '#privacy'" />
      <BoardSettings v-else-if="current.hash === '#boards'" />
      <WebhookSettings v-else-if="current.hash === '#webhooks'" />
      <OfflineSettings v-else-if="current.hash === '#offline'" />
    </div>
  </article>
</template>

<style scoped>
.preferences {
  display: grid;
  grid-template-columns: 15rem minmax(0, 1fr);
  column-gap: var(--space-6);
  align-items: start;
}
.content > :is(#boards, #offline, .preferences-panel) { max-width: 48rem; }
.page-header { grid-column: 1 / -1; }
nav {
  display: grid;
  gap: var(--space-1);
  position: sticky;
  top: calc(var(--header-bottom) + 1rem);
}
.nav-link {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  /* Room at the start for the sun of the current section */
  padding-inline: 1.6rem 0.8rem;
  min-height: var(--size-l);
  font-weight: 700;
  border-radius: 999px;
}
.icon { width: 1.4rem; height: 1.4rem; }
.fresh-steam { stroke-width: 1.5; transform-origin: 22px 22px; }
.smile { transform-origin: 10.5px 14.3px; }
.cards, .capture, .privacy, .account-key, .copland { overflow: visible; }
.copland .core, .copland .pulse { transform-origin: 12px 10px; }
.copland .node-top { transform-origin: 12px 2px; }
.copland .node-right { transform-origin: 22px 15.5px; }
.copland .node-left { transform-origin: 2px 15.5px; }
.ball { transform-origin: 12px 12px; }
.back-card { transform: translate(0, 4px) rotate(15deg); }
.front-card, .back-card { transform-origin: 12px 10px; }
.grip { transform-origin: 12.996px 11.076px; }
.icon:has(.posts) { overflow: hidden; }
.profile { transform-origin: 22px 2px; }
/* The sun identifies the section beside the menu. Keep its heading for
   screen readers and leave nested dialog and card headings visible. */
@media (width > 1024px) {
  .content > section :deep(> .section-title),
  .content > section :deep(> .page-title-row > .section-title) {
    position: absolute;
    clip-path: inset(50%);
    margin: 0;
  }
  .content > section :deep(> .page-title-row),
  .content > section :deep(> .section-title + :is(h3, .panel)) {
    margin-top: var(--space-2);
  }
}

@media (max-width: 1024px) {
  .content > section :deep(> .section-title),
  .content > section :deep(> .page-title-row > .section-title) { display: none; }
  .content > section :deep(> .page-title-row),
  .content > section :deep(> .section-title + :is(h3, .panel)) { margin-top: 0; }
  .preferences { grid-template-columns: minmax(0, 1fr); }
  nav { position: relative; top: 0; }
  .nav-link { min-height: 3.25rem; font-size: var(--type-heading); }
}
</style>
