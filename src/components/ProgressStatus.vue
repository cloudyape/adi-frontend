<script setup lang="ts">
import { computed } from 'vue'
import type { DocSummary } from '../api'
import StatusBadge from './StatusBadge.vue'

// Status cell with live progress: a bar and the current step while a document is being processed,
// "x of N quotes done" for a merged PDF, and the plain status badge once it's finished.
const props = defineProps<{ doc: Pick<DocSummary, 'status' | 'stage' | 'progress' | 'packet_progress'>; wide?: boolean }>()

const view = computed(() => {
  const d = props.doc
  if (d.status === 'received') return { pct: null, label: 'Waiting in queue' }
  if (d.status === 'processing') return { pct: Math.max(3, Math.min(99, d.progress ?? 5)), label: d.stage ?? 'Processing' }
  const p = d.packet_progress
  if (d.status === 'split' && p && p.done < p.total)
    return { pct: Math.round((p.done / Math.max(p.total, 1)) * 100), label: `${p.done} of ${p.total} quotes done` }
  return null
})
</script>

<template>
  <div v-if="view" :class="wide ? 'w-full' : 'w-44'" role="progressbar" :aria-valuenow="view.pct ?? undefined"
       aria-valuemin="0" aria-valuemax="100" :aria-label="view.label">
    <div class="flex items-baseline justify-between gap-2 text-xs">
      <span class="truncate text-sky-800" :title="view.label">{{ view.label }}</span>
      <span v-if="view.pct !== null" class="shrink-0 tabular-nums text-slate-500">{{ view.pct }}%</span>
    </div>
    <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-sky-100">
      <div v-if="view.pct !== null" class="h-full rounded-full bg-sky-500 transition-[width] duration-700 ease-out"
           :style="{ width: `${view.pct}%` }" />
      <div v-else class="progress-indeterminate h-full w-1/3 rounded-full bg-sky-300" />
    </div>
  </div>
  <StatusBadge v-else :status="doc.status" />
</template>

<style scoped>
.progress-indeterminate { animation: slide 1.4s ease-in-out infinite; }
@keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(300%); } }
@media (prefers-reduced-motion: reduce) { .progress-indeterminate { animation: none; width: 100%; opacity: .5; } }
</style>
