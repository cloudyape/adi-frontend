<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  api, usd, when, type CustomFieldDef, type FieldInfo, type SettingsChange, type SettingsData, type SettingsOverview,
  type SettingsTrial, type SettingsVersionInfo, type Validations,
} from '../api'
import Icon from '../components/Icon.vue'
import Modal from '../components/Modal.vue'
import PageHeader from '../components/PageHeader.vue'

const overview = ref<SettingsOverview | null>(null)
const selected = ref<SettingsVersionInfo & { data: SettingsData } | null>(null)
const me = ref(localStorage.getItem('adi.reviewer') ?? '')
const error = ref('')
const notice = ref('')
const saving = ref(false)

// ---- editor state: the selected version's values, as editable text ----
type CustomDraft = Omit<CustomFieldDef, 'labels'> & { labels: string; open?: boolean }
type Draft = {
  texts: Record<string, string>
  patterns: Record<string, string>  // one entry per line
  rules: Record<string, { ai_rule: string; labels: string }>  // labels: one per line
  columns: Record<string, string>  // comma-separated
  custom: CustomDraft[]
  mappings: Record<string, [string, string][]>
  thresholds: Record<string, number | string>
  reasons: string  // one per line
  validations: Validations
}
const lines = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean)
const draft = ref<Draft | null>(null)
const note = ref('')
const toDraft = (d: SettingsData): Draft => ({
  texts: { ...d.texts },
  patterns: Object.fromEntries(Object.entries(d.patterns).map(([k, v]) => [k, v.join('\n')])),
  rules: Object.fromEntries(Object.entries(d.field_rules ?? {}).map(([k, v]) => [k, { ai_rule: v.ai_rule ?? '', labels: (v.labels ?? []).join('\n') }])),
  columns: Object.fromEntries(Object.entries(d.columns ?? {}).map(([k, v]) => [k, v.join(', ')])),
  custom: (d.custom_fields ?? []).map((c) => ({ ...c, labels: c.labels.join('\n') })),
  mappings: Object.fromEntries(Object.entries(d.mappings).map(([k, v]) => [k, Object.entries(v)])),
  thresholds: { ...d.thresholds },
  reasons: d.rejection_reasons.join('\n'),
  validations: JSON.parse(JSON.stringify(d.validations ?? { checks: {}, formulas: [] })),
})
const fromDraft = (d: Draft): SettingsData => ({
  format: 2,
  texts: { ...d.texts },
  patterns: Object.fromEntries(Object.entries(d.patterns).map(([k, v]) => [k, lines(v)])),
  field_rules: Object.fromEntries(Object.entries(d.rules).map(([k, v]) => [k, { ai_rule: v.ai_rule.trim(), labels: lines(v.labels) }])),
  columns: Object.fromEntries(Object.entries(d.columns).map(([k, v]) => [k, v.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)])),
  custom_fields: d.custom.map(({ open: _o, ...c }) => ({ ...c, label: c.label.trim(), ai_rule: c.ai_rule.trim(), labels: lines(c.labels) })),
  mappings: Object.fromEntries(Object.entries(d.mappings).map(([k, rows]) =>
    [k, Object.fromEntries(rows.filter(([a, b]) => a.trim() && b.trim()).map(([a, b]) => [a.trim().toUpperCase(), b.trim()]))])),
  thresholds: Object.fromEntries(Object.entries(d.thresholds).map(([k, v]) => [k, Number(v)])),
  rejection_reasons: d.reasons.split('\n').map((x) => x.trim()).filter(Boolean),
  validations: { checks: d.validations.checks,
    formulas: d.validations.formulas.map((f) => ({ ...f, label: f.label.trim(), formula: f.formula.trim() })) },
})
const dirty = computed(() => !!draft.value && !!selected.value && JSON.stringify(fromDraft(draft.value)) !== JSON.stringify(normal(selected.value.data)))
const normal = (d: SettingsData) => fromDraft(toDraft(d))

async function load(version?: number) {
  overview.value = await api.settings()
  await select(version ?? overview.value.active.version)
}
async function select(version: number) {
  if (dirty.value && !window.confirm('Discard your unsaved changes?')) return
  selected.value = version === overview.value?.active.version ? overview.value.active : await api.settingsVersion(version)
  draft.value = toDraft(selected.value.data)
  note.value = ''
  error.value = ''
  trials.value = (await api.trials(version)).items
}
onMounted(() => load())

type Group = 'texts' | 'patterns' | 'thresholds' | 'mappings' | 'field_rules' | 'columns'
const draftKey: Record<Group, keyof Draft> = { texts: 'texts', patterns: 'patterns', thresholds: 'thresholds', mappings: 'mappings', field_rules: 'rules', columns: 'columns' }
const isDefault = (group: Group, key: string) => {
  if (!overview.value || !draft.value) return true
  const cur = fromDraft(draft.value), def = overview.value.defaults
  return JSON.stringify((cur[group] as Record<string, unknown>)[key]) === JSON.stringify((def[group] as Record<string, unknown>)[key])
}
function resetField(group: Group, key: string) {
  const def = toDraft(overview.value!.defaults)
  const k = draftKey[group]
  ;(draft.value![k] as Record<string, unknown>)[key] = structuredClone((def[k] as Record<string, unknown>)[key])
}

