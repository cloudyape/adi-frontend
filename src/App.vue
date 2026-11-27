<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from './api'
import { auth, authMode, isAdmin, signOut, switchDevRole } from './auth'
import Icon from './components/Icon.vue'
import ThemeToggle from './components/ThemeToggle.vue'

const ALL_NAV = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', dealer: true },
  { to: '/documents', label: 'Documents', icon: 'documents', dealer: true },
  { to: '/review', label: 'Review queue', icon: 'review', dealer: false },
  { to: '/rejected', label: 'Rejected quotes', icon: 'ban', dealer: false },
  { to: '/records', label: 'Financial records', icon: 'records', dealer: false },
  { to: '/price-files', label: 'Price files', icon: 'price', dealer: false },
  { to: '/settings', label: 'Settings', icon: 'settings', dealer: false },
] as const
// Dealers see their dashboard and their own quotes; admins everything
const nav = computed(() => ALL_NAV.filter((n) => isAdmin() || n.dealer).map((n) => (
  !isAdmin() && n.to === '/documents' ? { ...n, label: 'My quotes' } : n)))
const who = computed(() => auth.me?.name || auth.me?.email || '')
const route = useRoute()
const isActive = (to: string) => (to === '/' ? route.path === '/' : route.path.startsWith(to))
const current = computed(() => nav.value.find((n) => isActive(n.to))?.label ?? '')

const reviewCount = ref(0)
const workerOk = ref<boolean | null>(null)
const refreshCount = () => !isAdmin() ? Promise.resolve() : api.reviewQueue().then((r) => (reviewCount.value = r.total)).catch(() => {})
const ping = () => fetch('/api/health').then((r) => (workerOk.value = r.ok)).catch(() => (workerOk.value = false))
let timer: number | undefined
onMounted(() => { refreshCount(); ping(); timer = window.setInterval(() => { refreshCount(); ping() }, 15000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div v-if="!auth.me" class="app-backdrop flex min-h-screen items-center justify-center p-6">
    <div class="card max-w-md p-6 text-center">
      <h1 class="text-lg font-semibold text-slate-900">{{ auth.error ? 'Could not sign you in' : 'Signing in…' }}</h1>
      <p v-if="auth.error" class="mt-2 text-sm text-slate-600">{{ auth.error }}</p>
      <button v-if="auth.error && authMode === 'b2c'" class="btn-secondary mt-4" @click="signOut">Sign in with another account</button>
    </div>
  </div>
  <div v-else class="app-backdrop min-h-screen lg:flex">
    <!-- Sidebar -->
    <aside class="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
      <div class="flex items-center justify-between gap-3 px-4 py-3 lg:px-5 lg:py-5">
        <RouterLink to="/" class="flex flex-col gap-1.5" aria-label="Kubota Dealer Quotes, home">
          <img src="/kubota-logo.png" alt="Kubota" class="h-6 w-auto self-start" width="111" height="24" />
          <span class="text-[11px] font-medium tracking-wide text-slate-500">Dealer Quotes · Document intelligence</span>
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
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="truncate text-sm font-medium text-slate-800" :title="who">{{ who }}</div>
              <div class="text-xs text-slate-500">{{ auth.me?.role === 'admin' ? 'Admin' : 'Dealer' }}</div>
            </div>
            <button v-if="authMode === 'b2c'" class="text-xs font-medium text-indigo-600 hover:underline" @click="signOut">Sign out</button>
          </div>
          <div v-if="authMode === 'local'" class="flex rounded-lg bg-slate-100 p-0.5 text-xs" role="group" aria-label="Act as (local mode)">
            <button v-for="r in (['admin', 'dealer'] as const)" :key="r" class="flex-1 rounded-md px-2 py-1 font-medium capitalize"
              :class="auth.me?.role === r ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'" :aria-pressed="auth.me?.role === r"
              @click="auth.me?.role !== r && switchDevRole(r)">{{ r }}</button>
          </div>
        </div>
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
