import {
  EnvelopeResponse,
  RecordListItem,
  RecordDetailItem,
  EntitySimple,
  EntityDetailItem,
  EntitySummaryResponse,
  DailyCount,
  TrendsResponse,
  EntityFrequencyItem,
  GeoDistributionItem,
  ProcessingStatsResponse,
  DuplicateItemResponse,
  IngestionRunItem,
  HealthResponse,
  SynthesisResponse,
  UserProfile,
  LoginPayload,
  RegisterPayload,
  SessionItem,
  SavedRecordItem,
  WatchedEntityItem,
  SavedViewItem,
  SavedBriefItem,
  WorkspaceSummaryResponse,
} from "./types";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail || `Request failed with status ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function parseErrorDetail(status: number, errorText: string, fallback: string): string {
  if (!errorText) return fallback || `Request failed (${status})`;
  try {
    const parsed = JSON.parse(errorText);
    if (typeof parsed?.detail === "string") return parsed.detail;
    if (Array.isArray(parsed?.detail) && parsed.detail.length > 0) {
      const first = parsed.detail[0];
      if (typeof first?.msg === "string") return first.msg;
    }
    if (typeof parsed?.message === "string") return parsed.message;
  } catch {
    // Plain text error body
  }
  return errorText || fallback || `Request failed (${status})`;
}

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
}

const memoryCache = new Map<string, CacheEntry<any>>();

export function getCached<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > entry.ttl) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T, ttlMs: number = 60000): void {
  if (memoryCache.size > 150) {
    const keys = Array.from(memoryCache.keys());
    if (keys.length > 0) {
      memoryCache.delete(keys[0]);
    }
  }
  memoryCache.set(key, { data, timestamp: Date.now(), ttl: ttlMs });
}

function clearCache(pattern?: string): void {
  if (!pattern) {
    memoryCache.clear();
    return;
  }
  memoryCache.forEach((_, key) => {
    if (key.includes(pattern)) {
      memoryCache.delete(key);
    }
  });
}

export function getApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
  }
  if (process.env.NEXT_PUBLIC_API_BASE_URL) {
    return process.env.NEXT_PUBLIC_API_BASE_URL.replace(/\/$/, "");
  }
  if (process.env.INTERNAL_API_URL || process.env.API_URL) {
    return (process.env.INTERNAL_API_URL || process.env.API_URL)!.replace(/\/$/, "");
  }
  return "https://krio-lexgov-api.onrender.com";
}

function getApiBase(): string {
  if (typeof window !== "undefined") {
    return "";
  }
  return getApiBaseUrl();
}

const inflightRequests = new Map<string, Promise<any>>();

async function fetchJson<T>(
  endpoint: string,
  options?: RequestInit,
  ttlMs: number = 45000,
  bypassCache: boolean = false
): Promise<T> {
  const base = getApiBase();
  const url = endpoint.startsWith("http") ? endpoint : `${base}${endpoint}`;
  const isGet = !options || !options.method || options.method.toUpperCase() === "GET";

  if (isGet && !bypassCache) {
    const cached = getCached<T>(url);
    if (cached) return cached;

    // In-flight request deduplication
    if (inflightRequests.has(url)) {
      return inflightRequests.get(url) as Promise<T>;
    }
  }

  const fetchPromise = (async () => {
    try {
      const res = await fetch(url, {
        ...options,
        credentials: options?.credentials ?? "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...(options?.headers || {}),
        },
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new ApiError(res.status, parseErrorDetail(res.status, errorText, res.statusText));
      }

      const data: T = await res.json();
      if (isGet && !bypassCache) {
        setCached(url, data, ttlMs);
      }
      return data;
    } catch (err: any) {
      if (!(err instanceof ApiError && err.status === 401)) {
        console.error(`Fetch failed for ${url}:`, err);
      }
      throw err;
    } finally {
      if (isGet && !bypassCache) {
        inflightRequests.delete(url);
      }
    }
  })();

  if (isGet && !bypassCache) {
    inflightRequests.set(url, fetchPromise);
  }

  return fetchPromise;
}

function prefetchEndpoint(endpoint: string, ttlMs: number = 60000) {
  if (typeof window === "undefined") return;
  const base = getApiBase();
  const url = endpoint.startsWith("http") ? endpoint : `${base}${endpoint}`;
  if (getCached(url)) return;
  fetchJson(endpoint, undefined, ttlMs).catch(() => {});
}

export function prefetchTab(tabHref: string) {
  if (typeof window === "undefined") return;
  if (tabHref.includes("/explorer")) {
    prefetchEndpoint("/api/records?page=1&page_size=10");
    prefetchEndpoint("/api/records?page=1&page_size=20");
    prefetchEndpoint("/api/analytics/trends?interval=month");
  } else if (tabHref.includes("/entities")) {
    prefetchEndpoint("/api/entities?page=1&page_size=24&sort_by=total_penalty_amount&sort_order=desc");
    prefetchEndpoint("/api/entities?page=1&page_size=20&sort_by=total_penalty_amount&sort_order=desc");
    prefetchEndpoint("/api/entities/summary");
  } else if (tabHref.includes("/analytics")) {
    prefetchEndpoint("/api/analytics/trends?interval=month");
    prefetchEndpoint("/api/analytics/records-per-day?days=90");
    prefetchEndpoint("/api/analytics/entity-frequency?top=10");
    prefetchEndpoint("/api/analytics/geo-distribution");
    prefetchEndpoint("/api/analytics/duplicates?threshold=0.6");
    prefetchEndpoint("/api/analytics/processing-stats");
  } else if (tabHref.includes("/jobs")) {
    prefetchEndpoint("/api/jobs?page_size=20");
    prefetchEndpoint("/api/jobs");
    prefetchEndpoint("/api/health");
  }
}

export async function getRecords(params?: {
  q?: string;
  state?: string;
  record_type?: string;
  status?: string;
  entity?: string;
  date_from?: string;
  date_to?: string;
  min_amount?: number;
  max_amount?: number;
  penalty_slab?: string;
  sort_by?: string;
  sort_order?: string;
  page?: number;
  page_size?: number;
}): Promise<EnvelopeResponse<RecordListItem[]>> {
  const searchParams = new URLSearchParams();
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") {
        searchParams.append(k, String(v));
      }
    });
  }
  const qs = searchParams.toString();
  return fetchJson<EnvelopeResponse<RecordListItem[]>>(`/api/records${qs ? `?${qs}` : ""}`);
}

export async function getRecordDetail(id: string): Promise<RecordDetailItem> {
  return fetchJson<RecordDetailItem>(`/api/records/${id}`);
}

export async function getEntities(params?: {
  q?: string;
  entity_type?: string;
  sort_by?: string;
  sort_order?: string;
  page?: number;
  page_size?: number;
}): Promise<EnvelopeResponse<EntitySimple[]>> {
  const searchParams = new URLSearchParams();
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") {
        searchParams.append(k, String(v));
      }
    });
  }
  const qs = searchParams.toString();
  return fetchJson<EnvelopeResponse<EntitySimple[]>>(`/api/entities${qs ? `?${qs}` : ""}`);
}

export async function getEntitySummary(): Promise<EntitySummaryResponse> {
  return fetchJson<EntitySummaryResponse>("/api/entities/summary");
}

export async function getEntityDetail(id: string): Promise<EntityDetailItem> {
  return fetchJson<EntityDetailItem>(`/api/entities/${id}`);
}

export async function getRecordsPerDay(days: number = 90): Promise<DailyCount[]> {
  return fetchJson<DailyCount[]>(`/api/analytics/records-per-day?days=${days}`);
}

export async function getTrends(interval: "week" | "month" = "month"): Promise<TrendsResponse> {
  return fetchJson<TrendsResponse>(`/api/analytics/trends?interval=${interval}`);
}

export async function getEntityFrequency(top: number = 20): Promise<EntityFrequencyItem[]> {
  return fetchJson<EntityFrequencyItem[]>(`/api/analytics/entity-frequency?top=${top}`);
}

export async function getGeoDistribution(): Promise<GeoDistributionItem[]> {
  return fetchJson<GeoDistributionItem[]>("/api/analytics/geo-distribution");
}

export async function getProcessingStats(): Promise<ProcessingStatsResponse> {
  return fetchJson<ProcessingStatsResponse>("/api/analytics/processing-stats");
}

export async function getDuplicates(threshold: number = 0.75): Promise<DuplicateItemResponse[]> {
  return fetchJson<DuplicateItemResponse[]>(`/api/analytics/duplicates?threshold=${threshold}`);
}

export async function getJobs(params?: {
  status?: string;
  page?: number;
  page_size?: number;
}): Promise<EnvelopeResponse<IngestionRunItem[]>> {
  const searchParams = new URLSearchParams();
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") {
        searchParams.append(k, String(v));
      }
    });
  }
  const qs = searchParams.toString();
  return fetchJson<EnvelopeResponse<IngestionRunItem[]>>(`/api/jobs${qs ? `?${qs}` : ""}`);
}

export async function getJobDetail(jobId: string): Promise<IngestionRunItem> {
  return fetchJson<IngestionRunItem>(`/api/jobs/${jobId}`);
}

export function getAdminApiKey(): string {
  if (typeof window !== "undefined") {
    const local = localStorage.getItem("krio_admin_api_key");
    if (local && local.trim()) return local.trim();
  }
  return (
    process.env.NEXT_PUBLIC_ADMIN_API_KEY || "krio_admin_secret_key_change_me"
  );
}

export function setAdminApiKey(key: string): void {
  if (typeof window !== "undefined") {
    if (key && key.trim()) {
      localStorage.setItem("krio_admin_api_key", key.trim());
    } else {
      localStorage.removeItem("krio_admin_api_key");
    }
  }
}

export function resetAdminApiKey(): void {
  if (typeof window !== "undefined") {
    localStorage.removeItem("krio_admin_api_key");
  }
}

export async function triggerSyncJob(options?: {
  adapter_key?: string;
  limit?: number;
  incremental?: boolean;
  adminKey?: string;
}): Promise<{ message: string; run_id: string; status: string }> {
  clearCache();
  const headers: Record<string, string> = {};
  const storedKey =
    typeof window !== "undefined" ? localStorage.getItem("krio_admin_api_key")?.trim() : "";
  const explicitKey = options?.adminKey?.trim() || storedKey;
  if (explicitKey) {
    headers["X-Admin-Key"] = explicitKey;
  }
  return fetchJson<{ message: string; run_id: string; status: string }>("/api/jobs/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({
      adapter_key: options?.adapter_key || "sebi_adjudication_orders",
      limit: options?.limit || 50,
      incremental: options?.incremental ?? true,
    }),
  });
}

export async function getHealth(): Promise<HealthResponse> {
  return fetchJson<HealthResponse>("/api/health");
}

export async function synthesizeIntelligence(params?: {
  query?: string;
  mode?: "risk_brief" | "precedent_analysis" | "entity_exposure" | "statutory_memo";
  state?: string;
  entity_id?: string;
}): Promise<SynthesisResponse> {
  return fetchJson<SynthesisResponse>("/api/ai/synthesize", {
    method: "POST",
    body: JSON.stringify({
      query: params?.query || "",
      mode: params?.mode || "risk_brief",
      state: params?.state || "",
      entity_id: params?.entity_id || "",
    }),
  });
}

// ---------------------------------------------------------------------------
// Authentication & Session APIs
// ---------------------------------------------------------------------------

export async function getCurrentUser(): Promise<UserProfile> {
  return fetchJson<UserProfile>("/api/auth/me", undefined, 0, true);
}

export async function loginWithPassword(payload: LoginPayload): Promise<UserProfile> {
  return fetchJson<UserProfile>(
    "/api/auth/login",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    0,
    true
  );
}

export async function registerAccount(payload: RegisterPayload): Promise<UserProfile> {
  return fetchJson<UserProfile>(
    "/api/auth/register",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    0,
    true
  );
}

export async function logoutSession(): Promise<{ message: string }> {
  return fetchJson<{ message: string }>(
    "/api/auth/logout",
    { method: "POST" },
    0,
    true
  );
}

export async function updateUserProfile(full_name: string): Promise<UserProfile> {
  return fetchJson<UserProfile>(
    "/api/auth/me",
    {
      method: "PATCH",
      body: JSON.stringify({ full_name }),
    },
    0,
    true
  );
}

export async function changeUserPassword(
  current_password: string,
  new_password: string
): Promise<{ message: string }> {
  return fetchJson<{ message: string }>(
    "/api/auth/change-password",
    {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    },
    0,
    true
  );
}

export async function listActiveSessions(): Promise<SessionItem[]> {
  return fetchJson<SessionItem[]>("/api/auth/sessions", undefined, 0, true);
}

export async function revokeUserSession(sessionId: string): Promise<{ message: string }> {
  return fetchJson<{ message: string }>(
    `/api/auth/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" },
    0,
    true
  );
}

