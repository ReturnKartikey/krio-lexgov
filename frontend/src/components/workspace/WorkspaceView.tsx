"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  Building2,
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  Filter,
  Loader2,
  LogOut,
  Monitor,
  Play,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  changeUserPassword,
  deleteSavedBrief,
  deleteUserAccount,
  listActiveSessions,
  listSavedBriefs,
  listSavedRecords,
  listWatchedEntities,
  removeSavedRecord,
  revokeUserSession,
  saveRecordToWorkspace,
  triggerSyncJob,
  unwatchEntityById,
  updateUserProfile,
} from "@/lib/api";
import {
  SavedBriefItem,
  SavedRecordItem,
  SessionItem,
  WatchedEntityItem,
} from "@/lib/types";
import { formatDate, formatINR } from "@/lib/utils";
import { generateSynthesisPdfReport } from "@/lib/pdfExport";
import { toast } from "@/lib/toast";

type WorkspaceTab = "saved" | "watchlist" | "views" | "briefs" | "settings" | "admin";

function formatUserAgent(ua?: string | null): string {
  if (!ua) return "Unknown browser or device";
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Chrome/")
    ? "Chrome"
    : ua.includes("Firefox/")
    ? "Firefox"
    : ua.includes("Safari/")
    ? "Safari"
    : "Browser";
  const os = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Mac OS X")
    ? "macOS"
    : ua.includes("Linux")
    ? "Linux"
    : ua.includes("iPhone") || ua.includes("iPad")
    ? "iOS"
    : ua.includes("Android")
    ? "Android"
    : "Device";
  return `${browser} on ${os}`;
}

function buildExplorerUrl(filters: Record<string, string>): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v) params.set(k, v);
  });
  const qs = params.toString();
  return `/explorer${qs ? `?${qs}` : ""}`;
}

