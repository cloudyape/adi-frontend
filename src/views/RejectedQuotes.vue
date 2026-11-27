<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { api, money, usd, when, type ReprocessResult, type RejectedRow } from '../api'
import Icon from '../components/Icon.vue'
import Modal from '../components/Modal.vue'
import PageHeader from '../components/PageHeader.vue'
import { download } from '../auth'

const emit = defineEmits<{ changed: [] }>()
const filters = reactive({ reason: '', q: '', date_from: '', date_to: '' })
const items = ref<RejectedRow[]>([])
const reasons = ref<{ reason: string; count: number }[]>([])
const total = computed(() => reasons.value.reduce((s, r) => s + r.count, 0))
const loading = ref(false)
const params = () => Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) as Record<string, string>
async function load() {
  loading.value = true
  try {
    const r = await api.rejected(params())
    items.value = r.items
    reasons.value = r.reasons
    selected.value = new Set([...selected.value].filter((id) => r.items.some((i) => i.id === id)))
  } finally {
    loading.value = false
  }
}
watch(filters, load)
onMounted(load)

const pages = (r: RejectedRow) => (r.page_start == null ? '' : r.page_start === r.page_end ? `p${r.page_start}` : `p${r.page_start}–${r.page_end}`)

// Selection + reprocess with the latest settings
const selected = ref(new Set<number>())
const allShown = computed(() => items.value.length > 0 && items.value.every((i) => selected.value.has(i.id)))
function toggleAll() { selected.value = allShown.value ? new Set() : new Set(items.value.map((i) => i.id)) }
function toggle(id: number) {
  const s = new Set(selected.value)
  if (s.has(id)) s.delete(id); else s.add(id)
  selected.value = s
}
const plan = ref<(ReprocessResult & { ids: number[] }) | null>(null)
const busy = ref(false)
const message = ref('')
async function askReprocess() {
  const ids = selected.value.size ? [...selected.value] : items.value.map((i) => i.id)
  if (!ids.length) return
  plan.value = { ...(await api.reprocessMany({ document_ids: ids, dry_run: true })), ids }
}
async function runReprocess() {
  if (!plan.value) return
  busy.value = true
  try {
    const r = await api.reprocessMany({ document_ids: plan.value.ids })
    message.value = `${r.count} quote${r.count === 1 ? '' : 's'} sent for reprocessing with settings v${r.settings_version}. They leave this list once processed; check them in the review queue.`
    plan.value = null
    selected.value = new Set()
    await load()
    emit('changed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="Rejected quotes" icon="ban" subtitle="Quotes a reviewer rejected, with the reason. Fix the setting behind the most common reason, then reprocess them.">
      <button class="btn-secondary" :disabled="!items.length" @click="askReprocess">
        <Icon name="refresh" :size="16" />Reprocess {{ selected.size ? `${selected.size} selected` : 'all shown' }}
      </button>
      <button class="btn-primary" @click="download(api.rejectedXlsxUrl(params()), 'Rejected quotes.xlsx')"><Icon name="download" :size="16" />Download Excel</button>
    </PageHeader>

    <div v-if="message" class="card rise flex items-start justify-between gap-3 border-emerald-200 bg-emerald-50/60 p-3 text-sm text-emerald-800">
      <span>{{ message }}</span>
      <button class="text-emerald-700 hover:text-emerald-900" aria-label="Dismiss" @click="message = ''">✕</button>
    </div>

    <!-- Rejections by reason: click one to filter -->
    <div class="rise flex flex-wrap gap-2">
      <button class="rounded-full px-3 py-1 text-xs font-medium ring-1 transition"
        :class="!filters.reason ? 'bg-indigo-600 text-on-accent ring-indigo-600' : 'bg-white text-slate-600 ring-slate-200 hover:ring-slate-300'"
        @click="filters.reason = ''">All reasons · {{ total }}</button>
      <button v-for="r in reasons" :key="r.reason" class="rounded-full px-3 py-1 text-xs font-medium ring-1 transition"
        :class="filters.reason === r.reason ? 'bg-rose-600 text-on-accent ring-rose-600' : 'bg-white text-slate-600 ring-slate-200 hover:ring-slate-300'"
        @click="filters.reason = filters.reason === r.reason ? '' : r.reason">{{ r.reason }} · {{ r.count }}</button>
    </div>

    <div class="rise flex flex-wrap gap-2">
      <input v-model.lazy="filters.q" class="input max-w-xs" placeholder="Search dealer, quote no., model, note" aria-label="Search" />
      <label class="flex items-center gap-1.5 text-xs text-slate-500">From <input v-model="filters.date_from" type="date" class="input w-auto" /></label>
      <label class="flex items-center gap-1.5 text-xs text-slate-500">To <input v-model="filters.date_to" type="date" class="input w-auto" /></label>
    </div>

    <div class="card rise overflow-x-auto">
      <table class="min-w-full divide-y divide-slate-100">
        <thead><tr>
          <th class="th w-8"><input type="checkbox" :checked="allShown" aria-label="Select all shown" @change="toggleAll" /></th>
          <th class="th">Rejected</th><th class="th">Reason</th><th class="th">Dealer</th><th class="th">Quote no.</th>
          <th class="th">Date</th><th class="th">Models</th><th class="th text-right">Total</th><th class="th">File</th><th class="th">Settings</th>
        </tr></thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="r in items" :key="r.id" class="cursor-pointer hover:bg-slate-50" @click="$router.push(`/documents/${r.id}`)">
            <td class="td" @click.stop><input type="checkbox" :checked="selected.has(r.id)" :aria-label="`Select quote ${r.id}`" @change="toggle(r.id)" /></td>
            <td class="td whitespace-nowrap text-xs text-slate-500">
              {{ r.rejected_at ? when(r.rejected_at) : '—' }}<div v-if="r.rejected_by">{{ r.rejected_by }}</div>
            </td>
            <td class="td max-w-64 min-w-44">
              <div class="font-medium text-rose-700">{{ r.reason }}</div>
              <div v-if="r.note" class="line-clamp-2 text-xs text-slate-500" :title="r.note">{{ r.note }}</div>
            </td>
            <td class="td max-w-48 truncate">{{ r.dealer ?? '—' }}</td>
            <td class="td whitespace-nowrap">{{ r.document_number ?? '—' }}</td>
            <td class="td whitespace-nowrap">{{ r.document_date ?? '—' }}</td>
            <td class="td max-w-40 truncate text-xs" :title="r.models ?? ''">{{ r.models ?? '—' }}</td>
            <td class="td text-right tabular-nums">{{ money(r.total, r.currency) }}</td>
            <td class="td max-w-56 text-xs">
              <div class="truncate" :title="r.parent_filename ?? r.filename">{{ r.parent_filename ?? r.filename }}</div>
              <div v-if="pages(r)" class="text-slate-400">{{ pages(r) }}</div>
            </td>
            <td class="td text-xs text-slate-500">{{ r.settings_version ? `v${r.settings_version}` : '—' }}</td>
          </tr>
          <tr v-if="!items.length"><td class="td text-slate-400" colspan="10">{{ loading ? 'Loading…' : 'No rejected quotes.' }}</td></tr>
        </tbody>
      </table>
    </div>

    <Modal v-if="plan" title="Reprocess with the latest settings?" @close="plan = null">
      <div class="space-y-2 text-sm text-slate-600">
        <p><b class="text-slate-900">{{ plan.count }}</b> quote{{ plan.count === 1 ? '' : 's' }} will be extracted again with settings <b class="text-slate-900">v{{ plan.settings_version }}</b>.</p>
        <p>Estimated cost about <b class="text-slate-900">{{ usd(plan.estimated_cost_usd) }}</b> (what they cost last time).</p>
        <p v-if="plan.skipped.length" class="text-amber-700">{{ plan.skipped.length }} skipped: {{ plan.skipped[0].reason }}.</p>
        <p class="text-xs text-slate-500">Each quote keeps what it said before, so you can compare on its page.</p>
      </div>
      <template #actions>
        <button class="btn-secondary" @click="plan = null">Cancel</button>
        <button class="btn-primary" :disabled="busy || !plan.count" @click="runReprocess">Reprocess {{ plan.count }}</button>
      </template>
    </Modal>
  </div>
</template>
