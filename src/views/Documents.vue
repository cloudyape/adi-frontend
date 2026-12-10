<script setup lang="ts">
import { onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { api, isBusy, type DocSummary } from '../api'
import DocTable from '../components/DocTable.vue'
import UploadBox from '../components/UploadBox.vue'
import PageHeader from '../components/PageHeader.vue'
import ExportDialog from '../components/ExportDialog.vue'
import Icon from '../components/Icon.vue'
import { isAdmin } from '../auth'

// A worker filters by where their quote stands; admins by the detailed status
const WORKER_STATUSES = [
  { value: 'received,processing', label: 'reading' },
  { value: 'extracted', label: 'processed' },
  { value: 'needs_review,failed,duplicate,ignored', label: 'needs fixes' },
  { value: 'under_review', label: 'sent for review' },
  { value: 'corrections_requested', label: 'corrections requested' },
  { value: 'approved', label: 'approved' },
  { value: 'rejected', label: 'rejected' },
]
const ADMIN_STATUSES = ['under_review', 'corrections_requested', 'extracted', 'needs_review', 'duplicate', 'approved', 'rejected', 'processing', 'failed', 'ignored', 'split']
  .map((s) => ({ value: s, label: s === 'split' ? 'merged PDF' : s.replaceAll('_', ' ') }))
const statuses = isAdmin() ? ADMIN_STATUSES : WORKER_STATUSES

const filters = reactive({ q: '', status: '', complexity: '', doc_type: '' })
const items = ref<DocSummary[]>([])
const total = ref(0)
const offset = ref(0)
const limit = 50
let timer: number | undefined

async function load() {
  const r = await api.documents({ ...filters, limit, offset: offset.value })
  items.value = r.items
  total.value = r.total
  schedule()
}
// Refresh every 2 s while anything on the page is still processing, every 10 s otherwise
function schedule() {
  clearTimeout(timer)
  timer = window.setTimeout(load, items.value.some(isBusy) ? 2000 : 10000)
}
watch(filters, () => { offset.value = 0; load() })
onMounted(load)
onUnmounted(() => clearTimeout(timer))
const showExport = ref(false)
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="isAdmin() ? 'Documents' : 'My quotes'" icon="documents"
      :subtitle="isAdmin() ? 'Every file received, with live progress while it\'s being read.' : 'The quotes you uploaded. Open one to check it and send it for review.'">
      <button class="btn-secondary" @click="showExport = true"><Icon name="download" :size="16" />Download Excel</button>
    </PageHeader>
    <UploadBox class="rise" @uploaded="load" />
    <div class="rise flex flex-wrap gap-2">
      <div class="relative w-full max-w-sm">
        <Icon name="search" :size="16" class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
        <input v-model.lazy="filters.q" class="input !pl-9" placeholder="Search dealer, quote number, file…" />
      </div>
      <select v-model="filters.status" class="input w-auto">
        <option value="">All statuses</option>
        <option v-for="s in statuses" :key="s.value" :value="s.value">{{ s.label }}</option>
      </select>
      <select v-if="isAdmin()" v-model="filters.complexity" class="input w-auto">
        <option value="">All complexity</option>
        <option v-for="c in ['easy', 'medium', 'difficult']" :key="c" :value="c">{{ c }}</option>
      </select>
      <select v-if="isAdmin()" v-model="filters.doc_type" class="input w-auto">
        <option value="">All types</option>
        <option v-for="t in ['invoice', 'quotation', 'proforma_invoice', 'credit_note', 'purchase_order', 'other']" :key="t" :value="t">{{ t.replace('_', ' ') }}</option>
      </select>
    </div>
    <DocTable class="rise" :items="items" />
    <div class="flex items-center justify-between text-sm text-slate-500">
      <span>{{ total }} document(s)</span>
      <div class="flex gap-2">
        <button class="btn-secondary" :disabled="offset === 0" @click="offset -= limit; load()">Previous</button>
        <button class="btn-secondary" :disabled="offset + limit >= total" @click="offset += limit; load()">Next</button>
      </div>
    </div>
    <ExportDialog v-if="showExport" :name="isAdmin() ? 'All quote data' : 'My quote data'" @close="showExport = false" />
  </div>
</template>
