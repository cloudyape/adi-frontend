<script setup lang="ts">
import { themeChoice, type ThemeChoice } from '../theme'
import Icon from './Icon.vue'

const options: { value: ThemeChoice; icon: 'sun' | 'moon' | 'monitor'; label: string }[] = [
  { value: 'light', icon: 'sun', label: 'Light' },
  { value: 'dark', icon: 'moon', label: 'Dark' },
  { value: 'system', icon: 'monitor', label: 'System' },
]
</script>

<template>
  <div role="radiogroup" aria-label="Colour theme" class="inline-flex rounded-xl border border-slate-200 bg-slate-100/70 p-0.5">
    <button v-for="o in options" :key="o.value" type="button" role="radio" :aria-checked="themeChoice === o.value"
      :title="o.label" class="flex h-7 w-8 items-center justify-center rounded-[10px] text-slate-500 transition hover:text-slate-900"
      :class="themeChoice === o.value ? 'bg-white text-slate-900 shadow-sm' : ''" @click="themeChoice = o.value">
      <Icon :name="o.icon" :size="15" />
      <span class="sr-only">{{ o.label }}</span>
    </button>
  </div>
</template>
