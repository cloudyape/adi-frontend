<script setup lang="ts">
import ClientPanel from '../components/ClientPanel.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { api, isBusy, money, pct, usd, when, type CustomFieldDef, type DocDetail, type Extracted, type Issue, type LineItem } from '../api'
import ComplexityBadge from '../components/ComplexityBadge.vue'
import ProgressStatus from '../components/ProgressStatus.vue'
import StatusBadge from '../components/StatusBadge.vue'
import Icon from '../components/Icon.vue'
import Modal from '../components/Modal.vue'
import RejectDialog from '../components/RejectDialog.vue'
import { authMode, fetchBlob, isAdmin } from '../auth'

const props = defineProps<{ id: string }>()
const emit = defineEmits<{ changed: [] }>()

const doc = ref<DocDetail | null>(null)
const form = ref<Extracted | null>(null)
const tab = ref<'data' | 'routing' | 'source'>('data')
const reviewer = ref(localStorage.getItem('adi.reviewer') ?? '')
const comment = ref('')
const busy = ref(false)
const error = ref('')
let timer: number | undefined
// Vue reactive proxies can't go through structuredClone; the data is plain JSON anyway.
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

const emptyDoc = (): Extracted => ({
  margin_amount: null, margin_percent: null,
  document_type: 'invoice', document_number: null, document_date: null, due_date: null, valid_until: null, po_number: null,
  currency: 'USD', vendor: { name: null }, buyer: { name: null }, line_items: [], subtotal: null,
  discount_total: null, tax_total: null, shipping: null, round_off: null,
  total: null, payment_terms: null, notes: null,
})

async function load(resetForm = true) {
  const wasBusy = !!doc.value && isBusy(doc.value)
  doc.value = await api.document(props.id)
  // Processing just finished (e.g. after Reprocess): show the new extraction, not the data from before it
  if (resetForm || (wasBusy && !isBusy(doc.value))) {
    form.value = clone(doc.value.record?.data ?? emptyDoc())
    rows.value = toRows(form.value)
  }
  clearInterval(timer)
  const busyChild = doc.value.children.some(isBusy)
  if (isBusy(doc.value) || busyChild) timer = window.setInterval(() => load(false), 2000)
}
onMounted(() => load())
onUnmounted(() => clearInterval(timer))

const best = computed(() => doc.value?.attempts.find((a) => a.accepted)
  ?? [...(doc.value?.attempts ?? [])].filter((a) => a.validation).sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))[0])
const issues = computed<Issue[]>(() => best.value?.validation?.issues ?? [])
const fieldLabel = (f: string) => f.replace(/^vendor\b/, 'dealer').replace(/^buyer\b/, 'customer')
const issueFor = (field: string) => issues.value.filter((i) => i.field === field || i.field.startsWith(`${field}[`))
const fieldClass = (field: string) => {
  const sev = issueFor(field)[0]?.severity
  return sev === 'critical' || sev === 'error' ? '!border-rose-400 !bg-rose-50' : sev === 'warning' ? '!border-amber-300' : ''
}
// The quote's lines as one simple list, in the quote's order. Each line is an item of its own.
// (Stored behind the scenes as units with their extra lines, which the KTC export needs.)
type Row = { unit: boolean; code: string; description: string; stock: string; serial: string; qty: string | number | null; price: string | number | null; src: LineItem | null; custom?: Record<string, unknown> }
const rows = ref<Row[]>([])
const CODE = /^\s*((?:AP-|DSB-)?[A-Z]{0,4}\d{3,}[A-Z0-9-]*)\s+(.*)$/i
function toRows(f: Extracted): Row[] {
  return (f.line_items ?? []).flatMap((li) => [
    { unit: true, code: li.model ?? '', description: li.description ?? '', stock: li.stock_number ?? '', serial: li.serial_number ?? '', qty: li.quantity ?? 1,
      price: li.base_price ?? li.unit_price ?? li.amount, src: li, custom: { ...(li.custom_fields ?? {}) } },
    ...(li.options ?? []).map((o) => {
      const m = CODE.exec(o.name ?? '')
      return { unit: false, code: m ? m[1] : '', description: m ? m[2] : (o.name ?? ''), stock: o.stock_number ?? '', serial: o.serial_number ?? '',
        qty: 1, price: o.price, src: null }
    }),
  ])
}
function fromRows(): LineItem[] {
  const out: LineItem[] = []
  for (const r of rows.value) {
    const qty = num(r.qty) ?? 1
    const price = num(r.price)
    if (r.unit || !out.length) {
      const base = r.src ? clone(r.src) : blankLine()
      out.push({ ...base, model: r.code.trim() || null, description: r.description.trim() || null, quantity: qty,
        stock_number: r.stock.trim() || null, serial_number: r.serial.trim() || null,
        custom_fields: customValues(r.custom, 'line'),
        base_price: price, unit_price: r.src && price === num(r.src.base_price) ? r.src.unit_price : price,
        amount: r.src && price === num(r.src.base_price) && qty === num(r.src.quantity) ? r.src.amount : price == null ? null : price * qty,
        options: [] })
    } else {
      const name = [qty > 1 ? `${qty} x` : '', r.code.trim(), r.description.trim()].filter(Boolean).join(' ')
      if (name) out[out.length - 1].options.push({ name, price: price == null ? null : price * qty,
        stock_number: r.stock.trim() || null, serial_number: r.serial.trim() || null })
    }
  }
  return out
}
const rowsTotal = computed(() => rows.value.reduce((s, r) => s + (num(r.price) ?? 0) * (num(r.qty) ?? 1), 0))
const linesCheck = computed(() => {
  const f = form.value
  if (!f || !rows.value.length) return null
  const sub = num(f.subtotal)
  if (sub == null) return null
  const after = rowsTotal.value - (num(f.discount_total) ?? 0)
  const inside = sub - rowsTotal.value  // a fee printed above the subtotal ("Admin fee 250, Subtotal 46,750")
  const fees = num(f.other_charges) ?? 0
  return { ok: Math.abs(after - sub) <= 1 || Math.abs(rowsTotal.value - sub) <= 1 || (inside > 0 && inside <= fees + 1), after, sub }
})
// Shown only when the quote has its own Options section: the lines after the machine line(s)
const optionNames = computed(() => rows.value.filter((r) => !r.unit && r.description.trim())
  .map((r) => [r.code.trim(), r.description.trim()].filter(Boolean).join(' ')))
