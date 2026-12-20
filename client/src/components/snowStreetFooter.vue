<template>
  <div class="snow-street" aria-hidden="true">
    <div class="scene" />
  </div>
</template>

<style scoped>
.snow-street {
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
</style>
