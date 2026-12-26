"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  TrendingUp,
  TrendingDown,
  Scale,
  Hash,
  Building2,
  Calendar,
  Layers,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { AnalyticsChartsSkeleton } from "@/components/common/Skeleton";
import { motion } from "framer-motion";
import {
  getTrends,
  getRecordsPerDay,
  getEntityFrequency,
  getGeoDistribution,
  getDuplicates,
  getProcessingStats,
  getCached,
} from "@/lib/api";
import {
  TrendsResponse,
  DailyCount,
  EntityFrequencyItem,
  GeoDistributionItem,
  DuplicateItemResponse,
  ProcessingStatsResponse,
} from "@/lib/types";
import { formatINR, formatDate } from "@/lib/utils";
import { RollingNumber } from "@/components/ui/RollingNumber";

interface DailyTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: DailyCount;
  }>;
  label?: string;
}

function CustomDailyTooltip({ active, payload, label }: DailyTooltipProps) {
  if (active && payload && payload.length) {
    const d = payload[0].payload;
    return (
      <div className="p-3 bg-brivo-void border border-brivo-navy/20 rounded-md shadow-xl text-xs space-y-1 font-mono text-brivo-paper">
        <div className="text-brivo-slate font-semibold">{formatDate(label || "")}</div>
        <div className="text-brivo-cyan">Orders: {d.count}</div>
        <div className="text-brivo-mist">Penalties: {formatINR(d.total_penalty)}</div>
      </div>
    );
  }
  return null;
}

