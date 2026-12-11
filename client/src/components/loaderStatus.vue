<script setup lang="ts">
// The loader with its message and actions. The box is sized for all of them,
// so the mark stays put as the message changes or a button appears: the message
// line is two lines tall, and the action row is one button tall, whatever the
// state. failed toggles the same mark in place.
withDefaults(defineProps<{ size?: string; failed?: boolean; message: string; quiet?: boolean; still?: boolean }>(), { failed: false, quiet: false, still: false })
</script>

<template>
  <div
    class="loader-status"
    :role="failed ? 'alert' : 'status'"
  >
    <Loader
      :size="size"
      :failed="failed"
      :still="still"
    />
    <p
      class="loader-status-message"
      :class="{ 'is-quiet': quiet }"
    >
      {{ message }}
    </p>
    <span
      v-if="quiet"
      class="visually-hidden"
    >{{ message }}</span>
    <div class="loader-status-actions">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.loader-status {
  display: grid;
  justify-items: center;
  gap: 0.75rem;
}

.loader-status-message {
  margin: 0;
  min-height: 2lh;
  text-align: center;
  text-wrap: balance;
}

.loader-status-message.is-quiet {
  visibility: hidden;
}

.loader-status-actions {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  min-height: var(--size-l);
}
</style>
