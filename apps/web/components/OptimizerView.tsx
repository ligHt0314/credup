"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertOctagon,
  AlertTriangle,
  BookmarkPlus,
  Calculator,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import type {
  CreditReportRecord,
  OptimizerStrategy,
  PaydownOptimizerResponse,
  StrategyPlanResult,
  ThresholdCrossingResponse,
} from "@credup/shared-types";
import { credupApi, formatINR, formatPct } from "@/lib/api";

const STRATEGY_TABS: Array<{ id: OptimizerStrategy; shortLabel: string }> = [
  { id: "WATER_FILLING", shortLabel: "Utilization Balancer" },
  { id: "DEBT_AVALANCHE", shortLabel: "Debt Avalanche" },
  { id: "HYBRID", shortLabel: "Hybrid Strategy" },
];

interface OptimizerViewProps {
  report: CreditReportRecord;
  onPlanSaved?: () => Promise<void>;
}

export function OptimizerView({ report, onPlanSaved }: OptimizerViewProps) {
  const hasMissingMinDue = report.accounts.some(
    (a) =>
      a.accountStatus === "ACTIVE" &&
      a.currentBalancePaise > 0 &&
      (a.accountType === "CREDIT_CARD" ||
        a.accountType === "SECURED_CARD" ||
        a.accountType === "OVERDRAFT") &&
      a.minimumDuePaise === null
  );

  const [budgetRupees, setBudgetRupees] = useState<number>(45000);
  const [reserveRupees, setReserveRupees] = useState<number>(5000);
  const [hybridThreshold, setHybridThreshold] = useState<number>(50);
  const [minDueConfirmed, setMinDueConfirmed] = useState<boolean>(!hasMissingMinDue);
  const [activeTab, setActiveTab] = useState<OptimizerStrategy>("WATER_FILLING");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PaydownOptimizerResponse | null>(null);
  const [tcTargetPct, setTcTargetPct] = useState<number>(50);
  const [tcLoading, setTcLoading] = useState(false);
  const [tcResult, setTcResult] = useState<ThresholdCrossingResponse | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);

  const handleSavePlan = async (plan: StrategyPlanResult) => {
    if (!result) return;
    const positive = plan.allocations
      .filter((a) => a.allocatedPaise > 0)
      .map((a) => ({
        accountId: a.accountId,
        lenderLabel: a.lenderLabel,
        allocatedPaise: a.allocatedPaise,
      }));
    if (positive.length === 0) return;
    setSavingPlan(true);
    setSaveMsg(null);
    try {
      const saved = await credupApi.savePlanToRoadmap({
        planId: result.id,
        strategy: plan.strategy,
        allocations: positive,
      });
      setSaveMsg(
        `Saved ${saved.savedCount} planned repayment action(s) from ${plan.label} to your Action Roadmap.`
      );
      if (onPlanSaved) await onPlanSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save plan to roadmap.");
    } finally {
      setSavingPlan(false);
    }
  };

  const runThresholdCrossing = async () => {
    setTcLoading(true);
    setError(null);
    try {
      const data = await credupApi.runThresholdCrossing({
        availableBudgetPaise: Math.max(0, Math.round(budgetRupees * 100)),
        protectedCashReservePaise: Math.max(0, Math.round(reserveRupees * 100)),
        targetUtilizationPct: tcTargetPct,
        planningHorizonDays: 30,
        granularityRupees: 100,
      });
      setTcResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Threshold-crossing planner failed.");
    } finally {
      setTcLoading(false);
    }
  };

  const executeOptimization = async (confirmedOverride?: boolean) => {
    setError(null);
    setSaveMsg(null);
    setLoading(true);
    try {
      const data = await credupApi.runOptimizer({
        availableBudgetPaise: Math.max(0, Math.round(budgetRupees * 100)),
        protectedCashReservePaise: Math.max(0, Math.round(reserveRupees * 100)),
        planningHorizonDays: 30,
        hybridHighUtilThresholdPct: hybridThreshold,
        minimumDueDataConfirmed: confirmedOverride ?? minDueConfirmed,
        selectedStrategy: activeTab,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run optimizer.");
    } finally {
      setLoading(false);
    }
  };

  const runOptimization = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await executeOptimization();
  };

  const selectedPlan: StrategyPlanResult | null = result ? result.strategies[activeTab] : null;

  const chartData =
    selectedPlan && selectedPlan.allocations.length > 0
      ? selectedPlan.allocations.map((a) => ({
          name: a.lenderLabel.replace(" (Demo)", ""),
          "Before (%)": a.beforeUtilizationPct ?? 0,
          "After (%)": a.afterUtilizationPct ?? 0,
        }))
      : [];

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 text-xs text-slate-700 shadow-sm">
        <ShieldCheck className="h-4 w-4 shrink-0 text-tealbrand-600 mt-0.5" aria-hidden="true" />
        <p>
          <strong>Important guardrail:</strong> Pay all required amounts by their due dates. Your available budget must cover minimum dues falling within the planning horizon plus any protected cash reserve before CredUp computes discretionary allocations. Minimum dues are deducted first so balances are never double-paid.
        </p>
      </div>

      {/* Budget Input Panel */}
      <form onSubmit={runOptimization} className="credup-card p-6">
        <div className="grid gap-4 md:grid-cols-4">
          <div>
            <label htmlFor="opt-budget" className="block text-xs font-semibold text-slate-700">
              Total available budget (₹)
            </label>
            <input
              id="opt-budget"
              type="number"
              min={0}
              step={500}
              value={budgetRupees}
              onChange={(e) => setBudgetRupees(Number(e.target.value))}
              className="credup-input mt-1.5 w-full tabular-nums"
              required
            />
            <span className="mt-1 block text-[11px] text-slate-500">
              Inclusive of required minimum dues.
            </span>
          </div>

          <div>
            <label htmlFor="opt-reserve" className="block text-xs font-semibold text-slate-700">
              Protected cash reserve (₹)
            </label>
            <input
              id="opt-reserve"
              type="number"
              min={0}
              step={500}
              value={reserveRupees}
              onChange={(e) => setReserveRupees(Number(e.target.value))}
              className="credup-input mt-1.5 w-full tabular-nums"
              required
            />
            <span className="mt-1 block text-[11px] text-slate-500">
              Untouched emergency buffer.
            </span>
          </div>

          <div>
            <label htmlFor="opt-threshold" className="block text-xs font-semibold text-slate-700">
              Hybrid threshold (% heuristic)
            </label>
            <input
              id="opt-threshold"
              type="number"
              min={10}
              max={95}
              step={5}
              value={hybridThreshold}
              onChange={(e) => setHybridThreshold(Number(e.target.value))}
              className="credup-input mt-1.5 w-full tabular-nums"
              required
            />
            <span className="mt-1 block text-[11px] text-slate-500">
              CredUp heuristic, not a bureau cutoff.
            </span>
          </div>

          <div className="flex flex-col justify-end gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={minDueConfirmed}
                onChange={(e) => setMinDueConfirmed(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-tealbrand-600 focus:ring-tealbrand-500"
              />
              <span>Minimum-due data is complete</span>
            </label>
            <button type="submit" disabled={loading} className="credup-btn-primary w-full">
              <Calculator className="h-4 w-4" aria-hidden="true" />
              {loading ? "Computing..." : "Compare Strategies"}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
          >
            {error}
          </div>
        )}
      </form>

      {/* Result State */}
      {!result ? (
        <div className="credup-card border-dashed p-10 text-center text-sm text-slate-600">
          Enter your available budget and click <strong>Compare Strategies</strong> to evaluate Water-Filling, Debt Avalanche, and Hybrid allocations side-by-side.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Reserve Summary Bar */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <ReserveStat label="Total Budget" value={formatINR(result.availableBudgetPaise)} />
            <ReserveStat
              label="Minimum-Due Reserve"
              value={formatINR(result.minimumDueReservePaise)}
            />
            <ReserveStat
              label="Protected Reserve"
              value={formatINR(result.protectedCashReservePaise)}
            />
            <ReserveStat
              label={
                result.status === "INSUFFICIENT_BUDGET"
                  ? "Shortfall"
                  : result.status === "INCOMPLETE_MINIMUM_DUE_DATA"
                  ? "Discretionary Pool (Paused)"
                  : "Discretionary Pool"
              }
              value={
                result.status === "INSUFFICIENT_BUDGET"
                  ? `-${formatINR(result.shortfallPaise)}`
                  : formatINR(result.discretionaryBudgetPaise)
              }
              highlight={
                result.status === "INSUFFICIENT_BUDGET"
                  ? "danger"
                  : result.status === "INCOMPLETE_MINIMUM_DUE_DATA"
                  ? "warn"
                  : "teal"
              }
            />
          </div>

          {/* Insufficient Budget Blocking State */}
          {result.status === "INSUFFICIENT_BUDGET" ? (
            <div
              role="alert"
              className="rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-6 text-rose-950 shadow-card"
            >
              <div className="flex items-start gap-3">
                <AlertOctagon className="h-6 w-6 shrink-0 text-rose-700 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-bold">
                    INSUFFICIENT_BUDGET — Shortfall of {formatINR(result.shortfallPaise)}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed">
                    Your available budget ({formatINR(result.availableBudgetPaise)}) cannot cover required minimum dues ({formatINR(result.minimumDueReservePaise)}) plus your protected cash reserve ({formatINR(result.protectedCashReservePaise)}).
                  </p>
                  <p className="mt-2 text-xs text-rose-900">
                    No discretionary optimization plan is generated. Prioritize contractual minimum dues and consider contacting your card issuer/lender if you anticipate difficulty paying on time.
                  </p>
                </div>
              </div>
            </div>
          ) : result.status === "INCOMPLETE_MINIMUM_DUE_DATA" ? (
            <div
              role="alert"
              className="rounded-2xl border-2 border-amber-300 bg-amber-50/90 p-6 text-amber-950 shadow-card space-y-3"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className="h-6 w-6 shrink-0 text-amber-700 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-2">
                  <h2 className="text-base font-bold">
                    INCOMPLETE_MINIMUM_DUE_DATA — Confirm Required Minimum Dues First
                  </h2>
                  <p className="text-sm leading-relaxed">
                    One or more active cards with balances are missing contractual minimum-due amounts, so CredUp paused discretionary optimization to protect you from under-reserving required payments:
                  </p>
                  {result.missingMinimumDueAccounts.length > 0 && (
                    <ul className="list-disc pl-5 text-xs font-medium text-amber-900 space-y-0.5">
                      {result.missingMinimumDueAccounts.map((label) => (
                        <li key={label}>{label}</li>
                      ))}
                    </ul>
                  )}
                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setMinDueConfirmed(true);
                        void executeOptimization(true);
                      }}
                      className="credup-btn-navy text-xs px-4 py-2"
                    >
                      I&apos;ve Covered Minimum Dues — Compute Anyway
                    </button>
                    <span className="text-xs text-amber-900/80">
                      Or update missing minimum dues in Settings / Data.
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Accessible Strategy Tabs */}
              <div className="credup-card overflow-hidden">
                <div
                  role="tablist"
                  aria-label="Paydown allocation strategies"
                  className="flex overflow-x-auto border-b border-slate-200 bg-slate-50/80 px-3 pt-1"
                >
                  {STRATEGY_TABS.map((tab) => {
                    const isSelected = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        id={`tab-${tab.id}`}
                        aria-selected={isSelected}
                        onClick={() => setActiveTab(tab.id)}
                        className={`shrink-0 px-5 py-3 text-sm font-semibold transition-colors rounded-t-xl ${
                          isSelected
                            ? "text-navy-900 bg-white"
                            : "text-slate-500 hover:text-navy-900"
                        }`}
                      >
                        {tab.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {STRATEGY_TABS.map((tab) => {
                  const plan = result.strategies[tab.id];
                  const isSelected = activeTab === tab.id;
                  return (
                    <div
                      key={tab.id}
                      role="tabpanel"
                      aria-labelledby={`tab-${tab.id}`}
                      hidden={!isSelected}
                      tabIndex={isSelected ? 0 : undefined}
                    >
                      <div className="p-6 space-y-5">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="max-w-xl">
                            <h2 className="text-base font-bold text-navy-900">{plan.label}</h2>
                            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                              {plan.description}
                            </p>
                            {plan.status === "OK" && plan.totalAllocatedPaise > 0 && (
                              <button
                                type="button"
                                disabled={savingPlan}
                                onClick={() => void handleSavePlan(plan)}
                                className="credup-btn-navy mt-3 px-3.5 py-2 text-xs"
                              >
                                <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                {savingPlan ? "Saving..." : "Save Plan to Roadmap"}
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2.5 text-xs tabular-nums">
                            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 border border-slate-200/80">
                              <span className="text-slate-500 block text-[11px]">Allocated</span>
                              <strong className="text-navy-900 text-sm">
                                {formatINR(plan.totalAllocatedPaise)}
                              </strong>
                            </div>
                            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 border border-slate-200/80">
                              <span className="text-slate-500 block text-[11px]">Unallocated</span>
                              <strong className="text-navy-900 text-sm">
                                {formatINR(plan.unallocatedRemainderPaise)}
                              </strong>
                            </div>
                            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 border border-slate-200/80">
                              <span className="text-slate-500 block text-[11px]">Peak Util</span>
                              <strong className="text-navy-900 text-sm">
                                {formatPct(plan.beforeMaxUtilizationPct)} →{" "}
                                {formatPct(plan.afterMaxUtilizationPct)}
                              </strong>
                            </div>
                            <div className="rounded-xl bg-tealbrand-50 px-3.5 py-2.5 border border-tealbrand-200/80">
                              <span className="text-tealbrand-800 block text-[11px]">
                                Est. Monthly Int. Saved
                              </span>
                              <strong className="text-tealbrand-800 text-sm">
                                {plan.totalEstimatedMonthlyInterestReductionPaise !== null
                                  ? `~${formatINR(plan.totalEstimatedMonthlyInterestReductionPaise)}`
                                  : "Unknown APR"}
                              </strong>
                            </div>
                          </div>
                        </div>

                        {saveMsg && (
                          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{saveMsg}</span>
                          </div>
                        )}

                        {!plan.aprDataComplete && tab.id === "DEBT_AVALANCHE" && (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                            APR data is incomplete for one or more cards. CredUp never guesses missing APR values, so this comparison is partial.
                          </div>
                        )}

                        {/* Responsive Allocation Table */}
                        <div
                          tabIndex={0}
                          role="region"
                          aria-label={`${plan.label} allocation table`}
                          className="credup-table-wrapper"
                        >
                          <table className="credup-table">
                            <thead>
                              <tr>
                                <th scope="col">Card</th>
                                <th scope="col">APR</th>
                                <th scope="col">Post-Min-Due Bal</th>
                                <th scope="col">Discretionary Alloc</th>
                                <th scope="col">Post-Plan Bal</th>
                                <th scope="col">Util Change</th>
                                <th scope="col">Rationale</th>
                              </tr>
                            </thead>
                            <tbody>
                              {plan.allocations.map((row) => (
                                <tr key={row.accountId}>
                                  <th scope="row">
                                    <div>{row.lenderLabel}</div>
                                    <div className="font-mono text-xs font-normal text-slate-500">
                                      {row.maskedAccountReference}
                                    </div>
                                  </th>
                                  <td data-label="APR" className="tabular-nums text-xs">
                                    {row.aprPercent !== null ? `${row.aprPercent}%` : "Unknown"}
                                  </td>
                                  <td data-label="Post-Min-Due Bal" className="tabular-nums">
                                    {formatINR(row.currentBalancePaise)}
                                  </td>
                                  <td
                                    data-label="Discretionary Alloc"
                                    className="tabular-nums font-bold text-tealbrand-700"
                                  >
                                    {formatINR(row.allocatedPaise)}
                                  </td>
                                  <td data-label="Post-Plan Bal" className="tabular-nums">
                                    {formatINR(row.afterBalancePaise)}
                                  </td>
                                  <td data-label="Util Change" className="tabular-nums text-xs">
                                    {formatPct(row.beforeUtilizationPct)} →{" "}
                                    <strong className="text-navy-900">
                                      {formatPct(row.afterUtilizationPct)}
                                    </strong>
                                  </td>
                                  <td
                                    data-label="Rationale"
                                    className="text-xs text-slate-600 max-w-xs"
                                  >
                                    {row.rationale}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Chart */}
                        {isSelected && chartData.length > 0 && (
                          <div
                            className="h-56 w-full"
                            role="img"
                            aria-label="Before and after utilization per card under selected strategy"
                          >
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={chartData}>
                                <CartesianGrid
                                  strokeDasharray="3 3"
                                  stroke="#e2e8f0"
                                  vertical={false}
                                />
                                <XAxis
                                  dataKey="name"
                                  tick={{ fontSize: 11, fill: "#475569" }}
                                  axisLine={{ stroke: "#e2e8f0" }}
                                  tickLine={false}
                                />
                                <YAxis
                                  unit="%"
                                  axisLine={false}
                                  tickLine={false}
                                  tick={{ fontSize: 11, fill: "#64748b" }}
                                />
                                <Tooltip
                                  formatter={(v: number) => `${v.toFixed(1)}%`}
                                  contentStyle={{
                                    borderRadius: "12px",
                                    borderColor: "#e2e8f0",
                                    fontSize: "12px",
                                  }}
                                />
                                <Legend />
                                <Bar
                                  dataKey="Before (%)"
                                  fill="#94a3b8"
                                  radius={[6, 6, 0, 0]}
                                  maxBarSize={48}
                                />
                                <Bar
                                  dataKey="After (%)"
                                  fill="#0d9488"
                                  radius={[6, 6, 0, 0]}
                                  maxBarSize={48}
                                />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        )}

                        {/* Reasoning & Assumptions */}
                        <div className="grid gap-4 md:grid-cols-2 text-xs">
                          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                            <h3 className="font-bold text-navy-900 flex items-center gap-1.5">
                              <ShieldCheck
                                className="h-4 w-4 text-tealbrand-600"
                                aria-hidden="true"
                              />
                              Step-by-Step Reasoning
                            </h3>
                            <ul className="mt-2 list-disc pl-4 space-y-1 text-slate-700 leading-relaxed">
                              {plan.reasoningSteps.map((s, idx) => (
                                <li key={idx}>{s}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                            <h3 className="font-bold text-navy-900">Assumptions & Exclusions</h3>
                            <ul className="mt-2 list-disc pl-4 space-y-1 text-slate-700 leading-relaxed">
                              {plan.assumptions.map((a, idx) => (
                                <li key={idx}>{a}</li>
                              ))}
                              {plan.excludedAccounts.map((ex) => (
                                <li
                                  key={`${ex.accountId}-${ex.reason}`}
                                  className="text-amber-800 font-medium"
                                >
                                  Excluded {ex.label}: {ex.reason}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Optional Threshold-Crossing Planner (Rules.md §8.6) */}
      <section className="credup-card p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-navy-900">
              Threshold-Crossing Planner{" "}
              <span className="text-xs font-medium text-slate-500">(Optional DP Heuristic)</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Different from water-filling: maximizes the <strong>number of cards</strong> brought below a target utilization ratio using bounded 0/1 knapsack in discrete rupee units.
            </p>
          </div>
          <div className="flex items-end gap-2.5">
            <div>
              <label htmlFor="tc-target" className="block text-[11px] font-semibold text-slate-600">
                Target (%)
              </label>
              <input
                id="tc-target"
                type="number"
                min={10}
                max={90}
                step={5}
                value={tcTargetPct}
                onChange={(e) => setTcTargetPct(Number(e.target.value))}
                className="credup-input mt-1 w-20 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
            <button
              type="button"
              disabled={tcLoading}
              onClick={() => void runThresholdCrossing()}
              className="credup-btn-navy px-4 py-2 text-xs"
            >
              {tcLoading ? "Solving..." : "Run Threshold Planner"}
            </button>
          </div>
        </div>

        {tcResult && (
          <div className="space-y-3">
            {tcResult.status === "INSUFFICIENT_BUDGET" ? (
              <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                Budget is short by {formatINR(tcResult.shortfallPaise)} after reserving minimum dues and protected cash.
              </p>
            ) : tcResult.status === "NO_CARDS_ABOVE_TARGET" ? (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                All eligible cards are already at or below {tcResult.targetUtilizationPct}%.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2.5 text-xs tabular-nums">
                  <span className="rounded-xl bg-tealbrand-50 px-3 py-1.5 font-semibold text-tealbrand-800 ring-1 ring-tealbrand-200/80">
                    Cards crossed below {tcResult.targetUtilizationPct}%:{" "}
                    {tcResult.cardsCrossedCount} / {tcResult.totalEligibleAboveTarget}
                  </span>
                  <span className="rounded-xl bg-slate-50 px-3 py-1.5 text-slate-700 ring-1 ring-slate-200">
                    Allocated: {formatINR(tcResult.totalAllocatedPaise)} (₹
                    {tcResult.granularityRupees} units)
                  </span>
                  <span className="rounded-xl bg-slate-50 px-3 py-1.5 text-slate-700 ring-1 ring-slate-200">
                    Remainder: {formatINR(tcResult.unallocatedRemainderPaise)}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                  {tcResult.cards.map((c) => (
                    <div
                      key={c.accountId}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        c.selectedToCross
                          ? "border-tealbrand-500/70 bg-tealbrand-50/50"
                          : "border-slate-200 bg-slate-50/60"
                      }`}
                    >
                      <div className="font-bold text-navy-900">{c.lenderLabel}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {c.maskedAccountReference}
                      </div>
                      <div className="mt-2 tabular-nums">
                        {c.selectedToCross ? (
                          <span className="text-tealbrand-800 font-semibold">
                            Selected — Pay {formatINR(c.requiredPaymentPaise)} (
                            {formatPct(c.beforeUtilizationPct)} → {formatPct(c.afterUtilizationPct)})
                          </span>
                        ) : (
                          <span className="text-slate-600">
                            Not selected — Needs {formatINR(c.requiredPaymentPaise)} (stays{" "}
                            {formatPct(c.beforeUtilizationPct)})
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            <p className="text-[11px] text-slate-500">{tcResult.disclaimer}</p>
          </div>
        )}
      </section>
    </div>
  );
}

function ReserveStat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: "danger" | "warn" | "teal";
}) {
  const cls =
    highlight === "danger"
      ? "border-rose-300 bg-rose-50/90 text-rose-900"
      : highlight === "warn"
      ? "border-amber-300 bg-amber-50/90 text-amber-950"
      : highlight === "teal"
      ? "border-tealbrand-200 bg-tealbrand-50/90 text-tealbrand-900"
      : "border-slate-200/80 bg-white text-navy-900";
  return (
    <div className={`rounded-2xl border p-4 shadow-card ${cls}`}>
      <div className="text-xs font-semibold opacity-75">{label}</div>
      <div className="mt-1.5 text-xl font-extrabold tabular-nums">{value}</div>
    </div>
  );
}