export function WorkspaceView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    user,
    isLoading,
    savedViews,
    savedRecordsCount,
    watchedEntitiesCount,
    savedBriefsCount,
    unreadWatchlistCount,
    refreshWorkspace,
    markEntityRead,
    removeSavedViewById,
    setUserProfile,
    logout,
  } = useAuth();

  const urlTab = (searchParams.get("tab") || "saved") as WorkspaceTab;
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(urlTab);

  // Tab data
  const [savedRecords, setSavedRecords] = useState<SavedRecordItem[]>([]);
  const [watchlist, setWatchlist] = useState<WatchedEntityItem[]>([]);
  const [briefs, setBriefs] = useState<SavedBriefItem[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loadingTab, setLoadingTab] = useState(false);

  // Saved record editing
  const [tagFilter, setTagFilter] = useState<string>("All");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTag, setEditTag] = useState("");
  const [editNote, setEditNote] = useState("");
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);

  // Brief preview modal
  const [previewBrief, setPreviewBrief] = useState<SavedBriefItem | null>(null);

  // Settings forms
  const [displayName, setDisplayName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Admin sync
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    document.title = "Workspace";
  }, []);

  useEffect(() => {
    if (user) {
      setDisplayName(user.full_name);
    }
  }, [user]);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login?next=/workspace&intent=workspace");
    }
  }, [isLoading, user, router]);

  useEffect(() => {
    const allowed: WorkspaceTab[] =
      user?.role === "admin"
        ? ["saved", "watchlist", "views", "briefs", "settings", "admin"]
        : ["saved", "watchlist", "views", "briefs", "settings"];
    if (allowed.includes(urlTab)) {
      setActiveTab(urlTab);
    }
  }, [urlTab, user?.role]);

  const loadTabData = useCallback(
    async (tab: WorkspaceTab) => {
      if (!user) return;
      setLoadingTab(true);
      try {
        if (tab === "saved") {
          setSavedRecords(await listSavedRecords());
        } else if (tab === "watchlist") {
          setWatchlist(await listWatchedEntities());
        } else if (tab === "briefs") {
          setBriefs(await listSavedBriefs());
        } else if (tab === "settings") {
          setSessions(await listActiveSessions());
        } else if (tab === "views") {
          await refreshWorkspace();
        }
      } catch (err: any) {
        toast.error("Load Error", err?.detail || "Unable to load workspace data.");
      } finally {
        setLoadingTab(false);
      }
    },
    [user, refreshWorkspace]
  );

  useEffect(() => {
    if (user) {
      loadTabData(activeTab);
    }
  }, [user, activeTab, loadTabData]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && previewBrief) {
        setPreviewBrief(null);
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [previewBrief]);

  const switchTab = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    router.replace(`/workspace?${params.toString()}`, { scroll: false });
  };

  const uniqueTags = useMemo(() => {
    const set = new Set<string>(["All"]);
    savedRecords.forEach((s) => {
      if (s.matter_tag) set.add(s.matter_tag);
    });
    return Array.from(set);
  }, [savedRecords]);

  const filteredSaved = useMemo(() => {
    if (tagFilter === "All") return savedRecords;
    return savedRecords.filter((s) => s.matter_tag === tagFilter);
  }, [savedRecords, tagFilter]);

  const tabs = useMemo(() => {
    const base: { id: WorkspaceTab; label: string; icon: React.ElementType; badge?: number }[] = [
      { id: "saved", label: "Saved Orders", icon: Bookmark },
      {
        id: "watchlist",
        label: "Watchlist",
        icon: Bell,
        badge: unreadWatchlistCount > 0 ? unreadWatchlistCount : undefined,
      },
      { id: "views", label: "Saved Views", icon: Filter },
      { id: "briefs", label: "AI Briefs", icon: Sparkles },
      { id: "settings", label: "Settings", icon: Settings },
    ];
    if (user?.role === "admin") {
      base.push({ id: "admin", label: "Admin Ops", icon: Shield });
    }
    return base;
  }, [user?.role, unreadWatchlistCount]);

  // Handlers
  const handleStartEdit = (item: SavedRecordItem) => {
    setEditingId(item.record_id);
    setEditTag(item.matter_tag || "Saved");
    setEditNote(item.note || "");
  };

  const handleSaveNote = async (recordId: string) => {
    setSavingNoteId(recordId);
    try {
      const updated = await saveRecordToWorkspace(recordId, {
        matter_tag: editTag.trim() || "Saved",
        note: editNote.trim() || null,
      });
      setSavedRecords((prev) =>
        prev.map((s) => (s.record_id === recordId ? updated : s))
      );
      setEditingId(null);
      toast.success("Note Updated", "Your matter tag and private note were saved.");
    } catch (err: any) {
      toast.error("Save Failed", err?.detail || "Could not update note.");
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleRemoveSaved = async (recordId: string) => {
    try {
      await removeSavedRecord(recordId);
      setSavedRecords((prev) => prev.filter((s) => s.record_id !== recordId));
      await refreshWorkspace();
      toast.info("Removed", "Order removed from your saved workspace.");
    } catch (err: any) {
      toast.error("Error", err?.detail || "Could not remove saved order.");
    }
  };

  const handleMarkRead = async (entityId: string) => {
    try {
      await markEntityRead(entityId);
      setWatchlist((prev) =>
        prev.map((w) => (w.entity_id === entityId ? { ...w, new_orders_count: 0 } : w))
      );
      toast.success("Caught Up", "Marked all matching orders as read.");
    } catch (err: any) {
      toast.error("Error", err?.detail || "Could not mark watchlist as read.");
    }
  };

  const handleUnwatch = async (entityId: string) => {
    try {
      await unwatchEntityById(entityId);
      setWatchlist((prev) => prev.filter((w) => w.entity_id !== entityId));
      await refreshWorkspace();
      toast.info("Unfollowed", "Entity removed from your watchlist.");
    } catch (err: any) {
      toast.error("Error", err?.detail || "Could not unfollow entity.");
    }
  };

  const handleDeleteBrief = async (briefId: string) => {
    try {
      await deleteSavedBrief(briefId);
      setBriefs((prev) => prev.filter((b) => b.id !== briefId));
      await refreshWorkspace();
      if (previewBrief?.id === briefId) setPreviewBrief(null);
      toast.info("Deleted", "AI brief removed from your archive.");
    } catch (err: any) {
      toast.error("Error", err?.detail || "Could not delete brief.");
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (displayName.trim().length < 2) {
      toast.error("Invalid Name", "Display name must be at least 2 characters.");
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await updateUserProfile(displayName.trim());
      setUserProfile(updated);
      toast.success("Profile Updated", "Your display name has been saved.");
    } catch (err: any) {
      toast.error("Update Failed", err?.detail || "Could not update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Weak Password", "New password must be at least 8 characters.");
      return;
    }
    setChangingPassword(true);
    try {
      const res = await changeUserPassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setSessions(await listActiveSessions());
      toast.success("Password Updated", res.message);
    } catch (err: any) {
      toast.error("Update Failed", err?.detail || "Could not change password.");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleRevokeSession = async (session: SessionItem) => {
    try {
      await revokeUserSession(session.id);
      if (session.is_current) {
        await logout("/login");
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      toast.info("Session Revoked", "That device has been signed out.");
    } catch (err: any) {
      toast.error("Error", err?.detail || "Could not revoke session.");
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) {
      toast.error("Password Required", "Enter your password to confirm deletion.");
      return;
    }
    setDeletingAccount(true);
    try {
      await deleteUserAccount(deletePassword);
      setUserProfile(null);
      toast.info("Account Deleted", "Your account and workspace data were removed.");
      router.push("/");
    } catch (err: any) {
      toast.error("Deletion Failed", err?.detail || "Could not delete account.");
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleAdminSync = async (incremental: boolean) => {
    setIsSyncing(true);
    try {
      const res = await triggerSyncJob({
        adapter_key: "sebi_adjudication_orders",
        limit: 25,
        incremental,
      });
      toast.success("Sync Queued", `Job ${res.run_id.slice(0, 8)} initiated via admin session.`);
    } catch (err: any) {
      toast.error("Sync Failed", err?.detail || "Could not trigger sync.");
    } finally {
      setIsSyncing(false);
    }
  };

  if (isLoading || !user) {
    return (
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16 space-y-6">
        <div className="h-10 w-64 rounded-lg bg-brivo-mist animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-white border border-brivo-navy/10 animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-white border border-brivo-navy/10 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-14 sm:pb-20 space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-brivo-navy/10 pb-6">
        <div className="space-y-2">
          <Link
            href="/explorer"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-brivo-slate hover:text-brivo-navy transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Explorer</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-brivo-navy font-sans">
            Compliance <span className="font-serif italic font-normal">Workspace</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-brivo-slate">
            <span className="text-brivo-navy font-medium">{user.full_name}</span>
            <span>•</span>
            <span>{user.email}</span>
            <span
              className={`px-2 py-0.5 rounded uppercase text-xs font-medium border ${
                user.role === "admin"
                  ? "bg-blue-50 text-blue-700 border-blue-200"
                  : "bg-brivo-mist text-brivo-navy border-brivo-navy/10"
              }`}
            >
              {user.role}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => logout("/")}
          className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 border border-brivo-navy/15 hover:border-rose-200 text-xs font-mono text-brivo-navy hover:text-rose-700 inline-flex items-center gap-1.5 transition-all duration-150 ease-out active:scale-[0.98] cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-xl bg-white border border-brivo-navy/10 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-1">
          <span className="text-xs font-mono uppercase tracking-wider text-brivo-slate flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-brivo-cyan" />
            <span>Saved Orders</span>
          </span>
          <div className="text-2xl font-semibold text-brivo-navy tabular-nums">
            {savedRecordsCount}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-xl bg-white border border-brivo-navy/10 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-1">
          <span className="text-xs font-mono uppercase tracking-wider text-brivo-slate flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-brivo-cyan" />
            <span>Watched Entities</span>
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-brivo-navy tabular-nums">
              {watchedEntitiesCount}
            </span>
            {unreadWatchlistCount > 0 && (
              <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 tabular-nums">
                +{unreadWatchlistCount} new
              </span>
            )}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-xl bg-white border border-brivo-navy/10 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-1">
          <span className="text-xs font-mono uppercase tracking-wider text-brivo-slate flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-brivo-cyan" />
            <span>Saved Views</span>
          </span>
          <div className="text-2xl font-semibold text-brivo-navy tabular-nums">
            {savedViews.length}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-xl bg-white border border-brivo-navy/10 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-1">
          <span className="text-xs font-mono uppercase tracking-wider text-brivo-slate flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-brivo-cyan" />
            <span>AI Briefs</span>
          </span>
          <div className="text-2xl font-semibold text-brivo-navy tabular-nums">
            {savedBriefsCount}
          </div>
        </div>
      </div>

      {/* Sliding Pill Tab Bar */}
      <div className="overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="inline-flex items-center p-1 rounded-xl bg-brivo-mist border border-brivo-navy/10 gap-0.5 min-w-max">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`relative z-10 px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-cyan ${
                  isActive ? "text-white" : "text-brivo-slate hover:text-brivo-navy"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="workspace-active-tab"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-lg bg-brivo-navy shadow-xs -z-10"
                  />
                )}
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.5 rounded-full text-xs font-mono tabular-nums ${
                      isActive ? "bg-blue-500 text-white" : "bg-blue-100 text-blue-700"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="min-h-[260px]">
        {loadingTab ? (
          <div className="p-12 rounded-2xl bg-white border border-brivo-navy/10 flex items-center justify-center gap-2 text-xs font-mono text-brivo-slate">
            <Loader2 className="w-4 h-4 animate-spin text-brivo-cyan" />
            <span>Loading workspace...</span>
          </div>
        ) : (
          <>
            {/* TAB 1: SAVED ORDERS */}
            {activeTab === "saved" && (
              <div className="space-y-4">
                {uniqueTags.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {uniqueTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setTagFilter(tag)}
                        className={`px-3 py-1 rounded-lg text-xs font-mono border transition-colors cursor-pointer ${
                          tagFilter === tag
                            ? "bg-brivo-navy text-white border-brivo-navy"
                            : "bg-white text-brivo-slate border-brivo-navy/10 hover:text-brivo-navy"
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                )}

                {filteredSaved.length === 0 ? (
                  <div className="p-12 rounded-2xl bg-white border border-brivo-navy/10 text-center space-y-3">
                    <Bookmark className="w-7 h-7 text-brivo-slate/60 mx-auto" />
                    <h3 className="text-sm font-medium text-brivo-navy">No saved orders yet</h3>
                    <p className="text-xs text-brivo-slate max-w-sm mx-auto">
                      Bookmark any enforcement order from the Explorer or dossier page to organize it by matter tag with private analyst notes.
                    </p>
                    <Link
                      href="/explorer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brivo-navy text-white text-xs font-medium mt-1"
                    >
                      <span>Browse Explorer</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredSaved.map((item) => {
                      const isEditing = editingId === item.record_id;
                      return (
                        <div
                          key={item.id}
                          className="p-4 sm:p-5 rounded-xl bg-white border border-brivo-navy/10 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                                <span className="text-brivo-navy font-medium">
                                  {item.record.external_id}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/80">
                                  {item.matter_tag}
                                </span>
                                <span className="text-brivo-slate tabular-nums">
                                  {formatDate(item.record.published_date)}
                                </span>
                                <span className="text-brivo-navy font-medium tabular-nums">
                                  {item.record.amount
                                    ? formatINR(item.record.amount)
                                    : "Non-Monetary"}
                                </span>
                              </div>
                              <Link
                                href={`/explorer/${item.record_id}`}
                                className="block text-sm font-medium text-brivo-navy hover:text-brivo-cyan transition-colors"
                              >
                                {item.record.title}
                              </Link>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  isEditing ? setEditingId(null) : handleStartEdit(item)
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-brivo-navy/15 bg-brivo-paper hover:bg-white text-xs font-mono text-brivo-navy cursor-pointer"
                              >
                                {isEditing ? "Cancel" : item.note ? "Edit Note" : "Add Note"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveSaved(item.record_id)}
                                aria-label="Remove saved order"
                                className="p-1.5 rounded-lg border border-brivo-navy/10 text-brivo-slate hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {!isEditing && item.note && (
                            <div className="p-3 rounded-lg bg-brivo-paper border border-brivo-navy/10 text-xs text-brivo-navy leading-relaxed whitespace-pre-line">
                              {item.note}
                            </div>
                          )}

                          {isEditing && (
                            <div className="p-3.5 rounded-xl bg-brivo-paper border border-brivo-navy/15 space-y-3">
                              <div className="space-y-1">
                                <label
                                  htmlFor={`tag-${item.record_id}`}
                                  className="text-xs font-mono uppercase tracking-wider text-brivo-slate"
                                >
                                  Matter Tag
                                </label>
                                <input
                                  id={`tag-${item.record_id}`}
                                  type="text"
                                  value={editTag}
                                  onChange={(e) => setEditTag(e.target.value)}
                                  maxLength={80}
                                  placeholder="e.g. Insider Trading DD"
                                  className="w-full sm:w-64 h-9 px-3 rounded-lg bg-white border border-brivo-navy/15 text-base sm:text-xs text-brivo-navy outline-none focus:border-brivo-cyan focus:ring-2 focus:ring-brivo-cyan/20"
                                />
                              </div>
                              <div className="space-y-1">
                                <label
                                  htmlFor={`note-${item.record_id}`}
                                  className="text-xs font-mono uppercase tracking-wider text-brivo-slate"
                                >
                                  Private Analyst Note
                                </label>
                                <textarea
                                  id={`note-${item.record_id}`}
                                  rows={3}
                                  value={editNote}
                                  onChange={(e) => setEditNote(e.target.value)}
                                  maxLength={4000}
                                  placeholder="Key precedent takeaway, client relevance, follow-up action..."
                                  className="w-full p-3 rounded-lg bg-white border border-brivo-navy/15 text-base sm:text-xs text-brivo-navy outline-none focus:border-brivo-cyan focus:ring-2 focus:ring-brivo-cyan/20"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={savingNoteId === item.record_id}
                                onClick={() => handleSaveNote(item.record_id)}
                                className="px-3.5 py-1.5 rounded-lg bg-brivo-navy text-white text-xs font-medium inline-flex items-center gap-1.5 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                              >
                                {savingNoteId === item.record_id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                <span>Save Note</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: WATCHLIST */}
            {activeTab === "watchlist" && (
              <div className="space-y-4">
                <div className="px-3.5 py-2.5 rounded-xl bg-brivo-mist/80 border border-brivo-navy/10 text-xs text-brivo-slate flex items-center justify-between gap-2">
                  <span>In-app match badges update automatically as new orders are ingested. Email alert digests are coming soon.</span>
                </div>

                {watchlist.length === 0 ? (
                  <div className="p-12 rounded-2xl bg-white border border-brivo-navy/10 text-center space-y-3">
                    <Bell className="w-7 h-7 text-brivo-slate/60 mx-auto" />
                    <h3 className="text-sm font-medium text-brivo-navy">Your watchlist is empty</h3>
                    <p className="text-xs text-brivo-slate max-w-sm mx-auto">
                      Open any entity profile and click Follow Entity to monitor newly linked enforcement orders here.
                    </p>
                    <Link
                      href="/entities"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brivo-navy text-white text-xs font-medium mt-1"
                    >
                      <span>Browse Entities</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {watchlist.map((item) => (
                      <div
                        key={item.id}
                        className="p-4 sm:p-5 rounded-xl bg-white border border-brivo-navy/10 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/entities/${item.entity_id}`}
                                className="inline-flex items-center gap-2 text-sm font-medium text-brivo-navy hover:text-brivo-cyan transition-colors"
                              >
                                <Building2 className="w-4 h-4 text-brivo-slate" />
                                <span>{item.name}</span>
                              </Link>
                              <span className="text-xs font-mono uppercase px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/10 text-brivo-slate">
                                {item.entity_type}
                              </span>
                              {item.new_orders_count > 0 && (
                                <span className="text-xs font-mono px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 tabular-nums">
                                  {item.new_orders_count} new
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-brivo-slate tabular-nums">
                              <span>{item.record_count} orders</span>
                              <span>•</span>
                              <span>Exposure: {formatINR(item.total_penalty_amount)}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {item.new_orders_count > 0 && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(item.entity_id)}
                                className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-mono text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCheck className="w-3.5 h-3.5" />
                                <span>Mark Read</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleUnwatch(item.entity_id)}
                              className="px-2.5 py-1.5 rounded-lg border border-brivo-navy/15 bg-white hover:bg-rose-50 hover:border-rose-200 text-xs font-mono text-brivo-slate hover:text-rose-700 cursor-pointer"
                            >
                              Unfollow
                            </button>
                          </div>
                        </div>

                        {item.recent_matches.length > 0 && (
                          <div className="pt-2 border-t border-brivo-navy/5 space-y-1.5">
                            {item.recent_matches.slice(0, 3).map((rec) => (
                              <Link
                                key={rec.id}
                                href={`/explorer/${rec.id}`}
                                className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-brivo-paper transition-colors text-xs"
                              >
                                <span className="text-brivo-navy truncate">{rec.title}</span>
                                <span className="font-mono text-brivo-slate shrink-0 tabular-nums">
                                  {formatDate(rec.published_date)}
                                </span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: SAVED VIEWS */}
            {activeTab === "views" && (
              <div className="space-y-4">
                {savedViews.length === 0 ? (
                  <div className="p-12 rounded-2xl bg-white border border-brivo-navy/10 text-center space-y-3">
                    <Filter className="w-7 h-7 text-brivo-slate/60 mx-auto" />
                    <h3 className="text-sm font-medium text-brivo-navy">No saved filter views</h3>
                    <p className="text-xs text-brivo-slate max-w-sm mx-auto">
                      Apply filters in the Explorer and click Save View to add one-click presets here and inside Ctrl/⌘ + K.
                    </p>
                    <Link
                      href="/explorer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brivo-navy text-white text-xs font-medium mt-1"
                    >
                      <span>Open Explorer</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {savedViews.map((view) => (
                      <div
                        key={view.id}
                        className="p-4 sm:p-5 rounded-xl bg-white border border-brivo-navy/10 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-medium text-brivo-navy">{view.name}</h3>
                            <button
                              type="button"
                              aria-label={`Delete view ${view.name}`}
                              onClick={() => removeSavedViewById(view.id)}
                              className="p-1 rounded-md text-brivo-slate hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(view.filters).map(([k, v]) => (
                              <span
                                key={k}
                                className="px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/10 text-xs font-mono text-brivo-slate"
                              >
                                {k}: <span className="text-brivo-navy">{v}</span>
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-brivo-navy/5">
                          <span className="text-xs font-mono text-brivo-slate/80">
                            Synced in Ctrl/⌘ + K
                          </span>
                          <Link
                            href={buildExplorerUrl(view.filters)}
                            className="inline-flex items-center gap-1 text-xs font-mono text-brivo-navy hover:text-brivo-cyan font-medium"
                          >
                            <span>Open View</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: AI BRIEFS */}
            {activeTab === "briefs" && (
              <div className="space-y-4">
                {briefs.length === 0 ? (
                  <div className="p-12 rounded-2xl bg-white border border-brivo-navy/10 text-center space-y-3">
                    <Sparkles className="w-7 h-7 text-brivo-slate/60 mx-auto" />
                    <h3 className="text-sm font-medium text-brivo-navy">No archived AI briefs</h3>
                    <p className="text-xs text-brivo-slate max-w-sm mx-auto">
                      Generate a synthesis report in the AI Legal Risk Brief modal and click Save Brief to keep a permanent snapshot.
                    </p>
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new Event("krio-open-ai-modal"))}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brivo-navy text-white text-xs font-medium mt-1 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                      <span>Open AI Brief</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {briefs.map((brief) => {
                      const risk = brief.snapshot?.risk_level || "LOW";
                      const riskClasses =
                        risk === "HIGH"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : risk === "MEDIUM" || risk === "MODERATE"
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200";
                      return (
                        <div
                          key={brief.id}
                          className="p-4 sm:p-5 rounded-xl bg-white border border-brivo-navy/10 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-3 flex flex-col justify-between"
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs font-mono">
                              <span className={`px-2 py-0.5 rounded border uppercase ${riskClasses}`}>
                                {risk}
                              </span>
                              <span className="text-brivo-slate tabular-nums">
                                {formatDate(brief.created_at)}
                              </span>
                            </div>
                            <h3 className="text-sm font-medium text-brivo-navy line-clamp-2">
                              {brief.title}
                            </h3>
                            <p className="text-xs text-brivo-slate line-clamp-2 leading-relaxed">
                              {brief.snapshot?.executive_summary}
                            </p>
                          </div>

                          <div className="flex items-center justify-between pt-2.5 border-t border-brivo-navy/5 gap-2">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPreviewBrief(brief)}
                                className="px-2.5 py-1.5 rounded-lg bg-brivo-navy text-white text-xs font-medium cursor-pointer"
                              >
                                View Brief
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await generateSynthesisPdfReport(
                                    brief.snapshot,
                                    brief.query || brief.title
                                  );
                                  toast.success("PDF Exported", "Saved brief downloaded.");
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-brivo-navy/15 text-xs font-mono text-brivo-navy hover:bg-brivo-paper inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>PDF</span>
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label={`Delete brief ${brief.title}`}
                              onClick={() => handleDeleteBrief(brief.id)}
                              className="p-1.5 rounded-lg text-brivo-slate hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: SETTINGS & SESSION MANAGER */}
            {activeTab === "settings" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Profile */}
                <form
                  onSubmit={handleUpdateProfile}
                  className="p-5 sm:p-6 rounded-2xl bg-white border border-brivo-navy/10 space-y-4"
                >
                  <h3 className="text-sm font-medium text-brivo-navy">Account Profile</h3>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="settings-name"
                      className="block text-xs font-mono uppercase tracking-wider text-brivo-slate"
                    >
                      Display Name
                    </label>
                    <input
                      id="settings-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-brivo-paper border border-brivo-navy/15 text-base sm:text-sm text-brivo-navy outline-none focus:bg-white focus:border-brivo-cyan focus:ring-2 focus:ring-brivo-cyan/20"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="block text-xs font-mono uppercase tracking-wider text-brivo-slate">
                      Email Address
                    </span>
                    <div className="h-10 px-3 rounded-xl bg-brivo-mist/60 border border-brivo-navy/10 flex items-center text-sm text-brivo-slate">
                      {user.email}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="px-4 py-2 rounded-xl bg-brivo-navy text-white text-xs font-medium inline-flex items-center gap-1.5 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  >
                    {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Profile</span>
                  </button>
                </form>

                {/* Change Password */}
                <form
                  onSubmit={handleChangePassword}
                  className="p-5 sm:p-6 rounded-2xl bg-white border border-brivo-navy/10 space-y-4"
                >
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-medium text-brivo-navy">Change Password</h3>
                    <p className="text-xs text-brivo-slate">
                      Updating your password signs out all other active devices.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="settings-current-pw"
                      className="block text-xs font-mono uppercase tracking-wider text-brivo-slate"
                    >
                      Current Password
                    </label>
                    <input
                      id="settings-current-pw"
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-brivo-paper border border-brivo-navy/15 text-base sm:text-sm text-brivo-navy outline-none focus:bg-white focus:border-brivo-cyan focus:ring-2 focus:ring-brivo-cyan/20"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="settings-new-pw"
                      className="block text-xs font-mono uppercase tracking-wider text-brivo-slate"
                    >
                      New Password (min. 8 chars)
                    </label>
                    <input
                      id="settings-new-pw"
                      type="password"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-brivo-paper border border-brivo-navy/15 text-base sm:text-sm text-brivo-navy outline-none focus:bg-white focus:border-brivo-cyan focus:ring-2 focus:ring-brivo-cyan/20"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={changingPassword}
                    className="px-4 py-2 rounded-xl bg-brivo-navy text-white text-xs font-medium inline-flex items-center gap-1.5 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  >
                    {changingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Update Password</span>
                  </button>
                </form>

                {/* Active Sessions */}
                <div className="p-5 sm:p-6 rounded-2xl bg-white border border-brivo-navy/10 space-y-4 lg:col-span-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium text-brivo-navy">Active Sessions</h3>
                    <span className="text-xs font-mono text-brivo-slate tabular-nums">
                      {sessions.length} active
                    </span>
                  </div>
                  <div className="divide-y divide-brivo-navy/5 border border-brivo-navy/10 rounded-xl overflow-hidden">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="px-4 py-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <Monitor className="w-4 h-4 text-brivo-slate shrink-0" />
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2 font-medium text-brivo-navy">
                              <span>{formatUserAgent(s.user_agent)}</span>
                              {s.is_current && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-xs">
                                  CURRENT
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-brivo-slate tabular-nums">
                              Signed in {formatDate(s.created_at)} • Expires{" "}
                              {formatDate(s.expires_at)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(s)}
                          className="self-start sm:self-auto px-3 py-1.5 rounded-lg border border-brivo-navy/15 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 font-mono text-brivo-slate transition-colors cursor-pointer"
                        >
                          {s.is_current ? "Sign Out" : "Revoke"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Danger Zone */}
                <form
                  onSubmit={handleDeleteAccount}
                  className="p-5 sm:p-6 rounded-2xl bg-rose-50/50 border border-rose-200 space-y-4 lg:col-span-2"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-medium text-rose-900">Delete Account</h3>
                      <p className="text-xs text-rose-700">
                        Permanently removes your account, saved orders, notes, watchlist, saved views, and archived AI briefs.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      id="delete-account-pw"
                      aria-label="Confirm password to delete account"
                      type="password"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder="Enter your password to confirm"
                      className="flex-1 sm:max-w-xs h-10 px-3 rounded-xl bg-white border border-rose-200 text-base sm:text-sm text-brivo-navy outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
                    />
                    <button
                      type="submit"
                      disabled={deletingAccount}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      {deletingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Delete Account</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* TAB 6: ADMIN OPS */}
            {activeTab === "admin" && user.role === "admin" && (
              <div className="p-6 rounded-2xl bg-white border border-brivo-navy/10 space-y-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-medium text-brivo-navy flex items-center gap-2">
                    <Shield className="w-4 h-4 text-brivo-cyan" />
                    <span>Administrator Ingestion Controls</span>
                  </h3>
                  <p className="text-xs text-brivo-slate">
                    Authenticated via your HttpOnly administrator session cookie—no client-side API key needed.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => handleAdminSync(true)}
                    className="px-4 py-2.5 rounded-xl bg-brivo-navy text-white text-xs font-medium inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {isSyncing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-blue-400" />
                    )}
                    <span>Run Incremental SEBI Sync</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => handleAdminSync(false)}
                    className="px-4 py-2.5 rounded-xl bg-white border border-brivo-navy/15 hover:bg-brivo-paper text-brivo-navy text-xs font-medium inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Run Full Sync</span>
                  </button>
                  <Link
                    href="/jobs"
                    className="px-4 py-2.5 rounded-xl bg-brivo-paper border border-brivo-navy/10 hover:border-brivo-navy/25 text-brivo-navy text-xs font-mono inline-flex items-center gap-1.5"
                  >
                    <span>Open Job Logs →</span>
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Saved AI Brief Preview Modal */}
      <AnimatePresence>
        {previewBrief && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setPreviewBrief(null)}
              className="fixed inset-0 bg-brivo-navy/35 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-2xl max-h-[82vh] overflow-y-auto rounded-2xl bg-white border border-brivo-navy/10 shadow-2xl p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-4 border-b border-brivo-navy/10 pb-4">
                <div className="space-y-1">
                  <span className="text-xs font-mono uppercase text-brivo-slate">
                    Archived AI Brief • {previewBrief.mode}
                  </span>
                  <h2 className="text-lg font-medium text-brivo-navy">{previewBrief.title}</h2>
                </div>
                <button
                  type="button"
                  aria-label="Close brief preview"
                  onClick={() => setPreviewBrief(null)}
                  className="p-1.5 rounded-lg text-brivo-slate hover:text-brivo-navy hover:bg-brivo-paper cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-sm text-brivo-navy leading-relaxed">
                <p>{previewBrief.snapshot?.executive_summary}</p>
                {previewBrief.snapshot?.compliance_takeaways?.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <h4 className="text-xs font-mono uppercase tracking-wider text-brivo-slate">
                      Compliance Takeaways
                    </h4>
                    <ul className="list-disc list-inside space-y-1 text-xs text-brivo-navy">
                      {previewBrief.snapshot.compliance_takeaways.map((t, idx) => (
                        <li key={idx}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-brivo-navy/10">
                <button
                  type="button"
                  onClick={async () => {
                    await generateSynthesisPdfReport(
                      previewBrief.snapshot,
                      previewBrief.query || previewBrief.title
                    );
                    toast.success("PDF Exported", "Saved brief downloaded.");
                  }}
                  className="px-4 py-2 rounded-xl bg-brivo-navy text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export PDF</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
