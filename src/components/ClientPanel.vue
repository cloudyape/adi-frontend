<script setup lang="ts">
// The client's Field List view of a quote: its fields in the client's groups, the quality state of each critical
// field, the client's checks (Settings → Checks → "Client field list"), and the discounts and fees behind the
// Net Selling Price and out-the-door price. Read-only: correct the quote in the form and save to update it.
import { computed, ref } from 'vue'
import type { ClientView } from '../api'

const props = defineProps<{ view: ClientView }>()
const open = ref(true)

const STATE: Record<string, string> = {
  Confirmed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  Probable: 'bg-amber-50 text-amber-700 ring-amber-200',
  Unresolved: 'bg-orange-50 text-orange-700 ring-orange-200',
  Conflict: 'bg-rose-50 text-rose-700 ring-rose-200',
}
const SEV: Record<string, string> = { critical: 'text-rose-700', error: 'text-rose-600', warning: 'text-amber-700' }
const MONEY = /price|discount|fee|tax|insurance|warranty|trade value|payoff|payment|subtotal|total|financed|funded|programs/i

const trusted = computed(() => Object.values(props.view.quality).every((s) => s === 'Confirmed'))
const fmt = (label: string, v: unknown) => {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'number' && MONEY.test(label) && !/%|months|units/i.test(label))
    return v.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
  return String(v)
}
const usd = (v: unknown) => (typeof v === 'number' ? v.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : '—')
</script>

<template>
  <div class="card p-4">
    <button class="flex w-full items-center justify-between text-left" :aria-expanded="open" @click="open = !open">
      <div>
        <div class="font-medium">Client field list</div>
        <p class="text-xs text-slate-500">The client's fields, pricing rules and checks, as in the Excel export.</p>
      </div>
      <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1"
        :class="trusted ? STATE.Confirmed : STATE.Unresolved">{{ trusted ? 'Trusted' : 'Not trusted yet' }}</span>
    </button>

    <div v-if="open" class="mt-4 space-y-5">
      <section>
        <div class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Quality of critical fields</div>
        <div class="flex flex-wrap gap-2">
          <span v-for="(s, f) in view.quality" :key="f" class="rounded-full px-2.5 py-0.5 text-xs ring-1" :class="STATE[s]">
            {{ f }}: <b>{{ s }}</b>
          </span>
        </div>
      </section>

      <section v-if="view.issues.length">
        <div class="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Client checks</div>
        <ul class="space-y-0.5 text-sm">
          <li v-for="(i, k) in view.issues" :key="k" :class="SEV[i.severity]">
            <span class="font-mono text-xs">{{ i.severity }}</span> — {{ i.message }}
          </li>
        </ul>
      </section>

      <section v-for="g in view.groups" :key="g.group">
        <div class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{{ g.group }}</div>
        <dl class="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          <div v-for="f in g.fields" :key="f.label">
            <dt class="text-xs text-slate-500">{{ f.label }}</dt>
            <dd class="text-sm font-medium tabular-nums text-slate-900">{{ fmt(f.label, f.value) }}</dd>
          </div>
        </dl>
      </section>

      <section v-if="view.discounts.length">
        <div class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Discounts</div>
        <table class="w-full text-sm">
          <thead><tr class="text-left text-xs text-slate-500">
            <th class="py-1 pr-2">Label as printed</th><th class="py-1 pr-2 text-right">Amount</th><th class="py-1 pr-2">Funding</th>
            <th class="py-1 pr-2">Type</th><th class="py-1 pr-2">Program</th><th class="py-1">In Net Selling Price</th>
          </tr></thead>
          <tbody>
            <tr v-for="(d, k) in view.discounts" :key="k" class="border-t border-slate-100">
              <td class="py-1 pr-2">{{ d['Original label'] }}</td>
              <td class="py-1 pr-2 text-right tabular-nums">{{ usd(d['Discount amount']) }}</td>
              <td class="py-1 pr-2"><span class="rounded px-1.5 text-xs ring-1"
                :class="d['Funding source'] === 'Unclear' ? STATE.Unresolved : STATE.Confirmed">{{ d['Funding source'] }}</span></td>
              <td class="py-1 pr-2">{{ d['Discount type'] }}</td>
              <td class="py-1 pr-2">{{ d['Program / bulletin number'] ?? '—' }}</td>
              <td class="py-1">{{ d['In Net Selling Price'] }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section v-if="view.fees.length">
        <div class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Fees & taxes</div>
        <table class="w-full text-sm">
          <thead><tr class="text-left text-xs text-slate-500">
            <th class="py-1 pr-2">Label as printed</th><th class="py-1 pr-2 text-right">Amount</th><th class="py-1 pr-2">Category</th>
            <th class="py-1">In out-the-door</th>
          </tr></thead>
          <tbody>
            <tr v-for="(f, k) in view.fees" :key="k" class="border-t border-slate-100">
              <td class="py-1 pr-2">{{ f['Original label'] }}<span v-if="f['Offered but declined']" class="text-xs text-slate-500"> (declined)</span></td>
              <td class="py-1 pr-2 text-right tabular-nums">{{ usd(f['Amount']) }}</td>
              <td class="py-1 pr-2">{{ f['Fee category'] }}</td>
              <td class="py-1">{{ f['In out-the-door price'] }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  </div>
</template>
