"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Database,
  Plus,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  AccountType,
  AnalyticsSummary,
  CreditReportImport,
  ReportRefreshComparison,
} from "@credup/shared-types";
import { credupApi, formatINR, formatPct } from "@/lib/api";

interface SettingsDataViewProps {
  onReportImported: () => Promise<void>;
  onResetDemo: () => Promise<void>;
}

interface DraftAccountRow {
  localId: string;
  lenderLabel: string;
  maskedAccountReference: string;
  accountType: AccountType;
  openedAt: string;
  creditLimitRupees: string;
  currentBalanceRupees: string;
  minimumDueRupees: string;
  dueDate: string;
  aprPercent: string;
}

function makeBlankRow(index: number): DraftAccountRow {
  return {
    localId: `row_${Date.now()}_${index}`,
    lenderLabel: `My Card ${index}`,
    maskedAccountReference: `XXXX-${1000 + index}`,
    accountType: "CREDIT_CARD",
    openedAt: "",
    creditLimitRupees: "80000",
    currentBalanceRupees: "40000",
    minimumDueRupees: "2000",
    dueDate: "",
    aprPercent: "40",
  };
}

const SAMPLE_TEMPLATE = JSON.stringify(
  {
    schemaVersion: "1.0",
    sourceType: "SYNTHETIC",
    isSynthetic: true,
    reportedScore: 718,
    scoreProvider: "Synthetic Sample Feed",
    reportDate: "2026-12-23",
    notes: "Custom synthetic JSON imported via Settings / Data.",
    accounts: [
      {
        accountType: "CREDIT_CARD",
        lenderLabel: "Apex Rewards Card (Demo)",
        maskedAccountReference: "XXXX-1122",
        accountStatus: "ACTIVE",
        openedAt: "2023-05-01",
        creditLimitPaise: 10000000,
        currentBalancePaise: 6200000,
        minimumDuePaise: 310000,
        dueDate: "2027-01-10",
        aprPercent: 40.0,
        paymentStatus: "ON_TIME",
      },
      {
        accountType: "CREDIT_CARD",
        lenderLabel: "Horizon Cashback Card (Demo)",
        maskedAccountReference: "XXXX-3344",
        accountStatus: "ACTIVE",
        openedAt: "2024-03-10",
        creditLimitPaise: 5000000,
        currentBalancePaise: 1500000,
        minimumDuePaise: 75000,
        dueDate: "2027-01-14",
        aprPercent: 42.0,
        paymentStatus: "ON_TIME",
      },
    ],
    enquiries: [],
  },
  null,
  2
);

