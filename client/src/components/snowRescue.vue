<script setup lang="ts">
import { onUnmounted, ref } from 'vue'

const lines = [
  'Tanaka is Tanaka!',
  'Five more minutes…',
  'Tanaka was hibernating.',
  'Please bring food next time.',
  'Tanaka is indestructible!',
]
const stage = ref(0)
const message = ref('')
let rescues = 0
let timer: number

function bury() {
  stage.value = 0
  message.value = ''
}

function rescue() {
  if (stage.value >= 3) return
  clearTimeout(timer)
  stage.value++
  if (stage.value === 3) {
    message.value = lines[rescues % lines.length]!
    rescues++
    timer = window.setTimeout(startle, 3500)
  } else {
    message.value = stage.value === 1 ? '…?' : 'Mmph!'
    timer = window.setTimeout(bury, 8000)
  }
}

function startle() {
  stage.value = 4
  message.value = ''
  timer = window.setTimeout(() => {
    stage.value = 5
    timer = window.setTimeout(finishRescue, 580)
  }, 100)
}

function finishRescue() {
  bury()
  if (rescues % 5 === 0) {
    message.value = 'DO NOT DISTURB'
    timer = window.setTimeout(bury, 4000)
  }
}

onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <div class="rescue" :data-stage="stage">
    <svg viewBox="0 0 216 320" aria-hidden="true">
      <path fill="var(--rescue-drift, #8697b4)" d="M0 320Q36 314 58 299T119 289Q141 281 172 305L216 320Z"/>
      <svg width="216" height="298" overflow="hidden">
        <g class="girl" stroke-linejoin="round" stroke-linecap="round">
          <g fill="#ffe1ce" stroke="#985c5b" stroke-width="1.5">
            <g class="arm">
              <path stroke-width="1.1" d="M72 101Q63 83 52 45
                C50 42 46 41 43 36L37 29Q36 26 39 27L46 33
                L39 21Q39 18 42 20L50 30
                L45 16Q46 13 48 15L54 28
                L53 16Q54 13 56 16L60 32
                Q61 34 63 30C67 24 70 27 68 30
                Q65 34 64 39L63 43Q72 74 85 96Z"/>
              <path fill="#edb39c" stroke="none" d="M62 33Q57 37 61 42Q54 37 62 33Z"/>
            </g>
            <path d="M132 123L146 144Q157 154 164 141L159 115Q166 101 155 100Q143 96 142 110L147 119L148 126L141 115Z"/>
            <path fill="#faf8f6" stroke="#74728a" d="M99 88L82 81Q70 81 59 89Q63 102 73 109Q79 113 81 121L83 130L75 156Q107 171 138 152L131 129L147 121L136 102L117 93Z"/>
            <path stroke="#364978" stroke-width="5" d="M62 90Q70 84 81 83"/>
            <path fill="#d8d6df" stroke="none" d="M68 102Q77 109 88 104L79 112L81 119ZM85 130L108 148L82 140L105 157L80 154ZM129 121L120 146L131 135Z"/>
            <path stroke="#364978" stroke-width="5" d="M133 127L146 120"/>
            <path stroke="#364978" stroke-width="4" d="M96 91Q98 116 120 95"/>
            <path fill="white" stroke="#bbb7be" d="M90 112H125V133H90Z"/>
            <path fill="none" stroke="#343448" stroke-width="2.6" d="M94 117H104V128H94ZM99 117V128M94 122H104M110 118H121V126H110ZM115 115V130"/>
          </g>
          <g class="head">
            <path fill="#d95266" stroke="#973a52" d="M73 68L72 98L80 92L84 104L88 96L94 103L102 94L133 104L134 95L144 101L142 71Z"/>
            <path fill="#ffe7d8" stroke="#ac6462" d="M77 62Q75 94 108 100Q140 96 139 60L106 39Z"/>
            <path fill="var(--rescue-hair, #ff8488)" stroke="var(--rescue-outline, #bf465c)" stroke-width="1.4" d="M70 95L73 70L64 72L74 57L68 58C84 49 85 34 108 34Q135 34 144 62L153 70L143 68L147 94L140 87L135 103L133 68L128 74L124 60L123 73L108 62L112 73L97 60L89 72L90 61L82 74L83 101L76 87Z"/>
            <path fill="var(--rescue-shine, #ffb5a7)" d="M78 56Q105 28 139 56L123 52L125 57L108 51L109 55L95 51L95 55Z"/>
            <path fill="none" stroke="var(--rescue-strand, #cf495d)" stroke-width="1.6" d="M87 62Q87 55 95 45M103 42L100 56M117 41L125 55"/>
            <path stroke="#ffac9f" stroke-width="3" d="M87 85L92 86M124 86L129 85"/>
            <g v-if="stage === 3">
              <g fill="#ae552c" stroke="#552e36" stroke-width="2">
                <ellipse cx="95" cy="78" rx="5" ry="7"/>
                <ellipse cx="121" cy="78" rx="5" ry="7"/>
              </g>
              <path stroke="#ffd778" stroke-width="3" d="M93 81H97M119 81H123"/>
              <path stroke="white" stroke-width="3" d="M93 75H94M119 75H120"/>
              <path fill="#dc7476" stroke="#763740" d="M101 87H115Q109 104 101 87Z"/>
            </g>
            <g v-else-if="stage >= 4" fill="white" stroke="#492c37" stroke-width="2.5">
              <circle cx="95" cy="79" r="6"/>
              <circle cx="121" cy="79" r="6"/>
              <path d="M104 90H112"/>
            </g>
            <path v-else fill="#ac554b" stroke="#613239" stroke-width="2.6" d="M87 75H101Q96 88 90 75M115 75H129Q122 88 117 75"/>
            <path v-if="stage < 2" fill="var(--rescue-frost, #e1e9fa)" d="M99 37Q111 29 123 37L117 37Q113 40 109 37Z"/>
          </g>
        </g>
      </svg>
      <path class="bank" fill="var(--rescue-powder, #c6d3e8)" d="M0 320Q34 313 53 298Q65 288 84 291Q94 294 104 292Q120 288 132 293Q147 284 167 299L184 310Q153 306 134 310Q108 307 93 311Q61 305 0 320Z"/>
      <g v-if="stage === 3 || stage === 5" class="spray" fill="#e1e9fa">
        <circle cx="47" cy="249" r="6"/><circle cx="22" cy="267" r="4"/>
        <circle cx="174" cy="257" r="7"/><circle cx="188" cy="231" r="3"/>
      </g>
    </svg>
    <button type="button" aria-label="Dig Tanaka out of the snow" :aria-disabled="stage >= 3" @click="rescue" />
    <span role="status">{{ message }}</span>
  </div>
