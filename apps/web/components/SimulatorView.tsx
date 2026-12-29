"use client";

import { useEffect, useState } from "react";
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
import { History, RotateCcw, ShieldAlert, SlidersHorizontal } from "lucide-react";
import type {
  CreditReportRecord,
  SimulationAction,
  SimulationResult,
} from "@credup/shared-types";
import { credupApi, formatINR, formatPct } from "@/lib/api";

interface SimulatorViewProps {
  report: CreditReportRecord;
}

const DIRECTION_LABEL_MAP: Record<
  SimulationResult["directionalLabel"],
  { text: string; cls: string }
> = {
  OBSERVABLE_METRIC_IMPROVES: {
    text: "Observable metric improves",
    cls: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80",
  },
  OBSERVABLE_METRIC_WORSENS: {
    text: "Observable metric worsens",
    cls: "bg-rose-50 text-rose-800 ring-1 ring-rose-200/80",
  },
  MIXED_EFFECT: {
    text: "Mixed effect",
    cls: "bg-amber-50 text-amber-900 ring-1 ring-amber-300/80",
  },
  NO_MATERIAL_OBSERVABLE_CHANGE: {
    text: "No material change",
    cls: "bg-slate-100 text-slate-700 ring-1 ring-slate-200",
  },
  INSUFFICIENT_DATA: {
    text: "Insufficient data",
    cls: "bg-slate-100 text-slate-700 ring-1 ring-slate-200",
  },
};

