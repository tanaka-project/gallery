<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ageOf } from '@/modules/age'
import { deviceLabel, listDevices, signOutDevice, signOutOtherDevices, type DeviceSession } from '@/modules/devices'

const devices = ref<DeviceSession[]>()
const busy = ref('')
const error = ref('')
const others = computed(() => devices.value?.filter((device) => !device.current).length ?? 0)

function details(device: DeviceSession) {
  const when = device.current ? 'This device' : `Active ${ageOf(device.lastActive) ?? 'just now'}`
  return device.ipAddress ? `${when} · ${device.ipAddress}` : when
}

async function run(key: string, work: () => Promise<unknown>) {
  busy.value = key
  error.value = ''
  try {
    await work()
    devices.value = await listDevices()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not reach the Tanaka server.'
  } finally {
    busy.value = ''
  }
}

onMounted(() => run('load', async () => {}))
</script>

<template>
  <SettingRow
    v-for="(device, index) in devices"
    :key="device.id"
    :name="index === 0 ? 'sessions' : `session-${device.id}`"
    :label="deviceLabel(device.userAgent)"
    :help="details(device)"
  >
    <button
      v-if="!device.current"
      type="button"
      class="button button-m button-quiet button-danger"
      :disabled="busy !== ''"
      @click="run(device.id, () => signOutDevice(device.id))"
    >
      Sign out
    </button>
  </SettingRow>
  <SettingRow v-if="others > 1" name="sessions-others" label="All other devices">
    <button
      type="button"
      class="button button-m button-quiet button-danger"
      :disabled="busy !== ''"
      @click="run('others', signOutOtherDevices)"
    >
      Sign out all
    </button>
  </SettingRow>
  <p v-if="error" class="notice notice-error inset" role="alert">{{ error }}</p>
</template>