// Editable: one option per ";". Changing the text updates the quote lines it came from: a renamed option
// renames its line, a new one adds a line, a deleted one removes its line.
const optionsText = computed({
  get: () => optionNames.value.join('; '),
  set(text: string) {
    const wanted = text.split(/;|\n/).map((t) => t.trim()).filter(Boolean)
    const optRows = rows.value.filter((r) => !r.unit && r.description.trim())
    const label = (r: Row) => [r.code.trim(), r.description.trim()].filter(Boolean).join(' ')
    // keep rows whose text is unchanged (with their prices), in their place
    const used = new Set<Row>()
    for (const name of wanted) {
      const same = optRows.find((r) => !used.has(r) && label(r) === name)
      if (same) used.add(same)
    }
    // a changed name keeps its line (and price) only when it's clearly the same option reworded;
    // otherwise the old line is removed and the name becomes a new line
    const words = (t: string) => new Set(t.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [])
    const similar = (x: string, y: string) => {
      const a = words(x), b = words(y)
      const shared = [...a].filter((w) => b.has(w)).length
      return a.size > 0 && b.size > 0 && shared / Math.min(a.size, b.size) >= 0.5
    }
    let fresh = wanted.filter((name) => !optRows.some((r) => used.has(r) && label(r) === name))
    for (const r of optRows) {
      if (used.has(r)) continue
      const name = fresh.find((n) => similar(n, label(r)))
      if (name === undefined) { rows.value.splice(rows.value.indexOf(r), 1); continue }
      fresh = fresh.filter((n) => n !== name)
      const m = CODE.exec(name)
      r.code = m ? m[1] : ''
      r.description = m ? m[2] : name
    }
    for (const name of fresh) {
      const m = CODE.exec(name)
      rows.value.push({ unit: false, code: m ? m[1] : '', description: m ? m[2] : name, stock: '', serial: '', qty: 1, price: null, src: null })
    }
  },
})
function addRow() { rows.value.push({ unit: false, code: '', description: '', stock: '', serial: '', qty: 1, price: null, src: null }) }
// Financing and incentive offers printed on the quote (APR deals, payment plans, rebates)
const offerKinds = [['finance_rate', 'Finance rate'], ['payment_plan', 'Payment plan'], ['rebate', 'Rebate'],
  ['cash_discount', 'Cash discount'], ['promo', 'Promo'], ['other', 'Other']] as const
function addOffer() { if (form.value) (form.value.offers ??= []).push({ kind: 'rebate', description: '', percent: null, amount: null, term_months: null, monthly_payment: null }) }
const canReview = computed(() => doc.value && !['received', 'processing', 'ignored'].includes(doc.value.status))
// A worker edits and sends a quote once it has been read, and again after an admin asks for corrections;
// while it is under review, approved or rejected the worker only reads it.
const SENDABLE = ['extracted', 'needs_review', 'failed', 'duplicate', 'corrections_requested']
const canSend = computed(() => !!doc.value && SENDABLE.includes(doc.value.status))
const fromWorker = computed(() => doc.value?.owner_role === 'worker')
// A worker edits only while the quote is theirs to send; an admin never edits a worker's quote (only the worker does)
const locked = computed(() => (isAdmin() ? fromWorker.value : !canSend.value))
// A worker can reprocess their quote unless it is approved, rejected or waiting for an admin's decision
const canReprocess = computed(() => !!doc.value && (isAdmin() || !['approved', 'rejected', 'under_review'].includes(doc.value.status)))
// Everything that happened to the quote: sent, sent back with a note, reprocessed, corrected, approved / rejected
const showHistory = ref(false)
const HISTORY_LABELS: Record<string, string> = {
  submit: 'Sent for review', request_changes: 'Corrections requested', reprocess: 'Reprocessed',
  correct: 'Corrections saved', approve: 'Approved', reject: 'Rejected',
}
const history = computed(() => [...(doc.value?.reviews ?? [])].reverse())
const lastAsk = computed(() => [...(doc.value?.reviews ?? [])].reverse().find((r) => r.action === 'request_changes'))
// The original file, fetched with the sign-in headers (an <iframe> can't send them)
const fileSrc = ref('')
watch(() => doc.value?.id, async (id) => {
  if (fileSrc.value) URL.revokeObjectURL(fileSrc.value)
  fileSrc.value = ''
  if (id != null) {
    try { fileSrc.value = URL.createObjectURL(await fetchBlob(api.fileUrl(id))) } catch { /* shown as empty */ }
  }
})
onUnmounted(() => { if (fileSrc.value) URL.revokeObjectURL(fileSrc.value) })
const isImage = computed(() => doc.value?.mime_type.startsWith('image/'))
const pages = (d: { page_start: number | null; page_end: number | null }) =>
  d.page_start == null ? '' : d.page_end === d.page_start ? `${d.page_start}` : `${d.page_start}–${d.page_end}`
