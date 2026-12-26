"use client";

import React, { useState, useEffect, useCallback, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Filter,
  SlidersHorizontal,
  LayoutGrid,
  List as ListIcon,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ExternalLink,
  Building2,
  Calendar,
  MapPin,
  Scale,
  Sparkles,
  Eye,
  X,
  Loader2,
} from "lucide-react";
import { HighlightedText } from "@/components/common/HighlightedText";
import { CustomSelect, SelectOption } from "@/components/common/CustomSelect";
import { IntelligenceModal } from "@/components/ai/IntelligenceModal";
import { QuickLookModal } from "@/components/motion/QuickLookModal";
import { OrderCardSkeleton, TableRowSkeleton, MobileTableRowSkeleton } from "@/components/common/Skeleton";
import { toast } from "@/lib/toast";
import { getRecords, getCached } from "@/lib/api";
import { RecordListItem, PaginationMeta, EnvelopeResponse } from "@/lib/types";
import { formatINR, formatDate, truncateText, formatCleanSummary } from "@/lib/utils";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { SaveRecordButton } from "@/components/workspace/SaveRecordButton";
import { SaveViewButton } from "@/components/workspace/SaveViewButton";

const STATES = [
  "Maharashtra",
  "Delhi",
  "Karnataka",
  "Telangana",
  "Gujarat",
  "West Bengal",
  "Tamil Nadu",
];

const STATE_OPTIONS: SelectOption[] = [
  { value: "", label: "All States" },
  ...STATES.map((st) => ({ value: st, label: st })),
];

const RECORD_TYPE_OPTIONS: SelectOption[] = [
  { value: "", label: "All Order Types" },
  { value: "adjudication_order", label: "Adjudication Order (Sec 15-I)", badge: "Adj" },
  { value: "settlement_order", label: "Settlement & Consent Order", badge: "Set" },
  { value: "exemption_order", label: "Takeover / Exemption Order", badge: "Exm" },
  { value: "interim_order", label: "Interim / Ex-Parte Order", badge: "Int" },
  { value: "enquiry_order", label: "Enquiry & Inspection Order", badge: "Enq" },
  { value: "revocation_order", label: "Revocation & Relief Order", badge: "Rev" },
];

const PENALTY_OPTIONS: SelectOption[] = [
  { value: "", label: "All Slabs (Any Amount)", badge: "All" },
  { value: "non_zero", label: "Non-Zero Penalties (> ₹0)", subLabel: "Active monetary penalties", badge: "> ₹0" },
  { value: "zero", label: "Non-Monetary / Debarment (₹0)", subLabel: "Market restrictions & directions", badge: "₹0" },
  { value: "thousands", label: "Thousands (₹1,000 – ₹99,999)", subLabel: "₹1K to ₹99.9K", badge: "₹K" },
  { value: "lakhs", label: "Lakhs (₹1,00,000 – ₹99,99,999)", subLabel: "₹1L to ₹99.9L", badge: "₹L" },
  { value: "crores", label: "Crores (≥ ₹1,00,00,000)", subLabel: "₹1 Crore and above", badge: "₹Cr" },
];

const SORT_BY_OPTIONS: SelectOption[] = [
  { value: "published_date", label: "Date" },
  { value: "amount", label: "Penalty Amount" },
  { value: "title", label: "Title" },
];

const SORT_ORDER_OPTIONS: SelectOption[] = [
  { value: "desc", label: "DESC" },
  { value: "asc", label: "ASC" },
];

const PAGE_SIZE_OPTIONS: SelectOption[] = [
  { value: "10", label: "10 Orders Per Page" },
  { value: "20", label: "20 Orders Per Page" },
  { value: "50", label: "50 Orders Per Page" },
  { value: "100", label: "100 Orders Per Page" },
];

function ExplorerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // URL state
  const qParam = searchParams.get("q") || "";
  const stateParam = searchParams.get("state") || "";
  const entityParam = searchParams.get("entity") || "";
  const recordTypeParam = searchParams.get("record_type") || "";
  const penaltySlabParam =
    searchParams.get("penalty_slab") ||
    (searchParams.get("min_amount") === "10000000" ? "crores" : "");
  const dateFromParam = searchParams.get("date_from") || "";
  const dateToParam = searchParams.get("date_to") || "";
  const sortByParam = searchParams.get("sort_by") || "published_date";
  const sortOrderParam = searchParams.get("sort_order") || "desc";
  const pageParam = parseInt(searchParams.get("page") || "1", 10);
  const pageSizeParam = parseInt(searchParams.get("page_size") || "10", 10);

  // Local state
  const [searchInput, setSearchInput] = useState(qParam);
  const [selectedState, setSelectedState] = useState(stateParam);
  const [selectedEntity, setSelectedEntity] = useState(entityParam);
  const [selectedRecordType, setSelectedRecordType] = useState(recordTypeParam);
  const [selectedPenaltySlab, setSelectedPenaltySlab] = useState(penaltySlabParam);
  const [dateFrom, setDateFrom] = useState(dateFromParam);
  const [dateTo, setDateTo] = useState(dateToParam);
  const [sortBy, setSortBy] = useState(sortByParam);
  const [sortOrder, setSortOrder] = useState(sortOrderParam);
  const [page, setPage] = useState(pageParam);
  const [pageSize, setPageSize] = useState(pageSizeParam);
  const [viewMode, setViewMode] = useState<"table" | "cards">("cards");
  const [hasUserToggledView, setHasUserToggledView] = useState(false);

  const hasActiveFilters = Boolean(
    qParam ||
      stateParam ||
      entityParam ||
      recordTypeParam ||
      penaltySlabParam ||
      dateFromParam ||
      dateToParam ||
      pageParam !== 1 ||
      pageSizeParam !== 10
  );

  // Instant SWR Cache Hydration: only use default fallback if no active filters
  const cacheKey = `/api/records?page=${pageParam}&page_size=${pageSizeParam}${qParam ? `&q=${encodeURIComponent(qParam)}` : ""}${stateParam ? `&state=${encodeURIComponent(stateParam)}` : ""}${entityParam ? `&entity=${encodeURIComponent(entityParam)}` : ""}${recordTypeParam ? `&record_type=${encodeURIComponent(recordTypeParam)}` : ""}${penaltySlabParam ? `&penalty_slab=${encodeURIComponent(penaltySlabParam)}` : ""}${dateFromParam ? `&date_from=${dateFromParam}` : ""}${dateToParam ? `&date_to=${dateToParam}` : ""}${sortByParam ? `&sort_by=${sortByParam}` : ""}${sortOrderParam ? `&sort_order=${sortOrderParam}` : ""}`;

  const cachedEnvelope = getCached<EnvelopeResponse<RecordListItem[]>>(cacheKey)
    || (!hasActiveFilters
      ? (getCached<EnvelopeResponse<RecordListItem[]>>("/api/records?page=1&page_size=10")
        || getCached<EnvelopeResponse<RecordListItem[]>>("/api/records?page=1&page_size=20"))
      : null);

  const [records, setRecords] = useState<RecordListItem[]>(() => cachedEnvelope?.data || []);
  const [meta, setMeta] = useState<PaginationMeta>(() => cachedEnvelope?.meta || {
    total: cachedEnvelope?.data?.length || 0,
    page: 1,
    page_size: pageSizeParam,
    total_pages: 1,
  });
  const [initialLoading, setInitialLoading] = useState(() => !cachedEnvelope?.data?.length);
  const [isFetching, setIsFetching] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [quickLookRecord, setQuickLookRecord] = useState<RecordListItem | null>(null);
  const [isQuickLookOpen, setIsQuickLookOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(0);

  useEffect(() => {
    document.title = "Explorer";
  }, []);

  // Quick Look cycling handlers
  const handleNextRecord = useCallback(() => {
    if (records.length === 0) return;
    setFocusedIndex((prev) => {
      const next = Math.min(prev + 1, records.length - 1);
      setQuickLookRecord(records[next]);
      return next;
    });
  }, [records]);

  const handlePreviousRecord = useCallback(() => {
    if (records.length === 0) return;
    setFocusedIndex((prev) => {
      const next = Math.max(prev - 1, 0);
      setQuickLookRecord(records[next]);
      return next;
    });
  }, [records]);

  // Global silent keyboard navigation: Spacebar preview and Arrow key row navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAiModalOpen) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (records.length === 0) return;

      if (e.code === "Space") {
        e.preventDefault();
        if (isQuickLookOpen) {
          setIsQuickLookOpen(false);
        } else {
          const targetRecord = records[focusedIndex] || records[0];
          if (targetRecord) {
            setQuickLookRecord(targetRecord);
            setIsQuickLookOpen(true);
          }
        }
        return;
      }

      if (!isQuickLookOpen) {
        if (e.key === "ArrowDown" || e.key === "j" || e.key === "J") {
          e.preventDefault();
          setFocusedIndex((prev) => Math.min(prev + 1, records.length - 1));
          return;
        }

        if (e.key === "ArrowUp" || e.key === "k" || e.key === "K") {
          e.preventDefault();
          setFocusedIndex((prev) => Math.max(prev - 1, 0));
          return;
        }

        if (e.key === "Enter") {
          const targetRecord = records[focusedIndex];
          if (targetRecord) {
            e.preventDefault();
            router.push(`/explorer/${targetRecord.id}`);
          }
          return;
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isQuickLookOpen, isAiModalOpen, records, focusedIndex, router]);

  // Sync state with URL params
  const updateUrl = useCallback(
    (newParams: Record<string, string | number | undefined>) => {
      setIsFetching(true);
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(newParams).forEach(([k, v]) => {
        if (v !== undefined && v !== "" && v !== null) {
          params.set(k, String(v));
        } else {
          params.delete(k);
        }
      });
      router.push(`/explorer?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  const handlePageChange = (newPage: number) => {
    setIsFetching(true);
    updateUrl({ page: newPage });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Fetch records
  const loadData = useCallback(async () => {
    setIsFetching(true);
    try {
      const res = await getRecords({
        q: qParam,
        state: stateParam,
        entity: entityParam,
        record_type: recordTypeParam,
        penalty_slab: penaltySlabParam,
        date_from: dateFromParam,
        date_to: dateToParam,
        sort_by: sortByParam,
        sort_order: sortOrderParam,
        page: pageParam,
        page_size: pageSizeParam,
      });
      setRecords(res.data);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      console.error("Failed to load records:", err);
    } finally {
      setInitialLoading(false);
      setIsFetching(false);
    }
  }, [
    qParam,
    stateParam,
    entityParam,
    recordTypeParam,
    penaltySlabParam,
    dateFromParam,
    dateToParam,
    sortByParam,
    sortOrderParam,
    pageParam,
    pageSizeParam,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keep all filter inputs and state synced with URL search params
  useEffect(() => {
    setSearchInput(qParam);
    setSelectedState(stateParam);
    setSelectedEntity(entityParam);
    setSelectedRecordType(recordTypeParam);
    setSelectedPenaltySlab(penaltySlabParam);
    setDateFrom(dateFromParam);
    setDateTo(dateToParam);
    setSortBy(sortByParam);
    setSortOrder(sortOrderParam);
    setPage(pageParam);
    setPageSize(pageSizeParam);
  }, [
    qParam,
    stateParam,
    entityParam,
    recordTypeParam,
    penaltySlabParam,
    dateFromParam,
    dateToParam,
    sortByParam,
    sortOrderParam,
    pageParam,
    pageSizeParam,
  ]);

  // Debounced live search (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() !== qParam.trim()) {
        updateUrl({ q: searchInput.trim() || undefined, page: 1 });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, qParam, updateUrl]);

  // Handle Search submit
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim() !== qParam.trim()) {
      updateUrl({ q: searchInput.trim() || undefined, page: 1 });
    }
  };

  const handleResetFilters = () => {
    setIsFetching(true);
    setSearchInput("");
    setSelectedState("");
    setSelectedEntity("");
    setSelectedRecordType("");
    setSelectedPenaltySlab("");
    setDateFrom("");
    setDateTo("");
    setSortBy("published_date");
    setSortOrder("desc");
    setPageSize(10);
    router.push("/explorer");
    toast.info("Filters Cleared", "Showing all indexed enforcement records");
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-10 sm:pb-16 space-y-6 sm:space-y-8">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-brivo-navy/10 pb-6">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-light tracking-tight text-brivo-navy font-sans">
            Adjudication & Enforcement <span className="font-serif italic font-normal">Order Archive</span>
          </h1>
          <p className="text-xs text-brivo-slate">
            Search normalized public regulatory orders with full-text vector indexing, extracted noticees, and penalty amounts.
          </p>
        </div>

        {/* View Switcher & Result Count */}
        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
          <span className="text-xs font-mono text-brivo-slate flex items-center gap-2">
            <span>
              Showing{" "}
              <strong className="text-brivo-navy">
                {initialLoading ? "..." : <RollingNumber value={meta.total} />}
              </strong>{" "}
              results
            </span>
            {isFetching && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-brivo-navy/15 text-[0.65rem] font-mono text-brivo-navy shadow-2xs">
                <Loader2 className="w-2.5 h-2.5 animate-spin text-brivo-navy" />
                <span className="hidden sm:inline">Updating</span>
              </span>
            )}
          </span>

          <div className="flex items-center border border-brivo-navy/15 rounded-lg bg-white p-0.5 shadow-sm relative">
            <button
              onClick={() => {
                setHasUserToggledView(true);
                setViewMode("cards");
              }}
              className={`relative px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors flex items-center gap-1.5 cursor-pointer ${
                viewMode === "cards" ? "text-brivo-paper font-medium" : "text-brivo-slate hover:text-brivo-navy"
              }`}
              title="Card View"
            >
              {viewMode === "cards" && (
                hasUserToggledView ? (
                  <motion.div
                    layoutId="activeViewPill"
                    className="absolute inset-0 bg-brivo-navy rounded-md shadow-xs"
                    transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
                  />
                ) : (
                  <div className="absolute inset-0 bg-brivo-navy rounded-md shadow-xs" />
                )
              )}
              <LayoutGrid className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10 text-[0.7rem]">Cards</span>
            </button>
            <button
              onClick={() => {
                setHasUserToggledView(true);
                setViewMode("table");
              }}
              className={`relative px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors flex items-center gap-1.5 cursor-pointer ${
                viewMode === "table" ? "text-brivo-paper font-medium" : "text-brivo-slate hover:text-brivo-navy"
              }`}
              title="Table View"
            >
              {viewMode === "table" && (
                hasUserToggledView ? (
                  <motion.div
                    layoutId="activeViewPill"
                    className="absolute inset-0 bg-brivo-navy rounded-md shadow-xs"
                    transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
                  />
                ) : (
                  <div className="absolute inset-0 bg-brivo-navy rounded-md shadow-xs" />
                )
              )}
              <ListIcon className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10 text-[0.7rem]">Table</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Search Bar & Quick Toggles */}
      <div className="space-y-3 relative z-30">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-brivo-slate" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by respondent, company name, regulation (e.g. PFUTP, Insider Trading), or order number..."
              className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white border border-brivo-navy/15 focus:border-brivo-navy focus:ring-2 focus:ring-brivo-cyan/20 text-sm text-brivo-navy placeholder:text-brivo-slate/60 transition-all font-sans outline-none shadow-sm"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  updateUrl({ q: undefined, page: 1 });
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-brivo-slate hover:text-brivo-navy hover:bg-brivo-navy/10 transition-colors"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            <button
              type="submit"
              className="flex-1 sm:flex-initial px-4 sm:px-5 py-2.5 rounded-xl bg-brivo-navy hover:bg-brivo-navy/90 text-brivo-paper font-medium text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 min-h-[42px]"
            >
              <span>Search</span>
            </button>

            {/* AI Precedent Synthesis Button */}
            <button
              type="button"
              onClick={() => setIsAiModalOpen(true)}
              className="flex-1 sm:flex-initial px-3 sm:px-4 py-2.5 rounded-xl bg-white hover:bg-brivo-paper border border-brivo-navy/15 text-brivo-navy font-mono text-xs transition-all flex items-center justify-center gap-1.5 shadow-sm hover:border-brivo-cyan active:scale-95 min-h-[42px]"
              title="Synthesize risk for current query"
            >
              <Sparkles className="w-3.5 h-3.5 text-brivo-cyan shrink-0" />
              <span>AI Brief</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={`px-3 sm:px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm min-h-[42px] ${
                showFilters || selectedState || selectedEntity || selectedRecordType || selectedPenaltySlab || dateFrom || dateTo
                  ? "bg-brivo-navy text-brivo-paper border-brivo-navy"
                  : "bg-white border-brivo-navy/15 text-brivo-navy hover:bg-brivo-paper"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Filters</span>
            </button>
          </div>
        </form>

        {/* Collapsible Filter Panel */}
        {showFilters && (
          <div className="p-5 rounded-xl bg-white border border-brivo-navy/10 space-y-4 animate-fade-in shadow-sm relative z-30">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {/* State */}
              <div className="space-y-1.5">
                <label className="text-[0.7rem] font-mono text-brivo-slate uppercase tracking-wider">
                  State / Jurisdiction
                </label>
                <CustomSelect
                  value={selectedState}
                  onChange={(val) => {
                    setSelectedState(val);
                    updateUrl({ state: val, page: 1 });
                  }}
                  options={STATE_OPTIONS}
                  placeholder="All States"
                />
              </div>

              {/* Order Type */}
              <div className="space-y-1.5">
                <label className="text-[0.7rem] font-mono text-brivo-slate uppercase tracking-wider">
                  Regulatory Order Type
                </label>
                <CustomSelect
                  value={selectedRecordType}
                  onChange={(val) => {
                    setSelectedRecordType(val);
                    updateUrl({ record_type: val || undefined, page: 1 });
                  }}
                  options={RECORD_TYPE_OPTIONS}
                  placeholder="All Order Types"
                />
              </div>

              {/* Penalty Slabs */}
              <div className="space-y-1.5">
                <label className="text-[0.7rem] font-mono text-brivo-slate uppercase tracking-wider">
                  Penalty Sanction Slab
                </label>
                <CustomSelect
                  value={selectedPenaltySlab}
                  onChange={(val) => {
                    setSelectedPenaltySlab(val);
                    updateUrl({ penalty_slab: val || undefined, page: 1 });
                  }}
                  options={PENALTY_OPTIONS}
                  placeholder="All Slabs (Any Amount)"
                />
              </div>

              {/* Date From */}
              <div className="space-y-1.5">
                <label className="text-[0.7rem] font-mono text-brivo-slate uppercase tracking-wider">
                  Published After
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    updateUrl({ date_from: e.target.value, page: 1 });
                  }}
                  className="w-full h-9.5 px-3 py-1.5 rounded-lg bg-brivo-paper border border-brivo-navy/15 text-xs text-brivo-navy outline-none focus:border-brivo-navy/50 font-mono transition-colors hover:border-brivo-navy/35 cursor-pointer shadow-2xs"
                />
              </div>

              {/* Date To */}
              <div className="space-y-1.5">
                <label className="text-[0.7rem] font-mono text-brivo-slate uppercase tracking-wider">
                  Published Before
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    updateUrl({ date_to: e.target.value, page: 1 });
                  }}
                  className="w-full h-9.5 px-3 py-1.5 rounded-lg bg-brivo-paper border border-brivo-navy/15 text-xs text-brivo-navy outline-none focus:border-brivo-navy/50 font-mono transition-colors hover:border-brivo-navy/35 cursor-pointer shadow-2xs"
                />
              </div>

              {/* Sort By */}
              <div className="space-y-1.5">
                <label className="text-[0.7rem] font-mono text-brivo-slate uppercase tracking-wider">
                  Sort Order
                </label>
                <div className="flex gap-2">
                  <CustomSelect
                    value={sortBy}
                    onChange={(val) => {
                      setSortBy(val);
                      updateUrl({ sort_by: val, page: 1 });
                    }}
                    options={SORT_BY_OPTIONS}
                    className="flex-1"
                  />

                  <CustomSelect
                    value={sortOrder}
                    onChange={(val) => {
                      setSortOrder(val);
                      updateUrl({ sort_order: val, page: 1 });
                    }}
                    options={SORT_ORDER_OPTIONS}
                    className="w-24 font-mono"
                  />
                </div>
              </div>

              {/* Orders Per Page */}
              <div className="space-y-1.5">
                <label className="text-[0.7rem] font-mono text-brivo-slate uppercase tracking-wider">
                  Orders Per View
                </label>
                <CustomSelect
                  value={String(pageSize)}
                  onChange={(val) => {
                    const newSize = parseInt(val, 10);
                    setPageSize(newSize);
                    updateUrl({ page_size: newSize, page: 1 });
                  }}
                  options={PAGE_SIZE_OPTIONS}
                />
              </div>
            </div>

            {/* Active Filters Pill Bar (in Drawer) */}
            {(selectedState || selectedEntity || selectedRecordType || selectedPenaltySlab || dateFrom || dateTo || qParam) && (
              <div className="pt-3 border-t border-brivo-navy/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[0.65rem] font-mono text-brivo-slate uppercase">
                    Active Filters:
                  </span>
                  {qParam && (
                    <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/10 text-xs font-mono text-brivo-navy flex items-center gap-1">
                      Query: &ldquo;{qParam}&rdquo;
                      <button
                        onClick={() => {
                          setSearchInput("");
                          updateUrl({ q: undefined, page: 1 });
                        }}
                        className="hover:text-rose-500 font-bold ml-0.5 cursor-pointer"
                        title="Remove search query"
                      >
                        ×
                      </button>
                    </span>
                  )}
                  {selectedRecordType && (
                    <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/10 text-xs font-mono text-brivo-navy flex items-center gap-1">
                      Type: {RECORD_TYPE_OPTIONS.find((t) => t.value === selectedRecordType)?.label || selectedRecordType}
                      <button
                        onClick={() => {
                          setSelectedRecordType("");
                          updateUrl({ record_type: undefined, page: 1 });
                        }}
                        className="hover:text-rose-500 font-bold ml-0.5 cursor-pointer"
                        title="Remove order type filter"
                      >
                        ×
                      </button>
                    </span>
                  )}
                  {selectedPenaltySlab && (
                    <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/10 text-xs font-mono text-brivo-navy flex items-center gap-1">
                      Penalty: {PENALTY_OPTIONS.find((s) => s.value === selectedPenaltySlab)?.label || selectedPenaltySlab}
                      <button
                        onClick={() => {
                          setSelectedPenaltySlab("");
                          updateUrl({ penalty_slab: undefined, page: 1 });
                        }}
                        className="hover:text-rose-500 font-bold ml-0.5 cursor-pointer"
                        title="Remove penalty filter"
                      >
                        ×
                      </button>
                    </span>
                  )}
                  {selectedState && (
                    <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/10 text-xs font-mono text-brivo-navy flex items-center gap-1">
                      State: {selectedState}
                      <button
                        onClick={() => {
                          setSelectedState("");
                          updateUrl({ state: undefined, page: 1 });
                        }}
                        className="hover:text-rose-500 font-bold ml-0.5"
                        title="Remove state filter"
                      >
                        ×
                      </button>
                    </span>
                  )}
                  {selectedEntity && (
                    <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/10 text-xs font-mono text-brivo-navy flex items-center gap-1">
                      Noticee: {selectedEntity}
                      <button
                        onClick={() => {
                          setSelectedEntity("");
                          updateUrl({ entity: undefined, page: 1 });
                        }}
                        className="hover:text-rose-500 font-bold ml-0.5"
                        title="Remove noticee filter"
                      >
                        ×
                      </button>
                    </span>
                  )}
                  {dateFrom && (
                    <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/10 text-xs font-mono text-brivo-navy flex items-center gap-1">
                      From: {dateFrom}
                      <button
                        onClick={() => {
                          setDateFrom("");
                          updateUrl({ date_from: undefined, page: 1 });
                        }}
                        className="hover:text-rose-500 font-bold ml-0.5"
                        title="Remove date from"
                      >
                        ×
                      </button>
                    </span>
                  )}
                  {dateTo && (
                    <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/10 text-xs font-mono text-brivo-navy flex items-center gap-1">
                      To: {dateTo}
                      <button
                        onClick={() => {
                          setDateTo("");
                          updateUrl({ date_to: undefined, page: 1 });
                        }}
                        className="hover:text-rose-500 font-bold ml-0.5"
                        title="Remove date to"
                      >
                        ×
                      </button>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <SaveViewButton
                    filters={{
                      ...(qParam ? { q: qParam } : {}),
                      ...(selectedState ? { state: selectedState } : {}),
                      ...(selectedEntity ? { entity: selectedEntity } : {}),
                      ...(selectedRecordType ? { record_type: selectedRecordType } : {}),
                      ...(selectedPenaltySlab ? { penalty_slab: selectedPenaltySlab } : {}),
                      ...(dateFrom ? { date_from: dateFrom } : {}),
                      ...(dateTo ? { date_to: dateTo } : {}),
                      ...(sortBy !== "published_date" ? { sort_by: sortBy } : {}),
                      ...(sortOrder !== "desc" ? { sort_order: sortOrder } : {}),
                    }}
                  />
                  <button
                    onClick={handleResetFilters}
                    className="text-xs font-mono text-brivo-slate hover:text-brivo-navy flex items-center gap-1 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset All</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Prominent External Active Filter Chips (Always visible when filters active, even if panel closed) */}
        {!showFilters && (selectedState || selectedEntity || selectedRecordType || selectedPenaltySlab || dateFrom || dateTo || qParam) && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-3 rounded-xl bg-white border border-brivo-navy/10 shadow-2xs animate-fade-in">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-[0.65rem] font-mono text-brivo-slate uppercase mr-1">
                Active:
              </span>
              {qParam && (
                <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-xs font-mono text-brivo-navy flex items-center gap-1.5 shadow-2xs">
                  Query: &ldquo;{qParam}&rdquo;
                  <button
                    onClick={() => {
                      setSearchInput("");
                      updateUrl({ q: undefined, page: 1 });
                    }}
                    className="hover:text-rose-500 font-bold text-xs cursor-pointer"
                    title="Remove search query"
                  >
                    ×
                  </button>
                </span>
              )}
              {selectedRecordType && (
                <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-xs font-mono text-brivo-navy flex items-center gap-1.5 shadow-2xs">
                  Type: {RECORD_TYPE_OPTIONS.find((t) => t.value === selectedRecordType)?.label || selectedRecordType}
                  <button
                    onClick={() => {
                      setSelectedRecordType("");
                      updateUrl({ record_type: undefined, page: 1 });
                    }}
                    className="hover:text-rose-500 font-bold text-xs cursor-pointer"
                    title="Remove order type filter"
                  >
                    ×
                  </button>
                </span>
              )}
              {selectedPenaltySlab && (
                <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-xs font-mono text-brivo-navy flex items-center gap-1.5 shadow-2xs">
                  Penalty: {PENALTY_OPTIONS.find((s) => s.value === selectedPenaltySlab)?.label || selectedPenaltySlab}
                  <button
                    onClick={() => {
                      setSelectedPenaltySlab("");
                      updateUrl({ penalty_slab: undefined, page: 1 });
                    }}
                    className="hover:text-rose-500 font-bold text-xs cursor-pointer"
                    title="Remove penalty filter"
                  >
                    ×
                  </button>
                </span>
              )}
              {selectedState && (
                <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-xs font-mono text-brivo-navy flex items-center gap-1.5 shadow-2xs">
                  State: {selectedState}
                  <button
                    onClick={() => {
                      setSelectedState("");
                      updateUrl({ state: undefined, page: 1 });
                    }}
                    className="hover:text-rose-500 font-bold text-xs"
                    title="Remove state filter"
                  >
                    ×
                  </button>
                </span>
              )}
              {selectedEntity && (
                <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-xs font-mono text-brivo-navy flex items-center gap-1.5 shadow-2xs">
                  Noticee: {selectedEntity}
                  <button
                    onClick={() => {
                      setSelectedEntity("");
                      updateUrl({ entity: undefined, page: 1 });
                    }}
                    className="hover:text-rose-500 font-bold text-xs"
                    title="Remove noticee filter"
                  >
                    ×
                  </button>
                </span>
              )}
              {dateFrom && (
                <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-xs font-mono text-brivo-navy flex items-center gap-1.5 shadow-2xs">
                  From: {dateFrom}
                  <button
                    onClick={() => {
                      setDateFrom("");
                      updateUrl({ date_from: undefined, page: 1 });
                    }}
                    className="hover:text-rose-500 font-bold text-xs"
                    title="Remove date from"
                  >
                    ×
                  </button>
                </span>
              )}
              {dateTo && (
                <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-xs font-mono text-brivo-navy flex items-center gap-1.5 shadow-2xs">
                  To: {dateTo}
                  <button
                    onClick={() => {
                      setDateTo("");
                      updateUrl({ date_to: undefined, page: 1 });
                    }}
                    className="hover:text-rose-500 font-bold text-xs"
                    title="Remove date to"
                  >
                    ×
                  </button>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <SaveViewButton
                filters={{
                  ...(qParam ? { q: qParam } : {}),
                  ...(selectedState ? { state: selectedState } : {}),
                  ...(selectedEntity ? { entity: selectedEntity } : {}),
                  ...(selectedRecordType ? { record_type: selectedRecordType } : {}),
                  ...(selectedPenaltySlab ? { penalty_slab: selectedPenaltySlab } : {}),
                  ...(dateFrom ? { date_from: dateFrom } : {}),
                  ...(dateTo ? { date_to: dateTo } : {}),
                  ...(sortBy !== "published_date" ? { sort_by: sortBy } : {}),
                  ...(sortOrder !== "desc" ? { sort_order: sortOrder } : {}),
                }}
              />
              <button
                onClick={handleResetFilters}
                className="text-xs font-mono text-brivo-slate hover:text-brivo-navy flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Refined Archival Hairline Progress Bar */}
      <div className="h-[3px] w-full -my-1 relative overflow-hidden rounded-full">
        <AnimatePresence>
          {isFetching && (
            <motion.div
              key="explorer-progress-bar"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="w-full h-full bg-brivo-navy/10 relative overflow-hidden rounded-full"
            >
              <motion.div
                className="h-full w-1/3 bg-gradient-to-r from-brivo-navy/40 via-brivo-navy to-brivo-navy/40 rounded-full"
                initial={{ x: "-100%" }}
                animate={{ x: "320%" }}
                transition={{
                  repeat: Infinity,
                  duration: 1.1,
                  ease: [0.4, 0, 0.2, 1],
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Results Section with smooth non-collapsing state */}
      {(initialLoading || (isFetching && records.length === 0)) ? (
        viewMode === "cards" ? (
          <div className="space-y-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <OrderCardSkeleton key={i} />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <MobileTableRowSkeleton count={4} />
            <div className="hidden md:block border border-brivo-navy/10 rounded-2xl overflow-x-auto bg-white shadow-sm">
              <table className="w-full table-fixed text-left text-xs min-w-[700px]">
                <thead className="bg-brivo-paper text-brivo-slate font-mono uppercase text-xs tracking-wider border-b border-brivo-navy/10">
                  <tr>
                    <th className="px-5 py-3.5 w-36 whitespace-nowrap">Order ID</th>
                    <th className="px-5 py-3.5 w-32 whitespace-nowrap">Published Date</th>
                    <th className="px-5 py-3.5 w-auto">Subject / Title</th>
                    <th className="px-5 py-3.5 w-32 whitespace-nowrap">Jurisdiction</th>
                    <th className="px-5 py-3.5 w-36 text-right whitespace-nowrap">Penalty</th>
                    <th className="px-5 py-3.5 w-36 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brivo-navy/5">
                  <TableRowSkeleton count={6} />
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : records.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-brivo-navy/10 text-center space-y-3 shadow-sm">
          <div className="text-brivo-slate font-mono text-sm">
            No enforcement orders match your current filters.
          </div>
          <button
            onClick={handleResetFilters}
            className="px-4 py-2 rounded-full bg-brivo-navy hover:bg-brivo-navy/90 text-xs font-mono text-brivo-paper transition-colors shadow-sm"
          >
            Clear filters & view all
          </button>
        </div>
      ) : (
        <div className={`relative z-10 transition-opacity duration-200 ${isFetching ? "opacity-60 pointer-events-none" : "opacity-100"}`}>
          <AnimatePresence mode="wait" initial={false}>
            {viewMode === "cards" ? (
              /* Card Grid View */
              <motion.div
                key="cards-view"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                {records.map((record, index) => (
                  <div
                    key={record.id}
                    onMouseEnter={() => setFocusedIndex(index)}
                    className={`p-4 sm:p-6 rounded-xl sm:rounded-2xl bg-white border transition-all space-y-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 group ${
                      focusedIndex === index
                        ? "border-brivo-navy/30 ring-1 ring-brivo-navy/15"
                        : "border-brivo-navy/10 hover:border-brivo-navy/30"
                    }`}
                  >
                    {/* Header: Upper Tags (Left) & Penalty Amount (Right) perfectly centered */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                        <span className="font-mono text-[0.65rem] px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-brivo-navy font-semibold">
                          {record.external_id}
                        </span>
                        {record.state && (
                          <span className="font-mono text-[0.65rem] px-2 py-0.5 rounded bg-brivo-mist border border-brivo-cyan/30 text-brivo-navy flex items-center gap-1 font-medium">
                            <MapPin className="w-2.5 h-2.5" />
                            <span>{record.state}</span>
                          </span>
                        )}
                        <span className="text-xs text-brivo-slate font-mono flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          <span>{formatDate(record.published_date)}</span>
                        </span>
                      </div>

                      <div className="shrink-0 text-right">
                        {record.amount ? (
                          <span className="text-sm sm:text-base font-semibold font-mono text-brivo-navy">
                            {formatINR(record.amount)}
                          </span>
                        ) : (
                          <span className="text-xs font-mono text-brivo-slate">Non-Monetary Sanction</span>
                        )}
                      </div>
                    </div>

                    {/* Title & Summary */}
                    <div className="space-y-1.5">
                      <Link
                        href={`/explorer/${record.id}`}
                        className="text-sm sm:text-base font-medium text-brivo-navy hover:text-brivo-cyan transition-colors leading-snug block"
                      >
                        <HighlightedText text={record.title} highlight={qParam} />
                      </Link>
                      <p className="text-xs text-brivo-slate leading-relaxed line-clamp-2">
                        <HighlightedText text={formatCleanSummary(record.title, record.summary)} highlight={qParam} />
                      </p>
                    </div>

                    {/* Entities & Footer Actions */}
                    <div className="pt-3.5 border-t border-brivo-navy/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-mono text-brivo-slate min-w-0">
                        <span className="text-[0.68rem] text-brivo-slate/80 shrink-0">Noticees:</span>
                        {record.entity_names && record.entity_names.length > 0 ? (
                          <>
                            {record.entity_names.slice(0, 3).map((ent, idx) => (
                              <React.Fragment key={idx}>
                                {idx > 0 && <span className="text-brivo-slate/30 shrink-0">·</span>}
                                <button
                                  type="button"
                                  onClick={() => updateUrl({ entity: ent, page: 1 })}
                                  className="text-[0.68rem] text-brivo-navy hover:text-brivo-cyan hover:underline transition-colors font-mono cursor-pointer shrink-0 truncate max-w-[220px]"
                                  title={`Filter by ${ent}`}
                                >
                                  <HighlightedText text={truncateText(ent, 26)} highlight={qParam} />
                                </button>
                              </React.Fragment>
                            ))}
                            {record.entity_names.length > 3 && (
                              <span className="text-[0.65rem] text-brivo-slate/60 shrink-0">
                                (+{record.entity_names.length - 3} more)
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[0.68rem] text-brivo-slate/50 italic">—</span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                        <SaveRecordButton recordId={record.id} title={record.title} variant="icon" />
                        <button
                          type="button"
                          onClick={() => {
                            setFocusedIndex(index);
                            setQuickLookRecord(record);
                            setIsQuickLookOpen(true);
                          }}
                          className="flex-1 sm:flex-initial sm:w-auto px-3 py-2 sm:py-1 rounded-lg sm:rounded-full bg-brivo-paper hover:bg-brivo-mist text-brivo-slate hover:text-brivo-navy text-xs font-mono border border-brivo-navy/10 transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs min-h-[38px] sm:min-h-0"
                          title="Quick Look preview"
                        >
                          <Eye className="w-3.5 h-3.5 text-brivo-slate shrink-0" />
                          <span>Peek</span>
                        </button>

                        <Link
                          href={`/explorer/${record.id}`}
                          className="flex-1 sm:flex-initial sm:w-auto px-3.5 py-2 sm:py-1 rounded-lg sm:rounded-full bg-brivo-navy hover:bg-brivo-navy/90 text-brivo-paper text-xs font-mono font-medium flex items-center justify-center gap-1 transition-all shadow-sm active:scale-95 min-h-[38px] sm:min-h-0"
                        >
                          <span>Audit Dossier</span>
                          <ChevronRight className="w-3.5 h-3.5 text-brivo-cyan" />
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </motion.div>
            ) : (
              /* Table View */
              <motion.div
                key="table-view"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-3"
              >
                {/* Mobile-Native Card-List View (Shown on Mobile screens < md) */}
                <div className="block md:hidden space-y-3">
                  {records.map((r, index) => (
                    <div
                      key={r.id}
                      onClick={() => {
                        setFocusedIndex(index);
                        setQuickLookRecord(r);
                        setIsQuickLookOpen(true);
                      }}
                      className={`p-4 rounded-xl bg-white border transition-all space-y-2.5 shadow-xs active:scale-[0.99] cursor-pointer ${
                        focusedIndex === index
                          ? "border-brivo-navy/30 ring-1 ring-brivo-navy/15"
                          : "border-brivo-navy/10 hover:border-brivo-navy/25"
                      }`}
                    >
                      {/* Top Meta Strip */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-mono text-[0.68rem]">
                          <span className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-brivo-navy font-semibold">
                            {r.external_id}
                          </span>
                          <span className="text-brivo-slate flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-brivo-slate/70" />
                            <span>{formatDate(r.published_date)}</span>
                          </span>
                        </div>
                        <span className={`font-mono text-xs font-semibold px-2 py-0.5 rounded ${r.amount ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-brivo-paper text-brivo-slate border border-brivo-navy/10"}`}>
                          {r.amount ? formatINR(r.amount) : "Non-Monetary"}
                        </span>
                      </div>

                      {/* Title */}
                      <div className="text-sm font-medium text-brivo-navy leading-snug line-clamp-2">
                        <HighlightedText text={r.title} highlight={qParam} />
                      </div>

                      {/* Bottom Info & Quick Actions */}
                      <div className="pt-2 border-t border-brivo-navy/5 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1 text-brivo-slate font-mono text-[0.68rem]">
                          <MapPin className="w-3 h-3 text-brivo-slate/60" />
                          <span>{r.state || "Maharashtra"}</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFocusedIndex(index);
                              setQuickLookRecord(r);
                              setIsQuickLookOpen(true);
                            }}
                            className="px-2.5 py-1 rounded-md bg-brivo-paper hover:bg-brivo-mist text-[0.68rem] font-mono text-brivo-slate hover:text-brivo-navy border border-brivo-navy/10 flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Peek</span>
                          </button>
                          <Link
                            href={`/explorer/${r.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="px-3 py-1 rounded-md bg-brivo-navy text-brivo-paper text-[0.68rem] font-mono font-medium flex items-center gap-1"
                          >
                            <span>Audit</span>
                            <ChevronRight className="w-3 h-3 text-brivo-cyan" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Full 6-Column Table (Preserved 100% on md: and above) */}
                <div className="hidden md:block border border-brivo-navy/10 rounded-2xl overflow-x-auto bg-white shadow-sm">
                  <table className="w-full table-fixed text-left text-xs min-w-[700px]">
                    <thead className="bg-brivo-paper text-brivo-slate font-mono uppercase text-xs tracking-wider border-b border-brivo-navy/10">
                      <tr>
                        <th className="px-5 py-3.5 w-36 whitespace-nowrap">Order ID</th>
                        <th className="px-5 py-3.5 w-32 whitespace-nowrap">Published Date</th>
                        <th className="px-5 py-3.5 w-auto">Subject / Title</th>
                        <th className="px-5 py-3.5 w-32 whitespace-nowrap">Jurisdiction</th>
                        <th className="px-5 py-3.5 w-36 text-right whitespace-nowrap">Penalty</th>
                        <th className="px-5 py-3.5 w-36 text-right whitespace-nowrap">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brivo-navy/5">
                      {records.map((r, index) => (
                        <tr
                          key={r.id}
                          onMouseEnter={() => setFocusedIndex(index)}
                          onClick={() => {
                            setFocusedIndex(index);
                            setQuickLookRecord(r);
                            setIsQuickLookOpen(true);
                          }}
                          className={`transition-all cursor-pointer group ${
                            focusedIndex === index
                              ? "bg-brivo-paper/80"
                              : "hover:bg-brivo-paper/60"
                          }`}
                        >
                          <td className="px-5 py-3.5 font-mono text-brivo-navy font-medium whitespace-nowrap">
                            {r.external_id}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-brivo-slate whitespace-nowrap tabular-nums">
                            {formatDate(r.published_date)}
                          </td>
                          <td className="px-5 py-3.5 text-brivo-navy min-w-0">
                            <span className="group-hover:text-brivo-cyan transition-colors font-medium line-clamp-1 block">
                              <HighlightedText text={r.title} highlight={qParam} />
                            </span>
                          </td>
                          <td className="px-5 py-3.5 font-mono text-brivo-slate whitespace-nowrap">
                            {r.state || "Maharashtra"}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-right text-brivo-navy font-semibold whitespace-nowrap tabular-nums">
                            {r.amount ? formatINR(r.amount) : "Non-Monetary"}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2">
                              <SaveRecordButton recordId={r.id} title={r.title} variant="icon" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFocusedIndex(index);
                                  setQuickLookRecord(r);
                                  setIsQuickLookOpen(true);
                                }}
                                className="px-2 py-0.5 rounded bg-brivo-paper hover:bg-brivo-mist text-xs font-mono text-brivo-slate hover:text-brivo-navy border border-brivo-navy/10 transition-colors cursor-pointer flex items-center gap-1 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy"
                                title="Quick Look preview"
                              >
                                <Eye className="w-3 h-3 text-brivo-slate shrink-0" />
                                <span>Peek</span>
                              </button>
                              <Link
                                href={`/explorer/${r.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="text-brivo-slate hover:text-brivo-navy font-mono text-xs hover:underline"
                              >
                                Audit →
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Pagination Bar */}
      {meta.total > 0 && (
        <div className="flex items-center justify-between pt-4 border-t border-brivo-navy/10">
          <span className="text-xs font-mono text-brivo-slate">
            Page <strong className="text-brivo-navy">{meta.page}</strong> of{" "}
            <strong className="text-brivo-navy">{meta.total_pages}</strong> ({meta.total} {meta.total === 1 ? "record" : "total records"})
          </span>

          {meta.total_pages > 1 ? (
            <div className="flex items-center gap-2">
              <button
                disabled={meta.page <= 1 || isFetching}
                onClick={() => handlePageChange(meta.page - 1)}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-brivo-paper disabled:opacity-40 border border-brivo-navy/15 text-xs text-brivo-navy font-mono flex items-center gap-1 transition-colors shadow-2xs cursor-pointer disabled:cursor-not-allowed active:scale-95"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              <button
                disabled={meta.page >= meta.total_pages || isFetching}
                onClick={() => handlePageChange(meta.page + 1)}
                className="px-3.5 py-1.5 rounded-lg bg-brivo-navy hover:bg-brivo-navy/90 disabled:opacity-40 text-xs text-brivo-paper font-mono flex items-center gap-1 transition-colors shadow-2xs cursor-pointer disabled:cursor-not-allowed active:scale-95"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <span className="text-[0.7rem] font-mono text-brivo-slate/60">
              All {meta.total} records displayed
            </span>
          )}
        </div>
      )}

      {/* AI Synthesis Modal */}
      <IntelligenceModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        initialQuery={searchInput || qParam}
      />

      {/* Quick Look Modal */}
      <QuickLookModal
        record={quickLookRecord}
        isOpen={isQuickLookOpen}
        onClose={() => setIsQuickLookOpen(false)}
        onNext={handleNextRecord}
        onPrevious={handlePreviousRecord}
      />
    </div>
  );
}

export default function ExplorerPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full max-w-7xl mx-auto px-4 py-20 text-center text-xs font-mono text-brivo-slate">
          Loading regulatory explorer...
        </div>
      }
    >
      <ExplorerContent />
    </Suspense>
  );
}
