<script setup lang="ts">
// A worker's dashboard: where each of their quotes stands, an upload box, and their latest quotes.
import { onMounted, onUnmounted, ref } from 'vue'
import { api, isBusy, type DocSummary } from '../api'
import { auth } from '../auth'
import DocTable from '../components/DocTable.vue'
import PageHeader from '../components/PageHeader.vue'
import StatCard from '../components/StatCard.vue'
import UploadBox from '../components/UploadBox.vue'
import ExportDialog from '../components/ExportDialog.vue'

const STAGES = [
  { key: 'processed', label: 'Processed', status: 'extracted', icon: 'documents', tone: 'indigo' },
  { key: 'fixes', label: 'Needs fixes', status: 'needs_review,failed,duplicate,ignored', icon: 'alert', tone: 'amber' },
  { key: 'review', label: 'Sent for review', status: 'under_review', icon: 'clock', tone: 'sky' },
  { key: 'fix', label: 'Corrections requested', status: 'corrections_requested', icon: 'alert', tone: 'violet' },
  { key: 'approved', label: 'Approved', status: 'approved', icon: 'check', tone: 'emerald' },
  { key: 'rejected', label: 'Rejected', status: 'rejected', icon: 'ban', tone: 'rose' },
] as const

const counts = ref<Record<string, number>>({})
const recent = ref<DocSummary[]>([])
let timer: number | undefined

async function load() {
  const [list, ...totals] = await Promise.all([
    api.documents({ limit: 10 }),
    ...STAGES.map((s) => api.documents({ status: s.status, limit: 1 })),
  ])
  recent.value = list.items
  counts.value = Object.fromEntries(STAGES.map((s, i) => [s.key, totals[i].total]))
  clearTimeout(timer)
  timer = window.setTimeout(load, recent.value.some(isBusy) ? 2000 : 15000)
}
onMounted(load)
onUnmounted(() => clearTimeout(timer))
const showExport = ref(false)
</script>

<template>
  <div class="space-y-6">
    <PageHeader :title="`Welcome${auth.me?.name ? `, ${auth.me.name}` : ''}`" icon="dashboard"
      subtitle="Upload a quote, check what was read, then send it for review." />
    <div class="rise grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
      <StatCard v-for="s in STAGES" :key="s.key" :label="s.label" :value="counts[s.key] ?? '—'" :icon="s.icon" :tone="s.tone" />
    </div>
    <UploadBox class="rise" @uploaded="load" />
    <section class="rise space-y-3">
      <div class="flex items-center justify-between">
        <h2 class="text-base font-semibold text-slate-900">Latest quotes</h2>
        <div class="flex items-center gap-4">
          <button class="text-sm font-medium text-indigo-600 hover:underline" @click="showExport = true">Download Excel</button>
          <RouterLink to="/documents" class="text-sm font-medium text-indigo-600 hover:underline">All my quotes</RouterLink>
        </div>
      </div>
      <DocTable :items="recent" />
    </section>
    <ExportDialog v-if="showExport" name="My quote data" @close="showExport = false" />
  </div>
</template>
