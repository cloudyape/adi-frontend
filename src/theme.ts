import { computed, ref, watch } from 'vue'

// Light / dark / follow-the-system, remembered per browser.
export type ThemeChoice = 'light' | 'dark' | 'system'

const KEY = 'adi.theme'
const read = (): ThemeChoice => {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

const media = window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(media.matches)
media.addEventListener('change', (e) => (systemDark.value = e.matches))

export const themeChoice = ref<ThemeChoice>(read())
export const isDark = computed(() => themeChoice.value === 'dark' || (themeChoice.value === 'system' && systemDark.value))

function apply(dark: boolean) {
  const root = document.documentElement
  root.classList.add('theme-switching') // no colour transitions while the whole page swaps
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')))
}
apply(isDark.value)
watch(isDark, apply)
watch(themeChoice, (v) => {
  try {
    if (v === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, v)
  } catch { /* storage unavailable */ }
})

// Chart palette (validated categorical order, light and dark steps), status colours, and chart ink.
const LIGHT = {
  series: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
  seq: ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'],
  status: { good: '#0ca30c', warning: '#fab219', serious: '#ec835a', critical: '#d03b3b', neutral: '#a3a29b' },
  surface: '#ffffff', text: '#0b0b0b', textSecondary: '#52514e', muted: '#8a8984', grid: '#ecebe7', axis: '#d6d5cf',
  tooltipBg: '#ffffff', tooltipBorder: '#e4e3de',
}
const DARK = {
  series: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767'],
  seq: ['#104281', '#184f95', '#1c5cab', '#256abf', '#3987e5', '#6da7ec', '#9ec5f4'],
  status: { good: '#0ca30c', warning: '#fab219', serious: '#ec835a', critical: '#d03b3b', neutral: '#6b7a93' },
  surface: '#0f1522', text: '#f0efec', textSecondary: '#c3c2b7', muted: '#8f96a3', grid: '#1c2536', axis: '#2d3a52',
  tooltipBg: '#141b2b', tooltipBorder: '#26324a',
}
export type ChartPalette = typeof LIGHT
export const palette = computed<ChartPalette>(() => (isDark.value ? DARK : LIGHT))
