import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Calendar,
  Scale,
  Hash,
  Clock,
  ExternalLink,
  ChevronRight,
  User,
} from "lucide-react";
import { getEntityDetail } from "@/lib/api";
import { formatINR, formatDate } from "@/lib/utils";
import { WatchEntityButton } from "@/components/workspace/WatchEntityButton";

interface PageProps {
  params: { id: string };
}

export async function generateMetadata({ params }: PageProps) {
  try {
    const entity = await getEntityDetail(params.id);
    if (!entity) return { title: "Entity Not Found" };
    return {
      title: `${entity.name} — Entity Profile`,
    };
  } catch {
    return { title: "Entity Profile" };
  }
}

export const revalidate = 0;

export default async function EntityDetailPage({ params }: PageProps) {
  let entity;
  try {
    entity = await getEntityDetail(params.id);
  } catch (err) {
    notFound();
  }

  if (!entity) {
    notFound();
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-10 sm:pb-16 space-y-6 sm:space-y-8">
      {/* Back button */}
      <div className="flex items-center justify-between border-b border-brivo-navy/10 pb-4">
        <Link
          href="/entities"
          className="text-xs font-mono text-brivo-slate hover:text-brivo-navy transition-colors flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Entity Directory</span>
        </Link>
        <span className="font-mono text-[0.65rem] px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-brivo-slate uppercase">
          Entity Dossier
        </span>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-3 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[0.65rem] px-2 py-0.5 rounded bg-brivo-mist border border-brivo-cyan/30 text-brivo-navy uppercase font-medium">
              {entity.entity_type}
            </span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-light tracking-tight text-brivo-navy flex items-center gap-3 font-sans break-words">
            {entity.entity_type === "individual" ? (
              <User className="w-7 h-7 sm:w-8 sm:h-8 text-brivo-navy shrink-0" />
            ) : (
              <Building2 className="w-7 h-7 sm:w-8 sm:h-8 text-brivo-navy shrink-0" />
            )}
            <span>{entity.name}</span>
          </h1>

          <p className="text-xs font-mono text-brivo-slate break-all">
            Normalized Identifier: <code className="text-brivo-navy bg-brivo-paper border border-brivo-navy/10 px-1.5 py-0.5 rounded">{entity.normalized_name}</code>
          </p>
        </div>

        <WatchEntityButton entityId={entity.id} entityName={entity.name} className="self-start shrink-0" />
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="p-3.5 sm:p-5 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-1 shadow-sm">
          <span className="text-[0.65rem] font-mono text-brivo-slate uppercase">Total Orders</span>
          <span className="text-lg sm:text-xl font-bold font-mono text-brivo-navy block">{entity.record_count}</span>
        </div>

        <div className="p-3.5 sm:p-5 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-1 shadow-sm">
          <span className="text-[0.65rem] font-mono text-brivo-slate uppercase">Total Penalties</span>
          <span className="text-lg sm:text-xl font-bold font-mono text-brivo-navy block">{formatINR(entity.total_penalty_amount)}</span>
        </div>

        <div className="p-3.5 sm:p-5 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-1 shadow-sm">
          <span className="text-[0.65rem] font-mono text-brivo-slate uppercase">First Recorded</span>
          <span className="text-xs font-mono text-brivo-navy block truncate">{formatDate(entity.first_seen)}</span>
        </div>

        <div className="p-3.5 sm:p-5 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 space-y-1 shadow-sm">
          <span className="text-[0.65rem] font-mono text-brivo-slate uppercase">Last Activity</span>
          <span className="text-xs font-mono text-brivo-navy block truncate">{formatDate(entity.last_seen)}</span>
        </div>
      </div>

      {/* Historical Associated Orders */}
      <div className="space-y-4 pt-4">
        <h2 className="text-lg font-medium text-brivo-navy flex items-center gap-2">
          <Scale className="w-4 h-4 text-brivo-navy" />
          <span>Associated Regulatory Orders ({entity.recent_records?.length || 0})</span>
        </h2>

        <div className="space-y-3">
          {entity.recent_records?.map((record) => (
            <Link
              key={record.id}
              href={`/explorer/${record.id}`}
              className="block p-4 sm:p-5 rounded-xl sm:rounded-lg bg-white border border-brivo-navy/10 hover:border-brivo-navy/30 transition-all group shadow-sm"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1.5 max-w-3xl">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[0.65rem] px-2 py-0.5 rounded bg-brivo-paper border border-brivo-navy/15 text-brivo-navy font-semibold">
                      {record.external_id}
                    </span>
                    <span className="text-xs font-mono text-brivo-slate">{formatDate(record.published_date)}</span>
                  </div>
                  <h3 className="text-sm font-medium text-brivo-navy group-hover:text-brivo-cyan transition-colors">
                    {record.title}
                  </h3>
                  <p className="text-xs text-brivo-slate line-clamp-1 leading-relaxed">
                    {record.summary || "No summary"}
                  </p>
                </div>

                <div className="flex sm:flex-col items-start sm:items-end justify-between shrink-0">
                  <span className="text-sm font-semibold font-mono text-brivo-navy">
                    {formatINR(record.amount)}
                  </span>
                  <span className="text-[0.65rem] font-mono text-brivo-slate flex items-center gap-1 group-hover:text-brivo-navy mt-1">
                    <span>View Dossier</span>
                    <ChevronRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
