<script setup lang="ts">
// The loader with its message and actions. The box is sized for all of them,
// so the mark stays put as the message changes or a button appears: the message
// line is two lines tall, and the action row is one button tall, whatever the
// state. failed toggles the same mark in place.
withDefaults(defineProps<{ size?: string; failed?: boolean; message: string; quiet?: boolean }>(), { failed: false, quiet: false })
</script>

<template>
  <div
    class="loader-status"
    :role="failed ? 'alert' : 'status'"
  >
    <Loader
      :size="size"
      :failed="failed"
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
  gap: var(--space-3);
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
  gap: var(--space-2);
  min-height: var(--size-l);
}
</style>