// ---- field rules, grouped like the review form ----
const fieldGroups = computed(() => {
  const out: { group: string; fields: FieldInfo[] }[] = []
  for (const f of overview.value?.schema.fields ?? []) {
    let g = out.find((x) => x.group === f.group)
    if (!g) out.push((g = { group: f.group, fields: [] }))
    g.fields.push(f)
  }
  return out
})
const patternInfo = (key: string) => overview.value!.schema.patterns.find((p) => p.key === key)!
const fieldChanged = (f: FieldInfo) => !isDefault('field_rules', f.key) || f.patterns.some((p) => !isDefault('patterns', p))
  || f.columns.some((c) => !isDefault('columns', c))
function resetWholeField(f: FieldInfo) {
  resetField('field_rules', f.key)
  f.patterns.forEach((p) => resetField('patterns', p))
  f.columns.forEach((c) => resetField('columns', c))
}
const aiNote = (f: FieldInfo) => f.ai === 'yes' ? '' : f.ai === 'no' ? 'The AI doesn\'t read this field.'
  : (draft.value?.rules[f.key]?.ai_rule.trim() || draft.value?.rules[f.key]?.labels.trim())
    ? 'The AI reads this field because it has a rule.' : 'The AI doesn\'t read this field until you give it a rule.'
const ruleCount = (f: FieldInfo) => (draft.value?.rules[f.key]?.ai_rule.match(/^- /gm) ?? []).length
  || (draft.value?.rules[f.key]?.ai_rule.trim() ? 1 : 0)

// ---- custom fields ----
const typeLabel: Record<string, string> = { text: 'Text', number: 'Number', date: 'Date', yesno: 'Yes / No' }
function addCustom() {
  draft.value!.custom.push({ key: '', label: '', type: 'text', level: 'quote', required: false, labels: '', ai_rule: '', open: true })
}

// ---- checks ----
const checkGroups = computed(() => {
  const out: { group: string; checks: SettingsOverview['schema']['checks'] }[] = []
  for (const c of overview.value?.schema.checks ?? []) {
    let g = out.find((x) => x.group === c.group)
    if (!g) out.push((g = { group: c.group, checks: [] }))
    g.checks.push(c)
  }
  return out
})
const checksChanged = computed(() => !!draft.value && !!overview.value &&
  JSON.stringify(fromDraft(draft.value).validations) !== JSON.stringify(overview.value.defaults.validations))
function resetChecks() {
  draft.value!.validations = JSON.parse(JSON.stringify(overview.value!.defaults.validations))
}
function addFormula() {
  draft.value!.validations.formulas.push({ label: '', formula: '', severity: 'error', enabled: true })
}
// every value a formula can use: the built-in ones and the custom fields (unsaved ones included)
const showValues = ref(false)
const slug = (label: string) => {
  const s = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return ((s && !/^\d/.test(s) ? s : `f_${s}`).slice(0, 40)) || 'field'
}
const customValues = computed(() => (draft.value?.custom ?? []).filter((c) => c.label.trim()).map((c) => ({
  key: c.key || slug(c.label), label: c.label.trim(), type: typeLabel[c.type] ?? c.type,
  usable: c.type === 'number' && c.level === 'quote',
  why: c.type !== 'number' ? 'not a number' : 'read for each machine line',
})))
const sevClass: Record<string, string> = { critical: 'text-rose-700', error: 'text-amber-700', warning: 'text-slate-600' }

async function save(activate: boolean) {
  if (!draft.value || !selected.value) return
  saving.value = true
  error.value = ''
  localStorage.setItem('adi.reviewer', me.value)
  try {
    const v = await api.saveSettings({ data: fromDraft(draft.value), note: note.value || undefined, created_by: me.value || undefined,
      based_on: selected.value.version, activate })
    notice.value = activate ? `Saved as v${v.version} and in use from now on.` : `Saved as draft v${v.version}. Test it on rejected quotes below, then use it.`
    draft.value = null
    await load(v.version)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    saving.value = false
  }
}

// ---- activate / revert ----
const confirmUse = ref<SettingsVersionInfo | null>(null)
async function useVersion() {
  if (!confirmUse.value) return
  const v = await api.activateSettings(confirmUse.value.version, me.value || undefined)
  notice.value = v.version === confirmUse.value.version ? `v${v.version} is in use from now on.`
    : `Reverted: v${confirmUse.value.version} saved again as v${v.version}, in use from now on.`
  confirmUse.value = null
  await load(v.version)
}
async function resetDefaults() {
  const v = await api.resetSettings(me.value || undefined)
  notice.value = `Built-in defaults saved as draft v${v.version}.`
  await load(v.version)
}

