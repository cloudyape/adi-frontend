<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { api } from '../api'
import Modal from './Modal.vue'

const props = defineProps<{ busy?: boolean; error?: string }>()
const emit = defineEmits<{ close: []; confirm: [reason: string, note: string] }>()

const reasons = ref<string[]>([])
const reason = ref('')
const note = ref('')
onMounted(async () => {
  try { reasons.value = (await api.settings()).active.data.rejection_reasons } catch { reasons.value = ['Other'] }
})
const needsNote = computed(() => reason.value === 'Other')
const ready = computed(() => reason.value && (!needsNote.value || note.value.trim()) && !props.busy)
</script>

<template>
  <Modal title="Why are you rejecting this quote?" @close="emit('close')">
    <form id="reject-form" class="space-y-3" @submit.prevent="ready && emit('confirm', reason, note.trim())">
      <div>
        <label class="label" for="reject-reason">Reason</label>
        <select id="reject-reason" v-model="reason" class="input mt-1" required>
          <option value="" disabled>Choose a reason</option>
          <option v-for="r in reasons" :key="r" :value="r">{{ r }}</option>
        </select>
      </div>
      <div>
        <label class="label" for="reject-note">Details <span class="font-normal">{{ needsNote ? '(required)' : '(optional)' }}</span></label>
        <textarea id="reject-note" v-model="note" rows="3" class="input mt-1" :required="needsNote"
          placeholder="e.g. took the finance total instead of the cash price" />
      </div>
      <p v-if="error" class="text-sm text-rose-600">{{ error }}</p>
    </form>
    <template #actions>
      <button class="btn-secondary" type="button" @click="emit('close')">Cancel</button>
      <button class="btn-danger" type="submit" form="reject-form" :disabled="!ready">Reject quote</button>
    </template>
  </Modal>
</template>
