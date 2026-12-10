<script setup lang="ts">
// The quote's fields in the client's Field List order and wording (Field List and NSP Rules, Dec 2026). Every
// field is editable and saved with the quote; Calculated values and quality states are worked out on save.
// The Equipment section is the page's quote-lines table, passed in as the "equipment" slot.
import { computed } from 'vue'
import type { ClientView } from '../api'

type Row = Record<string, unknown>
const props = defineProps<{ view: ClientView | null | undefined; form: Record<string, any>; fieldClass?: (k: string) => unknown }>()

const DOC_TYPES = ['Quote', 'Bill of sale', 'Sales order', 'Other (credit contract)', 'Other (tax-exemption certificate)', 'Other (ID)', 'Other']
const FUNDING = ['Dealer', 'Kubota', 'Unclear']
const DISCOUNT_TYPES = ['Dealer discount', 'Kubota program', 'Finance-rate program', 'Multi-unit / package', 'Unclear']
const FEE_CATS = ['Dealer fee', 'Card processing fee', 'Government fee & tax', 'Insurance', 'Extended warranty']

type Field = [label: string, path: string, kind: 'text' | 'number' | 'date' | 'select', options?: string[]]
const DOCUMENT: Field[] = [['Document type', 'client_document_type', 'select', DOC_TYPES],
  ['Quote / document date', 'document_date', 'date'], ['Quote / document number', 'document_number', 'text']]
const DEALER: Field[] = [['Dealer name', 'vendor.name', 'text'], ['Dealer ID', 'dealer_id', 'text'],
  ['Customer state', 'buyer.state', 'text'], ['Customer name', 'buyer.name', 'text'], ['Salesperson', 'salesperson', 'text']]
const TRADE: Field[] = [['Trade value', 'trade_in', 'number'], ['Trade payoff', 'trade_payoff', 'number'],
  ['Trade make / model', 'trade_description', 'text']]
const PAYMENT: Field[] = [['Cash vs. finance', 'payment_type', 'select', ['Cash', 'Finance']], ['Finance program code', 'finance_program_code', 'text'],
  ['Down payment', 'down_payment', 'number'], ['APR %', 'finance_apr', 'number'], ['Term (months)', 'finance_term_months', 'number'],
  ['Monthly payment', 'monthly_payment', 'number'], ['Amount financed', 'amount_financed', 'number']]
const PRINTED: Field[] = [['Dealer subtotal (as printed)', 'subtotal', 'number'], ['Dealer total (as printed)', 'total', 'number']]
const CONTEXT: Field[] = [['Won / lost status', 'won_lost', 'select', ['Won', 'Lost']], ['Competitor mentioned', 'competitor', 'text']]

function holder(path: string): [Record<string, any>, string] {
  const [a, b] = path.split('.')
  if (!b) return [props.form, a]
  props.form[a] ??= {}
  return [props.form[a], b]
}
const get = (path: string) => { const [o, k] = holder(path); return o[k] ?? '' }
function set(path: string, kind: string, raw: string) {
  const [o, k] = holder(path)
  o[k] = raw === '' ? null : kind === 'number' ? Number(raw) : raw
}
const cls = (path: string) => props.fieldClass?.(path) as string | Record<string, boolean> | undefined

const programs = computed({
  get: () => (props.form.program_numbers ?? []).join(', '),
  set: (v: string) => { props.form.program_numbers = v.split(',').map((x) => x.trim()).filter(Boolean) },
})
const discounts = computed<Row[]>(() => (props.form.discounts ??= []))
const fees = computed<Row[]>(() => (props.form.fees ??= []))
const num = (row: Row, key: string, raw: string) => { row[key] = raw === '' ? null : Number(raw) }
const addDiscount = () => discounts.value.push({ label: '', amount: null, funding: 'Dealer', type: 'Dealer discount', program: null, nsp: 'Subtract' })
const addFee = () => fees.value.push({ label: '', amount: null, category: 'Dealer fee', declined: false, nsp: 'Exclude', otd: 'Include' })

const viewValue = (group: string, label: string) =>
  props.view?.groups.find((g) => g.group === group)?.fields.find((f) => f.label === label)?.value
const source = computed(() => [viewValue('Document', 'Source file'), viewValue('Document', 'Pages')].filter(Boolean).join(' · ') || '—')
</script>

