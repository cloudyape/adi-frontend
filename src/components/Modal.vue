<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

defineProps<{ title: string; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLElement | null>(null)
const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') emit('close') }
onMounted(() => {
  document.addEventListener('keydown', onKey)
  panel.value?.querySelector<HTMLElement>('select, input, textarea, button')?.focus()
})
onUnmounted(() => document.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center" @click.self="emit('close')">
      <div ref="panel" role="dialog" aria-modal="true" :aria-label="title"
        class="card max-h-[90vh] w-full overflow-y-auto p-5" :class="wide ? 'max-w-3xl' : 'max-w-md'">
        <div class="mb-4 flex items-start justify-between gap-3">
          <h2 class="text-base font-semibold text-slate-900">{{ title }}</h2>
          <button class="-m-1 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close" @click="emit('close')">✕</button>
        </div>
        <slot />
        <div v-if="$slots.actions" class="mt-5 flex flex-wrap justify-end gap-2"><slot name="actions" /></div>
      </div>
    </div>
  </Teleport>
</template>
