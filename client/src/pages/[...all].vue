<route>
meta:
  title: Page not found
  requiresAuth: false
</route>

<template>
  <section class="page empty-state">
    <h1 class="page-title grad-type">Tanaka is lost!</h1>
    <p>This page doesn’t seem to exist. Tanaka was very sure it was around here somewhere.</p>
    <RouterLink class="button button-primary" :to="{ name: 'posts' }">Go home</RouterLink>
  </section>
</template>
