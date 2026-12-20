<script setup lang="ts">
// 3-step visual flow explaining how Tanaka's client-side encrypted Vault works.
</script>

<template>
  <figure class="vault-visual card" aria-label="How Tanaka encrypts board credentials in your browser">
    <div class="vault-steps">
      <div class="vault-step">
        <div class="vault-icon" aria-hidden="true">
          <Icon name="preferences-boards" thickness="1.6" />
        </div>
        <strong>1. Your browser</strong>
        <span>Encrypts your board keys before they ever leave this device.</span>
      </div>

      <span class="vault-arrow" aria-hidden="true">→</span>

      <div class="vault-step">
        <div class="vault-icon" aria-hidden="true">
          <Icon name="preferences-data" thickness="1.6" />
        </div>
        <strong>2. Tanaka’s server</strong>
        <span>Stores only the locked treasure box — not even Tanaka can read it.</span>
      </div>

      <span class="vault-arrow" aria-hidden="true">→</span>

      <div class="vault-step">
        <div class="vault-icon" aria-hidden="true">
          <Icon name="preferences-account" thickness="1.6" />
        </div>
        <strong>3. Your unlock keys</strong>
        <span>Open the box on any device with a passkey, vault password, or recovery code.</span>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.vault-visual {
  margin: 0;
}

.vault-steps {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3);
}

.vault-step {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-3);
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: var(--fill-track);
  box-shadow: var(--sunk);
  height: 100%;
  align-content: start;
}

.vault-icon {
  color: hsl(var(--primary-light));
  margin-bottom: var(--space-1);
}

.vault-icon :deep(svg) {
  width: 1.5rem;
  height: 1.5rem;
}

.vault-step strong {
  font-size: var(--type-control-l);
  font-weight: 700;
}

.vault-step span {
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  line-height: 1.45;
}

.vault-arrow {
  color: hsl(var(--primary-light));
  font-weight: 700;
  font-size: var(--type-heading);
  text-align: center;
}

@media (max-width: 720px) {
  .vault-steps {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  .vault-arrow {
    transform: rotate(90deg);
    line-height: 1;
  }
}
</style>
