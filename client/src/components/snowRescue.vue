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
  if (stage.value === 3) return
  clearTimeout(timer)
  stage.value++
  if (stage.value === 3) {
    message.value = lines[rescues % lines.length]!
    rescues++
    timer = window.setTimeout(() => {
      bury()
      if (rescues % 5 === 0) {
        message.value = 'DO NOT DISTURB'
        timer = window.setTimeout(bury, 4000)
      }
    }, 3500)
  } else {
    message.value = stage.value === 1 ? '…?' : 'Mmph!'
    timer = window.setTimeout(bury, 8000)
  }
}

onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <div class="rescue" :data-stage="stage">
    <svg viewBox="0 0 216 320" aria-hidden="true">
      <path fill="#8697b4" d="M0 320Q36 314 58 299T119 289Q141 281 172 305L216 320Z"/>
      <svg width="216" height="298" overflow="hidden">
        <g class="girl" stroke-linejoin="round" stroke-linecap="round">
          <g fill="#ffe1ce" stroke="#985c5b" stroke-width="1.5">
            <!-- Straight supporting leg and kicked-up heel -->
            <path d="M83 171L104 177L99 254H86Z"/>
            <path d="M112 175L136 165L129 203L170 185L177 201L130 226Q117 231 115 214Z"/>
            <g fill="#faf7f4">
              <path d="M85 210H102L99 255H86Z"/>
              <path d="M139 199L170 184L178 201L146 218Z"/>
            </g>
            <path stroke="#b65564" stroke-width="3" d="M87 215H100M144 199L150 213"/>
            <path fill="#f3eded" d="M86 250L99 253L101 268H69Q67 257 86 250ZM167 186L178 173Q193 172 184 209L174 207Z"/>
            <path fill="none" stroke="#9e4251" stroke-width="4" d="M71 267H100M81 255L89 262M183 207L187 183M172 193L181 188"/>
            <path fill="#344677" stroke="#273354" d="M79 151L133 146L138 172Q119 171 110 188L101 189Q93 179 78 177Z"/>
            <g class="arm">
              <path d="M71 111L52 45L40 34Q37 29 44 31L51 34L43 23Q43 18 48 22L57 31L59 21Q63 16 64 25L63 43L87 98Z"/>
              <path fill="#f9f6f2" stroke="#414466" d="M83 92L64 102L73 125L94 111Z"/>
              <path stroke="#364978" stroke-width="5" d="M66 104L81 96"/>
            </g>
            <path d="M132 123L146 144Q157 154 164 141L159 115Q166 101 155 100Q143 96 142 110L147 119L148 126L141 115Z"/>
            <path fill="#faf8f6" stroke="#74728a" d="M99 88L78 100L83 130L75 156Q107 171 138 152L131 129L147 121L136 102L117 93Z"/>
            <path fill="#d8d6df" stroke="none" d="M85 130L108 148L82 140L105 157L80 154ZM129 121L120 146L131 135Z"/>
            <path stroke="#364978" stroke-width="5" d="M133 127L146 120"/>
            <path stroke="#364978" stroke-width="4" d="M96 91Q98 116 120 95"/>
            <path fill="white" stroke="#bbb7be" d="M90 112H125V133H90Z"/>
            <path fill="none" stroke="#343448" stroke-width="2.6" d="M94 117H104V128H94ZM99 117V128M94 122H104M110 118H121V126H110ZM115 115V130"/>
          </g>
          <g class="head">
            <path fill="#d95266" stroke="#973a52" d="M73 68L72 98L80 92L84 104L88 96L94 103L102 94L133 104L134 95L144 101L142 71Z"/>
            <path fill="#ffe7d8" stroke="#ac6462" d="M77 62Q75 94 108 100Q140 96 139 60L106 39Z"/>
            <path fill="#ff8488" stroke="#bf465c" stroke-width="1.4" d="M70 95L73 70L64 72L74 57L68 58C84 49 85 34 108 34Q135 34 144 62L153 70L143 68L147 94L140 87L135 103L133 68L128 74L124 60L123 73L108 62L112 73L97 60L89 72L90 61L82 74L83 101L76 87Z"/>
            <path fill="#ffb5a7" d="M78 56Q105 28 139 56L123 52L125 57L108 51L109 55L95 51L95 55Z"/>
            <path fill="none" stroke="#cf495d" stroke-width="1.6" d="M87 62Q87 55 95 45M103 42L100 56M117 41L125 55"/>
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
            <path v-else fill="#ac554b" stroke="#613239" stroke-width="2.6" d="M87 75H101Q96 88 90 75M115 75H129Q122 88 117 75"/>
            <path v-if="stage < 2" fill="#e1e9fa" d="M99 37Q111 29 123 37L117 37Q113 40 109 37Z"/>
          </g>
        </g>
      </svg>
      <path fill="#c6d3e8" d="M0 320Q34 313 53 298Q65 288 84 291Q94 294 104 292Q120 288 132 293Q147 284 167 299L184 310Q153 306 134 310Q108 307 93 311Q61 305 0 320Z"/>
      <g v-if="stage === 3" class="spray" fill="#e1e9fa">
        <circle cx="47" cy="249" r="6"/><circle cx="22" cy="267" r="4"/>
        <circle cx="174" cy="257" r="7"/><circle cx="188" cy="231" r="3"/>
      </g>
    </svg>
    <button type="button" aria-label="Dig Tanaka out of the snow" :aria-disabled="stage === 3" @click="rescue" />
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
  opacity: .48;
}

.rescue:not([data-stage="0"]), .rescue:has(:focus-visible) {
  opacity: 1;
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

[data-stage="3"] .girl {
  transform: translateY(24px);
}

[data-stage="3"] .arm {
  visibility: visible;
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
  bottom: 60%;
  right: 79%;
}

.spray {
  opacity: 0;
}

@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) {
    .girl { transition: transform .42s ease-in; }
    [data-stage="1"] .head { animation: wiggle .55s ease-out; }
    [data-stage="2"] .girl { transition-timing-function: ease-out; }
    [data-stage="3"] .girl { transition: transform .64s cubic-bezier(.15,.83,.3,1.32); }
    [data-stage="3"] .spray { animation: burst .65s ease-out; }
    [data-stage="3"] .arm { animation: wave .45s .5s ease-in-out 3; }
  }
}

.head { transform-origin: 108px 88px; }
.arm { transform-origin: 80px 110px; }
.spray { transform-origin: 108px 292px; }

@keyframes wiggle {
  25%, 75% { transform: rotate(6deg); }
  50% { transform: rotate(-6deg); }
}

@keyframes wave {
  50% { transform: rotate(-12deg); }
}

@keyframes burst {
  from { opacity: 1; transform: scale(.4); }
  to { opacity: 0; transform: scale(1.3) translateY(-45px); }
}
</style>
