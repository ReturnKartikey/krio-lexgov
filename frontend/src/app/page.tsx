"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Search,
  ArrowRight,
  Shield,
  Layers,
  Database,
  BarChart3,
  Scale,
  Hash,
  Clock,
  Sparkles,
  GitBranch,
  TerminalSquare,
  ArrowUpRight,
  FileText,
  Building2,
  Calendar,
  MapPin,
  CheckCircle2,
  Zap,
  ChevronRight,
} from "lucide-react";
import { motion } from "framer-motion";
import { IntelligenceModal } from "@/components/ai/IntelligenceModal";
import { QuickLookModal } from "@/components/motion/QuickLookModal";
import { TiltCard } from "@/components/motion/TiltCard";
import { MoltenText } from "@/components/motion/MoltenSerif";
import { getRecords, getTrends, getProcessingStats, getHealth } from "@/lib/api";
import { RecordListItem } from "@/lib/types";
import { formatINR, formatDate, truncateText } from "@/lib/utils";
import { gsap, ScrollTrigger, SplitType, animateHeroHeadline, animateCounter, prefersReducedMotion } from "@/lib/motion";

export default function LandingPage() {
  const [stats, setStats] = useState({
    totalRecords: 39,
    totalPenalties: 68679350,
    totalEntities: 40,
    successRate: 100.0,
  });
  const [recentRecords, setRecentRecords] = useState<RecordListItem[]>([]);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiInitialQuery, setAiInitialQuery] = useState("");
  const [quickLookRecord, setQuickLookRecord] = useState<RecordListItem | null>(null);
  const [isQuickLookOpen, setIsQuickLookOpen] = useState(false);

  const heroHeadlineRef = useRef<HTMLHeadingElement>(null);
  const heroWatermarkRef = useRef<HTMLDivElement>(null);
  const manifestoHeadingRef = useRef<HTMLHeadingElement>(null);

  // Fetch backend data
  useEffect(() => {
    async function loadData() {
      try {
        const [recordsRes, trendsRes, processingRes, healthRes] = await Promise.allSettled([
          getRecords({ page_size: 6 }),
          getTrends("month"),
          getProcessingStats(),
          getHealth(),
        ]);

        if (recordsRes.status === "fulfilled") {
          setRecentRecords(recordsRes.value.data);
          if (recordsRes.value.meta) {
            setStats((prev) => ({ ...prev, totalRecords: recordsRes.value.meta?.total || prev.totalRecords }));
          }
        }
        if (healthRes.status === "fulfilled") {
          setStats((prev) => ({
            ...prev,
            totalRecords: healthRes.value.total_records || prev.totalRecords,
            totalEntities: healthRes.value.total_entities || prev.totalEntities,
          }));
        }
        if (trendsRes.status === "fulfilled") {
          setStats((prev) => ({
            ...prev,
            totalPenalties: trendsRes.value.total_penalties_trend.current_value || prev.totalPenalties,
          }));
        }
        if (processingRes.status === "fulfilled") {
          setStats((prev) => ({
            ...prev,
            successRate: processingRes.value.success_rate_percent || 100.0,
          }));
        }
      } catch (e) {
        // graceful fallback
      }
    }
    loadData();
  }, []);

  // Motion design animations via GSAP & ScrollTrigger
  useEffect(() => {
    if (prefersReducedMotion()) return;

    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      // 1. Hero Headline staggered line reveal animation
      if (heroHeadlineRef.current) {
        const lineElements = heroHeadlineRef.current.querySelectorAll(".hero-line");
        gsap.fromTo(
          lineElements,
          {
            opacity: 0,
            y: 35,
            filter: "blur(6px)",
          },
          {
            opacity: 1,
            y: 0,
            filter: "blur(0px)",
            duration: 0.85,
            stagger: 0.12,
            ease: "power4.out",
            clearProps: "filter,transform",
          }
        );
      }

      // 2. Parallax vertical drift for background giant 'K' watermark
      if (heroWatermarkRef.current) {
        gsap.to(heroWatermarkRef.current, {
          yPercent: 35,
          opacity: 0.08,
          ease: "none",
          scrollTrigger: {
            trigger: heroWatermarkRef.current,
            start: "top top",
            end: "bottom top",
            scrub: 1.2,
          },
        });
      }

      // 3. Staggered reveals for Section Headings and Cards
      const revealSections = document.querySelectorAll(".scroll-reveal-section");
      revealSections.forEach((section) => {
        const items = section.querySelectorAll(".scroll-reveal-item");
        if (items.length > 0) {
          gsap.fromTo(
            items,
            {
              opacity: 0,
              y: 28,
              filter: "blur(4px)",
            },
            {
              opacity: 1,
              y: 0,
              filter: "blur(0px)",
              duration: 0.75,
              stagger: 0.08,
              ease: "power3.out",
              clearProps: "filter,transform",
              scrollTrigger: {
                trigger: section,
                start: "top 85%",
                once: true,
              },
            }
          );
        }
      });

      // 4. Sequential table row reveals
      const tableRows = document.querySelectorAll(".dispatch-table-row");
      if (tableRows.length > 0) {
        gsap.fromTo(
          tableRows,
          { opacity: 0, y: 14 },
          {
            opacity: 1,
            y: 0,
            duration: 0.5,
            stagger: 0.05,
            ease: "power2.out",
            scrollTrigger: {
              trigger: ".dispatch-table-container",
              start: "top 85%",
              once: true,
            },
          }
        );
      }
    });

    return () => {
      ctx.revert();
    };
  }, []);

  useEffect(() => {
    document.title = "KRIO";
  }, []);

  const openAiWithQuery = (q: string) => {
    setAiInitialQuery(q);
    setIsAiModalOpen(true);
  };

  return (
    <div className="w-full flex flex-col selection:bg-brivo-mist selection:text-brivo-navy">
      {/* 1. HERO SECTION */}
      <section className="relative pt-3 sm:pt-6 pb-14 sm:pb-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        {/* Subtle Watermark in top right with Parallax Scroll */}
        <div
          ref={heroWatermarkRef}
          className="absolute top-2 right-6 sm:right-12 select-none pointer-events-none opacity-[0.06] hidden lg:block will-change-transform"
        >
          <Image
            src="/k_glyph.png"
            alt="Hero Watermark"
            width={340}
            height={340}
            className="w-72 h-72 xl:w-80 xl:h-80 object-contain filter contrast-125"
            priority
          />
        </div>

        <div className="relative z-10 space-y-6 max-w-4xl">
          <h1
            ref={heroHeadlineRef}
            className="text-3xl sm:text-5xl lg:text-7xl font-light tracking-[-0.035em] text-brivo-navy leading-[1.08] sm:leading-[1.06] font-sans"
          >
            <span className="block hero-line">
              <MoltenText text="Precedent you can" className="font-sans font-light" />
            </span>
            <span className="block hero-line text-brivo-navy">
              <MoltenText text="prove." className="font-serif italic font-normal text-brivo-navy" />
            </span>
            <span className="block hero-line mt-2 sm:mt-3">
              <MoltenText text="Intelligence you can" className="font-sans font-light" />
            </span>
            <span className="block hero-line text-brivo-navy">
              <MoltenText text="defend." className="font-serif italic font-normal text-brivo-navy" />
            </span>
          </h1>

          <p className="text-base sm:text-lg text-brivo-slate font-normal max-w-xl leading-relaxed">
            Krio Intelligence Explorer normalizes, indexes, and analyzes public enforcement orders from the Securities and Exchange Board of India (SEBI) with audit-grade provenance and full-text precision.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 pt-3">
            <Link href="/explorer" className="w-full sm:w-auto">
              <button className="w-full sm:w-auto px-6 py-3 rounded-full bg-brivo-navy hover:bg-brivo-navy/90 text-brivo-paper font-medium text-xs tracking-wider uppercase flex items-center justify-center gap-2 shadow-sm hover:shadow-md group active:scale-[0.98] transition-all duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2">
                <span>Launch Explorer</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1 text-brivo-cyan" />
              </button>
            </Link>

            {/* AI Synthesizer Trigger Button */}
            <button
              type="button"
              onMouseDown={(e) => {
                if (e.button === 0) {
                  e.preventDefault();
                  openAiWithQuery("");
                }
              }}
              onClick={(e) => {
                if (e.detail === 0) openAiWithQuery("");
              }}
              className="w-full sm:w-auto px-6 py-3 rounded-full bg-white hover:bg-brivo-paper border border-brivo-navy/15 text-brivo-navy font-medium text-xs tracking-wider uppercase flex items-center justify-center gap-2 shadow-sm hover:shadow-md hover:border-brivo-cyan/50 active:scale-[0.98] group transition-all duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2"
            >
              <span>Synthesize Precedents</span>
            </button>

            <Link
              href="/analytics"
              className="px-4 py-2 text-brivo-slate hover:text-brivo-navy font-mono text-xs transition-colors flex items-center justify-center sm:justify-start gap-1 group text-center"
            >
              <span>Market Analytics</span>
              <span className="transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. EDITORIAL MANIFESTO SECTION */}
      <section className="py-12 sm:py-14 lg:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full space-y-10 sm:space-y-12 scroll-reveal-section">
        <div className="space-y-3 max-w-2xl">
          <h2
            ref={manifestoHeadingRef}
            className="text-3xl sm:text-4xl lg:text-5xl font-light tracking-[-0.025em] text-brivo-navy leading-[1.12] font-sans"
          >
            <span className="block">
              <MoltenText
                segments={[
                  { text: "Law was meant to be", className: "font-sans font-light" },
                  { text: "public.", className: "font-serif italic font-normal text-brivo-navy" },
                ]}
              />
            </span>
            <span className="block mt-1 sm:mt-1.5">
              <MoltenText
                segments={[
                  { text: "We made it", className: "font-sans font-light" },
                  { text: "computable.", className: "font-serif italic font-normal text-brivo-navy" },
                ]}
              />
            </span>
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-8 border-t border-brivo-navy/10">
          <div className="scroll-reveal-item space-y-3 group">
            <span className="font-mono text-[0.7rem] text-brivo-slate uppercase tracking-wider block">
              01 / NORMALIZATION
            </span>
            <h3 className="text-base font-semibold text-brivo-navy group-hover:text-brivo-cyan transition-colors">
              From Raw PDF to Clean Data
            </h3>
            <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
              Publicly available regulatory orders and unstructured disclosures are automatically converted into typed, schema-validated records.
            </p>
          </div>

          <div className="scroll-reveal-item space-y-3 group">
            <span className="font-mono text-[0.7rem] text-brivo-slate uppercase tracking-wider block">
              02 / PROVENANCE
            </span>
            <h3 className="text-base font-semibold text-brivo-navy group-hover:text-brivo-cyan transition-colors">
              Cryptographic Provenance
            </h3>
            <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
              Every indexed order provides reproducible document verification and integrity tracking through SHA-256 cryptographic hashing.
            </p>
          </div>

          <div className="scroll-reveal-item space-y-3 group">
            <span className="font-mono text-[0.7rem] text-brivo-slate uppercase tracking-wider block">
              03 / FTS ENGINE
            </span>
            <h3 className="text-base font-semibold text-brivo-navy group-hover:text-brivo-cyan transition-colors">
              Sub-millisecond Search
            </h3>
            <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
              GIN vector search and PostgreSQL Trigram indexes deliver sub-millisecond lexical queries, typo tolerance, and entity matching.
            </p>
          </div>

          <div className="scroll-reveal-item space-y-3 group">
            <span className="font-mono text-[0.7rem] text-brivo-slate uppercase tracking-wider block">
              04 / DEDUPLICATION
            </span>
            <h3 className="text-base font-semibold text-brivo-navy group-hover:text-brivo-cyan transition-colors">
              Multi-Factor Graph
            </h3>
            <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
              Multi-factor clustering algorithm identifies near-duplicate orders, cross-references connected noticees, and tracks repeat offenders.
            </p>
          </div>
        </div>
      </section>

      {/* 3. CORE ARCHITECTURE */}
      <section className="py-12 sm:py-14 lg:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full space-y-10 sm:space-y-12 border-t border-brivo-navy/10 scroll-reveal-section">
        <div className="space-y-3">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-brivo-navy font-sans tracking-[-0.025em] leading-[1.12]">
            <MoltenText
              segments={[
                { text: "Engineered for", className: "font-sans font-light" },
                { text: "audit-grade veracity.", className: "font-serif italic font-normal text-brivo-navy" },
              ]}
            />
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <TiltCard className="scroll-reveal-item p-6 sm:p-7 rounded-2xl bg-white border border-brivo-navy/10 space-y-2.5 hover:border-brivo-navy/30 transition-all duration-200 shadow-xs hover:shadow-md flex flex-col h-full">
            <h3 className="text-base sm:text-lg font-semibold text-brivo-navy tracking-tight">
              Traceable Provenance
            </h3>
            <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
              Verifiable SHA-256 hashes and timestamped raw snapshots ensure every record can withstand institutional audit.
            </p>
          </TiltCard>

          <TiltCard className="scroll-reveal-item p-6 sm:p-7 rounded-2xl bg-white border border-brivo-navy/10 space-y-2.5 hover:border-brivo-navy/30 transition-all duration-200 shadow-xs hover:shadow-md flex flex-col h-full">
            <h3 className="text-base sm:text-lg font-semibold text-brivo-navy tracking-tight">
              Source Adapter ETL
            </h3>
            <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
              Clean abstract contracts make registering new registries (MahaRERA, NCLT, CCI) a straightforward 10-line integration.
            </p>
          </TiltCard>

          <TiltCard className="scroll-reveal-item p-6 sm:p-7 rounded-2xl bg-white border border-brivo-navy/10 space-y-2.5 hover:border-brivo-navy/30 transition-all duration-200 shadow-xs hover:shadow-md flex flex-col h-full">
            <h3 className="text-base sm:text-lg font-semibold text-brivo-navy tracking-tight">
              Near-Duplicate Detection
            </h3>
            <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
              Fuzzy title similarity, penalty parity, and shared noticees connect related proceedings automatically.
            </p>
          </TiltCard>

          <TiltCard className="scroll-reveal-item p-6 sm:p-7 rounded-2xl bg-white border border-brivo-navy/10 space-y-2.5 hover:border-brivo-navy/30 transition-all duration-200 shadow-xs hover:shadow-md flex flex-col h-full">
            <h3 className="text-base sm:text-lg font-semibold text-brivo-navy tracking-tight">
              Polite Ingestion Crawler
            </h3>
            <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
              Token-bucket rate limiting (1.0 req/sec) and automated robots.txt respect registry server capacity.
            </p>
          </TiltCard>
        </div>
      </section>

      {/* 4. INTERACTIVE CASE DOSSIERS */}
      <section className="py-12 sm:py-14 lg:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full space-y-10 sm:space-y-12 border-t border-brivo-navy/10 scroll-reveal-section">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-3">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-brivo-navy font-sans tracking-[-0.025em] leading-[1.12]">
              <MoltenText
                segments={[
                  { text: "Precision dossiers for", className: "font-sans font-light" },
                  { text: "high-stakes counsel.", className: "font-serif italic font-normal text-brivo-navy" },
                ]}
              />
            </h2>
          </div>
          <Link
            href="/explorer"
            className="text-xs font-mono text-brivo-navy hover:text-brivo-cyan flex items-center gap-1.5 transition-colors group font-semibold shrink-0"
          >
            <span>EXPLORE ALL {stats.totalRecords} ORDERS</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </Link>
        </div>

        {/* Big numbered case showcase */}
        <div className="space-y-6">
          {recentRecords.slice(0, 3).map((record, index) => (
            <div
              key={record.id}
              className="scroll-reveal-item p-4 sm:p-8 rounded-xl sm:rounded-2xl bg-white border border-brivo-navy/10 hover:border-brivo-navy/30 transition-all duration-200 hover:-translate-y-1 shadow-xs hover:shadow-md grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 items-start"
            >
              {/* Left Big Number */}
              <div className="lg:col-span-3 space-y-1 sm:space-y-2 flex flex-row lg:flex-col items-baseline lg:items-start justify-between lg:justify-start gap-2">
                <div>
                  <span className="font-mono text-[0.65rem] sm:text-[0.68rem] text-brivo-slate uppercase tracking-widest block">
                    CASE STUDY
                  </span>
                  <span className="font-light text-4xl sm:text-6xl lg:text-7xl font-sans text-brivo-navy/80 block">
                    {`0${index + 1}`}
                  </span>
                </div>
                <span className="font-mono text-[0.68rem] sm:text-[0.72rem] text-brivo-cyan font-semibold block">
                  {record.external_id}
                </span>
              </div>

              {/* Center Content */}
              <div className="lg:col-span-6 space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono text-brivo-slate">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{formatDate(record.published_date)}</span>
                </div>
                <h3 className="text-lg sm:text-xl font-medium text-brivo-navy leading-snug">
                  {record.title}
                </h3>
                <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
                  {record.summary || "Adjudication order issued under SEBI enforcement provisions."}
                </p>

                <div className="pt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-mono text-brivo-slate">
                  <span className="text-[0.68rem] text-brivo-slate/80 shrink-0">Noticees:</span>
                  {record.entity_names && record.entity_names.length > 0 ? (
                    <>
                      {record.entity_names.slice(0, 3).map((ent: string, idx: number) => (
                        <React.Fragment key={idx}>
                          {idx > 0 && <span className="text-brivo-slate/30 shrink-0">·</span>}
                          <Link
                            href={`/explorer?entity=${encodeURIComponent(ent)}`}
                            className="text-[0.68rem] text-brivo-navy hover:text-brivo-cyan hover:underline transition-colors font-mono truncate max-w-[240px]"
                            title={`Filter by ${ent}`}
                          >
                            {truncateText(ent, 26)}
                          </Link>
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
              </div>

              {/* Right Sanction & CTA */}
              <div className="lg:col-span-3 flex flex-col justify-between h-full space-y-4 pt-4 lg:pt-0 lg:border-l lg:border-brivo-navy/10 lg:pl-8">
                <div>
                  <span className="text-[0.68rem] font-mono text-brivo-slate uppercase block">
                    Penalties Imposed
                  </span>
                  <span className="text-xl sm:text-2xl font-bold font-mono text-brivo-navy block mt-1">
                    {record.amount ? formatINR(record.amount) : "Non-Monetary"}
                  </span>
                </div>

                <div className="space-y-2">
                  <Link
                    href={`/explorer/${record.id}`}
                    className="px-4 py-2 rounded-full bg-brivo-paper hover:bg-brivo-mist/60 border border-brivo-navy/15 text-brivo-navy text-xs font-mono flex items-center justify-between transition-colors group shadow-xs"
                  >
                    <span>Inspect Dossier</span>
                    <ArrowRight className="w-3.5 h-3.5 text-brivo-slate group-hover:text-brivo-navy transition-colors" />
                  </Link>

                  <button
                    type="button"
                    onMouseDown={(e) => {
                      if (e.button === 0) {
                        e.preventDefault();
                        openAiWithQuery(record.title);
                      }
                    }}
                    onClick={(e) => {
                      if (e.detail === 0) openAiWithQuery(record.title);
                    }}
                    className="w-full px-4 py-2 rounded-full bg-white hover:bg-brivo-paper border border-brivo-navy/10 text-brivo-slate hover:text-brivo-navy text-xs font-mono flex items-center justify-center gap-1.5 transition-all duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2"
                  >
                    <Sparkles className="w-3 h-3 text-brivo-cyan" />
                    <span>Synthesize Risk Pattern</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. LIVE ENFORCEMENT DISPATCH TABLE */}
      <section className="pt-12 sm:pt-14 lg:pt-16 pb-6 sm:pb-8 lg:pb-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full space-y-8 border-t border-brivo-navy/10 scroll-reveal-section">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-3">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-brivo-navy font-sans tracking-[-0.025em] leading-[1.12]">
              <MoltenText
                segments={[
                  { text: "Live regulatory telemetry,", className: "font-sans font-light" },
                  { text: "zero informational lag.", className: "font-serif italic font-normal text-brivo-navy" },
                ]}
              />
            </h2>
          </div>
          <Link
            href="/jobs"
            className="text-xs font-mono text-brivo-slate hover:text-brivo-navy flex items-center gap-1.5 font-semibold shrink-0"
          >
            <span>VIEW SYNC RUNS ({stats.totalRecords} RECORDS)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Mobile-Native Dispatch Cards (Shown on Mobile < md) */}
        <div className="block md:hidden space-y-3">
          {recentRecords.map((r) => (
            <div
              key={r.id}
              onClick={() => {
                setQuickLookRecord(r);
                setIsQuickLookOpen(true);
              }}
              className="p-4 rounded-xl bg-white border border-brivo-navy/10 hover:border-brivo-navy/25 transition-all space-y-2.5 shadow-xs active:scale-[0.99] cursor-pointer"
            >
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

              <div className="text-sm font-medium text-brivo-navy leading-snug line-clamp-2">
                {r.title}
              </div>

              <div className="pt-2 border-t border-brivo-navy/5 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1 text-brivo-slate font-mono text-[0.68rem]">
                  <MapPin className="w-3 h-3 text-brivo-slate/60" />
                  <span>{r.state || "Maharashtra"}</span>
                </div>

                <div className="flex items-center gap-1.5">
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

        {/* Desktop Directory Table Layout (Preserved 100% on md: and above) */}
        <div className="hidden md:block dispatch-table-container border border-brivo-navy/10 rounded-2xl overflow-x-auto bg-white shadow-xs">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="bg-brivo-paper text-brivo-slate font-mono uppercase text-xs font-semibold tracking-wider border-b border-brivo-navy/10">
              <tr>
                <th className="px-5 py-4">Citation</th>
                <th className="px-5 py-4">Published Date</th>
                <th className="px-5 py-4">Subject</th>
                <th className="px-5 py-4">Jurisdiction</th>
                <th className="px-5 py-4 text-right">Penalty</th>
                <th className="px-5 py-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brivo-navy/5 font-sans">
              {recentRecords.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => {
                    setQuickLookRecord(r);
                    setIsQuickLookOpen(true);
                  }}
                  className="dispatch-table-row cursor-pointer transition-all duration-200 hover:bg-white hover:shadow-[0_8px_24px_rgba(26,35,51,0.08)] hover:-translate-y-0.5 group"
                >
                  <td className="px-5 py-4 font-mono text-brivo-navy font-medium">
                    {r.external_id}
                  </td>
                  <td className="px-5 py-4 font-mono text-brivo-slate whitespace-nowrap tabular-nums">
                    {formatDate(r.published_date)}
                  </td>
                  <td className="px-5 py-4 text-brivo-navy max-w-md">
                    <span className="group-hover:text-brivo-cyan transition-colors font-medium text-xs sm:text-[0.82rem] line-clamp-1">
                      {r.title}
                    </span>
                  </td>
                  <td className="px-5 py-4 font-mono text-brivo-slate whitespace-nowrap">
                    {r.state || "Maharashtra"}
                  </td>
                  <td className="px-5 py-4 font-mono text-right text-brivo-navy font-semibold whitespace-nowrap tabular-nums">
                    {r.amount ? formatINR(r.amount) : "Non-Monetary"}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Link
                      href={`/explorer/${r.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-brivo-slate hover:text-brivo-navy font-mono text-xs hover:underline"
                    >
                      Audit →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6. DEVELOPER & API PLATFORM WORKSHOP */}
      <section className="pt-2 sm:pt-4 pb-12 sm:pb-14 lg:pb-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full scroll-reveal-section">
        <div className="p-8 sm:p-12 rounded-2xl bg-brivo-paper border border-brivo-navy/15 relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-8 shadow-xs">
          <div className="space-y-3 max-w-xl">
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-light text-brivo-navy font-sans tracking-tight leading-snug">
              <MoltenText
                segments={[
                  { text: "The workshop,", className: "font-sans font-light" },
                  { text: "out back.", className: "font-serif italic font-normal text-brivo-navy" },
                ]}
              />
            </h2>
            <p className="text-xs sm:text-sm text-brivo-slate leading-relaxed">
              Every search query, aggregate calculation, and AI risk synthesis is exposed via an async, self-documenting FastAPI REST architecture.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onMouseDown={(e) => {
                if (e.button === 0) {
                  e.preventDefault();
                  openAiWithQuery("");
                }
              }}
              onClick={(e) => {
                if (e.detail === 0) openAiWithQuery("");
              }}
              className="px-5 py-3 rounded-full bg-white hover:bg-brivo-paper border border-brivo-navy/15 text-brivo-navy text-xs font-mono flex items-center gap-2 shadow-xs transition-all duration-150 ease-out hover:border-brivo-cyan/50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2"
            >
              <Sparkles className="w-3.5 h-3.5 text-brivo-cyan" />
              <span>Live AI Briefing</span>
            </button>

            <Link
              href="/api-explorer"
              className="px-6 py-3 rounded-full bg-brivo-navy hover:bg-brivo-navy/90 text-brivo-paper text-xs font-mono flex items-center gap-2 shadow-xs transition-all duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2"
            >
              <TerminalSquare className="w-3.5 h-3.5 text-brivo-cyan" />
              <span>Interactive API Console</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 7. NAVIGATION INDEX */}
      <section className="py-12 sm:py-14 lg:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full space-y-10 sm:space-y-12 border-t border-brivo-navy/10 scroll-reveal-section">
        <div className="space-y-3">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-brivo-navy font-sans tracking-[-0.025em] leading-[1.12]">
            <MoltenText
              segments={[
                { text: "Where would you like to", className: "font-sans font-light" },
                { text: "start?", className: "font-serif italic font-normal text-brivo-navy" },
              ]}
            />
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <Link href="/explorer" className="h-full">
            <TiltCard className="scroll-reveal-item p-6 sm:p-7 rounded-2xl bg-white border border-brivo-navy/10 hover:border-brivo-navy/30 transition-all duration-200 space-y-3 group shadow-xs hover:shadow-md flex flex-col justify-between h-full">
              <span className="font-mono text-[0.68rem] text-brivo-slate uppercase">01 / ARCHIVE</span>
              <h3 className="text-base sm:text-lg font-semibold text-brivo-navy group-hover:text-brivo-cyan transition-colors flex items-center justify-between">
                <span>Record Explorer</span>
                <ArrowRight className="w-4 h-4 text-brivo-slate group-hover:translate-x-1 transition-transform" />
              </h3>
              <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
                Full-text vector search and multi-facet filtering over SEBI adjudication orders.
              </p>
            </TiltCard>
          </Link>

          <Link href="/analytics" className="h-full">
            <TiltCard className="scroll-reveal-item p-6 sm:p-7 rounded-2xl bg-white border border-brivo-navy/10 hover:border-brivo-navy/30 transition-all duration-200 space-y-3 group shadow-xs hover:shadow-md flex flex-col justify-between h-full">
              <span className="font-mono text-[0.68rem] text-brivo-slate uppercase">02 / TRENDS</span>
              <h3 className="text-base sm:text-lg font-semibold text-brivo-navy group-hover:text-brivo-cyan transition-colors flex items-center justify-between">
                <span>Market Analytics</span>
                <ArrowRight className="w-4 h-4 text-brivo-slate group-hover:translate-x-1 transition-transform" />
              </h3>
              <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
                Period-over-period velocity changes, penalty distributions, and duplicate detector.
              </p>
            </TiltCard>
          </Link>

          <Link href="/jobs" className="h-full">
            <TiltCard className="scroll-reveal-item p-6 sm:p-7 rounded-2xl bg-white border border-brivo-navy/10 hover:border-brivo-navy/30 transition-all duration-200 space-y-3 group shadow-xs hover:shadow-md flex flex-col justify-between h-full">
              <span className="font-mono text-[0.68rem] text-brivo-slate uppercase">03 / PIPELINE</span>
              <h3 className="text-base sm:text-lg font-semibold text-brivo-navy group-hover:text-brivo-cyan transition-colors flex items-center justify-between">
                <span>Crawler Jobs</span>
                <ArrowRight className="w-4 h-4 text-brivo-slate group-hover:translate-x-1 transition-transform" />
              </h3>
              <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
                Execution audit logs, sync rate limits, and live scheduler trigger controls.
              </p>
            </TiltCard>
          </Link>

          <Link href="/api-explorer" className="h-full">
            <TiltCard className="scroll-reveal-item p-6 sm:p-7 rounded-2xl bg-white border border-brivo-navy/10 hover:border-brivo-navy/30 transition-all duration-200 space-y-3 group shadow-xs hover:shadow-md flex flex-col justify-between h-full">
              <span className="font-mono text-[0.68rem] text-brivo-slate uppercase">04 / TERMINAL</span>
              <h3 className="text-base sm:text-lg font-semibold text-brivo-navy group-hover:text-brivo-cyan transition-colors flex items-center justify-between">
                <span>API Sandbox</span>
                <ArrowRight className="w-4 h-4 text-brivo-slate group-hover:translate-x-1 transition-transform" />
              </h3>
              <p className="text-xs sm:text-[0.82rem] text-brivo-slate leading-relaxed">
                Interactive cURL builder, response inspector, and live JSON payload visualizer.
              </p>
            </TiltCard>
          </Link>
        </div>
      </section>

      {/* Floating Intelligence Modal */}
      <IntelligenceModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        initialQuery={aiInitialQuery}
      />

      {/* macOS-style Spacebar Quick Look Modal */}
      <QuickLookModal
        record={quickLookRecord}
        isOpen={isQuickLookOpen}
        onClose={() => setIsQuickLookOpen(false)}
      />
    </div>
  );
}
