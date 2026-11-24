<script setup lang="ts">
import { ref } from 'vue'
import Icon from './Icon.vue'

// Card around a chart, with a switch to see the same numbers as a table.
defineProps<{ title: string; subtitle?: string; columns?: string[]; rows?: (string | number)[][]; empty?: boolean }>()
const asTable = ref(false)
</script>

<template>
  <section class="card flex min-w-0 flex-col p-5">
    <header class="mb-3 flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 class="text-[15px] font-semibold tracking-tight text-slate-900">{{ title }}</h2>
        <p v-if="subtitle" class="mt-0.5 text-xs text-slate-500">{{ subtitle }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <slot name="actions" />
        <button v-if="rows && !empty" type="button" class="btn-ghost !px-2 !py-1 text-xs" :aria-pressed="asTable"
          :title="asTable ? 'Show chart' : 'Show as table'" @click="asTable = !asTable">
          <Icon :name="asTable ? 'trend' : 'table'" :size="15" />
        </button>
      </div>
    </header>
    <div v-if="empty" class="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center text-sm text-slate-400">
      <Icon name="trend" :size="28" />
      Nothing to chart yet. Results appear here as quotes are processed.
    </div>
    <div v-else-if="asTable && rows" class="max-h-80 overflow-auto rounded-xl border border-slate-100">
      <table class="min-w-full divide-y divide-slate-100">
        <thead><tr><th v-for="(c, i) in columns" :key="c" class="th" :class="i ? 'text-right' : ''">{{ c }}</th></tr></thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="(r, i) in rows" :key="i">
            <td v-for="(v, j) in r" :key="j" class="td !py-2" :class="j ? 'text-right tabular-nums' : ''">{{ v }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-else class="flex-1"><slot /></div>
    <slot name="footer" />
  </section>
</template>
