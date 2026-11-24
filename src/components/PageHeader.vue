<script setup lang="ts">
import Icon, { paths } from './Icon.vue'
defineProps<{ title: string; subtitle?: string; icon?: keyof typeof paths }>()
</script>

<template>
  <header class="rise flex flex-wrap items-end justify-between gap-4">
    <div class="flex items-start gap-3.5">
      <span v-if="icon" class="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-indigo-200/60 bg-gradient-to-br from-indigo-50 to-white text-indigo-600 shadow-sm">
        <Icon :name="icon" :size="20" />
      </span>
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">{{ title }}</h1>
        <p v-if="subtitle" class="mt-1 max-w-3xl text-sm text-slate-500"><slot name="subtitle">{{ subtitle }}</slot></p>
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-2"><slot /></div>
  </header>
</template>
