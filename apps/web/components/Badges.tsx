"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  SearchCheck,
} from "lucide-react";
import type { FindingSeverity, UtilizationBand } from "@credup/shared-types";

export function SeverityBadge({ severity }: { severity: FindingSeverity }) {
  const styles: Record<
    FindingSeverity,
    { label: string; cls: string; Icon: typeof CheckCircle2 }
  > = {
    HEALTHY: {
      label: "Healthy",
      cls: "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200/80",
      Icon: CheckCircle2,
    },
    INFO: {
      label: "Info",
      cls: "bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200/80",
      Icon: Info,
    },
    REVIEW: {
      label: "Review",
      cls: "bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-300/80",
      Icon: SearchCheck,
    },
    NEEDS_ATTENTION: {
      label: "Needs attention",
      cls: "bg-orange-50 text-orange-900 ring-1 ring-inset ring-orange-300/80",
      Icon: AlertTriangle,
    },
    CRITICAL: {
      label: "Critical",
      cls: "bg-rose-50 text-rose-900 ring-1 ring-inset ring-rose-300/80",
      Icon: AlertCircle,
    },
  };

  const { label, cls, Icon } = styles[severity];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cls}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function UtilizationBandBadge({ band }: { band: UtilizationBand }) {
  const map: Record<UtilizationBand, { label: string; dot: string; cls: string }> = {
    LOWER_UTILIZATION: {
      label: "Lower (<30% heuristic)",
      dot: "bg-emerald-500",
      cls: "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200/80",
    },
    MODERATE_UTILIZATION: {
      label: "Moderate (30–49%)",
      dot: "bg-sky-500",
      cls: "bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200/80",
    },
    HIGH_UTILIZATION: {
      label: "High (50–69%)",
      dot: "bg-amber-500",
      cls: "bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-300/80",
    },
    VERY_HIGH_UTILIZATION: {
      label: "Very high (70%+)",
      dot: "bg-orange-500",
      cls: "bg-orange-50 text-orange-900 ring-1 ring-inset ring-orange-300/80",
    },
    OVER_LIMIT: {
      label: "Over limit (>100%)",
      dot: "bg-rose-600",
      cls: "bg-rose-50 text-rose-900 ring-1 ring-inset ring-rose-300/80",
    },
    UNKNOWN: {
      label: "Unknown limit",
      dot: "bg-slate-400",
      cls: "bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200",
    },
  };
  const info = map[band];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${info.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${info.dot}`} aria-hidden="true" />
      {info.label}
    </span>
  );
}
