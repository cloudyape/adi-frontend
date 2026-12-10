<script setup lang="ts">
import ExportDialog from '../components/ExportDialog.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { EChartsOption } from 'echarts'
import { api, compactUsd, duration, fullUsd, pct, usd, type Analytics, type Config, type Stats } from '../api'
import { palette } from '../theme'
import ChartCard from '../components/ChartCard.vue'
import EChart from '../components/EChart.vue'
import Icon from '../components/Icon.vue'
import StatCard from '../components/StatCard.vue'
import UploadBox from '../components/UploadBox.vue'
import { download } from '../auth'

const data = ref<Analytics | null>(null)
const stats = ref<Stats | null>(null)
const config = ref<Config | null>(null)
const months = ref(12)
const ingestMsg = ref('')
const ingesting = ref(false)
let timer: number | undefined

async function load() {
  ;[data.value, stats.value, config.value] = await Promise.all([api.analytics(months.value), api.stats(), api.config()])
}
watch(months, load)
onMounted(() => { load(); timer = window.setInterval(load, 15000) })
onUnmounted(() => clearInterval(timer))

const canFetch = computed(() => !!(config.value?.graph_configured || config.value?.inbox_configured))
const fetchHint = computed(() => config.value?.inbox_configured
  ? `Reads new quotes from the SharePoint inbox now (it is also checked every ${config.value?.inbox_poll_seconds || 60}s)`
  : 'Reads new emails from Outlook now')

async function ingest() {
  ingesting.value = true
  try {
    const r = await api.ingestNow()
    const parts: string[] = []
    if (r.sources.includes('sharepoint')) {
      const busy = Math.max(0, (r.in_progress || 0) - r.documents)
      parts.push(r.files ? `${r.files} new file(s) in the SharePoint inbox`
        : busy ? `No new files; ${busy} quote(s) from the inbox already picked up and being read`
        : 'No new files in the SharePoint inbox yet (OneDrive can take 1-3 minutes to bring new ones down)')
      if (r.duplicates) parts.push(`${r.duplicates} already received`)
      if (r.unsupported) parts.push(`${r.unsupported} not a quote file`)
      if (r.waiting) parts.push(`${r.waiting} still syncing`)
    }
    if (r.sources.includes('graph')) parts.push(`${r.messages} new email(s)`)
    ingestMsg.value = `${parts.join(', ')}. ${r.documents} quote(s) queued for reading.`
    load()
  } catch (e) {
    ingestMsg.value = (e as Error).message
  } finally {
    ingesting.value = false
  }
}

// ---------- shared chart styling ----------
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const axisMoney = (v: number) => compactUsd(v).replace('.0', '')

const base = computed(() => {
  const p = palette.value
  return {
    textStyle: { fontFamily: 'Inter, ui-sans-serif, system-ui', color: p.textSecondary },
    tooltip: {
      backgroundColor: p.tooltipBg, borderColor: p.tooltipBorder, borderWidth: 1, padding: [10, 12],
      textStyle: { color: p.text, fontSize: 12 },
      extraCssText: 'border-radius:12px;box-shadow:0 12px 32px -12px rgba(0,0,0,.35);',
    },
    category: {
      axisLine: { lineStyle: { color: p.axis } }, axisTick: { show: false },
      axisLabel: { color: p.muted, fontSize: 11, margin: 12 },
    },
    value: {
      splitLine: { lineStyle: { color: p.grid } }, axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: p.muted, fontSize: 11 },
    },
  }
})
const tipRow = (color: string, name: string, value: string) =>
  `<div style="display:flex;align-items:center;gap:8px;margin-top:4px"><span style="width:8px;height:8px;border-radius:2px;background:${color}"></span><span style="flex:1;opacity:.75">${name}</span><b style="font-variant-numeric:tabular-nums;margin-left:16px">${value}</b></div>`
const tipHead = (t: string) => `<div style="font-weight:600;margin-bottom:2px">${t}</div>`

// ---------- KPIs ----------
const k = computed(() => data.value?.kpis)
const monthlyValues = computed(() => data.value?.monthly.map((m) => m.value) ?? [])
const monthlyCounts = computed(() => data.value?.monthly.map((m) => m.quotes) ?? [])
const dailyDocs = computed(() => data.value?.throughput.map((d) => d.documents) ?? [])
const dailyCost = computed(() => data.value?.throughput.map((d) => d.cost) ?? [])

