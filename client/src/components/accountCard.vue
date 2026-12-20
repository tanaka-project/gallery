<script setup lang="ts">
// A page of its own for one account task, laid out like the sign-in page.
defineProps<{ title: string }>()
</script>

<template>
  <div class="account-page">
    <section class="account-card card stack" aria-labelledby="account-card-title">
      <header class="account-header">
        <img class="account-mark" src="@/assets/logo.svg" alt="">
        <BetaBadge />
        <h1 id="account-card-title" class="account-title grad-type">{{ title }}</h1>
      </header>
      <slot />
    </section>
  </div>
</template>

<style scoped>
.account-page {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  min-height: calc(100svh - var(--safe-top) - var(--safe-bottom));
  padding: 2rem 1.25rem 8rem;
}
@media (min-width: 1025px) {
  .account-page {
    min-height: calc(100svh - var(--header-height) - var(--safe-top));
    padding-block-end: 3rem;
  }
}

.account-card {
  width: min(100%, 24rem);
  padding: 2rem 1.5rem;
  text-align: start;
}

.account-header {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  margin-block-end: var(--space-2);
  text-align: center;
}

.account-mark {
  width: 3.5rem;
  height: 3.5rem;
  margin-block-end: 0.5rem;
}

.account-title {
  margin: 0;
  font-size: var(--type-display);
  font-weight: 800;
}

.account-card :deep(p) {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
  line-height: 1.45;
}
</style>
