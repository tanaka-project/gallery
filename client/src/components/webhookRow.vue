<script setup lang="ts">
import { computed } from 'vue'
import { delayLabel, eventLabel, type WebhookItem } from '@/modules/webhooks'

const props = defineProps<{
  hook: WebhookItem
  showAlbum?: boolean
  disabled?: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  toggle: [enabled: boolean]
  edit: []
}>()

const toggleOptions = [
  { value: false, label: 'Off' },
  { value: true, label: 'On' }
] as const

const badges = computed(() => {
  const list: string[] = [props.hook.format === 'discord' ? 'Discord' : 'JSON']
  if (props.showAlbum && props.hook.albumTitle) {
    list.push(props.hook.albumTitle)
  }
  const events = props.hook.config.events
  if (events.length === 1) {
    list.push(eventLabel(events[0]))
  } else if (events.length > 1) {
    list.push(`${events.length} events`)
  }
  list.push(delayLabel(props.hook.config.delaySeconds))
  if (props.hook.config.scopeBoard) {
    list.push(props.hook.config.scopeBoard)
  }
  if (props.hook.config.previewMode === 'off') {
    list.push('No previews')
  } else if (props.hook.config.previewMode === 'all') {
    list.push('All previews')
  }
  return list
})
</script>

<template>
  <div class="webhook-row">
    <div class="webhook-head">
      <div class="webhook-title-wrap">
        <span class="webhook-name">{{ hook.name }}</span>
        <span class="webhook-url">{{ hook.urlHint }}</span>
      </div>
      <div class="webhook-controls">
        <StateSwitch
          :model-value="hook.enabled"
          :options="toggleOptions"
          :label="`Enable ${hook.name}`"
          size="s"
          :class="{ 'is-disabled': disabled || busy }"
          @update:model-value="(value: boolean) => emit('toggle', value)"
        />
        <button
          type="button"
          class="button button-s button-quiet"
          :disabled="disabled"
          @click="emit('edit')"
        >
          Edit
        </button>
      </div>
    </div>

    <div class="webhook-meta" aria-label="Webhook summary">
      <span v-for="badge in badges" :key="badge" class="meta-pill">{{ badge }}</span>
    </div>

    <p v-if="!hook.enabled && hook.disabledReason" class="webhook-error" role="status">
      {{ hook.disabledReason }}
    </p>
  </div>
</template>

<style scoped>
.webhook-row {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: var(--fill-track);
}

.webhook-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.webhook-title-wrap {
  display: grid;
  min-width: 0;
}

.webhook-name {
  font-size: var(--type-control-l);
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.webhook-url {
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.webhook-controls {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.webhook-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.meta-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  background: hsl(var(--neutral-light) / 8%);
  color: hsl(var(--text-muted));
  font-size: var(--type-control-s);
  font-weight: 700;
  white-space: nowrap;
}

.webhook-error {
  margin: 0;
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--danger));
}

.is-disabled {
  opacity: 0.45;
  pointer-events: none;
}

@media (max-width: 480px) {
  .webhook-head {
    flex-wrap: wrap;
  }
}
</style>