</template>

<style scoped>
.rescue {
  position: absolute;
  width: 15%;
  left: calc(50% + min(34vw, 34%));
  transform: translateX(-50%);
  top: 0;
}

/* Match the street’s dusk palette with solid colours so the road stays hidden. */
[data-stage="0"] {
  --rescue-drift: #4c576b;
  --rescue-powder: #6a7384;
  --rescue-frost: #777e8c;
  --rescue-hair: #864551;
  --rescue-shine: #865b5f;
  --rescue-strand: #6c2d3f;
  --rescue-outline: #673040;
}

.rescue > svg {
  display: block;
  width: 100%;
}

.girl {
  transform: translateY(234px);
}

.arm {
  visibility: hidden;
}

[data-stage="2"] .girl {
  transform: translateY(208px);
}

[data-stage="3"] .girl,
[data-stage="4"] .girl {
  transform: translateY(155px);
}

[data-stage="3"] .arm,
[data-stage="4"] .arm,
[data-stage="5"] .arm {
  visibility: visible;
}

[data-stage="5"] .arm {
  transform: rotate(-95deg);
}

button {
  position: absolute;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  width: max(36%, 2.75rem);
  height: max(18%, 2.75rem);
  border: none;
  border-radius: var(--radius-s);
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
  touch-action: manipulation;
}

[aria-disabled="true"] {
  cursor: default;
}

span {
  position: absolute;
  right: 71%;
  bottom: 21%;
  width: max-content;
  max-width: min(45vw, 13rem);
  font-size: var(--type-control-m);
  font-weight: 600;
  color: hsl(var(--compl-background));
  background: hsl(var(--neutral-light));
  border-radius: var(--radius-s) var(--radius-s) 0 var(--radius-s);
}

span:not(:empty) {
  padding: .35rem .65rem;
}

[data-stage="3"] span {
  bottom: 34%;
  right: 97%;
}

.spray {
  opacity: 0;
}

@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) {
    .rescue path {
      transition: fill var(--dur-glide) ease, stroke var(--dur-glide) ease;
    }
    [data-stage="0"] path { transition-duration: var(--dur-spring); }
    [data-stage="1"] .bank { animation: rustle .55s ease-out; }
    [data-stage="2"] .bank { animation: lift .46s ease-out; }
    [data-stage="3"] .bank { animation: part .58s ease-out; }
    .girl { transition: transform .42s ease-in; }
    [data-stage="1"] .head { animation: wiggle .55s ease-out; }
    [data-stage="2"] .girl { transition-timing-function: ease-out; }
    [data-stage="3"] .girl { transition: transform .52s cubic-bezier(.2,.75,.3,1); }
    [data-stage="5"] .girl { transition: transform .22s cubic-bezier(.42,.12,.87,.38); }
    [data-stage="5"] .arm { transition: transform .2s ease-in; }
    [data-stage="5"] .bank { animation: settle .42s .13s ease-out; }
    [data-stage="5"] .spray { animation: burst .38s .16s ease-out; }
    [data-stage="3"] .spray { animation: burst .65s ease-out; }
    [data-stage="3"] .arm { animation: wave .45s .5s ease-in-out 3; }
  }
}

.head { transform-origin: 108px 88px; }
.arm { transform-origin: 71px 89px; }
.spray { transform-origin: 108px 292px; }

.bank { transform-origin: 108px 320px; }

@keyframes rustle {
  25% { transform: translateX(3px) scaleY(.93); }
  50% { transform: translateX(-3px) scaleY(1.09); }
  75% { transform: translateX(2px); }
}

@keyframes lift {
  32% { transform: scale(.99, 1.2); }
  72% { transform: scale(1.02, .94); }
}

@keyframes part {
  20% { transform: scale(1.03, 1.23); }
  52% { transform: scale(1.09, .91); }
  78% { transform: scale(1.02, 1.06); }
}

@keyframes settle {
  22% { transform: scale(1.05, 1.48); }
  52% { transform: scale(.99, .9); }
  76% { transform: scale(1.01, 1.12); }
  to { transform: scale(1); }
}

@keyframes wiggle {
  25%, 75% { transform: rotate(6deg); }
  50% { transform: rotate(-6deg); }
}

@keyframes wave {
  50% { transform: rotate(-9deg); }
}

@keyframes burst {
  from { opacity: 1; transform: scale(.4); }
  to { opacity: 0; transform: scale(1.3) translateY(-45px); }
}
</style>
