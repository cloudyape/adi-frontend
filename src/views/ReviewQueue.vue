<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api, type DocSummary } from '../api'
import DocTable from '../components/DocTable.vue'
import PageHeader from '../components/PageHeader.vue'

const items = ref<DocSummary[]>([])
onMounted(async () => (items.value = (await api.reviewQueue()).items))
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="Review queue" icon="review" subtitle="Quotes the checks weren't sure about. Open one, fix what's wrong, and approve it.">
      <span class="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">{{ items.length }} waiting</span>
    </PageHeader>
    <DocTable class="rise" :items="items" show-error />
  </div>
</template>
