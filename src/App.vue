<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from './api'
import Icon from './components/Icon.vue'
import ThemeToggle from './components/ThemeToggle.vue'

const nav = [
  { to: '/', label: 'Dashboard', icon: 'dashboard' },
  { to: '/documents', label: 'Documents', icon: 'documents' },
  { to: '/review', label: 'Review queue', icon: 'review' },
  { to: '/records', label: 'Financial records', icon: 'records' },
  { to: '/price-files', label: 'Price files', icon: 'price' },
] as const
const route = useRoute()
const isActive = (to: string) => (to === '/' ? route.path === '/' : route.path.startsWith(to))
const current = computed(() => nav.find((n) => isActive(n.to))?.label ?? '')

const reviewCount = ref(0)
const workerOk = ref<boolean | null>(null)
const refreshCount = () => api.reviewQueue().then((r) => (reviewCount.value = r.total)).catch(() => {})
const ping = () => fetch('/api/health').then((r) => (workerOk.value = r.ok)).catch(() => (workerOk.value = false))
let timer: number | undefined
onMounted(() => { refreshCount(); ping(); timer = window.setInterval(() => { refreshCount(); ping() }, 15000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div class="app-backdrop min-h-screen lg:flex">
    <!-- Sidebar -->
    <aside class="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
      <div class="flex items-center justify-between gap-3 px-4 py-3 lg:px-5 lg:py-5">
        <RouterLink to="/" class="flex items-center gap-2.5">
          <span class="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-sky-500 text-on-accent shadow-lg shadow-indigo-600/30">
            <Icon name="layers" :size="18" />
          </span>
          <span class="leading-tight">
            <span class="block text-[15px] font-semibold tracking-tight">Dealer Quotes</span>
            <span class="block text-[11px] text-slate-500">Document intelligence</span>
          </span>
        </RouterLink>
        <div class="lg:hidden"><ThemeToggle /></div>
      </div>

      <nav class="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:px-3" aria-label="Main">
        <div class="eyebrow hidden px-3 pt-1 pb-2 lg:block">Workspace</div>
        <RouterLink v-for="n in nav" :key="n.to" :to="n.to"
          class="group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          :class="isActive(n.to) ? '!bg-indigo-50 !text-indigo-700' : ''" :aria-current="isActive(n.to) ? 'page' : undefined">
          <span v-if="isActive(n.to)" class="absolute top-2 bottom-2 -left-3 hidden w-1 rounded-r-full bg-indigo-500 lg:block" />
          <Icon :name="n.icon" />
          <span class="flex-1">{{ n.label }}</span>
          <span v-if="n.to === '/review' && reviewCount"
            class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-800">{{ reviewCount }}</span>
        </RouterLink>
      </nav>

      <div class="absolute inset-x-0 bottom-0 hidden space-y-3 border-t border-slate-200/70 p-4 lg:block">
        <div class="flex items-center gap-2 text-xs text-slate-500">
          <span class="relative flex h-2 w-2">
            <span v-if="workerOk" class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span class="relative inline-flex h-2 w-2 rounded-full" :class="workerOk ? 'bg-emerald-500' : workerOk === false ? 'bg-rose-500' : 'bg-slate-400'" />
          </span>
          {{ workerOk ? 'All systems running' : workerOk === false ? 'Backend unreachable' : 'Checking…' }}
        </div>
        <div class="flex items-center justify-between">
          <span class="text-xs text-slate-500">Theme</span>
          <ThemeToggle />
        </div>
      </div>
    </aside>

    <!-- Main -->
    <main class="min-w-0 flex-1">
      <div class="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <div class="mb-1 hidden text-xs text-slate-400 lg:block">Workspace <span class="mx-1">/</span> <span class="text-slate-600">{{ current }}</span></div>
        <RouterView v-slot="{ Component }">
          <Transition name="page" mode="out-in">
            <component :is="Component" :key="route.path" @changed="refreshCount" />
          </Transition>
        </RouterView>
      </div>
    </main>
  </div>
</template>