export async function deleteUserAccount(password: string): Promise<{ message: string }> {
  return fetchJson<{ message: string }>(
    "/api/auth/me",
    {
      method: "DELETE",
      body: JSON.stringify({ password }),
    },
    0,
    true
  );
}

// ---------------------------------------------------------------------------
// Personal Compliance Workspace APIs
// ---------------------------------------------------------------------------

export async function getWorkspaceSummary(): Promise<WorkspaceSummaryResponse> {
  return fetchJson<WorkspaceSummaryResponse>("/api/workspace/summary", undefined, 0, true);
}

export async function listSavedRecords(matterTag?: string): Promise<SavedRecordItem[]> {
  const qs = matterTag ? `?matter_tag=${encodeURIComponent(matterTag)}` : "";
  return fetchJson<SavedRecordItem[]>(`/api/workspace/saved-records${qs}`, undefined, 0, true);
}

export async function saveRecordToWorkspace(
  recordId: string,
  payload?: { matter_tag?: string; note?: string | null }
): Promise<SavedRecordItem> {
  return fetchJson<SavedRecordItem>(
    `/api/workspace/saved-records/${encodeURIComponent(recordId)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        matter_tag: payload?.matter_tag || "Saved",
        note: payload?.note ?? null,
      }),
    },
    0,
    true
  );
}

export async function removeSavedRecord(recordId: string): Promise<{ message: string }> {
  return fetchJson<{ message: string }>(
    `/api/workspace/saved-records/${encodeURIComponent(recordId)}`,
    { method: "DELETE" },
    0,
    true
  );
}

export async function listWatchedEntities(): Promise<WatchedEntityItem[]> {
  return fetchJson<WatchedEntityItem[]>("/api/workspace/watchlist", undefined, 0, true);
}

export async function watchEntityById(entityId: string): Promise<WatchedEntityItem> {
  return fetchJson<WatchedEntityItem>(
    `/api/workspace/watchlist/${encodeURIComponent(entityId)}`,
    { method: "PUT" },
    0,
    true
  );
}

export async function markWatchedEntityRead(entityId: string): Promise<{ message: string }> {
  return fetchJson<{ message: string }>(
    `/api/workspace/watchlist/${encodeURIComponent(entityId)}/mark-read`,
    { method: "POST" },
    0,
    true
  );
}

export async function unwatchEntityById(entityId: string): Promise<{ message: string }> {
  return fetchJson<{ message: string }>(
    `/api/workspace/watchlist/${encodeURIComponent(entityId)}`,
    { method: "DELETE" },
    0,
    true
  );
}

export async function listSavedViews(): Promise<SavedViewItem[]> {
  return fetchJson<SavedViewItem[]>("/api/workspace/saved-views", undefined, 0, true);
}

export async function createSavedView(
  name: string,
  filters: Record<string, string>
): Promise<SavedViewItem> {
  return fetchJson<SavedViewItem>(
    "/api/workspace/saved-views",
    {
      method: "POST",
      body: JSON.stringify({ name, filters }),
    },
    0,
    true
  );
}

export async function deleteSavedView(viewId: string): Promise<{ message: string }> {
  return fetchJson<{ message: string }>(
    `/api/workspace/saved-views/${encodeURIComponent(viewId)}`,
    { method: "DELETE" },
    0,
    true
  );
}

export async function listSavedBriefs(): Promise<SavedBriefItem[]> {
  return fetchJson<SavedBriefItem[]>("/api/workspace/saved-briefs", undefined, 0, true);
}

export async function createSavedBrief(payload: {
  title: string;
  query: string;
  mode: string;
  snapshot: SynthesisResponse;
}): Promise<SavedBriefItem> {
  return fetchJson<SavedBriefItem>(
    "/api/workspace/saved-briefs",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    0,
    true
  );
}

export async function deleteSavedBrief(briefId: string): Promise<{ message: string }> {
  return fetchJson<{ message: string }>(
    `/api/workspace/saved-briefs/${encodeURIComponent(briefId)}`,
    { method: "DELETE" },
    0,
    true
  );
}
