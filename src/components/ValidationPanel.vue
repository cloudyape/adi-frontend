<script setup lang="ts">
// "Validation & pricing": the extraction checks, the calculated prices (editable: an entered value is kept, an
// empty one is calculated on save), the quality state of each critical field and the client's checks.
import { computed } from 'vue'
import type { ClientView, Issue } from '../api'

const props = defineProps<{
  view: ClientView | null | undefined
  form: Record<string, any>
  issues: Issue[]
  fieldLabel: (f: string) => string
}>()

const STATE: Record<string, string> = {
  Confirmed: 'bg-emerald-50 text-emerald-700 ring-emerald-200', Probable: 'bg-amber-50 text-amber-700 ring-amber-200',
  Unresolved: 'bg-orange-50 text-orange-700 ring-orange-200', Conflict: 'bg-rose-50 text-rose-700 ring-rose-200',
}
const SEV: Record<string, string> = { critical: 'text-rose-700', error: 'text-rose-600', warning: 'text-amber-700' }
const PRICES: [label: string, key: string][] = [
  ['Net Selling Price', 'net_selling_price'], ['NSP incl. dealer fees', 'nsp_with_dealer_fees'], ['Out-the-door price', 'out_the_door_price'],
]

const calc = (label: string) => props.view?.groups.find((g) => g.group === 'Calculated')?.fields.find((f) => f.label === label)?.value
const usd = (v: unknown) => (typeof v === 'number' ? v.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : '')
function setPrice(key: string, raw: string) { props.form[key] = raw === '' ? null : Number(raw) }
const trusted = computed(() => props.view && Object.values(props.view.quality).every((s) => s === 'Confirmed'))
</script>

<template>
  <section class="card space-y-4 p-4">
    <div class="flex items-center justify-between">
      <h3 class="text-sm font-semibold">Validation &amp; pricing</h3>
      <span v-if="view" class="rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1" :class="trusted ? STATE.Confirmed : STATE.Unresolved">
        {{ trusted ? 'Trusted' : 'Not trusted yet' }}</span>
    </div>

    <div>
      <div class="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Extraction checks</div>
      <p v-if="!issues.length" class="text-sm text-emerald-700">All checks passed.</p>
      <div v-for="(i, k) in issues" :key="k" class="text-sm" :class="SEV[i.severity]">
        <span class="font-mono text-xs">{{ fieldLabel(i.field) }}</span> — {{ i.message }}
      </div>
    </div>

    <div>
      <div class="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Calculated prices</div>
      <p class="mb-2 text-xs text-slate-500">Leave a price empty to calculate it on save; a price you enter is kept.
        <span v-if="calc('NSP based on')">Based on: {{ calc('NSP based on') }}.</span></p>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label v-for="[label, key] in PRICES" :key="key" class="label">{{ label }}
          <input class="input mt-1 text-right tabular-nums" type="number" step="any" :value="form[key] ?? ''"
            :placeholder="usd(calc(label)) || '—'" @change="setPrice(key, ($event.target as HTMLInputElement).value)" />
        </label>
      </div>
    </div>

    <div v-if="view">
      <div class="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Quality state (per critical field)</div>
      <div class="flex flex-wrap gap-2">
        <span v-for="(s, f) in view.quality" :key="f" class="rounded-full px-2.5 py-0.5 text-xs ring-1" :class="STATE[s]">{{ f }}: <b>{{ s }}</b></span>
      </div>
    </div>

    <div v-if="view?.issues.length">
      <div class="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Client field checks</div>
      <div v-for="(i, k) in view.issues" :key="k" class="text-sm" :class="SEV[i.severity]">
        <span class="font-mono text-xs">{{ i.severity }}</span> — {{ i.message }}
      </div>
    </div>
  </section>
</template>
