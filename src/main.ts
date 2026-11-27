import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import { auth, initAuth, type Role } from './auth'
import './style.css'
import './theme'

const BOTH: Role[] = ['admin', 'dealer']
const ADMIN: Role[] = ['admin']

// meta.roles: who may open the page. Dealers get the dashboard and their own quotes; everything else is admin.
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: () => import('./views/Home.vue'), meta: { roles: BOTH } },
    { path: '/documents', component: () => import('./views/Documents.vue'), meta: { roles: BOTH } },
    { path: '/documents/:id', component: () => import('./views/DocumentDetail.vue'), props: true, meta: { roles: BOTH } },
    { path: '/review', component: () => import('./views/ReviewQueue.vue'), meta: { roles: ADMIN } },
    { path: '/rejected', component: () => import('./views/RejectedQuotes.vue'), meta: { roles: ADMIN } },
    { path: '/settings', component: () => import('./views/Settings.vue'), meta: { roles: ADMIN } },
    { path: '/records', component: () => import('./views/Records.vue'), meta: { roles: ADMIN } },
    { path: '/price-files', component: () => import('./views/PriceFiles.vue'), meta: { roles: ADMIN } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach((to) => {
  const role = auth.me?.role
  const allowed = to.meta.roles as Role[] | undefined
  if (!role) return true // App.vue shows the sign-in error
  if (allowed && !allowed.includes(role)) return '/'
  return true
})

initAuth().then(() => createApp(App).use(router).mount('#app'))
