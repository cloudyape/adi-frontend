<script setup lang="ts">
import { computed } from 'vue'
import { isDealer } from '../auth'
const props = defineProps<{ status: string }>()
const styles: Record<string, string> = {
  extracted: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  approved: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  needs_review: 'bg-amber-50 text-amber-800 ring-amber-200',
  under_review: 'bg-sky-50 text-sky-800 ring-sky-200',
  corrections_requested: 'bg-orange-50 text-orange-800 ring-orange-200',
  failed: 'bg-rose-50 text-rose-700 ring-rose-200',
  rejected: 'bg-rose-50 text-rose-700 ring-rose-200',
  processing: 'bg-sky-50 text-sky-700 ring-sky-200',
  received: 'bg-slate-50 text-slate-600 ring-slate-200',
  ignored: 'bg-slate-50 text-slate-400 ring-slate-200',
  duplicate: 'bg-violet-50 text-violet-700 ring-violet-200',
  split: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  processed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  needs_fixes: 'bg-amber-50 text-amber-800 ring-amber-200',
}
// A dealer sees: processed, needs fixes, sent for review, corrections requested, approved, rejected
const DEALER_VIEW: Record<string, string> = {
  received: 'processing', processing: 'processing', extracted: 'processed', needs_review: 'needs_fixes', failed: 'needs_fixes',
  duplicate: 'needs_fixes', ignored: 'needs_fixes',
}
const LABELS: Record<string, string> = { split: 'merged PDF', processing: 'reading', under_review: 'sent for review' }
const shown = computed(() => (isDealer() ? DEALER_VIEW[props.status] ?? props.status : props.status))
const cls = computed(() => styles[shown.value] ?? styles.received)
const label = computed(() => (isDealer() && LABELS[shown.value]) || (shown.value === 'split' ? LABELS.split : shown.value.replaceAll('_', ' ')))
</script>
<template>
  <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset" :class="cls">
    <span class="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
    {{ label }}
  </span>
</template>
