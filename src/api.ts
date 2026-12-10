import { authHeaders } from './auth'
export type Status = 'received' | 'ignored' | 'processing' | 'extracted' | 'needs_review' | 'approved' | 'rejected' | 'failed' | 'duplicate' | 'split'
  | 'under_review' | 'corrections_requested'
export type Complexity = 'easy' | 'medium' | 'difficult'

export interface Party { name: string | null; address?: string | null; email?: string | null; phone?: string | null; website?: string | null; state?: string | null }
export interface OptionItem { name: string; price: number | null; stock_number?: string | null; serial_number?: string | null }
export interface LineItem {
  description: string | null; quantity: number | null; unit: string | null
  unit_price: number | null; discount: number | null; tax_rate: number | null; amount: number | null
  series: string | null; model: string | null; stock_number?: string | null; serial_number?: string | null; options: OptionItem[]; base_price: number | null; msrp?: number | null
  margin_amount: number | null; margin_percent: number | null
  custom_fields?: Record<string, unknown>
}
export interface PriceFile { id: number; filename: string; uploaded_at: string; uploaded_by: string | null; active: boolean; row_count: number; warnings: string[] }
export interface PriceEntry { model_number: string; description: string | null; dealer_cost: number | null; msrp: number | null }
export interface Extracted {
  document_type: string; document_number: string | null; document_date: string | null; due_date: string | null
  valid_until: string | null; po_number: string | null; currency: string | null; vendor: Party; buyer: Party
  line_items: LineItem[]; subtotal: number | null; discount_total: number | null
  tax_total: number | null; shipping: number | null; round_off: number | null
  total: number | null; payment_terms: string | null; notes: string | null
  margin_amount: number | null; margin_percent: number | null; margin_source?: string | null
  other_charges?: number | null; trade_in?: number | null; down_payment?: number | null
  has_options_section?: boolean
  offers?: Offer[]
  custom_fields?: Record<string, unknown>
}
export interface Offer {
  kind: 'rebate' | 'cash_discount' | 'finance_rate' | 'payment_plan' | 'promo' | 'other'
  description: string | null; percent?: number | null; amount?: number | null; term_months?: number | null; monthly_payment?: number | null
}
export interface Issue { field: string; code: string; message: string; severity: 'critical' | 'error' | 'warning' }
export interface Attempt {
  id: number; engine: string; tier: number; model: string | null; duration_ms: number; cost_usd: number
  input_tokens: number; output_tokens: number; success: boolean; accepted: boolean; skipped: boolean; confidence: number | null
  validation: { score: number; passed: boolean; checks_run: number; issues: Issue[] } | null
  error: string | null; result: Extracted | null
}
export interface DocSummary {
  id: number; filename: string; mime_type: string; source: string; status: Status; doc_type: string | null
  complexity: Complexity | null; complexity_score: number | null; final_engine: string | null; confidence: number | null
  total_cost_usd: number; error: string | null; created_at: string; updated_at: string
  email_subject: string | null; email_sender: string | null; vendor_name: string | null
  document_number: string | null; document_date: string | null; total: number | null; down_payment?: number | null; currency: string | null
  parent_id: number | null; page_start: number | null; page_end: number | null
  stage: string | null; progress: number | null
  packet_progress: { total: number; done: number } | null
  settings_version: number | null
  owner_email?: string | null; owner_name?: string | null; owner_role?: string | null
}
export const isBusy = (d: Pick<DocSummary, 'status' | 'packet_progress'>) =>
  d.status === 'received' || d.status === 'processing' || (d.status === 'split' && !!d.packet_progress && d.packet_progress.done < d.packet_progress.total)
