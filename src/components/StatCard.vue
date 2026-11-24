<script setup lang="ts">
import { computed } from 'vue'
import Icon, { paths } from './Icon.vue'

// KPI tile: label, big number, a hint line, and an optional sparkline of recent values.
const props = defineProps<{
  label: string; value: string | number; hint?: string; icon?: keyof typeof paths
  spark?: number[]; tone?: 'indigo' | 'emerald' | 'amber' | 'sky' | 'violet' | 'rose'
}>()

const tones = {
  indigo: 'from-indigo-500/15 text-indigo-500', emerald: 'from-emerald-500/15 text-emerald-500',
  amber: 'from-amber-500/20 text-amber-500', sky: 'from-sky-500/15 text-sky-500',
  violet: 'from-violet-500/15 text-violet-500', rose: 'from-rose-500/15 text-rose-600',
}
const sparkPath = computed(() => {
  const v = props.spark
  if (!v || v.length < 2) return null
  const max = Math.max(...v, 1)
  const pts = v.map((y, i) => [(i / (v.length - 1)) * 100, 28 - (y / max) * 24])
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
  return { line, area: `${line} L100,30 L0,30 Z` }
})
const gid = `spark-${Math.random().toString(36).slice(2, 8)}`
</script>

<template>
  <div class="card group relative overflow-hidden p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
    <div class="pointer-events-none absolute -top-10 -right-10 h-32 w-32 rounded-full bg-gradient-to-br to-transparent opacity-80 blur-2xl"
         :class="tones[tone ?? 'indigo']" />
    <div class="relative flex items-start justify-between gap-3">
      <div class="eyebrow">{{ label }}</div>
      <span v-if="icon" class="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br to-transparent"
            :class="tones[tone ?? 'indigo']"><Icon :name="icon" :size="16" /></span>
    </div>
    <div class="relative mt-2 text-[28px] leading-none font-semibold tracking-tight tabular-nums text-slate-900">{{ value }}</div>
    <div v-if="hint" class="relative mt-2 text-xs text-slate-500">{{ hint }}</div>
    <svg v-if="sparkPath" viewBox="0 0 100 30" preserveAspectRatio="none" class="relative mt-3 h-9 w-full" :class="tones[tone ?? 'indigo']" aria-hidden="true">
      <defs>
        <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="currentColor" stop-opacity="0.28" />
          <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path :d="sparkPath.area" :fill="`url(#${gid})`" />
      <path :d="sparkPath.line" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
    </svg>
  </div>
</template>