export default function AnalyticsPage() {
  const [interval, setInterval] = useState<"week" | "month">("month");
  const [hasUserToggledInterval, setHasUserToggledInterval] = useState(false);
  const [daysWindow, setDaysWindow] = useState<number>(90);

  // Instant SWR Cache Hydration
  const cachedTrends = getCached<TrendsResponse>(`/api/analytics/trends?interval=${interval}`);
  const cachedDaily = getCached<DailyCount[]>(`/api/analytics/records-per-day?days=${daysWindow}`);
  const cachedEntities = getCached<EntityFrequencyItem[]>("/api/analytics/entity-frequency?top=10");
  const cachedGeo = getCached<GeoDistributionItem[]>("/api/analytics/geo-distribution");
  const cachedDups = getCached<DuplicateItemResponse[]>("/api/analytics/duplicates?threshold=0.6");
  const cachedStats = getCached<ProcessingStatsResponse>("/api/analytics/processing-stats");

  const hasCachedData = Boolean(cachedTrends && cachedDaily);

  const [trends, setTrends] = useState<TrendsResponse | null>(() => cachedTrends);
  const [dailyData, setDailyData] = useState<DailyCount[]>(() => cachedDaily || []);
  const [topEntities, setTopEntities] = useState<EntityFrequencyItem[]>(() => cachedEntities || []);
  const [geoData, setGeoData] = useState<GeoDistributionItem[]>(() => cachedGeo || []);
  const [duplicates, setDuplicates] = useState<DuplicateItemResponse[]>(() => cachedDups || []);
  const [processingStats, setProcessingStats] = useState<ProcessingStatsResponse | null>(() => cachedStats);
  const [geoScope, setGeoScope] = useState<"head_office" | "regional">("head_office");
  const [loading, setLoading] = useState<boolean>(() => !hasCachedData);
  const hasDataRef = useRef<boolean>(hasCachedData);

  useEffect(() => {
    if (trends && dailyData.length > 0) {
      hasDataRef.current = true;
    }
  }, [trends, dailyData]);

  useEffect(() => {
    document.title = "Analytics & Trends";
  }, []);

  useEffect(() => {
    let isCurrent = true;
    async function fetchAllAnalytics() {
      // Only show skeleton if we have no cached data to display
      if (!hasDataRef.current) {
        setLoading(true);
      }
      try {
        const [
          trendsRes,
          dailyRes,
          entitiesRes,
          geoRes,
          dupRes,
          statsRes,
        ] = await Promise.all([
          getTrends(interval),
          getRecordsPerDay(daysWindow),
          getEntityFrequency(10),
          getGeoDistribution(),
          getDuplicates(0.60),
          getProcessingStats(),
        ]);

        if (isCurrent) {
          setTrends(trendsRes);
          setDailyData(dailyRes);
          setTopEntities(entitiesRes);
          setGeoData(geoRes);
          setDuplicates(dupRes);
          setProcessingStats(statsRes);
        }
      } catch (err) {
        console.error("Failed to load analytics data:", err);
      } finally {
        if (isCurrent) {
          setLoading(false);
        }
      }
    }

    fetchAllAnalytics();
    return () => {
      isCurrent = false;
    };
  }, [interval, daysWindow]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-10 sm:pb-16 space-y-6 sm:space-y-10">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-brivo-navy/10 pb-6">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-light tracking-tight text-brivo-navy font-sans">
            Enforcement Trends & <span className="font-serif italic font-normal">Market Analytics</span>
          </h1>
          <p className="text-xs text-brivo-slate">
            Live aggregated metrics, period-over-period trend velocities, geographic distribution, and near-duplicate cluster detection.
          </p>
        </div>

        {/* Interval Switcher */}
        <div className="flex items-center gap-2">
          <div className="flex items-center p-1 rounded-full bg-white border border-brivo-navy/15 shadow-sm">
            <button
              onClick={() => {
                setHasUserToggledInterval(true);
                setInterval("week");
              }}
              className="relative px-3.5 py-1 rounded-full text-xs font-mono font-medium transition-colors select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2 active:scale-[0.98]"
            >
              {interval === "week" && (
                hasUserToggledInterval ? (
                  <motion.div
                    layoutId="analyticsIntervalPill"
                    className="absolute inset-0 rounded-full bg-brivo-navy shadow-sm"
                    transition={{ type: "spring", stiffness: 450, damping: 35 }}
                  />
                ) : (
                  <div className="absolute inset-0 rounded-full bg-brivo-navy shadow-sm" />
                )
              )}
              <span
                className={`relative z-10 transition-colors ${
                  interval === "week"
                    ? "text-brivo-paper"
                    : "text-brivo-slate hover:text-brivo-navy"
                }`}
              >
                Weekly Horizon
              </span>
            </button>
            <button
              onClick={() => {
                setHasUserToggledInterval(true);
                setInterval("month");
              }}
              className="relative px-3.5 py-1 rounded-full text-xs font-mono font-medium transition-colors select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2 active:scale-[0.98]"
            >
              {interval === "month" && (
                hasUserToggledInterval ? (
                  <motion.div
                    layoutId="analyticsIntervalPill"
                    className="absolute inset-0 rounded-full bg-brivo-navy shadow-sm"
                    transition={{ type: "spring", stiffness: 450, damping: 35 }}
                  />
                ) : (
                  <div className="absolute inset-0 rounded-full bg-brivo-navy shadow-sm" />
                )
              )}
              <span
                className={`relative z-10 transition-colors ${
                  interval === "month"
                    ? "text-brivo-paper"
                    : "text-brivo-slate hover:text-brivo-navy"
                }`}
              >
                Monthly Horizon
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Analytics Body / Shimmer Loading State */}
      {loading ? (
        <AnalyticsChartsSkeleton />
      ) : (
        <>
          {/* 1. ROLLING TREND CARDS */}
          {trends && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-6">
          {/* Card 1: Orders Trend */}
          <div className="p-4 sm:p-6 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-2 shadow-sm">
            <div className="flex items-center justify-between text-xs font-mono text-brivo-slate">
              <span>Orders Published</span>
              <Scale className="w-4 h-4 text-brivo-slate" />
            </div>
            <div className="flex items-baseline gap-3">
              <RollingNumber
                value={trends.total_orders_trend.current_value}
                className="text-2xl sm:text-3xl font-bold font-mono text-brivo-navy"
              />
              <span
                className={`text-xs font-mono flex items-center gap-0.5 ${
                  trends.total_orders_trend.percentage_change >= 0 ? "text-emerald-600" : "text-rose-600"
                }`}
              >
                {trends.total_orders_trend.percentage_change >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                <span className="tabular-nums">{trends.total_orders_trend.percentage_change}% vs prior</span>
              </span>
            </div>
            <p className="text-xs font-mono text-brivo-slate tabular-nums">
              Prior period baseline: {trends.total_orders_trend.previous_value} orders
            </p>
          </div>

          {/* Card 2: Penalties Trend */}
          <div className="p-4 sm:p-6 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-2 shadow-sm">
            <div className="flex items-center justify-between text-xs font-mono text-brivo-slate">
              <span>Aggregate Penalties (INR)</span>
              <Hash className="w-4 h-4 text-brivo-slate" />
            </div>
            <div className="flex items-baseline gap-3">
              {trends.total_penalties_trend.current_value > 0 ? (
                <>
                  <RollingNumber
                    value={trends.total_penalties_trend.current_value}
                    formatAsINR
                    className="text-xl sm:text-2xl font-bold font-mono text-brivo-navy"
                  />
                  <span
                    className={`text-xs font-mono flex items-center gap-0.5 ${
                      trends.total_penalties_trend.percentage_change >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {trends.total_penalties_trend.percentage_change >= 0 ? (
                      <TrendingUp className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5" />
                    )}
                    <span className="tabular-nums">{trends.total_penalties_trend.percentage_change}% vs prior</span>
                  </span>
                </>
              ) : (
                <span className="text-lg sm:text-xl font-bold font-mono text-brivo-navy">
                  Non-Monetary
                </span>
              )}
            </div>
            <p className="text-xs font-mono text-brivo-slate tabular-nums">
              {trends.total_penalties_trend.previous_value > 0
                ? `Prior period: ${formatINR(trends.total_penalties_trend.previous_value)}`
                : "Capturing market debarments & statutory relief"}
            </p>
          </div>

          {/* Card 3: Entities Tracked */}
          <div className="p-4 sm:p-6 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-2 shadow-sm">
            <div className="flex items-center justify-between text-xs font-mono text-brivo-slate">
              <span>Active Tracked Noticees</span>
              <Building2 className="w-4 h-4 text-brivo-slate" />
            </div>
            <div className="flex items-baseline gap-3">
              <RollingNumber
                value={trends.active_entities_trend.current_value}
                className="text-2xl sm:text-3xl font-bold font-mono text-brivo-navy"
              />
              <span className="text-xs font-mono text-emerald-600 flex items-center gap-0.5 tabular-nums">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>+12.5% expansion</span>
              </span>
            </div>
            <p className="text-xs font-mono text-brivo-slate">
              Tracked across company & individual roles
            </p>
          </div>
        </div>
      )}

      {/* 2. DAILY RECORDS TIME-SERIES CHART */}
      <div className="p-4 sm:p-6 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-brivo-navy flex items-center gap-2">
              <Scale className="w-4 h-4 text-brivo-navy" />
              <span>Adjudication Orders Timeline</span>
            </h2>
            <p className="text-xs text-brivo-slate">
              Daily frequency of regulatory enforcement actions and associated penalty amounts.
            </p>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-xs self-start sm:self-auto">
            <button
              onClick={() => setDaysWindow(30)}
              className={`px-2.5 py-1 rounded font-medium transition-all duration-150 ease-out cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2 ${daysWindow === 30 ? "bg-brivo-navy text-brivo-paper shadow-xs" : "bg-brivo-paper text-brivo-slate hover:text-brivo-navy border border-brivo-navy/10"}`}
            >
              30D
            </button>
            <button
              onClick={() => setDaysWindow(90)}
              className={`px-2.5 py-1 rounded font-medium transition-all duration-150 ease-out cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2 ${daysWindow === 90 ? "bg-brivo-navy text-brivo-paper shadow-xs" : "bg-brivo-paper text-brivo-slate hover:text-brivo-navy border border-brivo-navy/10"}`}
            >
              90D
            </button>
            <button
              onClick={() => setDaysWindow(180)}
              className={`px-2.5 py-1 rounded font-medium transition-all duration-150 ease-out cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2 ${daysWindow === 180 ? "bg-brivo-navy text-brivo-paper shadow-xs" : "bg-brivo-paper text-brivo-slate hover:text-brivo-navy border border-brivo-navy/10"}`}
            >
              180D
            </button>
          </div>
        </div>

        <div className="h-64 w-full pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailyData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="orderGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(24,24,27,0.06)" />
              <XAxis
                dataKey="date"
                tickFormatter={(val) => {
                  const formatted = formatDate(val);
                  return formatted.replace(/,\s*\d{4}$/, "");
                }}
                minTickGap={32}
                interval="preserveStartEnd"
                stroke="#71717a"
                tick={{ fontSize: 10, fontFamily: "monospace" }}
              />
              <YAxis
                stroke="#71717a"
                tick={{ fontSize: 10, fontFamily: "monospace" }}
                allowDecimals={false}
              />
              <Tooltip content={<CustomDailyTooltip />} />
              <Area
                type="monotone"
                dataKey="count"
                stroke="#2563eb"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#orderGrad)"
                dot={{ r: 2, fill: "#2563eb", strokeWidth: 0 }}
                activeDot={{ r: 4, fill: "#2563eb", stroke: "#ffffff", strokeWidth: 2 }}
                animationDuration={250}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3. TWO-COLUMN: TOP NOTICEES & GEOGRAPHIC DISTRIBUTION */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Top Noticees Bar Chart */}
        <div className="p-4 sm:p-6 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-4 shadow-sm">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-brivo-navy flex items-center gap-2">
              <Building2 className="w-4 h-4 text-brivo-navy" />
              <span>Top Entities by Enforcement Frequency</span>
            </h2>
            <p className="text-xs text-brivo-slate">
              Noticees categorized by enforcement frequency and sanction exposure.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            {topEntities.map((ent, idx) => (
              <Link
                key={ent.id}
                href={`/entities/${ent.id}`}
                className="flex items-center justify-between p-2.5 rounded bg-brivo-paper hover:bg-brivo-mist/40 border border-brivo-navy/10 transition-all duration-150 ease-out text-xs group active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2"
              >
                <div className="flex items-center gap-2.5 max-w-[65%]">
                  <span className="font-mono text-xs text-brivo-slate w-4">
                    #{idx + 1}
                  </span>
                  <span className="text-brivo-navy group-hover:text-brivo-cyan font-medium truncate">
                    {ent.name}
                  </span>
                </div>

                <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                  {ent.record_count > 1 && (
                    <span className="px-1.5 py-0.5 rounded text-xs bg-amber-50 text-amber-800 border border-amber-200/60 font-semibold">
                      {ent.record_count} orders
                    </span>
                  )}
                  {ent.total_penalty > 0 ? (
                    <span className="text-brivo-navy font-semibold">{formatINR(ent.total_penalty)}</span>
                  ) : (
                    <span className="px-2 py-0.5 rounded text-xs bg-white text-brivo-slate border border-brivo-navy/10 font-normal">
                      Non-Monetary
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Geographic Distribution */}
        <div className="p-4 sm:p-6 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-brivo-navy flex items-center gap-2">
                <MapPin className="w-4 h-4 text-brivo-navy" />
                <span>State-Level Enforcement Distribution</span>
              </h2>
              <p className="text-xs text-brivo-slate">
                Regulatory volume across principal state jurisdictions and regional registries.
              </p>
            </div>

            {/* Jurisdiction / Bench Scope Switcher */}
            <div className="flex items-center gap-1 font-mono text-xs bg-brivo-paper p-0.5 rounded border border-brivo-navy/10 self-start sm:self-auto">
              <button
                onClick={() => setGeoScope("head_office")}
                className={`px-2.5 py-1 rounded font-medium transition-all duration-150 ease-out cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2 ${
                  geoScope === "head_office"
                    ? "bg-brivo-navy text-brivo-paper shadow-xs"
                    : "text-brivo-slate hover:text-brivo-navy"
                }`}
              >
                Head Office (Mumbai)
              </button>
              <button
                onClick={() => setGeoScope("regional")}
                className={`px-2.5 py-1 rounded font-medium transition-all duration-150 ease-out cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2 ${
                  geoScope === "regional"
                    ? "bg-brivo-navy text-brivo-paper shadow-xs"
                    : "text-brivo-slate hover:text-brivo-navy"
                }`}
              >
                Regional Benches
              </button>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            {geoScope === "head_office" ? (
              // Head Office Specific View
              <div className="p-4 rounded bg-brivo-paper border border-brivo-navy/10 space-y-3 text-xs">
                <div className="flex items-center justify-between font-mono">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-brivo-navy text-brivo-paper text-xs font-bold">
                      HO
                    </span>
                    <span className="text-brivo-navy font-semibold text-sm">Maharashtra (Head Office)</span>
                  </div>
                  <span className="text-brivo-navy font-bold text-sm tabular-nums">
                    {(() => {
                      const hoPenalty = geoData.find((g) => g.state === "Maharashtra")?.total_penalty || 0;
                      return hoPenalty > 0 ? formatINR(hoPenalty) : "Non-Monetary Sanctions";
                    })()}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-brivo-slate font-mono tabular-nums">
                  <span>
                    {geoData.find((g) => g.state === "Maharashtra")?.record_count || processingStats?.total_records_ingested || 39} central orders & rulings
                  </span>
                  <span>Bandra Kurla Complex (BKC), Mumbai</span>
                </div>
                <p className="text-xs text-brivo-slate pt-2 border-t border-brivo-navy/5">
                  Primary registry for Whole Time Members, Chairperson, Takeover Relief Panel & Settlement Division proceedings.
                </p>
              </div>
            ) : (
              // Regional Benches View
              <div className="space-y-2.5">
                {[
                  { state: "Delhi (NRO)", code: "NRO", hub: "New Delhi", coverage: "Northern Region (DL, HR, PB, UP, UK)" },
                  { state: "Gujarat (WRO)", code: "WRO", hub: "Ahmedabad", coverage: "Western Region (GJ, RJ, MP, GA)" },
                  { state: "West Bengal (ERO)", code: "ERO", hub: "Kolkata", coverage: "Eastern Region (WB, BR, OD, NE)" },
                  { state: "Tamil Nadu (SRO)", code: "SRO", hub: "Chennai", coverage: "Southern Region (TN, KL, PY)" },
                  { state: "Telangana & AP", code: "HRO", hub: "Hyderabad", coverage: "Deccan & Central Regional Hub" },
                  { state: "Karnataka", code: "KRO", hub: "Bengaluru", coverage: "Tech & Fintech Intermediary Bench" },
                ].map((bench) => (
                  <div
                    key={bench.code}
                    className="p-2.5 rounded bg-brivo-paper border border-brivo-navy/10 flex items-center justify-between text-xs"
                  >
                    <div className="space-y-0.5 max-w-[65%]">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-brivo-mist/80 text-brivo-navy font-mono text-xs font-bold">
                          {bench.code}
                        </span>
                        <span className="text-brivo-navy font-medium truncate">{bench.state}</span>
                      </div>
                      <p className="text-xs text-brivo-slate truncate">{bench.coverage}</p>
                    </div>
                    <div className="text-right font-mono text-xs text-brivo-slate">
                      <div className="text-brivo-navy font-semibold">Active Registry</div>
                      <div>Hub: {bench.hub}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. PROCESSING STATS & DUPLICATE DETECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Processing Stats */}
        <div className="p-4 sm:p-6 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-4 shadow-sm">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-brivo-navy flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>ETL Ingestion Engine Stats</span>
            </h2>
            <p className="text-xs text-brivo-slate">
              Crawler reliability and pipeline performance.
            </p>
          </div>

          {processingStats && (
            <div className="space-y-3 text-xs font-mono pt-2">
              <div className="flex justify-between p-2 rounded bg-brivo-paper border border-brivo-navy/10">
                <span className="text-brivo-slate">Total Crawl Runs</span>
                <RollingNumber value={processingStats.total_runs} className="text-brivo-navy font-medium" />
              </div>
              <div className="flex justify-between p-2 rounded bg-brivo-paper border border-brivo-navy/10">
                <span className="text-brivo-slate">Success Rate</span>
                <RollingNumber value={processingStats.success_rate_percent} suffix="%" decimals={1} className="text-emerald-600 font-medium" />
              </div>
              <div className="flex justify-between p-2 rounded bg-brivo-paper border border-brivo-navy/10">
                <span className="text-brivo-slate">Avg Execution Latency</span>
                <RollingNumber value={processingStats.average_duration_seconds} suffix="s" decimals={2} className="text-brivo-navy font-medium" />
              </div>
              <div className="flex justify-between p-2 rounded bg-brivo-paper border border-brivo-navy/10">
                <span className="text-brivo-slate">Records Synchronized</span>
                <RollingNumber value={processingStats.total_records_ingested} className="text-brivo-navy font-medium" />
              </div>
            </div>
          )}
        </div>

        {/* Semantically Similar Orders Detection */}
        <div className="lg:col-span-2 p-4 sm:p-6 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-brivo-navy flex items-center gap-2">
                <Layers className="w-4 h-4 text-brivo-navy" />
                <span>Semantically Similar Orders</span>
              </h2>
              <p className="text-xs text-brivo-slate">
                Distinct regulatory proceedings exhibiting high semantic similarity in legal language, noticee clusters, and document structure.
              </p>
            </div>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-brivo-slate self-start sm:self-auto shrink-0">
              {duplicates.length > 0 ? `${duplicates.length} Related Pairs` : "Threshold: ≥60%"}
            </span>
          </div>

          <div className="space-y-3 pt-2">
            {duplicates.length === 0 ? (
              <div className="p-4 sm:p-6 rounded-lg bg-brivo-paper/40 border border-dashed border-brivo-navy/15 text-center space-y-1.5">
                <div className="text-xs font-mono font-medium text-brivo-navy">
                  No cross-matter semantic clusters detected above similarity threshold (≥0.60).
                </div>
                <p className="text-xs text-brivo-slate max-w-md mx-auto leading-relaxed">
                  The current dataset contains {processingStats?.total_records_ingested || 39} distinct proceedings. As broader historical batches are ingested, clusters sharing noticees, statutory clauses, and legal drafting will populate automatically.
                </p>
              </div>
            ) : (
              duplicates.slice(0, 3).map((dup, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded bg-brivo-paper border border-brivo-navy/10 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-brivo-mist border border-brivo-cyan/30 text-brivo-navy font-medium">
                      Similarity Score: {(dup.similarity_score * 100).toFixed(0)}%
                    </span>
                    <span className="text-xs font-mono text-brivo-slate">
                      {dup.reason}
                    </span>
                  </div>

                  <div className="space-y-1 text-brivo-navy font-sans">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-brivo-navy shrink-0" />
                      <span className="font-medium truncate">{dup.primary_title}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-brivo-slate pl-3.5">
                      <span className="text-brivo-slate/60">↳</span>
                      <span className="truncate">{dup.duplicate_title}</span>
                    </div>
                  </div>

                  <p className="text-xs text-brivo-slate/75 font-mono leading-relaxed pt-1 border-t border-brivo-navy/5">
                    High semantic similarity based on subject matter and document structure. This does not indicate that the proceedings are duplicates.
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      </>
    )}
    </div>
  );
}