export interface DocDetail extends DocSummary {
  identification_confidence: number | null; complexity_reasons: string[] | null; features: Record<string, unknown> | null
  size_bytes: number
  email: { subject: string; sender: string; received_at: string; body_preview: string } | null
  record: { id: number; data: Extracted; verified: boolean; verified_by: string | null; verified_at: string | null } | null
  attempts: Attempt[]
  reviews: { action: string; reviewer: string | null; comment: string | null; reason: string | null; changes: Record<string, unknown> | null; created_at: string }[]
  previous_settings_version: number | null
  previous_status: Status | null
  changes_since_reprocess: FieldChange[]
  parent: { id: number; filename: string } | null
  children: DocSummary[]
  packet: { quotes: number; by_status: Record<string, number> } | null
  client?: ClientView | null
}
export interface ClientView {
  groups: { group: string; fields: { label: string; value: unknown }[] }[]
  quality: Record<string, 'Confirmed' | 'Probable' | 'Unresolved' | 'Conflict'>
  issues: { field: string; code: string; message: string; severity: 'critical' | 'error' | 'warning' }[]
  discounts: Record<string, unknown>[]
  fees: Record<string, unknown>[]
  units: Record<string, unknown>[]
}
export interface FieldChange { field: string; label: string; before: unknown; after: unknown }
export interface RejectedRow {
  id: number; filename: string; parent_filename: string | null; page_start: number | null; page_end: number | null
  dealer: string | null; customer: string | null; document_number: string | null; document_date: string | null
  total: number | null; currency: string | null; models: string | null; reason: string; note: string | null
  rejected_by: string | null; rejected_at: string | null; settings_version: number | null; final_engine: string | null; error: string | null
}
export interface ReprocessResult {
  count: number; skipped: { id: number; reason: string }[]; settings_version: number | null; estimated_cost_usd: number; queued?: number[]
}
export interface CustomFieldDef {
  key: string; label: string; type: 'text' | 'number' | 'date' | 'yesno'; level: 'quote' | 'line'
  required: boolean; labels: string[]; ai_rule: string
}
export interface SettingsData {
  format?: number
  texts: Record<string, string>; patterns: Record<string, string[]>; mappings: Record<string, Record<string, string>>
  field_rules: Record<string, { ai_rule: string; labels: string[] }>; columns: Record<string, string[]>
  custom_fields: CustomFieldDef[]
  thresholds: Record<string, number>; rejection_reasons: string[]
  validations?: Validations
}
export type Severity = 'critical' | 'error' | 'warning' | 'auto'
export interface FormulaCheck { key?: string; label: string; formula: string; severity: Severity; help?: string; enabled: boolean }
export interface Validations { checks: Record<string, { enabled: boolean; severity: Severity }>; formulas: FormulaCheck[] }
export interface FieldInfo { key: string; label: string; group: string; help: string; patterns: string[]; columns: string[]; ai: string }
export interface SettingsVersionInfo {
  version: number; note: string | null; created_by: string | null; created_at: string; based_on: number | null
  active: boolean; activated_at: string | null; status: 'active' | 'previously used' | 'draft'; data?: SettingsData
}
export interface SettingsField { key: string; label: string; help: string; type?: string; prefix?: string; suffix?: string }
export interface SettingsOverview {
  active: SettingsVersionInfo & { data: SettingsData }; versions: SettingsVersionInfo[]
  schema: {
    texts: SettingsField[]; patterns: SettingsField[]; mappings: SettingsField[]; thresholds: SettingsField[]
    fields: FieldInfo[]; columns: string[]; custom_types: string[]
    checks: { key: string; label: string; group: string; help: string; severities: Severity[] }[]; severities: Severity[]
    variables: { key: string; label: string }[]
  }
  defaults: SettingsData
}
export interface SettingsChange {
  group: string; key: string; label: string; kind: 'text' | 'list' | 'value'
  before?: unknown; after?: unknown; added?: string[]; removed?: string[]
}
export interface TrialResult {
  document_id: number; name: string; status_before: Status; rejection_reason: string | null; passed: boolean
  score: number | null; issues: string[]; changes: FieldChange[]; cost_usd: number; error: string | null
}
export interface SettingsTrial {
  id: number; version: number; status: 'queued' | 'running' | 'done' | 'failed'; created_by: string | null; created_at: string
  finished_at: string | null; error: string | null; total: number; done: number; passed: number; failed: number; errors: number
  cost_usd: number; results: TrialResult[]
}

export interface Stats {
  documents_total: number; by_status: Record<string, number>; by_complexity: Record<string, number>
  by_doc_type: Record<string, number>; by_final_engine: Record<string, number>
  engines: { engine: string; tier: number; runs: number; cost_usd: number; accepted: number }[]
  total_cost_usd: number; avg_cost_per_document_usd: number; cost_by_complexity: Record<string, number>
  straight_through_rate: number | null
}
export interface Analytics {
  kpis: {
    quotes: number; quoted_value: number; avg_quote_value: number | null; avg_margin_percent: number | null
    straight_through_rate: number | null; median_processing_seconds: number | null; spend_usd: number
    cost_per_quote_usd: number | null; dealers: number
  }
  pipeline: { key: 'auto' | 'approved' | 'review' | 'failed' | 'duplicate'; label: string; count: number }[]
  monthly: { month: string; quotes: number; value: number }[]
  dealers: { dealer: string; quotes: number; value: number; avg_margin_percent: number | null }[]
  series: { series: string; quotes: number; value: number }[]
  margin_bins: { bin: string; count: number }[]
  throughput: { day: string; documents: number; cost: number }[]
}
export interface Config {
  engines: Record<string, boolean>; graph_configured: boolean; inbox_configured?: boolean; inbox_poll_seconds?: number | null
  azure: { read_enabled: boolean; highres_fallback: boolean; cost_per_page: { read: number; invoice: number; highres_addon: number } }
  graph_poll_enabled: boolean; accept_confidence: number; max_cost_per_document_usd: number
}

