import React, { Suspense } from "react";
import { WorkspaceView } from "@/components/workspace/WorkspaceView";

export const metadata = {
  title: "Workspace",
  description: "Manage your saved SEBI orders, entity watchlist, filter views, and AI briefs.",
};

export default function WorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16">
          <div className="h-64 rounded-2xl bg-white border border-brivo-navy/10 animate-pulse" />
        </div>
      }
    >
      <WorkspaceView />
    </Suspense>
  );
}
