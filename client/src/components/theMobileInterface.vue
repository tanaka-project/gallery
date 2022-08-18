<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, computed, watch } from 'vue'
import anime, { AnimeInstance } from 'animejs'
import { storeToRefs } from 'pinia'
import { useUiStore, Mode } from '@/stores/ui'

import { Home, Search } from '@/components/panels'

const uiState = useUiStore()
const { isOpen } = storeToRefs(uiState)
const activePanel = computed(() =>
  uiState.activePanelMode === Mode.Search ? Search : Home
)

const chrome = ref<HTMLElement>()
const container = ref<HTMLElement>()

const swipeCloseVelocity = -20
const swipeReboundVelocity = -10
const proximityCloseDistance = 50

// LERP
const lerpAlpha = 0.3
let tLerpTarget = 0
let lerping = false
function tLerp(el: HTMLElement) {
  lerping = true
  const current = parseInt(anime.get(el, 'translateY') as string)
  const next = (1 - lerpAlpha) * current + lerpAlpha * tLerpTarget
  anime.set(el, { translateY: next, translateX: '-50%' })
  if (Math.abs(tLerpTarget - current) < 1) {
    anime.set(el, { translateY: tLerpTarget, translateX: '-50%' })
    lerping = false
    return
  }
  requestAnimationFrame(() => tLerp(el))
}

let scrollAni: AnimeInstance
let rebounding = false
function animatePanel(isOpen: boolean, callback?: () => void) {
  const c = container.value
  if (!c) throw new Error('container is not set')
  if (isOpen) {
    anime({
      targets: c,
      scrollTop: [
        proximityCloseDistance + 1,
        c.getBoundingClientRect().height / 2
      ],
      translateY: '0%',
      easing: 'easeOutExpo',
      duration: 500
    })
  } else {
    rebounding = false
    if (scrollAni) scrollAni.pause()
    anime({
      targets: c,
      scrollTop: 0,
      translateY: '100%',
      easing: 'easeInQuad',
      duration: 100,
      complete() {
        anime.set(c, { scrollTop: 0 })
        if (callback) callback()
      }
    })
  }
}

watch(isOpen, (v) => {
  animatePanel(v)
  if (v) {
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = 'auto'
  }
})

onMounted(() => {
  const ui = chrome.value
  if (!ui) throw new Error('UI chrome not found')
  // get hold of elements
  const container = ui.querySelector<HTMLElement>('.panel-container')
  const panel = ui.querySelector<HTMLElement>('.panel')
  const toggle = ui.querySelector<HTMLElement>('.nav-pill')
  if (!container || !panel || !toggle) throw new Error('UI bits not found')
  //
  const tstyle = getComputedStyle(toggle)
  //
  // set up panel full-width animation
  const panelAnimationProps = {
    w: '95%',
    br: '20px',
    gs: '10%'
  }
  const ani = anime({
    targets: panelAnimationProps,
    w: '100%',
    br: '0px',
    gs: '100%',
    easing: 'easeInSine',
    autoplay: false,
    update() {
      for (const [key, value] of Object.entries(panelAnimationProps)) {
        ui.style.setProperty(`--${key}`, value)
      }
    }
  })
  //
  // set up scroll handler
  let touch = false
  container.addEventListener('touchstart', () => {
    touch = true
  })
  container.addEventListener('touchend', () => {
    const ch = container.getBoundingClientRect().height
    touch = false
    if (
      container.scrollTop < ch / 2 &&
      uiState.mode != Mode.Closed &&
      !rebounding
    ) {
      rebounding = true
      scrollAni = anime({
        targets: container,
        scrollTop: ch / 2,
        complete() {
          rebounding = false
        }
      })
    }
  })
  //
  let lastTop = 0
  let touchScroll = false
  container.addEventListener(
    'scroll',
    () => {
      const ch = container.getBoundingClientRect().height
      const currentTop = container.scrollTop
      const velocity = currentTop - lastTop
      lastTop = currentTop
      if (touch) {
        touchScroll = true
        if (scrollAni && scrollAni.began) {
          scrollAni.pause()
          rebounding = false
        }
      }
      // panel width handler
      const top = 200
      const topDist = -(container.scrollTop - panel.offsetTop)
      const scrolled = top - topDist
      const progress = Math.max(0, Math.min(1, (1 / top) * scrolled))
      ani.seek(progress * ani.duration)
      // pill handler
      const pillStartMargin = parseInt(
        tstyle.getPropertyValue('margin-block-start')
      )
      const pillEndMargin = parseInt(
        tstyle.getPropertyValue('margin-block-end')
      )
      const pillHeight = parseInt(tstyle.getPropertyValue('height'))
      const pillTargetTop =
        -container.scrollTop + pillEndMargin + pillHeight / 2
      tLerpTarget = Math.max(
        -ch + pillStartMargin + pillHeight + pillEndMargin,
        Math.min(0, pillTargetTop)
      )
      if (!lerping) tLerp(toggle)
      //
      // close handler
      if (
        ((container.scrollTop <= ch / 2 &&
          velocity <= swipeCloseVelocity &&
          touchScroll &&
          touch == false) ||
          container.scrollTop <= proximityCloseDistance) &&
        uiState.mode != Mode.Closed
      ) {
        uiState.mode = Mode.Closed
        touchScroll = false
        if (scrollAni) scrollAni.pause()
        animatePanel(false)
      }
      //
      // rebound handler (touch only)
      if (
        container.scrollTop <= ch / 2 &&
        velocity > swipeReboundVelocity &&
        touchScroll &&
        touch == false &&
        uiState.mode != Mode.Closed &&
        !rebounding
      ) {
        rebounding = true
        touchScroll = false
        scrollAni = anime({
          targets: container,
          scrollTop: ch / 2,
          complete() {
            rebounding = false
          }
        })
      }
    },
    { passive: true }
  )
  animatePanel(isOpen.value)
})

