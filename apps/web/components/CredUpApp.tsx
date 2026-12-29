"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  Calculator,
  FileSearch,
  LayoutDashboard,
  ListChecks,
  Menu,
  Scale,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type {
  ActionStatus,
  CreditDiagnosis,
  CreditFindingRecord,
  CreditReportRecord,
  DisputeRecord,
  PersonaId,
  PersonaSummary,
  ReminderRecord,
  RoadmapActionRecord,
} from "@credup/shared-types";
import { credupApi } from "@/lib/api";
import { OverviewView } from "./OverviewView";
import { XRayView } from "./XRayView";
import { SimulatorView } from "./SimulatorView";
import { OptimizerView } from "./OptimizerView";
import { RoadmapView } from "./RoadmapView";
import { DisputesView } from "./DisputesView";
import { SettingsDataView } from "./SettingsDataView";

type NavKey =
  | "overview"
  | "xray"
  | "simulator"
  | "optimizer"
  | "roadmap"
  | "disputes"
  | "settings";

const NAV_ITEMS: Array<{
  key: NavKey;
  label: string;
  subtitle: string;
  Icon: typeof LayoutDashboard;
}> = [
  {
    key: "overview",
    label: "Overview",
    subtitle: "Credit profile snapshot & next best step",
    Icon: LayoutDashboard,
  },
  {
    key: "xray",
    label: "Credit X-Ray",
    subtitle: "Evidence-linked factors, anomalies & accounts",
    Icon: FileSearch,
  },
  {
    key: "simulator",
    label: "Simulator",
    subtitle: "Immutable before/after what-if modeling",
    Icon: SlidersHorizontal,
  },
  {
    key: "optimizer",
    label: "Paydown Planner",
    subtitle: "Compare Water-Filling, Avalanche & Hybrid",
    Icon: Calculator,
  },
  {
    key: "roadmap",
    label: "Action Roadmap",
    subtitle: "7/30/60/90-day milestones & payment reminders",
    Icon: ListChecks,
  },
  {
    key: "disputes",
    label: "Dispute Tracker",
    subtitle: "Editable drafts & 30-day RBI timeline tracking",
    Icon: Scale,
  },
  {
    key: "settings",
    label: "Settings / Data",
    subtitle: "Manual builder, JSON import & privacy analytics",
    Icon: Settings,
  },
];

