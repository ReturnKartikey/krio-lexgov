"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  createSavedBrief,
  createSavedView,
  deleteSavedView,
  getCurrentUser,
  getWorkspaceSummary,
  loginWithPassword,
  logoutSession,
  markWatchedEntityRead,
  registerAccount,
  removeSavedRecord,
  saveRecordToWorkspace,
  unwatchEntityById,
  watchEntityById,
} from "@/lib/api";
import {
  LoginPayload,
  RegisterPayload,
  SavedViewItem,
  SynthesisResponse,
  UserProfile,
} from "@/lib/types";
import { toast } from "@/lib/toast";

export function sanitizeNextPath(raw: string | null | undefined, fallback = "/workspace"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (trimmed.startsWith("/login")) return fallback;
  return trimmed;
}

export type LoginIntent =
  | "bookmark"
  | "watch"
  | "save_view"
  | "save_brief"
  | "workspace"
  | "admin"
  | string;

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  savedRecordIds: Set<string>;
  watchedEntityIds: Set<string>;
  savedViews: SavedViewItem[];
  savedRecordsCount: number;
  watchedEntitiesCount: number;
  savedBriefsCount: number;
  unreadWatchlistCount: number;
  login: (payload: LoginPayload) => Promise<UserProfile>;
  register: (payload: RegisterPayload) => Promise<UserProfile>;
  logout: (redirectTo?: string) => Promise<void>;
  refreshUser: () => Promise<UserProfile | null>;
  refreshWorkspace: () => Promise<void>;
  setUserProfile: (next: UserProfile | null) => void;
  redirectToLogin: (intent?: LoginIntent, nextPath?: string) => void;
  toggleSaveRecord: (
    recordId: string,
    opts?: { matter_tag?: string; note?: string | null; title?: string }
  ) => Promise<boolean>;
  toggleWatchEntity: (entityId: string, entityName?: string) => Promise<boolean>;
  markEntityRead: (entityId: string) => Promise<void>;
  addSavedView: (name: string, filters: Record<string, string>) => Promise<SavedViewItem | null>;
  removeSavedViewById: (viewId: string) => Promise<void>;
  saveBriefSnapshot: (payload: {
    title: string;
    query: string;
    mode: string;
    snapshot: SynthesisResponse;
  }) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [savedRecordIds, setSavedRecordIds] = useState<Set<string>>(() => new Set());
  const [watchedEntityIds, setWatchedEntityIds] = useState<Set<string>>(() => new Set());
  const [savedViews, setSavedViews] = useState<SavedViewItem[]>([]);
  const [savedRecordsCount, setSavedRecordsCount] = useState(0);
  const [watchedEntitiesCount, setWatchedEntitiesCount] = useState(0);
  const [savedBriefsCount, setSavedBriefsCount] = useState(0);
  const [unreadWatchlistCount, setUnreadWatchlistCount] = useState(0);

  const clearWorkspaceState = useCallback(() => {
    setSavedRecordIds(new Set());
    setWatchedEntityIds(new Set());
    setSavedViews([]);
    setSavedRecordsCount(0);
    setWatchedEntitiesCount(0);
    setSavedBriefsCount(0);
    setUnreadWatchlistCount(0);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const summary = await getWorkspaceSummary();
      setSavedRecordIds(new Set(summary.saved_record_ids));
      setWatchedEntityIds(new Set(summary.watched_entity_ids));
      setSavedViews(summary.saved_views || []);
      setSavedRecordsCount(summary.saved_records_count);
      setWatchedEntitiesCount(summary.watched_entities_count);
      setSavedBriefsCount(summary.saved_briefs_count);
      setUnreadWatchlistCount(summary.unread_watchlist_count);
    } catch {
      // Non-fatal: keep existing UI responsive
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const profile = await getCurrentUser();
      setUser(profile);
      await refreshWorkspace();
      return profile;
    } catch {
      setUser(null);
      clearWorkspaceState();
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [clearWorkspaceState, refreshWorkspace]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const redirectToLogin = useCallback(
    (intent?: LoginIntent, nextPath?: string) => {
      const current =
        nextPath ||
        (typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : "/workspace");
      const params = new URLSearchParams();
      params.set("next", sanitizeNextPath(current, "/workspace"));
      if (intent) params.set("intent", intent);
      router.push(`/login?${params.toString()}`);
    },
    [router]
  );

  const login = useCallback(
    async (payload: LoginPayload): Promise<UserProfile> => {
      const profile = await loginWithPassword(payload);
      setUser(profile);
      await refreshWorkspace();
      return profile;
    },
    [refreshWorkspace]
  );

  const register = useCallback(
    async (payload: RegisterPayload): Promise<UserProfile> => {
      const profile = await registerAccount(payload);
      setUser(profile);
      await refreshWorkspace();
      return profile;
    },
    [refreshWorkspace]
  );

  const logout = useCallback(
    async (redirectTo?: string) => {
      try {
        await logoutSession();
      } catch {
        // Proceed clearing client state
      }
      setUser(null);
      clearWorkspaceState();
      toast.info("Signed Out", "Your session has been revoked securely.");
      if (redirectTo) {
        router.push(redirectTo);
      }
    },
    [clearWorkspaceState, router]
  );

  const toggleSaveRecord = useCallback(
    async (
      recordId: string,
      opts?: { matter_tag?: string; note?: string | null; title?: string }
    ): Promise<boolean> => {
      if (!user) {
        redirectToLogin("bookmark");
        return false;
      }

      const wasSaved = savedRecordIds.has(recordId);
      setSavedRecordIds((prev) => {
        const next = new Set(prev);
        if (wasSaved) next.delete(recordId);
        else next.add(recordId);
        return next;
      });
      setSavedRecordsCount((prev) => Math.max(0, prev + (wasSaved ? -1 : 1)));

      try {
        if (wasSaved) {
          await removeSavedRecord(recordId);
          toast.info("Removed", "Order removed from your saved workspace.");
          return false;
        }
        await saveRecordToWorkspace(recordId, {
          matter_tag: opts?.matter_tag || "Saved",
          note: opts?.note ?? null,
        });
        toast.success(
          "Saved to Workspace",
          opts?.title ? `Bookmarked ${opts.title.slice(0, 48)}` : "Order bookmarked with provenance."
        );
        return true;
      } catch (err: any) {
        // Roll back optimistic state
        setSavedRecordIds((prev) => {
          const next = new Set(prev);
          if (wasSaved) next.add(recordId);
          else next.delete(recordId);
          return next;
        });
        setSavedRecordsCount((prev) => Math.max(0, prev + (wasSaved ? 1 : -1)));
        toast.error("Action Failed", err?.detail || "Could not update bookmark.");
        return wasSaved;
      }
    },
    [user, savedRecordIds, redirectToLogin]
  );

  const toggleWatchEntity = useCallback(
    async (entityId: string, entityName?: string): Promise<boolean> => {
      if (!user) {
        redirectToLogin("watch");
        return false;
      }

      const wasWatching = watchedEntityIds.has(entityId);
      setWatchedEntityIds((prev) => {
        const next = new Set(prev);
        if (wasWatching) next.delete(entityId);
        else next.add(entityId);
        return next;
      });
      setWatchedEntitiesCount((prev) => Math.max(0, prev + (wasWatching ? -1 : 1)));

      try {
        if (wasWatching) {
          await unwatchEntityById(entityId);
          toast.info("Unfollowed", entityName ? `Stopped watching ${entityName}.` : "Entity removed from watchlist.");
          await refreshWorkspace();
          return false;
        }
        await watchEntityById(entityId);
        toast.success(
          "Added to Watchlist",
          entityName
            ? `Tracking new enforcement orders for ${entityName}.`
            : "You'll see new matching orders in your workspace."
        );
        return true;
      } catch (err: any) {
        setWatchedEntityIds((prev) => {
          const next = new Set(prev);
          if (wasWatching) next.add(entityId);
          else next.delete(entityId);
          return next;
        });
        setWatchedEntitiesCount((prev) => Math.max(0, prev + (wasWatching ? 1 : -1)));
        toast.error("Action Failed", err?.detail || "Could not update watchlist.");
        return wasWatching;
      }
    },
    [user, watchedEntityIds, redirectToLogin, refreshWorkspace]
  );

  const markEntityRead = useCallback(
    async (entityId: string) => {
      await markWatchedEntityRead(entityId);
      await refreshWorkspace();
    },
    [refreshWorkspace]
  );

  const addSavedView = useCallback(
    async (name: string, filters: Record<string, string>): Promise<SavedViewItem | null> => {
      if (!user) {
        redirectToLogin("save_view");
        return null;
      }
      const created = await createSavedView(name, filters);
      setSavedViews((prev) => [created, ...prev]);
      toast.success("View Saved", `Available in Workspace and Ctrl/⌘ + K as "${created.name}".`);
      return created;
    },
    [user, redirectToLogin]
  );

  const removeSavedViewById = useCallback(async (viewId: string) => {
    await deleteSavedView(viewId);
    setSavedViews((prev) => prev.filter((v) => v.id !== viewId));
    toast.info("View Removed", "Deleted from your saved views.");
  }, []);

  const saveBriefSnapshot = useCallback(
    async (payload: {
      title: string;
      query: string;
      mode: string;
      snapshot: SynthesisResponse;
    }): Promise<boolean> => {
      if (!user) {
        redirectToLogin("save_brief");
        return false;
      }
      await createSavedBrief(payload);
      setSavedBriefsCount((prev) => prev + 1);
      toast.success("AI Brief Saved", "Archived in your Workspace for instant re-open & PDF export.");
      return true;
    },
    [user, redirectToLogin]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      savedRecordIds,
      watchedEntityIds,
      savedViews,
      savedRecordsCount,
      watchedEntitiesCount,
      savedBriefsCount,
      unreadWatchlistCount,
      login,
      register,
      logout,
      refreshUser,
      refreshWorkspace,
      setUserProfile: setUser,
      redirectToLogin,
      toggleSaveRecord,
      toggleWatchEntity,
      markEntityRead,
      addSavedView,
      removeSavedViewById,
      saveBriefSnapshot,
    }),
    [
      user,
      isLoading,
      savedRecordIds,
      watchedEntityIds,
      savedViews,
      savedRecordsCount,
      watchedEntitiesCount,
      savedBriefsCount,
      unreadWatchlistCount,
      login,
      register,
      logout,
      refreshUser,
      refreshWorkspace,
      redirectToLogin,
      toggleSaveRecord,
      toggleWatchEntity,
      markEntityRead,
      addSavedView,
      removeSavedViewById,
      saveBriefSnapshot,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const FALLBACK_AUTH: AuthContextValue = {
  user: null,
  isLoading: false,
  savedRecordIds: new Set(),
  watchedEntityIds: new Set(),
  savedViews: [],
  savedRecordsCount: 0,
  watchedEntitiesCount: 0,
  savedBriefsCount: 0,
  unreadWatchlistCount: 0,
  login: async () => {
    throw new Error("AuthProvider missing");
  },
  register: async () => {
    throw new Error("AuthProvider missing");
  },
  logout: async () => {},
  refreshUser: async () => null,
  refreshWorkspace: async () => {},
  setUserProfile: () => {},
  redirectToLogin: () => {},
  toggleSaveRecord: async () => false,
  toggleWatchEntity: async () => false,
  markEntityRead: async () => {},
  addSavedView: async () => null,
  removeSavedViewById: async () => {},
  saveBriefSnapshot: async () => false,
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext) || FALLBACK_AUTH;
}
