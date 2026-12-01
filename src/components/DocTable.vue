<script setup lang="ts">
import { money, pct, usd, when, type DocSummary } from '../api'
import { isAdmin } from '../auth'
import ComplexityBadge from './ComplexityBadge.vue'
import Icon from './Icon.vue'
import ProgressStatus from './ProgressStatus.vue'

defineProps<{ items: DocSummary[]; showError?: boolean }>()

const initials = (name: string | null) =>
  (name ?? '?').replace(/[^A-Za-z0-9 &]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'
const hues = ['bg-indigo-50 text-indigo-700', 'bg-sky-50 text-sky-700', 'bg-emerald-50 text-emerald-700', 'bg-amber-50 text-amber-800', 'bg-violet-50 text-violet-700', 'bg-rose-50 text-rose-700']
const hueOf = (name: string | null) => hues[[...(name ?? '')].reduce((n, c) => n + c.charCodeAt(0), 0) % hues.length]
const scoreTone = (v: number | null) => (v == null ? 'bg-slate-300' : v >= 0.9 ? 'bg-emerald-500' : v >= 0.7 ? 'bg-amber-400' : 'bg-rose-500')
</script>

<template>
  <div class="card overflow-hidden">
    <div class="overflow-x-auto">
      <table class="min-w-full divide-y divide-slate-100">
        <thead>
          <tr>
            <th class="th">Document</th><th class="th">Status</th><th class="th">Dealer</th><th class="th text-right">Total</th><th class="th text-right">Down payment</th>
            <template v-if="isAdmin()"><th class="th">Complexity</th><th class="th">Engine</th><th class="th text-right">Score</th><th class="th text-right">Cost</th></template>
            <th class="th">Received</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="d in items" :key="d.id" class="group cursor-pointer transition hover:bg-indigo-50/40" tabindex="0"
              @click="$router.push(`/documents/${d.id}`)" @keydown.enter="$router.push(`/documents/${d.id}`)">
            <td class="td max-w-72">
              <div class="flex items-center gap-3">
                <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition group-hover:bg-indigo-100 group-hover:text-indigo-700">
                  <Icon :name="d.status === 'split' ? 'layers' : 'documents'" :size="16" />
                </span>
                <div class="min-w-0">
                  <div class="truncate font-medium text-slate-900">{{ d.document_number ? `#${d.document_number}` : d.filename }}</div>
                  <div class="truncate text-xs text-slate-500">
                    <template v-if="d.parent_id">pages {{ d.page_start }}<template v-if="d.page_end !== d.page_start">–{{ d.page_end }}</template> of merged PDF #{{ d.parent_id }}</template>
                    <template v-else>{{ d.document_number ? d.filename : d.email_subject ?? d.source }}</template>
                  </div>
                  <div v-if="isAdmin() && d.owner_role === 'worker'" class="truncate text-xs text-slate-500">from {{ d.owner_name || d.owner_email }}</div>
                  <div v-if="showError && d.error" class="mt-0.5 truncate text-xs text-amber-700" :title="d.error">{{ d.error }}</div>
                </div>
              </div>
            </td>
            <td class="td"><ProgressStatus :doc="d" /></td>
            <td class="td max-w-56">
              <div v-if="d.vendor_name" class="flex items-center gap-2">
                <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold" :class="hueOf(d.vendor_name)">{{ initials(d.vendor_name) }}</span>
                <span class="truncate">{{ d.vendor_name }}</span>
              </div>
              <span v-else class="text-slate-400">—</span>
            </td>
            <td class="td text-right font-medium whitespace-nowrap tabular-nums text-slate-900">{{ money(d.total, d.currency) }}</td>
            <td class="td text-right whitespace-nowrap tabular-nums text-slate-600">{{ d.down_payment == null ? '—' : money(d.down_payment, d.currency) }}</td>
            <template v-if="isAdmin()">
              <td class="td"><ComplexityBadge :level="d.complexity" /></td>
              <td class="td text-xs whitespace-nowrap text-slate-600">{{ d.final_engine?.replace(/_/g, ' ') ?? '—' }}</td>
              <td class="td text-right">
                <span class="inline-flex items-center gap-1.5 tabular-nums">
                  <span class="h-1.5 w-1.5 rounded-full" :class="scoreTone(d.confidence)" />{{ pct(d.confidence) }}
                </span>
              </td>
              <td class="td text-right tabular-nums text-slate-500">{{ usd(d.total_cost_usd) }}</td>
            </template>
            <td class="td text-xs whitespace-nowrap text-slate-500">{{ when(d.created_at) }}</td>
          </tr>
          <tr v-if="!items.length">
            <td class="td py-12 text-center text-slate-400" :colspan="isAdmin() ? 10 : 6">
              <Icon name="documents" :size="28" class="mx-auto mb-2" />Nothing here yet.
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
