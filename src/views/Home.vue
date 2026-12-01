<script setup lang="ts">
// The dashboard: admins get the full analytics, workers a view of their own quotes.
import { defineAsyncComponent } from 'vue'
import { isAdmin } from '../auth'

const Overview = defineAsyncComponent(() => import('./Overview.vue'))
const WorkerHome = defineAsyncComponent(() => import('./WorkerHome.vue'))
</script>

<template>
  <Overview v-if="isAdmin()" />
  <WorkerHome v-else />
</template>