export function CredUpApp() {
  const [activeNav, setActiveNav] = useState<NavKey>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [personas, setPersonas] = useState<PersonaSummary[]>([]);
  const [activePersonaId, setActivePersonaId] = useState<PersonaId | null>(null);
  const [report, setReport] = useState<CreditReportRecord | null>(null);
  const [diagnosis, setDiagnosis] = useState<CreditDiagnosis | null>(null);
  const [actions, setActions] = useState<RoadmapActionRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [disputes, setDisputes] = useState<DisputeRecord[]>([]);
  const [prefillFinding, setPrefillFinding] = useState<CreditFindingRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [switchingPersona, setSwitchingPersona] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const refreshAllState = useCallback(async () => {
    // Load current report first to avoid concurrent cold-session seeding race
    const cur = await credupApi.getCurrentReport();
    const [rm, dsp] = await Promise.all([
      credupApi.getRoadmap(),
      credupApi.listDisputes(),
    ]);
    setActivePersonaId(cur.personaId);
    setReport(cur.report);
    setDiagnosis(cur.diagnosis);
    setActions(rm.actions);
    setReminders(rm.reminders);
    setDisputes(dsp);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const list = await credupApi.listPersonas();
        if (!mounted) return;
        setPersonas(list);
        await refreshAllState();
      } catch (err) {
        if (!mounted) return;
        setBootError(
          err instanceof Error
            ? err.message
            : "Could not reach CredUp API server at localhost:4000."
        );
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshAllState]);

  // Synchronize aria-invalid with native :user-invalid for screen readers
  useEffect(() => {
    const syncAria = (el: EventTarget | null) => {
      if (
        !(
          el instanceof HTMLInputElement ||
          el instanceof HTMLSelectElement ||
          el instanceof HTMLTextAreaElement
        )
      ) {
        return;
      }
      try {
        const invalid = el.matches(":user-invalid");
        el.setAttribute("aria-invalid", invalid ? "true" : "false");
      } catch {
        // Older engine without :user-invalid selector
      }
    };
    const onBlur = (e: Event) => syncAria(e.target);
    const onInput = (e: Event) => syncAria(e.target);
    const onInvalid = (e: Event) => syncAria(e.target);
    document.addEventListener("blur", onBlur, true);
    document.addEventListener("input", onInput, true);
    document.addEventListener("invalid", onInvalid, true);
    return () => {
      document.removeEventListener("blur", onBlur, true);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("invalid", onInvalid, true);
    };
  }, []);

  const handleSelectPersona = async (personaId: PersonaId) => {
    setSwitchingPersona(true);
    setActionError(null);
    try {
      const data = await credupApi.loadPersona(personaId);
      setActivePersonaId(data.persona.id);
      setReport(data.report);
      setDiagnosis(data.diagnosis);
      setActions(data.actions);
      setReminders([]);
      setDisputes([]);
      setPrefillFinding(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to switch persona.");
    } finally {
      setSwitchingPersona(false);
    }
  };

  const handleDismissFinding = async (findingId: string, dismissed: boolean) => {
    setActionError(null);
    try {
      await credupApi.dismissFinding(findingId, dismissed);
      await refreshAllState();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update finding status.");
    }
  };

  const handleUpdateActionStatus = async (actionId: string, status: ActionStatus) => {
    setActionError(null);
    try {
      const updated = await credupApi.updateActionStatus(actionId, status);
      setActions((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update roadmap action.");
    }
  };

  const handleStartDisputeFromFinding = (finding: CreditFindingRecord) => {
    setPrefillFinding(finding);
    setActiveNav("disputes");
  };

  const handleResetDemo = async () => {
    setActionError(null);
    try {
      await credupApi.resetDemo();
      await refreshAllState();
      setActiveNav("overview");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not reset demo session.");
    }
  };

  const currentNavMeta = NAV_ITEMS.find((n) => n.key === activeNav)!;
  const activeFindingsCount = diagnosis ? diagnosis.findings.filter((f) => !f.dismissed).length : 0;
  const pendingActionsCount = actions.filter(
    (a) => a.status === "RECOMMENDED" || a.status === "PLANNED"
  ).length;

  const getBadgeCount = (key: NavKey): number | null => {
    if (key === "xray" && activeFindingsCount > 0) return activeFindingsCount;
    if (key === "roadmap" && pendingActionsCount > 0) return pendingActionsCount;
    if (key === "disputes" && disputes.length > 0) return disputes.length;
    return null;
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Sidebar Navigation (Desktop) */}
      <aside className="hidden lg:flex lg:w-68 xl:w-72 lg:flex-col bg-gradient-to-b from-navy-950 via-navy-900 to-navy-950 text-slate-100 shrink-0 border-r border-navy-800/80">
        <div className="px-6 py-6 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-tealbrand-500 to-tealbrand-700 text-white font-bold text-lg shadow-glow-teal">
              C
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight text-white flex items-center gap-1.5">
                CredUp
                <span className="rounded-md bg-tealbrand-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-tealbrand-200">
                  V1
                </span>
              </div>
              <div className="text-xs text-slate-400">Action-first credit planner</div>
            </div>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3.5 py-5 space-y-1">
          {NAV_ITEMS.map(({ key, label, Icon }) => {
            const active = activeNav === key;
            const badge = getBadgeCount(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveNav(key)}
                aria-current={active ? "page" : undefined}
                className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 ${
                  active
                    ? "bg-gradient-to-r from-tealbrand-600/95 to-tealbrand-700/90 text-white shadow-glow-teal"
                    : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                      active ? "text-white" : "text-slate-400 group-hover:text-tealbrand-200"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </span>
                {badge !== null && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-white/10 text-slate-300 group-hover:bg-white/15"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="m-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-xs text-slate-300 space-y-2">
          <div className="flex items-center gap-1.5 text-tealbrand-200 font-semibold">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            Core Planning Loop
          </div>
          <p className="text-slate-300 leading-relaxed">
            Diagnose → Simulate → Optimize → Track
          </p>
          <p className="text-[11px] text-slate-400 border-t border-white/10 pt-2">
            V1 runs on synthetic or manual snapshots. No live bureau pull or automated payment execution.
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Persistent Synthetic Demo Banner */}
        <div className="bg-gradient-to-r from-amber-50 via-amber-100/80 to-amber-50 border-b border-amber-200/90 px-4 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200/80 text-amber-900">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </span>
            {report?.isSynthetic === false
              ? "Manual user snapshot — CredUp does not calculate official bureau scores or execute payments."
              : "Demo profile — synthetic data. CredUp does not calculate official bureau scores or execute payments."}
          </span>
          <span className="rounded-full bg-amber-200/60 px-2.5 py-0.5 text-[11px] font-medium text-amber-950">
            Offline V1 · No live CIBIL / Experian / Equifax / CRIF link
          </span>
        </div>

        {/* Top Header + Persona Switcher */}
        <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-4 py-3.5 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4 max-w-7xl mx-auto">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="lg:hidden rounded-xl border border-slate-200 bg-white p-2 text-navy-900 shadow-sm hover:bg-slate-50"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-navy-900">
                  {currentNavMeta.label}
                </h1>
                <p className="text-xs text-slate-500 hidden sm:block">
                  {currentNavMeta.subtitle}
                </p>
              </div>
            </div>

            {/* Persona Switcher Toolbar */}
            <div className="flex flex-wrap items-center gap-2.5">
              <label
                htmlFor="persona-switcher"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600"
              >
                <Sparkles className="h-3.5 w-3.5 text-tealbrand-600" aria-hidden="true" />
                Profile:
              </label>
              <select
                id="persona-switcher"
                value={activePersonaId ?? ""}
                disabled={switchingPersona || personas.length === 0}
                onChange={(e) => {
                  const val = e.target.value as PersonaId;
                  if (val) void handleSelectPersona(val);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50/90 px-3.5 py-2 text-xs font-semibold text-navy-900 shadow-sm transition-colors hover:border-slate-300 focus:border-tealbrand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-tealbrand-500/20 disabled:opacity-60"
              >
                {activePersonaId === null && (
                  <option value="">
                    {report?.sourceType === "MANUAL"
                      ? "Custom Manual Profile"
                      : "Custom Imported JSON"}
                  </option>
                )}
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.shortLabel} — {p.focusTag}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Mobile Drawer Nav */}
          {mobileMenuOpen && (
            <nav
              aria-label="Mobile navigation"
              className="mt-3 grid gap-1 border-t border-slate-200/80 pt-3 lg:hidden"
            >
              {NAV_ITEMS.map(({ key, label, Icon }) => {
                const badge = getBadgeCount(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setActiveNav(key);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      activeNav === key
                        ? "bg-tealbrand-700 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </span>
                    {badge !== null && (
                      <span className="rounded-full bg-black/10 px-2 py-0.5 text-xs tabular-nums">
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto space-y-5">
          {actionError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 shadow-sm"
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                {actionError}
              </span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
                className="rounded-md p-1 text-rose-700 hover:bg-rose-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="credup-card p-12 text-center space-y-3">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-tealbrand-600" />
              <p className="text-sm font-medium text-slate-600">
                Loading CredUp synthetic workspace...
              </p>
            </div>
          ) : bootError ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50/90 p-6 text-sm text-rose-900 shadow-card"
            >
              <strong className="block font-semibold text-base">
                Unable to connect to CredUp API
              </strong>
              <p className="mt-1.5">{bootError}</p>
              <p className="mt-2.5 text-xs text-rose-800">
                Make sure the backend server is running via{" "}
                <code className="rounded bg-rose-100 px-1.5 py-0.5 font-mono">
                  npm run dev:api
                </code>{" "}
                (default port 4000).
              </p>
            </div>
          ) : report && diagnosis ? (
            <>
              {activeNav === "overview" && (
                <OverviewView
                  key={report.id}
                  report={report}
                  diagnosis={diagnosis}
                  actions={actions}
                  onNavigate={(tab) => setActiveNav(tab as NavKey)}
                />
              )}
              {activeNav === "xray" && (
                <XRayView
                  key={report.id}
                  diagnosis={diagnosis}
                  onDismissFinding={handleDismissFinding}
                  onStartDisputeFromFinding={handleStartDisputeFromFinding}
                />
              )}
              {activeNav === "simulator" && (
                <SimulatorView key={report.id} report={report} />
              )}
              {activeNav === "optimizer" && (
                <OptimizerView
                  key={report.id}
                  report={report}
                  onPlanSaved={refreshAllState}
                />
              )}
              {activeNav === "roadmap" && (
                <RoadmapView
                  key={report.id}
                  actions={actions}
                  reminders={reminders}
                  onUpdateActionStatus={handleUpdateActionStatus}
                  onReminderAdded={(r) => setReminders((prev) => [r, ...prev])}
                />
              )}
              {activeNav === "disputes" && (
                <DisputesView
                  key={report.id}
                  report={report}
                  disputes={disputes}
                  prefillFinding={prefillFinding}
                  onClearPrefill={() => setPrefillFinding(null)}
                  onDisputesChange={setDisputes}
                />
              )}
              {activeNav === "settings" && (
                <SettingsDataView
                  key={report.id}
                  onReportImported={refreshAllState}
                  onResetDemo={handleResetDemo}
                />
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