onBeforeUnmount(() => {
  document.body.style.overflow = 'auto'
})
</script>

<template>
  <header
    ref="chrome"
    class="chrome-wrapper"
  >
    <!-- collapsible bottom panel -->
    <div
      ref="container"
      class="panel-container"
      style="transform: translateY(100%);"
    >
      <div
        class="panel-pad"
        aria-hidden="true"
        @click="uiState.close"
      />
      <div
        ref="panel"
        class="panel"
      >
        <keep-alive>
          <component :is="activePanel" />
        </keep-alive>
      </div>
    </div>
    <!-- nav-pill -->
    <PillContainer
      ref="toggle"
      class="nav-pill"
      :active="uiState.mode"
    >
      <PillItem class="pill-avatar">
        <Avatar />
      </PillItem>
      <PillItem>
        <div class="tanaka-mode-toggles">
          <button @click="uiState.mode = Mode.Home">
            <Icon name="mode-home" />
          </button>
          <button @click="uiState.mode = Mode.Search">
            <Icon name="mode-search" />
          </button>
        </div>
      </PillItem>
      <PillItem background="hsl(var(--neutral-light))">
        <input type="text">
      </PillItem>
    </PillContainer>
  </header>
</template>

<style scoped>
.chrome-wrapper {
  /* Panel animation variables */
  --w: 95%;
  --br: 20px;
  --gs: 10%;

  position: fixed;
  z-index: 999;
}

.panel-container {
  position: fixed;
  bottom: 0;
  width: 100%;
  height: 100vh;
  overflow-y: auto;
}

.panel-pad {
  height: 100vh;
}

.panel {
  color: #fff;
  min-height: 50vh;
  background-image:
    linear-gradient(
      to bottom,
      hsl(var(--compl-dark) / 100%) var(--gs),
      hsl(var(--compl-dark) / 85%)
    );
  margin: 0 auto;
  width: var(--w);
  border-radius: var(--br) var(--br) 0 0;
  padding-inline: 1em;
  padding-block: 2em;
  text-align: center;
}

.nav-pill {
  position: fixed;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  margin-block-start: 1em;
  margin-block-start: calc(var(--safe-top) + 1em);
  margin-block-end: 2em;
  margin-block-end: calc(var(--safe-bottom) + 2em);
  font-size: 1.25em;
  height: 3em;
  touch-action: manipulation;
  box-shadow: 0 0.25em 2em hsl(var(--compl-background) / 100%);
}

.pill-avatar {
  height: inherit;
  aspect-ratio: 1;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>