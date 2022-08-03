<script setup lang="ts">
import { ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    drawn?: boolean
    stagger?: number
  }>(),
  {
    drawn: true,
    stagger: 75
  }
)

const strokes = ref<boolean[]>(new Array(11).fill(props.drawn))

watch(
  () => props.drawn,
  (drawn) => {
    strokes.value.forEach((_, index) => {
      setTimeout(() => {
        strokes.value[index] = drawn
      }, index * props.stagger)
    })
  }
)
</script>

<template>
  <svg
    class="ka"
    viewBox="0 0 100 100"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      id="s1"
      :class="{drawn: strokes[0]}"
      d="M17.5 24H47.5C45.5 46 45.5 46 34 46"
      stroke="url(#paint0_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s2"
      :class="{drawn: strokes[1]}"
      d="M32.5 14C32.5 31.5 31.8669 39.1765 17.5 46"
      stroke="url(#paint1_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s3"
      :class="{drawn: strokes[2]}"
      d="M58.5 21.5L58.5 46"
      stroke="url(#paint2_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s4"
      :class="{drawn: strokes[3]}"
      d="M56 24H80.5V46"
      stroke="url(#paint3_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s5"
      :class="{drawn: strokes[4]}"
      d="M56 45L83 45"
      stroke="url(#paint4_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s8"
      :class="{drawn: strokes[7]}"
      d="M50.5 58C41.8519 66.7086 28.5 75 16 80"
      stroke="url(#paint5_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="fb"
      class="skirt"
      :class="{unfolded: strokes[10]}"
      d="M75.9371 84.3608L48.9381 59.6528L78.5 80L75.9371 84.3608Z"
      fill="#E96571"
    />
    <path
      id="ft"
      class="skirt"
      :class="{unfolded: strokes[8]}"
      d="M82.3342 75.824L51.079 59.8974L81.4251 69.5418L82.3342 75.824Z"
      fill="#E96571"
    />
    <path
      id="fm"
      class="skirt"
      :class="{unfolded: strokes[9]}"
      fill-rule="evenodd"
      clip-rule="evenodd"
      d="M49.5914 59.0215L80.8798 73.9751L79.998 81.6951L49.4281 60.4508L49.5914 59.0215ZM56 63.5L79.1944 79.9188L79.8053 74.57L56 63.5Z"
      fill="#E96571"
    />
    <path
      id="s6"
      :class="{drawn: strokes[5]}"
      d="M16.5 58.5H84"
      stroke="url(#paint6_linear_1_2)"
      stroke-width="5"
    />
    <path
      id="s7"
      :class="{drawn: strokes[6]}"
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
.ka path {
  --stroke-length: 0;

  stroke-dasharray: var(--stroke-length);
  stroke-dashoffset: var(--stroke-length);
  transition: stroke-dashoffset 0.5s;
  transition-timing-function: cubic-bezier(0.335, 0.005, 0.22, 1);
}

.ka path.drawn {
  stroke-dashoffset: 0;
}

.ka .skirt {
  opacity: 0;
  transform-origin: 50% 50%;
  transition: opacity 0.5s, transform 0.5s;
}

.ka #fb.unfolded,
.ka #fm.unfolded,
.ka #ft.unfolded {
  opacity: 1;
  transform: none;
}

.ka #fb { transform: rotate(10deg) scale(0.8); }
.ka #fm { transform: rotate(15deg) scale(0.8); }
.ka #ft { transform: rotate(20deg) scale(0.8); }

.ka #s1 { --stroke-length: 62; }
.ka #s2 { --stroke-length: 40; }
.ka #s3 { --stroke-length: 25; }
.ka #s4 { --stroke-length: 50; }
.ka #s5 { --stroke-length: 30; }
.ka #s6 { --stroke-length: 70; }
.ka #s7 { --stroke-length: 36; }
.ka #s8 { --stroke-length: 42; }
</style>