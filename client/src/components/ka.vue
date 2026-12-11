<script setup lang="ts">
import { reduceMotion } from '@/modules/interfaceSettings'
import { onMounted, ref, watch } from 'vue'
import { easeInOutExpo, easeInQuad, easeOutElastic } from '@/modules/motion'

const self = ref<SVGElement>()

const props = withDefaults(
  defineProps<{
    drawn?: boolean
    duration?: number
    stagger?: number
    reverse?: boolean
  }>(),
  {
    drawn: true,
    duration: 500,
    stagger: 75
  }
)

const skirtSwing = easeOutElastic(5, 0.7)
let running: Animation[] = []

// Each stroke keeps its end state as an inline style, so the next motion
// starts from wherever the previous one stopped.
function settle(animation: Animation) {
  animation.commitStyles()
  animation.cancel()
}

function animate(options?: {
  erase?: boolean
  reverse?: boolean
  duration?: number
}) {
  const {
    erase = false,
    reverse = false,
    duration = props.duration
  } = options || {}
  running.forEach(settle)
  running = []
  const paths = Array.from(self.value?.querySelectorAll<SVGPathElement>('path') ?? [])
  const l = paths.length

  const delay = (el: SVGElement, i: number) => {
    const orderedIndex = el.dataset.order ? parseInt(el.dataset.order) : i
    const animationIndex = reverse ? l - orderedIndex : orderedIndex
    return animationIndex * props.stagger
  }

  let fromTo = reverse ? [1, 2] : [1, 0]
  if (erase) {
    fromTo = reverse ? [0, 1] : [2, 1]
  }

  const rotationAmount = 30
  let rotation = reverse ? [-rotationAmount, 0] : [rotationAmount, 0]
  if (erase) {
    rotation = reverse ? [0, rotationAmount] : [0, -rotationAmount]
  }

  const timing = (el: SVGElement, i: number, easing: string): KeyframeAnimationOptions =>
    ({ duration: reduceMotion() ? 0 : duration, delay: reduceMotion() ? 0 : delay(el, i), easing, fill: 'both' })

  paths.forEach((path, i) => {
    const length = path.getTotalLength()
    path.style.strokeDasharray = `${length}`
    running.push(path.animate({ strokeDashoffset: fromTo.map((mult) => `${length * mult}`) }, timing(path, i, easeInOutExpo)))
  })

  paths.filter((path) => path.classList.contains('skirt')).forEach((skirt, i) => {
    running.push(
      skirt.animate({ transform: rotation.map((deg) => `rotate(${deg}deg)`) }, timing(skirt, i, erase ? easeInQuad : skirtSwing)),
      skirt.animate({ opacity: erase ? 0 : 1 }, timing(skirt, i, easeInOutExpo))
    )
  })

  running.forEach((animation) => {
    animation.onfinish = () => {
      settle(animation)
      running = running.filter((item) => item !== animation)
    }
  })
}

onMounted(() => {
  animate({ erase: !props.drawn, duration: 0 })
})

watch(
  () => props.drawn,
  (drawn) => {
    animate({
      erase: !drawn,
      reverse: props.reverse
    })
  }
)
</script>

