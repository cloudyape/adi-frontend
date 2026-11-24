<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { use, init, type EChartsType } from 'echarts/core'
import { BarChart, LineChart, PieChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, MarkLineComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import type { EChartsOption } from 'echarts'

use([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, MarkLineComponent, SVGRenderer])

// Thin wrapper: renders an ECharts option, follows container size, and replaces the option when it changes.
const props = defineProps<{ option: EChartsOption; height?: string; label: string }>()
const el = ref<HTMLDivElement>()
const chart = shallowRef<EChartsType>()
let observer: ResizeObserver | undefined
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

onMounted(() => {
  chart.value = init(el.value!, undefined, { renderer: 'svg' })
  chart.value.setOption({ animation: !reduced, animationDuration: 700, animationEasing: 'cubicOut', ...props.option })
  observer = new ResizeObserver(() => chart.value?.resize())
  observer.observe(el.value!)
})
watch(() => props.option, (o) => chart.value?.setOption({ animation: !reduced, ...o }, { notMerge: true }), { deep: false })
onBeforeUnmount(() => { observer?.disconnect(); chart.value?.dispose() })
</script>

<template>
  <div ref="el" role="img" :aria-label="label" :style="{ height: height ?? '260px' }" class="w-full" />
</template>
