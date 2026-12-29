"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  CreditCard,
  Gauge,
  Layers,
  ShieldAlert,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import type {
  AiExplanationResponse,
  CreditDiagnosis,
  CreditReportRecord,
  FindingSeverity,
  RoadmapActionRecord,
} from "@credup/shared-types";
import { credupApi, formatINR, formatPct } from "@/lib/api";
import { SeverityBadge, UtilizationBandBadge } from "./Badges";

interface OverviewViewProps {
  report: CreditReportRecord;
  diagnosis: CreditDiagnosis;
  actions: RoadmapActionRecord[];
  onNavigate: (tab: string) => void;
}

const SEVERITY_ACCENT: Record<FindingSeverity, string> = {
  CRITICAL: "border-l-rose-500",
  NEEDS_ATTENTION: "border-l-orange-500",
  REVIEW: "border-l-amber-500",
  INFO: "border-l-sky-500",
  HEALTHY: "border-l-emerald-500",
};

export function OverviewView({
  report,
  diagnosis,
  actions,
  onNavigate,
}: OverviewViewProps) {
  const [summaryExp, setSummaryExp] = useState<AiExplanationResponse | null>(null);
  const [explaining, setExplaining] = useState(false);

  const handleExplainSummary = async () => {
    setExplaining(true);
    try {
      const exp = await credupApi.explainDiagnosisSummary();
      setSummaryExp(exp);
    } finally {
      setExplaining(false);
    }
  };

  const { metrics } = diagnosis;
  const chartData = metrics.accounts
    .filter((a) => a.includedInUtilization && a.utilizationPct !== null)
    .map((a) => ({
      name: a.lenderLabel.replace(" (Demo)", ""),
      utilization: a.utilizationPct ?? 0,
      balance: a.currentBalancePaise / 100,
      limit: (a.creditLimitPaise ?? 0) / 100,
    }));

  const topFindings = diagnosis.findings.filter((f) => !f.dismissed).slice(0, 3);
  const completedCount = actions.filter(
    (a) => a.status === "USER_REPORTED_COMPLETED" || a.status === "VERIFIED_COMPLETED"
  ).length;
  const plannedCount = actions.filter((a) => a.status === "PLANNED").length;
  const progressPct = actions.length ? Math.round((completedCount / actions.length) * 100) : 0;
  const nextAction =
    actions.find((a) => a.status === "PLANNED") ??
    actions.find((a) => a.status === "RECOMMENDED") ??
    null;

  return (
    <div className="space-y-6">
      {/* Top KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Reported Score Card */}
        <div className="credup-card-interactive p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <Gauge className="h-3.5 w-3.5 text-tealbrand-600" aria-hidden="true" />
                Reported Score
              </span>
              <SeverityBadge severity={diagnosis.overallStatus} />
            </div>
            {diagnosis.reportedScore !== null ? (
              <>
                <div className="mt-3 text-4xl font-extrabold tracking-tight text-navy-900 tabular-nums">
                  {diagnosis.reportedScore}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {diagnosis.scoreProvider ?? "Provided in report input"}
                </p>
              </>
            ) : (
              <>
                <div className="mt-3 text-base font-bold text-navy-900 leading-snug">
                  No score available in this report
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  New-to-credit or thin files are never displayed as zero.
                </p>
              </>
            )}
          </div>
          <div className="mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>
              Report date:{" "}
              {diagnosis.reportDate ? (
                <strong className="font-semibold text-navy-900 tabular-nums">
                  {diagnosis.reportDate}
                </strong>
              ) : (
                <strong className="font-semibold text-amber-800">
                  Missing — review freshness
                </strong>
              )}
            </span>
          </div>
        </div>

        {/* Aggregate Utilization */}
        <div className="credup-card-interactive p-5 flex flex-col justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <CreditCard className="h-3.5 w-3.5 text-tealbrand-600" aria-hidden="true" />
              Aggregate Utilization
            </span>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight text-navy-900 tabular-nums">
                {formatPct(metrics.aggregateUtilizationPct)}
              </span>
            </div>
            <div className="mt-2.5">
              <UtilizationBandBadge band={metrics.aggregateUtilizationBand} />
            </div>
          </div>
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600 tabular-nums">
            <strong className="font-semibold text-navy-900">
              {formatINR(metrics.totalRevolvingBalancePaise)}
            </strong>{" "}
            of {formatINR(metrics.totalRevolvingLimitPaise)} · {metrics.revolvingEligibleCount} card
            {metrics.revolvingEligibleCount === 1 ? "" : "s"}
          </p>
        </div>

        {/* Peak Single Card */}
        <div className="credup-card-interactive p-5 flex flex-col justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Layers className="h-3.5 w-3.5 text-tealbrand-600" aria-hidden="true" />
              Peak Single-Card Util
            </span>
            <div className="mt-3 text-3xl font-extrabold tracking-tight text-navy-900 tabular-nums">
              {formatPct(metrics.maxCardUtilizationPct)}
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Available revolving credit:{" "}
              <strong className="font-semibold text-navy-900 tabular-nums">
                {formatINR(metrics.totalAvailableCreditPaise)}
              </strong>
            </p>
          </div>
          <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            CredUp heuristic bands are not official bureau cutoffs.
          </p>
        </div>

        {/* Roadmap Progress */}
        <div className="credup-card-interactive p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <CheckCircle2 className="h-3.5 w-3.5 text-tealbrand-600" aria-hidden="true" />
                Roadmap Progress
              </span>
              <span className="text-xs font-bold text-tealbrand-700 tabular-nums">
                {progressPct}%
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight text-navy-900 tabular-nums">
                {completedCount}/{actions.length}
              </span>
              <span className="text-xs font-medium text-slate-500">completed</span>
            </div>
            <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-tealbrand-500 to-tealbrand-700 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600 tabular-nums">
            {plannedCount} planned · {report.accounts.length} account(s) in report
          </p>
        </div>
      </div>

      {/* Utilization Chart + Next Recommended Action */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="credup-card p-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-navy-900">
                Per-Card Utilization Breakdown
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Calculated from reported balances and positive limits. Dashed line shows 50% CredUp heuristic (not a CIBIL rule).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("optimizer")}
              className="credup-btn-primary px-3.5 py-2 text-xs"
            >
              <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
              Optimize Paydown
            </button>
          </div>

          {chartData.length > 0 ? (
            <div
              className="mt-5 h-64 w-full"
              role="img"
              aria-label="Bar chart showing per-card utilization percentages"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 12, right: 16, left: -6, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: "#475569" }}
                    axisLine={{ stroke: "#e2e8f0" }}
                    tickLine={false}
                    interval={0}
                    angle={-10}
                    textAnchor="end"
                  />
                  <YAxis
                    unit="%"
                    axisLine={false}
                    tickLine={false}
                    domain={[0, (max: number) => Math.max(100, Math.ceil(max / 10) * 10)]}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                  />
                  <Tooltip
                    formatter={(value: number) => [`${value.toFixed(1)}%`, "Utilization"]}
                    cursor={{ fill: "rgba(15, 118, 110, 0.06)" }}
                    contentStyle={{
                      borderRadius: "12px",
                      borderColor: "#e2e8f0",
                      boxShadow: "0 8px 20px -4px rgba(12,27,48,0.12)",
                      fontSize: "12px",
                    }}
                  />
                  <ReferenceLine
                    y={diagnosis.thresholdConfig.highPct}
                    stroke="#d97706"
                    strokeDasharray="4 4"
                    label={{
                      value: "50% heuristic",
                      fill: "#b45309",
                      fontSize: 10,
                      position: "insideTopRight",
                    }}
                  />
                  <Bar dataKey="utilization" radius={[8, 8, 0, 0]} maxBarSize={58}>
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={
                          entry.utilization > 100
                            ? "#dc2626"
                            : entry.utilization >= 70
                            ? "#ea580c"
                            : entry.utilization >= 50
                            ? "#d97706"
                            : "#0d9488"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center text-sm text-slate-600">
              No active revolving credit cards with positive limits in this report.
            </div>
          )}

          {metrics.revolvingExcludedCount > 0 && (
            <p className="mt-3 rounded-lg bg-amber-50/80 px-3 py-2 text-xs text-amber-900 border border-amber-200/70">
              Note: {metrics.revolvingExcludedCount} revolving account(s) excluded from utilization ratio:{" "}
              {metrics.excludedAccountLabels.join("; ")}.
            </p>
          )}
        </div>

        {/* Next Recommended Move */}
        <div className="relative overflow-hidden flex flex-col justify-between rounded-2xl bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 p-6 text-white shadow-card">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-tealbrand-500/20 blur-2xl"
          />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-tealbrand-500/20 ring-1 ring-tealbrand-400/30 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-tealbrand-200">
              Next Recommended Step
            </span>
            {nextAction ? (
              <>
                <h2 className="mt-4 text-lg font-bold leading-snug text-white">
                  {nextAction.title}
                </h2>
                <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                  {nextAction.description}
                </p>
                {nextAction.targetDate && (
                  <p className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-xs text-slate-200 tabular-nums">
                    <Calendar className="h-3.5 w-3.5 text-tealbrand-300" aria-hidden="true" />
                    Target date: {nextAction.targetDate}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-4 text-sm text-slate-200 leading-relaxed">
                All current roadmap items have been addressed. Consider importing a refreshed report when available.
              </p>
            )}
          </div>

          <div className="relative mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate("roadmap")}
              className="credup-btn-primary w-full"
            >
              Open Action Roadmap
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("simulator")}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-white/10"
            >
              Run What-If Simulator
            </button>
          </div>
        </div>
      </div>

      {/* Top Findings Preview */}
      <div className="credup-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-navy-900">Top Credit X-Ray Findings</h2>
            <p className="text-xs text-slate-500">
              Prioritized deterministic findings grounded in your report fields.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={explaining}
              onClick={() => void handleExplainSummary()}
              className="credup-btn-ghost"
            >
              <Sparkles className="h-3.5 w-3.5 text-tealbrand-600" aria-hidden="true" />
              {explaining ? "Explaining..." : "Explain Summary"}
            </button>
            <button
              type="button"
              onClick={() => onNavigate("xray")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-tealbrand-700 hover:text-tealbrand-800"
            >
              View full X-Ray
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {summaryExp && (
          <div className="mt-4 rounded-xl border border-tealbrand-200/80 bg-gradient-to-r from-tealbrand-50/90 to-white p-4 text-xs text-slate-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-tealbrand-800 inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Plain-Language Diagnosis Summary
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                {summaryExp.source === "LLM_ADAPTER"
                  ? "LLM Adapter"
                  : "Local Grounded Template"}
              </span>
            </div>
            <p className="leading-relaxed">{summaryExp.plainLanguageSummary}</p>
            <p className="text-slate-600 leading-relaxed">{summaryExp.whyItMatters}</p>
          </div>
        )}

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {topFindings.length === 0 ? (
            <p className="text-sm text-slate-600 md:col-span-3">
              No active warnings in this report. Continue reviewing due dates regularly.
            </p>
          ) : (
            topFindings.map((f) => (
              <article
                key={f.id}
                className={`flex flex-col justify-between rounded-xl border border-slate-200/80 border-l-4 ${SEVERITY_ACCENT[f.severity]} bg-slate-50/50 p-4 transition-colors hover:bg-white`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <SeverityBadge severity={f.severity} />
                    <span className="text-[11px] font-mono text-slate-400">{f.ruleCode}</span>
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-navy-900 leading-snug">
                    {f.title}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    {f.explanation}
                  </p>
                </div>
                <p className="mt-3.5 border-t border-slate-200/70 pt-2.5 text-[11px] text-slate-500">
                  Evidence: <span className="font-mono text-slate-700">{f.evidenceReference}</span>
                </p>
              </article>
            ))
          )}
        </div>
      </div>

      {/* Disclaimer */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white/80 px-4 py-3 text-xs text-slate-600">
        <ShieldAlert className="h-4 w-4 shrink-0 text-navy-700 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">{diagnosis.disclaimer}</p>
      </div>
    </div>
  );
}