<template>
  <svg
    ref="self"
    class="ka"
    viewBox="0 0 100 100"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      id="s1"
      data-order="0"
      d="M17.5 24H47.5C45.5 46 45.5 46 34 46"
      stroke="url(#paint0_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s2"
      data-order="1"
      d="M32.5 14C32.5 31.5 31.8669 39.1765 17.5 46"
      stroke="url(#paint1_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s3"
      data-order="2"
      d="M58.5 21.5L58.5 46"
      stroke="url(#paint2_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s4"
      data-order="3"
      d="M56 24H80.5V46"
      stroke="url(#paint3_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s5"
      data-order="4"
      d="M56 45L83 45"
      stroke="url(#paint4_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s8"
      data-order="7"
      d="M50.5 58C41.8519 66.7086 28.5 75 16 80"
      stroke="url(#paint5_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="fb"
      data-order="8"
      class="skirt"
      d="M75.9371 84.3608L48.9381 59.6528L78.5 80L75.9371 84.3608Z"
      fill="#E96571"
    />
    <path
      id="ft"
      data-order="10"
      class="skirt"
      d="M82.3342 75.824L51.079 59.8974L81.4251 69.5418L82.3342 75.824Z"
      fill="#E96571"
    />
    <path
      id="fm"
      data-order="9"
      class="skirt"
      fill-rule="evenodd"
      clip-rule="evenodd"
      d="M49.5914 59.0215L80.8798 73.9751L79.998 81.6951L49.4281 60.4508L49.5914 59.0215ZM56 63.5L79.1944 79.9188L79.8053 74.57L56 63.5Z"
      fill="#E96571"
    />
    <path
      id="s6"
      data-order="5"
      d="M16.5 58.5H84"
      stroke="url(#paint6_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s7"
      data-order="6"
      d="M50.5 50V85.5"
      stroke="url(#paint7_linear_1_2)"
      stroke-width="5"
    />
    <defs>
      <linearGradient
        id="paint0_linear_1_2"
        x1="43.5"
        y1="39.5"
        x2="29.5"
        y2="25.5"
        gradientUnits="userSpaceOnUse"
      >
        <stop stop-color="#F59489" />
        <stop
          offset="1"
          stop-color="#E96571"
        />
      </linearGradient>
      <linearGradient
        id="paint1_linear_1_2"
        x1="24.5"
        y1="19"
        x2="25"
        y2="46"
        gradientUnits="userSpaceOnUse"
      >
        <stop stop-color="#F59489" />
        <stop
          offset="1"
          stop-color="#E96571"
        />
      </linearGradient>
      <linearGradient
        id="paint2_linear_1_2"
        x1="59"
        y1="21.5"
        x2="59"
        y2="46"
        gradientUnits="userSpaceOnUse"
      >
        <stop
          offset="0.187161"
          stop-color="#F59489"
        />
        <stop
          offset="0.858942"
          stop-color="#E96571"
        />
      </linearGradient>
      <linearGradient
        id="paint3_linear_1_2"
        x1="80.5"
        y1="24"
        x2="58.5"
        y2="24"
        gradientUnits="userSpaceOnUse"
      >
        <stop stop-color="#F59489" />
        <stop
          offset="1"
          stop-color="#E96571"
        />
      </linearGradient>
      <linearGradient
        id="paint4_linear_1_2"
        x1="56.5"
        y1="45"
        x2="82"
        y2="45"
        gradientUnits="userSpaceOnUse"
      >
        <stop stop-color="#F59489" />
        <stop
          offset="1"
          stop-color="#E96571"
        />
      </linearGradient>
      <linearGradient
        id="paint5_linear_1_2"
        x1="33.25"
        y1="58"
        x2="33.25"
        y2="80"
        gradientUnits="userSpaceOnUse"
      >
        <stop stop-color="#F59489" />
        <stop
          offset="1"
          stop-color="#E96571"
        />
      </linearGradient>
      <linearGradient
        id="paint6_linear_1_2"
        x1="17.5"
        y1="58.5"
        x2="82.5"
        y2="58.5001"
        gradientUnits="userSpaceOnUse"
      >
        <stop stop-color="#F59489" />
        <stop
          offset="0.629465"
          stop-color="#E96571"
        />
      </linearGradient>
      <linearGradient
        id="paint7_linear_1_2"
        x1="51"
        y1="50"
        x2="51"
        y2="85.5"
        gradientUnits="userSpaceOnUse"
      >
        <stop
          offset="0.423908"
          stop-color="#F59489"
        />
        <stop
          offset="1"
          stop-color="#E96571"
        />
      </linearGradient>
    </defs>
  </svg>
</template>

<style>
.ka .skirt {
  transform-origin: 50% 50%;
}
</style>