export function SimulatorView({ report }: SimulatorViewProps) {
  const revolvingAccounts = report.accounts.filter(
    (a) =>
      a.accountStatus === "ACTIVE" &&
      (a.accountType === "CREDIT_CARD" ||
        a.accountType === "SECURED_CARD" ||
        a.accountType === "OVERDRAFT")
  );
  const openAccounts = report.accounts.filter((a) => a.accountStatus === "ACTIVE");

  const [actionType, setActionType] = useState<SimulationAction["type"]>(
    revolvingAccounts.length > 0 ? "PAYDOWN_CARD" : "OPEN_NEW_ACCOUNT"
  );
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    revolvingAccounts[0]?.id ?? openAccounts[0]?.id ?? ""
  );
  const [paydownRupees, setPaydownRupees] = useState<number>(() => {
    const firstBal = revolvingAccounts[0]
      ? Math.floor(revolvingAccounts[0].currentBalancePaise / 100)
      : 20000;
    return Math.min(20000, firstBal);
  });
  const [newCardLimitRupees, setNewCardLimitRupees] = useState<number>(50000);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [history, setHistory] = useState<SimulationResult[]>([]);

  useEffect(() => {
    let mounted = true;
    void credupApi
      .listSimulations()
      .then((list) => {
        if (mounted) {
          setHistory(list.filter((s) => s.reportId === report.id).slice(0, 6));
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [report.id]);

  const selectableAccounts =
    actionType === "PAYDOWN_CARD" ? revolvingAccounts : openAccounts;
  const selectedAccount = report.accounts.find((a) => a.id === selectedAccountId);
  const maxPaydownRupees = selectedAccount
    ? Math.floor(selectedAccount.currentBalancePaise / 100)
    : 0;

  const handleActionTypeChange = (next: SimulationAction["type"]) => {
    setActionType(next);
    setResult(null);
    setError(null);
    const pool = next === "PAYDOWN_CARD" ? revolvingAccounts : openAccounts;
    if (pool.length > 0 && !pool.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(pool[0].id);
      if (next === "PAYDOWN_CARD") {
        setPaydownRupees(Math.min(20000, Math.floor(pool[0].currentBalancePaise / 100)));
      }
    }
  };

  const handleAccountChange = (accId: string) => {
    setSelectedAccountId(accId);
    const acc = report.accounts.find((a) => a.id === accId);
    if (acc && actionType === "PAYDOWN_CARD") {
      const maxR = Math.floor(acc.currentBalancePaise / 100);
      setPaydownRupees((prev) => Math.min(prev, maxR));
    }
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      let action: SimulationAction;
      if (actionType === "PAYDOWN_CARD") {
        if (!selectedAccountId) {
          throw new Error("No active revolving card available to pay down in this report.");
        }
        action = {
          type: "PAYDOWN_CARD",
          accountId: selectedAccountId,
          amountPaise: Math.round(paydownRupees * 100),
        };
      } else if (actionType === "CLOSE_ACCOUNT") {
        if (!selectedAccountId) {
          throw new Error("No active account available to close in this report.");
        }
        action = {
          type: "CLOSE_ACCOUNT",
          accountId: selectedAccountId,
        };
      } else if (actionType === "OPEN_NEW_ACCOUNT") {
        action = {
          type: "OPEN_NEW_ACCOUNT",
          accountType: "CREDIT_CARD",
          lenderLabel: "New Sample Card",
          creditLimitPaise: Math.round(newCardLimitRupees * 100),
          initialBalancePaise: 0,
          openedAt: new Date().toISOString().slice(0, 10),
          addEnquiry: true,
        };
      } else {
        action = {
          type: "ADD_ENQUIRY",
          enquiryDate: new Date().toISOString().slice(0, 10),
          enquiryType: "HARD_CREDIT_ENQUIRY",
        };
      }

      const simResult = await credupApi.runSimulation([action]);
      setResult(simResult);
      setHistory((prev) => [simResult, ...prev.filter((s) => s.id !== simResult.id)].slice(0, 6));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setResult(null);
    setError(null);
    const defaultType: SimulationAction["type"] =
      revolvingAccounts.length > 0 ? "PAYDOWN_CARD" : "OPEN_NEW_ACCOUNT";
    setActionType(defaultType);
    if (revolvingAccounts[0]) {
      setSelectedAccountId(revolvingAccounts[0].id);
      setPaydownRupees(
        Math.min(20000, Math.floor(revolvingAccounts[0].currentBalancePaise / 100))
      );
    }
  };

  const chartData = result
    ? [
        {
          metric: "Aggregate Util (%)",
          Before: result.beforeMetrics.aggregateUtilizationPct ?? 0,
          After: result.afterMetrics.aggregateUtilizationPct ?? 0,
        },
        {
          metric: "Highest Card (%)",
          Before: result.beforeMetrics.maxCardUtilizationPct ?? 0,
          After: result.afterMetrics.maxCardUtilizationPct ?? 0,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200/90 bg-amber-50/80 px-4 py-3 text-xs text-amber-950">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-800 mt-0.5" aria-hidden="true" />
        <p>
          <strong>Required notice:</strong> This simulation calculates changes to the information you entered on an immutable copy of the baseline report. It does not predict an official credit score or guarantee how a credit bureau or lender will respond.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Controls */}
        <form onSubmit={handleRun} className="credup-card p-6 lg:col-span-2 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-navy-900">
              <SlidersHorizontal className="h-4 w-4 text-tealbrand-600" aria-hidden="true" />
              Scenario Controls
            </h2>
            <button
              type="button"
              onClick={handleReset}
              className="credup-btn-ghost px-2.5 py-1 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          </div>

          <div>
            <label htmlFor="sim-action-type" className="block text-xs font-semibold text-slate-700">
              Action type
            </label>
            <select
              id="sim-action-type"
              value={actionType}
              onChange={(e) => handleActionTypeChange(e.target.value as SimulationAction["type"])}
              className="credup-input mt-1.5 w-full"
            >
              <option value="PAYDOWN_CARD">Pay down a card balance</option>
              <option value="CLOSE_ACCOUNT">Close an existing account</option>
              <option value="OPEN_NEW_ACCOUNT">Add a hypothetical new credit card</option>
              <option value="ADD_ENQUIRY">Add a hypothetical credit enquiry</option>
            </select>
          </div>

          {(actionType === "PAYDOWN_CARD" || actionType === "CLOSE_ACCOUNT") && (
            <div>
              <label htmlFor="sim-account" className="block text-xs font-semibold text-slate-700">
                Select account
              </label>
              {selectableAccounts.length === 0 ? (
                <p className="mt-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  No eligible active accounts in this report for this action.
                </p>
              ) : (
                <select
                  id="sim-account"
                  value={selectedAccountId}
                  onChange={(e) => handleAccountChange(e.target.value)}
                  className="credup-input mt-1.5 w-full"
                >
                  {selectableAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.lenderLabel} ({a.maskedAccountReference}) — Balance{" "}
                      {formatINR(a.currentBalancePaise)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {actionType === "PAYDOWN_CARD" && selectableAccounts.length > 0 && (
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="sim-amount" className="block text-xs font-semibold text-slate-700">
                  Paydown amount (₹)
                </label>
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                  Max {formatINR(selectedAccount?.currentBalancePaise ?? 0)}
                </span>
              </div>
              <input
                id="sim-amount"
                type="number"
                min={0}
                max={maxPaydownRupees}
                step={500}
                value={paydownRupees}
                onChange={(e) => setPaydownRupees(Number(e.target.value))}
                className="credup-input mt-1.5 w-full tabular-nums"
                required
              />
              <input
                type="range"
                aria-label="Paydown amount slider in rupees"
                min={0}
                max={Math.max(1000, maxPaydownRupees)}
                step={500}
                value={Math.min(paydownRupees, maxPaydownRupees)}
                onChange={(e) => setPaydownRupees(Number(e.target.value))}
                className="mt-2.5 w-full accent-tealbrand-600"
              />
              {maxPaydownRupees > 0 && (
                <div className="mt-2 flex gap-2">
                  {[25, 50, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setPaydownRupees(Math.round((maxPaydownRupees * pct) / 100))}
                      className="flex-1 rounded-lg border border-slate-200 bg-slate-50 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-tealbrand-500 hover:bg-tealbrand-50 hover:text-tealbrand-800 tabular-nums"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {actionType === "OPEN_NEW_ACCOUNT" && (
            <div>
              <label htmlFor="sim-new-limit" className="block text-xs font-semibold text-slate-700">
                Hypothetical card credit limit (₹)
              </label>
              <input
                id="sim-new-limit"
                type="number"
                min={0}
                step={5000}
                value={newCardLimitRupees}
                onChange={(e) => setNewCardLimitRupees(Number(e.target.value))}
                className="credup-input mt-1.5 w-full tabular-nums"
                required
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={
              loading ||
              ((actionType === "PAYDOWN_CARD" || actionType === "CLOSE_ACCOUNT") &&
                selectableAccounts.length === 0)
            }
            className="credup-btn-primary w-full"
          >
            {loading ? "Calculating..." : "Run What-If Simulation"}
          </button>
        </form>

        {/* Results */}
        <div className="credup-card p-6 lg:col-span-3">
          <h2 className="text-base font-bold text-navy-900">
            Before vs. After Observable Metrics
          </h2>

          {!result ? (
            <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-10 text-center text-sm text-slate-600">
              Choose an action and run the simulation to inspect exact before/after metrics without altering your baseline report.
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                    DIRECTION_LABEL_MAP[result.directionalLabel].cls
                  }`}
                >
                  {DIRECTION_LABEL_MAP[result.directionalLabel].text}
                </span>
                <span className="font-mono text-[11px] text-slate-400">{result.id}</span>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed">
                {result.summaryExplanation}
              </p>

              {/* Metric Comparison Rows */}
              <div className="grid gap-3 sm:grid-cols-2">
                <ComparisonCard
                  label="Aggregate Utilization"
                  before={formatPct(result.beforeMetrics.aggregateUtilizationPct)}
                  after={formatPct(result.afterMetrics.aggregateUtilizationPct)}
                />
                <ComparisonCard
                  label="Highest Single Card"
                  before={formatPct(result.beforeMetrics.maxCardUtilizationPct)}
                  after={formatPct(result.afterMetrics.maxCardUtilizationPct)}
                />
                <ComparisonCard
                  label="Available Revolving Credit"
                  before={formatINR(result.beforeMetrics.totalAvailableCreditPaise)}
                  after={formatINR(result.afterMetrics.totalAvailableCreditPaise)}
                />
                <ComparisonCard
                  label="Avg Open Account Age (descriptive)"
                  before={
                    result.beforeMetrics.averageOpenAccountAgeMonths !== null
                      ? `${result.beforeMetrics.averageOpenAccountAgeMonths} mo`
                      : "Unknown"
                  }
                  after={
                    result.afterMetrics.averageOpenAccountAgeMonths !== null
                      ? `${result.afterMetrics.averageOpenAccountAgeMonths} mo`
                      : "Unknown"
                  }
                />
              </div>

              {/* Bar Chart */}
              <div
                className="h-52 w-full"
                role="img"
                aria-label="Before and after utilization comparison chart"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="metric"
                      tick={{ fontSize: 12, fill: "#475569" }}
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
                      formatter={(val: number) => `${val.toFixed(1)}%`}
                      contentStyle={{
                        borderRadius: "12px",
                        borderColor: "#e2e8f0",
                        fontSize: "12px",
                      }}
                    />
                    <Legend />
                    <Bar dataKey="Before" fill="#94a3b8" radius={[6, 6, 0, 0]} maxBarSize={56} />
                    <Bar dataKey="After" fill="#0d9488" radius={[6, 6, 0, 0]} maxBarSize={56} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {result.warnings.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-700 space-y-1.5">
                  <strong className="text-navy-900">Notes & cautions:</strong>
                  <ul className="list-disc pl-4 space-y-1">
                    {result.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Recent Simulation History */}
      {history.length > 0 && (
        <section className="credup-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-tealbrand-600" aria-hidden="true" />
            <h2 className="text-sm font-bold text-navy-900">
              Recent Simulations ({history.length})
            </h2>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setResult(item)}
                className={`text-left rounded-xl border p-3 text-xs transition-all ${
                  result?.id === item.id
                    ? "border-tealbrand-500 bg-tealbrand-50/60 shadow-sm"
                    : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      DIRECTION_LABEL_MAP[item.directionalLabel].cls
                    }`}
                  >
                    {DIRECTION_LABEL_MAP[item.directionalLabel].text}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {item.createdAt.slice(11, 16)}
                  </span>
                </div>
                <p className="mt-1.5 font-medium text-navy-900 line-clamp-2">
                  {item.summaryExplanation}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ComparisonCard({
  label,
  before,
  after,
}: {
  label: string;
  before: string;
  after: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
        <span className="text-sm text-slate-400 line-through">{before}</span>
        <span aria-hidden="true" className="text-slate-400">
          →
        </span>
        <span className="text-base font-bold text-navy-900">{after}</span>
      </div>
    </div>
  );
}
