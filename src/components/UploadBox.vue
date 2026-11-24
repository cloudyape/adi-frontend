<script setup lang="ts">
import { ref } from 'vue'
import { api } from '../api'
import Icon from './Icon.vue'

const emit = defineEmits<{ uploaded: [] }>()
const dragging = ref(false)
const busy = ref(false)
const message = ref('')
const failed = ref(false)

async function send(files: FileList | null | undefined) {
  if (!files?.length) return
  busy.value = true
  message.value = ''
  failed.value = false
  try {
    const r = await api.upload(files)
    const dup = r.documents.filter((d) => d.duplicate).length
    message.value = `Queued ${r.documents.length - dup} file(s)${dup ? `, ${dup} duplicate(s) skipped` : ''}.`
    emit('uploaded')
  } catch (e) {
    failed.value = true
    message.value = `Upload failed: ${(e as Error).message}`
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <label
    class="group relative flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed p-8 text-center text-sm transition"
    :class="dragging ? 'scale-[1.01] border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white/60 hover:border-indigo-300 hover:bg-white'"
    @dragover.prevent="dragging = true" @dragleave="dragging = false"
    @drop.prevent="dragging = false; send($event.dataTransfer?.files)">
    <input type="file" multiple class="sr-only" accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.webp,.html,.txt,.docx,.xlsx,.xls"
      @change="send(($event.target as HTMLInputElement).files)" />
    <span class="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 text-on-accent shadow-lg shadow-indigo-500/25 transition group-hover:-translate-y-0.5"
          :class="busy ? 'animate-pulse' : ''">
      <Icon name="upload" :size="22" />
    </span>
    <span class="text-[15px] font-semibold text-slate-800">{{ busy ? 'Uploading…' : 'Drop dealer quotes here' }}</span>
    <span class="text-slate-500">PDFs (merged ones too), scans, photos, Word or Excel. Or <span class="font-medium text-indigo-600">browse files</span>.</span>
    <span v-if="message" class="mt-1 rounded-full px-3 py-1 text-xs font-medium" :class="failed ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'"
          role="status">{{ message }}</span>
  </label>
</template>
