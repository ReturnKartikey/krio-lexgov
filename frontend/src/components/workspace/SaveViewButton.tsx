"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Filter, Loader2, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { toast } from "@/lib/toast";

interface SaveViewButtonProps {
  filters: Record<string, string>;
}

export function SaveViewButton({ filters }: SaveViewButtonProps) {
  const { user, addSavedView, redirectToLogin } = useAuth();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    if (open) {
      document.addEventListener("mousedown", onOutside);
      document.addEventListener("keydown", onEsc);
    }
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const handleOpen = () => {
    if (!user) {
      redirectToLogin("save_view");
      return;
    }
    setOpen((prev) => !prev);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (clean.length < 2) {
      toast.error("Name Required", "Enter a short name for this filter view.");
      return;
    }
    setSaving(true);
    try {
      await addSavedView(clean, filters);
      setName("");
      setOpen(false);
    } catch (err: any) {
      toast.error("Save Failed", err?.detail || "Could not save filter view.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onMouseDown={(e) => {
          if (e.button === 0) {
            e.preventDefault();
            handleOpen();
          }
        }}
        onClick={(e) => {
          if (e.detail === 0) handleOpen();
        }}
        className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-mono text-blue-700 inline-flex items-center gap-1 transition-colors duration-150 ease-out active:scale-[0.98] cursor-pointer"
      >
        <Filter className="w-3 h-3" />
        <span>Save View</span>
      </button>

      {open && (
        <form
          onSubmit={handleSubmit}
          className="absolute right-0 mt-2 w-64 p-3 rounded-xl bg-white border border-brivo-navy/15 shadow-xl z-40 space-y-2.5"
          style={{ transformOrigin: "top right" }}
        >
          <div className="flex items-center justify-between">
            <label
              htmlFor="save-view-name"
              className="text-xs font-mono uppercase tracking-wider text-brivo-slate"
            >
              Save to Ctrl+K
            </label>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close save view popover"
              className="text-brivo-slate hover:text-brivo-navy cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            id="save-view-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            placeholder="e.g. MH Crores Adj Orders"
            className="w-full h-9 px-2.5 rounded-lg bg-brivo-paper border border-brivo-navy/15 text-base sm:text-xs text-brivo-navy outline-none focus:bg-white focus:border-brivo-cyan focus:ring-2 focus:ring-brivo-cyan/20"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full h-8 rounded-lg bg-brivo-navy text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Check className="w-3 h-3" />
            )}
            <span>Save Filter View</span>
          </button>
        </form>
      )}
    </div>
  );
}
