"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Building2,
  BarChart3,
  Sparkles,
  Menu,
  X,
  ArrowRight,
  Bookmark,
  LogOut,
  Settings,
  User,
} from "lucide-react";
import { prefetchTab } from "@/lib/api";
import Image from "next/image";
import { IntelligenceModal } from "@/components/ai/IntelligenceModal";
import { useAuth } from "@/components/auth/AuthProvider";

export function Navbar() {
  const pathname = usePathname();
  const { user, unreadWatchlistCount, logout } = useAuth();
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [isScrolled, setIsScrolled] = useState(() => {
    if (typeof window !== "undefined") {
      return window.scrollY > 40;
    }
    return false;
  });
  const [isMounted, setIsMounted] = useState(false);

  const navLinks = [
    { href: "/explorer", label: "Explorer", icon: Search },
    { href: "/entities", label: "Entities", icon: Building2 },
    { href: "/analytics", label: "Analytics", icon: BarChart3 },
  ];

  const [optimisticPath, setOptimisticPath] = useState<string | null>(null);
  const currentPath = optimisticPath ?? pathname;
  const activeIndex = navLinks.findIndex((link) => currentPath.startsWith(link.href));

  const navRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const [pillRect, setPillRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const updatePill = useCallback(() => {
    if (activeIndex >= 0 && tabRefs.current[activeIndex]) {
      const el = tabRefs.current[activeIndex];
      if (el) {
        setPillRect({
          x: el.offsetLeft,
          y: el.offsetTop,
          width: el.offsetWidth,
          height: el.offsetHeight,
        });
      }
    } else {
      setPillRect(null);
    }
  }, [activeIndex]);

  // Synchronize pill geometry whenever active index changes
  useEffect(() => {
    updatePill();
  }, [updatePill]);

  // Reset optimistic path when real pathname catches up
  useEffect(() => {
    setOptimisticPath(null);
  }, [pathname]);

  const [horizontalPadding, setHorizontalPadding] = useState<string>(() => {
    if (typeof window !== "undefined") {
      if (window.innerWidth < 640) return "16px";
      if (window.innerWidth < 1024) return "24px";
      return "32px";
    }
    return "32px";
  });

  // Handle window resize and font load to keep pill sub-pixel accurate and responsive padding aligned
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 640) {
        setHorizontalPadding("16px");
      } else if (window.innerWidth < 1024) {
        setHorizontalPadding("24px");
      } else {
        setHorizontalPadding("32px");
      }
      updatePill();
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    if (typeof document !== "undefined" && document.fonts) {
      document.fonts.ready.then(updatePill);
    }
    return () => window.removeEventListener("resize", handleResize);
  }, [updatePill]);

  // Close mobile & account menus on route change
  useEffect(() => {
    setIsMobileMenuOpen(false);
    setIsAccountOpen(false);
  }, [pathname]);

  // Close account dropdown on outside click or Escape
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setIsAccountOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsAccountOpen(false);
    };
    if (isAccountOpen) {
      document.addEventListener("mousedown", handleOutside);
      document.addEventListener("keydown", handleEsc);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [isAccountOpen]);

  // Scroll listener with RAF throttling and mount detection
  useEffect(() => {
    setIsMounted(true);
    updatePill();
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentY = window.scrollY;
          setIsScrolled((prev) => {
            if (!prev && currentY > 50) return true;
            if (prev && currentY <= 15) return false;
            return prev;
          });
          ticking = false;
        });
        ticking = true;
      }
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [updatePill]);

  // Listen for AI Modal trigger from Command Palette or external events
  useEffect(() => {
    const handleOpenAi = () => setIsAiModalOpen(true);
    window.addEventListener("krio-open-ai-modal", handleOpenAi);
    return () => window.removeEventListener("krio-open-ai-modal", handleOpenAi);
  }, []);

  if (pathname === "/login") {
    return null;
  }

  const userInitials = user
    ? user.full_name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("") || "U"
    : "";

  const loginHref =
    pathname && pathname !== "/"
      ? `/login?next=${encodeURIComponent(pathname)}`
      : "/login?next=/workspace";

  return (
    <>
      {/* Dynamic Morphing Navigation Container (Fixed h-20 anchor eliminates layout shift & jitter) */}
      <header className="sticky top-0 z-40 w-full h-20 pointer-events-none flex flex-col items-center justify-start">
        <div
          className="relative pointer-events-auto flex items-center justify-between select-none overflow-visible"
          style={{
            width: isScrolled ? "calc(100% - 1.5rem)" : "100%",
            maxWidth: isScrolled ? "660px" : "1360px",
            height: isScrolled ? "54px" : "80px",
            borderRadius: isScrolled ? "9999px" : "0px",
            paddingLeft: isScrolled ? "18px" : horizontalPadding,
            paddingRight: isScrolled ? "18px" : horizontalPadding,
            borderWidth: 1,
            borderStyle: "solid",
            borderColor: isScrolled ? "rgba(255, 255, 255, 0.55)" : "rgba(255, 255, 255, 0)",
            transform: isScrolled ? "translate3d(0, 12px, 0)" : "translate3d(0, 0px, 0)",
            WebkitBackfaceVisibility: "hidden",
            backfaceVisibility: "hidden",
            transition: isMounted
              ? "max-width 0.32s cubic-bezier(0.16, 1, 0.3, 1), height 0.32s cubic-bezier(0.16, 1, 0.3, 1), width 0.32s cubic-bezier(0.16, 1, 0.3, 1), border-radius 0.32s cubic-bezier(0.16, 1, 0.3, 1), padding 0.32s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.32s cubic-bezier(0.16, 1, 0.3, 1), transform 0.32s cubic-bezier(0.16, 1, 0.3, 1)"
              : "none",
          }}
        >
          {/* Hardware-Accelerated Frosted Glass & Inset Shadow Layer (Pre-warmed on GPU) */}
          <div
            className="absolute inset-0 pointer-events-none rounded-[inherit] z-0"
            style={{
              opacity: isScrolled ? 1 : 0,
              backgroundColor: isScrolled ? "rgba(255, 255, 255, 0.45)" : "transparent",
              backdropFilter: isScrolled ? "blur(14px) saturate(180%) brightness(102%)" : "none",
              WebkitBackdropFilter: isScrolled ? "blur(14px) saturate(180%) brightness(102%)" : "none",
              boxShadow: isScrolled
                ? "0 12px 32px -4px rgba(9, 13, 22, 0.10), 0 4px 12px -2px rgba(9, 13, 22, 0.04), inset 0 1.5px 1px 0 rgba(255, 255, 255, 0.85), inset 0 -1px 1px 0 rgba(9, 13, 22, 0.04)"
                : "none",
              transform: "translateZ(0)",
              WebkitBackfaceVisibility: "hidden",
              backfaceVisibility: "hidden",
              transition: isMounted
                ? "opacity 0.34s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.34s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.34s cubic-bezier(0.16, 1, 0.3, 1)"
                : "none",
            }}
          />

          {/* iOS Specular Glass Bevel Reflection */}
          <div
            className="absolute inset-x-6 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-white to-transparent pointer-events-none rounded-full shadow-[0_1px_2px_rgba(255,255,255,0.7)] z-1"
            style={{
              opacity: isScrolled ? 1 : 0,
              transition: isMounted ? "opacity 0.26s ease-out" : "none",
            }}
          />

          {/* Left Wing - Brand Monogram & Name */}
          <div className="relative z-10 flex items-center shrink-0">
            <Link href="/" className="flex items-center gap-2 sm:gap-2.5 group shrink-0">
              <div
                className={`rounded-xl flex items-center justify-center group-hover:scale-105 transition-[width,height,transform] duration-300 overflow-hidden shrink-0 shadow-2xs border border-white/80 ${
                  isScrolled
                    ? "w-8 h-8 max-w-[32px] max-h-[32px]"
                    : "w-8 h-8 sm:w-9 sm:h-9 max-w-[36px] max-h-[36px]"
                }`}
              >
                <Image
                  src="/icon_logo.png"
                  alt="KRIO Icon"
                  width={36}
                  height={36}
                  style={{ width: "100%", height: "100%", maxWidth: "36px", maxHeight: "36px" }}
                  className="w-full h-full object-contain rounded-xl shrink-0"
                  priority
                />
              </div>
              <div className="flex items-baseline shrink-0">
                <span className="font-bold tracking-tight text-brivo-navy font-sans text-base sm:text-lg transition-colors">
                  KRIO
                </span>
                <span className="text-brivo-slate/75 font-mono font-medium tracking-tight ml-1 text-xs transition-colors">
                  .LEXGOV
                </span>
              </div>
            </Link>
          </div>

          {/* Center Navigation - iOS Segmented Glass Track */}
          <div className="relative z-10 shrink-0 hidden md:flex items-center justify-center">
            <nav
              ref={navRef}
              className="relative flex items-center rounded-full bg-black/[0.035] backdrop-blur-md border border-white/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04),0_1px_0_0_rgba(255,255,255,0.7)] select-none p-1"
            >
              {/* Single Local Sliding Active Pill */}
              {isMounted && pillRect && activeIndex >= 0 && (
                <motion.div
                  className="absolute top-0 left-0 rounded-full bg-brivo-navy shadow-[0_2px_8px_rgba(9,13,22,0.22),inset_0_1px_0_rgba(255,255,255,0.2)] pointer-events-none z-0"
                  style={{ top: 0, left: 0 }}
                  initial={false}
                  animate={{
                    x: pillRect.x,
                    y: pillRect.y,
                    width: pillRect.width,
                    height: pillRect.height,
                  }}
                  transition={{
                    type: "spring",
                    stiffness: 480,
                    damping: 38,
                  }}
                />
              )}

              {navLinks.map((link, index) => {
                const Icon = link.icon;
                const isActive = activeIndex === index;
                return (
                  <Link
                    key={link.href}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    href={link.href}
                    onClick={() => setOptimisticPath(link.href)}
                    onMouseEnter={() => prefetchTab(link.href)}
                    onFocus={() => prefetchTab(link.href)}
                    className={`relative rounded-full font-medium font-sans flex items-center justify-center select-none cursor-pointer whitespace-nowrap transition-colors duration-150 outline-none px-3.5 py-1.5 text-xs sm:text-[0.8125rem] gap-2 ${
                      isActive
                        ? "text-white font-semibold"
                        : "text-brivo-slate hover:text-brivo-navy hover:bg-black/[0.03]"
                    }`}
                  >
                    {/* Fallback static pill for SSR / initial paint before mount */}
                    {!isMounted && isActive && (
                      <div className="absolute inset-0 rounded-full bg-brivo-navy shadow-[0_2px_8px_rgba(9,13,22,0.22),inset_0_1px_0_rgba(255,255,255,0.2)] z-0 pointer-events-none" />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5 sm:gap-2">
                      <Icon
                        className={`shrink-0 transition-colors duration-150 w-3.5 h-3.5 ${
                          isActive ? "text-brivo-cyan" : "text-brivo-slate/80"
                        }`}
                      />
                      <span>{link.label}</span>
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Desktop Right Wing - Auth / Workspace Account Menu */}
          <div ref={accountMenuRef} className="relative z-20 hidden md:flex items-center justify-end shrink-0">
            {!user ? (
              <Link
                href={loginHref}
                className="px-3.5 py-1.5 rounded-full bg-white/85 hover:bg-white border border-brivo-navy/15 text-brivo-navy text-xs font-medium inline-flex items-center gap-1.5 shadow-2xs transition-all duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-cyan focus-visible:ring-offset-2 whitespace-nowrap"
              >
                <User className="w-3.5 h-3.5 text-brivo-slate" />
                <span>Sign In</span>
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  aria-label="Open account menu"
                  aria-expanded={isAccountOpen}
                  onMouseDown={(e) => {
                    if (e.button === 0) {
                      e.preventDefault();
                      setIsAccountOpen((prev) => !prev);
                    }
                  }}
                  onClick={(e) => {
                    if (e.detail === 0) setIsAccountOpen((prev) => !prev);
                  }}
                  className="relative h-9 pl-1.5 pr-3 rounded-full bg-white/90 hover:bg-white border border-brivo-navy/15 inline-flex items-center gap-2 text-xs font-medium text-brivo-navy shadow-2xs transition-all duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-cyan focus-visible:ring-offset-2 cursor-pointer whitespace-nowrap"
                >
                  <span className="relative w-6 h-6 rounded-full bg-brivo-navy text-white font-mono text-xs flex items-center justify-center shrink-0">
                    {userInitials}
                    {unreadWatchlistCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-brivo-cyan border-2 border-white"
                      />
                    )}
                  </span>
                  <span className="max-w-[96px] truncate">{user.full_name.split(" ")[0]}</span>
                </button>

                <AnimatePresence>
                  {isAccountOpen && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.96, y: -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: -4 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      style={{ transformOrigin: "top right" }}
                      className="absolute right-0 top-full mt-2 w-60 rounded-2xl bg-white border border-brivo-navy/10 shadow-[0_18px_40px_rgba(9,13,22,0.14),0_2px_8px_rgba(9,13,22,0.06)] p-1.5 z-50"
                    >
                      <div className="px-3 py-2.5 border-b border-brivo-navy/5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-brivo-navy truncate">
                            {user.full_name}
                          </span>
                          <span className="text-xs font-mono uppercase px-1.5 py-0.5 rounded bg-brivo-mist text-brivo-navy">
                            {user.role}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-brivo-slate truncate">{user.email}</p>
                      </div>

                      <div className="py-1 space-y-0.5">
                        <Link
                          href="/workspace"
                          onClick={() => setIsAccountOpen(false)}
                          className="w-full px-3 py-2 rounded-xl hover:bg-brivo-paper text-xs text-brivo-navy flex items-center justify-between transition-colors"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Bookmark className="w-3.5 h-3.5 text-brivo-cyan" />
                            <span>Workspace</span>
                          </span>
                          {unreadWatchlistCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-mono text-xs tabular-nums">
                              {unreadWatchlistCount}
                            </span>
                          )}
                        </Link>
                        <Link
                          href="/workspace?tab=settings"
                          onClick={() => setIsAccountOpen(false)}
                          className="w-full px-3 py-2 rounded-xl hover:bg-brivo-paper text-xs text-brivo-navy flex items-center gap-2 transition-colors"
                        >
                          <Settings className="w-3.5 h-3.5 text-brivo-slate" />
                          <span>Account & Sessions</span>
                        </Link>
                      </div>

                      <div className="pt-1 border-t border-brivo-navy/5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsAccountOpen(false);
                            logout("/");
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-rose-50 text-xs text-rose-700 flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}
          </div>

          {/* Mobile Hamburger Toggle (Always visible on mobile) */}
          <div className="relative z-10 md:hidden flex items-center justify-end shrink-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-full bg-white/70 hover:bg-white backdrop-blur-md border border-white/80 flex items-center justify-center text-brivo-navy transition-all duration-150 ease-out active:scale-[0.98] shadow-[0_2px_8px_rgba(0,0,0,0.04),inset_0_1px_1px_rgba(255,255,255,1)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-navy focus-visible:ring-offset-2"
              aria-label="Toggle mobile menu"
              aria-expanded={isMobileMenuOpen}
            >
              {isMobileMenuOpen ? (
                <X className="w-4 h-4 text-brivo-navy" />
              ) : (
                <Menu className="w-4 h-4 text-brivo-navy" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Slide-Down Navigation Drawer */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <motion.div
              key="mobile-menu-drawer"
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto md:hidden w-[calc(100%-1.5rem)] max-w-sm mt-2 p-3 rounded-2xl bg-white/70 backdrop-blur-3xl backdrop-saturate-[210%] border border-white/75 shadow-[0_24px_50px_rgba(9,13,22,0.15),inset_0_1.5px_1px_rgba(255,255,255,0.90),inset_0_-1px_1px_rgba(9,13,22,0.04)] space-y-1.5 z-40"
            >
              <div className="grid grid-cols-1 gap-1">
                {navLinks.map((link) => {
                  const Icon = link.icon;
                  const isActive = pathname.startsWith(link.href);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={`px-3.5 py-2.5 rounded-xl font-sans text-sm font-medium flex items-center justify-between transition-all min-h-[44px] ${
                        isActive
                          ? "bg-brivo-navy text-white shadow-xs"
                          : "text-brivo-navy hover:bg-black/[0.04] text-brivo-navy/90"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? "text-brivo-cyan" : "text-brivo-slate"
                          }`}
                        />
                        <span>{link.label}</span>
                      </div>
                      <ArrowRight
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive ? "text-brivo-cyan" : "text-brivo-slate/50"
                        }`}
                      />
                    </Link>
                  );
                })}
              </div>

              {/* Mobile Quick Actions */}
              <div className="pt-1.5 border-t border-black/[0.06] space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsAiModalOpen(true);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-brivo-paper hover:bg-white border border-brivo-navy/10 text-brivo-navy font-sans text-xs font-semibold flex items-center gap-2.5 transition-all shadow-2xs min-h-[44px] cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-brivo-cyan shrink-0" />
                  <span>AI Precedent & Risk Brief</span>
                </button>

                {!user ? (
                  <Link
                    href={loginHref}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-brivo-navy text-white font-sans text-xs font-medium flex items-center justify-between min-h-[44px]"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <User className="w-4 h-4 text-blue-400" />
                      <span>Sign In / Workspace</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-blue-400" />
                  </Link>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    <Link
                      href="/workspace"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="px-3 py-2.5 rounded-xl bg-brivo-navy text-white font-sans text-xs font-medium flex items-center justify-center gap-1.5 min-h-[44px]"
                    >
                      <Bookmark className="w-3.5 h-3.5 text-blue-400" />
                      <span>Workspace</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        logout("/");
                      }}
                      className="px-3 py-2.5 rounded-xl bg-white border border-rose-200 text-rose-700 font-sans text-xs font-medium flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Tap-outside dismiss backdrop (Full viewport overlay) */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            key="mobile-menu-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setIsMobileMenuOpen(false)}
            className="fixed inset-0 bg-brivo-navy/20 backdrop-blur-xs z-35 pointer-events-auto md:hidden"
          />
        )}
      </AnimatePresence>

      {/* Global AI Intelligence Modal */}
      <IntelligenceModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
      />
    </>
  );
}

export default Navbar;
