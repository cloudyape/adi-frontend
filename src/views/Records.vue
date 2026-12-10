<script setup lang="ts">
import ExportDialog from '../components/ExportDialog.vue'
import { onMounted, reactive, ref, watch } from 'vue'
import { api, money, type Extracted } from '../api'
import PageHeader from '../components/PageHeader.vue'
import Icon from '../components/Icon.vue'
import Modal from '../components/Modal.vue'
import { download } from '../auth'

type Rec = Extracted & { id: number; document_id: number; verified: boolean }
const filters = reactive({ vendor: '', doc_type: '', date_from: '', date_to: '' })
const items = ref<Rec[]>([])
const load = async () => {
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) as Record<string, string>
  items.value = (await api.records(params)).items
}
watch(filters, load)
onMounted(load)
// Custom quote fields (Settings page) become extra CSV columns
const customCols = ref<{ key: string; label: string }[]>([])
onMounted(async () => { try { customCols.value = (await api.settings()).active.data.custom_fields.filter((c) => c.level === 'quote') } catch { /* none */ } })

// Delete a quote and its extracted data (asks first)
const toDelete = ref<Rec | null>(null)
const deleting = ref(false)
const deleteError = ref('')
async function confirmDelete() {
  if (!toDelete.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await api.deleteDocument(toDelete.value.document_id)
    items.value = items.value.filter((r) => r.id !== toDelete.value!.id)
    toDelete.value = null
  } catch (e) {
    deleteError.value = (e as Error).message
  } finally {
    deleting.value = false
  }
}

const units = (r: Rec) => r.line_items.map((li) => [li.series, li.model].filter(Boolean).join(' ')).filter(Boolean)
const optionsText = (li: Rec['line_items'][number]) =>
  (li.options ?? []).map((o) => (o.price != null ? `${o.name} (${o.price})` : o.name)).join('; ')