export function SettingsDataView({
  onReportImported,
  onResetDemo,
}: SettingsDataViewProps) {
  const [jsonText, setJsonText] = useState(SAMPLE_TEMPLATE);
  const [importMsg, setImportMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [refreshDiff, setRefreshDiff] = useState<ReportRefreshComparison | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(false);

  // Multi-account manual profile builder (PRD US-A2)
  const [mReportDate, setMReportDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [mScore, setMScore] = useState<string>("");
  const [mIsSynthetic, setMIsSynthetic] = useState<boolean>(false);
  const [mRows, setMRows] = useState<DraftAccountRow[]>([
    {
      localId: "row_init_1",
      lenderLabel: "Primary Rewards Card",
      maskedAccountReference: "XXXX-4321",
      accountType: "CREDIT_CARD",
      openedAt: "",
      creditLimitRupees: "100000",
      currentBalanceRupees: "62000",
      minimumDueRupees: "3100",
      dueDate: "",
      aprPercent: "42",
    },
    {
      localId: "row_init_2",
      lenderLabel: "Secondary Cashback Card",
      maskedAccountReference: "XXXX-8765",
      accountType: "CREDIT_CARD",
      openedAt: "",
      creditLimitRupees: "60000",
      currentBalanceRupees: "21000",
      minimumDueRupees: "1050",
      dueDate: "",
      aprPercent: "39.6",
    },
  ]);
  const [manualMsg, setManualMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadAnalytics = async () => {
    try {
      const summary = await credupApi.getAnalyticsSummary();
      setAnalytics(summary);
    } catch {
      // ignore initial error
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, []);

  const updateRow = (localId: string, patch: Partial<DraftAccountRow>) => {
    setMRows((prev) => prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r)));
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualMsg(null);
    setLoading(true);
    try {
      const payload: CreditReportImport = {
        schemaVersion: "1.0",
        sourceType: "MANUAL",
        isSynthetic: mIsSynthetic,
        reportedScore: mScore.trim() ? Number(mScore) : null,
        scoreProvider: mScore.trim() ? "Manual User Entry" : null,
        reportDate: mReportDate.trim() || null,
        notes: "Manually entered multi-account profile (no bureau connection).",
        accounts: mRows.map((row) => {
          const isRev =
            row.accountType === "CREDIT_CARD" ||
            row.accountType === "SECURED_CARD" ||
            row.accountType === "OVERDRAFT";
          return {
            accountType: row.accountType,
            lenderLabel: row.lenderLabel.trim(),
            maskedAccountReference: row.maskedAccountReference.trim(),
            accountStatus: "ACTIVE",
            openedAt: row.openedAt.trim() || null,
            creditLimitPaise:
              isRev && row.creditLimitRupees.trim()
                ? Math.round(Number(row.creditLimitRupees) * 100)
                : null,
            currentBalancePaise: Math.round(Number(row.currentBalanceRupees || "0") * 100),
            minimumDuePaise: row.minimumDueRupees.trim()
              ? Math.round(Number(row.minimumDueRupees) * 100)
              : null,
            dueDate: row.dueDate.trim() || null,
            aprPercent: row.aprPercent.trim() ? Number(row.aprPercent) : null,
            paymentStatus: "ON_TIME",
          };
        }),
        enquiries: [],
      };
      const res = await credupApi.importJsonReport(payload);
      setRefreshDiff(res.refreshComparison);
      await onReportImported();
      await loadAnalytics();
      setManualMsg({
        type: "ok",
        text: `Loaded manual profile with ${mRows.length} account(s). Blank score, opened date, limit, minimum due, or APR fields remain explicitly Unknown.`,
      });
    } catch (err) {
      setManualMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not save manual profile.",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportMsg(null);
    setLoading(true);
    try {
      const parsed = JSON.parse(jsonText) as CreditReportImport;
      const res = await credupApi.importJsonReport(parsed);
      setRefreshDiff(res.refreshComparison);
      await onReportImported();
      await loadAnalytics();
      setImportMsg({
        type: "ok",
        text: "Normalized JSON validated and imported. Credit X-Ray and roadmap have been updated.",
      });
    } catch (err) {
      setImportMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Invalid JSON payload.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Refreshed Report Observable Comparison */}
      {refreshDiff && (
        <section className="rounded-2xl border border-tealbrand-200 bg-gradient-to-r from-tealbrand-50/90 to-white p-5 text-xs text-slate-800 space-y-3 shadow-card">
          <div className="font-bold text-tealbrand-800">
            Refreshed Report Observable Comparison (Previous → New)
          </div>
          <div className="grid gap-3 sm:grid-cols-3 tabular-nums">
            <div className="rounded-xl bg-white border border-tealbrand-100 p-3">
              <div className="text-[11px] text-slate-500">Reported Score</div>
              <div className="mt-0.5 font-bold text-navy-900 text-sm">
                {refreshDiff.previousScore ?? "None"} → {refreshDiff.newScore ?? "None"}
              </div>
            </div>
            <div className="rounded-xl bg-white border border-tealbrand-100 p-3">
              <div className="text-[11px] text-slate-500">Aggregate Utilization</div>
              <div className="mt-0.5 font-bold text-navy-900 text-sm">
                {formatPct(refreshDiff.previousAggregateUtilizationPct)} →{" "}
                {formatPct(refreshDiff.newAggregateUtilizationPct)}
              </div>
            </div>
            <div className="rounded-xl bg-white border border-tealbrand-100 p-3">
              <div className="text-[11px] text-slate-500">Revolving Balance</div>
              <div className="mt-0.5 font-bold text-navy-900 text-sm">
                {formatINR(refreshDiff.previousRevolvingBalancePaise)} →{" "}
                {formatINR(refreshDiff.newRevolvingBalancePaise)}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-600">{refreshDiff.note}</p>
        </section>
      )}

      {/* Privacy-Safe Analytics Funnel */}
      <section className="credup-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-tealbrand-50 text-tealbrand-700">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-navy-900">
                Privacy-Safe Session Analytics
              </h2>
              <p className="text-xs text-slate-500">
                Scoped to your current session · Optional PostHog forwarder
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="credup-btn-ghost"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>

        {analytics ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricTile label="Total Safe Events" value={String(analytics.totalEvents)} />
              <MetricTile label="Activated Sessions" value={String(analytics.activatedSessions)} />
              <MetricTile
                label="Meaningful Action Rate (30d)"
                value={
                  analytics.meaningfulActionRate30dPct !== null
                    ? `${analytics.meaningfulActionRate30dPct}%`
                    : "N/A"
                }
              />
              <MetricTile
                label="Plans Saved / Optimizer Runs"
                value={`${analytics.eventCounts.plan_saved ?? 0} / ${analytics.funnel.optimizerRun}`}
              />
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-5 text-xs">
              <FunnelChip label="Persona selected" count={analytics.funnel.personaSelected} />
              <FunnelChip label="Diagnosis viewed" count={analytics.funnel.diagnosisViewed} />
              <FunnelChip label="Simulations run" count={analytics.funnel.simulationRun} />
              <FunnelChip
                label="Disputes filed"
                count={analytics.funnel.disputeSubmissionRecorded}
              />
              <FunnelChip
                label="Reported / Verified"
                count={
                  analytics.funnel.actionUserReportedCompleted +
                  analytics.funnel.actionVerifiedCompleted
                }
              />
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 text-xs text-emerald-900">
              <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
              <p>{analytics.privacyNote}</p>
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-500">Loading analytics summary...</p>
        )}
      </section>

      {/* Multi-Account Manual Profile Builder (US-A2) */}
      <section className="credup-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-tealbrand-50 text-tealbrand-700">
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-navy-900">
                Manual Multi-Account Profile Builder
              </h2>
              <p className="text-xs text-slate-500">
                Enter your own accounts without connecting a bureau. Blank fields stay explicitly Unknown.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMRows((prev) => [...prev, makeBlankRow(prev.length + 1)])}
            className="inline-flex items-center gap-1 rounded-xl border border-tealbrand-600/50 bg-tealbrand-50/70 px-3 py-1.5 text-xs font-semibold text-tealbrand-800 hover:bg-tealbrand-100/70"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Account
          </button>
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3 items-end">
            <div>
              <label htmlFor="m-report-date" className="block text-xs font-semibold text-slate-700">
                Report date (optional)
              </label>
              <input
                id="m-report-date"
                type="date"
                value={mReportDate}
                onChange={(e) => setMReportDate(e.target.value)}
                className="credup-input mt-1 w-full tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="m-score" className="block text-xs font-semibold text-slate-700">
                Reported score (300–900, optional)
              </label>
              <input
                id="m-score"
                type="number"
                min={300}
                max={900}
                placeholder="Blank = no score"
                value={mScore}
                onChange={(e) => setMScore(e.target.value)}
                className="credup-input mt-1 w-full tabular-nums"
              />
            </div>
            <label className="inline-flex items-center gap-2 pb-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={mIsSynthetic}
                onChange={(e) => setMIsSynthetic(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-tealbrand-600"
              />
              <span>Mark as hypothetical / synthetic sample</span>
            </label>
          </div>

          <div className="space-y-3">
            {mRows.map((row, idx) => {
              const lim = Number(row.creditLimitRupees || "0");
              const bal = Number(row.currentBalanceRupees || "0");
              const isOver =
                (row.accountType === "CREDIT_CARD" ||
                  row.accountType === "SECURED_CARD" ||
                  row.accountType === "OVERDRAFT") &&
                row.creditLimitRupees.trim() !== "" &&
                lim > 0 &&
                bal > lim;
              return (
                <div
                  key={row.localId}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-navy-900">
                      Account #{idx + 1}
                    </span>
                    {mRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setMRows((prev) => prev.filter((item) => item.localId !== row.localId))
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    <input
                      type="text"
                      aria-label={`Account ${idx + 1} lender label`}
                      placeholder="Lender label"
                      required
                      value={row.lenderLabel}
                      onChange={(e) => updateRow(row.localId, { lenderLabel: e.target.value })}
                      className="credup-input py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      aria-label={`Account ${idx + 1} masked reference`}
                      placeholder="Masked ref (e.g. XXXX-1234)"
                      required
                      value={row.maskedAccountReference}
                      onChange={(e) =>
                        updateRow(row.localId, { maskedAccountReference: e.target.value })
                      }
                      className="credup-input py-1.5 text-xs font-mono"
                    />
                    <select
                      aria-label={`Account ${idx + 1} type`}
                      value={row.accountType}
                      onChange={(e) =>
                        updateRow(row.localId, { accountType: e.target.value as AccountType })
                      }
                      className="credup-input py-1.5 text-xs"
                    >
                      <option value="CREDIT_CARD">Credit Card</option>
                      <option value="SECURED_CARD">Secured Card</option>
                      <option value="OVERDRAFT">Overdraft</option>
                      <option value="PERSONAL_LOAN">Personal Loan</option>
                      <option value="AUTO_LOAN">Auto Loan</option>
                      <option value="HOME_LOAN">Home Loan</option>
                    </select>
                    <input
                      type="number"
                      aria-label={`Account ${idx + 1} credit limit in rupees`}
                      placeholder="Limit ₹ (blank = unknown)"
                      min={0}
                      value={row.creditLimitRupees}
                      onChange={(e) =>
                        updateRow(row.localId, { creditLimitRupees: e.target.value })
                      }
                      className="credup-input py-1.5 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      aria-label={`Account ${idx + 1} current balance in rupees`}
                      placeholder="Balance ₹"
                      min={0}
                      required
                      value={row.currentBalanceRupees}
                      onChange={(e) =>
                        updateRow(row.localId, { currentBalanceRupees: e.target.value })
                      }
                      className="credup-input py-1.5 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      aria-label={`Account ${idx + 1} minimum due in rupees`}
                      placeholder="Min due ₹ (blank = unknown)"
                      min={0}
                      value={row.minimumDueRupees}
                      onChange={(e) =>
                        updateRow(row.localId, { minimumDueRupees: e.target.value })
                      }
                      className="credup-input py-1.5 text-xs tabular-nums"
                    />
                    <div>
                      <span className="block text-[10px] font-medium text-slate-500 mb-0.5">
                        Opened date (optional)
                      </span>
                      <input
                        type="date"
                        aria-label={`Account ${idx + 1} opened date`}
                        value={row.openedAt}
                        onChange={(e) => updateRow(row.localId, { openedAt: e.target.value })}
                        className="credup-input w-full py-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] font-medium text-slate-500 mb-0.5">
                        Payment due date (optional)
                      </span>
                      <input
                        type="date"
                        aria-label={`Account ${idx + 1} due date`}
                        value={row.dueDate}
                        onChange={(e) => updateRow(row.localId, { dueDate: e.target.value })}
                        className="credup-input w-full py-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] font-medium text-slate-500 mb-0.5">
                        APR % (optional)
                      </span>
                      <input
                        type="number"
                        aria-label={`Account ${idx + 1} APR percent`}
                        placeholder="APR % (blank = unknown)"
                        min={0}
                        max={100}
                        step={0.1}
                        value={row.aprPercent}
                        onChange={(e) => updateRow(row.localId, { aprPercent: e.target.value })}
                        className="credup-input w-full py-1.5 text-xs tabular-nums"
                      />
                    </div>
                  </div>
                  {isOver && (
                    <p className="text-[11px] font-semibold text-amber-800">
                      Warning: Balance exceeds credit limit (allowed for genuinely over-limit positions).
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <button type="submit" disabled={loading} className="credup-btn-navy">
            {loading
              ? "Saving..."
              : `Load Manual Profile (${mRows.length} account${mRows.length === 1 ? "" : "s"})`}
          </button>
        </form>

        {manualMsg && (
          <div
            role="alert"
            className={`rounded-xl border p-3 text-xs ${
              manualMsg.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            {manualMsg.text}
          </div>
        )}
      </section>

      {/* Validated JSON Importer */}
      <section className="credup-card p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-tealbrand-50 text-tealbrand-700">
            <Upload className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-navy-900">Import Normalized Synthetic JSON</h2>
            <p className="text-xs text-slate-500">
              Strictly validates against schema v1.0 and rejects prohibited PII keys (
              <span className="font-mono">pan</span>, <span className="font-mono">aadhaar</span>,{" "}
              <span className="font-mono">password</span>, <span className="font-mono">otp</span>) at any nesting level.
            </p>
          </div>
        </div>

        <form onSubmit={handleImport} className="space-y-3">
          <label htmlFor="json-import-area" className="sr-only">
            Normalized JSON credit report
          </label>
          <textarea
            id="json-import-area"
            rows={12}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 font-mono text-xs text-slate-800 focus:border-tealbrand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-tealbrand-500/20"
          />

          {importMsg && (
            <div
              role="alert"
              className={`rounded-xl border p-3 text-xs ${
                importMsg.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              {importMsg.text}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={loading} className="credup-btn-primary">
              {loading ? "Validating..." : "Validate & Import JSON"}
            </button>
            <button
              type="button"
              onClick={() => void onResetDemo()}
              className="credup-btn-ghost py-2.5 px-4 text-sm"
            >
              <Database className="h-4 w-4" aria-hidden="true" />
              Reset Demo Session
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-extrabold text-navy-900 tabular-nums">{value}</div>
    </div>
  );
}

function FunnelChip({ label, count }: { label: string; count: number }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 flex items-center justify-between shadow-sm">
      <span className="text-slate-600 font-medium">{label}</span>
      <strong className="font-bold text-navy-900 tabular-nums">{count}</strong>
    </div>
  );
}