const qs = (params: Record<string, string>) => new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = { ...(init?.headers as Record<string, string> | undefined), ...(await authHeaders()) }
  const res = await fetch(`/api${path}`, { ...init, headers })
  if (!res.ok) {
    let detail = res.statusText
    try { detail = (await res.json()).detail ?? detail } catch { /* not json */ }
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }
  return res.json() as Promise<T>
}
const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const api = {
  stats: () => req<Stats>('/stats'),
  analytics: (months = 12) => req<Analytics>(`/analytics?months=${months}`),
  config: () => req<Config>('/config'),
  documents: (params: Record<string, string | number | undefined> = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))
    return req<{ total: number; items: DocSummary[] }>(`/documents?${q}`)
  },
  reviewQueue: () => req<{ total: number; items: DocSummary[] }>('/review-queue'),
  document: (id: number | string) => req<DocDetail>(`/documents/${id}`),
  fileUrl: (id: number | string) => `/api/documents/${id}/file`,
  upload: (files: FileList | File[]) => {
    const fd = new FormData()
    Array.from(files).forEach((f) => fd.append('files', f))
    return req<{ documents: { id: number | null; filename: string; duplicate: boolean }[] }>('/documents/upload', { method: 'POST', body: fd })
  },
  reprocess: (id: number, force = false) => req<{ queued: number; settings_version: number | null }>(`/documents/${id}/reprocess${force ? '?force=true' : ''}`, { method: 'POST' }),
  reprocessMany: (body: { document_ids?: number[]; status?: string; reason?: string; dry_run?: boolean }) =>
    req<ReprocessResult>('/reprocess', json(body)),
  deleteDocument: (id: number) => req<{ deleted: number[] }>(`/documents/${id}`, { method: 'DELETE' }),
  review: (id: number, body: { action: 'approve' | 'reject' | 'correct' | 'request_changes' | 'submit'; reviewer?: string; comment?: string; reason?: string; data?: Extracted }) =>
    req<DocDetail>(`/documents/${id}/review`, json(body)),
  rejected: (params: Record<string, string> = {}) =>
    req<{ total: number; items: RejectedRow[]; reasons: { reason: string; count: number }[] }>(`/rejected?${qs(params)}`),
  rejectedXlsxUrl: (params: Record<string, string> = {}) => `/api/rejected.xlsx?${qs(params)}`,
  settings: () => req<SettingsOverview>('/settings'),
  settingsVersion: (v: number) => req<SettingsVersionInfo & { data: SettingsData }>(`/settings/versions/${v}`),
  saveSettings: (body: { data: SettingsData; note?: string; created_by?: string; based_on?: number; activate?: boolean }) =>
    req<SettingsVersionInfo & { data: SettingsData }>('/settings/versions', json(body)),
  activateSettings: (v: number, by?: string) => req<SettingsVersionInfo & { data: SettingsData }>(`/settings/versions/${v}/activate`, json({ by })),
  resetSettings: (by?: string) => req<SettingsVersionInfo & { data: SettingsData }>('/settings/reset', json({ by })),
  compareSettings: (a: number, b: number) => req<{ a: number; b: number; changes: SettingsChange[] }>(`/settings/compare?a=${a}&b=${b}`),
  startTrial: (v: number, body: { reason?: string; limit?: number; document_ids?: number[]; created_by?: string }) =>
    req<SettingsTrial>(`/settings/versions/${v}/tests`, json(body)),
  trial: (id: number) => req<SettingsTrial>(`/settings/tests/${id}`),
  trials: (v: number) => req<{ items: SettingsTrial[] }>(`/settings/versions/${v}/tests`),
  records: (params: Record<string, string> = {}) => req<{ items: (Extracted & { id: number; document_id: number; verified: boolean })[] }>(`/records?${new URLSearchParams(params)}`),
  priceFiles: () => req<{ items: PriceFile[] }>('/price-files'),
  priceEntries: (id: number, q = '') => req<{ items: PriceEntry[] }>(`/price-files/${id}/entries?q=${encodeURIComponent(q)}`),
  uploadPriceFile: (file: File, uploadedBy?: string) => {
    const fd = new FormData()
    fd.append('file', file)
    const qs = uploadedBy ? `?uploaded_by=${encodeURIComponent(uploadedBy)}` : ''
    return req<PriceFile & { records_recalculated: number }>(`/price-files${qs}`, { method: 'POST', body: fd })
  },
  setPriceFileActive: (id: number, active: boolean) =>
    req<PriceFile & { records_recalculated: number }>(`/price-files/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active }) }),
  ingestNow: () => req<{ messages: number; documents: number; skipped_existing: number; files: number; duplicates: number;
    waiting: number; unsupported: number; sources: string[]; in_progress?: number; graph_error?: string }>('/ingest/run', { method: 'POST' }),
}

export const money = (v: number | null | undefined, currency?: string | null) =>
  v == null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 2 }).format(v)
export const usd = (v: number | null | undefined) =>
  v == null ? '—' : v === 0 ? '$0' : v < 0.01 ? `$${v.toFixed(5)}` : `$${v.toFixed(3)}`
export const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 100)}%`)
export const when = (s: string) => new Date(s).toLocaleString()
export const compactUsd = (v: number | null | undefined) =>
  v == null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: v >= 1e6 ? 2 : 1 }).format(v)
export const fullUsd = (v: number | null | undefined) =>
  v == null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v)
export const duration = (s: number | null | undefined) =>
  s == null ? '—' : s < 90 ? `${Math.round(s)}s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`