// One CSV row per line item, with the quote's header fields repeated, so models/options/margins stay per unit.
function exportCsv() {
  const cols = ['document_type', 'document_number', 'document_date', 'valid_until', 'dealer', 'customer',
    'currency', 'line', 'series', 'model', 'description', 'quantity', 'base_price', 'options', 'unit_price', 'line_amount',
    'line_margin_by', 'line_margin_by_pct', 'subtotal', 'tax_total', 'total', 'margin_by', 'margin_by_pct',
    'payment_terms', 'comment_notes', 'verified', ...customCols.value.map((c) => c.label)]
  const rows = items.value.flatMap((r) => (r.line_items.length ? r.line_items : [null]).map((li, i) => [
    r.document_type, r.document_number, r.document_date, r.valid_until, r.vendor.name, r.buyer.name,
    r.currency, li ? i + 1 : '', li?.series, li?.model, li?.description, li?.quantity, li?.base_price, li ? optionsText(li) : '',
    li?.unit_price, li?.amount, li?.margin_amount, li?.margin_percent, r.subtotal, r.tax_total, r.total,
    r.margin_amount, r.margin_percent, r.payment_terms, r.notes, r.verified, ...customCols.value.map((c) => r.custom_fields?.[c.key])]))
  const esc = (v: unknown) => (v == null ? '' : `"${String(v).replace(/"/g, '""')}"`)
  const csv = [cols.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = 'financial-records.csv'
  a.click()
}
const showExport = ref(false)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="Financial records" icon="records" subtitle="Clean data from accepted and approved quotes, ready for export.">
      <button class="btn-secondary" @click="exportCsv"><Icon name="download" :size="16" />Export CSV</button>
      <button class="btn-secondary" @click="showExport = true"><Icon name="download" :size="16" />All data (Excel)</button>
      <button class="btn-primary" @click="download('/api/export/quotes.xlsx', 'KTC CE Quotes.xlsx')"><Icon name="table" :size="16" />KTC quotes sheet</button>
    </PageHeader>
    <div class="rise flex flex-wrap gap-2">
      <input v-model.lazy="filters.vendor" class="input max-w-xs" placeholder="Dealer" />
      <select v-model="filters.doc_type" class="input w-auto">
        <option value="">All types</option>
        <option v-for="t in ['invoice', 'quotation', 'proforma_invoice', 'credit_note', 'purchase_order']" :key="t" :value="t">{{ t.replace('_', ' ') }}</option>
      </select>
      <input v-model="filters.date_from" type="date" class="input w-auto" />
      <input v-model="filters.date_to" type="date" class="input w-auto" />
    </div>
    <div class="card rise overflow-x-auto">
      <table class="min-w-full divide-y divide-slate-100">
        <thead><tr>
          <th class="th">Type</th><th class="th">Number</th><th class="th">Date</th><th class="th">Dealer</th><th class="th">Series / Model</th>
          <th class="th text-right">Subtotal</th><th class="th text-right">Tax</th><th class="th text-right">Total</th>
          <th class="th text-right">Margin By</th><th class="th text-right">Margin By %</th><th class="th">Notes</th><th class="th"></th><th class="th text-right">Delete</th>
        </tr></thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="r in items" :key="r.id" class="cursor-pointer hover:bg-slate-50" @click="$router.push(`/documents/${r.document_id}`)">
            <td class="td text-xs">{{ r.document_type.replace('_', ' ') }}</td>
            <td class="td font-medium">{{ r.document_number ?? '—' }}</td>
            <td class="td whitespace-nowrap">{{ r.document_date ?? '—' }}</td>
            <td class="td max-w-56 truncate">{{ r.vendor.name }}</td>
            <td class="td max-w-48 text-xs">
              <div class="truncate" :title="units(r).join(', ')">{{ units(r)[0] ?? '—' }}</div>
              <div v-if="units(r).length > 1" class="text-slate-400">+{{ units(r).length - 1 }} more</div>
            </td>
            <td class="td text-right tabular-nums">{{ money(r.subtotal, r.currency) }}</td>
            <td class="td text-right tabular-nums">{{ money(r.tax_total, r.currency) }}</td>
            <td class="td text-right font-medium tabular-nums">{{ money(r.total, r.currency) }}</td>
            <td class="td text-right tabular-nums">{{ money(r.margin_amount, r.currency) }}</td>
            <td class="td text-right tabular-nums">{{ r.margin_percent != null ? `${r.margin_percent}%` : '—' }}</td>
            <td class="td max-w-48 truncate text-xs text-slate-600" :title="r.notes ?? ''">{{ r.notes ?? '—' }}</td>
            <td class="td"><span v-if="r.verified" class="text-xs text-emerald-700">verified</span></td>
            <td class="td text-right" @click.stop>
              <button class="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                :aria-label="`Delete quote ${r.document_number ?? r.id}`" title="Delete quote" @click="toDelete = r; deleteError = ''">
                <Icon name="trash" :size="16" />
              </button>
            </td>
          </tr>
          <tr v-if="!items.length"><td class="td text-slate-400" colspan="13">No records yet.</td></tr>
        </tbody>
      </table>
    </div>

    <Modal v-if="toDelete" title="Delete this quote?" @close="toDelete = null">
      <p class="text-sm text-slate-600">
        <b class="text-slate-900">{{ toDelete.vendor.name ?? 'Unknown dealer' }}</b>, quote {{ toDelete.document_number ?? '—' }}
        ({{ money(toDelete.total, toDelete.currency) }}). The quote, its extracted data and its file are deleted for good.
      </p>
      <p v-if="deleteError" class="mt-2 text-sm text-rose-600">{{ deleteError }}</p>
      <template #actions>
        <button class="btn-secondary" @click="toDelete = null">Cancel</button>
        <button class="btn-danger" :disabled="deleting" @click="confirmDelete"><Icon name="trash" :size="15" />Delete</button>
      </template>
    </Modal>
    <ExportDialog v-if="showExport" name="All quote data" @close="showExport = false" />
  </div>
</template>