<template>
  <!-- 1. Document -->
  <section class="card p-4">
    <h3 class="section-title">Document</h3>
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div class="col-span-2 sm:col-span-1">
        <div class="label">Source file + page</div>
        <div class="mt-1 truncate py-2 text-sm text-slate-700" :title="source">{{ source }}</div>
      </div>
      <label v-for="[label, path, kind, options] in DOCUMENT" :key="path" class="label">{{ label }}
        <select v-if="kind === 'select'" class="input mt-1" :class="cls(path)" :value="get(path)" @change="set(path, kind, ($event.target as HTMLSelectElement).value)">
          <option value="">—</option><option v-for="o in options" :key="o" :value="o">{{ o }}</option>
        </select>
        <input v-else class="input mt-1" :class="cls(path)" :type="kind" :value="get(path)" @change="set(path, kind, ($event.target as HTMLInputElement).value)" />
      </label>
    </div>
  </section>

  <!-- 2. Dealer & customer -->
  <section class="card p-4">
    <h3 class="section-title">Dealer &amp; customer</h3>
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <label v-for="[label, path, kind] in DEALER" :key="path" class="label">{{ label }}
        <input class="input mt-1" :class="cls(path)" type="text" :value="get(path)" @change="set(path, kind, ($event.target as HTMLInputElement).value)" />
      </label>
      <label v-for="[label, path] in ([['PO number', 'po_number'], ['Currency', 'currency']] as const)" :key="path" class="label">{{ label }}
        <input class="input mt-1" :class="cls(path)" type="text" :value="get(path)" @change="set(path, 'text', ($event.target as HTMLInputElement).value)" />
      </label>
    </div>
    <div class="mt-4 grid gap-4 sm:grid-cols-2">
      <div v-for="[p, title] in ([['vendor', 'Dealer contact'], ['buyer', 'Customer contact']] as const)" :key="p" class="space-y-2">
        <div class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ title }}</div>
        <input class="input" placeholder="Address" :aria-label="`${title} address`" :value="get(`${p}.address`)"
          @change="set(`${p}.address`, 'text', ($event.target as HTMLInputElement).value)" />
        <div class="grid grid-cols-2 gap-2">
          <input class="input" type="tel" placeholder="Phone" :aria-label="`${title} phone`" :value="get(`${p}.phone`)"
            @change="set(`${p}.phone`, 'text', ($event.target as HTMLInputElement).value)" />
          <input class="input" type="email" placeholder="Email" :aria-label="`${title} email`" :value="get(`${p}.email`)"
            @change="set(`${p}.email`, 'text', ($event.target as HTMLInputElement).value)" />
        </div>
        <input class="input" placeholder="Website" :aria-label="`${title} website`" :value="get(`${p}.website`)"
          @change="set(`${p}.website`, 'text', ($event.target as HTMLInputElement).value)" />
      </div>
    </div>
  </section>

  <!-- 3. Equipment (the quote lines) -->
  <slot name="equipment" />

  <!-- 4. Discounts & programs -->
  <section class="card p-4">
    <div class="flex items-center justify-between">
      <h3 class="section-title !mb-0">Discounts &amp; programs</h3>
      <button class="btn-secondary !py-1 text-xs" @click="addDiscount">+ Discount</button>
    </div>
    <label class="label mt-3 block">Program / bulletin numbers <span class="font-normal normal-case text-slate-400">(separate with ,)</span>
      <input v-model.lazy="programs" class="input mt-1" />
    </label>
    <div v-if="discounts.length" class="mt-3 overflow-x-auto">
      <table class="w-full min-w-[880px] text-sm">
        <thead><tr class="text-left text-xs text-slate-500">
          <th class="py-1 pr-1">Original label</th><th class="py-1 pr-1">Discount amount</th><th class="py-1 pr-1">Funding source</th>
          <th class="py-1 pr-1">Discount type</th><th class="py-1 pr-1">Program / bulletin number</th><th class="py-1 pr-1">Net Selling Price</th><th></th>
        </tr></thead>
        <tbody>
          <tr v-for="(d, k) in discounts" :key="k">
            <td class="pr-1"><input v-model="d.label" class="input min-w-[9rem]" aria-label="Original label" /></td>
            <td class="w-32 pr-1"><input :value="d.amount ?? ''" type="number" step="any" class="input text-right tabular-nums" aria-label="Discount amount"
              @change="num(d, 'amount', ($event.target as HTMLInputElement).value)" /></td>
            <td class="pr-1"><select v-model="d.funding" class="input min-w-[7rem]" aria-label="Funding source"><option v-for="o in FUNDING" :key="o">{{ o }}</option></select></td>
            <td class="pr-1"><select v-model="d.type" class="input min-w-[10.5rem]" aria-label="Discount type"><option v-for="o in DISCOUNT_TYPES" :key="o">{{ o }}</option></select></td>
            <td class="pr-1"><input v-model="d.program" class="input" aria-label="Program / bulletin number" /></td>
            <td class="pr-1"><select v-model="d.nsp" class="input min-w-[7rem]" aria-label="Net Selling Price"><option value="Subtract">Subtract</option><option value="Exclude">Exclude</option></select></td>
            <td><button class="p-1 text-slate-400 hover:text-rose-600" aria-label="Remove discount" @click="discounts.splice(k, 1)">✕</button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="mt-2 text-xs text-slate-400">No discounts on this quote.</p>
  </section>

  <!-- 5. Fees & taxes -->
  <section class="card p-4">
    <div class="flex items-center justify-between">
      <h3 class="section-title !mb-0">Fees &amp; taxes</h3>
      <button class="btn-secondary !py-1 text-xs" @click="addFee">+ Fee</button>
    </div>
    <div v-if="fees.length" class="mt-3 overflow-x-auto">
      <table class="w-full min-w-[640px] text-sm">
        <thead><tr class="text-left text-xs text-slate-500">
          <th class="py-1 pr-1">Fee / tax</th><th class="py-1 pr-1">Fee / tax amount</th><th class="py-1 pr-1">Fee category</th>
          <th class="py-1 pr-1">Declined</th><th class="py-1 pr-1">Out-the-door</th><th></th>
        </tr></thead>
        <tbody>
          <tr v-for="(f, k) in fees" :key="k">
            <td class="pr-1"><input v-model="f.label" class="input" aria-label="Fee / tax" /></td>
            <td class="w-32 pr-1"><input :value="f.amount ?? ''" type="number" step="any" class="input text-right tabular-nums" aria-label="Fee / tax amount"
              @change="num(f, 'amount', ($event.target as HTMLInputElement).value)" /></td>
            <td class="pr-1"><select v-model="f.category" class="input min-w-[11rem]" aria-label="Fee category"><option v-for="o in FEE_CATS" :key="o">{{ o }}</option></select></td>
            <td class="pr-1 text-center"><input v-model="f.declined" type="checkbox" aria-label="Declined" /></td>
            <td class="pr-1"><select v-model="f.otd" class="input min-w-[7rem]" aria-label="Out-the-door"><option value="Include">Include</option><option value="Exclude">Exclude</option></select></td>
            <td><button class="p-1 text-slate-400 hover:text-rose-600" aria-label="Remove fee" @click="fees.splice(k, 1)">✕</button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="mt-2 text-xs text-slate-400">No fees or taxes on this quote.</p>
  </section>

  <!-- 6. Trade-in, 7. Payment, 8. Totals as printed -->
  <section v-for="[title, fields] in ([['Trade-in', TRADE], ['Payment', PAYMENT], ['Totals as printed', PRINTED]] as const)" :key="title" class="card p-4">
    <h3 class="section-title">{{ title }}</h3>
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <label v-for="[label, path, kind, options] in fields" :key="path" class="label">{{ label }}
        <select v-if="kind === 'select'" class="input mt-1" :class="cls(path)" :value="get(path)" @change="set(path, kind, ($event.target as HTMLSelectElement).value)">
          <option value="">—</option><option v-for="o in options" :key="o" :value="o">{{ o }}</option>
        </select>
        <input v-else class="input mt-1" :class="[cls(path), kind === 'number' ? 'text-right tabular-nums' : '']" :type="kind"
          :step="kind === 'number' ? 'any' : undefined" :value="get(path)" @change="set(path, kind, ($event.target as HTMLInputElement).value)" />
      </label>
    </div>
  </section>

  <!-- 9. Context (Calculated is at the top, in Validation & pricing) -->
  <section class="card p-4">
    <h3 class="section-title">Context</h3>
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <label v-for="[label, path, kind, options] in CONTEXT" :key="path" class="label">{{ label }}
        <select v-if="kind === 'select'" class="input mt-1" :value="get(path)" @change="set(path, kind, ($event.target as HTMLSelectElement).value)">
          <option value="">—</option><option v-for="o in options" :key="o" :value="o">{{ o }}</option>
        </select>
        <input v-else class="input mt-1" :type="kind" :value="get(path)" @change="set(path, kind, ($event.target as HTMLInputElement).value)" />
      </label>
    </div>
  </section>
</template>

<style scoped>
.section-title { margin-bottom: 0.75rem; font-size: 0.875rem; font-weight: 600; }
</style>
