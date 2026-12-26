"use client";

import React, { useState } from "react";
import { Bookmark, Check, Loader2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";

interface SaveRecordButtonProps {
  recordId: string;
  title?: string;
  variant?: "compact" | "icon";
  className?: string;
}

export function SaveRecordButton({
  recordId,
  title,
  variant = "compact",
  className = "",
}: SaveRecordButtonProps) {
  const { savedRecordIds, toggleSaveRecord } = useAuth();
  const [busy, setBusy] = useState(false);
  const isSaved = savedRecordIds.has(recordId);

  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      await toggleSaveRecord(recordId, { title });
    } finally {
      setBusy(false);
    }
  };

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        aria-label={isSaved ? "Remove order bookmark" : "Bookmark order"}
        aria-pressed={isSaved}
        title={isSaved ? "Saved in Workspace (click to remove)" : "Save to Workspace"}
        className={`p-1.5 rounded-lg border transition-colors duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-cyan focus-visible:ring-offset-1 cursor-pointer disabled:opacity-50 ${
          isSaved
            ? "bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100"
            : "bg-white border-brivo-navy/10 text-brivo-slate hover:text-brivo-navy hover:bg-brivo-paper"
        } ${className}`}
      >
        {busy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Bookmark className={`w-3.5 h-3.5 ${isSaved ? "fill-current" : ""}`} />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      aria-pressed={isSaved}
      className={`px-3 py-1.5 rounded-lg border text-xs font-mono inline-flex items-center gap-1.5 transition-all duration-150 ease-out shadow-xs active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brivo-cyan focus-visible:ring-offset-2 cursor-pointer disabled:opacity-50 ${
        isSaved
          ? "bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100"
          : "bg-white hover:bg-brivo-paper border-brivo-navy/15 text-brivo-navy hover:border-brivo-cyan"
      } ${className}`}
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : isSaved ? (
        <Check className="w-3.5 h-3.5 text-blue-600" />
      ) : (
        <Bookmark className="w-3.5 h-3.5 text-brivo-slate" />
      )}
      <span>{isSaved ? "Saved" : "Save"}</span>
    </button>
  );
}
