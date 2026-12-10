<script setup lang="ts">
// Download the quote data: pick the format (xlsx or csv) and the period (by date received).
import { computed, ref } from 'vue'
import { download } from '../auth'
import Modal from './Modal.vue'

const props = defineProps<{ name: string }>()
const emit = defineEmits<{ close: [] }>()

const today = (() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) })()
const format = ref<'xlsx' | 'csv'>('xlsx')
const period = ref<'1m' | '3m' | '6m' | 'custom'>('1m')
const from = ref('')
const to = ref(today)
const busy = ref(false)
const error = ref('')

const PERIODS = [['1m', 'Last 1 month'], ['3m', 'Last 3 months'], ['6m', 'Last 6 months'], ['custom', 'Custom dates']] as const
const invalid = computed(() => {
  if (period.value !== 'custom') return ''
  if (!from.value || !to.value) return 'Pick a from and a to date.'
  if (from.value > today || to.value > today) return "Dates can't be later than today."
  if (from.value > to.value) return 'The from date is after the to date.'
  return ''
})

async function go() {
  if (invalid.value) return
  busy.value = true
  error.value = ''
  const q = new URLSearchParams({ format: format.value, period: period.value })
  if (period.value === 'custom') { q.set('from', from.value); q.set('to', to.value) }
  try {
    await download(`/api/export/all-data?${q}`, `${props.name}.${format.value}`)
    emit('close')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Modal title="Download quote data" @close="emit('close')">
    <div class="space-y-4 text-sm">
      <fieldset>
        <legend class="label mb-1">Format</legend>
        <div class="flex gap-4">
          <label class="flex items-center gap-2"><input v-model="format" type="radio" value="xlsx" /> Excel (.xlsx)</label>
          <label class="flex items-center gap-2"><input v-model="format" type="radio" value="csv" /> CSV (.csv)</label>
        </div>
        <p class="mt-1 text-xs text-slate-500">{{ format === 'xlsx' ? 'All sheets: quotes, line items, discounts, fees & taxes, field guide and rules.' : 'One row per quote (the Quotes sheet).' }}</p>
      </fieldset>
      <fieldset>
        <legend class="label mb-1">Quotes received in</legend>
        <select v-model="period" class="input" aria-label="Period">
          <option v-for="[v, l] in PERIODS" :key="v" :value="v">{{ l }}</option>
        </select>
        <div v-if="period === 'custom'" class="mt-2 grid grid-cols-2 gap-2">
          <label class="label">From<input v-model="from" type="date" class="input mt-1" :max="to || today" /></label>
          <label class="label">To<input v-model="to" type="date" class="input mt-1" :min="from || undefined" :max="today" /></label>
        </div>
      </fieldset>
      <p v-if="invalid" class="text-xs text-rose-600">{{ invalid }}</p>
      <p v-if="error" class="text-xs text-rose-600">{{ error }}</p>
    </div>
    <template #actions>
      <button class="btn-secondary" @click="emit('close')">Cancel</button>
      <button class="btn-primary" :disabled="busy || !!invalid" @click="go">{{ busy ? 'Preparing…' : 'Download' }}</button>
    </template>
  </Modal>
</template>
