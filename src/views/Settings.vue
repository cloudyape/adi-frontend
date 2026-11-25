<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  api, usd, when, type SettingsChange, type SettingsData, type SettingsOverview, type SettingsTrial, type SettingsVersionInfo,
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
type Draft = {
  texts: Record<string, string>
  patterns: Record<string, string>  // one entry per line
  mappings: Record<string, [string, string][]>
  thresholds: Record<string, number | string>
  reasons: string  // one per line
}
const draft = ref<Draft | null>(null)
const note = ref('')
const toDraft = (d: SettingsData): Draft => ({
  texts: { ...d.texts },
  patterns: Object.fromEntries(Object.entries(d.patterns).map(([k, v]) => [k, v.join('\n')])),
  mappings: Object.fromEntries(Object.entries(d.mappings).map(([k, v]) => [k, Object.entries(v)])),
  thresholds: { ...d.thresholds },
  reasons: d.rejection_reasons.join('\n'),
})
const fromDraft = (d: Draft): SettingsData => ({
  texts: { ...d.texts },
  patterns: Object.fromEntries(Object.entries(d.patterns).map(([k, v]) => [k, v.split('\n').map((x) => x.trim()).filter(Boolean)])),
  mappings: Object.fromEntries(Object.entries(d.mappings).map(([k, rows]) =>
    [k, Object.fromEntries(rows.filter(([a, b]) => a.trim() && b.trim()).map(([a, b]) => [a.trim().toUpperCase(), b.trim()]))])),
  thresholds: Object.fromEntries(Object.entries(d.thresholds).map(([k, v]) => [k, Number(v)])),
  rejection_reasons: d.reasons.split('\n').map((x) => x.trim()).filter(Boolean),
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

const isDefault = (group: 'texts' | 'patterns' | 'thresholds' | 'mappings', key: string) => {
  if (!overview.value || !draft.value) return true
  const cur = fromDraft(draft.value), def = overview.value.defaults
  return JSON.stringify((cur[group] as Record<string, unknown>)[key]) === JSON.stringify((def[group] as Record<string, unknown>)[key])
}
function resetField(group: 'texts' | 'patterns' | 'thresholds' | 'mappings', key: string) {
  const def = toDraft(overview.value!.defaults)
  ;(draft.value![group] as Record<string, unknown>)[key] = structuredClone((def[group] as Record<string, unknown>)[key])
}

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
  const x = a.split('\n'), y = b.split('\n')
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

        <!-- Prompt -->
        <div v-for="f in overview.schema.texts" :key="f.key" class="card rise p-4">
          <div class="mb-2 flex items-start justify-between gap-3">
            <div><div class="font-medium">{{ f.label }}</div><p class="text-xs text-slate-500">{{ f.help }}</p></div>
            <button v-if="!isDefault('texts', f.key)" class="text-xs text-indigo-600 hover:underline" @click="resetField('texts', f.key)">Reset to default</button>
          </div>
          <textarea v-model="draft.texts[f.key]" rows="18" class="input font-mono !text-xs leading-relaxed" spellcheck="false" :aria-label="f.label" />
          <div class="mt-1 text-right text-[11px] text-slate-400">{{ draft.texts[f.key].length.toLocaleString() }} characters</div>
        </div>

        <!-- Label patterns -->
        <div class="card rise p-4">
          <div class="font-medium">Label words</div>
          <p class="text-xs text-slate-500">One entry per line: one way the label can be written. Plain words work; entries are regular expressions (\s+ = any spaces, (?:a|b) = a or b).</p>
          <div class="mt-3 grid gap-4 lg:grid-cols-2">
            <div v-for="f in overview.schema.patterns" :key="f.key">
              <div class="flex items-start justify-between gap-2">
                <label class="text-sm font-medium" :for="`p-${f.key}`">{{ f.label }}</label>
                <button v-if="!isDefault('patterns', f.key)" class="text-xs text-indigo-600 hover:underline" @click="resetField('patterns', f.key)">Reset</button>
              </div>
              <p class="mb-1 text-[11px] text-slate-500">{{ f.help }}</p>
              <textarea :id="`p-${f.key}`" v-model="draft.patterns[f.key]" rows="6" class="input font-mono !text-xs" spellcheck="false" />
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
