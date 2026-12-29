"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileWarning,
  Info,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AiExplanationResponse,
  CreditDiagnosis,
  CreditFindingRecord,
  FindingSeverity,
} from "@credup/shared-types";
import { credupApi, formatINR, formatPct } from "@/lib/api";
import { SeverityBadge, UtilizationBandBadge } from "./Badges";

interface XRayViewProps {
  diagnosis: CreditDiagnosis;
  onDismissFinding: (findingId: string, dismissed: boolean) => Promise<void>;
  onStartDisputeFromFinding: (finding: CreditFindingRecord) => void;
}

type XRayTab = "actions" | "factors" | "accounts";
type FindingFilter = "ALL" | "PRIORITY" | "HEALTHY";

const SEVERITY_ACCENT: Record<FindingSeverity, string> = {
  CRITICAL: "border-l-rose-500",
  NEEDS_ATTENTION: "border-l-orange-500",
  REVIEW: "border-l-amber-500",
  INFO: "border-l-sky-500",
  HEALTHY: "border-l-emerald-500",
};

function getUtilBarColor(pct: number | null): string {
  if (pct === null) return "bg-slate-300";
  if (pct > 100) return "bg-rose-600";
  if (pct >= 70) return "bg-orange-500";
  if (pct >= 50) return "bg-amber-500";
  if (pct >= 30) return "bg-sky-500";
  return "bg-emerald-500";
}

function isPrioritySeverity(s: FindingSeverity): boolean {
  return s === "CRITICAL" || s === "NEEDS_ATTENTION" || s === "REVIEW";
}