// ---- compare two versions ----
const cmp = ref<{ a: number; b: number; changes: SettingsChange[] } | null>(null)
const cmpA = ref<number | null>(null)
const cmpB = ref<number | null>(null)
async function openCompare(a?: number, b?: number) {
  const vs = overview.value!.versions
  cmpA.value = a ?? vs[1]?.version ?? vs[0].version
  cmpB.value = b ?? vs[0].version
  await runCompare()
}
async function runCompare() {
  if (cmpA.value == null || cmpB.value == null) return
  cmp.value = await api.compareSettings(cmpA.value, cmpB.value)
}
// line diff for the prompt (longest common subsequence)
function lineDiff(a: string, b: string): { kind: 'same' | 'add' | 'del'; text: string }[] {
  const x = a ? a.split('\n') : [], y = b ? b.split('\n') : []
  const n = x.length, m = y.length
  const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const out: { kind: 'same' | 'add' | 'del'; text: string }[] = []
  let i = 0, j = 0
  while (i < n && j < m) {
    if (x[i] === y[j]) { out.push({ kind: 'same', text: x[i] }); i++; j++ }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ kind: 'del', text: x[i++] })
    else out.push({ kind: 'add', text: y[j++] })
  }
  while (i < n) out.push({ kind: 'del', text: x[i++] })
  while (j < m) out.push({ kind: 'add', text: y[j++] })
  // keep 2 lines of context around changes
  return out.filter((l, k) => l.kind !== 'same' || out.slice(Math.max(0, k - 2), k + 3).some((o) => o.kind !== 'same'))
}

// ---- test a version on rejected quotes ----
const trials = ref<SettingsTrial[]>([])
const trialReason = ref('')
const trialLimit = ref(10)
const trialError = ref('')
let poll: number | undefined
async function startTrial() {
  if (!selected.value) return
  trialError.value = ''
  try {
    const t = await api.startTrial(selected.value.version, { reason: trialReason.value || undefined, limit: trialLimit.value, created_by: me.value || undefined })
    trials.value = [t, ...trials.value]
    watchTrials()
  } catch (e) {
    trialError.value = (e as Error).message
  }
}
function watchTrials() {
  clearInterval(poll)
  poll = window.setInterval(async () => {
    const running = trials.value.filter((t) => t.status === 'queued' || t.status === 'running')
    if (!running.length) return clearInterval(poll)
    for (const t of running) {
      const fresh = await api.trial(t.id)
      trials.value = trials.value.map((x) => (x.id === fresh.id ? fresh : x))
    }
  }, 2000)
}
onUnmounted(() => clearInterval(poll))
const openTrial = ref<number | null>(null)
const show = (v: unknown) => (v == null || v === '' ? '—' : typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(v))
const statusClass: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-200', draft: 'bg-amber-50 text-amber-800 ring-amber-200',
  'previously used': 'bg-slate-50 text-slate-600 ring-slate-200',
}
const versionLabel = (s: string) => ({ active: 'In use', draft: 'Draft', 'previously used': 'Used before' } as Record<string, string>)[s] ?? s
</script>

