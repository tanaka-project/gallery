<template>
  <div class="snow-street" aria-hidden="true">
    <div class="scene">
      <img class="drift" src="@/assets/snow-drift.svg" alt="" draggable="false">
    </div>
    <div class="snow" />
  </div>
</template>

<style scoped>
.snow-street {
  position: relative;
  overflow: hidden;
  pointer-events: none;
  opacity: .48;
  margin-bottom: calc(-1 * var(--safe-bottom));
}

/* Crop the sides on phones and reveal extra road below the vanishing point
   for the floating pill. The full artwork is 1440 × 560. */
.scene {
  width: max(100%, min(45rem, 175vw));
  position: relative;
  left: 50%;
  transform: translateX(-50%);
  aspect-ratio: 1440 / 320;
  background: url('@/assets/snow-street.svg') center top / 100% auto no-repeat;
}

@media (max-width: 1024px) {
  .scene {
    aspect-ratio: 1440 / 520;
  }
}

/* The drift ends at y=320 in the illustration, even when the sides crop. */
.drift {
  position: absolute;
  width: 15%;
  left: calc(50% + min(34vw, 34%));
  transform: translateX(-50%);
  top: 0;
  margin-top: calc(100% * 265 / 1440);
}

.snow {
  position: absolute;
  inset: 0;
  mask-image: linear-gradient(transparent, black 36%, black 82%, transparent);
}

/* Move each sheet by one tile so the loop has no visible seam. */
.snow::before,
.snow::after {
  content: '';
  position: absolute;
  inset: calc(-1 * var(--fall)) -2rem 0;
  background: url('@/assets/street-flakes.svg') repeat 0 0 / auto var(--fall);
  opacity: .48;
}

.snow::before {
  --fall: 8rem;
  --period: 21s;
}

.snow::after {
  --fall: 13rem;
  --period: 16s;
  background-position: 4rem 3rem;
  opacity: .66;
}

@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) .snow::before,
  html:not(.reduce-motion) .snow::after {
    animation: snowfall var(--period) linear infinite;
  }
}

@keyframes snowfall {
  0% { transform: translate(0, 0); }
  35% { transform: translate(.75rem, calc(var(--fall) * .35)); }
  75% { transform: translate(-.5rem, calc(var(--fall) * .75)); }
  100% { transform: translate(0, var(--fall)); }
}
</style>