// ---------- Quoted value by month ----------
const valueOption = computed<EChartsOption>(() => {
  const p = palette.value, b = base.value, m = data.value?.monthly ?? []
  return {
    textStyle: b.textStyle,
    grid: { left: 8, right: 28, top: 16, bottom: 4, containLabel: true },
    tooltip: {
      ...b.tooltip, trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: p.axis, width: 1 } },
      formatter: (ps: any) => {
        const i = ps[0].dataIndex
        return tipHead(monthLabel(m[i].month)) + tipRow(p.series[0], 'Quoted value', fullUsd(m[i].value)) +
          tipRow(p.muted, 'Quotes', String(m[i].quotes))
      },
    },
    xAxis: { type: 'category', data: m.map((x) => monthLabel(x.month)), boundaryGap: false, ...b.category },
    yAxis: { type: 'value', ...b.value, axisLabel: { ...b.value.axisLabel, formatter: axisMoney } },
    series: [{
      type: 'line', name: 'Quoted value', data: m.map((x) => x.value), smooth: 0.25, smoothMonotone: 'x', symbol: 'circle', symbolSize: 8,
      showSymbol: false, lineStyle: { width: 2.5, color: p.series[0] }, itemStyle: { color: p.series[0], borderColor: p.surface, borderWidth: 2 },
      emphasis: { focus: 'series' },
      areaStyle: {
        color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [
          { offset: 0, color: p.series[0] + '55' }, { offset: 1, color: p.series[0] + '00' }] },
      },
    }],
  }
})
const valueRows = computed(() => (data.value?.monthly ?? []).map((m) => [monthLabel(m.month), m.quotes, fullUsd(m.value)]))

// ---------- Pipeline outcome (status donut) ----------
const pipeColors = computed(() => {
  const s = palette.value.status
  return { auto: s.good, approved: palette.value.series[0], review: s.warning, failed: s.critical, duplicate: s.neutral } as const
})
const pipeline = computed(() => (data.value?.pipeline ?? []).filter((p) => p.count > 0 || p.key !== 'duplicate'))
const pipeTotal = computed(() => pipeline.value.reduce((n, p) => n + p.count, 0))
const pipeOption = computed<EChartsOption>(() => {
  const p = palette.value, b = base.value
  return {
    textStyle: b.textStyle,
    tooltip: { ...b.tooltip, trigger: 'item',
      formatter: (x: any) => tipHead(x.name) + tipRow(x.color, 'Quotes', `${x.value} · ${x.percent}%`) },
    series: [{
      type: 'pie', radius: ['64%', '88%'], center: ['50%', '50%'], avoidLabelOverlap: true, label: { show: false },
      itemStyle: { borderColor: p.surface, borderWidth: 3, borderRadius: 6 },
      emphasis: { scale: true, scaleSize: 5 },
      data: pipeline.value.filter((x) => x.count).map((x) => ({ name: x.label, value: x.count, itemStyle: { color: pipeColors.value[x.key] } })),
    }],
  }
})
const pipeIcon = { auto: 'check', approved: 'check', review: 'clock', failed: 'alert', duplicate: 'layers' } as const

// ---------- Top dealers ----------
const dealers = computed(() => [...(data.value?.dealers ?? [])].slice(0, 8))
const dealerOption = computed<EChartsOption>(() => {
  const p = palette.value, b = base.value, d = [...dealers.value].reverse()
  return {
    textStyle: b.textStyle,
    grid: { left: 4, right: 64, top: 4, bottom: 4, containLabel: true },
    tooltip: { ...b.tooltip, trigger: 'item',
      formatter: (x: any) => {
        const r = d[x.dataIndex]
        return tipHead(r.dealer) + tipRow(p.series[0], 'Quoted value', fullUsd(r.value)) + tipRow(p.muted, 'Quotes', String(r.quotes)) +
          (r.avg_margin_percent != null ? tipRow(p.muted, 'Avg margin', `${r.avg_margin_percent}%`) : '')
      } },
    xAxis: { type: 'value', show: false },
    yAxis: { type: 'category', data: d.map((x) => x.dealer.length > 26 ? x.dealer.slice(0, 25) + '…' : x.dealer), ...b.category,
      axisLine: { show: false }, axisLabel: { ...b.category.axisLabel, color: p.textSecondary, fontSize: 12 } },
    series: [{
      type: 'bar', data: d.map((x) => x.value), barMaxWidth: 18, barCategoryGap: '38%',
      itemStyle: { borderRadius: [0, 4, 4, 0],
        color: { type: 'linear', x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: p.series[0] + 'aa' }, { offset: 1, color: p.series[0] }] } },
      label: { show: true, position: 'right', color: p.textSecondary, fontSize: 11, formatter: (x: any) => axisMoney(x.value) },
      emphasis: { itemStyle: { color: p.seq[5] } },
    }],
  }
})
const dealerRows = computed(() => dealers.value.map((d) => [d.dealer, d.quotes, fullUsd(d.value), d.avg_margin_percent != null ? `${d.avg_margin_percent}%` : '—']))

