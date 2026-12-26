export interface PaginationMeta {
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface EnvelopeResponse<T> {
  data: T;
  meta?: PaginationMeta;
}

export interface RawDocumentSimple {
  id: string;
  source_ref: string;
  content_hash: string;
  fetched_at: string;
  http_status: number;
  mime_type: string;
}

export interface EntitySummaryResponse {
  total_entities: number;
  total_companies: number;
  total_individuals: number;
  total_intermediaries: number;
  total_penalty_exposure: number;
  top_entity?: {
    id: string;
    name: string;
    normalized_name: string;
    entity_type: string;
    total_penalty_amount: number;
    record_count: number;
  } | null;
}

export interface EntitySimple {
  id: string;
  name: string;
  normalized_name: string;
  entity_type: "company" | "individual" | "intermediary";
  record_count: number;
  total_penalty_amount: number;
  role?: string;
}

export interface RecordListItem {
  id: string;
  source_id: string;
  external_id: string;
  record_type: string;
  title: string;
  summary?: string;
  entity_names: string[];
  jurisdiction?: string;
  state?: string;
  city?: string;
  amount?: number;
  status: string;
  published_date?: string;
  source_url: string;
  ingested_at: string;
}

export interface RecordDetailItem extends RecordListItem {
  raw_metadata: Record<string, any>;
  raw_document?: RawDocumentSimple;
  entities: EntitySimple[];
}

export interface EntityDetailItem {
  id: string;
  name: string;
  normalized_name: string;
  entity_type: string;
  first_seen: string;
  last_seen: string;
  record_count: number;
  total_penalty_amount: number;
  recent_records: RecordListItem[];
}

export interface DailyCount {
  date: string;
  count: number;
  total_penalty: number;
}

export interface TrendMetric {
  label: string;
  current_value: number;
  previous_value: number;
  percentage_change: number;
  trend_direction: "up" | "down" | "flat";
}

export interface TrendsResponse {
  interval: "week" | "month";
  total_orders_trend: TrendMetric;
  total_penalties_trend: TrendMetric;
  active_entities_trend: TrendMetric;
  time_series: { date: string; orders: number; penalties: number }[];
}

export interface EntityFrequencyItem {
  id: string;
  name: string;
  entity_type: string;
  record_count: number;
  total_penalty: number;
}

export interface GeoDistributionItem {
  state: string;
  record_count: number;
  total_penalty: number;
  top_cities: string[];
}

export interface IngestionRunItem {
  id: string;
  source_id: string;
  started_at: string;
  finished_at?: string;
  status: "queued" | "running" | "success" | "partial" | "failed" | "timed_out" | "interrupted" | (string & {});
  records_seen: number;
  records_added: number;
  records_updated: number;
  records_failed: number;
  duration_seconds?: number;
  error_log?: string;
  triggered_by: string;
}

export interface ProcessingStatsResponse {
  total_runs: number;
  success_rate_percent: number;
  average_duration_seconds: number;
  total_records_ingested: number;
  last_run_at?: string;
  recent_runs: IngestionRunItem[];
}

export interface DuplicateItemResponse {
  primary_record_id: string;
  primary_title: string;
  duplicate_record_id: string;
  duplicate_title: string;
  similarity_score: number;
  reason: string;
  entity_overlap: string[];
  amount_difference?: number;
}

export interface HealthResponse {
  status: string;
  version: string;
  database: string;
  redis: string;
  total_records: number;
  total_entities: number;
  uptime_seconds: number;
}

export interface PrecedentCase {
  id: string;
  external_id: string;
  title: string;
  published_date: string;
  amount: number | null;
  jurisdiction: string | null;
  key_finding: string;
  respondents: string[];
}

export interface SynthesisResponse {
  headline: string;
  mode: string;
  executive_summary: string;
  total_penalty_exposure: number;
  order_count: number;
  entity_count: number;
  applicable_statutes: string[];
  precedents: PrecedentCase[];
  compliance_takeaways: string[];
  risk_level: "HIGH" | "MEDIUM" | "MODERATE" | "LOW";
  confidence_score: number;
  generated_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: "analyst" | "admin" | string;
  is_active: boolean;
  created_at: string;
  last_login_at?: string | null;
}

export interface LoginPayload {
  email: string;
  password: string;
  remember_me?: boolean;
}

export interface RegisterPayload {
  email: string;
  full_name: string;
  password: string;
  remember_me?: boolean;
}

export interface SessionItem {
  id: string;
  user_agent?: string | null;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface SavedRecordItem {
  id: string;
  record_id: string;
  matter_tag: string;
  note?: string | null;
  created_at: string;
  updated_at: string;
  record: RecordListItem;
}

export interface WatchedEntityItem {
  id: string;
  entity_id: string;
  name: string;
  normalized_name: string;
  entity_type: string;
  record_count: number;
  total_penalty_amount: number;
  last_seen_at: string;
  created_at: string;
  new_orders_count: number;
  recent_matches: RecordListItem[];
}

export interface SavedViewItem {
  id: string;
  name: string;
  filters: Record<string, string>;
  created_at: string;
}

export interface SavedBriefItem {
  id: string;
  title: string;
  query: string;
  mode: string;
  snapshot: SynthesisResponse;
  created_at: string;
}

export interface WorkspaceSummaryResponse {
  saved_records_count: number;
  watched_entities_count: number;
  saved_views_count: number;
  saved_briefs_count: number;
  unread_watchlist_count: number;
  saved_record_ids: string[];
  watched_entity_ids: string[];
  saved_views: SavedViewItem[];
}
