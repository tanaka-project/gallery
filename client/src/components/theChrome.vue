<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import anime, { AnimeInstance } from 'animejs'

enum Mode {
  Home,
  Closed,
  Search
}

const mode = ref(Mode.Closed)

const chrome = ref<HTMLElement>()
const container = ref<HTMLElement>()
const panel = ref<HTMLElement>()
const toggle = ref<HTMLElement>()

let lastPanel = Mode.Home
const activePanel = computed<string>(() => {
  const m = mode.value
  if (m == Mode.Home || m == Mode.Search) {
    lastPanel = m
  }
  switch (lastPanel) {
    case Mode.Home:
      return 'homePanel'
    case Mode.Search:
      return 'searchPanel'
    default:
      return 'homePanel'
  }
})

const isOpen = computed(() => mode.value != Mode.Closed)

const swipeCloseVelocity = -20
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
  if (Math.abs(tLerpTarget - next) < 2) {
    anime.set(el, { translateY: tLerpTarget, translateX: '-50%' })
    lerping = false
    return
  }
  requestAnimationFrame(() => tLerp(el))
}

watch(isOpen, (isOpen) => {
  const c = container.value
  if (isOpen && c) {
    //anime.set(c, { scrollTop: c.getBoundingClientRect().height / 2 })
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
    w: '90%',
    br: '10px',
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
  let scrollAni: AnimeInstance
  let touch = false
  let rebounding = false
  container.addEventListener('touchstart', () => {
    touch = true
  })
  container.addEventListener('touchend', () => {
    const ch = container.getBoundingClientRect().height
    touch = false
    if (
      container.scrollTop < ch / 2 &&
      mode.value != Mode.Closed &&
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
      const bgap = parseInt(tstyle.getPropertyValue('margin-bottom'))
      const tc = parseInt(tstyle.getPropertyValue('height'))
      const ctop = -container.scrollTop + bgap + tc / 2
      tLerpTarget = Math.max(-ch + top, Math.min(0, ctop))
      if (!lerping) tLerp(toggle)
      //
      // close handler
      if (
        ((container.scrollTop <= ch / 2 &&
          velocity <= swipeCloseVelocity &&
          touchScroll &&
          touch == false) ||
          container.scrollTop <= proximityCloseDistance) &&
        mode.value != Mode.Closed
      ) {
        mode.value = Mode.Closed
        touchScroll = false
        if (scrollAni) scrollAni.pause()
        anime({
          targets: container,
          scrollTop: 0,
          translateY: '100%',
          easing: 'easeInQuad',
          duration: 100,
          complete() {
            anime.set(container, { scrollTop: 0 })
            rebounding = false
          }
        })
      }
      //
      // rebound handler (touch only)
      if (
        container.scrollTop <= ch / 2 &&
        velocity > swipeCloseVelocity &&
        touchScroll &&
        touch == false &&
        mode.value != Mode.Closed &&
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
        aria-hidden
      />
      <div
        ref="panel"
        class="panel"
      >
        <component :is="activePanel" />
      </div>
    </div>
    <!-- nav-pill -->
    <PillContainer
      ref="toggle"
      class="nav-pill"
      :active="mode"
    >
      <PillItem>
        ...avatar
      </PillItem>
      <PillItem>
        <div class="mode-toggles">
          <button @click="mode = Mode.Home">
            home
          </button>
          <button @click="mode = Mode.Search">
            search
          </button>
        </div>
      </PillItem>
      <PillItem>
        <input type="text">
      </PillItem>
    </PillContainer>
    <!-- wide screen parts -->
    <div class="ws-chrome ws-nav">
      ...nav
    </div>
    <div class="ws-chrome ws-avatar">
      ...avatar
    </div>
  </header>
</template>

<style scoped>
.chrome-wrapper {
  /* Panel animation variables */
  --br: 10px;
  --w: 90%;
  --gs: 10%;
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
  height: 120vh;
  background-image:
    linear-gradient(
      to bottom,
      rgb(22 42 88 / 100%) var(--gs),
      rgb(22 42 88 / 70%)
    );
  margin: 0 auto;
  width: var(--w);
  border-radius: var(--br);
  padding: 1em;
}

.nav-pill {
  position: fixed;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  margin-bottom: 2em;
}

</style>