export function XRayView({
  diagnosis,
  onDismissFinding,
  onStartDisputeFromFinding,
}: XRayViewProps) {
  const [activeTab, setActiveTab] = useState<XRayTab>("actions");
  const [findingFilter, setFindingFilter] = useState<FindingFilter>("ALL");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [showThresholdNote, setShowThresholdNote] = useState(false);
  const [explanations, setExplanations] = useState<Record<string, AiExplanationResponse>>({});
  const [explainingId, setExplainingId] = useState<string | null>(null);
  const [openedIds, setOpenedIds] = useState<Set<string>>(new Set());

  const activeFindings = diagnosis.findings.filter((f) => !f.dismissed);
  const dismissedFindings = diagnosis.findings.filter((f) => f.dismissed);
  const priorityFindings = activeFindings.filter((f) => isPrioritySeverity(f.severity));
  const healthyFindings = activeFindings.filter((f) => !isPrioritySeverity(f.severity));

  const visibleFindings =
    findingFilter === "PRIORITY"
      ? priorityFindings
      : findingFilter === "HEALTHY"
      ? healthyFindings
      : activeFindings;

  const revolvingAccounts = diagnosis.metrics.accounts.filter((a) => a.isRevolving);
  const installmentAccounts = diagnosis.metrics.accounts.filter((a) => !a.isRevolving);

  const aggUtil = diagnosis.metrics.aggregateUtilizationPct;
  const totalAlerts = diagnosis.anomalies.length;

  const trackOpenedOnce = (findingId: string) => {
    if (openedIds.has(findingId)) return;
    setOpenedIds((prev) => new Set(prev).add(findingId));
    void credupApi.markFindingOpened(findingId).catch(() => {});
  };

  const toggleExpand = (findingId: string) => {
    trackOpenedOnce(findingId);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(findingId)) next.delete(findingId);
      else next.add(findingId);
      return next;
    });
  };

  const handleExplain = async (findingId: string) => {
    trackOpenedOnce(findingId);
    setExplainingId(findingId);
    try {
      const exp = await credupApi.explainFinding(findingId);
      setExplanations((prev) => ({ ...prev, [findingId]: exp }));
    } finally {
      setExplainingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact At-a-Glance Summary Strip */}
      <section aria-label="Credit X-Ray summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="credup-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Overall Card Usage</span>
            <button
              type="button"
              onClick={() => setShowThresholdNote((v) => !v)}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-tealbrand-700"
              aria-label="About usage thresholds"
              title="About usage thresholds"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-navy-900 tabular-nums">
              {aggUtil !== null ? formatPct(aggUtil) : "N/A"}
            </span>
            {aggUtil !== null && (
              <span className="text-xs text-slate-500">
                {aggUtil <= 30 ? "Healthy" : aggUtil <= 50 ? "Moderate" : "High"}
              </span>
            )}
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${getUtilBarColor(aggUtil)}`}
              style={{ width: `${Math.min(100, Math.max(0, aggUtil ?? 0))}%` }}
            />
          </div>
        </div>

        <div className="credup-card p-4">
          <div className="text-xs font-medium text-slate-500">Total Reported Debt</div>
          <div className="mt-1.5 text-2xl font-bold text-navy-900 tabular-nums">
            {formatINR(diagnosis.metrics.totalBalancePaise)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Across {diagnosis.metrics.accounts.length} reported account
            {diagnosis.metrics.accounts.length === 1 ? "" : "s"}
          </div>
        </div>

        <div className="credup-card p-4">
          <div className="text-xs font-medium text-slate-500">Items Needing Attention</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold tabular-nums ${
                priorityFindings.length > 0 ? "text-orange-600" : "text-emerald-600"
              }`}
            >
              {priorityFindings.length}
            </span>
            <span className="text-xs text-slate-500">
              {priorityFindings.length === 0 ? "Looking good" : "priority finding(s)"}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Analyzed {diagnosis.metrics.analysisDate}
          </div>
        </div>

        <div className="credup-card p-4">
          <div className="text-xs font-medium text-slate-500">Report Error Alerts</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold tabular-nums ${
                totalAlerts > 0 ? "text-amber-600" : "text-emerald-600"
              }`}
            >
              {totalAlerts}
            </span>
            <span className="text-xs text-slate-500">
              {totalAlerts === 0 ? "No anomalies" : "flagged to check"}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {totalAlerts > 0 ? "Review before disputing" : "No duplicate or status flags"}
          </div>
        </div>
      </section>

      {showThresholdNote && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 flex items-center justify-between gap-3">
          <span>
            CredUp usage bands: Lower (&lt;{diagnosis.thresholdConfig.moderatePct}%), Moderate (
            {diagnosis.thresholdConfig.moderatePct}–{diagnosis.thresholdConfig.highPct - 1}%), High (
            {diagnosis.thresholdConfig.highPct}–{diagnosis.thresholdConfig.veryHighPct - 1}%), Very
            High ({diagnosis.thresholdConfig.veryHighPct}%+). These are helpful guidelines, not
            official bureau cutoffs.
          </span>
          <button
            type="button"
            onClick={() => setShowThresholdNote(false)}
            className="text-slate-400 hover:text-slate-600 shrink-0"
            aria-label="Close note"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Clean Focused Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Credit X-Ray sections"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200/90 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "actions"}
          onClick={() => setActiveTab("actions")}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
            activeTab === "actions"
              ? "bg-navy-900 text-white shadow-sm"
              : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
          }`}
        >
          What Needs Attention
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
              activeTab === "actions"
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {activeFindings.length + totalAlerts}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "factors"}
          onClick={() => setActiveTab("factors")}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
            activeTab === "factors"
              ? "bg-navy-900 text-white shadow-sm"
              : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
          }`}
        >
          Health Factors
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
              activeTab === "factors"
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {diagnosis.factors.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "accounts"}
          onClick={() => setActiveTab("accounts")}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
            activeTab === "accounts"
              ? "bg-navy-900 text-white shadow-sm"
              : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
          }`}
        >
          Your Accounts
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
              activeTab === "accounts"
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {diagnosis.metrics.accounts.length}
          </span>
        </button>
      </div>

      {/* TAB 1: WHAT NEEDS ATTENTION (Anomalies + Concise Findings) */}
      {activeTab === "actions" && (
        <div className="space-y-5">
          {/* Possible Report Errors (Compact Alert Block) */}
          {diagnosis.anomalies.length > 0 && (
            <section
              aria-labelledby="xray-anomalies-heading"
              className="rounded-2xl border border-amber-300/80 bg-amber-50/70 p-4 sm:p-5"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <FileWarning className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="xray-anomalies-heading" className="text-sm font-bold text-amber-950">
                    Possible Report Errors to Double-Check ({diagnosis.anomalies.length})
                  </h2>
                  <p className="text-xs text-amber-900/80">
                    Verify against your bank statements before filing a dispute.
                  </p>
                </div>
              </div>

              <div className="mt-3.5 space-y-2.5">
                {diagnosis.anomalies.map((anom) => {
                  const isExpanded = expandedIds.has(anom.id);
                  return (
                    <div
                      key={anom.id}
                      className="rounded-xl border border-amber-200/80 bg-white p-3.5 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <SeverityBadge severity={anom.severity} />
                            <h3 className="text-sm font-semibold text-navy-900">{anom.title}</h3>
                          </div>
                          <p className="mt-1 text-xs text-slate-600">{anom.recommendedAction}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleExpand(anom.id)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                          >
                            {isExpanded ? "Hide" : "Details"}
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              trackOpenedOnce(anom.id);
                              onStartDisputeFromFinding(anom);
                            }}
                            className="credup-btn-navy px-3 py-1.5 text-xs"
                          >
                            Draft Dispute
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="mt-3 border-t border-slate-100 pt-2.5 text-xs text-slate-600 space-y-1.5">
                          <p className="leading-relaxed">{anom.explanation}</p>
                          <p className="font-mono text-[11px] text-slate-400">
                            Evidence: {anom.evidenceReference}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filter Pills for Findings */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-navy-900">Key Findings</h2>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-medium">
              {(
                [
                  { id: "ALL", label: `All (${activeFindings.length})` },
                  { id: "PRIORITY", label: `Priority (${priorityFindings.length})` },
                  { id: "HEALTHY", label: `Good News (${healthyFindings.length})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFindingFilter(opt.id)}
                  className={`rounded-lg px-3 py-1 transition-all ${
                    findingFilter === opt.id
                      ? "bg-white text-navy-900 shadow-sm font-semibold"
                      : "text-slate-600 hover:text-navy-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Concise Finding Cards with Progressive Disclosure */}
          {visibleFindings.length === 0 ? (
            <div className="credup-card p-6 text-center text-sm text-slate-600 flex flex-col items-center gap-2">
              <CheckCircle2 className="h-6 w-6 text-emerald-500" aria-hidden="true" />
              <span>Nothing flagged in this category.</span>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleFindings.map((f) => {
                const isExpanded = expandedIds.has(f.id);
                const canDispute =
                  f.factor === "DATA_QUALITY" ||
                  f.ruleCode === "OVERDUE_REPORTED" ||
                  f.ruleCode === "SETTLED_STATUS_PRESENT";

                return (
                  <article
                    key={f.id}
                    className={`credup-card border-l-4 ${SEVERITY_ACCENT[f.severity]} p-4`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <SeverityBadge severity={f.severity} />
                          <span className="text-[11px] font-medium text-slate-500">
                            {f.horizon === "FAST_ACTION"
                              ? "Quick win"
                              : f.horizon === "DATA_REVIEW"
                              ? "Worth checking"
                              : "Long-term habit"}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-navy-900">{f.title}</h3>
                        <p className="text-xs text-tealbrand-800 bg-tealbrand-50/60 rounded-lg px-3 py-2 border border-tealbrand-100/80">
                          <strong className="font-semibold">Next step:</strong>{" "}
                          {f.recommendedAction}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={explainingId === f.id}
                          onClick={() => void handleExplain(f.id)}
                          className="credup-btn-ghost text-xs"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-tealbrand-600" aria-hidden="true" />
                          {explainingId === f.id ? "Explaining..." : "Explain simply"}
                        </button>
                        {canDispute && (
                          <button
                            type="button"
                            onClick={() => {
                              trackOpenedOnce(f.id);
                              onStartDisputeFromFinding(f);
                            }}
                            className="rounded-xl border border-tealbrand-600/40 bg-tealbrand-50/70 px-3 py-1.5 text-xs font-semibold text-tealbrand-800 hover:bg-tealbrand-100/70"
                          >
                            Draft Dispute
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleExpand(f.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          {isExpanded ? "Less" : "Details"}
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDismissFinding(f.id, true)}
                          className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                          aria-label={`Dismiss ${f.title}`}
                          title="Dismiss"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Plain-Language AI Coach Explanation */}
                    {explanations[f.id] && (
                      <div className="mt-3 rounded-xl border border-tealbrand-200/80 bg-gradient-to-r from-tealbrand-50/80 to-white p-3.5 text-xs text-slate-800 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-tealbrand-800 inline-flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            Simple Explanation
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExplanations((prev) => {
                                const next = { ...prev };
                                delete next[f.id];
                                return next;
                              })
                            }
                            className="text-slate-400 hover:text-slate-600"
                            aria-label="Close explanation"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="leading-relaxed">{explanations[f.id].plainLanguageSummary}</p>
                        <p className="text-slate-600">
                          <strong className="text-navy-900">Why it matters:</strong>{" "}
                          {explanations[f.id].whyItMatters}
                        </p>
                      </div>
                    )}

                    {/* Expandable Supporting Details & Evidence */}
                    {isExpanded && (
                      <div className="mt-3 border-t border-slate-100 pt-2.5 text-xs text-slate-600 space-y-1.5">
                        <p className="leading-relaxed">{f.explanation}</p>
                        <p className="font-mono text-[11px] text-slate-400">
                          Evidence: {f.evidenceReference} · {f.ruleCode}
                        </p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {dismissedFindings.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white/80 px-4 py-2.5 text-xs text-slate-600 flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-500">
                Hidden ({dismissedFindings.length}):
              </span>
              {dismissedFindings.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => void onDismissFinding(d.id, false)}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-tealbrand-700 hover:bg-tealbrand-50"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Restore: {d.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: HEALTH FACTORS (Clean 6-Card Grid) */}
      {activeTab === "factors" && (
        <section aria-label="Credit health factors" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {diagnosis.factors.map((factor) => (
            <div
              key={factor.factor}
              className={`credup-card-interactive border-l-4 ${SEVERITY_ACCENT[factor.status]} p-5`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {factor.label}
                </h3>
                <SeverityBadge severity={factor.status} />
              </div>
              <div className="mt-2.5 text-lg font-bold text-navy-900 tabular-nums">
                {factor.headline}
              </div>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{factor.detail}</p>
            </div>
          ))}
        </section>
      )}

      {/* TAB 3: YOUR ACCOUNTS (Visual Cards + Installment List) */}
      {activeTab === "accounts" && (
        <div className="space-y-6">
          {/* Credit Cards & Revolving Lines — Visual Progress Cards */}
          {revolvingAccounts.length > 0 && (
            <section aria-labelledby="revolving-cards-heading" className="space-y-3">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-tealbrand-600" aria-hidden="true" />
                <h2 id="revolving-cards-heading" className="text-base font-bold text-navy-900">
                  Credit Cards & Revolving Credit ({revolvingAccounts.length})
                </h2>
              </div>

              <div className="grid gap-3.5 md:grid-cols-2">
                {revolvingAccounts.map((acc) => (
                  <div key={acc.accountId} className="credup-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-navy-900">{acc.lenderLabel}</div>
                        <div className="text-xs text-slate-500">
                          {acc.maskedAccountReference} · {acc.accountStatus}
                        </div>
                      </div>
                      {acc.includedInUtilization ? (
                        <UtilizationBandBadge band={acc.utilizationBand} />
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Excluded
                        </span>
                      )}
                    </div>

                    {/* Visual Usage Bar */}
                    <div>
                      <div className="flex items-baseline justify-between text-xs mb-1.5">
                        <span className="font-semibold text-navy-900 tabular-nums">
                          {formatINR(acc.currentBalancePaise)}{" "}
                          <span className="font-normal text-slate-500">
                            used of {formatINR(acc.creditLimitPaise)}
                          </span>
                        </span>
                        <span className="font-bold text-navy-900 tabular-nums">
                          {acc.includedInUtilization ? formatPct(acc.utilizationPct) : "—"}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${getUtilBarColor(acc.utilizationPct)}`}
                          style={{
                            width: `${Math.min(100, Math.max(0, acc.utilizationPct ?? 0))}%`,
                          }}
                        />
                      </div>
                      {!acc.includedInUtilization && acc.exclusionReason && (
                        <p className="mt-1.5 text-[11px] text-amber-700">{acc.exclusionReason}</p>
                      )}
                    </div>

                    {/* Compact Footer Meta */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500 tabular-nums">
                      <span>
                        Min due:{" "}
                        <strong className="text-slate-700">{formatINR(acc.minimumDuePaise)}</strong>
                        {acc.dueDate ? ` · Due ${acc.dueDate}` : ""}
                      </span>
                      <span>
                        Interest:{" "}
                        <strong className="text-slate-700">
                          {acc.aprPercent !== null ? `${acc.aprPercent}% APR` : "Unknown"}
                        </strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Installment Loans (Clean Compact List) */}
          {installmentAccounts.length > 0 && (
            <section aria-labelledby="installment-loans-heading" className="space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <h2 id="installment-loans-heading" className="text-base font-bold text-navy-900">
                  Loans & Installments ({installmentAccounts.length})
                </h2>
              </div>

              <div className="credup-card divide-y divide-slate-100">
                {installmentAccounts.map((acc) => (
                  <div
                    key={acc.accountId}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div>
                      <div className="text-sm font-semibold text-navy-900">{acc.lenderLabel}</div>
                      <div className="text-xs text-slate-500">
                        {acc.accountType.replaceAll("_", " ")} · {acc.maskedAccountReference} ·{" "}
                        {acc.accountStatus}
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-bold text-navy-900">
                        {formatINR(acc.currentBalancePaise)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {acc.aprPercent !== null ? `${acc.aprPercent}% APR` : "Installment loan"}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
