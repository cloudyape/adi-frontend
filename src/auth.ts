// Sign-in and roles, the same way as the Autonomy dashboard: MSAL (Azure AD B2C) signs the user in by redirect,
// every API call carries the access token, and the role (worker / admin) comes from a claim in it. The backend
// checks the token and decides the role; the dashboard asks it with /api/me.
//
// VITE_AUTH_MODE=local (default): no sign-in; the backend's ADI_AUTH_LOCAL_ROLE says whether you are admin or worker.
import {
  type AccountInfo, type Configuration, InteractionRequiredAuthError, PublicClientApplication, type RedirectRequest,
} from '@azure/msal-browser'
import { reactive } from 'vue'

export type Role = 'admin' | 'worker'
export interface Me { id: string; email: string | null; name: string | null; role: Role; auth_mode: string }

const env = import.meta.env
export const authMode: 'local' | 'b2c' = env.VITE_AUTH_MODE === 'b2c' ? 'b2c' : 'local'
const split = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean)

const loginRequest: RedirectRequest = { scopes: split(env.VITE_MSAL_AZURE_AD_B2C_APP_SCOPE_URI) }

const msalConfig: Configuration = {
  auth: {
    clientId: env.VITE_MSAL_CLIENT_ID ?? '',
    authority: env.VITE_MSAL_AUTHORITY,
    knownAuthorities: split(env.VITE_MSAL_KNOW_AUTHORITIES),
    redirectUri: env.VITE_MSAL_REDIRECT_URI || window.location.origin,
    postLogoutRedirectUri: env.VITE_MSAL_REDIRECT_URI || window.location.origin,
  },
  cache: { cacheLocation: 'sessionStorage' },
}

const msal = authMode === 'b2c' ? new PublicClientApplication(msalConfig) : null

export const auth = reactive({
  ready: false,
  error: '' as string,
  me: null as Me | null,
})

/** Headers for an API call: the access token (none in local mode). */
export async function authHeaders(): Promise<Record<string, string>> {
  if (!msal) return {}
  const account = msal.getActiveAccount() ?? msal.getAllAccounts()[0]
  if (!account) {
    await msal.loginRedirect(loginRequest)
    return {}
  }
  try {
    // MSAL renews the token from its refresh token when it is close to expiry
    const r = await msal.acquireTokenSilent({ ...loginRequest, account })
    return { Authorization: `Bearer ${r.accessToken}` }
  } catch (e) {
    if (e instanceof InteractionRequiredAuthError) await msal.acquireTokenRedirect({ ...loginRequest, account })
    throw e
  }
}

async function loadMe(): Promise<void> {
  const res = await fetch('/api/me', { headers: await authHeaders() })
  if (!res.ok) {
    let detail = res.statusText
    try { detail = (await res.json()).detail ?? detail } catch { /* not json */ }
    throw new Error(detail)
  }
  auth.me = await res.json()
}

/** Run once before the app mounts: finish a sign-in redirect (or start one), then learn the user's role. */
export async function initAuth(): Promise<void> {
  try {
    if (msal) {
      await msal.initialize()
      const result = await msal.handleRedirectPromise()
      const account: AccountInfo | undefined = result?.account ?? msal.getAllAccounts()[0]
      if (!account) {
        await msal.loginRedirect(loginRequest)
        return // the page leaves for the sign-in page
      }
      msal.setActiveAccount(account)
    }
    await loadMe()
  } catch (e) {
    auth.error = e instanceof Error ? e.message : String(e)
  } finally {
    auth.ready = true
  }
}

export function signOut(): void {
  if (msal) void msal.logoutRedirect({ account: msal.getActiveAccount() ?? undefined })
}

export const isAdmin = () => auth.me?.role === 'admin'
export const isWorker = () => auth.me?.role === 'worker'

/** Fetch an API file with the sign-in headers (an <iframe> or link can't send them). */
export async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url, { headers: await authHeaders() })
  if (!res.ok) throw new Error(res.statusText)
  return res.blob()
}

/** Download an API file (Excel exports) with the sign-in headers. */
export async function download(url: string, filename: string): Promise<void> {
  const blob = await fetchBlob(url)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