// ---------- Series mix ----------
const SERIES_SLOT: Record<string, number> = { S: 0, SC: 1, K: 2, R: 3, SL: 4 }
const SERIES_NAME: Record<string, string> = { S: 'SVL · track loaders', SC: 'SCL · compact loaders', K: 'KX/U · excavators', R: 'R · wheel loaders', SL: 'SSV · skid steers' }
const mix = computed(() => {
  const rows = data.value?.series ?? []
  const known = rows.filter((r) => r.series in SERIES_SLOT)
  const other = rows.filter((r) => !(r.series in SERIES_SLOT))
  const out = known.map((r) => ({ key: r.series, name: SERIES_NAME[r.series], quotes: r.quotes, value: r.value, color: palette.value.series[SERIES_SLOT[r.series]] }))
  if (other.length) out.push({ key: 'Other', name: 'Other / not identified', quotes: other.reduce((n, r) => n + r.quotes, 0),
    value: other.reduce((n, r) => n + r.value, 0), color: palette.value.status.neutral })
  return out
})
const mixTotal = computed(() => mix.value.reduce((n, r) => n + r.value, 0))
const mixOption = computed<EChartsOption>(() => {
  const p = palette.value, b = base.value
  return {
    textStyle: b.textStyle,
    tooltip: { ...b.tooltip, trigger: 'item',
      formatter: (x: any) => tipHead(x.name) + tipRow(x.color, 'Quoted value', `${fullUsd(x.value)} · ${x.percent}%`) },
    series: [{
      type: 'pie', radius: ['62%', '88%'], center: ['50%', '50%'], label: { show: false }, emphasis: { scale: true, scaleSize: 5 },
      itemStyle: { borderColor: p.surface, borderWidth: 3, borderRadius: 6 },
      data: mix.value.map((r) => ({ name: r.name, value: r.value, itemStyle: { color: r.color } })),
    }],
  }
})

// ---------- Margin distribution ----------
const marginOption = computed<EChartsOption>(() => {
  const p = palette.value, b = base.value, bins = data.value?.margin_bins ?? []
  return {
    textStyle: b.textStyle,
    grid: { left: 8, right: 8, top: 16, bottom: 4, containLabel: true },
    tooltip: { ...b.tooltip, trigger: 'item', formatter: (x: any) => tipHead(`Margin ${x.name}`) + tipRow(x.color, 'Quotes', String(x.value)) },
    xAxis: { type: 'category', data: bins.map((x) => x.bin), ...b.category },
    yAxis: { type: 'value', minInterval: 1, ...b.value },
    series: [{
      type: 'bar', barCategoryGap: '18%', barMaxWidth: 44,
      data: bins.map((x, i) => ({ value: x.count, itemStyle: { color: i === 0 ? p.status.critical : p.seq[Math.min(2 + i, 6)] } })),
      itemStyle: { borderRadius: [4, 4, 0, 0] },
    }],
  }
})
const marginRows = computed(() => (data.value?.margin_bins ?? []).map((b) => [b.bin, b.count]))
const marginCount = computed(() => (data.value?.margin_bins ?? []).reduce((n, b) => n + b.count, 0))

// ---------- Daily intake ----------
const intakeOption = computed<EChartsOption>(() => {
  const p = palette.value, b = base.value, t = data.value?.throughput ?? []
  return {
    textStyle: b.textStyle,
    grid: { left: 8, right: 8, top: 16, bottom: 4, containLabel: true },
    tooltip: { ...b.tooltip, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: p.grid + '88' } },
      formatter: (ps: any) => { const x = t[ps[0].dataIndex]; return tipHead(dayLabel(x.day)) + tipRow(p.series[6], 'Documents', String(x.documents)) + tipRow(p.muted, 'Azure spend', usd(x.cost)) } },
    xAxis: { type: 'category', data: t.map((x) => dayLabel(x.day)), ...b.category, axisLabel: { ...b.category.axisLabel, interval: 6 } },
    yAxis: { type: 'value', minInterval: 1, ...b.value },
    series: [{ type: 'bar', data: t.map((x) => x.documents), barCategoryGap: '28%',
      itemStyle: { borderRadius: [4, 4, 0, 0], color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: p.series[6] }, { offset: 1, color: p.series[6] + '66' }] } } }],
  }
})
const intakeRows = computed(() => (data.value?.throughput ?? []).filter((d) => d.documents).map((d) => [dayLabel(d.day), d.documents, usd(d.cost)]))