<template>
  <div v-if="overview" class="space-y-5">
    <PageHeader title="Extraction settings" icon="settings"
      subtitle="The prompt, label words, series codes and thresholds the extraction uses. Every save is a new version, so you can compare and go back.">
      <button class="btn-secondary" @click="openCompare()"><Icon name="layers" :size="16" />Compare versions</button>
      <button class="btn-ghost" title="Save the built-in values as a new draft" @click="resetDefaults"><Icon name="history" :size="16" />Built-in defaults</button>
    </PageHeader>

    <div v-if="notice" class="card rise flex items-start justify-between gap-3 border-emerald-200 bg-emerald-50/60 p-3 text-sm text-emerald-800">
      <span>{{ notice }}</span><button aria-label="Dismiss" @click="notice = ''">✕</button>
    </div>

    <div class="grid gap-5 xl:grid-cols-[320px_1fr]">
      <!-- Versions -->
      <aside class="card rise self-start overflow-hidden xl:sticky xl:top-4">
        <div class="eyebrow border-b border-slate-100 px-4 py-3">Versions</div>
        <ul class="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
          <li v-for="v in overview.versions" :key="v.version">
            <button class="w-full px-4 py-3 text-left transition hover:bg-slate-50"
              :class="selected?.version === v.version ? 'bg-indigo-50/70' : ''" @click="select(v.version)">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold text-slate-900">v{{ v.version }}</span>
                <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1" :class="statusClass[v.status]">{{ versionLabel(v.status) }}</span>
              </div>
              <div class="mt-0.5 line-clamp-2 text-xs text-slate-600">{{ v.note ?? 'No note' }}</div>
              <div class="mt-0.5 text-[11px] text-slate-400">{{ when(v.created_at) }}<span v-if="v.created_by"> · {{ v.created_by }}</span></div>
            </button>
          </li>
        </ul>
      </aside>

      <!-- Selected version -->
      <section v-if="selected && draft" class="space-y-4">
        <div class="card rise flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <div class="flex items-center gap-2 text-lg font-semibold">
              v{{ selected.version }}
              <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1" :class="statusClass[selected.status]">{{ versionLabel(selected.status) }}</span>
            </div>
            <div class="text-xs text-slate-500">
              {{ selected.note ?? 'No note' }}<span v-if="selected.based_on"> · edited from v{{ selected.based_on }}</span>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button v-if="selected.version !== overview.active.version" class="btn-secondary" @click="openCompare(overview.active.version, selected.version)">
              Compare with v{{ overview.active.version }}
            </button>
            <button v-if="!selected.active" class="btn-primary" @click="confirmUse = selected">
              <Icon :name="selected.status === 'draft' ? 'check' : 'history'" :size="15" />{{ selected.status === 'draft' ? 'Use this version' : 'Revert to this version' }}
            </button>
          </div>
        </div>

        <!-- Test before using -->
        <div class="card rise space-y-3 p-4">
          <div>
            <div class="font-medium">Test on rejected quotes</div>
            <p class="text-xs text-slate-500">Runs v{{ selected.version }} on recently rejected quotes and shows whether they would now pass. Nothing is saved to the quotes. Calls Azure like a normal extraction.</p>
          </div>
          <div class="flex flex-wrap items-end gap-2">
            <label class="label">Rejected for
              <select v-model="trialReason" class="input mt-1 w-56">
                <option value="">Any reason</option>
                <option v-for="r in overview.active.data.rejection_reasons" :key="r" :value="r">{{ r }}</option>
              </select>
            </label>
            <label class="label">How many
              <input v-model.number="trialLimit" type="number" min="1" max="50" class="input mt-1 w-24" />
            </label>
            <button class="btn-secondary" @click="startTrial"><Icon name="bolt" :size="15" />Run test</button>
          </div>
          <p v-if="trialError" class="text-sm text-rose-600">{{ trialError }}</p>
          <ul v-if="trials.length" class="divide-y divide-slate-100 rounded-xl border border-slate-100">
            <li v-for="t in trials" :key="t.id" class="p-3 text-sm">
              <button class="flex w-full flex-wrap items-center justify-between gap-2 text-left" @click="openTrial = openTrial === t.id ? null : t.id">
                <span>
                  <b>{{ t.passed }}</b> of {{ t.total }} would pass
                  <span v-if="t.failed" class="text-amber-700"> · {{ t.failed }} still failing</span>
                  <span v-if="t.errors" class="text-rose-600"> · {{ t.errors }} errors</span>
                  <span v-if="t.status === 'queued' || t.status === 'running'" class="text-sky-700"> · running {{ t.done }}/{{ t.total }}…</span>
                  <span v-if="t.status === 'failed'" class="text-rose-600"> · test failed: {{ t.error }}</span>
                </span>
                <span class="text-xs text-slate-400">{{ when(t.created_at) }} · {{ usd(t.cost_usd) }} <Icon name="chevron" :size="12" class="inline" :class="openTrial === t.id ? 'rotate-90' : ''" /></span>
              </button>
              <table v-if="openTrial === t.id && t.results.length" class="mt-2 w-full text-xs">
                <thead><tr><th class="th !px-2">Quote</th><th class="th !px-2">Rejected for</th><th class="th !px-2">Result</th><th class="th !px-2">What changed</th></tr></thead>
                <tbody class="divide-y divide-slate-100">
                  <tr v-for="r in t.results" :key="r.document_id" class="align-top">
                    <td class="px-2 py-1.5"><RouterLink :to="`/documents/${r.document_id}`" class="text-indigo-600 hover:underline">{{ r.name }}</RouterLink></td>
                    <td class="px-2 py-1.5 text-rose-700">{{ r.rejection_reason ?? '—' }}</td>
                    <td class="px-2 py-1.5">
                      <span v-if="r.error" class="text-rose-600">{{ r.error }}</span>
                      <span v-else-if="r.passed" class="font-medium text-emerald-700">Passes</span>
                      <span v-else class="text-amber-700" :title="r.issues.join('\n')">Needs review<span v-if="r.issues[0]">: {{ r.issues[0] }}</span></span>
                    </td>
                    <td class="px-2 py-1.5">
                      <span v-if="!r.changes.length" class="text-slate-400">nothing</span>
                      <div v-for="c in r.changes.slice(0, 6)" :key="c.field">
                        {{ c.label }}: <span class="text-rose-700 line-through">{{ show(c.before) }}</span> → <span class="text-emerald-700">{{ show(c.after) }}</span>
                      </div>
                      <div v-if="r.changes.length > 6" class="text-slate-400">+{{ r.changes.length - 6 }} more</div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </li>
          </ul>
        </div>

        <!-- General AI instructions -->
        <div v-for="f in overview.schema.texts" :key="f.key" class="card rise p-4">
          <div class="mb-2 flex items-start justify-between gap-3">
            <div><div class="font-medium">{{ f.label }}</div><p class="text-xs text-slate-500">{{ f.help }}</p></div>
            <button v-if="!isDefault('texts', f.key)" class="text-xs text-indigo-600 hover:underline" @click="resetField('texts', f.key)">Reset to default</button>
          </div>
          <textarea v-model="draft.texts[f.key]" rows="12" class="input font-mono !text-xs leading-relaxed" spellcheck="false" :aria-label="f.label" />
        </div>

        <!-- Field rules -->
        <div class="card rise p-4">
          <div class="font-medium">Field rules</div>
          <p class="text-xs text-slate-500">
            Every field on the review form. <b>AI rule</b>: what the AI is told about the field (start each rule with "- ").
            <b>Label words</b>: one per line, how the label can be printed; plain words work, entries are regular expressions
            (\s+ = spaces, (?:a|b) = a or b). <b>Column headings</b>: words that mark the field's column in a table, comma-separated.
          </p>
          <div v-for="g in fieldGroups" :key="g.group" class="mt-4">
            <div class="eyebrow mb-1.5">{{ g.group }}</div>
            <div class="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
              <details v-for="f in g.fields" :key="f.key" class="group">
                <summary class="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 hover:bg-slate-50">
                  <span class="flex items-center gap-2 text-sm font-medium">
                    <Icon name="chevron" :size="14" class="text-slate-400 transition group-open:rotate-90" />{{ f.label }}
                  </span>
                  <span class="flex flex-wrap justify-end gap-1.5 text-[11px]">
                    <span v-if="fieldChanged(f)" class="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-200">edited</span>
                    <span v-if="ruleCount(f)" class="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700 ring-1 ring-indigo-200">{{ ruleCount(f) }} AI rule{{ ruleCount(f) === 1 ? '' : 's' }}</span>
                    <span v-else class="rounded-full bg-slate-50 px-2 py-0.5 text-slate-500 ring-1 ring-slate-200">no AI rule</span>
                    <span v-if="f.patterns.length" class="rounded-full bg-slate-50 px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">label words</span>
                    <span v-if="f.columns.length" class="rounded-full bg-slate-50 px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">column headings</span>
                  </span>
                </summary>
                <div class="space-y-3 border-t border-slate-100 bg-slate-50/40 px-3 py-3">
                  <div class="flex items-start justify-between gap-3">
                    <p class="text-xs text-slate-500">{{ f.help }} <span v-if="aiNote(f)" class="text-amber-700">{{ aiNote(f) }}</span></p>
                    <button v-if="fieldChanged(f)" class="shrink-0 text-xs text-indigo-600 hover:underline" @click="resetWholeField(f)">Reset field</button>
                  </div>
                  <div v-if="f.ai !== 'no'">
                    <label class="label" :for="`r-${f.key}`">AI rule</label>
                    <textarea :id="`r-${f.key}`" v-model="draft.rules[f.key].ai_rule" :rows="Math.min(12, Math.max(3, draft.rules[f.key].ai_rule.split('\n').length + 1))"
                      class="input mt-1 font-mono !text-xs leading-relaxed" spellcheck="false"
                      :placeholder="`- ${f.key} = … (e.g. how it is labelled, where it is printed, what to ignore)`" />
                  </div>
                  <div v-for="pk in f.patterns" :key="pk">
                    <label class="label" :for="`p-${pk}`">{{ patternInfo(pk).label }} <span class="font-normal">· {{ patternInfo(pk).help }}</span></label>
                    <textarea :id="`p-${pk}`" v-model="draft.patterns[pk]" rows="4" class="input mt-1 font-mono !text-xs" spellcheck="false" />
                  </div>
                  <div v-if="!f.patterns.length && f.ai !== 'no'">
                    <label class="label" :for="`l-${f.key}`">Label words told to the AI <span class="font-normal">· one per line, e.g. Cust PO</span></label>
                    <textarea :id="`l-${f.key}`" v-model="draft.rules[f.key].labels" rows="2" class="input mt-1 !text-xs" />
                  </div>
                  <div v-for="ck in f.columns" :key="ck">
                    <label class="label" :for="`c-${ck}`">Column headings: {{ ck.replace('_', ' ') }}</label>
                    <input :id="`c-${ck}`" v-model="draft.columns[ck]" class="input mt-1 !text-xs" />
                  </div>
                </div>
              </details>
            </div>
          </div>
        </div>

        <!-- Default fields -->
        <div class="card rise p-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="font-medium">Default fields</div>
              <p class="text-xs text-slate-500">Fields read from every quote, for the whole quote or for each machine line: salesperson, trade
                payoff and the finance figures by default, plus any you add. They also fill the client columns in the Excel. The AI reads them
                using the rule; label words also let the free rules engine find a quote-level value ("Delivery Date: 04/02/2026").
                A required field that's missing sends the quote to review.</p>
            </div>
            <button class="btn-secondary shrink-0" @click="addCustom">+ Add field</button>
          </div>
          <p v-if="!draft.custom.length" class="mt-3 text-sm text-slate-400">No default fields.</p>
          <div v-for="(c, n) in draft.custom" :key="n" class="mt-3 space-y-2 rounded-xl border border-slate-200/80 p-3">
            <div class="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto_auto] sm:items-end">
              <label class="label">Name<input v-model="c.label" class="input mt-1" placeholder="e.g. Delivery date" aria-label="Field name" /></label>
              <label class="label">Type
                <select v-model="c.type" class="input mt-1" aria-label="Field type"><option v-for="t in overview.schema.custom_types" :key="t" :value="t">{{ typeLabel[t] ?? t }}</option></select>
              </label>
              <label class="label">Read for
                <select v-model="c.level" class="input mt-1" aria-label="Read for"><option value="quote">Whole quote</option><option value="line">Each machine line</option></select>
              </label>
              <label class="flex items-center gap-1.5 pb-2 text-sm"><input v-model="c.required" type="checkbox" aria-label="Required" />Required</label>
              <button class="rounded-lg p-1.5 pb-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" :aria-label="`Remove ${c.label || 'field'}`" @click="draft.custom.splice(n, 1)">
                <Icon name="trash" :size="16" />
              </button>
            </div>
            <div class="grid gap-2 sm:grid-cols-2">
              <label class="label">AI rule
                <textarea v-model="c.ai_rule" rows="2" class="input mt-1 !text-xs" placeholder="e.g. The promised delivery date, not the quote date." />
              </label>
              <label class="label">Label words <span class="font-normal">· one per line</span>
                <textarea v-model="c.labels" rows="2" class="input mt-1 font-mono !text-xs" placeholder="Delivery date&#10;Est\.?\s+delivery" />
              </label>
            </div>
            <p v-if="c.key" class="text-[11px] text-slate-400">Saved as <span class="font-mono">{{ c.key }}</span></p>
          </div>
        </div>

        <!-- Checks -->
        <div class="card rise p-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="font-medium">Checks</div>
              <p class="text-xs text-slate-500">What every extraction is checked against. A failed <b>critical</b> or <b>error</b> check sends
                the quote to review; a <b>warning</b> only lowers its score. Switch a check off to stop it running.</p>
            </div>
            <div class="flex shrink-0 items-center gap-3">
              <button class="btn-secondary !py-1 !text-xs" @click="showValues = true"><Icon name="layers" :size="14" />Values</button>
              <button v-if="checksChanged" class="text-xs text-indigo-600 hover:underline" @click="resetChecks">Reset to default</button>
            </div>
          </div>

          <div class="mt-4 flex items-center justify-between gap-2">
            <div class="eyebrow">Formulas</div>
            <button class="btn-secondary" @click="addFormula">+ Add check</button>
          </div>
          <div class="mt-1.5 divide-y divide-slate-100 rounded-xl border border-slate-200/80">
            <div v-for="(f, n) in draft.validations.formulas" :key="n" class="space-y-1 px-3 py-2.5">
              <div class="grid gap-2 sm:grid-cols-[auto_1fr_8rem_auto] sm:items-center">
                <input v-model="f.enabled" type="checkbox" :aria-label="`${f.label || 'Check'} on`" />
                <input v-model="f.label" class="input !text-sm" placeholder="Name, e.g. Down payment under the total" aria-label="Check name" />
                <select v-model="f.severity" class="input !text-sm" :class="sevClass[f.severity]" aria-label="Severity">
                  <option v-for="s in overview.schema.severities" :key="s" :value="s">{{ s }}</option>
                </select>
                <button class="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" :aria-label="`Remove ${f.label || 'check'}`"
                  @click="draft.validations.formulas.splice(n, 1)"><Icon name="trash" :size="16" /></button>
              </div>
              <input v-model="f.formula" class="input font-mono !text-xs" spellcheck="false" placeholder="down_payment <= total" aria-label="Formula" />
              <p v-if="f.help" class="text-[11px] text-slate-500">{{ f.help }}</p>
            </div>
            <p v-if="!draft.validations.formulas.length" class="px-3 py-2.5 text-sm text-slate-400">No formula checks.</p>
          </div>
          <details class="mt-2 text-xs text-slate-500">
            <summary class="cursor-pointer text-indigo-600">How to write a formula</summary>
            <div class="mt-2 space-y-1.5">
              <p>Two sides compared with <span class="font-mono">=</span>, <span class="font-mono">&lt;=</span>, <span class="font-mono">&gt;=</span>,
                <span class="font-mono">&lt;</span> or <span class="font-mono">&gt;</span>, each a list of values joined by + and −.
                <span class="font-mono">=</span> allows the amount tolerance.</p>
              <p><span class="font-mono">a|b</span> = a, or b when the quote has no a. <span class="font-mono">[x]</span> = x may or may not be counted.
                A missing value counts as 0, but when the first value on either side is missing the check doesn't run.</p>
              <p>The <b>Values</b> button lists every value a formula can use, including the default fields.</p>
            </div>
          </details>

          <div v-for="g in checkGroups" :key="g.group" class="mt-4">
            <div class="eyebrow mb-1.5">{{ g.group }}</div>
            <div class="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
              <div v-for="c in g.checks" :key="c.key" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <label class="flex min-w-0 flex-1 items-center gap-2 text-sm" :class="draft.validations.checks[c.key].enabled ? '' : 'text-slate-400'">
                  <input v-model="draft.validations.checks[c.key].enabled" type="checkbox" />
                  <span>{{ c.label }}<span v-if="c.help" class="block text-[11px] text-slate-500">{{ c.help }}</span></span>
                </label>
                <select v-model="draft.validations.checks[c.key].severity" class="input w-32 !text-sm" :class="sevClass[draft.validations.checks[c.key].severity]"
                  :disabled="!draft.validations.checks[c.key].enabled" :aria-label="`${c.label} severity`">
                  <option v-for="s in c.severities" :key="s" :value="s">{{ s }}</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <!-- Series maps -->
        <div class="grid gap-4 lg:grid-cols-2">
          <div v-for="f in overview.schema.mappings" :key="f.key" class="card rise p-4">
            <div class="flex items-start justify-between gap-2">
              <div class="font-medium">{{ f.label }}</div>
              <button v-if="!isDefault('mappings', f.key)" class="text-xs text-indigo-600 hover:underline" @click="resetField('mappings', f.key)">Reset</button>
            </div>
            <p class="mb-2 text-[11px] text-slate-500">{{ f.help }}</p>
            <table class="w-full text-sm">
              <thead><tr><th class="th !px-2">Model starts with</th><th class="th !px-2">Becomes</th><th class="th w-8"></th></tr></thead>
              <tbody>
                <tr v-for="(row, n) in draft.mappings[f.key]" :key="n">
                  <td class="px-1 py-1"><input v-model="row[0]" class="input font-mono uppercase" :aria-label="`${f.label} prefix ${n + 1}`" /></td>
                  <td class="px-1 py-1"><input v-model="row[1]" class="input" :aria-label="`${f.label} value ${n + 1}`" /></td>
                  <td class="px-1 py-1"><button class="px-1 text-slate-400 hover:text-rose-600" aria-label="Remove row" @click="draft.mappings[f.key].splice(n, 1)">✕</button></td>
                </tr>
              </tbody>
            </table>
            <button class="mt-1 text-xs text-indigo-600 hover:underline" @click="draft.mappings[f.key].push(['', ''])">+ Add row</button>
          </div>
        </div>

        <!-- Thresholds + reasons -->
        <div class="grid gap-4 lg:grid-cols-2">
          <div class="card rise space-y-3 p-4">
            <div class="font-medium">Thresholds</div>
            <div v-for="f in overview.schema.thresholds" :key="f.key">
              <div class="flex items-center justify-between gap-2">
                <label class="text-sm" :for="`t-${f.key}`">{{ f.label }}</label>
                <input :id="`t-${f.key}`" v-model="draft.thresholds[f.key]" type="number" :step="f.type === 'int' ? 1 : 0.01" min="0" class="input w-28 text-right tabular-nums" />
              </div>
              <p class="text-[11px] text-slate-500">{{ f.help }}</p>
            </div>
          </div>
          <div class="card rise p-4">
            <label class="font-medium" for="reasons">Rejection reasons</label>
            <p class="mb-2 text-[11px] text-slate-500">The choices in the Reject popup, one per line. "Other" asks the reviewer to describe the problem.</p>
            <textarea id="reasons" v-model="draft.reasons" rows="11" class="input" />
          </div>
        </div>

        <!-- Save bar -->
        <div class="card sticky bottom-3 z-10 flex flex-wrap items-center gap-2 p-3 shadow-lg">
          <span class="text-sm" :class="dirty ? 'font-medium text-amber-700' : 'text-slate-400'">{{ dirty ? 'Unsaved changes' : 'No changes' }}</span>
          <input v-model="note" class="input min-w-48 flex-1" placeholder="What did you change? e.g. added 'Cash Price' to total labels" aria-label="Change note" />
          <input v-model="me" class="input w-44" placeholder="Your name" aria-label="Your name" />
          <button class="btn-secondary" :disabled="!dirty || saving" @click="save(false)">Save as draft</button>
          <button class="btn-primary" :disabled="!dirty || saving" @click="save(true)">Save and use now</button>
          <p v-if="error" class="w-full text-sm text-rose-600">{{ error }}</p>
        </div>
      </section>
    </div>

    <!-- Use / revert -->
    <Modal v-if="confirmUse" :title="confirmUse.status === 'draft' ? `Use v${confirmUse.version}?` : `Revert to v${confirmUse.version}?`" @close="confirmUse = null">
      <p class="text-sm text-slate-600">
        New quotes and every reprocess will use these settings from now on.
        <template v-if="confirmUse.status !== 'draft'">It's saved again as a new version, so the history shows the revert.</template>
        Quotes already extracted keep their data until you reprocess them.
      </p>
      <template #actions>
        <button class="btn-secondary" @click="confirmUse = null">Cancel</button>
        <button class="btn-primary" @click="useVersion">{{ confirmUse.status === 'draft' ? 'Use it' : 'Revert' }}</button>
      </template>
    </Modal>

    <!-- Values a formula can use -->
    <Modal v-if="showValues" title="Values for formulas" @close="showValues = false">
      <p class="mb-3 text-xs text-slate-500">Write the name in a formula, e.g. <span class="font-mono">down_payment &lt;= total</span>.</p>
      <div class="eyebrow mb-1">Built in</div>
      <table class="mb-4 w-full text-sm">
        <tbody class="divide-y divide-slate-100">
          <tr v-for="v in overview.schema.variables" :key="v.key">
            <td class="py-1.5 pr-3 font-mono text-xs text-slate-800">{{ v.key }}</td><td class="py-1.5 text-slate-600">{{ v.label }}</td>
          </tr>
        </tbody>
      </table>
      <div class="eyebrow mb-1">Default fields</div>
      <p v-if="!customValues.length" class="text-sm text-slate-400">No number fields yet. Add one under Default fields (type Number, read for the whole quote) to use it here.</p>
      <table v-else class="w-full text-sm">
        <tbody class="divide-y divide-slate-100">
          <tr v-for="v in customValues" :key="v.key">
            <td class="py-1.5 pr-3 font-mono text-xs" :class="v.usable ? 'text-slate-800' : 'text-slate-400'">{{ v.key }}</td>
            <td class="py-1.5 text-slate-600">{{ v.label }} <span class="text-slate-400">· {{ v.type }}</span></td>
            <td class="py-1.5 text-right text-xs" :class="v.usable ? 'text-emerald-700' : 'text-slate-400'">{{ v.usable ? 'usable' : `can't use: ${v.why}` }}</td>
          </tr>
        </tbody>
      </table>
      <template #actions><button class="btn-secondary" @click="showValues = false">Close</button></template>
    </Modal>

    <!-- Compare -->
    <Modal v-if="cmp" title="Compare versions" wide @close="cmp = null">
      <div class="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <select v-model.number="cmpA" class="input w-auto" aria-label="Older version" @change="runCompare">
          <option v-for="v in overview.versions" :key="v.version" :value="v.version">v{{ v.version }} · {{ v.note ?? '' }}</option>
        </select>
        <span class="text-slate-400">→</span>
        <select v-model.number="cmpB" class="input w-auto" aria-label="Newer version" @change="runCompare">
          <option v-for="v in overview.versions" :key="v.version" :value="v.version">v{{ v.version }} · {{ v.note ?? '' }}</option>
        </select>
      </div>
      <p v-if="!cmp.changes.length" class="text-sm text-slate-500">These versions are the same.</p>
      <div v-for="c in cmp.changes" :key="c.group + c.key" class="mb-4">
        <div class="mb-1 text-sm font-medium">{{ c.label }}</div>
        <pre v-if="c.kind === 'text'" class="overflow-x-auto rounded-xl border border-slate-100 bg-slate-50 p-2 text-[11px] leading-relaxed"><template
          v-for="(l, n) in lineDiff(String(c.before ?? ''), String(c.after ?? ''))" :key="n"><span
          :class="l.kind === 'add' ? 'block bg-emerald-500/15 text-emerald-700' : l.kind === 'del' ? 'block bg-rose-500/15 text-rose-700 line-through decoration-rose-400/60' : 'block text-slate-500'">{{ l.kind === 'add' ? '+ ' : l.kind === 'del' ? '- ' : '  ' }}{{ l.text }}</span></template></pre>
        <div v-else-if="c.kind === 'list'" class="flex flex-wrap gap-1.5 text-xs">
          <span v-for="x in c.added" :key="'a' + x" class="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-emerald-800 ring-1 ring-emerald-200">+ {{ x }}</span>
          <span v-for="x in c.removed" :key="'r' + x" class="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-rose-800 ring-1 ring-rose-200">− {{ x }}</span>
        </div>
        <div v-else class="text-sm"><span class="text-rose-700 line-through">{{ show(c.before) }}</span> → <span class="text-emerald-700">{{ show(c.after) }}</span></div>
      </div>
    </Modal>
  </div>
</template>
