<script setup lang="ts">
// The dashboard: admins get the full analytics, dealers a view of their own quotes.
import { defineAsyncComponent } from 'vue'
import { isAdmin } from '../auth'

const Overview = defineAsyncComponent(() => import('./Overview.vue'))
const DealerHome = defineAsyncComponent(() => import('./DealerHome.vue'))
</script>

<template>
  <Overview v-if="isAdmin()" />
  <DealerHome v-else />
</template>
