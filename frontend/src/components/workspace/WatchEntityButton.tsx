"use client";

import React, { useState } from "react";
import { Bell, BellRing, Loader2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";

interface WatchEntityButtonProps {
  entityId: string;
  entityName: string;
  className?: string;
}

export function WatchEntityButton({
  entityId,
  entityName,
  className = "",
}: WatchEntityButtonProps) {
  const { watchedEntityIds, toggleWatchEntity } = useAuth();
  const [busy, setBusy] = useState(false);
  const isWatching = watchedEntityIds.has(entityId);

  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await toggleWatchEntity(entityId, entityName);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      aria-pressed={isWatching}
      className={`px-3.5 py-2 rounded-xl border text-xs font-mono font-medium inline-flex items-center gap-2 transition-all duration-150 ease-out shadow-xs active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-cyan focus-visible:ring-offset-2 cursor-pointer disabled:opacity-50 ${
        isWatching
          ? "bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100"
          : "bg-brivo-navy hover:bg-[#131b2d] border-brivo-navy text-white"
      } ${className}`}
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : isWatching ? (
        <BellRing className="w-3.5 h-3.5 text-blue-600" />
      ) : (
        <Bell className="w-3.5 h-3.5 text-blue-400" />
      )}
      <span>{isWatching ? "Watching Entity" : "Watch Entity"}</span>
    </button>
  );
}