const reason = (c: DocDetail['children'][number]) =>
  c.error ?? ({ extracted: 'Passed validation', approved: 'Approved', ignored: 'Not a quote or invoice', received: 'Waiting…', processing: 'Extracting…' } as Record<string, string>)[c.status] ?? '—'
const packetOrder = ['extracted', 'approved', 'needs_review', 'duplicate', 'failed', 'ignored', 'rejected', 'processing', 'received']
const sevClass: Record<string, string> = { critical: 'text-rose-700', error: 'text-rose-600', warning: 'text-amber-700' }

function num(v: unknown): number | null {
  if (v === '' || v == null) return null
  const n = Number(String(v).replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}
function normalized(): Extracted {
  const f = clone(form.value!)
  for (const k of ['subtotal', 'discount_total', 'tax_total', 'shipping', 'round_off', 'total',
    'margin_amount', 'margin_percent', 'other_charges', 'trade_in', 'down_payment'] as const)
    f[k] = num(f[k])
  f.offers = (f.offers ?? []).filter((o) => (o.description ?? '').trim() || num(o.percent) != null || num(o.amount) != null || num(o.monthly_payment) != null)
    .map((o) => ({ ...o, description: (o.description ?? '').trim() || null, percent: num(o.percent), amount: num(o.amount),
      term_months: num(o.term_months), monthly_payment: num(o.monthly_payment) }))
  f.line_items = fromRows().map((li) => ({
    ...li, quantity: num(li.quantity), unit_price: num(li.unit_price), discount: num(li.discount), tax_rate: num(li.tax_rate),
    amount: num(li.amount), base_price: num(li.base_price), msrp: num(li.msrp), margin_amount: num(li.margin_amount), margin_percent: num(li.margin_percent),
    series: li.series || null, model: li.model || null,
    options: (li.options ?? []).filter((o) => o.name?.trim()).map((o) => ({ name: o.name.trim(), price: num(o.price) })),
  }))
  f.custom_fields = customValues(f.custom_fields, 'quote')
  for (const k of ['document_number', 'document_date', 'due_date', 'valid_until', 'po_number', 'payment_terms', 'notes'] as const)
    if (f[k] === '') f[k] = null
  return f
}
function blankLine(): LineItem {
  return {
    description: '', quantity: null, unit: null, unit_price: null, discount: null, tax_rate: null, amount: null,
    series: null, model: null, options: [], base_price: null, margin_amount: null, margin_percent: null,
  }
}

async function act(action: 'approve' | 'reject' | 'correct' | 'request_changes' | 'submit', reason?: string, note?: string) {
  if (!doc.value) return
  busy.value = true
  error.value = ''
  localStorage.setItem('adi.reviewer', reviewer.value)
  try {
    const changed = JSON.stringify(normalized()) !== JSON.stringify(doc.value.record?.data ?? null)
    doc.value = await api.review(doc.value.id, {
      action, reviewer: reviewer.value || undefined, comment: (action === 'reject' ? note : comment.value) || undefined,
      // an admin's decision on a worker's quote never changes the worker's data
      reason, data: !['reject', 'request_changes'].includes(action) && changed && !(isAdmin() && fromWorker.value) ? normalized() : undefined,
    })
    form.value = clone(doc.value.record?.data ?? emptyDoc())
    rows.value = toRows(form.value)
    comment.value = ''
    showReject.value = false
    emit('changed')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
// Custom fields (defined on the Settings page)
const customDefs = ref<CustomFieldDef[]>([])
const quoteCustom = computed(() => customDefs.value.filter((c) => c.level === 'quote'))
const lineCustom = computed(() => customDefs.value.filter((c) => c.level === 'line'))
function customValues(raw: Record<string, unknown> | undefined, level: 'quote' | 'line'): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(raw ?? {}) }
  for (const c of customDefs.value.filter((d) => d.level === level)) {
    const v = out[c.key]
    if (v === '' || v == null) { delete out[c.key]; continue }
    if (c.type === 'number') { const n = num(v); if (n == null) delete out[c.key]; else out[c.key] = n }
    if (c.type === 'yesno' && typeof v === 'string') out[c.key] = v === 'true'
  }
  return out
}
const customInputType = (c: CustomFieldDef) => (c.type === 'date' ? 'date' : 'text')
const customFor = (obj: { custom_fields?: Record<string, unknown> } | Row, line = false) =>
  (line ? ((obj as Row).custom ??= {}) : ((obj as Extracted).custom_fields ??= {})) as Record<string, string | number | boolean | null>

// Reject asks for a reason first (popup)
const showReject = ref(false)
function openReject() { error.value = ''; showReject.value = true }

// Reprocess runs the quote again with the active settings version
const activeVersion = ref<number | null>(null)
onMounted(async () => {
  try {
    const st = await api.settings()
    activeVersion.value = st.active.version
    customDefs.value = st.active.data.custom_fields ?? []
  } catch { /* settings unavailable */ }
})
const confirmApprovedReprocess = ref(false)
async function reprocess(force = false) {
  if (!doc.value) return
  if (doc.value.status === 'approved' && !force) { confirmApprovedReprocess.value = true; return }
  confirmApprovedReprocess.value = false
  await api.reprocess(doc.value.id, force)
  await load()
}
const show = (v: unknown) => (v == null || v === '' ? '—' : typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(v))
const lastRejection = computed(() => [...(doc.value?.reviews ?? [])].reverse().find((r) => r.action === 'reject'))
const headerFields: [keyof Extracted, string, string?][] = [
  ['document_number', 'Document number'], ['document_date', 'Date', 'date'], ['due_date', 'Due date', 'date'],
  ['valid_until', 'Valid until', 'date'], ['po_number', 'PO number'], ['currency', 'Currency'],
]
const totalFields: [keyof Extracted, string][] = [
  ['subtotal', 'Subtotal'], ['discount_total', 'Discount'], ['tax_total', 'Tax total'], ['shipping', 'Shipping'], ['other_charges', 'Fees'], ['trade_in', 'Trade-in'], ['down_payment', 'Down payment'],
  ['round_off', 'Round off'], ['total', 'Grand total'],
  ['margin_amount', 'Margin By'], ['margin_percent', 'Margin By %'],
]
</script>

<template>
  <div v-if="doc" class="space-y-5">
    <RouterLink to="/documents" class="inline-flex items-center gap-1 text-sm font-medium text-slate-500 transition hover:text-indigo-600">
      <span aria-hidden="true">←</span> {{ isAdmin() ? 'Documents' : 'My quotes' }}
    </RouterLink>
    <header class="card rise relative flex flex-wrap items-start justify-between gap-4 overflow-hidden p-5">
      <div class="pointer-events-none absolute -top-16 -right-10 h-40 w-40 rounded-full bg-indigo-500/10 blur-3xl" />
      <div class="relative flex min-w-0 items-start gap-3.5">
        <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 text-on-accent shadow-lg shadow-indigo-500/25">
          <Icon :name="doc.packet ? 'layers' : 'documents'" :size="20" />
        </span>
        <div class="min-w-0">
          <h1 class="truncate text-xl font-semibold tracking-tight text-slate-900">{{ doc.filename }}</h1>
          <div class="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <StatusBadge :status="doc.status" />
            <template v-if="isAdmin()">
              <ComplexityBadge :level="doc.complexity" />
              <span>{{ doc.doc_type?.replace('_', ' ') }}</span>
              <span>· score {{ pct(doc.confidence) }}</span>
              <span>· {{ usd(doc.total_cost_usd) }}</span>
              <span v-if="doc.final_engine">· via {{ doc.final_engine.replace(/_/g, ' ') }}</span>
              <span v-if="doc.settings_version">· settings v{{ doc.settings_version }}</span>
              <span v-if="fromWorker">· from {{ doc.owner_name || doc.owner_email }}</span>
            </template>
          </div>
        </div>
      </div>
      <div class="relative flex flex-wrap gap-2">
      <button class="btn-secondary" @click="showHistory = true">
        <Icon name="history" :size="15" />History{{ doc.reviews.length ? ` (${doc.reviews.length})` : '' }}
      </button>
      <button v-if="canReprocess" class="btn-secondary relative" :disabled="isBusy(doc)" @click="reprocess()"
        title="Extract this quote again using the settings in use now">
        <Icon name="refresh" :size="15" />{{ isAdmin() ? `Reprocess with latest settings${activeVersion ? ` (v${activeVersion})` : ''}` : 'Reprocess' }}
      </button>
      </div>
    </header>

    <div v-if="doc.status === 'rejected' && lastRejection" class="card flex flex-wrap items-center gap-x-3 gap-y-1 border-rose-200 bg-rose-50/60 p-4 text-sm">
      <Icon name="ban" class="text-rose-600" />
      <span class="font-medium text-rose-800">Rejected: {{ lastRejection.reason ?? 'no reason given' }}</span>
      <span v-if="lastRejection.comment" class="text-rose-700">“{{ lastRejection.comment }}”</span>
      <span class="text-xs text-rose-600/80">{{ lastRejection.reviewer ?? 'unknown' }} · {{ when(lastRejection.created_at) }}</span>
    </div>

    <div v-if="doc.status === 'corrections_requested' && lastAsk" class="card flex flex-wrap items-center gap-x-3 gap-y-1 border-amber-200 bg-amber-50/60 p-4 text-sm">
      <Icon name="alert" class="text-amber-600" />
      <span class="font-medium text-amber-900">Corrections requested</span>
      <span v-if="lastAsk.comment" class="text-amber-800">“{{ lastAsk.comment }}”</span>
      <span class="text-xs text-amber-700/80">{{ lastAsk.reviewer ?? 'admin' }} · {{ when(lastAsk.created_at) }}</span>
    </div>

    <Modal v-if="showHistory" title="History" wide @close="showHistory = false">
      <p v-if="!history.length" class="text-sm text-slate-500">Nothing has happened to this quote yet.</p>
      <ol v-else class="space-y-3">
        <li v-for="(r, i) in history" :key="i" class="border-l-2 border-slate-200 pl-3 text-sm">
          <div class="flex flex-wrap items-baseline gap-x-2">
            <span class="font-medium text-slate-900">{{ HISTORY_LABELS[r.action] ?? r.action }}</span>
            <span v-if="r.reason" class="text-slate-700">· {{ r.reason }}</span>
            <span class="text-xs text-slate-500">{{ r.reviewer ?? '—' }} · {{ when(r.created_at) }}</span>
          </div>
          <div v-if="r.comment" class="mt-0.5 text-slate-700">“{{ r.comment }}”</div>
          <div v-if="r.changes && Object.keys(r.changes).length" class="mt-0.5 text-xs text-slate-500">
            Changed: {{ Object.keys(r.changes).map((k) => k.replaceAll('_', ' ')).join(', ') }}
          </div>
        </li>
      </ol>
    </Modal>

    <RejectDialog v-if="showReject" :busy="busy" :error="error" @close="showReject = false" @confirm="(r, n) => act('reject', r, n)" />
    <Modal v-if="confirmApprovedReprocess" title="Reprocess an approved quote?" @close="confirmApprovedReprocess = false">
      <p class="text-sm text-slate-600">This quote is approved. Reprocessing replaces the approved data with a new extraction, which then needs reviewing again.</p>
      <template #actions>
        <button class="btn-secondary" @click="confirmApprovedReprocess = false">Cancel</button>
        <button class="btn-primary" @click="reprocess(true)">Reprocess anyway</button>
      </template>
    </Modal>

    <div v-if="isBusy(doc)" class="card p-4"><ProgressStatus :doc="doc" wide /></div>
    <div v-if="doc.status === 'ignored'" class="card p-4 text-sm text-slate-600">
      Identified as not a financial document ({{ pct(doc.identification_confidence) }} confidence). Reprocess or correct the data below if this is wrong.
    </div>

    <div v-if="doc.parent" class="card p-3 text-sm text-slate-600">
      Quote on page{{ doc.page_start === doc.page_end ? '' : 's' }} {{ pages(doc) }} of
      <RouterLink :to="`/documents/${doc.parent.id}`" class="text-indigo-600 hover:underline">{{ doc.parent.filename }}</RouterLink>
    </div>

    <!-- Merged PDF: one row per quote found in it -->
    <section v-if="doc.packet" class="space-y-3">
      <div class="card flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm">
        <span class="font-medium">{{ doc.packet.quotes }} quotes found in this PDF</span>
        <span v-for="s in packetOrder.filter((k) => doc!.packet!.by_status[k])" :key="s" class="flex items-center gap-1">
          <StatusBadge :status="s" /> {{ doc.packet.by_status[s] }}
        </span>
      </div>
      <div class="card overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-100">
          <thead>
            <tr>
              <th class="th">#</th><th class="th">Pages</th><th class="th">Status</th><th class="th">Dealer</th><th class="th">Quote no.</th>
              <th class="th">Date</th><th class="th text-right">Total</th><th class="th">Reason</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="(c, i) in doc.children" :key="c.id" class="cursor-pointer hover:bg-slate-50" @click="$router.push(`/documents/${c.id}`)">
              <td class="td text-slate-500">{{ i + 1 }}</td>
              <td class="td whitespace-nowrap tabular-nums">{{ pages(c) }}</td>
              <td class="td"><ProgressStatus :doc="c" /></td>
              <td class="td max-w-48 truncate">{{ c.vendor_name ?? '—' }}</td>
              <td class="td whitespace-nowrap">{{ c.document_number ?? '—' }}</td>
              <td class="td whitespace-nowrap">{{ c.document_date ?? '—' }}</td>
              <td class="td text-right tabular-nums">{{ money(c.total, c.currency) }}</td>
              <td class="td max-w-md text-xs" :class="['failed', 'duplicate', 'needs_review'].includes(c.status) ? 'text-rose-700' : 'text-slate-500'">
                <div class="line-clamp-2" :title="reason(c)">{{ reason(c) }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <details class="card p-4 text-sm">
        <summary class="cursor-pointer font-medium">How the PDF was split</summary>
        <ul class="mt-2 space-y-0.5 font-mono text-xs text-slate-600">
          <li v-for="r in doc.complexity_reasons" :key="r">{{ r }}</li>
        </ul>
      </details>
    </section>

    <div v-if="!doc.packet" class="grid gap-4 xl:grid-cols-[5fr_7fr]">
      <!-- Original -->
      <section class="card overflow-hidden xl:sticky xl:top-4 xl:self-start">
        <img v-if="isImage && fileSrc" :src="fileSrc" class="w-full" alt="Original document" />
        <iframe v-else-if="fileSrc" :src="fileSrc" class="h-[75vh] w-full bg-white" title="Original document" />
        <div v-else class="flex h-[75vh] items-center justify-center text-sm text-slate-400">Loading the document…</div>
      </section>

      <!-- Data / routing -->
      <section class="space-y-4">
        <div v-if="isAdmin()" class="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
          <button v-for="t in (['data', 'routing', 'source'] as const)" :key="t" class="flex-1 rounded-md px-3 py-1.5 font-medium"
            :class="tab === t ? 'bg-white shadow-sm' : 'text-slate-500'" @click="tab = t">
            {{ { data: 'Extracted data', routing: `Routing (${doc.attempts.length})`, source: 'Source' }[t] }}
          </button>
        </div>

        <!-- Extracted data (editable) -->
        <template v-if="tab === 'data' && form">
          <!-- a worker can't change a quote that is under review, approved or rejected -->
          <fieldset :disabled="locked" class="m-0 min-w-0 space-y-4 border-0 p-0">
          <div v-if="isAdmin() && doc.previous_status && !isBusy(doc)" class="card p-4 text-sm">
            <div class="mb-2 flex flex-wrap items-center gap-2 font-medium">
              <Icon name="history" :size="16" class="text-indigo-600" />
              Last reprocess: was <StatusBadge :status="doc.previous_status" />
              <span v-if="doc.previous_settings_version || doc.settings_version" class="font-normal text-slate-500">
                · settings v{{ doc.previous_settings_version ?? '?' }} → v{{ doc.settings_version ?? '?' }}
              </span>
            </div>
            <p v-if="!doc.changes_since_reprocess.length" class="text-slate-500">No field changed.</p>
            <table v-else class="w-full text-xs">
              <thead><tr><th class="th !px-2">Field</th><th class="th !px-2">Before</th><th class="th !px-2">Now</th></tr></thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="c in doc.changes_since_reprocess" :key="c.field">
                  <td class="px-2 py-1.5 font-medium text-slate-700">{{ c.label }}</td>
                  <td class="px-2 py-1.5 text-rose-700 line-through decoration-rose-300">{{ show(c.before) }}</td>
                  <td class="px-2 py-1.5 font-medium text-emerald-700">{{ show(c.after) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="issues.length" class="card space-y-1 p-4 text-sm">
            <div class="font-medium">Validation</div>
            <div v-for="(i, k) in issues" :key="k" :class="sevClass[i.severity]">
              <span class="font-mono text-xs">{{ fieldLabel(i.field) }}</span> — {{ i.message }}
            </div>
          </div>

          <ClientPanel v-if="doc.client" :view="doc.client" />

          <div class="card space-y-4 p-4">
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label class="label">Type</label>
                <select v-model="form.document_type" class="input" :class="fieldClass('document_type')">
                  <option v-for="t in ['invoice', 'quotation', 'proforma_invoice', 'credit_note', 'purchase_order', 'other']" :key="t" :value="t">{{ t.replace('_', ' ') }}</option>
                </select>
              </div>
              <div v-for="[k, label, type] in headerFields" :key="k">
                <label class="label">{{ label }}</label>
                <input v-model="(form[k] as string)" :type="type ?? 'text'" class="input" :class="fieldClass(k)" />
              </div>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div v-for="[p, title] in ([['vendor', 'Dealer'], ['buyer', 'Customer']] as const)" :key="p" class="space-y-2">
                <div class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ title }}</div>
                <input v-model="form[p].name" class="input" :placeholder="`${title} name`" :aria-label="`${title} name`" :class="fieldClass(`${p}.name`)" />
                <input v-model="form[p].address" class="input" placeholder="Address" :aria-label="`${title} address`" />
                <div class="grid grid-cols-2 gap-2">
                  <input v-model="form[p].phone" type="tel" class="input" placeholder="Phone" :aria-label="`${title} phone`" />
                  <input v-model="form[p].email" type="email" class="input" placeholder="Email" :aria-label="`${title} email`" />
                </div>
                <input v-model="form[p].website" class="input" placeholder="Website" :aria-label="`${title} website`" />
              </div>
            </div>
          </div>

          <div v-if="quoteCustom.length" class="card p-4">
            <div class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Custom fields</div>
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div v-for="c in quoteCustom" :key="c.key">
                <label class="label" :for="`cf-${c.key}`">{{ c.label }}<span v-if="c.required" class="text-rose-600"> *</span></label>
                <select v-if="c.type === 'yesno'" :id="`cf-${c.key}`" v-model="customFor(form)[c.key]" class="input" :class="fieldClass(`custom_fields.${c.key}`)">
                  <option :value="null">—</option><option :value="true">Yes</option><option :value="false">No</option>
                </select>
                <input v-else :id="`cf-${c.key}`" v-model="customFor(form)[c.key]" :type="customInputType(c)" class="input"
                  :class="[fieldClass(`custom_fields.${c.key}`), c.type === 'number' ? 'text-right tabular-nums' : '']" />
              </div>
            </div>
          </div>

          <div v-if="form.has_options_section" class="card p-3">
            <label class="label" for="options-text">Options <span class="font-normal normal-case text-slate-400">(separate with ;)</span></label>
            <textarea id="options-text" v-model.lazy="optionsText" rows="3" class="input" placeholder="—" />
          </div>

          <div class="card overflow-x-auto">
            <div class="flex items-center justify-between px-3 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Quote lines ({{ rows.length }})</span>
              <span v-if="linesCheck" class="font-normal normal-case" :class="linesCheck.ok ? 'text-emerald-700' : 'text-amber-700'">
                {{ linesCheck.ok ? '✓ lines add up to the subtotal' : `lines − discount = ${money(linesCheck.after, form.currency)}, subtotal is ${money(linesCheck.sub, form.currency)}` }}
              </span>
            </div>
            <table class="mt-2 min-w-full text-sm">
              <thead><tr><th class="th w-8 !px-2">#</th><th class="th w-32 !px-1.5">Item code</th><th class="th !px-1.5">Description</th>
                <th class="th w-16 !px-1.5 text-right">Qty</th><th class="th w-28 !px-1.5 text-right">Price</th><th class="th w-8"></th></tr></thead>
              <tbody>
                <tr v-for="(r, n) in rows" :key="n">
                  <td class="td !px-2 align-top pt-4 text-slate-400 tabular-nums">{{ n + 1 }}</td>
                  <td class="td !px-1.5 align-top"><input v-model="r.code" class="input" /></td>
                  <td class="td !px-1.5 align-top">
                    <input v-model="r.description" class="input" :title="r.description" />
                    <div class="mt-1.5 grid grid-cols-[2fr_3fr] gap-1.5">
                      <input v-model="r.stock" class="input !px-2 !py-1 font-mono !text-xs" placeholder="Stock #" aria-label="Stock number" title="Stock number" />
                      <input v-model="r.serial" class="input !px-2 !py-1 font-mono !text-xs" placeholder="Serial #" aria-label="Serial number" title="Serial number" />
                    </div>
                    <div v-if="r.unit && lineCustom.length" class="mt-1.5 grid grid-cols-2 gap-1.5">
                      <template v-for="c in lineCustom" :key="c.key">
                        <select v-if="c.type === 'yesno'" v-model="customFor(r, true)[c.key]" class="input !px-2 !py-1 !text-xs" :aria-label="c.label" :title="c.label">
                          <option :value="null">{{ c.label }}: —</option><option :value="true">{{ c.label }}: Yes</option><option :value="false">{{ c.label }}: No</option>
                        </select>
                        <input v-else v-model="customFor(r, true)[c.key]" :type="customInputType(c)" class="input !px-2 !py-1 !text-xs"
                          :placeholder="c.label" :aria-label="c.label" :title="c.label" />
                      </template>
                    </div>
                  </td>
                  <td class="td !px-1.5 align-top"><input v-model="r.qty" class="input text-right tabular-nums" /></td>
                  <td class="td !px-1.5 align-top"><input v-model="r.price" class="input text-right tabular-nums" placeholder="—" /></td>
                  <td class="td !px-1.5 align-top"><button class="px-1 text-slate-400 hover:text-rose-600" title="Remove line" @click="rows.splice(n, 1)">✕</button></td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td class="td" colspan="3"><button class="text-xs text-indigo-600 hover:underline" @click="addRow">+ Add line</button></td>
                  <td class="td text-right text-xs text-slate-500">Total</td>
                  <td class="td text-right font-medium tabular-nums">{{ money(rowsTotal, form.currency) }}</td><td></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div class="card">
            <div class="flex items-center justify-between px-3 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Financing &amp; offers ({{ form.offers?.length ?? 0 }})</span>
              <button class="font-normal normal-case text-indigo-600 hover:underline" @click="addOffer">+ Add offer</button>
            </div>
            <ul v-if="form.offers?.length" class="divide-y divide-slate-100 px-3 pb-2">
              <li v-for="(o, n) in form.offers" :key="n" class="space-y-1.5 py-2.5">
                <div class="flex items-center gap-2">
                  <select v-model="o.kind" class="input !w-40 shrink-0"><option v-for="[v, l] in offerKinds" :key="v" :value="v">{{ l }}</option></select>
                  <input v-model="o.description" class="input" placeholder="As printed" :title="o.description ?? ''" />
                  <button class="px-1 text-slate-400 hover:text-rose-600" title="Remove offer" @click="form.offers!.splice(n, 1)">✕</button>
                </div>
                <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label class="label">Rate %<input v-model.number="o.percent" class="input mt-0.5 text-right tabular-nums" placeholder="—" /></label>
                  <label class="label">Months<input v-model.number="o.term_months" class="input mt-0.5 text-right tabular-nums" placeholder="—" /></label>
                  <label class="label">Per month<input v-model.number="o.monthly_payment" class="input mt-0.5 text-right tabular-nums" placeholder="—" /></label>
                  <label class="label">Amount<input v-model.number="o.amount" class="input mt-0.5 text-right tabular-nums" placeholder="—" /></label>
                </div>
              </li>
            </ul>
            <p v-else class="px-3 pt-1 pb-3 text-xs text-slate-400">No rebates, APR deals or payment plans on this quote.</p>
          </div>

          <div class="card p-4">
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div v-for="[k, label] in totalFields" :key="k">
                <label class="label">{{ label }}</label>
                <input v-model="(form[k] as number)" class="input text-right tabular-nums" :class="[fieldClass(k), k === 'total' ? 'font-semibold' : '']" />
              </div>
            </div>
            <div v-if="form.margin_source" class="mt-2 text-xs text-slate-500">Margin calculated from {{ form.margin_source }}. Clear both margin fields and save to recalculate.</div>
            <div class="mt-3">
              <label class="label">Payment terms</label>
              <input v-model="form.payment_terms" class="input" />
            </div>
            <div class="mt-3">
              <label class="label">Comment / Notes</label>
              <textarea v-model="form.notes" rows="3" class="input" />
            </div>
          </div>

          </fieldset>

          <!-- Dealer: one action, send the quote to the admins -->
          <div v-if="!isAdmin() && !isBusy(doc)" class="card space-y-3 p-4">
            <template v-if="canSend">
              <input v-model="comment" class="input" placeholder="Note for the reviewer (optional)" />
              <button class="btn-primary" :disabled="busy" @click="act('submit')">Send for review</button>
            </template>
            <p v-else class="text-sm text-slate-600">
              {{ { under_review: 'Sent for review. An admin will approve it, reject it or ask you for corrections.',
                   approved: 'Approved.', rejected: 'Rejected.' }[doc.status as string] ?? '' }}
            </p>
            <div v-if="error" class="text-sm text-rose-600">{{ error }}</div>
          </div>

          <div v-if="isAdmin() && canReview" class="card space-y-3 p-4">
            <div class="grid gap-3 sm:grid-cols-2">
              <input v-if="authMode === 'local'" v-model="reviewer" class="input" placeholder="Your name or email" />
              <input v-model="comment" class="input" :placeholder="fromWorker ? 'Comment (needed to ask for corrections)' : 'Comment (optional)'" />
            </div>
            <div class="flex flex-wrap gap-2">
              <button class="btn-primary" :disabled="busy" @click="act('approve')">Approve{{ doc.status === 'approved' ? 'd' : '' }}</button>
              <button v-if="!fromWorker" class="btn-secondary" :disabled="busy" @click="act('correct')">Save corrections</button>
              <button v-if="fromWorker" class="btn-secondary" :disabled="busy" @click="act('request_changes')">Ask for corrections</button>
              <button class="btn-danger" :disabled="busy" @click="openReject">Reject…</button>
            </div>
            <div v-if="error && !showReject" class="text-sm text-rose-600">{{ error }}</div>
            <div v-if="doc.record?.verified" class="text-xs text-emerald-700">Verified by {{ doc.record.verified_by }} · {{ when(doc.record.verified_at!) }}</div>
          </div>
        </template>

        <!-- Routing explanation + escalation trail -->
        <template v-if="tab === 'routing'">
          <div class="card p-4 text-sm">
            <div class="mb-2 font-medium">Why <ComplexityBadge :level="doc.complexity" /> ? <span class="text-slate-400">(score {{ doc.complexity_score }})</span></div>
            <ul class="space-y-0.5 font-mono text-xs text-slate-600">
              <li v-for="r in doc.complexity_reasons" :key="r">{{ r }}</li>
            </ul>
          </div>
          <ol class="space-y-3">
            <li v-for="a in doc.attempts" :key="a.id" class="card p-4 text-sm"
              :class="a.accepted ? 'ring-2 ring-emerald-300' : a.skipped ? 'opacity-60' : ''">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="font-medium">Tier {{ a.tier }} · {{ a.engine }} <span v-if="a.model" class="font-normal text-slate-500">({{ a.model }})</span></div>
                <div class="text-xs text-slate-500 tabular-nums">
                  {{ a.duration_ms }} ms · {{ usd(a.cost_usd) }}<span v-if="a.input_tokens"> · {{ a.input_tokens }}/{{ a.output_tokens }} tok</span>
                </div>
              </div>
              <div class="mt-1 text-xs">
                <span v-if="a.accepted" class="text-emerald-700">Accepted · score {{ pct(a.confidence) }}</span>
                <span v-else-if="a.validation" class="text-amber-700">Rejected by validation · score {{ pct(a.confidence) }} → escalated</span>
                <span v-else-if="a.skipped" class="text-slate-500">Skipped — {{ a.error }}</span>
                <span v-else class="text-rose-600">Failed — {{ a.error }} → escalated</span>
              </div>
              <ul v-if="a.validation?.issues.length" class="mt-2 space-y-0.5 text-xs">
                <li v-for="(i, k) in a.validation.issues" :key="k" :class="sevClass[i.severity]">{{ fieldLabel(i.field) }}: {{ i.message }}</li>
              </ul>
            </li>
          </ol>
          <div v-if="doc.reviews.length" class="card p-4 text-sm">
            <div class="mb-2 font-medium">Review history</div>
            <div v-for="(r, k) in doc.reviews" :key="k" class="text-xs text-slate-600">
              {{ when(r.created_at) }} — <b>{{ r.action }}</b><span v-if="r.reason"> ({{ r.reason }})</span> by {{ r.reviewer ?? 'unknown' }}
              <span v-if="r.changes"> ({{ Object.keys(r.changes).length }} field(s) changed)</span>
              <span v-if="r.comment">: “{{ r.comment }}”</span>
            </div>
          </div>
        </template>

        <!-- Source -->
        <template v-if="tab === 'source'">
          <div v-if="doc.email" class="card space-y-1 p-4 text-sm">
            <div><span class="label inline">From</span> {{ doc.email.sender }}</div>
            <div><span class="label inline">Subject</span> {{ doc.email.subject }}</div>
            <div><span class="label inline">Received</span> {{ when(doc.email.received_at) }}</div>
            <p class="pt-2 text-slate-600">{{ doc.email.body_preview }}</p>
          </div>
          <div class="card p-4">
            <div class="mb-2 text-sm font-medium">Measured features</div>
            <dl class="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <template v-for="(v, k) in doc.features" :key="k">
                <dt class="text-slate-500">{{ k }}</dt><dd class="font-mono">{{ v ?? '—' }}</dd>
              </template>
            </dl>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>