// ---------- Engines ----------
const engineNames: Record<string, string> = { rules: 'Rules engine', ocr: 'Local OCR (Tesseract)', azure_di: 'Azure Document Intelligence', azure_openai: 'Azure OpenAI' }
const engineLabels: Record<string, string> = {
  rules: 'Rules (text layer)', local_ocr: 'Local OCR + rules', azure_read: 'Azure Read + rules', azure_openai: 'Azure OpenAI reader',
  azure_invoice: 'Azure invoice model', azure_invoice_highres: 'Azure invoice, high-res',
}
const engineMax = computed(() => Math.max(1, ...(stats.value?.engines.map((e) => e.runs) ?? [])))
const hasData = computed(() => (data.value?.kpis.quotes ?? 0) > 0)
const greeting = computed(() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' })
const showExport = ref(false)
</script>

<template>
  <div class="space-y-6">
    <!-- Hero -->
    <header class="rise relative overflow-hidden rounded-3xl border border-indigo-200/40 bg-gradient-to-br from-indigo-600 via-indigo-600 to-sky-600 p-6 text-on-accent shadow-xl shadow-indigo-600/20 sm:p-8">
      <div class="pointer-events-none absolute -top-24 -right-16 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
      <div class="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-sky-300/20 blur-3xl" />
      <svg class="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]" aria-hidden="true">
        <defs><pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0v32" fill="none" stroke="white" stroke-width="1" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
      </svg>
      <div class="relative flex flex-wrap items-end justify-between gap-6">
        <div>
          <p class="text-sm/6 font-medium opacity-80">{{ greeting }}</p>
          <h1 class="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            {{ compactUsd(k?.quoted_value ?? 0) }} <span class="text-lg font-medium opacity-75 sm:text-xl">in dealer quotes captured</span>
          </h1>
          <p class="mt-2 max-w-xl text-sm opacity-80">
            {{ k?.quotes ?? 0 }} quotes from {{ k?.dealers ?? 0 }} dealers, read and checked automatically.
            <template v-if="k?.straight_through_rate != null">{{ pct(k.straight_through_rate) }} needed no human touch.</template>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button class="btn border border-white/25 bg-white/10 text-on-accent backdrop-blur hover:bg-white/20"
            @click="download('/api/export/quotes.xlsx', 'KTC CE Quotes.xlsx')">
            <Icon name="download" :size="16" /> Export KTC sheet
          </button>
          <button class="btn border border-white/25 bg-white/10 text-on-accent backdrop-blur hover:bg-white/20"
            @click="showExport = true">
            <Icon name="download" :size="16" /> Export all data
          </button>
          <button class="btn bg-white text-indigo-700 shadow-lg shadow-indigo-900/20 hover:bg-indigo-50" style="--color-white:#fff;--color-indigo-50:#eef2ff;--color-indigo-700:#4338ca"
            :disabled="ingesting || !canFetch" :title="canFetch ? fetchHint : 'Set ADI_INBOX_DIR (SharePoint folder) or ADI_GRAPH_* to connect Outlook'" @click="ingest">
            <Icon name="mail" :size="16" /> {{ ingesting ? 'Fetching…' : 'Fetch from Outlook' }}
          </button>
        </div>
      </div>
      <p v-if="ingestMsg" class="relative mt-3 text-xs opacity-85">{{ ingestMsg }}</p>
    </header>

    <!-- KPIs -->
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard class="rise" style="animation-delay:40ms" label="Quoted value" icon="dollar" tone="indigo"
        :value="compactUsd(k?.quoted_value)" :hint="`avg ${compactUsd(k?.avg_quote_value)} per quote`" :spark="monthlyValues" />
      <StatCard class="rise" style="animation-delay:80ms" label="Quotes captured" icon="documents" tone="sky"
        :value="k?.quotes ?? '—'" :hint="`${k?.dealers ?? 0} dealers`" :spark="monthlyCounts" />
      <StatCard class="rise" style="animation-delay:120ms" label="Straight-through" icon="bolt" tone="emerald"
        :value="pct(k?.straight_through_rate)" :hint="`median ${duration(k?.median_processing_seconds)} per quote`" :spark="dailyDocs" />
      <StatCard class="rise" style="animation-delay:160ms" label="Avg dealer margin" icon="percent" tone="violet"
        :value="k?.avg_margin_percent != null ? `${k.avg_margin_percent}%` : '—'"
        :hint="`AI spend ${usd(k?.spend_usd)} · ${usd(k?.cost_per_quote_usd)}/quote`" :spark="dailyCost" />
    </div>

    <!-- Range filter -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-sm font-semibold text-slate-700">Quote analytics</h2>
      <div role="radiogroup" aria-label="Time range" class="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 shadow-sm">
        <button v-for="m in [6, 12, 24]" :key="m" type="button" role="radio" :aria-checked="months === m"
          class="rounded-[10px] px-3 py-1 text-xs font-medium transition"
          :class="months === m ? 'bg-indigo-600 text-on-accent shadow-sm' : 'text-slate-500 hover:text-slate-900'" @click="months = m">
          {{ m }} months
        </button>
      </div>
    </div>

    <!-- Row 1 -->
    <div class="grid gap-6 xl:grid-cols-3">
      <ChartCard class="rise xl:col-span-2" title="Quoted value by month" subtitle="Total of every accepted quote, by quote date"
        :columns="['Month', 'Quotes', 'Value']" :rows="valueRows" :empty="!hasData">
        <EChart :option="valueOption" height="300px" label="Line chart of quoted value by month" />
      </ChartCard>

      <ChartCard class="rise" title="Where quotes end up" subtitle="Outcome of every quote processed"
        :columns="['Outcome', 'Quotes']" :rows="pipeline.map((p) => [p.label, p.count])" :empty="!pipeTotal">
        <div class="relative">
          <EChart :option="pipeOption" height="200px" label="Donut chart of quote outcomes" />
          <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span class="text-3xl font-semibold tracking-tight tabular-nums text-slate-900">{{ pipeTotal }}</span>
            <span class="text-[11px] text-slate-500">quotes</span>
          </div>
        </div>
        <ul class="mt-4 space-y-1.5">
          <li v-for="p in pipeline" :key="p.key" class="flex items-center gap-2.5 text-sm">
            <span class="flex h-5 w-5 items-center justify-center rounded-md" :style="{ background: pipeColors[p.key] + '22', color: pipeColors[p.key] }">
              <Icon :name="pipeIcon[p.key]" :size="13" />
            </span>
            <span class="flex-1 text-slate-600">{{ p.label }}</span>
            <span class="font-medium tabular-nums text-slate-900">{{ p.count }}</span>
            <span class="w-10 text-right text-xs tabular-nums text-slate-400">{{ pipeTotal ? Math.round((p.count / pipeTotal) * 100) : 0 }}%</span>
          </li>
        </ul>
      </ChartCard>
    </div>

    <!-- Row 2 -->
    <div class="grid gap-6 xl:grid-cols-5">
      <ChartCard class="rise xl:col-span-3" title="Top dealers by quoted value" subtitle="Hover a bar for quote count and average margin"
        :columns="['Dealer', 'Quotes', 'Value', 'Avg margin']" :rows="dealerRows" :empty="!dealers.length">
        <EChart :option="dealerOption" :height="`${Math.max(180, dealers.length * 40)}px`" label="Bar chart of top dealers by quoted value" />
      </ChartCard>

      <ChartCard class="rise xl:col-span-2" title="Equipment series mix" subtitle="Share of quoted value by Kubota series"
        :columns="['Series', 'Quotes', 'Value']" :rows="mix.map((m) => [m.name, m.quotes, fullUsd(m.value)])" :empty="!mix.length">
        <div class="relative">
          <EChart :option="mixOption" height="200px" label="Donut chart of quoted value by equipment series" />
          <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span class="text-2xl font-semibold tracking-tight tabular-nums text-slate-900">{{ compactUsd(mixTotal) }}</span>
            <span class="text-[11px] text-slate-500">quoted</span>
          </div>
        </div>
        <ul class="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
          <li v-for="m in mix" :key="m.key" class="flex items-center gap-2 text-xs">
            <span class="h-2.5 w-2.5 shrink-0 rounded-[3px]" :style="{ background: m.color }" />
            <span class="flex-1 truncate text-slate-600" :title="m.name">{{ m.name }}</span>
            <span class="tabular-nums text-slate-900">{{ mixTotal ? Math.round((m.value / mixTotal) * 100) : 0 }}%</span>
          </li>
        </ul>
      </ChartCard>
    </div>

    <!-- Row 3 -->
    <div class="grid gap-6 lg:grid-cols-2">
      <ChartCard class="rise" title="Dealer margin distribution" subtitle="Base price minus dealer net, as % of base. Red = below cost."
        :columns="['Margin', 'Quotes']" :rows="marginRows" :empty="!marginCount">
        <EChart :option="marginOption" height="240px" label="Histogram of dealer margin percentages" />
      </ChartCard>
      <ChartCard class="rise" title="Documents received" subtitle="Last 30 days, including merged PDFs' quotes"
        :columns="['Day', 'Documents', 'Spend']" :rows="intakeRows" :empty="!dailyDocs.some((n) => n)">
        <EChart :option="intakeOption" height="240px" label="Bar chart of documents received per day" />
      </ChartCard>
    </div>

    <!-- Pipeline health -->
    <section class="rise grid gap-6 lg:grid-cols-3">
      <div class="card p-5">
        <h2 class="text-[15px] font-semibold tracking-tight">Services</h2>
        <p class="mt-0.5 text-xs text-slate-500">What the extraction pipeline can use right now</p>
        <ul class="mt-4 space-y-2.5 text-sm">
          <li v-for="(on, name) in config?.engines" :key="name" class="flex items-center justify-between gap-3">
            <span class="flex items-center gap-2 text-slate-700"><Icon name="chip" :size="15" class="text-slate-400" />{{ engineNames[name] ?? name }}</span>
            <span class="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
                  :class="on ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'">
              <span class="h-1.5 w-1.5 rounded-full" :class="on ? 'bg-emerald-500' : 'bg-slate-400'" />{{ on ? 'Ready' : 'Not set up' }}
            </span>
          </li>
          <li class="flex items-center justify-between gap-3">
            <span class="flex items-center gap-2 text-slate-700"><Icon name="mail" :size="15" class="text-slate-400" />Outlook (Graph)</span>
            <span class="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
                  :class="config?.graph_configured ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'">
              <span class="h-1.5 w-1.5 rounded-full" :class="config?.graph_configured ? 'bg-emerald-500' : 'bg-slate-400'" />
              {{ config?.graph_configured ? (config.graph_poll_enabled ? 'Polling' : 'Manual') : 'Not set up' }}
            </span>
          </li>
        </ul>
        <div v-if="config" class="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
          Auto-accept at ≥ {{ pct(config.accept_confidence) }} validation score · cost cap {{ usd(config.max_cost_per_document_usd) }} per document
        </div>
      </div>

      <div class="card overflow-hidden lg:col-span-2">
        <div class="p-5 pb-3">
          <h2 class="text-[15px] font-semibold tracking-tight">Extraction engines</h2>
          <p class="mt-0.5 text-xs text-slate-500">Cheapest first; a quote moves up only when the previous engine's result fails the checks</p>
        </div>
        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-100">
            <thead><tr>
              <th class="th">Engine</th><th class="th">Runs</th><th class="th text-right">Accepted</th><th class="th text-right">Spend</th>
            </tr></thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="e in stats?.engines" :key="e.engine" class="transition hover:bg-slate-50">
                <td class="td"><span class="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-500">{{ e.tier }}</span><span class="font-medium">{{ engineLabels[e.engine] ?? e.engine }}</span></td>
                <td class="td w-1/3">
                  <div class="flex items-center gap-3">
                    <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400" :style="{ width: `${(e.runs / engineMax) * 100}%` }" />
                    </div>
                    <span class="w-8 text-right text-xs tabular-nums text-slate-600">{{ e.runs }}</span>
                  </div>
                </td>
                <td class="td text-right tabular-nums">{{ pct(e.runs ? e.accepted / e.runs : null) }}</td>
                <td class="td text-right tabular-nums text-slate-600">{{ usd(e.cost_usd) }}</td>
              </tr>
              <tr v-if="!stats?.engines.length"><td class="td text-slate-400" colspan="4">No extractions yet. Upload a document below.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <UploadBox class="rise" @uploaded="load" />
    <ExportDialog v-if="showExport" name="All quote data" @close="showExport = false" />
  </div>
</template>
